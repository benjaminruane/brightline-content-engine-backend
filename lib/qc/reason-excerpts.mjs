/**
 * B651. Display only. The reason is already sealed.
 * A card's excerpts are the passages its reason relies on.
 * Caller: applyExitGateToResponse, after the exit gate and the review summary.
 */
import { sentenceList } from "../text/sentences.mjs";
import { sourceLetter } from "../export/source-letter.mjs";

const MONTH = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec";

const MONTHS = {
  jan: "january", january: "january",
  feb: "february", february: "february",
  mar: "march", march: "march",
  apr: "april", april: "april",
  may: "may",
  jun: "june", june: "june",
  jul: "july", july: "july",
  aug: "august", august: "august",
  sep: "september", sept: "september", september: "september",
  oct: "october", october: "october",
  nov: "november", november: "november",
  dec: "december", december: "december",
};

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function canon(token) {
  return clean(token).toLowerCase().replace(
    /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/g,
    (month) => MONTHS[month],
  );
}

function consume(source, consumed, match) {
  for (let i = match.index; i < match.index + match[0].length; i += 1) consumed[i] = true;
}

/** Dates, money, percents, and standalone figures. A bare year is not a figure. */
export function figuresIn(text) {
  const source = String(text || "");
  const consumed = new Array(source.length).fill(false);
  const found = [];
  const fullDate = new RegExp(`\\d{1,2}\\s+(?:${MONTH})\\s+\\d{4}`, "gi");
  const dayMonth = new RegExp(`\\d{1,2}\\s+(?:${MONTH})\\b`, "gi");
  const money = /(?:GBP|EUR|USD|£|€|\$)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|m|bn))?/gi;
  const percent = /\d+(?:\.\d+)?\s*%/g;
  const integer = /\d{2,}/g;
  const take = (re) => {
    for (const match of source.matchAll(re)) {
      consume(source, consumed, match);
      const token = canon(match[0]);
      if (token) found.push(token);
    }
  };
  take(fullDate);
  for (const match of source.matchAll(dayMonth)) consume(source, consumed, match);
  take(money);
  take(percent);
  for (const match of source.matchAll(integer)) {
    const start = match.index;
    const end = start + match[0].length;
    if (consumed.slice(start, end).some(Boolean)) continue;
    if (/^(?:19|20)\d{2}$/.test(match[0])) continue;
    consume(source, consumed, match);
    found.push(match[0]);
  }
  return found;
}

function isTableRow(text) {
  const line = clean(text);
  if (!line || /[.!?]/.test(line)) return false;
  if (line.includes("|")) return true;
  return figuresIn(line).length >= 2;
}

function sourceList(sources) {
  return Array.isArray(sources) ? sources : [];
}

function sourceAt(sources, refId) {
  const id = Number(refId);
  if (!Number.isInteger(id) || id < 0) {
    console.warn("[reason-excerpts] sourceRefId is missing");
    return null;
  }
  const list = sourceList(sources);
  const named = list.find((source) => Number(source?.index) === id);
  if (named) return named;
  if (list[id]) return list[id];
  console.warn("[reason-excerpts] source is missing", { sourceRefId: id });
  return null;
}

function passageInSource(source, passage) {
  const hay = clean(source?.text || source?.content || "");
  const needle = clean(passage);
  if (!needle || !hay) return false;
  return hay.includes(needle);
}

function sourceLabel(source) {
  return clean(source?.displayName) || clean(source?.label) || "";
}

function rowFor(source, refId, passage) {
  const text = clean(passage);
  if (!text || !source || !passageInSource(source, text)) {
    console.warn("[reason-excerpts] passage is not in the labelled document", { sourceRefId: refId });
    return null;
  }
  const id = Number.isInteger(Number(source.index)) ? Number(source.index) : Number(refId);
  return {
    sourceRefId: id,
    letter: sourceLetter(id),
    sourceLabel: sourceLabel(source),
    passage: text,
  };
}

function usableSpans(card) {
  const spans = Array.isArray(card?.supportSpans) ? card.supportSpans : [];
  return spans.filter((span) => clean(span?.passage));
}

function dedupe(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const key = `${row.sourceRefId}:${clean(row.passage).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out.sort((a, b) => a.sourceRefId - b.sourceRefId);
}

/**
 * Spans the reason relies on.
 * A span qualifies when it contains a figure or date the reason contains.
 * A span that also carries a figure the reason never uses is kept only when
 * it holds a reason figure that no cleaner span already holds.
 * With no figure in the reason, the spans are the confirming matches.
 */
function spansForReason(card) {
  const spans = usableSpans(card);
  if (!spans.length) return [];
  const reasonFigs = new Set(figuresIn(card?.shownReason || ""));
  if (!reasonFigs.size) {
    const refs = new Set((Array.isArray(card?.supportRefIds) ? card.supportRefIds : []).map(Number));
    const named = refs.size ? spans.filter((span) => refs.has(Number(span.sourceRefId))) : [];
    return named.length ? named : spans;
  }
  const detail = spans.map((span) => {
    const figs = figuresIn(span.passage);
    return {
      span,
      hits: figs.filter((fig) => reasonFigs.has(fig)),
      extras: figs.filter((fig) => !reasonFigs.has(fig)),
    };
  }).filter((row) => row.hits.length);
  if (!detail.length) {
    const refs = new Set((Array.isArray(card?.supportRefIds) ? card.supportRefIds : []).map(Number));
    const named = spans.filter((span) => refs.has(Number(span.sourceRefId)));
    return named.length ? named : (spans.length === 1 ? spans : []);
  }
  const clean = detail.filter((row) => row.extras.length === 0);
  const covered = new Set(clean.flatMap((row) => row.hits));
  const kept = detail.filter((row) => row.extras.length === 0 || row.hits.some((fig) => !covered.has(fig)));
  return kept.map((row) => row.span);
}

function currentExcerpt(card) {
  const raw = card?.primaryExcerpt;
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object") return raw.passage || raw.text || "";
  return card?.primaryExcerptText || "";
}

function citedSource(card, sources, excerpt) {
  const list = sourceList(sources);
  const title = clean(card?.primaryRefTitle);
  if (title) {
    const named = list.find((source) => sourceLabel(source) === title);
    if (named) return named;
  }
  const needle = clean(excerpt).slice(0, 80);
  if (needle.length >= 24) {
    const hits = list.filter((source) => clean(source?.text || source?.content || "").includes(needle));
    if (hits.length === 1) return hits[0];
  }
  if (list.length === 1) return list[0];
  console.warn("[reason-excerpts] cited document is missing", { index: card?.index });
  return null;
}

/** Today's excerpt, cut to the sentence the reason uses, from the cited document only. */
function excerptWithoutSpan(card, sources) {
  const excerpt = currentExcerpt(card);
  const source = citedSource(card, sources, excerpt);
  if (!source || !clean(excerpt)) return [];
  const body = clean(excerpt);
  let text = body;
  if (!isTableRow(body)) {
    const sentences = sentenceList(body).map(clean).filter(Boolean);
    const figs = figuresIn(card?.shownReason || "");
    if (sentences.length > 1 && figs.length) {
      const hit = sentences.filter((sentence) => figs.some((fig) => sentence.toLowerCase().includes(fig)));
      text = hit.length ? hit.join(" ") : sentences[0];
    } else if (sentences.length > 1) {
      text = sentences[0];
    }
  }
  const refId = Number.isInteger(Number(source.index)) ? Number(source.index) : sourceList(sources).indexOf(source);
  const row = rowFor(source, refId, text);
  return row ? [row] : [];
}

export function excerptsForReason(card, sources) {
  if (!card || typeof card !== "object") return [];
  const spans = spansForReason(card);
  if (!spans.length) return excerptWithoutSpan(card, sources);
  const rows = [];
  for (const span of spans) {
    const source = sourceAt(sources, span.sourceRefId);
    const row = rowFor(source, span.sourceRefId, span.passage);
    if (row) rows.push(row);
  }
  return dedupe(rows);
}

export function attachReasonExcerpts(card, sources) {
  if (!card || typeof card !== "object") return card;
  if (card.excerptAbsent === true) return card;
  const rows = excerptsForReason(card, sources);
  if (!rows.length) return card;
  const first = rows[0];
  return {
    ...card,
    reasonExcerpts: rows,
    primaryExcerpt: first.passage,
    primaryExcerptText: first.passage,
    primaryExcerptParts: [],
    primaryRefTitle: first.sourceLabel || card.primaryRefTitle,
  };
}
