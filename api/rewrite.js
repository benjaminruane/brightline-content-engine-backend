import { withCors } from "../lib/http/with-cors.mjs";
// api/rewrite.js
//
// Rewrites an existing draft.
// Web search behaviour:
// - publicSearch === true: enrich with web search results
// - publicSearch === false: do not retrieve from web

import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { reportRouteFailure } from "../lib/problem-events.mjs";
import { beginBillableRequest, endBillableRequest, enterRequestSpend, forwardedBillableCall } from "../lib/spend/ledger.mjs";
import { callLLM, flushObservability, getLlmSpend, hasProviderApiKey } from "../lib/observability.js";
import { STAGE_MODELS } from "../lib/qc/model-config.mjs";
import { DRAFT_FACTS_LINE } from "../lib/style-guide/principles.mjs";
import { beginRequestBudget, FUNCTION_MAX_DURATION_MS } from "../lib/qc/request-budget.mjs";
import { sourcesForPrompt } from "../lib/source-role.mjs";
import { draftErrorFromProvider, sourcesForDraftPrompt } from "../lib/draft-sources.mjs";
import {
  tavilySearch,
  formatWebResultsForPrompt,
  webResultsToReferences,
  deriveQueryFromDraft,
} from "../lib/web.js";
import {
  normalizeOutputType,
  buildOutputIntent,
  visibilityForDraft,
  getOutputTypeLabel,
} from "../lib/output-intent.js";
import {
  normalizeEventType,
  getEventTypeLabel,
} from "../lib/event-type.js";
import { buildBasePrompt, detectRewriteClash } from "../lib/prompt-library/index.js";
import { applyDraftHouseStyle } from "../lib/qc/draft-house-style.mjs";
import { settlePublicDraft } from "../lib/style-guide/public-figures.mjs";
import { styleForRequest } from "../lib/style-guide/request-style.mjs";
import { splitMethodologyOutput } from "../lib/prompt-library/methodology-note.mjs";
import { appendContextSourceLine } from "../lib/prompt-library/compose.mjs";
import { pastFinalsRequested } from "../lib/past-finals.mjs";
import { draftingTextWithoutPlaceholders, ensurePressLayout, pressModelFields } from "../lib/press-dateline.mjs";
import { EMPTY_DRAFT_MESSAGE, isEmptyModelDraft, pressFieldsIncomplete } from "../lib/draft-empty.mjs";
import { referenceDateForDraft } from "../lib/text-tags.mjs";
import { appendPastFinalBlock, beginPastFinals, completePastFinals } from "../lib/past-finals-draft.mjs";
import { applyPlaceholderGuard } from "../lib/prompt-library/placeholder-guard.mjs";
import { resolveAuthoringOrganisationName } from "../lib/qc/first-person-actor.mjs";
import {
  countRewriteWords,
  lengthGapLine,
  lengthIsOff,
  lengthMissLine,
  lengthPromptLine,
  lengthTargetFromInstruction,
  rewriteTextUnchanged,
  UNCHANGED_RETRY_LINE,
} from "../lib/rewrite-length-target.mjs";


function safeJsonParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function stripSourcesUsedBlock(text) {
  if (typeof text !== "string") return "";
  const marker = "[SOURCES_USED]";
  const idx = text.lastIndexOf(marker);
  if (idx === -1) return text.trim();
  return text.slice(0, idx).trim();
}

function extractSourcesUsedRows(text, sessionSources = []) {
  if (typeof text !== "string") return [];
  const marker = "[SOURCES_USED]";
  const idx = text.lastIndexOf(marker);
  if (idx === -1) return [];

  const jsonPart = text.slice(idx + marker.length).trim();
  const parsed = safeJsonParse(jsonPart);
  const rows = Array.isArray(parsed?.sourcesUsedRows) ? parsed.sourcesUsedRows : [];
  const safeSessionSources = Array.isArray(sessionSources) ? sessionSources : [];
  const resolveSourceId = (row) => {
    const rowTitle = typeof row?.title === "string" ? row.title.trim() : "";
    const rowUrl = typeof row?.url === "string" ? row.url.trim() : "";
    if (!rowTitle && !rowUrl) return null;
    const matched = safeSessionSources.find((src) => {
      const srcName = typeof src?.name === "string" ? src.name.trim() : "";
      const srcUrl = typeof src?.url === "string" ? src.url.trim() : "";
      if (rowTitle && srcName && rowTitle === srcName) return true;
      if (rowUrl && srcUrl && rowUrl === srcUrl) return true;
      return false;
    });
    return matched?.id != null ? String(matched.id) : null;
  };

  return rows
    .filter((r) => r && typeof r === "object")
    .map((r) => ({
      title: typeof r.title === "string" ? r.title : "",
      url: typeof r.url === "string" ? r.url : "",
      snippet: typeof r.snippet === "string" ? r.snippet : "",
      usedFor: typeof r.usedFor === "string" ? r.usedFor : "",
      sourceId: resolveSourceId(r),
    }))
    .filter((r) => r.title || r.url || r.snippet);
}

function buildInternalApiUrl(req, path) {
  const explicitBase = typeof process.env.BRIGHTLINE_API_BASE_URL === "string" ? process.env.BRIGHTLINE_API_BASE_URL.trim() : "";
  if (explicitBase) return `${explicitBase.replace(/\/$/, "")}${path}`;

  const host = req?.headers?.host;
  if (!host || typeof host !== "string") return null;
  const protoHeader = req?.headers?.["x-forwarded-proto"];
  const protocol = typeof protoHeader === "string" && protoHeader.trim() ? protoHeader.split(",")[0].trim() : "https";
  return `${protocol}://${host}${path}`;
}

async function populateSourceUsageSummaries(req, rows, draftText) {
  if (!Array.isArray(rows) || rows.length === 0 || typeof fetch !== "function") return;
  const apiUrl = buildInternalApiUrl(req, "/api/summarize-source-usage");
  if (!apiUrl) return;
  const draftExcerpt = typeof draftText === "string" ? draftText.slice(0, 1000) : "";
  if (!draftExcerpt) return;

  const tasks = rows.map((row) => {
    const sourceName =
      (typeof row?.title === "string" && row.title.trim()) ||
      (typeof row?.name === "string" && row.name.trim()) ||
      "";
    const snippet = typeof row?.snippet === "string" ? row.snippet.trim() : "";

    row.usedFor = "";
    if (!sourceName || !snippet) return Promise.resolve("");

    const forwarded = forwardedBillableCall(req);
    return fetch(apiUrl, {
      method: "POST",
      headers: forwarded.headers,
      body: JSON.stringify({
        sourceName,
        snippet,
        draftText: draftExcerpt,
        ...(forwarded.reviewId ? { reviewId: forwarded.reviewId } : {}),
      }),
    })
      .then((resp) => (resp?.ok ? resp.json() : null))
      .then((payload) => {
        row.usedFor = typeof payload?.usedFor === "string" ? payload.usedFor : "";
        return row.usedFor;
      })
      .catch(() => {
        row.usedFor = "";
        return "";
      });
  });

  await Promise.allSettled(tasks);
}

// X3.1: Deterministic metrics for rewrite report
function countWords(text) {
  if (typeof text !== "string" || !text.trim()) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function countChars(text) {
  if (typeof text !== "string") return 0;
  return text.length;
}

// A5.13: Guards against low-signal instructions (e.g. "asdf")
// so the model does not invent behavior from meaningless input.
function normalizeRewriteInstructions(raw) {
  if (!raw || typeof raw !== "string") {
    return { text: "", ignored: false, reason: null };
  }

  const trimmed = raw.trim();

  if (!trimmed) {
    return { text: "", ignored: false, reason: null };
  }

  const alphaCount = (trimmed.match(/[a-zA-Z]/g) || []).length;
  const uniqueChars = new Set(trimmed).size;

  const looksGibberish =
    trimmed.length >= 6 &&
    alphaCount / trimmed.length < 0.6 &&
    uniqueChars < Math.min(4, trimmed.length);

  const shortWhitelist = [
    "shorter",
    "tighten",
    "expand",
    "clarify",
    "polish",
    "simplify",
  ];

  const isWhitelistedShort =
    trimmed.length <= 10 &&
    shortWhitelist.includes(trimmed.toLowerCase());

  if (looksGibberish && !isWhitelistedShort) {
    return {
      text: "",
      ignored: true,
      reason:
        "Instructions appeared to be low-signal placeholder text and were ignored.",
    };
  }

  return { text: trimmed, ignored: false, reason: null };
}

// Extract citation numbers from text (e.g., [1], [2] -> [1, 2])
function extractCitations(text) {
  if (typeof text !== "string") return [];
  const citationPattern = /\[(\d+)\]/g;
  const citations = new Set();
  let match;
  while ((match = citationPattern.exec(text)) !== null) {
    const num = parseInt(match[1], 10);
    if (num > 0) citations.add(num);
  }
  return Array.from(citations).sort((a, b) => a - b);
}

// Helper: Normalize number token (e.g., "5.2m" -> 5200000)
function normalizeNumberToken(str) {
  if (typeof str !== "string") return null;
  const cleaned = str.replace(/[,\s]/g, "").toLowerCase();
  const match = cleaned.match(/^([\d.]+)([kmbt]?)$/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  const unit = match[2];
  if (!Number.isFinite(num)) return null;
  const multipliers = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  return num * (multipliers[unit] || 1);
}

// Helper: Parse currency and large number mentions from text
function parseCurrencyMentions(text) {
  if (typeof text !== "string") return [];
  const mentions = [];
  
  // Patterns: $5.2m, USD 5m, S$5m, £5m, €5m, $700B, 700 billion, 0.7T
  // Pattern 1: Currency symbols with numbers ($5.2m, £5m, €5m)
  const symbolPattern = /([$£€¥])\s*([\d,]+(?:\.\d+)?)\s*([kmbt]?)\b/gi;
  let match;
  while ((match = symbolPattern.exec(text)) !== null) {
    const fullMatch = match[0];
    const numStr = match[2];
    const unit = (match[3] || "").toLowerCase();
    const value = normalizeNumberToken(numStr + unit);
    if (value === null) continue;
    
    const start = Math.max(0, match.index - 30);
    const end = Math.min(text.length, match.index + match[0].length + 30);
    const context = text.substring(start, end).toLowerCase();
    const approxKind = detectApproxKind(context);
    
    mentions.push({
      raw: fullMatch,
      value: value,
      unit: unit || "",
      approxKind: approxKind,
      context: match.index,
    });
  }
  
  // Pattern 2: Currency codes with numbers (USD 5m, SGD 5m)
  const codePattern = /\b(USD|SGD|GBP|EUR|JPY|AUD|CAD)\s+([\d,]+(?:\.\d+)?)\s*([kmbt]?)\b/gi;
  while ((match = codePattern.exec(text)) !== null) {
    const fullMatch = match[0];
    const numStr = match[2];
    const unit = (match[3] || "").toLowerCase();
    const value = normalizeNumberToken(numStr + unit);
    if (value === null) continue;
    
    const start = Math.max(0, match.index - 30);
    const end = Math.min(text.length, match.index + match[0].length + 30);
    const context = text.substring(start, end).toLowerCase();
    const approxKind = detectApproxKind(context);
    
    mentions.push({
      raw: fullMatch,
      value: value,
      unit: unit || "",
      approxKind: approxKind,
      context: match.index,
    });
  }
  
  // Pattern 3: Plain large numbers with units (700 billion, 0.7T)
  const unitMap = { thousand: "k", million: "m", billion: "b", trillion: "t" };
  const plainPattern = /\b([\d,]+(?:\.\d+)?)\s+(thousand|million|billion|trillion|k|m|b|t)\b/gi;
  while ((match = plainPattern.exec(text)) !== null) {
    const fullMatch = match[0];
    const numStr = match[1];
    const unit = (match[2] || "").toLowerCase();
    const normalizedUnit = unitMap[unit] || unit;
    const value = normalizeNumberToken(numStr + normalizedUnit);
    if (value === null) continue;
    
    const start = Math.max(0, match.index - 30);
    const end = Math.min(text.length, match.index + match[0].length + 30);
    const context = text.substring(start, end).toLowerCase();
    const approxKind = detectApproxKind(context);
    
    mentions.push({
      raw: fullMatch,
      value: value,
      unit: normalizedUnit || "",
      approxKind: approxKind,
      context: match.index,
    });
  }
  
  return mentions;
}

// Helper: Detect approximation kind from context
function detectApproxKind(context) {
  if (/\b(close to|nearly)\b/.test(context)) {
    return "close_to";
  } else if (/(about|around|roughly|approximately|~)/.test(context)) {
    return "approx";
  } else if (/(more than|over|at least|above)/.test(context)) {
    return "more_than";
  } else if (/(less than|under|at most|below)/.test(context)) {
    return "less_than";
  } else if (/(between|from|to|-|–|—)/.test(context)) {
    const rangeMatch = context.match(/([\d,]+(?:\.\d+)?)\s*(?:-|–|—|to)\s*([\d,]+(?:\.\d+)?)/);
    if (rangeMatch) {
      return "range";
    }
  }
  return "exact";
}

// Helper: Extract all numeric values from text (currency + plain large numbers)
function extractNumericValues(text) {
  if (typeof text !== "string") return [];
  const values = [];
  
  // Extract currency mentions
  const currencyMentions = parseCurrencyMentions(text);
  values.push(...currencyMentions.map((m) => m.value));
  
  // Extract plain large numbers (>= 10,000)
  const largeNumberPattern = /\b([\d,]+(?:\.\d+)?)\b/g;
  let match;
  while ((match = largeNumberPattern.exec(text)) !== null) {
    const numStr = match[1].replace(/,/g, "");
    const num = parseFloat(numStr);
    if (Number.isFinite(num) && num >= 10000) {
      values.push(num);
    }
  }
  
  return [...new Set(values)].sort((a, b) => a - b);
}

// Helper: Check if draft numeric claim is supported by uploaded context
function isNumericClaimSupported(draftMention, uploadedValues) {
  if (!Array.isArray(uploadedValues) || uploadedValues.length === 0) return false;
  if (!draftMention || typeof draftMention.value !== "number") return false;
  
  const draftValue = draftMention.value;
  const approxKind = draftMention.approxKind || "exact";
  
  for (const uploadedValue of uploadedValues) {
    if (typeof uploadedValue !== "number" || !Number.isFinite(uploadedValue)) continue;
    
    // Exact match
    if (draftValue === uploadedValue) return true;
    
    // Approximation tolerance
    if (approxKind === "approx") {
      // ±10% relative for amounts >= 10,000; ±2% for >= 100 million
      const threshold = uploadedValue >= 100_000_000 ? 0.02 : 0.10;
      const diff = Math.abs(draftValue - uploadedValue);
      const relativeDiff = diff / Math.max(uploadedValue, 1);
      if (relativeDiff <= threshold) return true;
      
      // Special: rounding to clean figures (e.g., $5.2m -> ~$5m)
      // If draft is a clean round number, use adjusted tolerance based on value size
      const isCleanRound = draftValue % (draftValue >= 1e9 ? 1e9 : draftValue >= 1e6 ? 1e6 : 1e3) === 0;
      if (isCleanRound) {
        const cleanRoundThreshold = draftValue < 100_000 ? 0.15 : 0.11; // ±15% for < 100k, ±11% otherwise
        if (relativeDiff <= cleanRoundThreshold) return true;
      }
    } else if (approxKind === "close_to") {
      // ±5% relative
      const diff = Math.abs(draftValue - uploadedValue);
      const relativeDiff = diff / Math.max(uploadedValue, 1);
      if (relativeDiff <= 0.05) return true;
    } else if (approxKind === "more_than") {
      // uploaded >= draft
      if (uploadedValue >= draftValue) return true;
    } else if (approxKind === "less_than") {
      // uploaded <= draft
      if (uploadedValue <= draftValue) return true;
    } else if (approxKind === "range") {
      // For ranges, we'd need to parse the range bounds
      // For now, check if uploaded is within ±20% of draft
      const diff = Math.abs(draftValue - uploadedValue);
      const relativeDiff = diff / Math.max(uploadedValue, 1);
      if (relativeDiff <= 0.20) return true;
    }
  }
  
  return false;
}

// Hybrid detection: flag only genuine uncited factual claims, not paraphrase
// Returns { unattributedEnrichment: boolean, notes: string|null, indicators: string[] }
function detectUnattributedEnrichment(draftText, webEnabled, usedReferenceIds, uploadedSources) {
  // If web not enabled or citations exist, no flag
  if (!webEnabled || usedReferenceIds.length > 0) {
    return { unattributedEnrichment: false, notes: null, indicators: [] };
  }

  // Build uploaded context string for comparison
  const uploadedContext = Array.isArray(uploadedSources)
    ? uploadedSources
        .map((s) => {
          if (typeof s === "string") return s;
          if (s && typeof s === "object") {
            return [s.name, s.title, s.url, s.content, s.text, s.snippet]
              .filter((x) => typeof x === "string")
              .join(" ");
          }
          return "";
        })
        .join(" ")
        .toLowerCase()
    : "";

  const draftLower = (typeof draftText === "string" ? draftText : "").toLowerCase();
  const indicators = [];
  const candidateFacts = [];

  // 1. Detect years/dates
  const yearPattern = /\b(19|20)\d{2}\b/g;
  const dateKeywords = /\b(ipo|acquired|founded|headquartered|established|launched|announced)\b/gi;
  const monthNames = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/gi;

  let match;
  while ((match = yearPattern.exec(draftText)) !== null) {
    const year = match[0];
    if (!uploadedContext.includes(year)) {
      candidateFacts.push({ type: "year", value: year, context: match.index });
    }
  }

  if (dateKeywords.test(draftText) || monthNames.test(draftText)) {
    const hasDateContext = dateKeywords.test(uploadedContext) || monthNames.test(uploadedContext);
    if (!hasDateContext) {
      candidateFacts.push({ type: "date_keyword", value: "date-related keyword" });
    }
  }

  // 2. Detect ticker/exchange patterns
  const exchangePattern = /\b(nyse|nasdaq|tsx|lse|hkex|asx)\s*:?\s*([A-Z]{1,5})\b/gi;
  const tickerPattern = /\b([A-Z]{1,5})\s*(?:on|listed on|trades on)\s*(nyse|nasdaq|tsx|lse|hkex|asx)\b/gi;

  if (exchangePattern.test(draftText) || tickerPattern.test(draftText)) {
    const hasExchangeContext = /(nyse|nasdaq|tsx|lse|hkex|asx)/i.test(uploadedContext);
    if (!hasExchangeContext) {
      candidateFacts.push({ type: "ticker", value: "exchange/ticker" });
    }
  }

  // 3. Detect large numbers / currency / percentages
  const currencyPattern = /\$\s*[\d,]+(?:\.[\d]{2})?\s*(?:billion|million|thousand)?/gi;
  const percentPattern = /\b(\d+(?:\.\d+)?)\s*%/g;
  const largeNumberPattern = /\b[\d,]+(?:\.[\d]+)?\s*(?:billion|million|thousand)\b/gi;

  // Check percentages with numeric paraphrase tolerance
  while ((match = percentPattern.exec(draftText)) !== null) {
    const percent = parseFloat(match[1]);
    const percentStr = match[0];
    const beforeMatch = draftText.substring(Math.max(0, match.index - 50), match.index).toLowerCase();
    const hasApproximation = /(about|around|roughly|approximately|close to|more than|less than|~|nearly|over|under)/.test(beforeMatch);

    // Check if exact value exists in uploaded context
    if (uploadedContext.includes(percentStr.toLowerCase()) || uploadedContext.includes(match[1])) {
      continue; // Supported
    }

    // Check numeric approximation tolerance
    if (hasApproximation) {
      // Extract nearby percentages from uploaded context
      const uploadedPercentPattern = /\b(\d+(?:\.\d+)?)\s*%/g;
      const uploadedPercents = [];
      let upMatch;
      while ((upMatch = uploadedPercentPattern.exec(uploadedContext)) !== null) {
        uploadedPercents.push(parseFloat(upMatch[1]));
      }

      // Check if any uploaded percent is within tolerance window
      let isSupported = false;
      for (const upPercent of uploadedPercents) {
        if (beforeMatch.includes("more than") || beforeMatch.includes("over")) {
          if (upPercent >= percent - 2) isSupported = true; // +/-2pp tolerance
        } else if (beforeMatch.includes("less than") || beforeMatch.includes("under")) {
          if (upPercent <= percent + 2) isSupported = true;
        } else if (beforeMatch.includes("close to") || beforeMatch.includes("nearly")) {
          if (Math.abs(upPercent - percent) <= 2) isSupported = true;
        } else if (beforeMatch.includes("~") || beforeMatch.includes("about") || beforeMatch.includes("around") || beforeMatch.includes("roughly") || beforeMatch.includes("approximately")) {
          if (Math.abs(upPercent - percent) <= 2) isSupported = true; // +/-2pp for percentages
        }
      }

      if (!isSupported) {
        candidateFacts.push({ type: "percent", value: percentStr, context: match.index });
      }
    } else {
      // No approximation language - exact number required
      candidateFacts.push({ type: "percent", value: percentStr, context: match.index });
    }
  }

  // Check currency and large numbers with paraphrase tolerance
  const draftCurrencyMentions = parseCurrencyMentions(draftText);
  const uploadedNumericValues = extractNumericValues(uploadedContext);
  
  if (draftCurrencyMentions.length > 0) {
    for (const mention of draftCurrencyMentions) {
      if (!isNumericClaimSupported(mention, uploadedNumericValues)) {
        candidateFacts.push({ 
          type: "currency", 
          value: mention.raw,
          context: mention.context 
        });
      }
    }
  } else if (currencyPattern.test(draftText) || largeNumberPattern.test(draftText)) {
    // Fallback: simple pattern check if parsing didn't catch it
    const draftAmounts = draftText.match(currencyPattern) || [];
    const hasAmountContext = draftAmounts.some((amt) => {
      const amtLower = amt.toLowerCase();
      return uploadedContext.includes(amtLower) || 
             uploadedContext.includes(amtLower.replace(/\$/g, "").trim());
    });
    if (!hasAmountContext && draftAmounts.length > 0) {
      candidateFacts.push({ type: "currency", value: "currency amount" });
    }
  }

  // 4. Detect strong external superlatives
  const superlativePattern = /\b(largest|#1|number one|market leader|world'?s (?:largest|biggest|most)|most|top \d+|leading|dominant)\b/gi;
  if (superlativePattern.test(draftText)) {
    const hasSuperlativeContext = superlativePattern.test(uploadedContext);
    if (!hasSuperlativeContext) {
      candidateFacts.push({ type: "superlative", value: "superlative claim" });
    }
  }

  // Filter out purely qualitative phrases (only flag if paired with factual anchors)
  const hasFactualAnchor = candidateFacts.some((f) => 
    f.type === "year" || f.type === "ticker" || f.type === "percent" || f.type === "currency"
  );

  // Trigger flag only if there are candidate unsupported facts with factual anchors
  if (candidateFacts.length > 0 && hasFactualAnchor) {
    const factTypes = [...new Set(candidateFacts.map((f) => f.type))];
    const currencyFacts = candidateFacts.filter((f) => f.type === "currency");
    const currencyNote = currencyFacts.length > 0 
      ? ` Numeric claim not found in uploaded sources: '${currencyFacts[0].value}'.`
      : "";
    
    indicators.push(...factTypes);
    return {
      unattributedEnrichment: true,
      notes: "This version includes at least one specific factual claim (e.g., a date/number/ticker) that does not appear in the uploaded sources and is not cited to a web source." + currencyNote,
      indicators: factTypes,
    };
  }

  return { unattributedEnrichment: false, notes: null, indicators: [] };
}

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,POST,OPTIONS", headers: ["x-brightline-diag"] })) return;
  const header = req?.headers?.["x-brightline-diag"] || null;
  const gateAllowsHeader = process.env.BRIGHTLINE_ALLOW_DIAG_HEADER === "1" || process.env.VERCEL_ENV !== "production";
  const envVerbose = process.env.BRIGHTLINE_DIAG_VERBOSE === "1";
  const diagVerbose = envVerbose || (gateAllowsHeader && header === "verbose");
  console.log("[A3.14.24][VERBOSE_EFFECTIVE]", { header, gateAllowsHeader, envVerbose, diagVerbose });

  if (req.method === "OPTIONS") return res.status(200).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (!(await beginBillableRequest(res, account, req))) return;
  enterRequestSpend();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const routeStartedAt = Date.now();
  const modelConfig = STAGE_MODELS["writing-rewrite"];
  beginRequestBudget({
    startedAt: routeStartedAt,
    maxDurationMs: FUNCTION_MAX_DURATION_MS,
    model: modelConfig.model,
  });
  if (!hasProviderApiKey(modelConfig.provider)) {
    await reportRouteFailure({
      account,
      route: "rewrite",
      req,
      status: 500,
      error: "Server is missing provider API key for writing-rewrite",
      startedAt: routeStartedAt,
    });
    return res.status(500).json({ ok: false, error: "Server is missing provider API key for writing-rewrite" });
  }

  try {
    const body = typeof req.body === "string" ? safeJsonParse(req.body) : req.body || {};
    const houseStyle = await styleForRequest(account, body);
    const text = typeof body.text === "string" ? body.text : "";
    
    // Accept legacy frontend payloads:
    // - instructions (preferred)
    // - notes (Phase 2 frontend)
    // - rewriteNotes (defensive)
    const instructionsRaw =
      (typeof body.instructions === "string" ? body.instructions : "") ||
      (typeof body.notes === "string" ? body.notes : "") ||
      (typeof body.rewriteNotes === "string" ? body.rewriteNotes : "");

    const normalized = normalizeRewriteInstructions(instructionsRaw);
    const rewriteInstructions = normalized.text;

    const modelId =
      typeof body.modelId === "string" && body.modelId.trim() ? body.modelId.trim() : modelConfig.model;
    const bannedWordsInstruction = "";
    const publicSearch = Boolean(body.publicSearch);
    const preparedSources = await sourcesForDraftPrompt(Array.isArray(body.sources) ? body.sources : []);
    if (preparedSources.error) return res.status(400).json({ ok: false, error: preparedSources.error });
    const sources = preparedSources.sources;
    // SPEC X2.0: Rewrite reuses same intent unless explicitly changed
    const outputType = normalizeOutputType(body.outputType ?? body.selectedTypes?.[0] ?? null);
    const visibility = visibilityForDraft(outputType, body.visibility ?? body.versionType ?? null);
    const rawEventType = typeof body.eventType === "string" ? body.eventType : (typeof body.scenario === "string" ? body.scenario : "");
    const eventType = normalizeEventType(rawEventType);
    const eventTypeLabel = getEventTypeLabel(eventType);
    // X3.2.3: Rewrite authority — value flow: body.maxWords → effectiveMaxWords → meta.outputIntent.maxWords.
    const documentMaxWords =
      typeof body.maxWords === "number" && Number.isFinite(body.maxWords) && body.maxWords >= 1
        ? Math.min(2000, Math.max(1, Math.floor(body.maxWords)))
        : null;
    const lengthTarget = lengthTargetFromInstruction(rewriteInstructions, countRewriteWords(text));
    const effectiveMaxWords = lengthTarget ?? documentMaxWords;

    const hasInstructions = typeof rewriteInstructions === "string" && rewriteInstructions.length > 0;
    const hasTarget = Number.isFinite(effectiveMaxWords);
    const isLengthOnly = !hasInstructions && hasTarget;

    if (!text.trim()) return res.status(400).json({ error: "Missing text" });
    if (!hasInstructions && !hasTarget) return res.status(400).json({ error: "Missing instructions or word limit" });

    let webResultsForPrompt = "";
    let webReferences = [];
    let web = { ok: false };

    if (publicSearch) {
      const query = deriveQueryFromDraft([rewriteInstructions, text].filter(Boolean).join("\n\n"));
      try {
        const results = await tavilySearch({ query, maxResults: 6 });
        webResultsForPrompt = formatWebResultsForPrompt(results);
        webReferences = webResultsToReferences(results?.results || []);
        web = results || { ok: false };
      } catch (e) {
        web = { ok: false, error: e?.message || String(e) };
        webResultsForPrompt = "";
        webReferences = [];
      }
    }

    const transactionDate =
      typeof body.transactionDate === "string" && body.transactionDate.trim()
        ? body.transactionDate.trim()
        : "";
    const referenceDate = referenceDateForDraft({
      requested: typeof body.referenceDate === "string" ? body.referenceDate : "",
      sources,
      transactionDate,
    });
    if (!referenceDate) {
      return res.status(400).json({ ok: false, error: "No date was found in the sources. Add the reference date." });
    }
    const investment =
      typeof body.investment === "string" && body.investment.trim() ? body.investment.trim() : "";
    const { basePromptText } = buildBasePrompt({
      outputType,
      visibility,
      eventType,
      referenceDate,
      transactionDate,
      investment,
      authoringOrganisation: resolveAuthoringOrganisationName(body?.authoringOrganisation),
      dealStatus: typeof body.dealStatus === "string" ? body.dealStatus : "",
      maxWords: effectiveMaxWords,
      houseStyle,
      styleChoices: houseStyle,
    });
    const systemPrompt = draftingTextWithoutPlaceholders([basePromptText, bannedWordsInstruction].filter(Boolean).join("\n\n"));

    // A5.13 HARD RULE: Prompt must use normalized instructions only. Raw instructions must never reach the model.
    const rewriteWinsLine =
      "User rewrite instructions are authoritative and override base guidance if they conflict (advisory conflicts may be reported, but do not block). Follow the instruction in full, including a request about structure. When the instruction says what the draft ends with, the last sentence is that point. When it says to leave something out, that thing is absent. An instruction does not drop a fact today's sources state unless it names that fact as something to leave out.";

    const promptBody = isLengthOnly
      ? `LENGTH-ONLY REWRITE: Change only the length, to the single length stated in the base guidance. Do not add new facts, change the tone beyond what the length requires, or add sections. Do not drop an essential point. Say it more briefly.

${rewriteWinsLine}

Follow the base guidance in the system message.

DRAFT:
${text}

SOURCES (for context only; do not add new content):
${sources.length ? JSON.stringify(sourcesForPrompt(sources), null, 2) : "(none)"}

Return ONLY valid JSON with no markdown or extra text:
{
  "draftText": "string",
  "rewriteReport": {
    "summary": "string (e.g. 'Length-only rewrite: adjusted to ~N words.')",
    "instructionChecklist": [],
    "warnings": [ "string" ]
  }
}
`.trim()
      : `
Rewrite the draft based on the instructions. Keep the same output format and visibility intent unless the instructions ask to change it.

${rewriteWinsLine}

Follow the base guidance in the system message.

INSTRUCTIONS:
${rewriteInstructions}
${lengthTarget != null ? lengthPromptLine(lengthTarget) : ""}

DRAFT:
${text}

WEB RESULTS:
${webResultsForPrompt || "(none)"}

SOURCES:
${sources.length ? JSON.stringify(sourcesForPrompt(sources), null, 2) : "(none)"}

${DRAFT_FACTS_LINE}

CRITICAL ATTRIBUTION RULES (HYBRID):
${publicSearch && webReferences.length > 0 ? `
ALLOWED WITHOUT CITATIONS (from uploaded sources):
- Paraphrasing or synthesizing uploaded memo content
- Qualitative summaries (e.g., "strong growth") when based on memo metrics
- Numeric approximations derived from memo values:
  * "about/around/roughly ~25%" (rounded nearby, e.g., if source has 23%)
  * "more than 20%" (conservative inequality, e.g., if source has 23%)
  * "less than 25%"
  * "approximately 20-25%" (range that INCLUDES the source number)
  * NOT allowed: ranges that exclude the source value or overly wide ranges

REQUIRE CITATIONS [n] when adding facts NOT in uploaded sources:
- Dates/timelines (IPO year, acquisition dates, founding dates)
- Exchange listings/tickers (NYSE: SHOP, NASDAQ: AAPL)
- New numeric facts not in memo (percentages, dollar amounts, counts)
- Market share rankings, "largest", "#1", competitors, regulatory status
- Any verifiable factual claim not present in uploaded sources

Rules:
- If you use factual information from web results, you MUST cite it with inline bracket citations [1], [2], etc.
- Citations must match the numbered web sources (e.g., [1] refers to the first web source listed above).
- If you cannot cite a new factual claim to a web source, DO NOT include that claim.
- You MAY paraphrase uploaded source content without citations.
` : `
- Use only information from the uploaded sources provided above.
- You may paraphrase and synthesize uploaded content freely.
`}

REWRITE REPORT (self-assessment, optional but requested):
After producing the revised draft, provide a brief machine-readable report:
- summary: 1 to 2 sentences in plain language describing what you did.
- instructionChecklist: for each distinct instruction from the user, one entry: { "instruction": "short phrase", "status": "done" | "partial" | "not_done", "notes": "string or null" }. If you could not fully comply, explain in notes (e.g., "instruction conflicts with evidence", "insufficient source support").
- warnings: array of strings (or empty). Include if you could not add requested facts due to missing source support, or if any instruction was only partially applied.
Do NOT claim that facts were added unless they are supported by the provided sources. If you could not comply with an instruction, say why in notes or warnings.

Return ONLY valid JSON with no markdown or extra text:
{
  "draftText": "string",
  "rewriteReport": {
    "summary": "string",
    "instructionChecklist": [ { "instruction": "string", "status": "done" | "partial" | "not_done", "notes": "string or null" } ],
    "warnings": [ "string" ]
  }
}
`.trim();

    let prompt = draftingTextWithoutPlaceholders(appendContextSourceLine(promptBody, sources));
    if (outputType === "PRESS_RELEASE") {
      prompt += "\n\nReturn the headline and the body as separate JSON fields named headline and body. Do not write FOR IMMEDIATE RELEASE in either field. Do not write a bracketed placeholder.";
    }
    let pastBegun = null;
    let pastReport = null;
    const callPastModel = (args) => callLLM({
      provider: args.provider || modelConfig.provider,
      model: args.model || modelId,
      temperature: args.temperature ?? 0.2,
      messages: args.messages,
      traceName: args.traceName,
      spanName: args.spanName,
      metadata: args.metadata,
    });
    if (pastFinalsRequested(body)) {
      pastBegun = await beginPastFinals({
        account,
        body,
        textType: eventType,
        outputType,
        investments: Array.isArray(body.investments) ? body.investments : [],
        sources,
        dates: houseStyle?.dates,
        callModel: callPastModel,
      });
      if (pastBegun?.error) {
        return res.status(400).json({ ok: false, error: pastBegun.error });
      }
      prompt = appendPastFinalBlock(prompt, pastBegun?.block);
    }
    const houseOpts = {
      outputType,
      authoringOrganisation: resolveAuthoringOrganisationName(body?.authoringOrganisation) || "",
      houseStyle,
      sources,
    };

    async function draftFromPrompt(userPrompt) {
      const completion = await callLLM({
        provider: modelConfig.provider,
        model: modelId,
        temperature: 0.2,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        traceName: "writing-rewrite",
        spanName: "writing-rewrite",
        metadata: { route: "rewrite" },
      });

      if (diagVerbose) {
        const rid = req?.body?.rid ?? req?.headers?.["x-request-id"] ?? null;
        const usage = completion?.usage;
        if (usage != null) {
          console.log("[DIAG][OPENAI_USAGE]", { rid, route: "rewrite", model: completion?.model ?? null, prompt_tokens: usage.inputTokens ?? null, completion_tokens: usage.outputTokens ?? null, total_tokens: (Number(usage.inputTokens) || 0) + (Number(usage.outputTokens) || 0) });
        } else {
          console.log("[DIAG][OPENAI_USAGE]", { rid, route: "rewrite", model: completion?.model ?? null, prompt_tokens: null, completion_tokens: null, total_tokens: null, usageMissing: true });
        }
      }

      let raw = completion?.text || "";
      const codeFence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/;
      const match = raw.match(codeFence);
      if (match) raw = match[1].trim();
      const parsed = safeJsonParse(raw) || {};
      const pressRelease = outputType === "PRESS_RELEASE";
      const laid = pressRelease ? pressModelFields(parsed) : "";
      if (pressRelease && pressFieldsIncomplete(parsed)) {
        console.error("[rewrite] press release did not return a headline and a body");
      }
      let draft = laid || (typeof parsed.draftText === "string" ? parsed.draftText.trim() : "");
      const used = extractSourcesUsedRows(draft, sources);
      const splitDraft = splitMethodologyOutput(stripSourcesUsedBlock(draft));
      draft = applyDraftHouseStyle(splitDraft.commentary, houseOpts);
      const needsRetry = isEmptyModelDraft(draft)
        || (pressRelease && pressFieldsIncomplete(parsed));
      return {
        finalDraftText: draft,
        methodologyNote: applyDraftHouseStyle(splitDraft.methodologyNote, houseOpts),
        sourcesUsedRows: used,
        parsed,
        needsRetry,
        empty: isEmptyModelDraft(draft),
      };
    }

    let produced = await draftFromPrompt(prompt);
    if (produced.needsRetry) {
      console.error("[rewrite] empty model output; retrying once");
      const retried = await draftFromPrompt(prompt);
      if (!retried.needsRetry || (!retried.empty && produced.empty) || !retried.empty) {
        produced = retried;
      }
      if (produced.empty) {
        console.error("[rewrite] empty model output after retry");
      }
    }
    const firstUnchanged = rewriteTextUnchanged(produced.finalDraftText, text);
    const firstOff = lengthTarget != null
      && produced.finalDraftText
      && lengthIsOff(countRewriteWords(produced.finalDraftText), lengthTarget);
    if (produced.finalDraftText && (firstUnchanged || firstOff)) {
      const extra = [];
      if (firstUnchanged) extra.push(UNCHANGED_RETRY_LINE);
      if (firstOff) extra.push(lengthGapLine(countRewriteWords(produced.finalDraftText), lengthTarget));
      const second = await draftFromPrompt(`${prompt}\n\n${extra.join("\n\n")}`);
      if (second.finalDraftText) produced = second;
    }
    let finalDraftText = produced.finalDraftText;
    const sourcesUsedRows = produced.sourcesUsedRows;
    let methodologyNote = produced.methodologyNote;
    if (pastBegun && !pastBegun.error) {
      const finished = await completePastFinals({
        draft: finalDraftText,
        methodologyNote,
        begun: pastBegun,
        sources,
        transactionDate,
        investment,
        houseStyle,
        callModel: callPastModel,
      });
      if (finished) {
        finalDraftText = finished.draft;
        methodologyNote = finished.methodologyNote;
        pastReport = finished.pastFinals;
      }
    }
    let publicFigureNote = "";
    const settledRewrite = await settlePublicDraft({
      draft: finalDraftText,
      sources,
      visibility,
      houseStyle,
      regenerate: async (figures) => {
        const named = figures.map((row) => row.surface).join(", ");
        const closeness = houseStyle?.confidentialFigures === "broad" ? "broad" : "close";
        const retry = await callLLM({
          provider: modelConfig.provider,
          model: modelId,
          temperature: 0,
          messages: [
            {
              role: "system",
              content: `Rewrite the draft for a public reader. The account approximates restricted figures ${closeness === "broad" ? "broadly, one step looser than the nearest round number" : "closely, at the nearest round number"}. These exact figures come from a restricted source and must not stay exact: ${named}. Approximate a revenue, a count, or a growth rate so the wording is true and natural. Leave out an investment amount, a valuation, a multiple, an IRR, a DPI, or a return, and keep each sentence complete. Do not leave a stub. Do not write "up significantly". Do not add facts. Return JSON only: {"draftText":"..."}.`,
            },
            { role: "user", content: finalDraftText },
          ],
          traceName: "writing-rewrite-public-figures",
          spanName: "writing-rewrite-public-figures",
          metadata: { route: "rewrite" },
        });
        const parsedRetry = safeJsonParse(retry?.text || "");
        return parsedRetry && typeof parsedRetry.draftText === "string" ? parsedRetry.draftText : "";
      },
    });
    if (settledRewrite.text) finalDraftText = applyDraftHouseStyle(settledRewrite.text, houseOpts);
    publicFigureNote = settledRewrite.note;
    const parsed = produced.parsed;
    if (outputType === "PRESS_RELEASE") {
      finalDraftText = ensurePressLayout(parsed, finalDraftText);
    }
    await populateSourceUsageSummaries(req, sourcesUsedRows, finalDraftText);

    if (isEmptyModelDraft(finalDraftText)) {
      await reportRouteFailure({
        account,
        route: "rewrite",
        req,
        status: 500,
        error: EMPTY_DRAFT_MESSAGE,
        startedAt: routeStartedAt,
      });
      return res.status(500).json({ ok: false, error: EMPTY_DRAFT_MESSAGE });
    }

    const guarded = applyPlaceholderGuard(finalDraftText, text, "Rewrite");
    if (!guarded.accepted) {
      await reportRouteFailure({
        account,
        route: "rewrite",
        req,
        status: 422,
        error: guarded.message,
        startedAt: routeStartedAt,
      });
      return res.status(422).json({
        ok: false,
        error: guarded.message,
        code: "PLACEHOLDER_IN_OUTPUT",
      });
    }

    // X3.1: Deterministic metrics (authoritative) — use final draft text
    const wordsBefore = countWords(text);
    const wordsAfter = countWords(finalDraftText);
    const lengthNotice = lengthTarget != null && lengthIsOff(wordsAfter, lengthTarget)
      ? lengthMissLine(wordsAfter, lengthTarget)
      : null;
    const charsBefore = countChars(text);
    const charsAfter = countChars(finalDraftText);
    const targetMaxWords = effectiveMaxWords;
    const wordsOverLimit =
      targetMaxWords == null ? null : Math.max(0, wordsAfter - targetMaxWords);

    // X3.1: Parse optional rewriteReport from model (best-effort)
    const rawReport = parsed.rewriteReport;
    let summary = "Rewrite completed.";
    let instructionChecklist = [];
    let warnings = null;

    // X3.1b: Conservative instruction matching — user must have requested the intent for item to be scored
    const normalizedInstructions = (rewriteInstructions || "").toLowerCase();
    const LENGTH_REGEX = /word|length|short|tight|reduce|expand/;
    const DETAIL_REGEX = /add|expand|more detail|elaborate|include/;
    const TONE_REGEX = /tone|formal|neutral|concise|punchy/;

    function userRequestedCategory(itemInstruction) {
      const lower = (itemInstruction || "").toLowerCase();
      if (LENGTH_REGEX.test(lower)) return LENGTH_REGEX.test(normalizedInstructions);
      if (DETAIL_REGEX.test(lower)) return DETAIL_REGEX.test(normalizedInstructions);
      if (TONE_REGEX.test(lower)) return TONE_REGEX.test(normalizedInstructions);
      return false;
    }

    if (rawReport && typeof rawReport === "object") {
      if (typeof rawReport.summary === "string" && rawReport.summary.trim()) {
        summary = rawReport.summary.trim();
      }
      if (Array.isArray(rawReport.instructionChecklist)) {
        instructionChecklist = rawReport.instructionChecklist
          .filter((item) => item && typeof item === "object" && typeof item.instruction === "string")
          .map((item) => {
            const instruction = String(item.instruction).trim() || "—";
            const rawStatus = ["done", "partial", "not_done"].includes(item.status) ? item.status : "partial";
            const requested = userRequestedCategory(instruction);
            const status = requested ? rawStatus : "not_requested";
            return {
              instruction,
              status,
              notes: typeof item.notes === "string" ? item.notes.trim() || null : null,
            };
          });
      }
      if (Array.isArray(rawReport.warnings) && rawReport.warnings.length > 0) {
        warnings = rawReport.warnings
          .filter((w) => typeof w === "string" && w.trim())
          .map((w) => w.trim());
      }
    } else {
      warnings = ["Rewrite report unavailable for this run."];
    }

    if (isLengthOnly && typeof summary === "string" && !summary.toLowerCase().includes("length-only")) {
      summary = `Length-only rewrite: adjusted to ~${effectiveMaxWords} words. ${summary}`.trim();
    }

    const EXTRACTION_WARNING_CANONICAL = "Source formatting limited deep extraction of some details.";
    if (Array.isArray(warnings) && warnings.length > 0) {
      warnings = warnings.map((w) =>
        typeof w === "string" && /source|formatting|extraction|pdf|limited.*detail/i.test(w) ? EXTRACTION_WARNING_CANONICAL : w
      );
    }

    // X3.1.0: Advisory clash warning when rewrite instructions likely conflict with base guidance (do not block).
    const clash = detectRewriteClash({ outputType, rewriteInstructions });
    if (clash.hasClash) {
      const label = getOutputTypeLabel(outputType);
      const advisory = `Rewrite instructions may conflict with base guidance for ${label} (e.g. voice/output-type). Proceeding with rewrite as requested.`;
      if (!Array.isArray(warnings)) warnings = [];
      warnings.push(advisory);
    }

    // A5.13: Explicit transparency for instruction handling.
    const rewriteReport = {
      summary,
      metrics: {
        wordsBefore,
        wordsAfter,
        charsBefore,
        charsAfter,
        targetMaxWords,
        wordsOverLimit,
      },
      wordTarget: effectiveMaxWords ?? null,
      isLengthOnly: isLengthOnly || undefined,
      instructionChecklist,
      warnings,
      instructionsReceived: instructionsRaw ?? "",
      instructionsUsed: rewriteInstructions,
      instructionsIgnored: normalized.ignored ? normalized.reason : null,
    };

    // Extract citations and derive usedReferenceIds
    const citations = extractCitations(finalDraftText);
    const usedReferenceIds = citations.filter((id) => 
      webReferences.some((ref) => ref.id === id)
    );

    // Detect unattributed enrichment (hybrid approach)
    const enrichmentResult = detectUnattributedEnrichment(
      finalDraftText,
      publicSearch,
      usedReferenceIds,
      sources
    );

    const flags = {
      unattributedEnrichment: Boolean(enrichmentResult.unattributedEnrichment),
      unattributedEnrichmentNotes: enrichmentResult.notes || null,
    };

    const outputIntent = buildOutputIntent(outputType, visibility);
    const metaOutputIntent = {
      outputType: outputIntent.outputType,
      visibility: outputIntent.visibility,
      outputTypeLabel: outputIntent.outputTypeLabel,
      visibilityLabel: outputIntent.visibilityLabel,
    };
    // X3.2.3: Version meta from rewrite only — effectiveMaxWords (new target or preserved prior). Never from generate cap or previousVersion.
    if (effectiveMaxWords != null) {
      metaOutputIntent.maxWords = effectiveMaxWords;
    }

    return res.status(200).json({
      ok: true,
      draftText: finalDraftText,
      unchanged: rewriteTextUnchanged(finalDraftText, text),
      methodologyNote,
      publicFigureNote,
      ...(pastReport ? { pastFinals: pastReport } : {}),
      lengthNotice,
      sourcesUsedRows,
      meta: {
        outputIntent: metaOutputIntent,
        eventType,
        eventTypeLabel,
        rewriteReport,
      },
      sourcesUsed: {
        web: {
          enabled: Boolean(publicSearch),
          used: Boolean(publicSearch === true && web.ok && webReferences.length),
          provider: "tavily",
          query: web?.query || null,
          references: webReferences,
          usedReferenceIds: usedReferenceIds.length > 0 ? usedReferenceIds : [],
        },
        flags,
      },
    });
  } catch (err) {
    const plain = draftErrorFromProvider(err);
    const status = plain ? 400 : 500;
    const message = plain || err?.message || "Rewrite failed";
    await reportRouteFailure({
      account,
      route: "rewrite",
      req,
      status,
      error: message,
      startedAt: routeStartedAt,
    });
    if (plain) return res.status(400).json({ ok: false, error: plain });
    return res.status(500).json({ ok: false, error: message });
  } finally {
    await endBillableRequest({ account, route: "rewrite", req, spend: getLlmSpend() });
    await flushObservability();
  }
}

export default withCors(handler, { problemRoute: "rewrite" });
