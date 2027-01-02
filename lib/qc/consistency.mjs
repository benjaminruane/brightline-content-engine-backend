/**
 * B713. Consistency is its own review dimension.
 * One call over the whole draft. It never writes a card colour or label.
 * The model decides whether two lines are the same fact. Code links quotes
 * to the lines it was given, and drops a quote it cannot locate.
 */

import { callLLM, calculateLlmCostUsd, hasProviderApiKey } from "../observability.js";
import { STAGE_MODELS, llmArgsForStage } from "./model-config.mjs";

export const CONSISTENCY_MODEL_KEY = "document-level-review";

export const CONSISTENCY_INSTRUCTION = `You are checking one draft for facts stated twice that cannot both be true.

A pair is two different lines that state the same fact, where both versions cannot be true at the same time. The fact is a figure, a count, a name, a date, or a period.

The same entity named two different ways is a pair, for example Haldor Wind in one line and Haldor Energy in another, when they are plainly the same company. When the two fragments name an entity differently, set subject to "name". On every other pair, set subject to an empty string.

A difference of style is not a pair. An exact restatement is not a pair. The same figure at two different dates is not a pair.

Read every numbered line, including a headline and any line that is not a claim. You decide whether two lines are about the same fact. Return a pair only when both cannot be true together.

For each pair, quote an exact fragment from each line. Write one plain note that names both versions. For example: This says EUR 421 million; the first paragraph says EUR 412 million.

A cited passage may be given under a line. Set sourceSupports to the fragment the cited passage contains, and only when that fragment is in the cited passage. Leave sourceSupports as an empty string when the cited passages do not settle which version is right.

Also return a pair when two different lines judge the same thing over the same period in opposite directions, and no line explains why the two views differ.

A judgement is a view of how something went. It is not a figure, a count, a name, a date, or a period. Those remain fact pairs.

One line that states both sides is not a pair. Two lines that judge different things are not a pair. A more cautious line about the same thing is not an opposite.

A reason for only one of the views does not explain the difference. Read the other lines. If any line says why the two views are not the same judgement, do not return the pair. That reason may sit in either line or in a line between them.

Two figures that measure different things are not a pair. A total and one part of that total are different things, and both can be true. A figure for a named part and a figure for the whole are not a pair.

Set kind to "judgement" on a judgement pair and "fact" on a fact pair. Leave sourceSupports as an empty string on a judgement pair.

Opposite words alone do not make a pair. The two lines have to judge the same subject for the same period. When each line names a different aspect, and the text says how those views fit together, do not return the pair. When one line judges a period that has ended and the other judges a later period, do not return the pair. A reason that leaves both lines on the same subject does not remove the pair.

Take the thing each line itself names as what its figure measures. A part that line names is not the whole, so its figure and the figure for the whole are not a pair.

Return JSON only:
{
  "pairs": [
    {
      "id": "c1",
      "leftId": "L1",
      "rightId": "L2",
      "leftQuote": "exact fragment from the first line",
      "rightQuote": "exact fragment from the second line",
      "note": "This says one version; the other line says the other version.",
      "kind": "fact",
      "subject": "",
      "sourceSupports": ""
    }
  ]
}`;

/** Design D. Passed to the verifier with the numbered draft and the two lines. */
export const CONSISTENCY_VERIFY_QUESTION = `Read the whole numbered draft. Judge only the two lines named below.

For each line, quote the subject, the period, and the aspect using only words from that line. If the line names an aspect, the judgement is about that aspect. A pronoun that points at the period does not cancel the aspect. Do not borrow an aspect from any other sentence. If the line names no aspect, the judgement is about the subject as a whole.

Can both lines be true at the same time?

Both can be true when the lines name a part and the whole, when the two lines name different aspects and the text says how those views fit together, when they name different periods, or when one is a more cautious view of the same thing.

Both cannot be true when both lines judge the same subject, the same period, and the same aspect in opposite ways. A cause that leaves both lines on that same subject and aspect does not make them both true.

Name each line's subject, period, and aspect, and give one sentence of reason. The last line of your answer must be only the word true or only the word false.`;

/** Name drift. Kept when the last line is true. Other pairs keep the question above. */
export const CONSISTENCY_NAME_VERIFY_QUESTION = `Reading the whole text, would a reader take these two names to refer to the same entity (shared details, or one line introducing a set the other appears to belong to)? Answer true or false, with one sentence of reason. The last line of your answer must be only the word true or only the word false.`;

function warn(message) {
  console.warn(`[consistency] ${message}`);
}

function norm(text) {
  return String(text ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function contains(hay, needle) {
  const left = norm(hay);
  const right = norm(needle);
  if (!right) return false;
  return left.includes(right);
}

function plainNote(text) {
  return String(text || "")
    .replace(/\u2014/g, "; ")
    .replace(/\u2013/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Pair notes name S numbers or the headline. A line id such as L4 is not shown. */
export function noteWithPublicNames(note, lines) {
  let text = plainNote(note);
  for (const line of Array.isArray(lines) ? lines : []) {
    const id = typeof line?.id === "string" ? line.id.trim() : "";
    const name = linePublicName(line) || (typeof line?.name === "string" ? line.name.trim() : "");
    if (!id || !name || name === id) continue;
    text = text.replace(new RegExp(`\\b${id}\\b`, "g"), name);
  }
  return text;
}

function charOf(row, startName, endName) {
  const start = Number.isFinite(row?.[startName]) ? row[startName] : null;
  const end = Number.isFinite(row?.[endName]) ? row[endName] : null;
  return { charStart: start, charEnd: end };
}

/**
 * A title line has no sentence ending and is not a salutation.
 * A line with no card is named the headline. A salutation or other non-claim is a short quote.
 */
export function isHeadlineLine(text) {
  const body = norm(text);
  if (!body) return false;
  if (/^dear\b/i.test(body)) return false;
  if (/[.?!]["']?$/.test(body)) return false;
  return body.split(" ").filter(Boolean).length >= 3;
}

export function shortQuote(text) {
  const body = norm(text);
  if (!body) return "";
  if (body.length <= 48) return body;
  const words = body.split(" ");
  let out = "";
  for (const word of words) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > 42 || (out && out.split(" ").length >= 6)) break;
    out = next;
  }
  return out ? `${out}...` : body.slice(0, 42);
}

/**
 * Card numbers stay S1 to Sn on claim cards only, including a title that was kept as a card.
 * A line with no card is "the headline" or a short quote, never an S number.
 */
export function linePublicName(line) {
  if (line?.dropped !== true && Number.isInteger(line?.statementIndex) && line.statementIndex >= 0) {
    return `S${line.statementIndex + 1}`;
  }
  if (isHeadlineLine(line?.text)) return "the headline";
  return shortQuote(line?.text);
}

/**
 * Every splitter line in document order, claims and dropped non-claims.
 * The id is L1, L2, ... for Consistency links. It is not the card number.
 * Claim cards keep their statement index, and that index is the visible S number.
 * A missing character offset is logged. The line is still given an id.
 */
export function consistencyLines(statements, droppedNonClaims) {
  const claims = (Array.isArray(statements) ? statements : []).map((row, index) => {
    const span = charOf(row, "charStart", "charEnd");
    const alt = charOf(row, "startChar", "endChar");
    return {
      text: typeof row?.text === "string" ? row.text : "",
      charStart: span.charStart ?? alt.charStart,
      charEnd: span.charEnd ?? alt.charEnd,
      statementIndex: Number.isFinite(row?.index) ? row.index : index,
      dropped: false,
    };
  });
  const dropped = (Array.isArray(droppedNonClaims) ? droppedNonClaims : []).map((row) => {
    const span = charOf(row, "charStart", "charEnd");
    return {
      text: typeof row?.text === "string" ? row.text : "",
      charStart: span.charStart,
      charEnd: span.charEnd,
      statementIndex: null,
      dropped: true,
    };
  });
  const rows = [...claims, ...dropped].filter((row) => row.text.trim());
  rows.sort((a, b) => {
    const as = a.charStart == null ? Number.POSITIVE_INFINITY : a.charStart;
    const bs = b.charStart == null ? Number.POSITIVE_INFINITY : b.charStart;
    if (as !== bs) return as - bs;
    if (a.dropped !== b.dropped) return a.dropped ? 1 : -1;
    return 0;
  });
  return rows.map((row, index) => {
    const id = `L${index + 1}`;
    if (row.charStart == null || row.charEnd == null) {
      warn(`line ${id} has no character span`);
    }
    const named = { ...row, id };
    return { ...named, name: linePublicName(named) };
  });
}

export function citedPassage(card) {
  if (!card || typeof card !== "object") return "";
  if (typeof card.primaryExcerptText === "string" && card.primaryExcerptText.trim()) {
    return card.primaryExcerptText;
  }
  if (typeof card.primaryExcerpt === "string") return card.primaryExcerpt;
  if (card.primaryExcerpt && typeof card.primaryExcerpt.passage === "string") {
    return card.primaryExcerpt.passage;
  }
  return "";
}

export function passagesForLines(lines, cards) {
  const byIndex = new Map();
  (Array.isArray(cards) ? cards : []).forEach((card, index) => {
    const key = Number.isFinite(card?.index) ? card.index : index;
    byIndex.set(key, citedPassage(card));
  });
  const out = {};
  for (const line of Array.isArray(lines) ? lines : []) {
    if (line.statementIndex == null) {
      out[line.id] = "";
      continue;
    }
    if (!byIndex.has(line.statementIndex)) {
      warn(`no cited passage for ${line.id}`);
      out[line.id] = "";
      continue;
    }
    out[line.id] = byIndex.get(line.statementIndex) || "";
  }
  return out;
}

function lineIdOf(value) {
  const raw = String(value || "").trim();
  const line = raw.match(/^L(\d+)$/i);
  if (line) return `L${Number(line[1])}`;
  // A model that still writes the old S number means that same line in order.
  const legacy = raw.match(/^S(\d+)$/i);
  if (legacy) return `L${Number(legacy[1])}`;
  const bare = raw.match(/^(\d+)$/);
  if (bare) return `L${Number(bare[1])}`;
  return "";
}

function parseJson(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(body);
  } catch (err) {
    warn(`response was not JSON: ${err?.message || String(err)}`);
    return null;
  }
}

/**
 * Bind model pairs to lines. A quote that is not in its line drops the pair.
 * sourceSupports is dropped, and the pair kept, when that fragment is not in
 * a cited passage for one of the two lines.
 */
export function bindConsistencyPairs(raw, lines, passagesById = {}) {
  const list = Array.isArray(lines) ? lines : [];
  const byId = new Map(list.map((line) => [line.id, line]));
  const parsed = typeof raw === "string" ? parseJson(raw) : raw;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.pairs)) {
    warn("pairs are missing");
    return { status: "not_reviewed", reason: "pairs_missing", pairs: [], dropped: [] };
  }
  const pairs = [];
  const dropped = [];
  const seen = new Set();
  for (const entry of parsed.pairs) {
    const leftId = lineIdOf(entry?.leftId);
    const rightId = lineIdOf(entry?.rightId);
    const leftQuote = typeof entry?.leftQuote === "string" ? entry.leftQuote.trim() : "";
    const rightQuote = typeof entry?.rightQuote === "string" ? entry.rightQuote.trim() : "";
    const note = noteWithPublicNames(entry?.note, list);
    const label = typeof entry?.id === "string" && entry.id.trim() ? entry.id.trim() : `c${pairs.length + 1}`;
    const fail = (reason) => {
      warn(`dropped pair ${label}: ${reason}`);
      dropped.push({ id: label, reason, leftId, rightId });
    };
    if (!leftId || !rightId || leftId === rightId) {
      fail("the two lines are missing or the same");
      continue;
    }
    const left = byId.get(leftId);
    const right = byId.get(rightId);
    if (!left || !right) {
      fail("a line id is not in the draft");
      continue;
    }
    if (!leftQuote || !contains(left.text, leftQuote)) {
      fail("left quote is not in its line");
      continue;
    }
    if (!rightQuote || !contains(right.text, rightQuote)) {
      fail("right quote is not in its line");
      continue;
    }
    if (!note) {
      fail("the note is missing");
      continue;
    }
    const kindRaw = typeof entry?.kind === "string" ? entry.kind.trim() : "";
    if (kindRaw !== "fact" && kindRaw !== "judgement") {
      fail("kind is missing");
      continue;
    }
    const subjectRaw = typeof entry?.subject === "string" ? entry.subject.trim() : "";
    if (!entry || !Object.prototype.hasOwnProperty.call(entry, "subject")) {
      warn(`subject is missing on ${label}`);
    } else if (subjectRaw !== "" && subjectRaw !== "name") {
      warn(`subject on ${label} is not name or empty`);
    }
    const key = [leftId, rightId].sort().join("|") + `|${norm(leftQuote)}|${norm(rightQuote)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pair = {
      id: `c${pairs.length + 1}`,
      leftId,
      rightId,
      leftName: linePublicName(left),
      rightName: linePublicName(right),
      leftQuote,
      rightQuote,
      note,
      kind: kindRaw,
      subject: subjectRaw === "name" ? "name" : "",
    };
    const support = typeof entry?.sourceSupports === "string" ? entry.sourceSupports.trim() : "";
    if (kindRaw === "judgement") {
      if (support) warn(`cleared source supports on ${pair.id}: a judgement pair has none`);
    } else if (support) {
      const passages = [passagesById?.[leftId], passagesById?.[rightId]].filter((item) => typeof item === "string" && item.trim());
      if (passages.some((passage) => contains(passage, support))) pair.sourceSupports = support;
      else {
        warn(`dropped source supports on ${pair.id}: not in a cited passage`);
        dropped.push({ id: pair.id, reason: "source_supports_not_in_cited_passage", sourceSupports: support });
      }
    }
    pairs.push(pair);
  }
  return { status: "reviewed", pairs, dropped };
}

export function consistencyCountCopy(count) {
  const n = Number(count) || 0;
  if (n < 1) return "";
  if (n === 1) return "1 inconsistency";
  return `${n} inconsistencies`;
}

export function consistencyNoteSentence(count) {
  const n = Number(count) || 0;
  if (n < 1) return "";
  if (n === 1) return "There is 1 inconsistency in the draft.";
  return `There are ${n} inconsistencies in the draft.`;
}

export function mixedMessageCountCopy(count) {
  const n = Number(count) || 0;
  if (n < 1) return "";
  if (n === 1) return "1 mixed message";
  return `${n} mixed messages`;
}

export function mixedMessageNoteSentence(count) {
  const n = Number(count) || 0;
  if (n < 1) return "";
  if (n === 1) return "There is 1 mixed message in the draft.";
  return `There are ${n} mixed messages in the draft.`;
}

/** A stored pair with no kind is a fact pair. A new pair without kind never reaches here. */
export function pairKind(pair) {
  return pair?.kind === "judgement" ? "judgement" : "fact";
}

export function countPairsByKind(pairs) {
  const list = Array.isArray(pairs) ? pairs : [];
  let fact = 0;
  let judgement = 0;
  for (const pair of list) {
    if (pairKind(pair) === "judgement") judgement += 1;
    else fact += 1;
  }
  return { fact, judgement };
}

function pairFallbackSentence(pair) {
  const label = pairKind(pair) === "judgement" ? "Mixed message" : "Consistency";
  const leftName = typeof pair?.leftName === "string" ? pair.leftName.trim() : "";
  const rightName = typeof pair?.rightName === "string" ? pair.rightName.trim() : "";
  const leftQuote = typeof pair?.leftQuote === "string" ? pair.leftQuote.trim() : "";
  const rightQuote = typeof pair?.rightQuote === "string" ? pair.rightQuote.trim() : "";
  if (!leftName || !rightName || !leftQuote || !rightQuote) {
    console.error("[problem] consistency fallback: a pair is missing a line name or a quote");
  }
  const names = [leftName, rightName].filter(Boolean).join(" and ");
  const quotes = [leftQuote, rightQuote].filter(Boolean).map((quote) => `'${quote}'`).join(" and ");
  if (!names && !quotes) return "";
  const named = names ? `${names}` : "";
  const quoted = quotes ? ` (${quotes})` : "";
  return `${label}: ${named}${quoted}.`.replace(/\s+/g, " ").trim();
}

/** Each pair, with both line names and both quotes. Count sentences are decided live on the screen. */
export function consistencyFallbackNote(pairs) {
  const list = Array.isArray(pairs) ? pairs : [];
  return list.map(pairFallbackSentence).filter(Boolean).join(" ");
}

export function applyConsistencyToNote(noteFields, pairs) {
  const fields = noteFields && typeof noteFields === "object" ? { ...noteFields } : {};
  const counts = countPairsByKind(pairs);
  if (counts.fact < 1 && counts.judgement < 1) return fields;
  if (fields.writerFeedbackStatus === "withheld") {
    console.warn("[consistency] reviewer's note was withheld; each pair is shown instead");
    fields.writerFeedback = consistencyFallbackNote(pairs);
    fields.writerFeedbackStatus = "shown";
    return fields;
  }
  return fields;
}

export function withConsistencySentence(note, count) {
  const sentence = consistencyNoteSentence(count);
  if (!sentence) return typeof note === "string" ? note : "";
  const body = typeof note === "string" ? note.trim() : "";
  if (/\binconsistenc/.test(body)) return body;
  if (!body) return sentence;
  return `${body} ${sentence}`;
}

export function consistencyFindingsText(pairs) {
  const list = Array.isArray(pairs) ? pairs : [];
  if (!list.length) return "";
  return list.map((pair) => {
    const judgement = pairKind(pair) === "judgement";
    const label = judgement ? "Mixed message" : "Consistency issue";
    const names = [pair?.leftName, pair?.rightName].filter((name) => typeof name === "string" && name.trim()).join(" and ");
    const where = names ? ` ${names}.` : "";
    return `${label} ${pair.id}:${where} ${pair.note}`;
  }).join("\n");
}

/**
 * The last non-empty line must be only true or only false.
 * Anything else is not a verdict.
 */
export function verifierVerdict(text) {
  const lines = String(text || "").split(/\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "";
  const last = lines[lines.length - 1].replace(/^[*_>\s]+/, "").replace(/[.*_]+$/g, "").trim();
  if (/^true$/i.test(last)) return "true";
  if (/^false$/i.test(last)) return "false";
  return "";
}

export function isNamePair(pair) {
  return pair?.subject === "name";
}

function lineById(lines, id) {
  return (Array.isArray(lines) ? lines : []).find((line) => line?.id === id) || null;
}

function namesIn(text) {
  return String(text || "").match(/\b[\p{Lu}][\p{L}0-9'’]*(?:\s+[\p{Lu}][\p{L}0-9'’]*)*\b/gu) || [];
}

function onlyRepeatsName(lineText, otherText) {
  const line = norm(lineText);
  const other = norm(otherText);
  if (!line || !other) return false;
  if (/\d/.test(line)) return false;
  const candidates = [];
  const names = namesIn(line);
  if (names.length === 1) candidates.push(names[0]);
  const parts = line.replace(/[^\p{L}\p{N}\s]+/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const restNames = namesIn(parts.slice(1).join(" "));
    if (restNames.length === 1) candidates.push(restNames[0]);
  }
  for (const name of candidates) {
    if (!contains(other, name)) continue;
    const remainder = line.replace(name, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const words = remainder ? remainder.split(/\s+/).filter(Boolean) : [];
    if (words.length <= 3) return true;
  }
  return false;
}

/**
 * B762. A line that only repeats a name already in the other line is a
 * signature, salutation, or close, not an inconsistency. Two different names
 * for the same entity still pair.
 */
export function pairRepeatsSameName(pair, lines) {
  const left = lineById(lines, pair?.leftId);
  const right = lineById(lines, pair?.rightId);
  const leftText = left?.text || pair?.leftQuote || "";
  const rightText = right?.text || pair?.rightQuote || "";
  return onlyRepeatsName(leftText, rightText) || onlyRepeatsName(rightText, leftText);
}

export function verifyQuestionFor(pair) {
  return isNamePair(pair) ? CONSISTENCY_NAME_VERIFY_QUESTION : CONSISTENCY_VERIFY_QUESTION;
}

export function verifyUserPayload(lines, pair) {
  const list = Array.isArray(lines) ? lines : [];
  const byId = new Map(list.map((line) => [line.id, line]));
  const left = byId.get(pair?.leftId);
  const right = byId.get(pair?.rightId);
  const numbered = list.map((line) => `${line.id}. ${line.text}`).join("\n\n");
  return `${numbered}\n\nThe two lines:\n${left?.id || pair?.leftId}. ${left?.text || ""}\n${right?.id || pair?.rightId}. ${right?.text || ""}\n\n${verifyQuestionFor(pair)}`;
}

function userPayload(lines, passagesById) {
  return (Array.isArray(lines) ? lines : []).map((line) => {
    const passage = typeof passagesById?.[line.id] === "string" ? passagesById[line.id].trim() : "";
    const cited = passage ? `\nCited passage: ${passage}` : "";
    return `${line.id}. ${line.text}${cited}`;
  }).join("\n\n");
}

function emptyCall() {
  return { costUsd: 0, ms: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
}

function linePairKey(pair) {
  return [pair?.leftId, pair?.rightId].sort().join("|");
}

/** Union of two find results. The same two lines keep the first pair. */
function unionProposed(first, second) {
  const ok = [first, second].filter((bound) => bound && bound.status === "reviewed");
  const dropped = [...(first?.dropped || []), ...(second?.dropped || [])];
  if (!ok.length) {
    return {
      status: "not_reviewed",
      reason: second?.reason || first?.reason || "pairs_missing",
      pairs: [],
      dropped,
    };
  }
  const seen = new Set();
  const pairs = [];
  for (const bound of [first, second]) {
    if (bound?.status !== "reviewed") continue;
    for (const pair of bound.pairs || []) {
      const key = linePairKey(pair);
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ ...pair, id: `c${pairs.length + 1}` });
    }
  }
  return { status: "reviewed", reason: "", pairs, dropped };
}

function addCall(total, row) {
  return {
    costUsd: total.costUsd + (Number(row?.costUsd) || 0),
    ms: total.ms + (Number(row?.ms) || 0),
    inputTokens: total.inputTokens + (Number(row?.inputTokens) || 0),
    outputTokens: total.outputTokens + (Number(row?.outputTokens) || 0),
    cachedInputTokens: total.cachedInputTokens + (Number(row?.cachedInputTokens) || 0),
  };
}

/**
 * One model call. complete is a test stub. A missing draft is not_reviewed.
 */
export async function runConsistencyReview({ lines, passagesById, traceId, complete } = {}) {
  const list = Array.isArray(lines) ? lines : [];
  const base = {
    lines: list,
    pairs: [],
    dropped: [],
    count: null,
    call: emptyCall(),
  };
  if (list.length < 2) {
    warn("fewer than two lines; not_reviewed");
    return { ...base, status: "not_reviewed", reason: "too_few_lines", clean: false };
  }
  const modelConfig = STAGE_MODELS[CONSISTENCY_MODEL_KEY];
  if (!modelConfig?.model) {
    warn("model pin is missing; not_reviewed");
    return { ...base, status: "not_reviewed", reason: "model_missing", clean: false };
  }
  if (!complete && !hasProviderApiKey(modelConfig.provider)) {
    warn("provider key is missing; not_reviewed");
    return { ...base, status: "not_reviewed", reason: "missing_api_key", clean: false };
  }
  const messages = [
    { role: "system", content: CONSISTENCY_INSTRUCTION },
    { role: "user", content: userPayload(list, passagesById || {}) },
  ];
  const findOnce = async (spanName) => {
    const started = Date.now();
    let text = "";
    let usage = null;
    try {
      if (complete) {
        text = await complete(messages);
      } else {
        const completion = await callLLM({
          ...llmArgsForStage(CONSISTENCY_MODEL_KEY),
          temperature: 0,
          responseFormat: "json",
          messages,
          traceId,
          traceName: "qc-run",
          spanName,
          metadata: { stage: "consistency-review" },
        });
        text = typeof completion?.text === "string" ? completion.text : "";
        usage = completion?.usage || null;
      }
    } catch (err) {
      warn(`call failed: ${err?.message || String(err)}`);
      return {
        failed: true,
        bound: { status: "not_reviewed", reason: "call_failed", pairs: [], dropped: [] },
        call: { ...emptyCall(), ms: Date.now() - started },
      };
    }
    return {
      failed: false,
      bound: bindConsistencyPairs(text, list, passagesById || {}),
      call: {
        costUsd: usage ? calculateLlmCostUsd(modelConfig.provider, modelConfig.model, usage) : 0,
        ms: Date.now() - started,
        inputTokens: Number(usage?.inputTokens) || 0,
        outputTokens: Number(usage?.outputTokens) || 0,
        cachedInputTokens: Number(usage?.cachedInputTokens) || 0,
      },
    };
  };
  const firstFind = await findOnce("consistency-review");
  const secondFind = await findOnce("consistency-review-recall");
  const bound = unionProposed(firstFind.bound, secondFind.bound);
  const findCall = addCall(firstFind.call, secondFind.call);
  const addedCostUsd = Number(secondFind.call?.costUsd) || 0;
  const verifyModel = STAGE_MODELS["constructive-feedback"];
  const emptyVerify = { costUsd: 0, ms: 0, calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, rows: [] };
  const finish = ({ status, reason, pairs, dropped, verify, clean }) => {
    const counts = countPairsByKind(pairs);
    return {
      status,
      reason: reason || "",
      lines: list,
      pairs,
      dropped,
      count: status === "reviewed" ? counts.fact : null,
      judgementCount: status === "reviewed" ? counts.judgement : null,
      clean: clean === true,
      call: findCall,
      findCalls: 2,
      addedCostUsd,
      verify: verify || emptyVerify,
    };
  };
  if (firstFind.failed && secondFind.failed) {
    return finish({
      status: "not_reviewed",
      reason: "call_failed",
      pairs: [],
      dropped: bound.dropped,
      clean: false,
    });
  }
  if (bound.status !== "reviewed") {
    return finish({
      status: "not_reviewed",
      reason: bound.reason || "pairs_missing",
      pairs: [],
      dropped: bound.dropped,
      clean: false,
    });
  }
  if (!bound.pairs.length) {
    return finish({
      status: "reviewed",
      pairs: [],
      dropped: bound.dropped,
      clean: true,
    });
  }
  const signatureDropped = bound.dropped.slice();
  const pending = [];
  for (const pair of bound.pairs) {
    if (pairRepeatsSameName(pair, list)) {
      warn(`dropped pair ${pair.id}: a line only repeats a name already in the other line`);
      signatureDropped.push({ id: pair.id, reason: "repeats_same_name" });
      continue;
    }
    pending.push(pair);
  }
  if (!pending.length) {
    return finish({
      status: "reviewed",
      pairs: [],
      dropped: signatureDropped,
      clean: true,
    });
  }
  if (verifyModel?.model !== "claude-opus-4-7" || verifyModel?.provider !== "anthropic") {
    warn("verifier model pin is not claude-opus-4-7; not_reviewed");
    return finish({
      status: "not_reviewed",
      reason: "verifier_model_missing",
      pairs: [],
      dropped: bound.dropped,
      clean: false,
    });
  }
  if (!complete && !hasProviderApiKey(verifyModel.provider)) {
    warn("verifier key is missing; not_reviewed");
    return finish({
      status: "not_reviewed",
      reason: "missing_api_key",
      pairs: [],
      dropped: bound.dropped,
      clean: false,
    });
  }
  const kept = [];
  const dropped = signatureDropped.slice();
  const rows = [];
  let verifyCost = 0;
  let verifyMs = 0;
  let verifyInput = 0;
  let verifyOutput = 0;
  let verifyCached = 0;
  for (const pair of pending) {
    const verifyMessages = [{ role: "user", content: verifyUserPayload(list, pair) }];
    const verifyStarted = Date.now();
    let answer = "";
    let verifyUsage = null;
    try {
      if (complete) {
        answer = await complete(verifyMessages);
      } else {
        const completion = await callLLM({
          provider: verifyModel.provider,
          model: verifyModel.model,
          temperature: null,
          messages: verifyMessages,
          traceId,
          traceName: "qc-run",
          spanName: "consistency-verify",
          metadata: { stage: "consistency-verify" },
        });
        answer = typeof completion?.text === "string" ? completion.text : "";
        verifyUsage = completion?.usage || null;
      }
    } catch (err) {
      warn(`verifier call failed: ${err?.message || String(err)}`);
      return finish({
        status: "not_reviewed",
        reason: "verifier_failed",
        pairs: [],
        dropped,
        clean: false,
        verify: {
          costUsd: verifyCost,
          ms: verifyMs + (Date.now() - verifyStarted),
          calls: rows.length,
          inputTokens: verifyInput,
          outputTokens: verifyOutput,
          cachedInputTokens: verifyCached,
          rows,
        },
      });
    }
    const elapsed = Date.now() - verifyStarted;
    const rowCost = verifyUsage ? calculateLlmCostUsd(verifyModel.provider, verifyModel.model, verifyUsage) : 0;
    verifyCost += rowCost;
    verifyMs += elapsed;
    verifyInput += Number(verifyUsage?.inputTokens) || 0;
    verifyOutput += Number(verifyUsage?.outputTokens) || 0;
    verifyCached += Number(verifyUsage?.cachedInputTokens) || 0;
    const verdict = verifierVerdict(answer);
    const namePair = isNamePair(pair);
    rows.push({
      id: pair.id,
      subject: namePair ? "name" : "",
      question: namePair ? "name" : "contradiction",
      leftQuote: pair.leftQuote,
      rightQuote: pair.rightQuote,
      verdict: verdict || "malformed",
      reason: String(answer || "").trim(),
      costUsd: rowCost,
      ms: elapsed,
    });
    if (verdict !== "true" && verdict !== "false") {
      warn(`verifier last line was not true or false on ${pair.id}; consistency not reviewed`);
      dropped.push({ id: pair.id, reason: "verifier_malformed" });
      return finish({
        status: "not_reviewed",
        reason: "verifier_malformed",
        pairs: [],
        dropped,
        clean: false,
        verify: {
          costUsd: verifyCost,
          ms: verifyMs,
          calls: rows.length,
          inputTokens: verifyInput,
          outputTokens: verifyOutput,
          cachedInputTokens: verifyCached,
          rows,
        },
      });
    }
    const drop = namePair ? verdict === "false" : verdict === "true";
    if (drop) {
      const reason = namePair ? "verifier_different_entities" : "verifier_both_true";
      warn(`dropped pair ${pair.id}: ${namePair ? "the two names are not the same entity" : "both lines can be true"}`);
      dropped.push({ id: pair.id, reason });
      continue;
    }
    kept.push(pair);
  }
  return finish({
    status: "reviewed",
    pairs: kept,
    dropped,
    clean: kept.length === 0,
    verify: {
      costUsd: verifyCost,
      ms: verifyMs,
      calls: rows.length,
      inputTokens: verifyInput,
      outputTokens: verifyOutput,
      cachedInputTokens: verifyCached,
      rows,
    },
  });
}
