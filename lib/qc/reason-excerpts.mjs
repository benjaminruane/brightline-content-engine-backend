/**
 * B651. Display only. The reason is already sealed.
 * A card's excerpts are the passages its reason relies on.
 * Caller: applyExitGateToResponse, after the exit gate and the review summary.
 */
import { sentenceList } from "../text/sentences.mjs";
import { sourceLetter } from "../export/source-letter.mjs";
import { sourcesSilent } from "./quote-bears.mjs";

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
  for (const match of source.matchAll(/\d+(?:\.\d+)?\s+percent\b/gi)) {
    consume(source, consumed, match);
    const num = match[0].match(/\d+(?:\.\d+)?/);
    if (num) found.push(`${num[0]}%`);
  }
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
  return out;
}

function passageUnits(source) {
  const text = String(source?.text || source?.content || "");
  const units = [];
  let searchFrom = 0;
  for (const raw of text.split("\n")) {
    const line = clean(raw);
    if (!line) continue;
    const at = text.indexOf(raw, searchFrom);
    const pos = at >= 0 ? at : searchFrom;
    searchFrom = pos + Math.max(raw.length, 1);
    const sentences = sentenceList(line).map(clean).filter(Boolean);
    if (sentences.length > 1 && !isTableRow(line)) {
      let cursor = pos;
      for (const sentence of sentences) {
        const found = text.indexOf(sentence, cursor);
        units.push({ text: sentence, position: found >= 0 ? found : cursor });
        if (found >= 0) cursor = found + sentence.length;
      }
    } else {
      units.push({ text: line, position: pos });
    }
  }
  return units;
}

function positionInSource(source, passage) {
  const text = String(source?.text || source?.content || "");
  const words = clean(passage).split(" ").filter(Boolean).slice(0, 8);
  if (!words.length || !text) return 0;
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const at = text.search(new RegExp(pattern));
  return at >= 0 ? at : 0;
}

/** Figures in the reason that also appear in a source, and in none of the passages. */
export function sourceFiguresMissingFromPassages(reason, sources, passages) {
  const inSource = new Set();
  for (const source of sourceList(sources)) {
    for (const fig of figuresIn(source?.text || source?.content || "")) inSource.add(fig);
  }
  const shown = new Set((Array.isArray(passages) ? passages : []).flatMap((row) => figuresIn(row?.passage || "")));
  const missing = [];
  const seen = new Set();
  for (const fig of figuresIn(reason)) {
    if (seen.has(fig) || !inSource.has(fig) || shown.has(fig)) {
      seen.add(fig);
      continue;
    }
    seen.add(fig);
    missing.push(fig);
  }
  return missing;
}

function lineForMissingFigure(sources, fig, reasonFigs, preferIds, shownRows) {
  const prefer = new Set(preferIds);
  const ranked = sourceList(sources).map((source, index) => {
    const id = Number.isInteger(Number(source?.index)) ? Number(source.index) : index;
    return { source, id };
  }).sort((a, b) => (prefer.has(a.id) ? 0 : 1) - (prefer.has(b.id) ? 0 : 1) || a.id - b.id);
  let best = null;
  for (const item of ranked) {
    const anchors = shownRows
      .filter((row) => row.sourceRefId === item.id)
      .map((row) => row.position)
      .filter((pos) => Number.isInteger(pos));
    let foundHere = false;
    for (const unit of passageUnits(item.source)) {
      const figs = figuresIn(unit.text);
      if (!figs.includes(fig)) continue;
      foundHere = true;
      const extras = figs.filter((token) => !reasonFigs.has(token)).length;
      const distance = anchors.length
        ? Math.min(...anchors.map((pos) => Math.abs(unit.position - pos)))
        : unit.position;
      const candidate = { source: item.source, refId: item.id, unit, extras, distance };
      if (!best || candidate.extras < best.extras || (candidate.extras === best.extras && candidate.distance < best.distance)) {
        best = candidate;
      }
    }
    if (foundHere && prefer.has(item.id)) break;
  }
  return best;
}

/**
 * The passage that shares a figure with the draft sentence comes first.
 * That is the side the sentence relies on or contradicts. The other side follows.
 */
function orderBySentence(rows, statement) {
  const sentenceFigs = new Set(figuresIn(statement || ""));
  return [...rows].sort((a, b) => {
    const aHit = figuresIn(a.passage).some((fig) => sentenceFigs.has(fig)) ? 0 : 1;
    const bHit = figuresIn(b.passage).some((fig) => sentenceFigs.has(fig)) ? 0 : 1;
    if (aHit !== bHit) return aHit - bHit;
    if (a.sourceRefId !== b.sourceRefId) return a.sourceRefId - b.sourceRefId;
    return (a.position || 0) - (b.position || 0);
  });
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

function readablePassage(value) {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return /[\p{L}\p{N}]/u.test(text) ? text : "";
}

function primaryCitedPassage(card) {
  return readablePassage(card?.primaryExcerptText)
    || readablePassage(typeof card?.primaryExcerpt === "string" ? card.primaryExcerpt : card?.primaryExcerpt?.passage)
    || "";
}

function reasonCitedPassage(card) {
  const rows = Array.isArray(card?.reasonExcerpts) ? card.reasonExcerpts : [];
  for (const row of rows) {
    const passage = readablePassage(row?.passage);
    if (passage) return passage;
  }
  return "";
}

function percentageArithmeticSet(card) {
  const branch = card?.setBy?.branch || card?.statementVerdict?.setBy?.branch || "";
  return branch === "percentageArithmetic";
}

/** B727. The passage the percentage check used, when that check set the card. */
export function percentageCheckPassage(card) {
  if (!percentageArithmeticSet(card)) return "";
  const quoted = readablePassage(card?.evidenceProposal?.quotedPassage)
    || readablePassage(card?.conflictProposal?.quotedPassage);
  if (quoted) return quoted;
  const quote = readablePassage(card?.sourceQuote);
  if (quote) return quote.replace(/\s*Also in the source \(line [^)]+\):\s*[\s\S]*$/i, "").trim();
  const spans = Array.isArray(card?.supportSpans) ? card.supportSpans : [];
  for (const span of spans) {
    const passage = readablePassage(typeof span === "string" ? span : span?.passage);
    if (passage) return passage;
  }
  return "";
}

/** B727. A real cited passage: primary, reason excerpts, or the percentage-check quote. */
export function displayCitedPassage(card) {
  if (!card || typeof card !== "object") return "";
  return reasonCitedPassage(card) || primaryCitedPassage(card) || percentageCheckPassage(card);
}

/**
 * B727. excerptAbsent is true only when the card carries no cited passage.
 * A percent-conflict card that used a cited line keeps that line.
 */
export function keepCitedExcerptConsistent(card) {
  if (!card || typeof card !== "object") return card;
  const passage = displayCitedPassage(card);
  if (!passage) return card;
  const primary = primaryCitedPassage(card) || passage;
  if (card.excerptAbsent !== true && primaryCitedPassage(card)) return card;
  return {
    ...card,
    excerptAbsent: false,
    primaryExcerpt: primary,
    primaryExcerptText: primary,
  };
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
  const rows = [];
  if (!spans.length) {
    rows.push(...excerptWithoutSpan(card, sources));
  } else {
    for (const span of spans) {
      const source = sourceAt(sources, span.sourceRefId);
      const row = rowFor(source, span.sourceRefId, span.passage);
      if (!row) continue;
      row.position = positionInSource(source, span.passage);
      rows.push(row);
    }
  }
  const reason = card?.shownReason || "";
  const reasonFigs = new Set(figuresIn(reason));
  const prefer = rows.map((row) => row.sourceRefId);
  for (const fig of sourceFiguresMissingFromPassages(reason, sources, rows)) {
    const found = lineForMissingFigure(sources, fig, reasonFigs, prefer, rows);
    if (!found) continue;
    const row = rowFor(found.source, found.refId, found.unit.text);
    if (!row) continue;
    if (rows.some((existing) => clean(existing.passage).toLowerCase() === clean(row.passage).toLowerCase() && existing.sourceRefId === row.sourceRefId)) continue;
    row.position = found.unit.position;
    rows.push(row);
    prefer.push(row.sourceRefId);
  }
  return orderBySentence(dedupe(rows), card?.statement || "");
}

function clearSilentQuotes(card) {
  return {
    ...card,
    reasonExcerpts: [],
    primaryExcerpt: "",
    primaryExcerptText: "",
    primaryExcerptParts: [],
    conflictExcerpt: null,
    excerptAbsent: true,
  };
}

export function attachReasonExcerpts(card, sources) {
  if (!card || typeof card !== "object") return card;
  if (sourcesSilent(card)) return clearSilentQuotes(card);
  const next = keepCitedExcerptConsistent(card);
  if (next.excerptAbsent === true) return next;
  card = next;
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
