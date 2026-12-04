import { logCanaryScore } from "../observability.js";
import { concernContent, dropsFromRewrites, dropsFromSilences, pushDrop } from "./drop-record.mjs";
import { judgeEditorialDuplication } from "./editorial-duplication-judge.mjs";
import { dropForwardLookingInExcerpt, recomputeV4EditorialVerdictFromConcerns } from "./editorial-compliance-reviewer.mjs";
import { splitHouseStyle } from "./house-style.mjs";
import { computeCardMateriality } from "./materiality.mjs";
import {
  dropNarrativeCoherenceConcerns,
  isNarrativeCoherenceEnabled,
} from "./narrative-coherence.mjs";
import {
  buildFramingFidelityConcern,
  collectFramingEvidence,
  detectFramingFidelity,
} from "./framing-fidelity.mjs";
import {
  buildSourceRecencyConcern,
  detectSourceRecency,
  formatAgeFromDates,
  selectRecencySource,
} from "./source-recency.mjs";
import { applyEnsuredSpans } from "./locate-statement.mjs";
import { sourceRecencyForReader } from "./reader-reason.mjs";
import { dropSharedPhrase } from "./same-phrase.mjs";
import { applySourceDatelineToCard } from "./source-dateline.mjs";
import { sealReaderCard } from "./reader-prose-guard.mjs";
import { pushRewrite } from "./classification-rewrite.mjs";
import { evidenceLine, quoteIsVerbatim } from "./evidence-line.mjs";
import { gateExcerpt, rewriteSpanFromSource, firstLocatableSpanExcerpt, sourceTextForLabel } from "./excerpt-locate.mjs";
import {
  applyOmissionConflictInvariant,
  markConfirmingInsideConflict,
  stripContrastiveOnConfirmingSentences,
  stripOmissionOverclaimWhenDisplayed,
} from "./card-honesty.mjs";
import { trimExcerptTo300, widestHeldPassage } from "./pipeline-v4/stage4-select-excerpts.mjs";
import { figurePairSilences } from "./pipeline-v4/confirming-passage-disagrees.mjs";
import { locateClaimSentencesInSources, storedExcerpt, QUOTE_GAP_MARK } from "./excerpt-sentences.mjs";
import { fillSecondExcerpt, finalizeConflictSlot, isDistinctExcerpt } from "./excerpt-pair.mjs";
import { applyScaleCauseCheck } from "./scale-cause.mjs";
import { logCheckNotReviewed, NOT_REVIEWED_REASONS } from "./not-reviewed-reason.mjs";
import { resolveAuthoringOrganisationName } from "./first-person-actor.mjs";
import {
  isPartialCard,
  matchExplanationsFromMatches,
  notReviewedReasonFromMatches,
  partialGroundFromCard,
  partialGroundFromMatches,
  pushSilence,
  scrubConcernList,
} from "./worked-record.mjs";
import {
  applyEditorialSourceAwareness,
  matchedPassagesFromCard,
} from "./editorial-source-awareness.mjs";
import {
  appendSourceStatedClauses,
  buildClaimInventory,
  dropMatchTheSourceSentences,
  fillQuoteWithoutComment,
} from "./commentary-inventory.mjs";
import { applyActorOfTheAction } from "./actor-of-the-action.mjs";
import { applyRolePartyCheck } from "./role-party.mjs";
const SUPPRESSED_CONCERN_TEXT_MAX_LEN = 200;

/** R5.2: Minimum overlap (as fraction of longer span) to treat two concerns as duplicates. */
const DUPLICATE_OVERLAP_THRESHOLD = 0.8;

/** R5.2(a): Minimum token-set Jaccard similarity to treat two concerns under the same
 *  concernCode as substantive duplicates, applied within a merge group before numbering.
 */
const DUPLICATE_TEXT_SIMILARITY_THRESHOLD = 0.85;

const ROMAN_LIST_LABELS = ["(i)", "(ii)", "(iii)", "(iv)", "(v)"];

function storeExcerptOnSource(excerpt, sources) {
  if (!excerpt || typeof excerpt.passage !== "string" || !excerpt.passage.trim()) return excerpt;
  const src = sourceTextForLabel(sources, excerpt.sourceLabel);
  if (!src) return excerpt;
  const stored = storedExcerpt(excerpt.passage, src, excerpt.start);
  if (!stored) {
    if (/…|\.\.\./.test(excerpt.passage)) return { ...excerpt, passage: null, lineIds: null };
    return excerpt;
  }
  return {
    ...excerpt,
    passage: stored.parts[0],
    parts: stored.parts,
    start: stored.start,
    end: stored.end,
    lineIds: stored.lineIds,
    excerptLead: stored.excerptLead,
    excerptTail: stored.excerptTail,
    excerptCut: stored.excerptCut,
  };
}

function normaliseConcernText(...parts) {
  return parts
    .filter((p) => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.toLowerCase())
    .join(" ")
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function concernTextSimilarity(textA, textB) {
  const tokensA = new Set(textA.split(" ").filter(Boolean));
  const tokensB = new Set(textB.split(" ").filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) if (tokensB.has(t)) intersection += 1;
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function getConcernSpans(concern) {
  const span = concern?.span;
  if (!span) return [];
  if (Array.isArray(span)) {
    return span.filter(
      (s) => s && Number.isFinite(s.startChar) && Number.isFinite(s.endChar)
    );
  }
  if (Number.isFinite(span.startChar) && Number.isFinite(span.endChar)) {
    return [span];
  }
  return [];
}

function dedupeIdenticalSpans(spans) {
  const seen = new Set();
  const out = [];
  for (const s of spans) {
    const key = `${s.startChar}:${s.endChar}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function romanListLabel(index) {
  if (index < ROMAN_LIST_LABELS.length) return ROMAN_LIST_LABELS[index];
  return ROMAN_LIST_LABELS[ROMAN_LIST_LABELS.length - 1];
}

function ensureTerminalPunctuation(text) {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return t;
  if (/[.!?]$/.test(t)) return t;
  return `${t}.`;
}

/**
 * R5.2: True if any span pair overlaps by at least `threshold` of the longer span.
 * @param {Array<{ startChar: number, endChar: number }>} spansA
 * @param {Array<{ startChar: number, endChar: number }>} spansB
 */
function detectSpanOverlap(spansA, spansB, threshold = DUPLICATE_OVERLAP_THRESHOLD) {
  if (!Array.isArray(spansA) || !Array.isArray(spansB)) return false;
  for (const spanA of spansA) {
    for (const spanB of spansB) {
      const overlapStart = Math.max(spanA.startChar, spanB.startChar);
      const overlapEnd = Math.min(spanA.endChar, spanB.endChar);
      const overlapLength = Math.max(0, overlapEnd - overlapStart);
      const lenA = spanA.endChar - spanA.startChar;
      const lenB = spanB.endChar - spanB.startChar;
      const longerLength = Math.max(lenA, lenB);
      if (longerLength > 0 && overlapLength / longerLength >= threshold) {
        return true;
      }
    }
  }
  return false;
}

/**
 * R5.2: Group concern indices that share span overlap (union-find). Size-1 groups are non-duplicates.
 * @param {unknown[]} concerns
 * @returns {number[][]}
 */
function detectDuplicateGroups(concerns) {
  const n = Array.isArray(concerns) ? concerns.length : 0;
  if (n === 0) return [];
  const spansByIndex = concerns.map((c) => getConcernSpans(c));
  const parent = Array.from({ length: n }, (_, i) => i);

  function find(i) {
    let root = i;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root]];
      root = parent[root];
    }
    return root;
  }

  function union(i, j) {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[rj] = ri;
  }

  for (let i = 0; i < n; i++) {
    if (spansByIndex[i].length === 0) continue;
    for (let j = i + 1; j < n; j++) {
      if (spansByIndex[j].length === 0) continue;
      if (detectSpanOverlap(spansByIndex[i], spansByIndex[j])) {
        union(i, j);
      }
    }
  }

  const byRoot = new Map();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push(i);
  }

  return [...byRoot.values()].sort((a, b) => Math.min(...a) - Math.min(...b));
}

function buildConcernTextForJudge(concern) {
  const concernText =
    typeof concern?.concernText === "string" ? concern.concernText.trim() : "";
  if (concernText) return concernText;
  const note = typeof concern?.note === "string" ? concern.note.trim() : "";
  const direction =
    typeof concern?.suggestedDirection === "string"
      ? concern.suggestedDirection.trim()
      : "";
  return [note, direction].filter(Boolean).join(" ");
}

function truncateConcernText(text, maxLen = SUPPRESSED_CONCERN_TEXT_MAX_LEN) {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t || t.length <= maxLen) return t;
  return `${t.slice(0, maxLen)}…`;
}

function buildNormalisedConcernText(concern) {
  const note = typeof concern?.note === "string" ? concern.note.trim() : "";
  const concernText =
    typeof concern?.concernText === "string" ? concern.concernText.trim() : "";
  const direction =
    typeof concern?.suggestedDirection === "string"
      ? concern.suggestedDirection.trim()
      : "";
  return normaliseConcernText(note || concernText, direction);
}

function emitSingleConcernShape(concern) {
  const out = {
    concernCode: concern?.concernCode,
    category: concern?.category,
  };
  const note = typeof concern?.note === "string" ? concern.note.trim() : "";
  if (note) out.note = note;
  const direction =
    typeof concern?.suggestedDirection === "string"
      ? concern.suggestedDirection.trim()
      : "";
  if (direction) out.suggestedDirection = direction;
  const rewrite =
    typeof concern?.suggestedRewrite === "string" ? concern.suggestedRewrite.trim() : "";
  if (rewrite) out.suggestedRewrite = rewrite;
  const concernText =
    typeof concern?.concernText === "string" ? concern.concernText.trim() : "";
  if (concernText) out.concernText = concernText;
  const spans = dedupeIdenticalSpans(getConcernSpans(concern));
  if (spans.length > 0) out.span = spans;
  return out;
}

/**
 * R5.2: Merge a duplicate group into one concern (or return unchanged when group size is 1).
 * @param {object[]} concerns
 * @param {number[]} indices
 * @returns {{ concern: object, survivorCount: number }}
 */
function mergeConcernGroup(concerns, indices) {
  if (!Array.isArray(indices) || indices.length <= 1) {
    const idx = Array.isArray(indices) && indices.length === 1 ? indices[0] : 0;
    return { concern: concerns[idx] ?? concerns[0], survivorCount: 1 };
  }

  let ordered = [...indices].sort((a, b) => a - b);
  const primaryIdx = ordered[0];
  const primary = concerns[primaryIdx];

  // R5.2(a): drop functionally-identical concerns under the same rule before numbering,
  // so "(i) ... (ii) ..." renders only when concerns are substantively different.
  const survivorMeta = [];
  const dedupedOrdered = [];
  for (const idx of ordered) {
    const c = concerns[idx];
    const concernCode = typeof c?.concernCode === "string" ? c.concernCode : "";
    const normalisedText = buildNormalisedConcernText(c);
    const isSubstantiveDuplicate = survivorMeta.some(
      (prev) =>
        prev.concernCode === concernCode &&
        concernTextSimilarity(prev.normalisedText, normalisedText) >=
          DUPLICATE_TEXT_SIMILARITY_THRESHOLD
    );
    if (!isSubstantiveDuplicate) {
      dedupedOrdered.push(idx);
      survivorMeta.push({ concernCode, normalisedText });
    }
  }
  ordered = dedupedOrdered;

  if (ordered.length === 1) {
    return { concern: emitSingleConcernShape(concerns[ordered[0]]), survivorCount: 1 };
  }

  const noteParts = [];
  const directionParts = [];
  const concernTextParts = [];
  const allSpans = [];
  let suggestedRewrite;

  for (let i = 0; i < ordered.length; i++) {
    const c = concerns[ordered[i]];
    const label = romanListLabel(i);
    const note = typeof c?.note === "string" ? c.note.trim() : "";
    if (note) noteParts.push(`${label} ${note}`);

    const direction =
      typeof c?.suggestedDirection === "string" ? c.suggestedDirection.trim() : "";
    if (direction) directionParts.push(`${label} ${direction}`);

    if (!suggestedRewrite) {
      const rw =
        typeof c?.suggestedRewrite === "string" ? c.suggestedRewrite.trim() : "";
      if (rw) suggestedRewrite = rw;
    }

    for (const s of getConcernSpans(c)) {
      allSpans.push(s);
    }

    let textPart = note ? ensureTerminalPunctuation(note) : "";
    if (direction) {
      const dirPart = ensureTerminalPunctuation(direction);
      textPart = textPart ? `${textPart} ${dirPart}` : dirPart;
    }
    if (textPart) concernTextParts.push(`${label} ${textPart}`);
  }

  const merged = {
    concernCode: primary?.concernCode,
    category: primary?.category,
    note: noteParts.join(" "),
  };

  if (directionParts.length > 0) {
    merged.suggestedDirection = directionParts.join(" ");
  }
  if (suggestedRewrite) {
    merged.suggestedRewrite = suggestedRewrite;
  }
  const dedupedSpans = dedupeIdenticalSpans(allSpans);
  if (dedupedSpans.length > 0) {
    merged.span = dedupedSpans;
  }
  if (concernTextParts.length > 0) {
    merged.concernText = concernTextParts.join(" ");
  }

  return { concern: merged, survivorCount: ordered.length };
}

/**
 * R5.2: Merge within-signal duplicate concerns; log Langfuse canary per merged group.
 * @param {object[]} concerns
 * @param {"editorial"|"compliance"} signalName
 * @param {object} [assemblyContext]
 */
function applyDuplicateMerge(concerns, signalName, assemblyContext = {}) {
  if (!Array.isArray(concerns) || concerns.length <= 1) return concerns;
  if (!concerns.some((c) => getConcernSpans(c).length > 0)) return concerns;

  const groups = detectDuplicateGroups(concerns);
  const indexToGroup = new Map();
  for (const group of groups) {
    const firstIdx = Math.min(...group);
    for (const idx of group) {
      indexToGroup.set(idx, { group, firstIdx });
    }
  }

  const traceId =
    typeof assemblyContext?.traceId === "string" ? assemblyContext.traceId : undefined;
  const statementIndex = Number.isFinite(assemblyContext?.statementIndex)
    ? assemblyContext.statementIndex
    : 0;
  const out = [];
  let mergedAny = false;

  for (let i = 0; i < concerns.length; i++) {
    const meta = indexToGroup.get(i);
    if (!meta) {
      out.push(concerns[i]);
      continue;
    }
    if (i !== meta.firstIdx) continue;
    const { concern: merged, survivorCount } = mergeConcernGroup(concerns, meta.group);
    if (meta.group.length > 1) {
      mergedAny = true;
      if (survivorCount === 1) {
        if (Array.isArray(assemblyContext?.silenceBag)) {
          const folded = meta.group.map((index) => concerns[index]);
          assemblyContext.silenceBag.push({
            id: "duplicate_merge",
            reason: "merged",
            count: meta.group.length,
            content: folded.map((row) => concernContent(row)).filter(Boolean),
          });
        }
        logCanaryScore({
          traceId,
          name: `${signalName}_duplicate_concerns_deduped`,
          value: 1,
          metadata: {
            signalName,
            originalGroupSize: meta.group.length,
            dedupedTo: 1,
            statementIndex,
            similarityThreshold: DUPLICATE_TEXT_SIMILARITY_THRESHOLD,
          },
        });
      } else if (survivorCount > 1) {
        logCanaryScore({
          traceId,
          name: `${signalName}_duplicate_concerns_merged`,
          value: 1,
          metadata: {
            signalName,
            mergedCount: survivorCount,
            resultingCode:
              typeof merged?.concernCode === "string" ? merged.concernCode : "",
            statementIndex,
            overlapThreshold: DUPLICATE_OVERLAP_THRESHOLD,
          },
        });
      }
    }
    out.push(merged);
  }

  return mergedAny ? out : concerns;
}

function applyConcernDuplicateMerges(editorialOut, assemblyContext) {
  const silenceBag = [];
  const ctx = {
    traceId: assemblyContext?.traceId,
    statementIndex: assemblyContext?.statementIndex,
    silenceBag,
  };
  const editorialConcerns = applyDuplicateMerge(
    editorialOut.editorialConcerns,
    "editorial",
    ctx
  );
  const complianceConcerns = applyDuplicateMerge(
    editorialOut.complianceConcerns,
    "compliance",
    ctx
  );
  if (
    editorialConcerns === editorialOut.editorialConcerns &&
    complianceConcerns === editorialOut.complianceConcerns
  ) {
    return silenceBag.length ? { ...editorialOut, silences: silenceBag } : editorialOut;
  }
  return {
    ...editorialOut,
    editorialConcerns,
    complianceConcerns,
    ...(silenceBag.length ? { silences: [...(editorialOut.silences || []), ...silenceBag] } : {}),
  };
}

function mapVerdictToSupportState(verdict) {
  if (verdict === "confirmed") return "supported";
  if (verdict === "partially_confirmed") return "partial";
  if (verdict === "conflicting") return "conflicting";
  if (verdict === "not_supported") return "not_supported";
  if (verdict === "not_reviewed") return "skipped";
  return "not_supported";
}

function mapSupportStateToDisplayVerdict(supportState) {
  if (supportState === "supported") return "supported_full";
  if (supportState === "partial") return "supported_partial";
  if (supportState === "conflicting") return "conflict";
  if (supportState === "skipped") return "not reviewed";
  return "not_supported";
}

/**
 * B322. A supported card with no locatable excerpt must not read as Confirmed.
 * supportState stays the Stage 3 result. displayVerdict is the reviewer-facing claim.
 */
function applyExcerptHonestyToDisplay({ displayVerdict, hasRealExcerpt, excerptNotLocatable }) {
  if (displayVerdict !== "supported_full") {
    return { displayVerdict, evidenceNotReviewedReason: null };
  }
  const excerptAbsent = hasRealExcerpt !== true;
  const excerptUnusable = excerptNotLocatable === true;
  if (!excerptAbsent && !excerptUnusable) {
    return { displayVerdict, evidenceNotReviewedReason: null };
  }
  return {
    displayVerdict: "unverifiable",
    evidenceNotReviewedReason: NOT_REVIEWED_REASONS.EXCERPT_NOT_LOCATABLE,
  };
}

function mapSupportStateToEvidenceConcernLevel(supportState) {
  if (supportState === "supported") return "none";
  if (supportState === "partial") return "moderate";
  if (supportState === "conflicting") return "high";
  if (supportState === "skipped") return "none";
  return "high";
}

function recencySourceIndices(entry) {
  const matches = Array.isArray(entry?.sourceMatches) ? entry.sourceMatches : [];
  const supporting = matches.filter((m) => {
    const c = typeof m?.classification === "string" ? m.classification.trim() : "";
    return c === "confirmed" || c === "partially_confirmed";
  });
  if (supporting.length > 0) {
    return supporting.map((m) => m.sourceIndex).filter((v) => Number.isFinite(v));
  }
  const contrib = entry?.verdictResult?.contributingSourceIndices;
  if (Array.isArray(contrib) && contrib.length > 0) {
    return contrib.filter((v) => Number.isFinite(v));
  }
  return matches
    .filter((m) => {
      const c = typeof m?.classification === "string" ? m.classification.trim() : "";
      return c.length > 0 && c !== "no_support" && c !== "not_reviewed";
    })
    .map((m) => m.sourceIndex)
    .filter((v) => Number.isFinite(v));
}

function buildSourceRecencyConcerns(entry, statement, assemblyContext, prose) {
  const sources = Array.isArray(assemblyContext?.sources) ? assemblyContext.sources : [];
  if (sources.length === 0) return [];
  const chosen = selectRecencySource(sources, recencySourceIndices(entry));
  if (!chosen?.source || typeof chosen.source.text !== "string") return [];
  const today =
    assemblyContext?.today instanceof Date && !Number.isNaN(assemblyContext.today.getTime())
      ? assemblyContext.today
      : undefined;
  const det = detectSourceRecency({
    statement,
    sourceText: chosen.source.text,
    today,
  });
  if (!det.fire || typeof det.note !== "string" || !det.note.trim()) return [];
  const notes = Array.isArray(entry?.supersededSourceNotes) ? entry.supersededSourceNotes : [];
  const revision = typeof notes[0] === "string" ? notes[0] : "";
  const reason = typeof prose === "string" ? prose : "";
  const built = buildSourceRecencyConcern({ statement, note: det.note });
  const name = chosen.source?.title || chosen.source?.name || chosen.source?.label || chosen.source?.fileName || chosen.source?.filename;
  built.sourceName = typeof name === "string" ? name.trim() : "";
  built.date = typeof det.asOf?.raw === "string" ? det.asOf.raw : "";
  // B613: whole completed years from the source date to today.
  const ageToday = today instanceof Date && !Number.isNaN(today.getTime()) ? today : new Date();
  built.age = det.asOf?.date instanceof Date ? formatAgeFromDates(det.asOf.date, ageToday) : "";
  const index = Number.isInteger(entry?.index) ? entry.index : (Number.isInteger(entry?.statementIndex) ? entry.statementIndex : null);
  if (Number.isInteger(index)) built.statementIndex = index;
  if (!built.sourceName) console.warn("[recency] source name is missing");
  return sourceRecencyForReader([built], reason, revision);
}

async function buildFramingFidelityConcerns(entry, statement, verdict, statementIndex, assemblyContext) {
  if (verdict !== "confirmed" && verdict !== "partially_confirmed") return [];
  const { passages, evidenceSummary } = collectFramingEvidence(entry);
  if (passages.length === 0) return [];
  const runJudge =
    typeof assemblyContext?.framingFidelityJudge === "function"
      ? assemblyContext.framingFidelityJudge
      : undefined;
  const det = await detectFramingFidelity({
    statement,
    passages,
    evidenceSummary,
    traceId: typeof assemblyContext?.traceId === "string" ? assemblyContext.traceId : undefined,
    statementIndex,
    runJudge,
  });
  if (!det.fire || typeof det.note !== "string" || !det.note.trim()) return [];
  return [buildFramingFidelityConcern({ statement, note: det.note })];
}

function reviewEnabled(assemblyContext, key) {
  const opts = assemblyContext?.reviewOptions;
  if (!opts || typeof opts !== "object") {
    console.warn(`[ASSEMBLE_CARD] reviewOptions missing; ${key} treated as not requested`);
    return false;
  }
  return opts[key] === true;
}

/** B395. Default on. Off exists so one build can measure the old forced green. */
export const RECOVERY_MAY_NOT_GREEN_FLAG = "QC_RECOVERY_MAY_NOT_GREEN";

export function isRecoveryMayNotGreenEnabled(env = process.env) {
  const v = String(env?.[RECOVERY_MAY_NOT_GREEN_FLAG] ?? "").trim().toLowerCase();
  if (v === "0" || v === "false" || v === "no" || v === "off") return false;
  return true;
}

/** B400. Default on. Off keeps every card badged, including a residue sentence. */
export const UNBADGED_RESIDUE_FLAG = "QC_UNBADGED_RESIDUE";

export function isUnbadgedResidueEnabled(env = process.env) {
  const v = String(env?.[UNBADGED_RESIDUE_FLAG] ?? "").trim().toLowerCase();
  if (v === "0" || v === "false" || v === "no" || v === "off") return false;
  return true;
}

const RESIDUE_MONTH =
  "january|february|march|april|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|may";
const RESIDUE_CARDINALS =
  "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty";
const RESIDUE_OPENERS = new Set(
  "among notably meanwhile elsewhere looking across however separately additionally overall finally topline organic".split(
    " "
  )
);
const RESIDUE_MUST_KEEP = new Set("action hicl hcil fortysouth johor switzerland 3i".split(" "));
const RESIDUE_NOT_A_NAME = new Set(
  `${RESIDUE_CARDINALS.replace(/\|/g, " ")} thousand million billion bn mn percent ${RESIDUE_MONTH} usd gbp eur sek`.split(
    /\s+/
  )
);
const RESIDUE_RATIO = /\b(?:vast majority|majority|essentially all|virtually all)\b/i;
const RESIDUE_RANK = /\b(?:second-largest|second largest|third-largest|largest|biggest)\b/i;
const RESIDUE_POLE =
  /\b(?:reduction|increase|reduced|increased|completed|commenced|completion|clearance|submission|step-down)\b/i;
const RESIDUE_BENCH_CMP = /\b(?:in line|outperforming|outperform|broadly flat|ahead|behind|flat)\b/i;
const RESIDUE_BENCH_NOUN = /\b(?:budgets|budget|expectations|expectation|forecast|prior year)\b/i;

function residueHasDateOrFigure(text) {
  if (/\bFY\s?(?:19|20)\d{2}\b/i.test(text)) return true;
  if (/\bQ[1-4]\s+(?:19|20)\d{2}\b/i.test(text)) return true;
  if (/\b(?:first|second|third|fourth)\s+quarter(?:\s+of)?\s+(?:19|20)\d{2}\b/i.test(text)) return true;
  if (/\bH[12]\s+(?:19|20)\d{2}\b/i.test(text)) return true;
  if (/\b(?:first|second)\s+half(?:\s+of)?\s+(?:19|20)\d{2}\b/i.test(text)) return true;
  if (new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${RESIDUE_MONTH})\\s+\\d{4}\\b`, "i").test(text)) return true;
  if (new RegExp(`\\b(?:${RESIDUE_MONTH})\\s+\\d{1,2}(?:st|nd|rd|th)?,\\s+\\d{4}\\b`, "i").test(text)) return true;
  if (new RegExp(`\\b(?:${RESIDUE_MONTH})\\s+(?:19|20)\\d{2}\\b`, "i").test(text)) return true;
  if (/(?<![\w.])(?:19|20)\d{2}(?![\w])/.test(text)) return true;
  if (/(?:[$£€]|\b(?:USD|GBP|EUR|SEK)\b)/i.test(text)) return true;
  if (/%|\bpercent\b/i.test(text)) return true;
  if (new RegExp(`\\b(?:${RESIDUE_CARDINALS})\\b`, "i").test(text)) return true;
  if (/\d/.test(text)) return true;
  return false;
}

function residueHasName(text, draft) {
  const corpus = `${draft || ""}\n${text}`;
  const tokenRe =
    /(?<![A-Za-z0-9])(?:[A-Z][A-Za-z0-9'’]*|\d+[A-Za-z][A-Za-z0-9'’]*)(?:\.[A-Za-z][A-Za-z0-9'’]*)*\.?/g;
  const tokens = [...String(text).matchAll(tokenRe)];
  const first = text.search(/\b[A-Za-z]/);
  let run = [];
  const flush = () => {
    if (!run.length) return false;
    const start = run[0].index;
    const surface = text.slice(start, run[run.length - 1].index + run[run.length - 1][0].length);
    run = [];
    let words = surface.replace(/(?:'s|’s)$/i, "").replace(/[.,;:]+$/g, "").split(/\s+/).filter(Boolean);
    if (start === first && words.length) {
      const head = words[0].replace(/\.$/, "");
      const key = head.toLowerCase();
      const elsewhere = head !== key && new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(corpus);
      if (!RESIDUE_MUST_KEEP.has(key) && (RESIDUE_OPENERS.has(key) || elsewhere)) words = words.slice(1);
    }
    return words.some((word) => !RESIDUE_NOT_A_NAME.has(word.toLowerCase().replace(/\./g, "")));
  };
  for (const token of tokens) {
    if (!run.length) {
      run.push(token);
      continue;
    }
    const prev = run[run.length - 1];
    const gap = text.slice(prev.index + prev[0].length, token.index);
    if (/^\s+$/.test(gap)) run.push(token);
    else {
      if (flush()) return true;
      run.push(token);
    }
  }
  return flush();
}

/** No figure, date, name, ratio, rank, polarity, benchmark, or set claim. */
export function statementIsFactualResidue(statement, draft = "") {
  const text = String(statement || "");
  if (!text.trim()) return false;
  if (residueHasDateOrFigure(text) || residueHasName(text, draft)) return false;
  if (RESIDUE_RATIO.test(text) || RESIDUE_RANK.test(text) || RESIDUE_POLE.test(text)) return false;
  if (RESIDUE_BENCH_CMP.test(text) && RESIDUE_BENCH_NOUN.test(text)) return false;
  if (/\bonly\b/.test(text) && /\b[A-Z][A-Za-z]/.test(text)) return false;
  return true;
}

/**
 * Absent or true keeps today's badge. False only when the check ran, the
 * verdict is not "not reviewed", and the statement is the B397 residue class.
 */
export function factualBadgeForStatement(
  { statement, displayVerdict, commentaryNotReviewed, evidenceEnabled, draftStatements } = {},
  env = process.env
) {
  if (!isUnbadgedResidueEnabled(env)) return true;
  if (evidenceEnabled !== true) return true;
  if (commentaryNotReviewed === true) return true;
  const slug = String(displayVerdict || "").toLowerCase().trim();
  if (!slug || slug === "not reviewed") return true;
  if (!Array.isArray(draftStatements) || draftStatements.length === 0) {
    console.warn("[ASSEMBLE_CARD] draftStatements missing; factualBadge left on");
    return true;
  }
  const draft = draftStatements.filter((row) => typeof row === "string").join("\n");
  return !statementIsFactualResidue(statement, draft);
}

function isEmptyConfirmationRecoveryCase(matches, assemblyContext) {
  const list = Array.isArray(matches) ? matches : [];
  if (!list.some((m) => m?.emptyConfirmationRefused === true)) return false;
  if (list.some((m) => m?.matchNotReviewed === true)) return false;
  if (reviewEnabled(assemblyContext, "evidenceEnabled") !== true) return false;
  return true;
}

function dropAbsenceCommentary(summary) {
  const text = typeof summary === "string" ? summary : "";
  if (!/no source addresses/i.test(text)) return text;
  return "";
}

const KNOWN_ASSEMBLED_VERDICTS = new Set([
  "clean",
  "concern",
  "soft_concern",
  "hard_concern",
  "not_reviewed",
]);

function resolveAssembledVerdict(raw, enabled) {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (enabled !== true) return "not_reviewed";
  if (KNOWN_ASSEMBLED_VERDICTS.has(v)) return v;
  return "not_reviewed";
}

function safeEditorialDefaults(assemblyContext = {}) {
  return {
    editorialVerdict: "not_reviewed",
    editorialConcerns: [],
    editorialNote: null,
    editorialSuggestedDirection: null,
    editorialSuggestedRewrite: null,
    complianceVerdict: "not_reviewed",
    complianceConcerns: [],
    complianceNote: null,
    complianceSuggestedDirection: null,
    complianceSuggestedRewrite: null,
    suppressInQcWorkbench: false,
  };
}

function safeCard(statementIndex = 0, assemblyContext = {}) {
  const editorial = safeEditorialDefaults(assemblyContext);
  const supportState = "not_supported";
  return {
    index: Number.isFinite(statementIndex) ? statementIndex : 0,
    statement: "",
    charStart: 0,
    charEnd: 0,
    supportState,
    hasConflict: false,
    primaryExcerpt: null,
    conflictExcerpt: null,
    conflictExcerptEmptyReason: null,
    excerptNotLocatable: false,
    evidenceSummary: "",
    commentaryNotReviewed: false,
    commentaryUnaddressed: [],
    supportRefIds: [],
    supportRefTitles: [],
    primaryRefId: null,
    primaryRefTitle: null,
    primarySourceOrigin: null,
    primaryExcerptText: null,
    primaryExcerptStart: null,
    primaryExcerptEnd: null,
    secondarySupportCount: 0,
    supportingReferenceIds: [],
    supportingReferenceTitles: [],
    hasRealExcerpt: false,
    conflictValues: null,
    reasoningHeadline: null,
    reasoningParagraph: null,
    displayMode: supportState,
    draftSpan: { startChar: 0, endChar: 0 },
    evidenceTrace: [],
    selectedExcerptReason: null,
    excerptMatchType: "none",
    suggestedImprovement: null,
    whyItMatters: null,
    displayVerdict: mapSupportStateToDisplayVerdict(supportState),
    factualBadge: true,
    evidenceNotReviewedReason: null,
    concernLevel: mapSupportStateToEvidenceConcernLevel(supportState),
    evidenceConcernLevel: mapSupportStateToEvidenceConcernLevel(supportState),
    sentenceSubclaimCount: null,
    qcClaimId: null,
    originalClaimText: null,
    citationHovers: [],
    primaryExcerptTrusted: false,
    conflictEvidence: null,
    pipelineVersion: "v4",
    supportSpans: [],
    unsupportedSpans: [],
    stage2SourceFingerprints: [],
    materiality: { level: "material", features: [] },
    sourceRecencyConcerns: [],
    framingFidelityConcerns: [],
    supersededSourceNotes: [],
    ...editorial,
  };
}

/**
 * @param {object} [assemblyContext]
 * @param {string} [assemblyContext.traceId]
 * @param {string} [assemblyContext.outputType]
 * @param {Array<{ text?: string, label?: string }>} [assemblyContext.sources]
 * @param {string[]} [assemblyContext.draftStatements]
 * @param {Date} [assemblyContext.today]
 * @param {boolean} [assemblyContext.skipEditorialDuplicationJudge] diagnostic-only; production omit
 * @param {Function} [assemblyContext.framingFidelityJudge] test-only override
 * @param {{ evidenceEnabled?: boolean, editorialEnabled?: boolean, complianceEnabled?: boolean }} [assemblyContext.reviewOptions]
 */
export async function assembleCard(statementEntry, statementIndex, assemblyContext = {}) {
  try {
    const silences = [];
    const classificationRewrites = [];
    const rewrites = [];
    const entry = statementEntry && typeof statementEntry === "object" ? statementEntry : {};
    for (const row of Array.isArray(entry.sourceMatches) ? entry.sourceMatches : []) {
      for (const rewrite of Array.isArray(row?.rewrites) ? row.rewrites : []) {
        rewrites.push(rewrite);
      }
      for (const silence of figurePairSilences(row)) silences.push(silence);
      for (const rewrite of Array.isArray(row?.classificationRewrites) ? row.classificationRewrites : []) {
        classificationRewrites.push({
          sourceIndex: Number.isFinite(Number(row.sourceIndex)) ? Number(row.sourceIndex) : null,
          sourceLabel: typeof row.sourceLabel === "string" ? row.sourceLabel : null,
          ...rewrite,
        });
      }
    }
    for (const span of Array.isArray(entry.supportSpans) ? entry.supportSpans : []) {
      for (const silence of figurePairSilences(span)) silences.push(silence);
      for (const rewrite of Array.isArray(span?.classificationRewrites) ? span.classificationRewrites : []) {
        classificationRewrites.push({
          sourceIndex: Number.isFinite(Number(span.sourceIndex)) ? Number(span.sourceIndex) : null,
          passage: typeof span.passage === "string" ? span.passage.slice(0, 500) : "",
          spanClass: typeof span.classification === "string" ? span.classification : null,
          ...rewrite,
        });
      }
    }
    for (const rewrite of Array.isArray(entry.classificationRewrites) ? entry.classificationRewrites : []) {
      classificationRewrites.push(rewrite);
    }
    const verdict = entry?.verdictResult?.verdict;
    let supportState = mapVerdictToSupportState(verdict);
    let displayVerdict = mapSupportStateToDisplayVerdict(supportState);
    let concernLevel = mapSupportStateToEvidenceConcernLevel(supportState);
    let hasConflict = entry?.verdictResult?.hasConflict === true;
    const primaryExcerpt = entry?.excerptResult?.primaryExcerpt ?? null;
    const conflictExcerptRaw = entry?.excerptResult?.conflictExcerpt ?? null;
    const confirmingMatches = Array.isArray(entry?.verdictResult?.confirmingMatches)
      ? entry.verdictResult.confirmingMatches
      : [];
    const supportRefIds = confirmingMatches
      .map((m) => m?.sourceIndex)
      .filter((v) => Number.isFinite(v));
    const supportRefTitles = confirmingMatches
      .map((m) => (typeof m?.sourceLabel === "string" ? m.sourceLabel : ""))
      .filter((v) => v.trim().length > 0);

    const editorialDefaults = safeEditorialDefaults(assemblyContext);
    const editorialEnabled = reviewEnabled(assemblyContext, "editorialEnabled");
    const complianceEnabled = reviewEnabled(assemblyContext, "complianceEnabled");
    const editorial = entry?.editorialResult && typeof entry.editorialResult === "object"
      ? {
          editorialVerdict: resolveAssembledVerdict(
            entry.editorialResult.editorialVerdict,
            editorialEnabled
          ),
          editorialConcerns: Array.isArray(entry.editorialResult.editorialConcerns)
            ? entry.editorialResult.editorialConcerns
            : editorialDefaults.editorialConcerns,
          editorialNote:
            typeof entry.editorialResult.editorialNote === "string"
              ? entry.editorialResult.editorialNote
              : null,
          editorialSuggestedDirection:
            typeof entry.editorialResult.editorialSuggestedDirection === "string"
              ? entry.editorialResult.editorialSuggestedDirection
              : null,
          editorialSuggestedRewrite:
            typeof entry.editorialResult.editorialSuggestedRewrite === "string"
              ? entry.editorialResult.editorialSuggestedRewrite
              : null,
          complianceVerdict: resolveAssembledVerdict(
            entry.editorialResult.complianceVerdict,
            complianceEnabled
          ),
          complianceConcerns: Array.isArray(entry.editorialResult.complianceConcerns)
            ? entry.editorialResult.complianceConcerns
            : editorialDefaults.complianceConcerns,
          complianceNote:
            typeof entry.editorialResult.complianceNote === "string"
              ? entry.editorialResult.complianceNote
              : null,
          complianceSuggestedDirection:
            typeof entry.editorialResult.complianceSuggestedDirection === "string"
              ? entry.editorialResult.complianceSuggestedDirection
              : null,
          complianceSuggestedRewrite:
            typeof entry.editorialResult.complianceSuggestedRewrite === "string"
              ? entry.editorialResult.complianceSuggestedRewrite
              : null,
          suppressInQcWorkbench: entry.editorialResult.suppressInQcWorkbench === true,
          editorialNotReviewedReason:
            typeof entry.editorialResult.editorialNotReviewedReason === "string"
              ? entry.editorialResult.editorialNotReviewedReason
              : null,
          complianceNotReviewedReason:
            typeof entry.editorialResult.complianceNotReviewedReason === "string"
              ? entry.editorialResult.complianceNotReviewedReason
              : null,
        }
      : editorialDefaults;

    let editorialOut = editorial;
    if (!isNarrativeCoherenceEnabled()) {
      const originalConcerns = Array.isArray(editorialOut.editorialConcerns)
        ? editorialOut.editorialConcerns
        : [];
      const keptConcerns = dropNarrativeCoherenceConcerns(originalConcerns);
      if (keptConcerns.length !== originalConcerns.length) {
        silences.push({
          id: "narrative_coherence",
          reason: "dropped",
          count: originalConcerns.length - keptConcerns.length,
        });
        const priorVerdict = editorialOut.editorialVerdict;
        const editorialVerdict =
          priorVerdict === "not_reviewed"
            ? priorVerdict
            : recomputeV4EditorialVerdictFromConcerns(keptConcerns, assemblyContext?.outputType);
        editorialOut = {
          ...editorialOut,
          editorialConcerns: keptConcerns,
          editorialVerdict,
        };
      }
    }
    const editorialOriginal = Array.isArray(editorial.editorialConcerns) ? editorial.editorialConcerns : [];
    const cautionOriginal = Array.isArray(editorial.complianceConcerns) ? editorial.complianceConcerns : [];
    // Editorial and Caution can restate a factual conflict. Framing flags evaluative
    // wording. Source recency flags an old source presented as current. One call.
    if (
      verdict === "conflicting" &&
      assemblyContext?.skipEditorialDuplicationJudge !== true &&
      editorialOriginal.length + cautionOriginal.length > 0
    ) {
      const traceId = typeof assemblyContext?.traceId === "string" ? assemblyContext.traceId : undefined;
      const idx = Number.isFinite(statementIndex) ? statementIndex : 0;
      const statement =
        typeof entry.statementText === "string" ? entry.statementText : "";
      const evidenceExplanation =
        typeof entry?.commentaryResult?.commentary === "string"
          ? entry.commentaryResult.commentary.trim()
          : "";
      const judgeConcerns = [];
      for (const c of editorialOriginal) {
        judgeConcerns.push({
          index: judgeConcerns.length,
          lens: "editorial",
          ruleId: typeof c?.concernCode === "string" ? c.concernCode : "",
          concernText: buildConcernTextForJudge(c),
        });
      }
      for (const c of cautionOriginal) {
        judgeConcerns.push({
          index: judgeConcerns.length,
          lens: "caution",
          ruleId: typeof c?.concernCode === "string" ? c.concernCode : "",
          concernText: buildConcernTextForJudge(c),
        });
      }
      const suppressIndices = await judgeEditorialDuplication({
        statementText: statement,
        evidenceExplanation,
        editorialConcerns: judgeConcerns,
        traceId,
        statementIndex: idx,
      });
      const suppressSet = new Set(suppressIndices);
      const kept = [];
      const removedByJudge = [];
      for (let i = 0; i < editorialOriginal.length; i++) {
        const c = editorialOriginal[i];
        if (suppressSet.has(i)) {
          const words = concernContent(c);
          if (words) removedByJudge.push(words);
          logCanaryScore({
            traceId,
            name: "editorial_concern_suppressed_by_judgment",
            value: 1,
            metadata: {
              statementIndex: idx,
              suppressedRuleId: typeof c?.concernCode === "string" ? c.concernCode : "",
              concernText: truncateConcernText(buildConcernTextForJudge(c)),
            },
          });
          continue;
        }
        kept.push(c);
      }
      const cautionOffset = editorialOriginal.length;
      const cautionKept = [];
      const cautionRemoved = [];
      for (let i = 0; i < cautionOriginal.length; i++) {
        const c = cautionOriginal[i];
        if (suppressSet.has(cautionOffset + i)) {
          const words = concernContent(c);
          if (words) cautionRemoved.push(words);
          logCanaryScore({
            traceId,
            name: "caution_concern_suppressed_by_judgment",
            value: 1,
            metadata: {
              statementIndex: idx,
              suppressedRuleId: typeof c?.concernCode === "string" ? c.concernCode : "",
              concernText: truncateConcernText(buildConcernTextForJudge(c)),
            },
          });
          continue;
        }
        cautionKept.push(c);
      }
      if (removedByJudge.length) {
        silences.push({
          id: "editorial_duplication",
          reason: "the duplication judge removed it",
          count: removedByJudge.length,
          content: removedByJudge,
        });
      }
      if (cautionRemoved.length) {
        silences.push({
          id: "caution_duplication",
          reason: "the duplication judge removed it",
          count: cautionRemoved.length,
          content: cautionRemoved,
        });
      }
      const editorialChanged = kept.length !== editorialOriginal.length;
      const cautionChanged = cautionKept.length !== cautionOriginal.length;
      if (editorialChanged || cautionChanged) {
        const incomingEditorial =
          typeof editorial.editorialVerdict === "string" ? editorial.editorialVerdict.trim() : "";
        const incomingCaution =
          typeof editorial.complianceVerdict === "string" ? editorial.complianceVerdict.trim() : "";
        const next = { ...(editorialChanged ? editorial : editorialOut) };
        if (editorialChanged) {
          next.editorialConcerns = kept;
          if (incomingEditorial === "not_reviewed") {
            next.editorialVerdict = "not_reviewed";
            next.editorialNote = typeof editorial.editorialNote === "string" ? editorial.editorialNote : "";
          } else {
            next.editorialVerdict = recomputeV4EditorialVerdictFromConcerns(kept, assemblyContext?.outputType);
          }
        }
        if (cautionChanged) {
          next.complianceConcerns = cautionKept;
          if (incomingCaution === "not_reviewed") {
            next.complianceVerdict = "not_reviewed";
          } else if (cautionKept.length === 0) {
            next.complianceVerdict = "clean";
            next.complianceNote = "No caution concerns identified under the listed rules.";
            next.complianceSuggestedDirection = null;
            next.complianceSuggestedRewrite = null;
          }
        }
        editorialOut = next;
      }
    }

    const stmtIdx = Number.isFinite(statementIndex) ? statementIndex : 0;
    editorialOut = applyConcernDuplicateMerges(editorialOut, {
      traceId: typeof assemblyContext?.traceId === "string" ? assemblyContext.traceId : undefined,
      statementIndex: stmtIdx,
    });

    const statement = typeof entry.statementText === "string" ? entry.statementText : "";
    const charStart = Number.isFinite(entry.startChar) ? entry.startChar : 0;
    const charEnd = Number.isFinite(entry.endChar) ? entry.endChar : charStart;
    const rawCommentary =
      typeof entry?.commentaryResult?.commentary === "string" ? entry.commentaryResult.commentary : "";
    let commentaryNotReviewed =
      entry?.commentaryResult?.notReviewed === true ||
      entry?.commentaryResult?.schemaValid === false ||
      rawCommentary.includes("Specific commentary is unavailable from the system");
    let evidenceSummary = commentaryNotReviewed ? "" : rawCommentary;
    let droppedAbsenceCommentary = false;

    const supportSpans = Array.isArray(entry.supportSpans) ? entry.supportSpans : [];
    const outSupportSpans = supportSpans.map((span) =>
      rewriteSpanFromSource(span, assemblyContext?.sources, stmtIdx)
    );

    const omission = applyOmissionConflictInvariant({
      commentary: evidenceSummary,
      spans: outSupportSpans,
      supportState,
      hasConflict,
      displayVerdict,
    });
    if (omission.applied) {
      pushRewrite(
        classificationRewrites,
        "omission_covered",
        displayVerdict,
        omission.displayVerdict,
        "the passage already states the point the commentary called omitted"
      );
      evidenceSummary = omission.commentary;
      supportState = omission.supportState;
      hasConflict = omission.hasConflict;
      displayVerdict = omission.displayVerdict;
      concernLevel = mapSupportStateToEvidenceConcernLevel(supportState);
    }
    evidenceSummary = stripContrastiveOnConfirmingSentences(evidenceSummary);

    let commentaryUnaddressed = [];
    if (evidenceSummary.trim() && !commentaryNotReviewed) {
      const confirmingPassages = [];
      const primaryForInventory =
        typeof primaryExcerpt?.passage === "string"
          ? primaryExcerpt.passage
          : typeof primaryExcerpt === "string"
            ? primaryExcerpt
            : "";
      if (primaryForInventory.trim()) confirmingPassages.push(primaryForInventory);
      for (const span of outSupportSpans) {
        if (typeof span?.passage === "string" && span.passage.trim()) confirmingPassages.push(span.passage);
      }
      const inventoried = appendSourceStatedClauses({
        commentary: evidenceSummary,
        inventory: buildClaimInventory(statement),
        confirmingPassages,
      });
      evidenceSummary = inventoried.commentary;
      commentaryUnaddressed = inventoried.unaddressed;
      if (inventoried.appended.length > 0 || inventoried.unaddressed.length > 0) {
        console.info(
          `[stage7] commentary-inventory statementIndex=${stmtIdx} appended=${inventoried.appended.length} unaddressed=${inventoried.unaddressed.length}`
        );
      }
    }

    // B591d. A selected excerpt of several source pieces is gated whole, so the card keeps every piece.
    const rawPrimaryPassage =
      Array.isArray(primaryExcerpt?.parts) && primaryExcerpt.parts.length > 1
        ? primaryExcerpt.parts.join(QUOTE_GAP_MARK)
        : typeof primaryExcerpt?.passage === "string"
          ? primaryExcerpt.passage
          : "";
    let gatedPrimary = gateExcerpt({
      passage: rawPrimaryPassage,
      sourceLabel: primaryExcerpt?.sourceLabel,
      sources: assemblyContext?.sources,
      supportSpans: outSupportSpans,
      statementIndex: stmtIdx,
    });
    if (!gatedPrimary?.passage) {
      const fromSpan = firstLocatableSpanExcerpt(
        outSupportSpans,
        assemblyContext?.sources,
        primaryExcerpt?.sourceLabel,
        stmtIdx
      );
      if (fromSpan) gatedPrimary = fromSpan;
    }
    if (!gatedPrimary?.passage && (supportState === "supported" || supportState === "partial")) {
      const hadPointer = rawPrimaryPassage.trim().length > 0;
      const hadSpan = outSupportSpans.some((s) => typeof s?.passage === "string" && s.passage.trim());
      const matchRejected = (Array.isArray(entry.sourceMatches) ? entry.sourceMatches : []).some(
        (m) => m?.passageRejected === true || m?.emptyConfirmationRefused === true
      );
      if (!hadPointer && !hadSpan && !matchRejected) {
        const fromSource = locateClaimSentencesInSources({
          statement,
          sources: assemblyContext?.sources,
        });
        if (fromSource?.passage) {
          console.info(
            `[stage7] claim-sentence locate statementIndex=${stmtIdx} runCount=${fromSource.runCount || 1}`
          );
          gatedPrimary = fromSource;
        }
      }
    }
    let recoveredEmptyConfirmation = false;
    if (
      !gatedPrimary?.passage &&
      supportState === "skipped" &&
      isEmptyConfirmationRecoveryCase(entry.sourceMatches, assemblyContext)
    ) {
      const hadPointer = rawPrimaryPassage.trim().length > 0;
      const hadSpan = outSupportSpans.some((s) => typeof s?.passage === "string" && s.passage.trim());
      if (!hadPointer && !hadSpan) {
        const fromSource = locateClaimSentencesInSources({
          statement,
          sources: assemblyContext?.sources,
        });
        if (fromSource?.passage) {
          console.info(
            `[stage7] empty-confirmation locate statementIndex=${stmtIdx} runCount=${fromSource.runCount || 1}`
          );
          gatedPrimary = fromSource;
          recoveredEmptyConfirmation = true;
        }
      }
    }
    if (gatedPrimary?.passage) {
      const trimmedPass = String(gatedPrimary.passage).trim();
      const endsMidWord = /[A-Za-z]$/.test(trimmedPass);
      if (endsMidWord) {
        const covering = outSupportSpans.find((s) => {
          const st = Number(s.start);
          const en = Number(s.end);
          return (
            Number.isFinite(st) &&
            Number.isFinite(en) &&
            Number.isFinite(Number(gatedPrimary.start)) &&
            st === Number(gatedPrimary.start) &&
            en > Number(gatedPrimary.end)
          );
        });
        if (covering?.passage) {
          gatedPrimary = {
            ...gatedPrimary,
            passage: covering.passage,
            start: covering.start,
            end: covering.end,
          };
        }
      }
      const held = widestHeldPassage(gatedPrimary.passage, outSupportSpans);
      const whole = held && held.length >= String(gatedPrimary.passage).trim().length ? held : gatedPrimary.passage;
      if (whole && String(whole).trim()) {
        gatedPrimary = storeExcerptOnSource({ ...gatedPrimary, passage: String(whole).trim() }, assemblyContext?.sources);
      }
    }
    const primaryPassage = gatedPrimary?.passage ?? "";
    const hasRealExcerpt = primaryPassage.trim().length > 0;
    if (recoveredEmptyConfirmation && hasRealExcerpt) {
      if (isRecoveryMayNotGreenEnabled()) {
        concernLevel = mapSupportStateToEvidenceConcernLevel(supportState);
        console.info(
          `[stage7] empty-confirmation recovery keeps verdict statementIndex=${stmtIdx} supportState=${supportState}`
        );
      } else {
        pushRewrite(
          classificationRewrites,
          "empty_confirmation_recovery",
          displayVerdict,
          "supported_full",
          "a passage was recovered"
        );
        supportState = "supported";
        displayVerdict = "supported_full";
        concernLevel = mapSupportStateToEvidenceConcernLevel(supportState);
        const beforeAbsenceDrop = evidenceSummary;
        evidenceSummary = dropAbsenceCommentary(evidenceSummary);
        if (String(beforeAbsenceDrop || "").trim() && !String(evidenceSummary || "").trim()) {
          droppedAbsenceCommentary = true;
        }
      }
    }
    const passageRejected = (Array.isArray(entry.sourceMatches) ? entry.sourceMatches : []).some(
      (m) => m?.passageRejected === true || m?.emptyConfirmationRefused === true
    );
    let excerptNotLocatable =
      passageRejected || (rawPrimaryPassage.trim().length > 0 && gatedPrimary == null && !hasRealExcerpt);
    if (hasRealExcerpt) excerptNotLocatable = false;

    let honestDisplayVerdict = displayVerdict;
    let evidenceNotReviewedReason = null;
    if (supportState === "supported" && !hasRealExcerpt) {
      const hadPointer = rawPrimaryPassage.trim().length > 0;
      const hadSpan = outSupportSpans.some((s) => typeof s?.passage === "string" && s.passage.trim());
      if (!hadPointer && !hadSpan) {
        pushRewrite(
          classificationRewrites,
          "excerpt_not_locatable",
          displayVerdict,
          "not reviewed",
          "no passage to show"
        );
        supportState = "skipped";
        honestDisplayVerdict = "not reviewed";
        evidenceNotReviewedReason = NOT_REVIEWED_REASONS.EXCERPT_NOT_LOCATABLE;
        excerptNotLocatable = true;
        concernLevel = mapSupportStateToEvidenceConcernLevel(supportState);
        logCheckNotReviewed({
          kind: "evidence",
          statementIndex: stmtIdx,
          reason: evidenceNotReviewedReason,
        });
      } else {
        const honesty = applyExcerptHonestyToDisplay({
          displayVerdict,
          hasRealExcerpt,
          excerptNotLocatable,
        });
        pushRewrite(
          classificationRewrites,
          "excerpt_honesty",
          displayVerdict,
          honesty.displayVerdict,
          honesty.evidenceNotReviewedReason || ""
        );
        honestDisplayVerdict = honesty.displayVerdict;
        evidenceNotReviewedReason = honesty.evidenceNotReviewedReason;
      }
    } else {
      const honesty = applyExcerptHonestyToDisplay({
        displayVerdict,
        hasRealExcerpt,
        excerptNotLocatable,
      });
      pushRewrite(
        classificationRewrites,
        "excerpt_honesty",
        displayVerdict,
        honesty.displayVerdict,
        honesty.evidenceNotReviewedReason || ""
      );
      honestDisplayVerdict = honesty.displayVerdict;
      evidenceNotReviewedReason = honesty.evidenceNotReviewedReason;
    }
    if (evidenceNotReviewedReason && supportState !== "skipped") {
      logCheckNotReviewed({
        kind: "evidence",
        statementIndex: stmtIdx,
        reason: evidenceNotReviewedReason,
      });
    }
    let conflictExcerpt = conflictExcerptRaw;
    const conflictPassage =
      conflictExcerptRaw && typeof conflictExcerptRaw.passage === "string"
        ? conflictExcerptRaw.passage
        : "";
    const conflictLabel =
      conflictExcerptRaw && typeof conflictExcerptRaw.sourceLabel === "string"
        ? conflictExcerptRaw.sourceLabel
        : "";
    if (conflictPassage.trim() && conflictLabel.trim()) {
      const gatedConflict = gateExcerpt({
        passage: conflictPassage,
        sourceLabel: conflictLabel,
        sources: assemblyContext?.sources,
        supportSpans: outSupportSpans,
        statementIndex: stmtIdx,
      });
      if (gatedConflict?.passage) {
        const cappedConflict = trimExcerptTo300(gatedConflict.passage, statement);
        conflictExcerpt = storeExcerptOnSource({
          ...conflictExcerptRaw,
          passage: cappedConflict || gatedConflict.passage,
          sourceLabel: gatedConflict.sourceLabel || conflictLabel,
          start: gatedConflict.start,
          end: gatedConflict.end,
        }, assemblyContext?.sources);
      } else {
        conflictExcerpt = { ...conflictExcerptRaw, passage: null };
      }
    }
    const conflictFace =
      supportState === "conflicting" || honestDisplayVerdict === "conflict" || hasConflict === true;
    const conflictNow =
      conflictExcerpt && typeof conflictExcerpt.passage === "string" ? conflictExcerpt.passage.trim() : "";
    if (!conflictNow || !isDistinctExcerpt(primaryPassage, conflictExcerpt)) {
      const filled = fillSecondExcerpt({
        primaryExcerpt: hasRealExcerpt
          ? { passage: primaryPassage, sourceLabel: gatedPrimary?.sourceLabel || primaryExcerpt?.sourceLabel }
          : null,
        conflictExcerpt: conflictNow ? conflictExcerpt : null,
        supportSpans: outSupportSpans,
        sources: assemblyContext?.sources,
        statement,
        conflictFace,
        matches: Array.isArray(entry.sourceMatches) ? entry.sourceMatches : [],
      });
      if (filled?.passage) conflictExcerpt = filled;
    }
    if (conflictExcerpt && typeof conflictExcerpt.passage === "string" && conflictExcerpt.passage.trim()) {
      const cappedConflict = trimExcerptTo300(conflictExcerpt.passage, statement);
      if (cappedConflict) {
        conflictExcerpt = storeExcerptOnSource(
          { ...conflictExcerpt, passage: cappedConflict },
          assemblyContext?.sources
        );
      }
    }
    const displayedPassages = [];
    if (hasRealExcerpt) displayedPassages.push(primaryPassage);
    if (conflictExcerpt && typeof conflictExcerpt.passage === "string" && conflictExcerpt.passage.trim()) {
      displayedPassages.push(conflictExcerpt.passage);
    }
    evidenceSummary = stripOmissionOverclaimWhenDisplayed({
      commentary: evidenceSummary,
      displayedPassages,
      nonGreen: conflictFace,
      statementIndex: stmtIdx,
    });
    const unsupportedSpans = Array.isArray(entry.unsupportedSpans) ? entry.unsupportedSpans : [];
    const stage2SourceFingerprints = (Array.isArray(entry.sourceMatches) ? entry.sourceMatches : []).map(
      (m) => {
        const fp = {
          sourceIndex: m.sourceIndex,
          sourceLabel: m.sourceLabel,
          classification: m.classification,
          systemFingerprint:
            m.systemFingerprint === undefined || m.systemFingerprint === null
              ? null
              : String(m.systemFingerprint),
        };
        if (m.emptyConfirmationRefused === true) fp.emptyConfirmationRefused = true;
        if (m.passageRetry && typeof m.passageRetry === "object") fp.passageRetry = m.passageRetry;
        // B591f diagnostics (QC JSON only): the matched passage and what the card gate made of it.
        if (typeof m.passage === "string" && m.passage) fp.passage = m.passage.slice(0, 400);
        fp.gate = { selected: String(primaryExcerpt?.passage || "").slice(0, 200), parts: Array.isArray(primaryExcerpt?.parts) ? primaryExcerpt.parts.length : 0, gated: hasRealExcerpt };
        return fp;
      }
    );

    const sourceRecencyConcerns = buildSourceRecencyConcerns(entry, statement, assemblyContext, evidenceSummary);
    const framingFidelityConcerns = await buildFramingFidelityConcerns(
      entry,
      statement,
      verdict,
      stmtIdx,
      assemblyContext
    );
    let displayVerdictReason = null;
    if (
      honestDisplayVerdict === "supported_full" &&
      Array.isArray(framingFidelityConcerns) &&
      framingFidelityConcerns.length > 0
    ) {
      const framingText = framingFidelityConcerns
        .map((row) => row?.note || row?.concernText || row?.text || "")
        .filter(Boolean)
        .join(" ");
      pushRewrite(classificationRewrites, "framing_fidelity", honestDisplayVerdict, "supported_partial", framingText);
      honestDisplayVerdict = "supported_partial";
      concernLevel = "moderate";
      displayVerdictReason = "framing_fidelity";
    }
    const firstSupportPassage = outSupportSpans.find(
      (s) => typeof s?.passage === "string" && s.passage.trim()
    )?.passage;
    const actorConfirming = hasRealExcerpt
      ? primaryPassage
      : typeof firstSupportPassage === "string"
        ? firstSupportPassage
        : "";
    const actorHit = applyActorOfTheAction({
      statement,
      confirmingPassage: actorConfirming,
      sources: assemblyContext?.sources,
      hasConflict,
      displayVerdict: honestDisplayVerdict,
      commentaryNotReviewed,
      evidenceSummary,
    });
    if (actorHit) {
      pushRewrite(
        classificationRewrites,
        "actor_mismatch",
        honestDisplayVerdict,
        actorHit.displayVerdict,
        `${actorHit.draftParty || ""} paired with ${actorHit.sourceParty || ""}`
      );
      honestDisplayVerdict = actorHit.displayVerdict;
      if (actorHit.concernLevel) concernLevel = actorHit.concernLevel;
      displayVerdictReason = actorHit.displayVerdictReason;
      evidenceSummary = actorHit.evidenceSummary;
      console.info(
        `[stage7] actor-mismatch statementIndex=${stmtIdx} draft=${actorHit.draftParty} source=${actorHit.sourceParty}`
      );
    }
    const conflictFaceAfter =
      supportState === "conflicting" || honestDisplayVerdict === "conflict" || hasConflict === true;
    const conflictAfter =
      conflictExcerpt && typeof conflictExcerpt.passage === "string" ? conflictExcerpt.passage.trim() : "";
    if (conflictFaceAfter && (!conflictAfter || !isDistinctExcerpt(primaryPassage, conflictExcerpt))) {
      const filledAfter = fillSecondExcerpt({
        primaryExcerpt: hasRealExcerpt
          ? { passage: primaryPassage, sourceLabel: gatedPrimary?.sourceLabel || primaryExcerpt?.sourceLabel }
          : null,
        conflictExcerpt: null,
        supportSpans: outSupportSpans,
        sources: assemblyContext?.sources,
        statement,
        conflictFace: true,
        matches: Array.isArray(entry.sourceMatches) ? entry.sourceMatches : [],
      });
      if (filledAfter?.passage && isDistinctExcerpt(primaryPassage, filledAfter)) {
        const cappedAfter = trimExcerptTo300(filledAfter.passage, statement);
        conflictExcerpt = storeExcerptOnSource(
          cappedAfter ? { ...filledAfter, passage: cappedAfter } : filledAfter,
          assemblyContext?.sources
        );
      }
    }
    const scalePassages = [];
    if (hasRealExcerpt) scalePassages.push(primaryPassage);
    if (conflictExcerpt && typeof conflictExcerpt.passage === "string" && conflictExcerpt.passage.trim()) {
      if (isDistinctExcerpt(primaryPassage, conflictExcerpt)) {
        scalePassages.push(conflictExcerpt.passage);
      }
    }
    const confirmingForScale = outSupportSpans
      .filter((s) => typeof s?.passage === "string" && s.passage.trim())
      .filter((s) => s.classification !== "conflicting")
      .map((s) => s.passage);
    const scaleHit = applyScaleCauseCheck({
      statement,
      displayedPassages: scalePassages,
      confirmingPassages: confirmingForScale.length ? confirmingForScale : scalePassages,
      displayVerdict: honestDisplayVerdict,
      evidenceSummary,
    });
    if (scaleHit.applied) {
      pushRewrite(
        classificationRewrites,
        "scale_cause",
        honestDisplayVerdict,
        scaleHit.displayVerdict,
        typeof scaleHit.reason === "string" ? scaleHit.reason : ""
      );
      honestDisplayVerdict = scaleHit.displayVerdict;
      if (scaleHit.concernLevel) concernLevel = scaleHit.concernLevel;
      displayVerdictReason = scaleHit.displayVerdictReason;
      evidenceSummary = scaleHit.evidenceSummary;
      console.info(
        `[stage7] scale-cause statementIndex=${stmtIdx} reason=${scaleHit.reason}`
      );
    }
    const roleHit = applyRolePartyCheck({
      statement,
      displayedPassages: scalePassages,
      displayVerdict: honestDisplayVerdict,
      commentaryNotReviewed,
      evidenceSummary,
    });
    if (roleHit) {
      evidenceSummary = roleHit.evidenceSummary;
      if (roleHit.demoted) {
        pushRewrite(
          classificationRewrites,
          "role_party",
          honestDisplayVerdict,
          roleHit.displayVerdict,
          `${roleHit.draftParty || ""} paired with ${roleHit.sourceParty || ""}`
        );
        honestDisplayVerdict = roleHit.displayVerdict;
        if (roleHit.concernLevel) concernLevel = roleHit.concernLevel;
        displayVerdictReason = roleHit.displayVerdictReason;
      }
      console.info(
        `[stage7] role-party statementIndex=${stmtIdx} prep=${roleHit.preposition} draft=${roleHit.draftParty} source=${roleHit.sourceParty}`
      );
    }
    const conflictFaceFinal =
      supportState === "conflicting" || honestDisplayVerdict === "conflict" || hasConflict === true;
    if (honestDisplayVerdict !== "supported_full") {
      evidenceSummary = dropMatchTheSourceSentences(evidenceSummary);
      evidenceSummary = markConfirmingInsideConflict(evidenceSummary);
    }
    const shownPassages = [];
    if (hasRealExcerpt) shownPassages.push(primaryPassage);
    if (conflictExcerpt && typeof conflictExcerpt.passage === "string" && conflictExcerpt.passage.trim()) {
      shownPassages.push(conflictExcerpt.passage);
    }
    if (shownPassages.length > 0 && !String(evidenceSummary || "").trim()) {
      let emptyCommentRoute = "stripped";
      if (droppedAbsenceCommentary) emptyCommentRoute = "empty_confirmation_cleared";
      else if (commentaryNotReviewed) emptyCommentRoute = "commentary_not_reviewed";
      else if (!String(rawCommentary || "").trim()) emptyCommentRoute = "never_written";
      const filled = fillQuoteWithoutComment({
        commentary: evidenceSummary,
        statement,
        passages: shownPassages,
        allowMatchSentences: honestDisplayVerdict === "supported_full",
      });
      evidenceSummary = filled.commentary;
      if (filled.filled === true) {
        commentaryNotReviewed = false;
        console.info(
          `[stage7] quote-without-comment statementIndex=${stmtIdx} route=${emptyCommentRoute} named=${filled.named.length} fallback=${filled.fallback === true}`
        );
      }
    }
    const stamped = finalizeConflictSlot({
      conflictFace: conflictFaceFinal,
      primaryExcerpt: hasRealExcerpt ? primaryPassage : null,
      conflictExcerpt,
    });
    conflictExcerpt = stamped.conflictExcerpt;
    const conflictExcerptEmptyReason = stamped.conflictExcerptEmptyReason;
    const sourceAware = applyEditorialSourceAwareness({
      statement,
      concerns: editorialOut.editorialConcerns,
      passages: matchedPassagesFromCard({
        primaryExcerpt: hasRealExcerpt ? primaryPassage : null,
        conflictExcerpt,
        supportSpans: outSupportSpans,
        sourceMatches: entry.sourceMatches,
      }),
      editorialVerdict: editorialOut.editorialVerdict,
      outputType: assemblyContext?.outputType,
    });
    if (sourceAware.dropped.length > 0) {
      silences.push({
        id: "source_awareness",
        reason: "dropped",
        count: sourceAware.dropped.length,
        content: sourceAware.dropped.map((row) => String(row?.text || "").trim()).filter(Boolean),
      });
      editorialOut = {
        ...editorialOut,
        editorialConcerns: sourceAware.concerns,
        editorialVerdict: sourceAware.editorialVerdict,
      };
      if (sourceAware.suggestedDirection !== undefined) {
        editorialOut.editorialSuggestedDirection = sourceAware.suggestedDirection;
      }
      if (sourceAware.suggestedRewrite !== undefined) {
        editorialOut.editorialSuggestedRewrite = sourceAware.suggestedRewrite;
      }
    }
    const forwardLooking = dropForwardLookingInExcerpt(editorialOut.complianceConcerns, {
      statementText: statement,
      primaryExcerpt: hasRealExcerpt ? primaryPassage : "",
      conflictExcerpt,
    });
    if (forwardLooking.dropped.length > 0) {
      silences.push({
        id: "forward_looking",
        reason: "dropped",
        count: forwardLooking.dropped.length,
        content: forwardLooking.dropped.map((row) => concernContent(row)).filter(Boolean),
      });
      const nextVerdict = editorialOut.complianceVerdict;
      editorialOut = {
        ...editorialOut,
        complianceConcerns: forwardLooking.concerns,
        complianceVerdict:
          forwardLooking.concerns.length === 0 && nextVerdict !== "not_reviewed" ? "clean" : nextVerdict,
      };
    }
    const sharedPhrase = dropSharedPhrase(editorialOut.editorialConcerns, editorialOut.complianceConcerns);
    if (sharedPhrase.silences.length) {
      silences.push(...sharedPhrase.silences);
      editorialOut = { ...editorialOut, editorialConcerns: sharedPhrase.editorial };
    }
    const resolvedOrg = resolveAuthoringOrganisationName(assemblyContext?.authoringOrganisation);
    const materiality = computeCardMateriality({
      statement,
      evidenceVerdict: verdict,
      editorialConcerns: editorialOut.editorialConcerns,
      complianceConcerns: editorialOut.complianceConcerns,
      sourceRecencyConcerns,
      framingFidelityConcerns,
      authoringOrganisation: resolvedOrg,
    });
    const draftStatements = Array.isArray(assemblyContext?.draftStatements)
      ? assemblyContext.draftStatements
      : [];
    const factualBadge = factualBadgeForStatement({
      statement,
      displayVerdict: honestDisplayVerdict,
      commentaryNotReviewed,
      evidenceEnabled: reviewEnabled(assemblyContext, "evidenceEnabled"),
      draftStatements,
    });

    if (resolvedOrg) {
      editorialOut = {
        ...editorialOut,
        editorialConcerns: scrubConcernList(editorialOut.editorialConcerns, resolvedOrg),
        complianceConcerns: scrubConcernList(editorialOut.complianceConcerns, resolvedOrg),
      };
    }
    const houseSplit = splitHouseStyle(editorialOut.editorialConcerns);
    const houseStyleConcerns = houseSplit.houseStyle;
    if (houseStyleConcerns.length) {
      editorialOut = {
        ...editorialOut,
        editorialConcerns: houseSplit.editorial,
        editorialVerdict: editorialOut.editorialVerdict === "not_reviewed" || houseSplit.editorial.length
          ? editorialOut.editorialVerdict
          : "clean",
      };
    }
    if ((honestDisplayVerdict === "not reviewed" || supportState === "skipped") && !evidenceNotReviewedReason) {
      evidenceNotReviewedReason = notReviewedReasonFromMatches(entry.sourceMatches);
    }
    const partialGround = isPartialCard({ supportState, displayVerdict: honestDisplayVerdict })
      ? partialGroundFromMatches(entry.sourceMatches) || partialGroundFromCard({ evidenceSummary })
      : null;
    const matchExplanations = matchExplanationsFromMatches(entry.sourceMatches);
    if (Array.isArray(editorialOut.silences) && editorialOut.silences.length) {
      silences.push(...editorialOut.silences);
    }
    const editorialRest = { ...editorialOut };
    delete editorialRest.silences;
    const passageText = typeof primaryPassage === "string" ? primaryPassage : "";
    const quoteOk = Boolean(passageText.trim()) && quoteIsVerbatim(passageText, assemblyContext?.sources);
    if (passageText.trim() && !quoteOk) {
      console.warn(`[evidence-line] quote is not in the cited source statementIndex=${stmtIdx}`);
      silences.push({ id: "source_quote_not_verbatim", reason: "the passage was not in the cited source", count: 1 });
    }
    const fileName = gatedPrimary?.sourceLabel || primaryExcerpt?.sourceLabel || "";
    const line = evidenceLine({
      fileName,
      quote: quoteOk ? passageText : "",
      statement,
    });
    const scaleFinding = /^The source names a valuation uplift in /.test(String(evidenceSummary || "").trim());
    const readerSummary = scaleFinding ? evidenceSummary : (line || evidenceSummary);
    if (passageText.trim() && !/[\p{L}\p{N}]/u.test(passageText) && excerptNotLocatable !== true) {
      silences.push({
        id: "excerpt_unreadable",
        reason: "passage has no letter or digit and was not marked unlocatable",
      });
    }

    const card = {
      index: Number.isFinite(statementIndex) ? statementIndex : 0,
      statement,
      charStart,
      charEnd,
      supportState,
      hasConflict,
      primaryExcerpt: hasRealExcerpt ? primaryPassage : null,
      conflictExcerpt,
      conflictExcerptEmptyReason,
      evidenceSummary: readerSummary,
      commentaryUnaddressed,
      commentaryNotReviewed,
      commentaryNotReviewedReason: commentaryNotReviewed
        ? typeof entry?.commentaryResult?.notReviewedReason === "string"
          ? entry.commentaryResult.notReviewedReason
          : null
        : null,

      // Additional existing qcCard fields preserved for frontend compatibility.
      supportRefIds,
      supportRefTitles,
      primaryRefId: null,
      primaryRefTitle: gatedPrimary?.sourceLabel ?? primaryExcerpt?.sourceLabel ?? null,
      primarySourceOrigin: null,
      primaryExcerptText: hasRealExcerpt ? primaryPassage : null,
      excerptNotLocatable,
      primaryExcerptStart: hasRealExcerpt && Number.isFinite(gatedPrimary?.start) ? gatedPrimary.start : null,
      primaryExcerptEnd: hasRealExcerpt && Number.isFinite(gatedPrimary?.end) ? gatedPrimary.end : null,
      primaryExcerptLineIds: hasRealExcerpt && Array.isArray(gatedPrimary?.lineIds) ? gatedPrimary.lineIds : null,
      primaryExcerptParts: hasRealExcerpt && Array.isArray(gatedPrimary?.parts) && gatedPrimary.parts.length > 1
        ? gatedPrimary.parts
        : null,
      excerptLead: hasRealExcerpt && gatedPrimary?.excerptLead === true,
      excerptTail: hasRealExcerpt && gatedPrimary?.excerptTail === true,
      excerptCut: hasRealExcerpt && gatedPrimary?.excerptCut === true,
      secondarySupportCount: 0,
      supportingReferenceIds: [],
      supportingReferenceTitles: [],
      hasRealExcerpt,
      conflictValues: null,
      reasoningHeadline: null,
      reasoningParagraph: readerSummary || null,
      ...(line
        ? {
            evidenceLine: line,
            sourceQuote: quoteOk ? passageText : "",
          }
        : {}),
      displayMode: supportState,
      draftSpan: { startChar: charStart, endChar: charEnd },
      evidenceTrace: [],
      selectedExcerptReason: null,
      excerptMatchType: "none",
      suggestedImprovement: null,
      whyItMatters: null,
      displayVerdict: honestDisplayVerdict,
      factualBadge,
      displayVerdictReason,
      evidenceNotReviewedReason,
      concernLevel,
      evidenceConcernLevel: concernLevel,
      sentenceSubclaimCount: null,
      qcClaimId: null,
      originalClaimText: statement || null,
      citationHovers: [],
      primaryExcerptTrusted: false,
      conflictEvidence: null,
      pipelineVersion: "v4",
      supportSpans: outSupportSpans,
      unsupportedSpans,
      stage2SourceFingerprints,
      materiality: houseStyleConcerns.length
        ? computeCardMateriality({
          statement,
          evidenceVerdict: verdict,
          editorialConcerns: editorialOut.editorialConcerns,
          complianceConcerns: editorialOut.complianceConcerns,
          sourceRecencyConcerns,
          framingFidelityConcerns,
          authoringOrganisation: resolvedOrg,
        })
        : materiality,
      houseStyleConcerns,
      sourceRecencyConcerns: scrubConcernList(sourceRecencyConcerns, resolvedOrg),
      framingFidelityConcerns: scrubConcernList(framingFidelityConcerns, resolvedOrg),
      supersededSourceNotes: Array.isArray(entry.supersededSourceNotes) ? entry.supersededSourceNotes : [],
      ...editorialRest,
      ...(partialGround ? { partialGround } : {}),
      ...(matchExplanations.length ? { matchExplanations } : {}),
      ...(classificationRewrites.length ? { classificationRewrites } : {}),
      ...(rewrites.length ? { rewrites } : {}),
      ...(silences.length ? { silences } : {}),
    };
    if (entry.claimSpans && typeof entry.claimSpans === "object") {
      card.decomposed = entry.claimSpans.decomposed === true;
      card.claimUpgrade = entry.claimSpans.claimUpgrade === true;
      card.claims = Array.isArray(entry.claimSpans.claims) ? entry.claimSpans.claims : [];
    }
    if (entry.coverageUnion && typeof entry.coverageUnion === "object") {
      card.coverageUnion = entry.coverageUnion;
    }
    const dated = applySourceDatelineToCard(card, assemblyContext?.sources);
    if (dated && dated !== card && dated.displayVerdict !== card.displayVerdict) {
      const line = typeof dated.conflictExcerpt?.passage === "string" ? dated.conflictExcerpt.passage : "";
      pushRewrite(
        classificationRewrites,
        "announcement_dateline",
        card.displayVerdict,
        dated.displayVerdict,
        line || dated.displayVerdictReason || ""
      );
      dated.classificationRewrites = classificationRewrites.slice();
    }
    const drops = [...dropsFromSilences(dated.silences), ...dropsFromRewrites(dated.classificationRewrites)];
    if (drops.length) dated.drops = drops;
    return sealReaderCard(dated);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err || "");
    const statement = typeof entry?.statementText === "string"
      ? entry.statementText
      : typeof entry?.text === "string"
        ? entry.text
        : "";
    const draft = typeof assemblyContext?.draftText === "string" ? assemblyContext.draftText : "";
    let card = pushSilence(safeCard(statementIndex, assemblyContext), {
      id: "assemble_failed",
      reason: "could_not_determine",
      count: 1,
      content: [message || "the error had no message"],
    });
    card.statement = statement;
    // B617: never leave {0,0} when the statement still sits in the draft.
    if (draft && statement) {
      const [placed] = applyEnsuredSpans(draft, [{
        text: statement,
        startChar: entry?.startChar,
        endChar: entry?.endChar,
        charStart: entry?.charStart,
        charEnd: entry?.charEnd,
      }]);
      if (placed && Number.isFinite(placed.startChar) && placed.endChar > placed.startChar) {
        card = {
          ...card,
          charStart: placed.charStart,
          charEnd: placed.charEnd,
          draftSpan: placed.draftSpan,
        };
      }
    }
    // Editorial/Caution must still surface a not-reviewed reason, never a bare miss.
    if (!card.editorialNotReviewedReason) {
      card.editorialNotReviewedReason = message || "Assemble could not finish this card.";
    }
    if (!card.complianceNotReviewedReason) {
      card.complianceNotReviewedReason = message || "Assemble could not finish this card.";
    }
    pushDrop(card, {
      rule: "assemble_failed",
      reason: "could_not_determine",
      content: message || "the error had no message",
    });
    return card;
  }
}
