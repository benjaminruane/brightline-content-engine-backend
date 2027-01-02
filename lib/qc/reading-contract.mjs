/**
 * B402 reading contract, with the B403A note rules.
 *
 * Facts come from the B394 extractor in lib/qc/b394-elements.mjs.
 * scripts/diagnostic/b392/elements.mjs re-exports that module.
 * Card assembly calls this file through lib/qc/reading-review.mjs.
 *
 * A model may propose a note. This module accepts or refuses it. It does not
 * call a model. Sentence state is statementVerdict in statement-verdict.mjs.
 */
import { sentenceList } from "../text/sentences.mjs";
import { benchmarksInSource, elementFound, extractElements, figureFoundOnlyAsOrdinal, locateElement } from "./b394-elements.mjs";
import { endorsementPatterns } from "./endorsement-phrases.mjs";
import { combinedVerdict, dropsGrossOrNet } from "./combined-verdict.mjs";
import { cardEvidenceFindings, EMPTY_HEADLINE_REASON, isStandInReason, shownEvidenceProse } from "./evidence-findings.mjs";
import { passageCitedByReason, sameSourceDisagreement } from "./same-source-figures.mjs";
import { DECISION_AS_MADE_REASON, decisionStatedAsMade } from "./decision-as-made.mjs";
import { plainDifference } from "./wording-difference.mjs";
import { shortFormIsReal } from "./card-reason.mjs";
import { sourceLineIndex } from "./source-lines.mjs";
import { storedReaderReason } from "./reader-reason.mjs";
import { acceptedPercentSurface } from "./card-truth.mjs";
import { entriesFromCard, statementVerdict } from "./statement-verdict.mjs";
import {
  applyTableFigureCaution,
  excerptBearingOnStatement,
  TABLE_FIGURE_NOTE,
  tableFigureVerdict,
} from "./table-figure-note.mjs";
import { evidenceLine } from "./evidence-line.mjs";
import { labelOverrideSilences, shownTier, shownTrace } from "./shown-verdict.mjs";
import { speakStatusNote } from "./supersession.mjs";
import { writerNoteStyleBlock } from "./note-style-block.mjs";
import { plainReaderText } from "./reader-plain.mjs";
import { maskVerbatimQuotes } from "./quoted-span.mjs";
import { sealReaderCard } from "./reader-prose-guard.mjs";
import { finaliseShownReason } from "./b595-card-rules.mjs";
import { isCountableFact, namesMissingFromSources } from "./fact-passages.mjs";
import { guardAmberOrRedReason } from "./b596-stamp.mjs";
import { CONTEXT_SOURCE_LINE } from "../prompt-library/compose.mjs";
export const STAMP = "Source-checked";

export const FOOTNOTE =
  "Every figure, date and name is checked against your sources. Everything else is an assessment of what those sources support.";

export const WELL_SOURCED_LINE =
  "Well sourced. Every figure, date and name in this draft appears in the source, and nothing reads as going beyond it.";

export const STATE_LABELS = {
  not_in_source: "Not in the source",
  conflicts: "Conflicts with the source",
  beyond: "Goes beyond the source",
  partial: "Goes beyond the source",
  nothing_raised: "Nothing raised",
  nothing_to_raise: "Nothing to raise",
  note_withheld: "Needs a look",
};

export const OCCURRENCES_SHOWN = 3;

/** A date with more lines than this is weak evidence. The card shows the count and no extracts. */
export const DATE_EXTRACT_LIMIT = 8;

export const TIERS = {
  not_in_source: "demands",
  conflicts: "demands",
  note_withheld: "demands",
  beyond: "light",
  partial: "light",
  nothing_raised: "quiet",
  nothing_to_raise: "quiet",
};

export const BUCKETS = ["conflicts", "beyond", "wording", "none"];

export const NOTE_BANNED_PHRASES = endorsementPatterns();

export const HEADER_BANNED = [
  { phrase: "verified", pattern: /\bverified\b/i },
  { phrase: "confirmed", pattern: /\bconfirmed\b/i },
  { phrase: "clean", pattern: /\bclean\b/i },
  { phrase: "checked-off", pattern: /checked-off/i },
  { phrase: "ready-to-send", pattern: /ready-to-send/i },
];

export const READING_NOTE_PROMPT = `Compare one sentence with the source text. Return a JSON object with the fields bucket, note, and disputedIndices.

bucket is one word. The four words are conflicts, beyond, wording, and none. Use one of those words and no other text in that field.

Ask this before choosing a word: does the difference change what is being claimed, or only how it is said?

A difference changes the claim when it is a different benchmark, a different quantity, a different direction, a different subject, a different scope, or a different cause.

conflicts: the difference changes what is being claimed, and the source states something that cannot be true at the same time as the sentence. A changed benchmark word is conflicts. A changed attribution is conflicts. A different quantity is conflicts when the source states the number for that same period. A word that names a kind of figure, in a sentence that states no figure, is not a figure claim and is not a different quantity.

A statement about one period is contradicted only by a source that speaks to that same period. A figure, a direction, or a cause for a different period is not a contradiction, and the bucket is beyond. When no source speaks to the period the sentence states, the bucket is beyond. When a source gives that same period and states something that cannot be true at the same time as the sentence, the bucket is conflicts. A figure the sentence states at one date is not a conflict with a different figure the source states at another date, when each figure matches the source at its own date. The bucket is none.

statementPeriod is the period the sentence states, in a form such as Q2 2026 or FY2026, or null when the sentence states no period. sourcePeriod is the period the source speaks to for that claim, in the same form, or null when the source does not speak to a period.

Each sentence of this note names what it is about. A sentence about the source starts with The source. Do not start a sentence about the source with It. That rule is about this note. It is not a remark on the draft.

beyond: the difference changes what is being claimed, and the source does not carry what the sentence asserts. An added cause is beyond. An added adjective that adds a judgement the source does not state is beyond. A fixed approximation that is true of the source figure is none, not beyond: more than, over, above, less than, under, below, at least, single-digit, double-digit, triple-digit, more than doubled, more than halved, fell by more than half, or a majority. The same wording is conflicts when it is false. Vague wording with no fixed cut-off, such as nearly, about, around, approximately, close to, broadly stable, flat, modest, strong, significant, low or mid or high single-digit, or edged up or down, is judged as a careful editor would. Fair wording is none. A stretch is beyond, in one sentence that names the wording and the source figure. Misleading wording, or the wrong direction, is conflicts. Nearly 20,000 beside 18,000 is a stretch. About 18,000 beside a source that says about 18,000 is fair. Do not call a true approximation a vaguer restatement.

wording: the difference does not change what is being claimed. It is the same assertion in other words. A synonym is wording. An adjective that restates a judgement the source already makes is wording. "allowances for excess and obsolete inventory" against "excess and obsolete inventory" does not change the claim, so it is wording.

A dropped or added qualifier that changes what a figure or claim means is beyond, not wording: gross or net, pro forma, like-for-like, annualised, a rank, a geographic or portfolio scope, a time period. The note names the word and what it changes.

When the source attaches an alternative, a condition, or a deadline to a plan or a commitment, and the sentence drops that alternative, condition, or deadline, the sentence makes the plan firmer than the source does. That changes what is being claimed. The bucket is beyond. It is not wording and it is not none. Do not call that sentence in line with the source. The note says in plain words what was dropped.

A sentence that states as expected, planned, or certain what the source states as possible, potential, or still under consideration goes beyond the source. The bucket is beyond. It is not none. The note names that difference. For example, a sentence that says a chairman expects the companies to scale, where the source says he sees potential for them to scale, is beyond, and the note names expects against potential.

none: the sentence matches the source. Every assertion in the sentence is backed by a passage that states it. A title line, a heading, or a nearby sentence that does not state the claim is never support. The note is one or two sentences. It names only the source fact that supports this sentence, and says that this supports the sentence. It does not add a source fact the sentence does not claim. Vary the words across cards: "which supports the sentence", "in line with the sentence", or "as the sentence says". Do not write confirms. Do not write "matching the sentence". disputedIndices is an empty array. conflicts, beyond, and wording each need a note of one or two sentences. An empty note on those three buckets is refused. When an evidence check is included, a support-only note is not enough: the note still addresses that check.

Judge the whole sentence. If some of what it asserts is backed and some is not, the bucket is beyond (or conflicts when any part conflicts). The note names what is not backed. Do not recite source facts that are not the problem. Do not write "Nothing in the source addresses this" when part of the sentence is backed.

The note speaks only about the draft and the sources. Do not mention an evidence check, a matcher, a reader, or a stage.

When an evidence check is included, the note addresses that check in ordinary sentences about the draft and the sources. If a later document records a different status, or records that an event has completed, and the sentence still describes that event as expected, the note says what that later source records and what the writer may need to change. A date that falls inside the expected period does not keep the earlier expectation current once a later document records completion. The note does not treat the earlier expectation as still current merely because one document still states it.

evidenceCheck is one word: mistaken, agrees, or none. evidenceCheckWhy is one sentence, or empty when evidenceCheck is none. When an evidence check is included and the bucket disagrees with it, set evidenceCheck to mistaken and write in evidenceCheckWhy why that check is wrong. When the bucket agrees with that check, set evidenceCheck to agrees and say so in evidenceCheckWhy. When no evidence check is included, set evidenceCheck to none and evidenceCheckWhy to an empty string. Do not copy evidenceCheckWhy into the note.

disputedIndices is an array of integers. Each integer is the position of a fact in the element list, starting at 0. Include an index only when the bucket is conflicts or beyond and the note is about that fact.

The note describes what the source says and what the sentence says. The comparison is always against the source. The note does not call the sentence confirmed, verified, or correct. The note does not write confirms or "matching the sentence". A note whose bucket is none may say the source supports the sentence, that the source is in line with the sentence, or that the source reads as the sentence says. The note does not replace the sentence's word with the source's word and then agree. The note does not justify a finding by what the draft does or does not establish, by what the sentence fails to show, or by saying the sentence treats one thing as another. The note does not write "the draft does not establish", "the draft does not warrant", "the sentence treats", "without supporting context", or "the surrounding draft".

In every bucket, including when something is not found or unsupported, the note says only what is wrong or missing. Do not recite a source fact that is not part of that problem. When the source does not address the sentence, the bucket is beyond, not none. The first words of the note are the claim the source does not support. For example: A second factory in Portugal is not in the source. Mention what the source does cover only when a few words are needed to name the gap, after that claim. The note does not say the source supports the sentence. When the bucket is none, the note names only the source fact that supports this sentence, unless an evidence check names a later document that overtakes the sentence, in which case that later fact is part of what the note must address. For example, a sentence about a founder remaining chief executive is supported by the source naming her in that role, and the note does not also say what the capital will fund. The note does not remark on how the sentence is written. How a sentence opens, a comma, voice, and word choice that does not change the claim are house style and editorial notes, not this note.

Each document is named above its own text, with its own date, or with the words no date. Weigh every document. Name the document a sentence came from. Do not call one document later, earlier, newer, or older when a document has no date, or when both documents carry the same date. When two documents give different values for what the sentence asserts, the bucket is conflicts. Do not call that sentence a restatement, and do not call it the same claim. Name which document gives which value.

When one document gives two different figures for the same thing, the bucket is conflicts. Name both figures, say which one the sentence uses, and say to check which is final. Do not pick one and call the sentence wrong without naming the other.

documentValues is an array. Each object has document and value. One object for each document that gives a value for what the sentence asserts. When the documents do not give such a value, the array is empty.

completion is one word: pending, predates, or none. A transaction is an investment, a sale, an acquisition, a merger, or a fund close. A regulatory clearance, a licence, a clinical procedure, a product launch, and anything else that is not one of those is none. Do not read "subject to" or "agreed to sell" in another part of the source as this transaction's status. pending: the sentence claims a later stage than the source states for this same transaction. predates: the only sources predate the transaction and say nothing about it, and the sentence asserts completion or investment. That is an absence, not a later stage. none: the sentence is not about the state of a transaction, or the sources already state the same or a stronger status than the sentence.

Set pending or predates only when the sentence itself says or implies the transaction has happened: a new investment, money invested or committed to the transaction, a completed or closed transaction, a stake the fund holds. Do not set pending or predates when the sources already state that same status or a stronger one. A sentence about terms, price, valuation, people, timing, plans or later activity such as add-on acquisitions is none, even in a letter about a transaction that is still pending. A sentence that says the transaction is agreed, signed, or expected to close describes a pending transaction correctly, and is none.

The state of a transaction is a claim on three rungs. A proposal is a recommendation, a matter still under consideration, or an approval by a committee, and it binds nobody. A commitment is capital that is contractually pledged, for example signed and not yet completed. An investment is completed: the money has left and the fund holds it. A sentence on a higher rung than any document supports is beyond. A step the source only recommends, which the sentence states as decided, is that higher rung. The bucket is beyond. It is never wording. Where the documents give different rungs, the note names which document says which.

The note itself is plain words. Do not write rung, modality, or any internal category name. Say what each document says the transaction is.

A difference about the state of the transaction is added to the other differences. That difference does not replace them. The note reports every difference it finds, in the same one or two sentences. When the source gives a stake to the group and its co-investors together, and the sentence gives that stake to one amount alone, say that as well as the state of the transaction.

A cause is part of the claim. When the sentence gives a cause the document does not give, the bucket is beyond. When the sentence gives a different cause from the one the document gives, the bucket is beyond, and the note names the cause the document gives. The right figure with the wrong driver is beyond: the document may give a margin lift from operating leverage on incremental revenue while the sentence gives the broader cost base, and the note names the document's cause. A figure the sentence attributes to one lever is beyond when the document names three, and the note names those three. This is not wording.

${CONTEXT_SOURCE_LINE}

A context document from an earlier period describes the position at its own date. A sentence about a later date that differs from it is not a disagreement with the sources.`;

export const WRITER_FEEDBACK_PROMPT = `Write one short note about the draft as a whole.
Plain senior-editor prose. No salutation and no form of address. Do not assume who produced the text, and do not invent a team label unless the draft uses one.
Opening line: one sentence on where the draft stands. That sentence matches the assessment label. Ready means the draft is ready to go out, with any small points. Needs work means the draft is usable once specific fixes are made, and the note names them. Needs significant work means the draft needs substantial rework before it can go out.
Then say what is wrong, and what to do, in ordinary sentences. Do not write a label such as "To fix:", "Action:", or "Note:". Do not quote a whole draft sentence back. Refer to it, for example as the last sentence, and quote at most the figure or phrase at issue.
When the sources do not cover something this type of text would usually include, say so and suggest adding a source that does. Only when you suggest adding a source, describe the kind of information a source could add, and offer examples as possibilities. For example: "If you have a source that explains what drove the quarter, such as a manager update, adding it would let the text cover that." Never name a specific document as if it exists. Do not make suggesting a source a requirement. Most notes will not need it. Do not tell the reader to make do with the sources already to hand. Do not suggest adding a document that is already one of the sources.
The advice has to match the draft. Do not tell the reader to drop a comparison the draft does not make. Take figures and dates from the findings of this review.
Do not write "the brief", "prompt", "spec", or "rubric". Do not name the output type or the text type. "This type of text" refers only to the kind of writing in general, as in "This type of text usually explains what drove the numbers." For the draft itself say "the text" or "your draft", as in "The text is close to usable."
When the issue is transaction status, the fix is: 'If the transaction has been approved or completed, set its status; otherwise add the closing document.' Never rewrite a decision as a recommendation, and never make the investment team or a committee the actor.
Example fixes obey house style, including numeric ranges as 12-15 with the unit once.
You may use the findings listed with the draft, including which figure a source supports. Do not claim a check that is not in those findings.
When special instructions are blank, judge the text by what it evidently sets out to do. Do not ask for the instructions.
Do not label the parts of the note and do not go sentence by sentence.
Where a weakness has a clear example in the draft, quote the example rather than describing the problem in the abstract.
Do not claim the draft has been checked against the source.
Do not mention length, the word count, or whether the draft is inside a range. A separate line states that.
When the findings include a consistency issue, mention it in one sentence. When the findings include a mixed message, mention it in one sentence.
${writerNoteStyleBlock()}
Return JSON only: {"note":"..."}`;

export function noteEndorsement(text) {
  const body = String(text || "");
  const hit = NOTE_BANNED_PHRASES.find((row) => row.pattern.test(body));
  return hit ? hit.phrase : null;
}

export function noteEndorses(text, corpus) {
  const passages = Array.isArray(corpus)
    ? corpus
    : (typeof corpus === "string" && corpus.trim() ? [corpus] : []);
  const body = passages.length ? maskVerbatimQuotes(text, passages) : String(text || "");
  return noteEndorsement(body) != null;
}

const REASSURANCE = [
  /does not change the claim/i,
  /does not change what is being claimed/i,
  /does not affect the claim/i,
  /no change to the claim/i,
  /same assertion/i,
];

/**
 * B369 in the reading contract. A note must not reassure on a sentence
 * that carries a not_found fact. The bucket is kept. If every sentence
 * reassures, the text is empty. The state does not change. The reader
 * sentence for that empty note is READER_LINES.noteCleared.
 */
export function suppressReassurance(note, facts) {
  if (!note || note.refused || typeof note.text !== "string") return note;
  const list = Array.isArray(facts) ? facts : [];
  if (!list.some((fact) => fact?.status === "not_found")) return note;
  const sentences = sentenceList(note.text);
  const kept = sentences.filter((sentence) => !REASSURANCE.some((pattern) => pattern.test(sentence)));
  const text = kept.join(" ");
  if (text === note.text.trim()) return note;
  const next = { ...note, text };
  if (!text) next.reassuranceCleared = true;
  return next;
}

function lineNumber(lineId) {
  const n = Number(String(lineId || "").replace(/^L/i, ""));
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

export function headerCopyBanned(text) {
  const body = String(text || "");
  return HEADER_BANNED.filter((row) => row.pattern.test(body)).map((row) => row.phrase);
}

function assertHeaderCopy(parts) {
  for (const part of parts) {
    if (!part) continue;
    const hits = headerCopyBanned(part);
    if (hits.length) {
      throw new Error(`header copy contains banned word: ${hits.join(", ")}`);
    }
  }
}

export function indexSourceLines(sourceText) {
  if (typeof sourceText !== "string") {
    throw new Error("indexSourceLines: sourceText is missing");
  }
  return sourceLineIndex(sourceText)
    .filter((row) => row.id)
    .map(({ id, text }) => ({ id, text }));
}

/**
 * matcherLines is optional. Each row is { surface, lineId } from a matcher
 * that already knows the line. This function does not search the source
 * for the surface. A matched element with no matcher row is a line gap.
 */
export function buildFacts({ statement, draft, sourceText, matcherLines } = {}) {
  if (typeof statement !== "string" || !statement.trim()) {
    throw new Error("buildFacts: statement is missing");
  }
  if (typeof sourceText !== "string") {
    throw new Error("buildFacts: sourceText is missing");
  }
  const lines = indexSourceLines(sourceText);
  const reports = new Map();
  if (matcherLines != null) {
    if (!Array.isArray(matcherLines)) {
      throw new Error("buildFacts: matcherLines is not a list");
    }
    for (const row of matcherLines) {
      if (!row || typeof row.surface !== "string" || !row.surface) {
        throw new Error("buildFacts: a matcher row is missing surface");
      }
      if (typeof row.lineId !== "string" || !row.lineId) {
        throw new Error(`buildFacts: matcher row for ${row.surface} is missing lineId`);
      }
      reports.set(row.surface, row.lineId);
    }
  }
  const elements = extractElements(statement, typeof draft === "string" ? draft : statement, sourceText);
  return elements.map((element) => {
    const base = {
      kind: element.kind,
      surface: element.surface,
      start: element.start,
      end: element.end,
    };
    if (!elementFound(element, sourceText)) {
      const missing = { ...base, status: "not_found" };
      if (element.kind === "benchmark") missing.sourceBenchmarks = benchmarksInSource(sourceText);
      return missing;
    }
    if (figureFoundOnlyAsOrdinal(element, sourceText)) {
      return { ...base, status: "matched", ordinalOnly: true, lineGap: true, occurrenceCount: 0, occurrences: [] };
    }
    const reported = reports.get(element.surface);
    const located = reported
      ? { occurrences: [lineFromReport(lines, reported, element.surface)], occurrenceCount: 1 }
      : locateElement(element, sourceText);
    if (!located || !located.occurrences.length) {
      return { ...base, status: "matched", lineGap: true, occurrenceCount: 0, occurrences: [] };
    }
    if (located.occurrenceCount !== located.occurrences.length) {
      throw new Error(`buildFacts: occurrence count for ${element.surface} does not match the list`);
    }
    const first = located.occurrences[0];
    const fact = {
      ...base,
      status: "matched",
      lineGap: false,
      occurrenceCount: located.occurrenceCount,
      occurrences: located.occurrences,
      lineId: first.lineId,
      extract: first.extract,
    };
    if (first.lineBeforeId) fact.lineBeforeId = first.lineBeforeId;
    if (first.lineAfterId) fact.lineAfterId = first.lineAfterId;
    return fact;
  });
}

function lineFromReport(lines, lineId, surface) {
  const index = lines.findIndex((row) => row.id === lineId);
  if (index < 0) {
    throw new Error(`buildFacts: matcher line ${lineId} is not in the source`);
  }
  const line = lines[index];
  if (!line.text.includes(surface)) {
    throw new Error(`buildFacts: matcher line ${lineId} does not contain ${surface}`);
  }
  const located = { lineId, extract: line.text };
  if (index > 0) located.lineBeforeId = lines[index - 1].id;
  if (index < lines.length - 1) located.lineAfterId = lines[index + 1].id;
  return located;
}

const KIND_PREFIX = /^(?:figure|date|name):\s*/i;

const QUOTED = /["“]([^"”]+)["”]/g;

function quotedPhrases(text) {
  const body = typeof text === "string" ? text : "";
  const out = [];
  for (const match of body.matchAll(QUOTED)) {
    const phrase = match[1].trim();
    if (phrase) out.push(phrase);
  }
  return out;
}

function wholeWord(surface, text) {
  if (!surface || !text) return false;
  const escaped = String(surface).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "iu").test(text);
}

/**
 * House-style forms of one figure name each other: 11.2 percent and 11.2%,
 * USD and $, million and m, billion and bn.
 */
function figureNamed(surface, text) {
  if (!surface || !text) return false;
  const num = String(surface).match(/\d+(?:\.\d+)?/);
  if (!num) return false;
  const n = num[0].replace(".", "\\.");
  const forms = [
    new RegExp(`(?<![\\d.])${n}\\s*%`),
    new RegExp(`(?<![\\d.])${n}\\s+percent\\b`, "i"),
    new RegExp(`(?<![\\d.])${n}\\s+per\\s+cent\\b`, "i"),
  ];
  if (/\bUSD\b|\$/.test(surface)) forms.push(new RegExp(`(?:USD|US\\s*\\$|\\$)\\s*${n}(?!\\d)`, "i"));
  if (/\bEUR\b|€/.test(surface)) forms.push(new RegExp(`(?:EUR|€)\\s*${n}(?!\\d)`, "i"));
  if (/\bmillion\b/i.test(surface)) forms.push(new RegExp(`(?<![\\d.])${n}\\s*(?:million|m)\\b`, "i"));
  if (/\bbillion\b/i.test(surface)) forms.push(new RegExp(`(?<![\\d.])${n}\\s*(?:billion|bn)\\b`, "i"));
  return forms.some((re) => re.test(text));
}

function phraseCandidates(phrase) {
  const raw = String(phrase || "").trim();
  const trimmed = raw.replace(/^[\s,.;:]+|[\s,.;:]+$/g, "").trim();
  return trimmed && trimmed !== raw ? [raw, trimmed] : [raw];
}

/**
 * The note's own quotation marks, located in the statement.
 * A phrase that is not in the statement is not a mark.
 */
export function locatedDisputes(statement, note) {
  if (!note || note.refused === true) return [];
  if (note.bucket !== "conflicts" && note.bucket !== "beyond") return [];
  const text = typeof statement === "string" ? statement : "";
  const spans = [];
  const seen = new Set();
  for (const phrase of quotedPhrases(note.text)) {
    let hit = null;
    for (const candidate of phraseCandidates(phrase)) {
      if (candidate.length < 2 || !/[\p{L}\p{N}]/u.test(candidate)) continue;
      const at = text.toLowerCase().indexOf(candidate.toLowerCase());
      if (at >= 0) {
        hit = { start: at, end: at + candidate.length, surface: text.slice(at, at + candidate.length) };
        break;
      }
    }
    if (!hit) continue;
    const key = `${hit.start}:${hit.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    spans.push(hit);
  }
  return spans;
}

function surfaceInQuote(surface, noteText) {
  return quotedPhrases(noteText).some((phrase) => phraseCandidates(phrase).some((candidate) => wholeWord(surface, candidate) || candidate === surface));
}

function requestedDisputes(note) {
  if (Array.isArray(note.disputedIndices) && note.disputedIndices.length) return note.disputedIndices;
  if (Array.isArray(note.disputedElements)) return note.disputedElements;
  return [];
}

function resolveDispute(item, elements) {
  if (typeof item === "number" && Number.isInteger(item)) {
    if (item < 0 || item >= elements.length) {
      return { ok: false, reason: "index_out_of_range", index: item };
    }
    return { ok: true, index: item, via: "index" };
  }
  if (typeof item === "string" && item.trim()) {
    const stripped = item.replace(KIND_PREFIX, "").trim();
    const index = elements.findIndex((element) => element.surface === stripped);
    if (index < 0) return { ok: false, reason: "not_in_statement", surface: item };
    return { ok: true, index, via: "surface", surface: stripped };
  }
  return { ok: false, reason: "not_in_statement", surface: item };
}

const STOP_WORDS = new Set([
  "a", "an", "the", "of", "to", "in", "on", "and", "or", "for", "with", "by", "from", "as", "at",
  "is", "was", "be", "it", "its", "this", "that",
]);

function stopWordOnly(surface) {
  const words = String(surface || "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => STOP_WORDS.has(word));
}

/** Two documents give different values for what the sentence asserts. */
export function documentsDisagree(note) {
  const rows = Array.isArray(note?.documentValues) ? note.documentValues : [];
  const values = rows
    .map((row) => (typeof row?.value === "string" ? row.value.trim().toLowerCase() : ""))
    .filter(Boolean);
  return new Set(values).size >= 2;
}

function keptDocumentValues(note) {
  if (!Array.isArray(note?.documentValues)) return null;
  const out = [];
  for (const row of note.documentValues) {
    if (!row || typeof row !== "object") continue;
    const document = typeof row.document === "string" ? row.document.trim() : "";
    const value = typeof row.value === "string" ? row.value.trim() : "";
    if (!document || !value) continue;
    out.push({ document, value });
  }
  return out.length ? out : null;
}

function periodField(value) {
  if (value == null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

const EVIDENCE_CHECK_STANCES = new Set(["mistaken", "agrees", "none"]);

/**
 * B684. The judge's hidden reading of the evidence check.
 * Null when the reply did not include one. False when the word is not one of the three.
 * The why is stored and is not copied into the visible note.
 */
function evidenceCheckReading(note) {
  const hasStance = Object.prototype.hasOwnProperty.call(note, "evidenceCheck");
  const hasWhy = Object.prototype.hasOwnProperty.call(note, "evidenceCheckWhy");
  if (!hasStance && !hasWhy) return null;
  const stance = typeof note.evidenceCheck === "string" ? note.evidenceCheck.trim().toLowerCase() : "";
  if (!EVIDENCE_CHECK_STANCES.has(stance)) return false;
  const why = typeof note.evidenceCheckWhy === "string" ? note.evidenceCheckWhy.trim() : "";
  return { stance, why };
}

/** Drop the hidden field so a reader-facing copy of the note cannot carry it. */
export function noteWithoutEvidenceCheck(note) {
  if (!note || typeof note !== "object" || !Object.prototype.hasOwnProperty.call(note, "evidenceCheckReading")) {
    return note;
  }
  const rest = { ...note };
  delete rest.evidenceCheckReading;
  return rest;
}

export function acceptNote(note, elements, corpus) {
  // The source text stays in the signature. Approving words are not a refusal.
  void corpus;
  if (!note || typeof note !== "object") {
    return { ok: false, reason: "missing", rejections: [] };
  }
  if (!BUCKETS.includes(note.bucket)) {
    return { ok: false, reason: "bucket", rejections: [], schemaEcho: schemaEcho(note.bucket) };
  }
  const text = typeof note.text === "string" ? note.text : "";
  if (note.bucket !== "none" && !text.trim()) {
    return { ok: false, reason: "empty_note", rejections: [] };
  }
  const evidenceCheck = evidenceCheckReading(note);
  if (evidenceCheck === false) {
    return { ok: false, reason: "evidence_check", rejections: [] };
  }
  if (note.bucket === "wording" && documentsDisagree(note)) {
    return { ok: false, reason: "documents_disagree", rejections: [] };
  }
  const completion = typeof note.completion === "string" ? note.completion.trim().toLowerCase() : "";
  if (completion && completion !== "pending" && completion !== "predates" && completion !== "none") {
    return { ok: false, reason: "completion", rejections: [] };
  }
  const list = Array.isArray(elements) ? elements : [];
  const rejections = [];
  const kept = [];
  for (const item of requestedDisputes(note)) {
    if (note.bucket === "wording") {
      rejections.push({ surface: item, reason: "wording_never_disputes" });
      continue;
    }
    if (note.bucket === "none") {
      rejections.push({ surface: item, reason: "none_never_disputes" });
      continue;
    }
    const resolved = resolveDispute(item, list);
    if (!resolved.ok) {
      rejections.push(resolved.surface != null ? { surface: resolved.surface, reason: resolved.reason } : { index: resolved.index, reason: resolved.reason });
      continue;
    }
    const surface = list[resolved.index]?.surface;
    if (stopWordOnly(surface)) continue;
    const quotes = quotedPhrases(text);
    const named = (quotes.length && surfaceInQuote(surface, text)) || wholeWord(surface, text) || figureNamed(surface, text);
    if (!named) {
      rejections.push({ surface, reason: "not_named" });
      continue;
    }
    kept.push(resolved.index);
  }
  const noteOut = {
    bucket: note.bucket,
    text,
    disputedIndices: kept,
    disputedElements: kept.map((index) => list[index].surface),
  };
  const replacements = keptReplacements(note, list);
  if (replacements) noteOut.replacements = replacements;
  if (completion) noteOut.completion = completion;
  if (Object.prototype.hasOwnProperty.call(note, "statementPeriod")) {
    noteOut.statementPeriod = periodField(note.statementPeriod);
  }
  if (Object.prototype.hasOwnProperty.call(note, "sourcePeriod")) {
    noteOut.sourcePeriod = periodField(note.sourcePeriod);
  }
  const documentValues = keptDocumentValues(note);
  if (documentValues) noteOut.documentValues = documentValues;
  if (evidenceCheck) noteOut.evidenceCheckReading = evidenceCheck;
  return {
    ok: true,
    note: noteOut,
    rejections,
  };
}

function keptReplacements(note, elements) {
  if (!Array.isArray(note?.replacements)) return null;
  const out = [];
  for (const row of note.replacements) {
    if (!row || typeof row !== "object") continue;
    const index = Number(row.index);
    const text = typeof row.text === "string" ? row.text.trim() : "";
    if (!Number.isInteger(index) || index < 0 || index >= elements.length || !text) continue;
    out.push({ index, text });
  }
  return out;
}

function schemaEcho(bucket) {
  const text = String(bucket || "");
  return text.includes("|") || text === "conflicts|beyond|wording|none";
}

/**
 * The only status change a note may cause is matched -> matched_disputed.
 * not_found stays not_found. matched_disputed stays matched_disputed.
 * A wording or none note never disputes.
 * A matched fact is disputed only when the note names it. When the note
 * quotes its objection, a fact mentioned outside that quote stays matched.
 */
export function settleFacts(facts, note) {
  if (!Array.isArray(facts)) {
    throw new Error("settleFacts: facts are missing");
  }
  const active =
    note &&
    note.refused !== true &&
    (note.bucket === "conflicts" || note.bucket === "beyond");
  const noteText = typeof note?.text === "string" ? note.text : "";
  const quotes = quotedPhrases(noteText);
  const disputed =
    active && Array.isArray(note.disputedIndices) ? new Set(note.disputedIndices) : new Set();
  return facts.map((fact, index) => {
    if (fact.status === "not_found" || fact.status === "matched_disputed") {
      return { ...fact };
    }
    if (fact.status !== "matched" || !active) return { ...fact };
    const named = quotes.length
      ? surfaceInQuote(fact.surface, noteText) || figureNamed(fact.surface, noteText)
      : disputed.has(index) && (wholeWord(fact.surface, noteText) || figureNamed(fact.surface, noteText));
    if (!named) return { ...fact };
    return { ...fact, status: "matched_disputed" };
  });
}

/**
 * The statement verdict's state. A wording note and a missing note do not
 * set a state. A refused note is note_withheld. Pass action entries when
 * the card has them. Omitting entries asks for the facts-and-note state only.
 */
export function sentenceState(facts, note, entries) {
  return statementVerdict({
    facts,
    note,
    entries: Array.isArray(entries) ? entries : [],
  }).state;
}

export function sentenceTier(state) {
  const tier = TIERS[state];
  if (!tier) throw new Error(`sentenceTier: sentenceState is missing (${state})`);
  return tier;
}

export function shownOccurrences(fact) {
  const occurrences = Array.isArray(fact?.occurrences) ? fact.occurrences : [];
  const count = Number.isInteger(fact?.occurrenceCount) ? fact.occurrenceCount : occurrences.length;
  if (fact?.kind === "date" && count > DATE_EXTRACT_LIMIT) {
    return { shown: [], more: null, countOnly: true, occurrenceCount: count };
  }
  const shown = occurrences.slice(0, OCCURRENCES_SHOWN);
  const rest = count - shown.length;
  return { shown, more: rest > 0 ? `and ${rest} more` : null, countOnly: false, occurrenceCount: count };
}

export function missingBenchmarkCard(fact) {
  if (!fact || fact.kind !== "benchmark" || fact.status !== "not_found") return null;
  const source = Array.isArray(fact.sourceBenchmarks) ? fact.sourceBenchmarks : [];
  let nearest = null;
  let nearestLine = Number.POSITIVE_INFINITY;
  for (const row of source) {
    const n = lineNumber(row.occurrences?.[0]?.lineId);
    if (n < nearestLine) {
      nearestLine = n;
      nearest = row;
    }
  }
  const ordered = [...source].sort(
    (a, b) => lineNumber(a.occurrences?.[0]?.lineId) - lineNumber(b.occurrences?.[0]?.lineId)
  );
  return {
    missing: `${fact.surface}, not in the source`,
    source: ordered.map((row) => {
      const first = row.occurrences?.[0] || {};
      const isNearest = row === nearest;
      return {
        word: row.word,
        occurrenceCount: row.occurrenceCount,
        lineId: isNearest ? (first.lineId || null) : null,
        extract: isNearest ? (first.extract || "") : "",
      };
    }),
  };
}

export function lightSourcedLine(light) {
  const count = light === 1 ? "1 sentence goes" : `${light} sentences go`;
  return `Well sourced. Every figure, date and name appears in the source. ${count} a little further than it does.`;
}

export function draftHeader(statements) {
  if (!Array.isArray(statements)) {
    throw new Error("draftHeader: statements are missing");
  }
  const countedRows = statements.map((row) => {
    const statement = row.statement || row.text || "";
    const facts = (Array.isArray(row.facts) ? row.facts : []).filter((fact) => isCountableFact(fact, statement));
    const extra = namesMissingFromSources(statement, row.sourceCorpus || "", facts);
    return { facts, extra };
  });
  const facts = countedRows.flatMap((row) => row.facts);
  const extraMissing = countedRows.reduce((sum, row) => sum + row.extra.length, 0);
  const elementsMatched = facts.filter((fact) => fact.status === "matched").length;
  const elementsMatchedDisputed = facts.filter((fact) => fact.status === "matched_disputed").length;
  const elementsNotFound = facts.filter((fact) => fact.status === "not_found").length + extraMissing;
  const byState = {
    not_in_source: 0,
    conflicts: 0,
    beyond: 0,
    partial: 0,
    nothing_raised: 0,
    nothing_to_raise: 0,
    note_withheld: 0,
  };
  let wordingNotes = 0;
  const tiers = { demands: 0, light: 0, quiet: 0 };
  for (const row of statements) {
    if (row.sentenceState == null || byState[row.sentenceState] == null) {
      throw new Error(`draftHeader: sentenceState is missing (${row.sentenceState})`);
    }
    byState[row.sentenceState] += 1;
    tiers[sentenceTier(row.sentenceState)] += 1;
    if (row.note?.bucket === "wording") wordingNotes += 1;
  }
  const factsMatched = elementsMatched + elementsMatchedDisputed;
  const factTotal = facts.length + extraMissing;
  const lookPhrase = tiers.demands === 1 ? "1 to look at" : `${tiers.demands} to look at`;
  const glancePhrase = tiers.light === 1 ? "1 worth a glance" : `${tiers.light} worth a glance`;
  const numberParts = [`${factsMatched} of ${factTotal} facts matched`];
  if (tiers.demands > 0) numberParts.push(lookPhrase);
  if (tiers.light > 0) numberParts.push(glancePhrase);
  const numbers = numberParts.join(" · ");
  const conflictLine =
    byState.conflicts === 1
      ? "1 sentence conflicts with the source."
      : byState.conflicts > 1
        ? `${byState.conflicts} statements conflict with the source.`
        : "";
  let line = null;
  if (elementsNotFound > 0) {
    const factLine =
      elementsNotFound === 1
        ? "1 fact is not in the source."
        : `${elementsNotFound} facts are not in the source.`;
    line = conflictLine ? `${factLine} ${conflictLine}` : factLine;
  } else if (tiers.demands === 0) {
    line = tiers.light === 0 ? WELL_SOURCED_LINE : lightSourcedLine(tiers.light);
  } else if (byState.conflicts > 0) {
    line =
      byState.conflicts === 1
        ? "Figures all check out, but 1 sentence conflicts with the source."
        : `Figures all check out, but ${byState.conflicts} statements conflict with the source.`;
  } else if (byState.note_withheld > 0 && byState.beyond === 0) {
    line =
      byState.note_withheld === 1
        ? "1 sentence needs a look."
        : `${byState.note_withheld} statements need a look.`;
  }
  const header = {
    stamp: STAMP,
    numbers,
    line,
    footnote: FOOTNOTE,
    counts: {
      elementsMatched,
      elementsMatchedDisputed,
      elementsNotFound,
      wordingNotes,
      tiers,
      statements: byState,
    },
  };
  assertHeaderCopy([header.stamp, header.numbers, header.line, header.footnote]);
  return header;
}

/**
 * Adds the reading beside the card. Does not mutate the card and does not
 * delete displayVerdict, factualBadge, or any other field.
 */
/** The note the reader sees. A wording note stays on the card and is not this. */
export function noteForReader(note) {
  if (!note || note.refused === true || note.bucket === "wording") return null;
  const rest = noteWithoutEvidenceCheck(note);
  if (typeof rest.text !== "string") return rest;
  return { ...rest, text: plainReaderText(rest.text) };
}

function passageOf(card) {
  if (typeof card?.primaryExcerpt === "string") return card.primaryExcerpt;
  if (card?.primaryExcerpt && typeof card.primaryExcerpt.passage === "string") return card.primaryExcerpt.passage;
  if (typeof card?.primaryExcerptText === "string") return card.primaryExcerptText;
  if (typeof card?.sourceQuote === "string") return card.sourceQuote;
  return "";
}

function withBearingExcerpt(card, excerpt) {
  const next = { primaryExcerptText: excerpt };
  if (card?.primaryExcerpt && typeof card.primaryExcerpt === "object") {
    next.primaryExcerpt = { ...card.primaryExcerpt, passage: excerpt };
  } else {
    next.primaryExcerpt = excerpt;
  }
  if (typeof card?.sourceQuote === "string" && card.sourceQuote.trim()) next.sourceQuote = excerpt;
  return next;
}

function droppedQualifierReason(statement, note, concerns) {
  const values = Array.isArray(note?.documentValues)
    ? note.documentValues.map((row) => (typeof row?.value === "string" ? row.value : ""))
    : [];
  const blob = values.join(" ");
  const attached = blob.match(/\b(gross|net)\b/i);
  const figure = blob.match(/\d+(?:\.\d+)?/);
  const claim = `${statement || ""} ${blob}`;
  const kind = /\birr\b/i.test(claim) ? "IRR"
    : /\btvpi\b/i.test(claim) ? "TVPI"
    : /\bdpi\b/i.test(claim) ? "DPI"
    : /\bmoic\b/i.test(claim) ? "MOIC"
    : /\bmultiple\b/i.test(claim) ? "multiple"
    : "return";
  if (!attached) {
    const rows = Array.isArray(concerns) ? concerns : [];
    const named = rows.map((row) => (typeof row?.note === "string" ? row.note.trim() : "")).find((row) => /gross or net/i.test(row));
    if (named) return named;
    return "The draft drops the gross or net qualifier on this return, so a reader cannot tell whether the figure is gross or net.";
  }
  const word = attached[1].toLowerCase();
  const amount = figure ? (kind === "IRR" || kind === "return" ? `${figure[0]} percent` : figure[0]) : "the figure";
  return `The source gives a ${word} ${kind} of ${amount}. The draft drops "${word}", so a reader cannot tell whether the figure is gross or net.`;
}

export function applyReadingContract(card, reading) {
  if (!card || typeof card !== "object") {
    throw new Error("applyReadingContract: card is missing");
  }
  if (!reading || typeof reading !== "object") {
    throw new Error("applyReadingContract: reading is missing");
  }
  if (!Array.isArray(reading.facts)) {
    throw new Error("applyReadingContract: facts are missing");
  }
  const hidden = reading.note?.evidenceCheckReading
    && typeof reading.note.evidenceCheckReading === "object"
    ? reading.note.evidenceCheckReading
    : (card.evidenceCheckReading && typeof card.evidenceCheckReading === "object" ? card.evidenceCheckReading : null);
  const visibleNote = noteWithoutEvidenceCheck(reading.note ?? null);
  const statement = typeof card.statement === "string" ? card.statement : "";
  const clearedPercent = acceptedPercentSurface(statement, passageOf(card));
  const base = statementVerdict({
    facts: reading.facts,
    note: visibleNote,
    entries: entriesFromCard(card),
    statement,
    acceptedSurfaces: clearedPercent ? [clearedPercent] : [],
    passage: passageOf(card),
  });
  const view = {
    ...card,
    statement: typeof card.statement === "string" ? card.statement : "",
    statementVerdict: base,
    displayVerdict: card.displayVerdict,
    evidenceCheckReading: hidden,
    readingNote: visibleNote ?? card.readingNote ?? null,
  };
  let traced = shownTrace(view);
  const complianceRows = Array.isArray(card.complianceConcerns) ? card.complianceConcerns : [];
  const grossNetConcern = complianceRows.some(dropsGrossOrNet);
  if (grossNetConcern && (traced.state === "nothing_raised" || traced.state === "nothing_to_raise")) {
    traced = { state: "note_withheld", branch: "compliance", setBy: { branch: "compliance", source: "compliance", rule: "gross_net" } };
  }
  const verdict = {
    ...base,
    state: traced.state,
    tier: shownTier(traced.state) || base.tier,
    setBy: traced.setBy,
  };
  if (!STATE_LABELS[verdict.state]) {
    throw new Error("applyReadingContract: sentenceState is missing");
  }
  const wording = visibleNote?.bucket === "wording";
  const refused = visibleNote?.refused === true;
  const noteText = typeof visibleNote?.text === "string" ? visibleNote.text : "";
  const readerNoteText = wording || refused ? "" : noteText;
  const quote = typeof card.sourceQuote === "string" && card.sourceQuote.trim()
    ? card.sourceQuote
    : (typeof card.primaryExcerptText === "string" ? card.primaryExcerptText : "");
  const line = noteText || quote
    ? evidenceLine({
        fileName: typeof card.primaryRefTitle === "string" ? card.primaryRefTitle : "",
        quote,
        noteText: refused ? "" : noteText,
        noteBucket: visibleNote?.bucket || "",
        statement: typeof card.statement === "string" ? card.statement : "",
      })
    : "";
  const unmatchedElements = reading.facts
    .filter((fact) => fact && fact.status === "not_found")
    .map((fact) => ({ kind: fact.kind, surface: fact.surface }));
  const reasonCard = {
    ...card,
    readingFacts: reading.facts,
    readingNote: visibleNote ?? card.readingNote ?? null,
    ...(line ? { evidenceLine: line } : {}),
  };
  let prose = shownEvidenceProse(reasonCard, verdict.state, readerNoteText);
  let reasonSilences = [];
  if (prose === "") {
    const reason = storedReaderReason(reasonCard);
    if (reason.text) prose = reason.text;
    else if (reason.withheld.length) {
      reasonSilences = reason.withheld.map(() => ({ id: "reader_prose_withheld", count: 1 }));
    }
  }
  if (traced.branch === "supersession") {
    const stored = Array.isArray(card.supersededSourceNotes) ? String(card.supersededSourceNotes[0] || "").trim() : "";
    const reader = noteText.trim();
    const namesBoth = (value) => /complet/i.test(value) && /expected/i.test(value);
    const chosen = reader && namesBoth(reader) ? reader : (stored || reader || prose);
    prose = speakStatusNote(chosen, card.statement) || chosen;
  }
  if (traced.branch === "conflictWithoutReason") {
    const raw = noteText.trim();
    const recorded = complianceRows.map((row) => (typeof row?.note === "string" ? row.note.trim() : "")).find((row) => row && !isStandInReason(row)) || "";
    prose = raw || recorded || EMPTY_HEADLINE_REASON;
    reasonSilences.push({
      id: "conflict_without_reason_downgraded",
      reason: "a conflict had no reason",
      count: 1,
      content: raw ? [raw] : [],
    });
  }
  const missedFigure = reading.facts.some((fact) => fact && fact.kind === "figure" && (fact.status === "not_found" || fact.status === "matched_disputed"));
  const missedDate = reading.facts.some((fact) => fact && fact.kind === "date" && fact.status === "not_found");
  const figureWasRead = reading.facts.some((fact) => fact && fact.kind === "figure");
  const tableOverride = verdict.state === "not_in_source" && (missedFigure || (missedDate && figureWasRead))
    ? tableFigureVerdict(card.statement, reading.sourceText, reading.note)
    : null;
  if (tableOverride) {
    verdict.state = tableOverride.state;
    verdict.tier = shownTier(tableOverride.state) || tableOverride.tier;
    verdict.setBy = tableOverride.setBy;
    traced = {
      state: tableOverride.state,
      branch: tableOverride.setBy.branch || "statementVerdict",
      setBy: tableOverride.setBy,
    };
    prose = tableOverride.prose;
  } else if (traced.branch === "compliance") {
    const concernNote = complianceRows.map((row) => (typeof row?.note === "string" ? row.note.trim() : "")).find(Boolean) || "";
    if (concernNote) prose = concernNote;
  }
  const grossNetOwnsTheCard = !tableOverride
    && verdict.state === "note_withheld"
    && (
      verdict.setBy?.rule === "gross_net"
      || traced.branch === "compliance"
      || reading.note?.escalate === "gross_net"
      || grossNetConcern
    );
  if (grossNetOwnsTheCard) {
    prose = droppedQualifierReason(card.statement, reading.note, complianceRows);
  }
  const shownNow = typeof prose === "string" ? prose.trim() : "";
  const fallbackReason = !shownNow || shownNow === EMPTY_HEADLINE_REASON || /reason was not recorded/i.test(shownNow);
  const missingFact = reading.facts.some((fact) => fact && fact.status === "not_found" && String(fact.surface || "").trim());
  if (
    fallbackReason
    && !missingFact
    && traced.branch !== "conflictWithoutReason"
    && (verdict.state === "not_in_source" || verdict.state === "beyond")
  ) {
    prose = "";
    traced = {
      state: "nothing_raised",
      branch: "unexplainedFlag",
      setBy: { branch: "unexplainedFlag", source: "display" },
    };
    verdict.state = "nothing_raised";
    verdict.tier = shownTier("nothing_raised");
    verdict.setBy = traced.setBy;
    reasonSilences.push({
      id: "unexplained_flag_not_claimed",
      reason: "a raised card had no reason",
      count: 1,
    });
  }
  if (verdict.state === "conflicts" && traced.branch !== "revisionRaises") {
    const shown = typeof prose === "string" ? prose.trim() : "";
    if (!shown || shown === EMPTY_HEADLINE_REASON || /reason was not recorded/i.test(shown) || isStandInReason(shown)) {
      const raw = noteText.trim();
      const recorded = complianceRows.map((row) => (typeof row?.note === "string" ? row.note.trim() : "")).find((row) => row && !isStandInReason(row)) || "";
      // B604: the matcher labelled it a conflict but wrote that the source confirms it,
      // every figure, date and name matched, and nothing else names a problem. It is supported.
      const readerConfirmed = readerConfirmsWithoutReason(card, reading.facts);
      if (!raw && !recorded && readerConfirmed) {
        prose = readerConfirmed;
        traced = { state: "nothing_raised", branch: "reader", setBy: { branch: "reader", source: "display" } };
        verdict.state = "nothing_raised";
        verdict.tier = shownTier("nothing_raised");
        verdict.setBy = traced.setBy;
      } else {
      prose = raw || recorded || EMPTY_HEADLINE_REASON;
      traced = {
        state: "note_withheld",
        branch: "conflictWithoutReason",
        setBy: { branch: "conflictWithoutReason", source: "display" },
      };
      verdict.state = "note_withheld";
      verdict.tier = shownTier("note_withheld");
      verdict.setBy = traced.setBy;
      reasonSilences.push({
        id: "conflict_without_reason_downgraded",
        reason: "a conflict had no reason",
        count: 1,
        content: raw ? [raw] : [],
      });
      }
    }
  }
  let tableCard = null;
  const quiet = verdict.state === "nothing_raised" || verdict.state === "nothing_to_raise";
  if (typeof reading.sourceText === "string" && (quiet || grossNetOwnsTheCard)) {
    tableCard = applyTableFigureCaution(
      { ...card, statement: card.statement, sentenceState: quiet ? verdict.state : "nothing_raised", statementVerdict: verdict },
      reading.sourceText
    );
    if (tableCard?.tableFigureNote) {
      verdict.state = "note_withheld";
      verdict.tier = shownTier("note_withheld") || "amber";
      verdict.setBy = { branch: "tableFigure", source: "table" };
      const qualifier = grossNetOwnsTheCard && typeof prose === "string" ? prose.trim() : "";
      prose = qualifier && qualifier !== TABLE_FIGURE_NOTE && !/does not appear in the source/i.test(qualifier)
        ? `${TABLE_FIGURE_NOTE}\n${qualifier}`
        : TABLE_FIGURE_NOTE;
    }
  }
  const statementText = typeof card.statement === "string" ? card.statement : "";
  const disagreement = typeof reading.sourceText === "string"
    ? sameSourceDisagreement(statementText, reading.sourceText)
    : null;
  if (disagreement && verdict.setBy?.source !== "table") {
    prose = disagreement.prose;
    verdict.state = "conflicts";
    verdict.tier = shownTier("conflicts") || "demands";
    verdict.setBy = { branch: "sameSource", source: "note" };
    traced = { state: "conflicts", branch: "sameSource", setBy: verdict.setBy };
  }
  const figureDisputed = reading.facts.some((fact) => fact && fact.kind === "figure" && (fact.status === "not_found" || fact.status === "matched_disputed"));
  if (!disagreement && !figureDisputed && verdict.setBy?.source !== "table" && verdict.setBy?.rule !== "gross_net" && decisionStatedAsMade(statementText, reading.sourceText)) {
    prose = DECISION_AS_MADE_REASON;
    verdict.state = "note_withheld";
    verdict.tier = shownTier("note_withheld") || "light";
    verdict.setBy = { branch: "decisionAsMade", source: "display" };
    traced = { state: "note_withheld", branch: "decisionAsMade", setBy: verdict.setBy };
  }
  if (!disagreement && verdict.state === "conflicts" && verdict.setBy?.source !== "table" && verdict.setBy?.rule !== "gross_net") {
    const described = plainDifference(statementText, passageOf(card));
    const realPair = described?.reason && shortFormIsReal(described.reason, reading.sourceText, statementText);
    if (described?.kind === "wording" && !figureDisputed && realPair) {
      verdict.state = "note_withheld";
      verdict.tier = shownTier("note_withheld") || "light";
      verdict.setBy = { branch: "wordingDifference", source: "display" };
      traced = { state: "note_withheld", branch: "wordingDifference", setBy: verdict.setBy };
    }
  }
  const storedPassage = passageOf(card);
  let bearing = typeof reading.sourceText === "string"
    ? excerptBearingOnStatement(statementText, reading.sourceText, storedPassage)
    : "";
  let conflictPatch = {};
  if (disagreement) {
    bearing = disagreement.excerpt;
    const sourceLabel = typeof card.primaryRefTitle === "string" ? card.primaryRefTitle : "";
    conflictPatch = {
      conflictExcerpt: {
        passage: disagreement.secondPassage,
        sourceLabel,
      },
      conflictExcerptEmptyReason: null,
    };
  } else if (typeof reading.sourceText === "string" && typeof prose === "string") {
    const cited = passageCitedByReason(prose, reading.sourceText, bearing);
    if (cited) bearing = `${bearing}\n\nAlso in the source (line ${cited.line}): ${cited.text}`;
  }
  const excerptPatch = bearing && bearing !== storedPassage.trim() ? withBearingExcerpt(card, bearing) : {};
  const findings = cardEvidenceFindings(
    { ...card, statement: card.statement, statementVerdict: verdict },
    entriesFromCard(card),
  );
  if (
    verdict.state === "not_in_source"
    && (reading.note?.bucket === "conflicts" || reading.facts.some((fact) => fact?.status === "matched_disputed"))
  ) {
    verdict.state = "conflicts";
    verdict.tier = shownTier("conflicts") || verdict.tier;
    verdict.setBy = { ...(verdict.setBy || {}), branch: "valueConflicts", source: "note" };
  }
  const keptSilences = (Array.isArray(card.silences) ? card.silences : []).filter((row) => row?.id !== "label_override");
  const silences = [...keptSilences, ...reasonSilences, ...labelOverrideSilences(view)];
  // B595 / B596: stamp one reason; amber/red must state a gap (item 2).
  const preferred = typeof prose === "string" ? prose : "";
  const stampReasonCard = {
    ...card,
    readingNote: refused || wording ? null : (visibleNote ?? null),
    displayedEvidenceProse: prose,
    evidenceLine: wording ? "" : (line || prose),
    evidenceSummary: wording ? "" : (line || prose),
    complianceConcerns: Array.isArray(card.complianceConcerns) ? card.complianceConcerns : [],
    readingFacts: reading.facts,
    matchExplanations: Array.isArray(card.matchExplanations) ? card.matchExplanations : [],
    unmatchedElements,
    statementVerdict: verdict,
    setBy: traced.setBy || verdict.setBy,
  };
  let reasonFace = {};
  const toneNow = verdict.state === "nothing_raised" || verdict.state === "nothing_to_raise" ? "green"
    : (verdict.state === "conflicts" || verdict.state === "not_in_source" ? "red" : "amber");
  if (toneNow !== "green") {
    const guarded = guardAmberOrRedReason(stampReasonCard, verdict.state, preferred);
    if (guarded.state !== verdict.state) {
      verdict.state = guarded.state;
      verdict.tier = shownTier(guarded.state) || verdict.tier;
      verdict.setBy = { ...(verdict.setBy || {}), branch: "reasonGuard", prior: traced.branch };
      traced = { state: guarded.state, branch: "reasonGuard", setBy: verdict.setBy };
    }
    reasonFace = {
      shownReason: guarded.shownReason,
      evidenceSummary: guarded.evidenceSummary,
      displayedEvidenceProse: guarded.displayedEvidenceProse,
      evidenceLine: guarded.evidenceLine,
      reasoningParagraph: guarded.reasoningParagraph,
    };
  } else if (!quiet || preferred) {
    reasonFace = finaliseShownReason(stampReasonCard, verdict.state, preferred);
  } else if (line && !wording) {
    reasonFace = { evidenceLine: line, evidenceSummary: line, reasoningParagraph: line };
  }
  return sealReaderCard({
    ...card,
    ...excerptPatch,
    ...conflictPatch,
    ...(tableCard?.tableFigureNote ? { tableFigureNote: TABLE_FIGURE_NOTE } : {}),
    editorialVerdict: card.editorialVerdict,
    statementVerdict: verdict,
    combinedVerdict: combinedVerdict({
      verdict,
      editorialConcerns: Array.isArray(card.editorialConcerns) ? card.editorialConcerns : [],
      complianceVerdict: typeof card.complianceVerdict === "string" ? card.complianceVerdict : null,
      complianceConcerns: Array.isArray(card.complianceConcerns) ? card.complianceConcerns : [],
    }),
    readingFacts: reading.facts,
    unmatchedElements,
    ...reasonFace,
    evidenceCheckReading: hidden,
    readingNote: refused
      ? { refused: true, ...(typeof visibleNote?.reason === "string" && visibleNote.reason ? { reason: visibleNote.reason } : {}) }
      : (visibleNote ?? null),
    ...(silences.length ? { silences } : {}),
    evidenceFindings: findings,
    wordingLine: null,
    ...(wording
      ? {
          wordingNoteWithheld: {
            count: 1,
            text: noteText,
          },
        }
      : {}),
    sentenceState: verdict.state,
    setBy: traced.setBy,
    sentenceLabel: STATE_LABELS[verdict.state],
    tier: shownTier(verdict.state) || verdict.tier,
    stampAuthority: "b596",
  });
}

/**
 * B604. Every conflicting match row was written as a confirmation, and every
 * figure, date and name in the sentence matched. Returns the confirming sentence, or "".
 */
export function readerConfirmsWithoutReason(card, facts) {
  const matches = Array.isArray(card?.matchExplanations) ? card.matchExplanations : [];
  const conflicts = matches.filter((row) => row?.classification === "conflicting");
  if (!conflicts.length || !conflicts.every((row) => row?.writtenFor === "confirmed")) return "";
  const list = Array.isArray(facts) ? facts.filter(Boolean) : [];
  if (!list.length || !list.every((fact) => fact.status === "matched")) return "";
  const text = typeof conflicts[0]?.explanation === "string" ? conflicts[0].explanation.trim() : "";
  return text && /confirm|supports?|states the same|matches/i.test(text) ? text : "";
}
