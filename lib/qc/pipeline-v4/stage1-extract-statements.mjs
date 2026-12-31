// Pipeline v4 — Stage 1: sentence extraction (QC rebuild).
// LLM split with strict validation; deterministic fallback matches v3 behaviour.

import { extractStatements as extractStatementsDeterministic } from "../../extract-statements.mjs";
import { locateStatements } from "../locate-statement.mjs";
import { callLLM, calculateLlmCostUsd, hasProviderApiKey, logCanaryScore } from "../../observability.js";
import {
  getCacheVersion,
  hashPromptContent,
  mergeUsage,
  withLlmCache,
} from "../llm-cache.mjs";
import { STAGE_MODELS, cacheModelId, llmArgsForStage } from "../model-config.mjs";
import { isOwnViewWithoutFact } from "../own-view.mjs";

export const STAGE1_SYSTEM_PROMPT = `
You split a draft into complete sentences.
Return ONLY a JSON object in this exact shape:
{ "statements": [ { "text": "First sentence.", "isClaim": true }, { "text": "Second sentence.", "isClaim": true } ] }

Constraints:
• Do not split within a sentence
• Do not merge sentences
• Do not rephrase any sentence
• Do not introduce any content not present in the draft
• Preserve all numbers, percentages, currency figures, and proper nouns exactly as they appear
• Return every sentence in the draft — omit nothing
• For each sentence, set "isClaim" to true or false.
• "isClaim": false ONLY when the ENTIRE sentence is structural with no verifiable content — a salutation ("Dear investors,"), a sign-off or closing courtesy, including a closing line that only expresses the writer's thanks or confidence in the team or the opportunity and says further updates will follow, with no figure, date, action, timing or outcome, a bare transition with no facts ("Three people deserve particular credit."), or a standalone header or label.
• A closing that only states the writer's own next step is the same kind of non-claim, even when it names a company or an asset: "We will write again when Kestrel reports on the stake it holds." and "We will keep you informed". It is a claim when that closing also gives a date, a figure, or a status, as in "We will report the final proceeds of EUR 560 million in January."
• "isClaim": true for everything else, including any sentence that contains a number, name, date, factual assertion, forward-looking statement, or recommendation — even if it also contains structural text. A name on its own does not make a next-step closing a claim. When a sentence mixes structural text and a verifiable claim, it is a claim (true).
• When uncertain, set "isClaim": true.
`.trim();

function safeJsonParse(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    try {
      return JSON.parse(jsonMatch[0]);
    } catch {
      return null;
    }
  }
}

function validateAndMapLlmStatements(draftText, statementTexts) {
  const draft = typeof draftText === "string" ? draftText : "";
  const spans = locateStatements(draft, statementTexts);
  const errors = [];
  const statements = [];

  for (let i = 0; i < statementTexts.length; i += 1) {
    const rawText = typeof statementTexts[i] === "string" ? statementTexts[i] : "";
    if (!rawText.trim()) {
      errors.push(`statement ${i}: empty text`);
      return { ok: false, errors };
    }
    const span = spans[i];
    if (!span) {
      errors.push(`statement ${i}: not in the draft`);
      return { ok: false, errors };
    }
    statements.push({
      index: i,
      text: draft.slice(span.start, span.end),
      charStart: span.start,
      charEnd: span.end,
      attempt: "llm",
    });
  }

  return { ok: true, statements, errors: [] };
}

function mapWithExactSearchOnly(draftText, statementTexts) {
  const draft = typeof draftText === "string" ? draftText : "";
  const spans = locateStatements(draft, statementTexts);
  const out = [];
  for (let i = 0; i < statementTexts.length; i += 1) {
    const span = spans[i];
    if (!span) continue;
    out.push({
      text: draft.slice(span.start, span.end),
      startChar: span.start,
      endChar: span.end,
    });
  }
  return out;
}

function fallbackExtract(draftText) {
  const splitResult = extractStatementsDeterministic({
    mode: "draft",
    text: typeof draftText === "string" ? draftText : "",
    opts: { engine: "v2" },
  });
  const candidates = Array.isArray(splitResult?.candidates) ? splitResult.candidates : [];
  if (candidates.length === 0) {
    throw new Error("stage1: fallback splitter returned empty result");
  }
  const mapped = mapWithExactSearchOnly(draftText, candidates);
  if (mapped.length === 0) {
    throw new Error("stage1: fallback splitter returned empty result");
  }
  if (mapped.length !== candidates.length) {
    throw new Error("stage1: fallback splitter returned empty result");
  }
  return mapped;
}

function toFallbackResult(draftText, errors, { llmRejected = false, logReason = null } = {}) {
  const reasonStr = errors.length > 0 ? errors.join("; ") : logReason || "deterministic splitter";
  if (llmRejected) {
    console.warn(`[stage1] LLM response rejected, using fallback. Reasons: ${reasonStr}`);
  } else {
    console.warn(`[stage1] using fallback. Reasons: ${reasonStr}`);
  }
  try {
    const mapped = fallbackExtract(draftText);
    const partitioned = partitionClaimStatements(mapped.map((m, index) => ({
      index,
      text: m.text,
      charStart: m.startChar,
      charEnd: m.endChar,
      attempt: "fallback",
      isClaim: true,
    })));
    if (partitioned.droppedNonClaims.length > 0) {
      console.log(
        `[stage1] dropped ${partitioned.droppedNonClaims.length} non-claim statement(s) (salutations/closings/transitions)`
      );
    }
    return {
      statements: partitioned.statements.map((statement, index) => ({
        index,
        text: statement.text,
        charStart: statement.charStart,
        charEnd: statement.charEnd,
        attempt: statement.attempt,
      })),
      droppedNonClaims: partitioned.droppedNonClaims,
      source: "fallback",
      errors,
    };
  } catch (e) {
    const msg = e?.message || String(e);
    return {
      statements: [],
      droppedNonClaims: [],
      source: "fallback",
      errors: errors.length > 0 ? [...errors, msg] : [msg],
    };
  }
}

function isValidLlmPayload(parsed) {
  if (!parsed || typeof parsed !== "object") return false;
  if (!Array.isArray(parsed.statements)) return false;
  if (parsed.statements.length === 0) return false;
  for (const item of parsed.statements) {
    if (!item || typeof item !== "object") return false;
    if (typeof item.text !== "string" || !item.text.trim()) return false;
  }
  return true;
}

const OWN_NEXT_STEP = /\bwe will (?:write again|keep you informed|keep investors informed|be in touch|update you|write to you|write with (?:an|a further) update)\b/i;
const CHECKABLE_FACT = /\d|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|quarter)\b|\b(?:completed|signed|agreed|closed)\b/i;

/** True when the text has at least one letter or digit. */
export function hasLettersOrDigits(text) {
  return /[A-Za-z0-9]/.test(typeof text === "string" ? text : "");
}

/** The existing isClaim rule, applied in code so a run cannot flip it. */
export function resolveIsClaim(text, modelSaidClaim) {
  const body = typeof text === "string" ? text : "";
  // B616: a line with no letters or digits is never a claim.
  if (!hasLettersOrDigits(body)) return false;
  if (isOwnViewWithoutFact(body)) return false;
  if (CHECKABLE_FACT.test(body)) return true;
  if (OWN_NEXT_STEP.test(body)) return false;
  return modelSaidClaim !== false;
}

export function partitionClaimStatements(statements) {
  const classified = (Array.isArray(statements) ? statements : []).map((statement) => ({
    ...statement,
    isClaim: resolveIsClaim(statement?.text, statement?.isClaim !== false),
  }));
  const kept = classified.filter((statement) => statement.isClaim !== false);
  if (classified.length > 0 && kept.length === 0) {
    return { statements: classified, droppedNonClaims: [], keptAll: true };
  }
  const droppedNonClaims = classified
    .filter((statement) => statement.isClaim === false)
    .map((statement) => {
      const empty = !hasLettersOrDigits(statement.text);
      const ownView = !empty && isOwnViewWithoutFact(statement.text);
      return {
        text: statement.text,
        charStart: statement.charStart,
        charEnd: statement.charEnd,
        reason: empty ? "not_a_claim" : ownView ? "own_view" : "not_a_claim",
        reasonText: empty
          ? "Not checked as a claim (no letters or digits)."
          : ownView
            ? "A view, not checked against the sources."
            : "Not checked as a claim (heading, salutation, or transition).",
      };
    });
  return { statements: kept, droppedNonClaims, keptAll: false };
}

function extractStatementTextsFromPayload(parsed) {
  const statementTexts = [];
  const claimFlags = [];
  for (const item of parsed.statements) {
    statementTexts.push(item.text);
    claimFlags.push(item.isClaim === false ? false : true);
  }
  return { statementTexts, claimFlags };
}

function usageFromCompletion(completion) {
  return {
    inputTokens: Number(completion?.usage?.inputTokens) || 0,
    outputTokens: Number(completion?.usage?.outputTokens) || 0,
  };
}

function costFromCompletion(stageModel, completion) {
  return calculateLlmCostUsd(stageModel.provider, stageModel.model, completion?.usage);
}

function fingerprintFromCompletion(completion) {
  const raw = completion?.raw;
  if (!raw || typeof raw !== "object") return null;
  if (!Object.prototype.hasOwnProperty.call(raw, "system_fingerprint")) return null;
  if (raw.system_fingerprint === undefined || raw.system_fingerprint === null) return null;
  return String(raw.system_fingerprint);
}

async function extractStatementsLive({ safeDraft, trace, stageModel }) {
  const llmMetadata = { stage: "stage1-extract-statements" };
  let usage = { inputTokens: 0, outputTokens: 0 };
  let costUsd = 0;
  let systemFingerprint = null;

  async function callStage1Llm() {
    return callLLM({
      ...llmArgsForStage("stage1-splitting"),
      temperature: 0,
      responseFormat: "json",
      messages: [
        { role: "system", content: STAGE1_SYSTEM_PROMPT },
        { role: "user", content: safeDraft },
      ],
      traceId: trace,
      traceName: "qc-run",
      spanName: "stage1-extract-statements",
      metadata: llmMetadata,
    });
  }

  let completion = await callStage1Llm();
  usage = mergeUsage(usage, usageFromCompletion(completion));
  costUsd += costFromCompletion(stageModel, completion);
  systemFingerprint = fingerprintFromCompletion(completion);
  let parsed = safeJsonParse(completion?.text ?? "");
  if (!isValidLlmPayload(parsed)) {
    completion = await callStage1Llm();
    usage = mergeUsage(usage, usageFromCompletion(completion));
    costUsd += costFromCompletion(stageModel, completion);
    systemFingerprint = fingerprintFromCompletion(completion) || systemFingerprint;
    parsed = safeJsonParse(completion?.text ?? "");
  }

  if (!isValidLlmPayload(parsed)) {
    const reasons = ["LLM output invalid JSON or schema after retry (expected { statements: [{ text }] })"];
    if (trace) {
      logCanaryScore({
        traceId: trace,
        name: "stage1_validation_rejected",
        value: 1,
        comment: reasons.join("; "),
      });
    }
    return {
      ...toFallbackResult(safeDraft, reasons, { llmRejected: true }),
      usage,
      costUsd,
      systemFingerprint,
    };
  }

  const { statementTexts, claimFlags } = extractStatementTextsFromPayload(parsed);
  const validation = validateAndMapLlmStatements(safeDraft, statementTexts);
  if (!validation.ok) {
    const reasons = validation.errors;
    if (trace) {
      logCanaryScore({
        traceId: trace,
        name: "stage1_validation_rejected",
        value: 1,
        comment: reasons.join("; "),
      });
    }
    return {
      ...toFallbackResult(safeDraft, reasons, { llmRejected: true }),
      usage,
      costUsd,
      systemFingerprint,
    };
  }

  const classifiedStatements = validation.statements.map((statement, i) => ({
    ...statement,
    isClaim: claimFlags[i] !== false,
  }));
  const partitioned = partitionClaimStatements(classifiedStatements);
  if (partitioned.keptAll) {
    console.log("[stage1] all statements classified non-claim; keeping all to avoid empty result");
  } else if (partitioned.droppedNonClaims.length > 0) {
    console.log(
      `[stage1] dropped ${partitioned.droppedNonClaims.length} non-claim statement(s) (salutations/closings/transitions)`
    );
  }
  const finalStatements = partitioned.statements;
  const droppedNonClaims = partitioned.droppedNonClaims;

  return {
    statements: finalStatements.map((statement, index) => ({
      index,
      text: statement.text,
      charStart: statement.charStart,
      charEnd: statement.charEnd,
      attempt: statement.attempt,
    })),
    droppedNonClaims,
    source: "llm",
    errors: [],
    usage,
    costUsd,
    systemFingerprint,
  };
}

/**
 * @param {{ draftText: string, traceId?: string }} params
 * @returns {Promise<{ statements: Array<{ index: number, text: string, charStart: number, charEnd: number, attempt: string }>, source: string, errors: string[] }>}
 */
export async function extractStatements({ draftText, traceId }) {
  const safeDraft = typeof draftText === "string" ? draftText : "";
  const trace = typeof traceId === "string" && traceId.trim() ? traceId.trim() : undefined;

  if (!safeDraft.trim()) {
    return { statements: [], source: "fallback", errors: [] };
  }

  const stageModel = STAGE_MODELS["stage1-splitting"];
  if (!stageModel || !hasProviderApiKey(stageModel.provider)) {
    return toFallbackResult(safeDraft, [], {
      llmRejected: false,
      logReason: "no provider API key for stage1-splitting",
    });
  }

  return withLlmCache({
    parts: {
      stage: "stage1",
      inputText: safeDraft,
      parentSentence: null,
      sourceText: null,
      promptHash: hashPromptContent(STAGE1_SYSTEM_PROMPT),
      modelId: cacheModelId(stageModel),
      temperature: 0,
      seed: null,
      cacheVersion: getCacheVersion(),
    },
    liveCall: () => extractStatementsLive({ safeDraft, trace, stageModel }),
  });
}
