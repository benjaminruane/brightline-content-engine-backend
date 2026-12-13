/**
 * B713. Consistency is its own review dimension.
 * One call over the whole draft. It never writes a card colour or label.
 * The model decides whether two lines are the same fact. Code links quotes
 * to the lines it was given, and drops a quote it cannot locate.
 */

import { callLLM, calculateLlmCostUsd, hasProviderApiKey } from "../observability.js";
import { STAGE_MODELS } from "./model-config.mjs";

export const CONSISTENCY_MODEL_KEY = "document-level-review";

export const CONSISTENCY_INSTRUCTION = `You are checking one draft for facts stated twice that cannot both be true.

A pair is two different lines that state the same fact, where both versions cannot be true at the same time. The fact is a figure, a count, a name, a date, or a period.

The same entity named two different ways is a pair, for example Haldor Wind in one line and Haldor Energy in another, when they are plainly the same company.

A difference of style is not a pair. An exact restatement is not a pair. The same figure at two different dates is not a pair.

Read every numbered line, including a headline and any line that is not a claim. You decide whether two lines are about the same fact. Return a pair only when both cannot be true together.

For each pair, quote an exact fragment from each line. Write one plain note that names both versions. For example: This says EUR 421 million; the first paragraph says EUR 412 million.

A cited passage may be given under a line. Set sourceSupports to the fragment the cited passage contains, and only when that fragment is in the cited passage. Leave sourceSupports as an empty string when the cited passages do not settle which version is right.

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
      "sourceSupports": ""
    }
  ]
}`;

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

function charOf(row, startName, endName) {
  const start = Number.isFinite(row?.[startName]) ? row[startName] : null;
  const end = Number.isFinite(row?.[endName]) ? row[endName] : null;
  return { charStart: start, charEnd: end };
}

/**
 * A title line has no sentence ending and is not a salutation.
 * The marker names it Headline. A salutation or other non-claim is a short quote.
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
 * Card numbers stay S1 to Sn on claim cards only.
 * A line with no card is Headline or a short quote, never an S number.
 */
export function linePublicName(line) {
  if (isHeadlineLine(line?.text)) return "Headline";
  if (Number.isInteger(line?.statementIndex) && line.statementIndex >= 0) {
    return `S${line.statementIndex + 1}`;
  }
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
    const note = plainNote(entry?.note);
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
    const key = [leftId, rightId].sort().join("|") + `|${norm(leftQuote)}|${norm(rightQuote)}`;
    if (seen.has(key)) {
      fail("the same pair was returned twice");
      continue;
    }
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
    };
    const support = typeof entry?.sourceSupports === "string" ? entry.sourceSupports.trim() : "";
    if (support) {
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
  if (n === 1) return "1 consistency issue";
  return `${n} consistency issues`;
}

export function consistencyNoteSentence(count) {
  const n = Number(count) || 0;
  if (n < 1) return "";
  if (n === 1) return "There is 1 consistency issue in the draft.";
  return `There are ${n} consistency issues in the draft.`;
}

/**
 * The reviewer's note names a consistency issue even when the model note
 * was withheld. A withheld note with no pairs is left withheld.
 */
export function applyConsistencyToNote(noteFields, pairs) {
  const fields = noteFields && typeof noteFields === "object" ? { ...noteFields } : {};
  const count = Array.isArray(pairs) ? pairs.length : 0;
  if (count < 1) return fields;
  if (fields.writerFeedbackStatus === "withheld") {
    console.warn("[consistency] reviewer's note was withheld; the consistency sentence is shown on its own");
    fields.writerFeedback = consistencyNoteSentence(count);
    fields.writerFeedbackStatus = "shown";
    return fields;
  }
  fields.writerFeedback = withConsistencySentence(fields.writerFeedback || "", count);
  return fields;
}

export function withConsistencySentence(note, count) {
  const sentence = consistencyNoteSentence(count);
  if (!sentence) return typeof note === "string" ? note : "";
  const body = typeof note === "string" ? note.trim() : "";
  if (/\bconsistency issue/.test(body)) return body;
  if (!body) return sentence;
  return `${body} ${sentence}`;
}

export function consistencyFindingsText(pairs) {
  const list = Array.isArray(pairs) ? pairs : [];
  if (!list.length) return "";
  return list.map((pair) => {
    const support = pair?.sourceSupports ? ` The source supports ${pair.sourceSupports}.` : "";
    return `Consistency issue ${pair.id}: ${pair.note}${support}`;
  }).join("\n");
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
    return { ...base, status: "not_reviewed", reason: "too_few_lines" };
  }
  const modelConfig = STAGE_MODELS[CONSISTENCY_MODEL_KEY];
  if (!modelConfig?.model) {
    warn("model pin is missing; not_reviewed");
    return { ...base, status: "not_reviewed", reason: "model_missing" };
  }
  if (!complete && !hasProviderApiKey(modelConfig.provider)) {
    warn("provider key is missing; not_reviewed");
    return { ...base, status: "not_reviewed", reason: "missing_api_key" };
  }
  const messages = [
    { role: "system", content: CONSISTENCY_INSTRUCTION },
    { role: "user", content: userPayload(list, passagesById || {}) },
  ];
  const started = Date.now();
  let text = "";
  let usage = null;
  try {
    if (complete) {
      text = await complete(messages);
    } else {
      const completion = await callLLM({
        provider: modelConfig.provider,
        model: modelConfig.model,
        temperature: 0,
        responseFormat: "json",
        messages,
        traceId,
        traceName: "qc-run",
        spanName: "consistency-review",
        metadata: { stage: "consistency-review" },
      });
      text = typeof completion?.text === "string" ? completion.text : "";
      usage = completion?.usage || null;
    }
  } catch (err) {
    warn(`call failed: ${err?.message || String(err)}`);
    return {
      ...base,
      status: "not_reviewed",
      reason: "call_failed",
      call: { ...emptyCall(), ms: Date.now() - started },
    };
  }
  const bound = bindConsistencyPairs(text, list, passagesById || {});
  const costUsd = usage ? calculateLlmCostUsd(modelConfig.provider, modelConfig.model, usage) : 0;
  return {
    status: bound.status,
    reason: bound.reason || "",
    lines: list,
    pairs: bound.pairs,
    dropped: bound.dropped,
    count: bound.status === "reviewed" ? bound.pairs.length : null,
    call: {
      costUsd,
      ms: Date.now() - started,
      inputTokens: Number(usage?.inputTokens) || 0,
      outputTokens: Number(usage?.outputTokens) || 0,
      cachedInputTokens: Number(usage?.cachedInputTokens) || 0,
    },
  };
}
