/**
 * B404. Attaches the reading contract to an assembled review.
 * QC_READING_VIEW defaults on. Set it to 0 to leave the card untouched.
 * The note step is claude-opus-4-7. Temperature is omitted for that model.
 */
import { dealStatusValue, writingInputsSource } from "../deal-status.mjs";
import { sentenceList } from "../text/sentences.mjs";
import { leaveOutPrompt, writingBrief } from "../prompt-library/compose.mjs";
import { houseStyleNoteLine } from "../house-style-choice.mjs";
import { buildDraftMarks, marksForCombinedState } from "./draft-marks.mjs";
import { dropRecord, dropsFromSilences, pushDrop, rejectionContent } from "./drop-record.mjs";
import { combinedVerdict } from "./combined-verdict.mjs";
import { reviewStatementConcerns } from "./editorial-compliance-reviewer.mjs";
import { splitHouseStyle } from "./house-style.mjs";
import { acceptedPercentSurface } from "./card-truth.mjs";
import { citedPassageOf } from "./quote-bears.mjs";
import { statementVerdict } from "./statement-verdict.mjs";
import { shownLabel, shownState, shownTier, shownTrace } from "./shown-verdict.mjs";
import { stripLengthClaims } from "./writer-note-length.mjs";
import { settledChoiceBlock } from "./writer-choices.mjs";
import { cardEvidenceFindings, shownEvidenceProse } from "./evidence-findings.mjs";
import { finaliseShownReason } from "./b595-card-rules.mjs";
import { sealReaderCard } from "./reader-prose-guard.mjs";
import { locateStatementAt, locateStatements } from "./locate-statement.mjs";
import {
  DATE_EXTRACT_LIMIT,
  READING_NOTE_PROMPT,
  WRITER_FEEDBACK_PROMPT,
  acceptNote,
  applyReadingContract,
  buildFacts,
  draftHeader,
  missingBenchmarkCard,
  noteForReader,
  sentenceState,
  settleFacts,
  shownOccurrences,
  suppressReassurance,
} from "./reading-contract.mjs";
import { READER_LINES } from "./reader-lines.mjs";
import { classifyCard } from "./review-summary.mjs";
import { enforceCardConsistency } from "./card-consistency.mjs";
import { applyExitGate, applyExitGateToResponse } from "./exit-gate.mjs";
import { approximationBrief, publicInvestmentProblem, settleApproximationNote } from "./figure-approximation.mjs";
import { craftNoteEndorsement, unsupportedNoteClaim } from "./craft-note-ban.mjs";
import { applyNoteHouseStyle } from "./note-house-style.mjs";
import { resolveAuthoringOrganisationName } from "./first-person-actor.mjs";
import { applyConsistencyToNote, consistencyFindingsText } from "./consistency.mjs";
import { droppedMarkSilence, scrubConcernList } from "./worked-record.mjs";
import { filterAttributionSafeConcerns } from "./attribution-safe-proposals.mjs";
import { partialSentence } from "./partial-sentence.mjs";
import { sourceRole } from "../source-role.mjs";
import { extractSourceAsOfDate } from "./source-recency.mjs";
import { applyClearingLine } from "./clearing-line.mjs";
import { cardConsistencyPromptLines, stripNoteCardContradictions } from "./note-card-consistency.mjs";
import { spellingPromptLine } from "./house-spelling.mjs";
import { findSecondValue } from "./pipeline-v4/second-value.mjs";

export { stripNoteCardContradictions } from "./note-card-consistency.mjs";
export { dedupeJoinedReason } from "./note-card-consistency.mjs";

export const READING_MODEL = "claude-opus-4-7";

export const PROPOSAL_PROMPT = `Name the source's counterpart for each fact marked not_found. Return one JSON object with a replacements array.

Each object has index and text.
index is the position of that fact in the element list.
text is the source's own word or phrase for that fact, copied from the source, or the word none.
none is a complete answer. Use it when the source does not state a counterpart for that fact. A guess is worse than none.
One object for each not_found fact. Leave matched facts out of the array.`;

const RATES = { input: 5, output: 25 };

export function readingViewEnabled(env = process.env) {
  const raw = env?.QC_READING_VIEW;
  if (raw == null || String(raw).trim() === "") return true;
  const value = String(raw).trim().toLowerCase();
  return !(value === "0" || value === "false" || value === "off" || value === "no");
}

function sourceTexts(sources) {
  const list = Array.isArray(sources) ? sources : null;
  if (!list || list.length === 0) {
    throw new Error("attachReadingView: source text is missing");
  }
  const texts = list.map((source, index) => {
    if (typeof source === "string") return source;
    if (!source || typeof source.text !== "string") {
      throw new Error(`attachReadingView: source ${index} has no text`);
    }
    return source.text;
  });
  if (texts.every((text) => text.trim() === "")) {
    throw new Error("attachReadingView: source text is missing");
  }
  return { list, texts };
}

/** The source body the fact matcher sees, with each document's name, role, and date. */
export function readingSourceBody(sources) {
  return labelledSourceBlocks(sources);
}

function knownDate(source, text) {
  if (source && typeof source === "object") {
    if (typeof source.date === "string" && source.date.trim()) return source.date.trim();
    if (typeof source.asOf === "string" && source.asOf.trim()) return source.asOf.trim();
  }
  return documentDate(text);
}

function labelledSourceBlocks(sources) {
  const { list, texts } = sourceTexts(sources);
  return list.map((source, index) => {
    const text = texts[index];
    const label = typeof source === "string" ? `Source ${index + 1}` : documentLabel(source, index);
    const role = typeof source === "string" ? "facts" : sourceRole(source?.role);
    const date = knownDate(source, text);
    return `Document: ${label}\nRole: ${role}\nDate: ${date}\n\n${text}`;
  }).join("\n\n");
}

function documentLabel(source, index) {
  if (typeof source === "string") {
    throw new Error(`attachReadingView: source ${index} has no label`);
  }
  const label = typeof source?.label === "string" ? source.label.trim() : "";
  if (!label) throw new Error(`attachReadingView: source ${index} has no label`);
  return label;
}

function documentDate(text) {
  const asOf = extractSourceAsOfDate(text);
  if (!asOf || typeof asOf.raw !== "string" || !asOf.raw.trim()) return "no date";
  return asOf.raw.trim();
}

/**
 * Each document is a named block with its own date, or the words no date.
 * The block does not call a document later or earlier.
 */
export function readingSourceText(sources) {
  return labelledSourceBlocks(sources);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = String(text || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function proposalFrom(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  const indices = Array.isArray(parsed.disputedIndices) ? parsed.disputedIndices : parsed.disputedElements;
  return {
    bucket: typeof parsed.bucket === "string" ? parsed.bucket.trim().toLowerCase() : parsed.bucket,
    text: typeof parsed.note === "string" ? parsed.note : "",
    disputedIndices: indices,
    replacements: Array.isArray(parsed.replacements) ? parsed.replacements : undefined,
    documentValues: Array.isArray(parsed.documentValues) ? parsed.documentValues : undefined,
    completion: typeof parsed.completion === "string" ? parsed.completion.trim().toLowerCase() : undefined,
    ...(Object.prototype.hasOwnProperty.call(parsed, "evidenceCheck")
      ? { evidenceCheck: parsed.evidenceCheck }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(parsed, "evidenceCheckWhy")
      ? { evidenceCheckWhy: parsed.evidenceCheckWhy }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(parsed, "statementPeriod")
      ? { statementPeriod: parsed.statementPeriod == null ? null : String(parsed.statementPeriod) }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(parsed, "sourcePeriod")
      ? { sourcePeriod: parsed.sourcePeriod == null ? null : String(parsed.sourcePeriod) }
      : {}),
  };
}

/** The system prompt the note call sends, with every document block under Source. */
export function readingNoteSystem(sourceText, eventType) {
  if (typeof sourceText !== "string" || !sourceText.trim()) {
    throw new Error("readingNoteSystem: source text is missing");
  }
  const leaveOut = leaveOutPrompt(eventType);
  const tail = leaveOut ? `\n\n${leaveOut}` : "";
  return `${READING_NOTE_PROMPT}${tail}\n\nSource:\n${sourceText}`;
}

function sourcesForReading(sources, dealStatus) {
  const list = Array.isArray(sources) ? sources : [];
  const confirmation = writingInputsSource(dealStatus);
  if (!confirmation) return list;
  return [...list, { label: confirmation.label, role: confirmation.role, text: confirmation.text }];
}

function retryPrompt(reason, previous) {
  return `The previous reply was refused. Reason: ${reason}.
bucket must be one of these words, and nothing else:
conflicts
beyond
wording
none
disputedIndices must be an array of integers.
completion must be pending, predates, or none.
When two documents give different values for the same period, bucket is conflicts. Name which document gives which value in documentValues. Do not call that a restatement.
A figure for a different period is not a contradiction. When the periods differ, or the source does not speak to the sentence's period, bucket is beyond.
statementPeriod and sourcePeriod are required. Use a form such as Q2 2026, or null.
evidenceCheck must be mistaken, agrees, or none. evidenceCheckWhy is one sentence, or empty when evidenceCheck is none. Do not copy evidenceCheckWhy into the note.
When an evidence check was included, the note addresses that check in ordinary sentences about the draft and the sources.
A sentence about the source starts with The source. Do not start that sentence with It.
Describe what the source says and what the statement says.
Previous note:
${previous || "(empty)"}`;
}

/** The evidence check's point, and any fact the source does not contain, for the same reader call. */
export function evidenceFindingsForReader(card) {
  const ground = typeof card?.partialGround?.text === "string" ? card.partialGround.text.trim() : "";
  const all = Array.isArray(card?.matchExplanations) ? card.matchExplanations : [];
  // B591h. With several sources, one source not covering a sentence says nothing when another
  // source confirms it. Passing that "does not" line made the reader argue with it in the
  // reason users read ("The evidence check is wrong ..."). Use it only when no source confirms.
  const cls = (row) => String(row?.classification || "");
  const confirmedSomewhere = all.some((row) => cls(row) === "confirmed");
  const addressed = all.filter((row) => ["partially_confirmed", "conflicting"].includes(cls(row)));
  const matches = confirmedSomewhere ? [] : addressed.length ? addressed : all;
  const fromMatch = matches
    .map((row) => (typeof row?.explanation === "string" ? row.explanation.trim() : ""))
    .find((text) => /does not/i.test(text)) || "";
  const unmatched = [];
  for (const item of Array.isArray(card?.unmatchedElements) ? card.unmatchedElements : []) {
    const surface = typeof item === "string" ? item : item?.surface;
    if (typeof surface === "string" && surface.trim()) unmatched.push(surface.trim());
  }
  return { point: ground || fromMatch, unmatched };
}

/** The user message for one statement. An evidence check is included only when one was found. */
export function readingUserPrompt(statement, facts, evidence, context) {
  const list = Array.isArray(facts) ? facts : [];
  const elements = list.map((fact, index) => `${index}. ${fact.kind}: ${fact.surface}`).join("\n");
  const lines = [`Statement:\n${statement}`, `Elements:\n${elements || "(none)"}`];
  const point = typeof evidence?.point === "string" ? evidence.point.trim() : "";
  const unmatched = Array.isArray(evidence?.unmatched)
    ? evidence.unmatched.filter((item) => typeof item === "string" && item.trim())
    : [];
  if (point || unmatched.length) {
    const check = [];
    if (point) check.push(point);
    for (const name of unmatched) check.push(`Unmatched fact: ${name}`);
    lines.push(`Evidence check:\n${check.join("\n")}`);
  }
  const brief = approximationBrief(statement, context?.sourceText, context?.visibility);
  if (brief) lines.push(brief);
  const other = typeof context?.otherPassage === "string" ? context.otherPassage.trim() : "";
  if (other) lines.push(`Other source passage:\n${other}`);
  return lines.join("\n\n");
}

/** The other source sentence for the same quantity, when the source states one. */
export function otherPassageForJudge(statement, sourceText) {
  if (typeof statement !== "string" || !statement.trim()) {
    throw new Error("otherPassageForJudge: statement is missing");
  }
  if (typeof sourceText !== "string") {
    throw new Error("otherPassageForJudge: source text is missing");
  }
  const hit = findSecondValue(statement, sourceText);
  const passage = typeof hit?.passage === "string" ? hit.passage.trim() : "";
  return passage;
}

function userPrompt(statement, facts, evidence, context) {
  return readingUserPrompt(statement, facts, evidence, context);
}

function presentFact(fact) {
  return {
    ...fact,
    shown: shownOccurrences(fact),
    benchmarkCard: missingBenchmarkCard(fact),
  };
}

function listUsd(usage) {
  return ((Number(usage?.inputTokens) || 0) / 1_000_000) * RATES.input
    + ((Number(usage?.outputTokens) || 0) / 1_000_000) * RATES.output;
}

/** The craft note, and the per-sentence reading note. Other spans stay permissive. */
export function writerJsonSchemaForSpan(spanName) {
  if (spanName === "b404-note" || spanName === "b404-note-retry") return readingNoteJsonSchema();
  if (spanName !== "b404-writer" && spanName !== "b404-writer-retry") return undefined;
  return {
    type: "object",
    properties: {
      note: {
        type: "array",
        minItems: 2,
        items: { type: "string" },
        description: "The note as paragraphs, at least two. Plain sentences. Do not put a heading or a label on a paragraph.",
      },
    },
    required: ["note"],
  };
}

/** The reading note answers in a fixed form. The validator still accepts or refuses it. */
export function readingNoteJsonSchema() {
  return {
    type: "object",
    properties: {
      bucket: { type: "string", enum: ["conflicts", "beyond", "wording", "none"] },
      note: { type: "string" },
      completion: { type: "string", enum: ["pending", "predates", "none"] },
      disputedIndices: { type: "array", items: { type: "integer" } },
      statementPeriod: { type: ["string", "null"] },
      sourcePeriod: { type: ["string", "null"] },
      evidenceCheck: { type: "string", enum: ["mistaken", "agrees", "none"] },
      evidenceCheckWhy: { type: "string" },
      documentValues: {
        type: "array",
        items: {
          type: "object",
          properties: {
            document: { type: "string" },
            value: { type: "string" },
          },
          required: ["document", "value"],
        },
      },
    },
    required: ["bucket", "note", "completion", "disputedIndices", "documentValues", "statementPeriod", "sourcePeriod", "evidenceCheck", "evidenceCheckWhy"],
  };
}

/**
 * The stored note is one string. A list of paragraphs joins with a blank line.
 * A string that is itself that list is unwrapped, including one the model
 * wrapped in brackets and then broke with an inner quotation mark. Any other
 * string is kept, because the prompt example is still a string and dropping
 * it would withhold the note. A list that contains a non-string is empty.
 */
export function joinWriterNoteParagraphs(value) {
  if (typeof value === "string") return paragraphsFromString(value);
  if (!Array.isArray(value)) return "";
  const paragraphs = [];
  for (const item of value) {
    if (typeof item !== "string") return "";
    const trimmed = item.trim();
    if (trimmed) paragraphs.push(trimmed);
  }
  return paragraphs.join("\n\n");
}

function paragraphsFromString(value) {
  const trimmed = value.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return trimmed;
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return joinWriterNoteParagraphs(parsed);
  } catch {
    // The brackets are not valid JSON. Try the broken list below.
  }
  if (!trimmed.startsWith("[\"") || !trimmed.endsWith("\"]")) return trimmed;
  const parts = trimmed.slice(2, -2).split("\", \"").map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return trimmed;
  return parts.join("\n\n");
}

async function defaultComplete(messages, spanName, spend) {
  const { calculateLlmCostUsd, callLLM } = await import("../observability.js");
  const result = await callLLM({
    provider: "anthropic",
    model: READING_MODEL,
    messages,
    temperature: null,
    seed: 1,
    responseFormat: "json",
    jsonSchema: writerJsonSchemaForSpan(spanName),
    spanName,
  });
  const usage = result.usage || {};
  spend.calls += 1;
  spend.inputTokens += Number(usage.inputTokens) || 0;
  spend.outputTokens += Number(usage.outputTokens) || 0;
  spend.cachedInputTokens += Number(usage.cachedInputTokens) || 0;
  spend.costUsd += calculateLlmCostUsd("anthropic", READING_MODEL, usage);
  spend.listUsd += listUsd(usage);
  return typeof result.text === "string" ? result.text : "";
}

async function readOne(statement, draft, sourceText, complete, factText, eventType, evidence, visibility) {
  const facts = buildFacts({ statement, draft, sourceText: typeof factText === "string" ? factText : sourceText });
  const system = readingNoteSystem(sourceText, eventType);
  const factSource = typeof factText === "string" ? factText : sourceText;
  const user = userPrompt(statement, facts, evidence, {
    sourceText: factSource,
    visibility,
    otherPassage: otherPassageForJudge(statement, factSource),
  });
  const corpus = [statement, sourceText].filter((part) => typeof part === "string" && part.trim());
  const firstText = await complete([
    { role: "system", content: system },
    { role: "user", content: user },
  ], "b404-note");
  let rawReply = typeof firstText === "string" ? firstText : "";
  let parsed = proposalFrom(parseJson(firstText));
  let accepted = acceptNote(parsed, facts, corpus);
  if (!accepted.ok) {
    const secondText = await complete([
      { role: "system", content: system },
      { role: "user", content: user },
      { role: "assistant", content: firstText || "{}" },
      { role: "user", content: retryPrompt(accepted.reason, parsed?.text || "") },
    ], "b404-note-retry");
    rawReply = typeof secondText === "string" ? secondText : "";
    parsed = proposalFrom(parseJson(secondText));
    accepted = acceptNote(parsed, facts, corpus);
  }
  const refused = !accepted.ok;
  const note = refused ? { refused: true } : {
    ...accepted.note,
    text: applyClearingLine(accepted.note.text),
  };
  const settled = settleFacts(facts, note).map(presentFact);
  const shown = refused ? note : suppressReassurance(note, settled);
  const silences = [];
  const disputes = Array.isArray(accepted.rejections) ? accepted.rejections : [];
  if (refused) {
    silences.push({
      id: "note_refused",
      reason: accepted.reason || "refused",
      rawReply,
      count: 1,
      rejections: disputes,
      content: [typeof parsed?.text === "string" ? parsed.text.trim() : ""].filter(Boolean),
    });
  } else if (shown?.reassuranceCleared === true || (typeof note?.text === "string" && shown?.text !== note.text)) {
    const before = typeof note?.text === "string" ? note.text : "";
    const after = typeof shown?.text === "string" ? shown.text : "";
    const kept = new Set(sentenceList(after));
    const removed = sentenceList(before).filter((part) => !kept.has(part));
    if (shown?.reassuranceCleared === true) {
      silences.push({
        id: "reassurance_stripped",
        reason: "every sentence was removed and the label has no why",
        count: removed.length || 1,
        content: removed.length ? removed : [before].filter(Boolean),
      });
    } else if (removed.length) {
      silences.push({
        id: "reassurance_sentence",
        reason: "a reassuring sentence was removed",
        count: removed.length,
        content: removed,
      });
    }
  }
  if (!refused && disputes.length) {
    silences.push({
      id: "note_rejections",
      reason: "disputes were dropped",
      count: disputes.length,
      content: disputes.map(rejectionContent).filter(Boolean),
    });
  }
  return {
    facts: settled,
    note: shown,
    sentenceState: sentenceState(settled, note),
    silences,
    rejections: Array.isArray(accepted.rejections) ? accepted.rejections : [],
    withheldReason: refused ? accepted.reason || "refused" : null,
  };
}

/** One note per statement. The same call the review uses. No writer note. */
export async function noteDraft({ statements, draft, sourceText, complete } = {}) {
  if (typeof draft !== "string") throw new Error("noteDraft: draft is missing");
  if (typeof sourceText !== "string") throw new Error("noteDraft: source text is missing");
  const rows = Array.isArray(statements) ? statements : null;
  if (!rows) throw new Error("noteDraft: statements are missing");
  const spend = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costUsd: 0, listUsd: 0 };
  const run = complete || ((messages, spanName) => defaultComplete(messages, spanName, spend));
  const notes = [];
  for (const statement of rows) {
    const text = typeof statement === "string" ? statement : statement?.text;
    if (typeof text !== "string" || !text.trim()) throw new Error("noteDraft: a statement is missing its text");
    notes.push(await readOne(text, draft, sourceText, run));
  }
  return { notes, spend };
}

function keptProposalRows(parsed, facts) {
  const rows = Array.isArray(parsed?.replacements) ? parsed.replacements : [];
  const out = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const index = Number(row.index);
    const text = typeof row.text === "string" ? row.text.trim() : "";
    if (!Number.isInteger(index) || index < 0 || index >= facts.length || !text) continue;
    if (facts[index].status !== "not_found") continue;
    out.push({ index, text });
  }
  return out;
}

/**
 * The proposal call. Separate from the note, because asking inside the note
 * moved clean statements. One call per statement that has a not_found fact.
 * Statements with none are not called.
 */
export async function proposeDraft({ statements, draft, sourceText, complete } = {}) {
  if (typeof draft !== "string") throw new Error("proposeDraft: draft is missing");
  if (typeof sourceText !== "string") throw new Error("proposeDraft: source text is missing");
  const rows = Array.isArray(statements) ? statements : null;
  if (!rows) throw new Error("proposeDraft: statements are missing");
  const spend = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costUsd: 0, listUsd: 0 };
  const run = complete || ((messages, spanName) => defaultComplete(messages, spanName, spend));
  const proposals = [];
  for (const statement of rows) {
    const text = typeof statement === "string" ? statement : statement?.text;
    if (typeof text !== "string" || !text.trim()) throw new Error("proposeDraft: a statement is missing its text");
    const facts = buildFacts({ statement: text, draft, sourceText });
    if (!facts.some((fact) => fact.status === "not_found")) {
      proposals.push({ facts, replacements: [], called: false });
      continue;
    }
    const missing = facts.map((fact, index) => (fact.status === "not_found" ? String(index) : null)).filter(Boolean);
    const reply = await run([
      { role: "system", content: `${PROPOSAL_PROMPT}\n\nSource:\n${sourceText}` },
      { role: "user", content: `${userPrompt(text, facts)}\n\nnot_found indices: ${missing.join(", ")}` },
    ], "b411-proposal");
    proposals.push({ facts, replacements: keptProposalRows(parseJson(reply), facts), called: true });
  }
  return { proposals, spend };
}

/** A leading form of address is not part of the note. */
export function stripSalutation(text) {
  return String(text || "").replace(/^(?:dear\s+)?(?:colleague|team|all|friends|everyone|writer|editor)s?[,:]?\s+/i, "").replace(/^(?:hi|hello|hey)[,:]?\s+/i, "").trim();
}

export function writerText(raw) {
  const parsed = parseJson(raw);
  if (parsed && typeof parsed === "object") {
    for (const key of ["note", "feedback", "text"]) {
      if (!Object.prototype.hasOwnProperty.call(parsed, key)) continue;
      const joined = joinWriterNoteParagraphs(parsed[key]);
      if (joined) return stripSalutation(applyNoteHouseStyle(joined));
    }
  }
  return "";
}

/**
 * B650. Two literal strings. This does not decide what the note means.
 * A hit is refused, and the note is written again once.
 */
export function reviewerNoteFormReason(text) {
  if (typeof text !== "string") throw new Error("reviewerNoteFormReason: text is missing");
  if (/to fix:/i.test(text)) return "To fix:";
  if (/\bthe brief\b/i.test(text)) return "the brief";
  return null;
}

function writerAttempt(raw, context) {
  const text = writerText(raw);
  if (!text) return { text, reason: "empty" };
  const form = reviewerNoteFormReason(text);
  if (form) return { text, reason: form };
  if (context && typeof context === "object") {
    return { text, reason: unsupportedNoteClaim(text, context) };
  }
  return { text, reason: craftNoteEndorsement(text) };
}

/**
 * The first reply is kept when it clears the ban.
 * A refusal keeps both attempts: the text, and the phrase or "empty".
 * The ban list is unchanged. The retry prompt is unchanged.
 */
export function settleWriterNote(firstRaw, secondRaw, context) {
  const first = writerAttempt(firstRaw, context);
  if (first.text && !first.reason) {
    return { writerFeedback: first.text, writerFeedbackStatus: "shown" };
  }
  if (secondRaw === undefined) {
    throw new Error("settleWriterNote: the retry text is missing");
  }
  const second = writerAttempt(secondRaw, context);
  const writerFeedbackAttempts = [first, second];
  if (second.text && !second.reason) {
    return {
      writerFeedback: second.text,
      writerFeedbackStatus: "shown",
      writerFeedbackAttempts,
    };
  }
  const refused = second.text || first.text || "";
  return {
    writerFeedback: null,
    writerFeedbackStatus: "withheld",
    writerFeedbackRefused: refused || null,
    writerFeedbackRefusal: second.reason || first.reason,
    writerFeedbackAttempts,
  };
}

/** Fields a stored run keeps. A missing reading is loud as nulls, not a shown note. */
export function writerNoteFields(reading) {
  if (!reading || typeof reading !== "object") {
    return { writerFeedback: null, writerFeedbackStatus: null };
  }
  const out = {
    writerFeedback: typeof reading.writerFeedback === "string" ? reading.writerFeedback : null,
    writerFeedbackStatus: reading.writerFeedbackStatus ?? null,
  };
  if (Array.isArray(reading.writerFeedbackAttempts)) {
    out.writerFeedbackAttempts = reading.writerFeedbackAttempts;
  }
  if (reading.writerFeedbackStatus === "withheld") {
    out.writerFeedbackRefused = reading.writerFeedbackRefused ?? null;
    out.writerFeedbackRefusal = reading.writerFeedbackRefusal ?? null;
  }
  return out;
}

/**
 * The writer record is not written onto the card.
 * A replay passes the stored card through here and reads the same identity back.
 */
export function passStoredCard(card) {
  if (!card || typeof card !== "object") throw new Error("passStoredCard: card is missing");
  return { card, writerNote: writerNoteFields(card.reading) };
}

/**
 * The label summariseReview will show, computed on sealed copies of the cards.
 * The note writer receives that same label. The copies are not the cards that ship.
 */
export function assessmentLabelForCards(cards, sources, { dealStatus, reviewOptions } = {}) {
  const list = Array.isArray(cards) ? cards : [];
  if (!list.length) return "";
  let copies;
  try {
    copies = list.map((card) => structuredClone(card));
  } catch (err) {
    console.warn("writer note: assessment label cards could not be copied", err instanceof Error ? err.message : err);
    return "";
  }
  for (const card of copies) {
    if (!card || typeof card !== "object") continue;
    card.summaryClass = classifyCard(card, reviewOptions);
    enforceCardConsistency(card);
  }
  const gated = applyExitGateToResponse({
    statements: copies.map((card) => ({
      text: typeof card?.statement === "string" ? card.statement : "",
      qcCard: card,
    })),
    sources,
    meta: { reviewOptions, dealStatus: dealStatus ?? null },
  }, { dealStatus: dealStatus ?? null, reviewOptions });
  const label = gated?.meta?.reviewSummary?.readiness;
  if (typeof label !== "string" || !label.trim()) {
    console.warn("writer note: assessment label is missing");
    return "";
  }
  return label.trim();
}

export function writerFeedbackInstructions({ eventType, outputType, visibility, houseStyle, cards, assessmentLabel, writerChoices } = {}) {
  const hasEvent = typeof eventType === "string" && eventType.trim();
  const hasOutput = typeof outputType === "string" && outputType.trim();
  const consistency = cardConsistencyPromptLines(cards);
  const spelling = spellingPromptLine(houseStyle?.spelling);
  const label = typeof assessmentLabel === "string" ? assessmentLabel.trim() : "";
  const labelLine = label
    ? `The assessment label is ${label}. The opening sentence matches that level.`
    : "";
  const settled = settledChoiceBlock(writerChoices);
  const settledBlock = settled ? `\n\n${settled}` : "";
  if (!hasEvent || !hasOutput) {
    console.warn("writer note: text type or output type is missing");
    return `${WRITER_FEEDBACK_PROMPT}

What this draft is for was not provided. Do not invent a name for this draft. Do not ask for risks and mitigants. A claim that needs a caveat belongs to the caution check, not this note.
${spelling}${labelLine ? `\n\n${labelLine}` : ""}${consistency ? `\n\n${consistency}` : ""}${settledBlock}`;
  }
  const brief = writingBrief({ eventType, outputType, visibility, houseStyle });
  const refer = eventType === "GENERAL"
    ? "For the draft itself say the text or your draft. This type of text means the kind of writing in general. Never call it an investment note."
    : "For the draft itself say the text or your draft. This type of text means the kind of writing in general.";
  const styleLine = houseStyleNoteLine(houseStyle);
  return `${WRITER_FEEDBACK_PROMPT}

${refer}
What this type of text should cover is below. Do not ask for content those lines do not call for. Do not ask for risks and mitigants unless those lines include them. A claim that needs a caveat belongs to the caution check, not this note.
If special instructions were not provided, do not demand them. Judge the text by what it evidently sets out to do.
${spelling}

${brief}${labelLine ? `\n\n${labelLine}` : ""}${styleLine ? `\n\n${styleLine}` : ""}${consistency ? `\n\n${consistency}` : ""}${settledBlock}`;
}

function faceForWriter(card, { sourceText, reviewSources, reviewOptions, dealStatus, draft, houseStyle, eventType }) {
  if (!card || typeof card !== "object") return card;
  try {
    const sourceTexts = (Array.isArray(reviewSources) ? reviewSources : [])
      .map((source) => (typeof source?.text === "string" ? source.text : ""))
      .filter((text) => text.trim());
    return applyExitGate({
      ...card,
      sourceCorpus: card.sourceCorpus || sourceText || null,
    }, {
      dealStatus,
      reviewOptions,
      sourceTexts,
      draftText: typeof draft === "string" ? draft : "",
      houseStyle,
      eventType,
    });
  } catch (err) {
    console.error("[problem] writer face could not be gated", err instanceof Error ? err.message : err);
    return card;
  }
}

function quietLength(settled) {
  if (!settled || typeof settled.writerFeedback !== "string") return settled;
  return { ...settled, writerFeedback: stripLengthClaims(settled.writerFeedback) };
}

export function findingsForWriter(statements, rows, cards) {
  const lines = [];
  const list = Array.isArray(statements) ? statements : [];
  const cardList = Array.isArray(cards) ? cards : [];
  for (let index = 0; index < list.length; index += 1) {
    const note = rows?.[index]?.note;
    const card = cardList[index] || rows?.[index];
    const combinedLabel = typeof card?.combinedVerdict?.label === "string" ? card.combinedVerdict.label.trim() : "";
    const label = combinedLabel
      || (typeof card?.sentenceLabel === "string" ? card.sentenceLabel.trim() : "");
    const reason = typeof card?.shownReason === "string" ? card.shownReason.trim()
      : typeof card?.reason === "string" ? card.reason.trim()
      : "";
    if (label || reason) {
      lines.push(`Sentence: ${list[index]}\nLabel: ${label || "Nothing raised"}${reason ? `\nReason: ${reason}` : ""}`);
    }
    if (!note || note.refused === true) continue;
    const text = typeof note.text === "string" ? note.text.trim() : "";
    if (!text) continue;
    if (!(label || reason)) lines.push(`Sentence: ${list[index]}\nFinding: ${text}`);
    else lines[lines.length - 1] += `\nFinding: ${text}`;
  }
  return lines.join("\n\n");
}

function applyNoteConsistency(settled, cards) {
  if (!settled || typeof settled.writerFeedback !== "string") return settled;
  const cleaned = stripNoteCardContradictions(settled.writerFeedback, cards);
  return { ...settled, writerFeedback: cleaned || settled.writerFeedback };
}

export async function writerNote(draft, complete, opts) {
  const system = writerFeedbackInstructions(opts);
  const findings = typeof opts?.findings === "string" ? opts.findings.trim() : "";
  const user = findings
    ? `${draft}\n\nFindings from this review:\n${findings}`
    : draft;
  const context = {
    cards: Array.isArray(opts?.cards) ? opts.cards : [],
    pairs: Array.isArray(opts?.pairs) ? opts.pairs : [],
  };
  const firstText = await complete([
    { role: "system", content: system },
    { role: "user", content: user },
  ], "b404-writer");
  const first = writerAttempt(firstText, context);
  if (first.text && !first.reason) {
    return applyNoteConsistency(quietLength(settleWriterNote(firstText, undefined, context)), opts?.cards);
  }
  const secondText = await complete([
    { role: "system", content: system },
    { role: "user", content: `${user}\n\nThe previous note was refused. Write the note again without those words.` },
  ], "b404-writer-retry");
  return applyNoteConsistency(quietLength(settleWriterNote(firstText, secondText, context)), opts?.cards);
}

/**
 * Adds the reading payload beside the assembled cards.
 * Does not change the fields already on each card.
 * When the flag is off, returns the same cards and reading null.
 */
const GROSS_NET = /\b(?:gross|net)\b/i;
const RETURN_WORD = "(?:irr|returns?|tvpi|dpi|moic|multiple)";
const QUALIFIER_ATTACHED = new RegExp(
  `\\b(?:gross|net)\\b(?:\\W+\\w+){0,6}\\W+\\b${RETURN_WORD}\\b|\\b${RETURN_WORD}\\b(?:\\W+\\w+){0,6}\\W+\\b(?:gross|net)\\b`,
  "i"
);

/** A cited return or multiple names gross or net, and the statement's figure does not. */
export function grossNetQualifierMissing(statement, cited) {
  const source = String(cited || "");
  const claim = String(statement || "");
  if (!QUALIFIER_ATTACHED.test(source)) return false;
  const figure = source.match(/\d+(?:\.\d+)?/);
  if (!figure || !claim.includes(figure[0])) return false;
  return !GROSS_NET.test(claim);
}

function citedValues(note) {
  const values = Array.isArray(note?.documentValues)
    ? note.documentValues.map((row) => (typeof row?.value === "string" ? row.value : ""))
    : [];
  if (typeof note?.text === "string") values.push(note.text);
  return values.filter(Boolean).join("\n");
}

/** A wording note that drops gross or net is shown. It is not withheld. */
export function noteForCard(statement, note) {
  if (!note || note.refused === true || note.bucket !== "wording") return note;
  if (!grossNetQualifierMissing(statement, citedValues(note))) return note;
  return { ...note, bucket: "none", escalate: "gross_net" };
}

export function writerDraftText(draftText, statements) {
  const full = typeof draftText === "string" ? draftText.trim() : "";
  if (full) return full;
  console.error("[problem] writer note draft is missing; the statements are the fallback");
  return (Array.isArray(statements) ? statements : []).join("\n");
}

function appendApproximationLine(card, line) {
  const extra = typeof line === "string" ? line.replace(/\s+/g, " ").trim() : "";
  if (!extra) return card;
  const add = (text) => {
    const body = typeof text === "string" ? text.trim() : "";
    if (!body) return extra;
    if (body.includes(extra)) return body;
    return `${body}\n${extra}`;
  };
  const readingNote = card?.readingNote && typeof card.readingNote === "object"
    ? { ...card.readingNote, text: add(card.readingNote.text) }
    : card?.readingNote;
  const shown = add(card?.shownReason || "");
  return {
    ...card,
    readingNote,
    ...(card?.shownReason ? { shownReason: shown, evidenceSummary: shown } : {}),
  };
}

export async function attachReadingView({ cards, sources, complete, eventType, outputType, visibility, dealStatus, houseStyle, draftText, reviewOptions, writerChoices, consistencyPairs } = {}) {
  if (!readingViewEnabled()) {
    return { cards: Array.isArray(cards) ? cards : [], reading: null };
  }
  if (!Array.isArray(cards)) {
    throw new Error("attachReadingView: cards are missing");
  }
  const reviewSources = sourcesForReading(sources, dealStatus);
  const sourceText = readingSourceText(reviewSources);
  const factText = readingSourceBody(reviewSources);
  const spend = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costUsd: 0, listUsd: 0 };
  const run = complete || ((messages, spanName) => defaultComplete(messages, spanName, spend));
  // B616: empty statements are skipped for reading, not fatal.
  const statementTexts = cards.map((card) => {
    const text = typeof card?.statement === "string" ? card.statement.trim() : "";
    if (!text) {
      console.error("[problem] attachReadingView: a card is missing its statement; the review continues without a reading row");
    }
    return text;
  });
  const draft = writerDraftText(draftText, statementTexts.filter(Boolean));
  const rows = [];
  for (let i = 0; i < cards.length; i += 1) {
    if (!statementTexts[i]) {
      rows.push(null);
      continue;
    }
    rows.push(await readOne(statementTexts[i], draft, sourceText, run, factText, eventType, evidenceFindingsForReader(cards[i]), visibility));
  }
  const readableCards = cards.filter((_, index) => statementTexts[index]);
  const readableRows = rows.filter(Boolean);
  const readableStatements = statementTexts.filter(Boolean);
  const writerCards = readableCards.map((card) => faceForWriter(card, {
    sourceText,
    reviewSources,
    reviewOptions,
    dealStatus,
    draft,
    houseStyle,
    eventType,
  }));
  const assessmentLabel = assessmentLabelForCards(writerCards.length ? writerCards : readableCards, reviewSources, { dealStatus, reviewOptions });
  const feedback = await writerNote(draft, run, {
    eventType,
    outputType,
    visibility,
    houseStyle,
    cards: writerCards,
    pairs: Array.isArray(consistencyPairs) ? consistencyPairs : [],
    assessmentLabel,
    writerChoices,
    findings: [
      findingsForWriter(readableStatements, readableRows, writerCards),
      consistencyFindingsText(consistencyPairs),
    ].filter(Boolean).join("\n\n"),
  });
  const confirmedStatus = dealStatusValue(dealStatus);
  const nextCards = cards.map((card, index) => {
    const row = rows[index];
    if (!row) {
      const withStatus = confirmedStatus
        ? { ...card, dealStatus: confirmedStatus, draftSentences: readableStatements }
        : { ...card, draftSentences: readableStatements };
      return withStatus;
    }
    const refused = row.note?.refused === true;
    const withStatus = confirmedStatus
      ? { ...card, dealStatus: confirmedStatus, draftSentences: readableStatements }
      : { ...card, draftSentences: readableStatements };
    // B679. Store the judge's note first. The approximation check may add a
    // line afterwards. It does not change the bucket the verdict was built from.
    const investment = publicInvestmentProblem(card.statement, reviewSources, visibility);
    const judgeNote = investment && row.note
      ? { ...row.note, bucket: "conflicts", text: investment }
      : row.note;
    const note = noteForCard(card.statement, judgeNote);
    const stored = applyReadingContract(withStatus, {
      facts: row.facts,
      note,
      sourceText,
    });
    const settledNote = settleApproximationNote({
      statement: card.statement,
      sourceText,
      note: stored.readingNote || note,
      visibility,
      sources: reviewSources,
    });
    const next = settledNote?.addedLine ? appendApproximationLine(stored, settledNote.addedLine) : stored;
    if (refused) {
      next.noteWithheld = { reason: row.withheldReason || "refused", line: READER_LINES.noteWithheld };
      next.noteWithheldLine = READER_LINES.noteWithheld;
    }
    if (Array.isArray(row.rejections) && row.rejections.length) {
      next.noteRejections = row.rejections;
    }
    if (Array.isArray(row.silences) && row.silences.length) {
      next.silences = [...(Array.isArray(next.silences) ? next.silences : []), ...row.silences];
    }
    if (note?.bucket === "wording") {
      next.silences = [
        ...(Array.isArray(next.silences) ? next.silences : []),
        {
          id: "wording_note_withheld",
          reason: "a wording note is recorded and not shown",
          count: 1,
          content: [typeof row.note?.text === "string" ? row.note.text.trim() : ""].filter(Boolean),
        },
      ];
    }
    for (const record of dropsFromSilences(row.silences)) pushDrop(next, record);
    if (note?.bucket === "wording" && typeof note?.text === "string" && note.text.trim()) {
      pushDrop(next, dropRecord("wording_note_withheld", "a wording note is recorded and not shown", note.text.trim()));
    }
    for (const fact of Array.isArray(next.readingFacts) ? next.readingFacts : []) {
      const occurrences = Array.isArray(fact?.occurrences) ? fact.occurrences : [];
      if (fact?.kind !== "date" || occurrences.length <= DATE_EXTRACT_LIMIT) continue;
      const lines = occurrences.map((item) => {
        if (typeof item === "string") return item.trim();
        return String(item?.text || item?.surface || item?.lineId || "").trim();
      }).filter(Boolean);
      pushDrop(next, dropRecord(
        "date_extract_limit",
        `${occurrences.length} date lines are not shown`,
        lines.join(" | ")
      ));
    }
    return next;
  });
  const header = draftHeader(nextCards.map((card) => ({
    facts: card.readingFacts,
    statement: card.statement,
    sourceCorpus: card.sourceCorpus || sourceText,
    sentenceState: shownState(card) || card.sentenceState,
    note: card.readingNote,
  })));
  const noteFields = applyConsistencyToNote(writerNoteFields(feedback), consistencyPairs);
  return {
    cards: nextCards,
    reading: {
      header: {
        stamp: header.stamp,
        numbers: header.numbers,
        line: header.line,
        footnote: header.footnote,
      },
      ...noteFields,
      ...(noteFields.writerFeedbackStatus === "withheld"
        ? { writerWithheldLine: READER_LINES.writerWithheld }
        : {}),
      model: READING_MODEL,
      spend,
      wordingNotesWithheld: header.counts.wordingNotes,
      sentences: nextCards.map((card, index) => ({
        index,
        text: statementTexts[index],
        tier: shownTier(shownState(card)) || card.tier,
        sentenceState: shownState(card) || card.sentenceState,
        sentenceLabel: card.sentenceLabel || shownLabel(card),
        displayVerdict: card.displayVerdict || null,
        wordingLine: null,
        ...(card.sentenceState === "partial" ? { partialLine: partialSentence(card) } : {}),
        note: noteForReader(card.readingNote),
        ...(card.noteWithheldLine ? { noteWithheldLine: card.noteWithheldLine } : {}),
        facts: card.readingFacts,
      })),
    },
  };
}

function statementText(row) {
  return typeof row?.text === "string" && row.text
    ? row.text
    : typeof row?.statement === "string"
      ? row.statement
      : "";
}

/**
 * Which stored statements are no longer in the draft, found by their text.
 * Adjacent changes cannot be separated and are refused.
 */
export function statementChanges(statements, draft) {
  if (typeof draft !== "string") throw new Error("recheck: draft is missing");
  const rows = Array.isArray(statements) ? statements : null;
  if (!rows) throw new Error("recheck: statements are missing");
  for (const row of rows) {
    if (!statementText(row)) throw new Error("recheck: a statement is missing its text");
  }
  const spans = locateStatements(draft, rows.map((row) => statementText(row)));
  const foundAt = spans.map((span) => (span ? span.start : -1));
  const changes = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (foundAt[i] >= 0) continue;
    const neighbourChanged = [i - 1, i + 1].some((j) => j >= 0 && j < rows.length && foundAt[j] < 0);
    if (neighbourChanged) {
      throw new Error(`recheck: statement ${i} changed next to another changed statement. Run Review.`);
    }
    let start = 0;
    for (let j = i - 1; j >= 0; j -= 1) {
      if (spans[j]) {
        start = spans[j].end;
        break;
      }
    }
    let end = draft.length;
    for (let j = i + 1; j < rows.length; j += 1) {
      if (foundAt[j] >= 0) {
        end = foundAt[j];
        break;
      }
    }
    const raw = draft.slice(start, end);
    const text = raw.trim();
    if (!text) throw new Error(`recheck: statement ${i} changed and its new text is empty`);
    const hit = locateStatementAt(draft, text, spans.filter(Boolean));
    if (!hit) throw new Error(`recheck: statement ${i} changed and its new text is not in the draft`);
    changes.push({
      index: Number.isInteger(rows[i].index) ? rows[i].index : i,
      text,
      start: hit.start,
      end: hit.end,
    });
  }
  return { foundAt, spans, changes };
}

export function decisionsAfterRecheck(decisions, entries, staleIndexes) {
  const stale = new Set((Array.isArray(staleIndexes) ? staleIndexes : []).map((index) => String(index)));
  const byEntry = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (typeof entry?.id === "string") byEntry.set(entry.id, entry);
  }
  const kept = {};
  const cleared = [];
  const source = decisions && typeof decisions === "object" ? decisions : {};
  for (const [id, decision] of Object.entries(source)) {
    const entry = byEntry.get(id);
    const sid = entry ? String(entry.statementId ?? "") : "";
    if (sid && stale.has(sid)) cleared.push(id);
    else kept[id] = decision;
  }
  return { kept, cleared };
}

/** One mark per span. A grouped house-style concern carries every occurrence. */
export function marksEntriesFromConcerns(concerns, text, index) {
  const out = [];
  for (const concern of Array.isArray(concerns) ? concerns : []) {
    const spans = Array.isArray(concern?.span) ? concern.span : concern?.span ? [concern.span] : [];
    const rule = concern?.concernCode || concern?.rule || "unnamed";
    for (const span of spans) {
      const startChar = Number(span?.startChar);
      const endChar = Number(span?.endChar);
      if (!Number.isInteger(startChar) || !Number.isInteger(endChar) || endChar <= startChar) continue;
      const quote = text.slice(startChar, endChar);
      if (!quote) continue;
      out.push({
        id: `S${index}:editorial:${rule}:${out.length}`,
        statementId: String(index),
        statement: text,
        rule: String(rule),
        thing1: { quote, startChar, endChar },
      });
    }
  }
  return out;
}

function excerptOf(value) {
  if (typeof value === "string") return value;
  if (value && typeof value.passage === "string") return value.passage;
  return null;
}

async function reviewChangedStatement({ text, index, draft, statement, outputType, requiredVersion, authoringOrganisation, spend }) {
  return reviewStatementConcerns({
    sentenceText: text,
    outputType,
    requiredVersion,
    draftText: draft,
    authoringOrganisation,
    statementIndex: index,
    primaryExcerpt: excerptOf(statement?.primaryExcerpt),
    conflictExcerpt: excerptOf(statement?.conflictExcerpt),
    spend,
  });
}

/**
 * Fact match is deterministic. The note is one model call per changed
 * statement. A changed statement also re-runs editorial-and-style and
 * compliance, two further calls. Unchanged statements are returned as sent.
 * A decision on a changed statement is cleared.
 */
export async function recheckStatements({
  draft,
  statements,
  sources,
  entries,
  decisions,
  complete,
  reviewStatement,
  outputType,
  requiredVersion,
  authoringOrganisation,
  eventType,
  dealStatus,
} = {}) {
  const reviewSources = sourcesForReading(sources, dealStatus);
  const sourceText = readingSourceText(reviewSources);
  const factText = readingSourceBody(reviewSources);
  const rows = Array.isArray(statements) ? statements : [];
  const aligned = statementChanges(rows, draft);
  const spend = {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    costUsd: 0,
    listUsd: 0,
    reviewerCalls: 0,
    reviewerCostUsd: 0,
  };
  const run = complete || ((messages, spanName) => defaultComplete(messages, spanName, spend));
  const review = reviewStatement || reviewChangedStatement;
  const stale = new Set(aligned.changes.map((change) => change.index));
  const next = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const index = Number.isInteger(row.index) ? row.index : i;
    const change = aligned.changes.find((item) => item.index === index);
    if (!change) {
      next.push({
        ...row,
        index,
        text: statementText(row),
        draftSpan: { startChar: aligned.spans[i].start, endChar: aligned.spans[i].end },
        stale: false,
      });
      continue;
    }
    const read = await readOne(change.text, draft, sourceText, run, factText, eventType, evidenceFindingsForReader(row.qcCard || row), requiredVersion);
    const reviewerSpend = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costUsd: 0, listUsd: 0 };
    const reviewed = await review({
      text: change.text,
      index,
      draft,
      statement: row,
      outputType: outputType || row.outputType,
      requiredVersion: requiredVersion || row.requiredVersion,
      authoringOrganisation,
      spend: reviewerSpend,
    });
    if (!reviewed || !Array.isArray(reviewed.editorialConcerns) || !Array.isArray(reviewed.complianceConcerns)) {
      throw new Error(`recheck: statement ${index} reviewer did not return concerns`);
    }
    if (typeof reviewed.editorialVerdict !== "string" || typeof reviewed.complianceVerdict !== "string") {
      throw new Error(`recheck: statement ${index} reviewer did not return a verdict`);
    }
    spend.reviewerCalls += reviewerSpend.calls;
    spend.reviewerCostUsd += reviewerSpend.costUsd;
    spend.inputTokens += reviewerSpend.inputTokens;
    spend.outputTokens += reviewerSpend.outputTokens;
    spend.cachedInputTokens += reviewerSpend.cachedInputTokens;
    spend.costUsd += reviewerSpend.costUsd;
    spend.listUsd += reviewerSpend.listUsd;
    const clearedPercent = acceptedPercentSurface(change.text, citedPassageOf(row.qcCard || row));
    const base = statementVerdict({
      facts: read.facts,
      note: read.note,
      entries: reviewed.editorialConcerns,
      statement: change.text,
      acceptedSurfaces: clearedPercent ? [clearedPercent] : [],
      passage: citedPassageOf(row.qcCard || row),
    });
    const confirmedStatus = dealStatusValue(dealStatus);
    const draftSentences = rows.map((item) => statementText(item));
    draftSentences[i] = change.text;
    const view = {
      ...row,
      statement: change.text,
      statementVerdict: base,
      displayVerdict: row.displayVerdict || row.qcCard?.displayVerdict,
      readingNote: read.note,
      matchExplanations: row.matchExplanations || row.qcCard?.matchExplanations,
      draftSentences,
      ...(confirmedStatus ? { dealStatus: confirmedStatus } : {}),
    };
    const traced = shownTrace(view);
    const verdict = { ...base, state: traced.state, tier: shownTier(traced.state) || base.tier, setBy: traced.setBy };
    const resolvedOrg = resolveAuthoringOrganisationName(authoringOrganisation);
    const scrubbedEditorial = scrubConcernList(reviewed.editorialConcerns, resolvedOrg);
    const split = splitHouseStyle(scrubbedEditorial);
    // B598: drop attribution swaps and ungrammatical proposal instructions.
    const editorialConcerns = filterAttributionSafeConcerns(change.text, split.editorial);
    const houseStyleConcerns = filterAttributionSafeConcerns(change.text, split.houseStyle || []);
    const complianceConcerns = scrubConcernList(reviewed.complianceConcerns, resolvedOrg);
    const combined = combinedVerdict({
      verdict,
      editorialConcerns,
      complianceVerdict: reviewed.complianceVerdict,
      complianceConcerns,
    });
    const prose = shownEvidenceProse(row.qcCard || row, verdict.state, noteForReader(read.note)?.text);
    const findings = cardEvidenceFindings(
      { statement: change.text, statementVerdict: verdict },
      editorialConcerns,
    );
    const refused = read.note?.refused === true;
    const wording = read.note?.bucket === "wording";
    const reasonFace = finaliseShownReason(
      {
        ...(row.qcCard && typeof row.qcCard === "object" ? row.qcCard : row),
        ...view,
        displayedEvidenceProse: prose,
        readingNote: noteForReader(read.note),
      },
      verdict.state,
      typeof prose === "string" ? prose : "",
    );
    const built = {
      index,
      text: change.text,
      draftSpan: { startChar: change.start, endChar: change.end },
      facts: read.facts,
      note: noteForReader(read.note),
      ...(wording
        ? { wordingNoteWithheld: { count: 1, text: typeof read.note.text === "string" ? read.note.text : "" } }
        : {}),
      ...(refused
        ? {
            noteWithheld: { reason: read.withheldReason || "refused", line: READER_LINES.noteWithheld },
            noteWithheldLine: READER_LINES.noteWithheld,
          }
        : {}),
      ...(Array.isArray(read.rejections) && read.rejections.length ? { noteRejections: read.rejections } : {}),
      ...(Array.isArray(read.silences) && read.silences.length ? { silences: read.silences } : {}),
      sentenceState: verdict.state,
      setBy: traced.setBy,
      statementVerdict: verdict,
      combinedVerdict: combined,
      ...reasonFace,
      evidenceFindings: findings,
      editorialConcerns,
      houseStyleConcerns,
      editorialVerdict: reviewed.editorialVerdict === "not_reviewed" || editorialConcerns.length
        ? reviewed.editorialVerdict
        : "clean",
      complianceConcerns,
      complianceVerdict: reviewed.complianceVerdict,
      reviewerCalls: reviewerSpend.calls,
      reviewerCostUsd: reviewerSpend.costUsd,
      stale: true,
    };
    const source = row.qcCard && typeof row.qcCard === "object" ? row.qcCard : row;
    const sealed = sealReaderCard({
      ...source,
      ...built,
      matchExplanations: source.matchExplanations ?? row.matchExplanations,
      partialGround: source.partialGround ?? row.partialGround,
      supportState: source.supportState ?? row.supportState,
      displayVerdict: row.displayVerdict || source.displayVerdict || built.displayVerdict,
    });
    next.push({
      ...built,
      editorialConcerns: sealed.editorialConcerns,
      complianceConcerns: sealed.complianceConcerns,
      evidenceFindings: sealed.evidenceFindings,
      ...(sealed.displayedEvidenceProse !== undefined ? { displayedEvidenceProse: sealed.displayedEvidenceProse } : {}),
      ...(typeof sealed.reasoningParagraph === "string" ? { reasoningParagraph: sealed.reasoningParagraph } : {}),
      ...(sealed.sourceAccount === true
        ? {
            sourceAccount: true,
            sourceQuote: typeof sealed.sourceQuote === "string" ? sealed.sourceQuote : "",
            sourceDifference: typeof sealed.sourceDifference === "string" ? sealed.sourceDifference : "",
          }
        : {}),
      ...(Array.isArray(sealed.silences) && sealed.silences.length ? { silences: sealed.silences } : {}),
    });
  }
  const header = draftHeader(next.map((row) => ({
    facts: row.facts,
    statement: row.text || row.statement || "",
    sourceCorpus: row.sourceCorpus || "",
    sentenceState: row.sentenceState,
    note: row.wordingNoteWithheld ? { bucket: "wording", text: row.wordingNoteWithheld.text } : row.note,
  })));
  const freshEntries = next.flatMap((row) => (
    row.stale
      ? [
          ...marksEntriesFromConcerns(row.editorialConcerns, row.text, row.index),
          ...marksEntriesFromConcerns(row.complianceConcerns, row.text, row.index),
        ]
      : []
  ));
  const keptEntries = (Array.isArray(entries) ? entries : []).filter(
    (entry) => !stale.has(Number(entry?.statementId)),
  );
  const built = buildDraftMarks({
    draft,
    statements: next.map((row) => ({
      index: row.index,
      id: String(row.index),
      text: row.text,
      draftSpan: row.draftSpan,
      facts: row.facts,
      note: row.note,
    })),
    entries: [...keptEntries, ...freshEntries],
  });
  const painted = marksForCombinedState(built.marks, next);
  const decisionResult = decisionsAfterRecheck(decisions, entries, [...stale]);
  return {
    stale: [...stale],
    header: {
      stamp: header.stamp,
      numbers: header.numbers,
      line: header.line,
      footnote: header.footnote,
    },
    sentences: next,
    draftMarks: painted,
    droppedMarks: built.droppedCount,
    ...(droppedMarkSilence(built) ? { droppedMarkSilence: droppedMarkSilence(built) } : {}),
    clearedDecisionIds: decisionResult.cleared,
    decisions: decisionResult.kept,
    spend,
  };
}
