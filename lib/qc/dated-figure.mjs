/**
 * B683. A form check, not a meaning judgement.
 * When the draft's figure appears in the source with a date, and the source
 * also gives a different figure for the same metric on another date, the card
 * is not a conflict. The later figure and its date are named once per draft.
 * A projection and a prior-period comparison are not a second current reading.
 */

const MONTHS = Object.freeze({
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
});

const MONTH = "January|February|March|April|May|June|July|August|September|October|November|December";
const MONEY = /(?:\b(EUR|USD|GBP)\b|[€$£])\s*(\d{1,3}(?:[ ,']\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(million|billion|m|bn)\b/gi;

const METRICS = Object.freeze([
  ["arr", /\b(?:ARR|annual recurring revenue)\b/gi],
  ["ebitda", /\bEBITDA\b/gi],
  ["revenue", /\brevenue\b/gi],
  ["headcount", /\b(?:headcount|employees)\b/gi],
]);

function clean(text) {
  return typeof text === "string" ? text : "";
}

function monthIndex(name) {
  return MONTHS[String(name || "").toLowerCase()] || 0;
}

function unitOf(raw) {
  const token = String(raw || "").toLowerCase();
  if (token === "m" || token === "million") return "million";
  if (token === "bn" || token === "billion") return "billion";
  return token;
}

function currencyOf(raw) {
  if (raw === "€") return "EUR";
  if (raw === "$") return "USD";
  if (raw === "£") return "GBP";
  return String(raw || "").toUpperCase();
}

function amountNumber(raw) {
  const num = Number(String(raw || "").replace(/[ ,']/g, ""));
  return Number.isFinite(num) ? num : null;
}

function dateRecord(year, month, day, precision, label) {
  return {
    y: year,
    m: month,
    d: day,
    precision,
    label,
    key: `${year}-${month}-${precision === "day" ? day : 0}`,
  };
}

function namedMonth(year, monthName, day, precision, label) {
  const month = monthIndex(monthName);
  const y = Number(year);
  if (!month || !y) return null;
  return dateRecord(y, month, day || 0, precision, label);
}

/** Later date is positive. Equal dates are 0. */
export function compareDatedReadings(a, b) {
  if (a.y !== b.y) return a.y > b.y ? 1 : -1;
  if (a.m !== b.m) return a.m > b.m ? 1 : -1;
  const da = a.precision === "month" ? 0 : a.d;
  const db = b.precision === "month" ? 0 : b.d;
  if (da !== db) return da > db ? 1 : -1;
  return 0;
}

function documentDate(sourceText) {
  // The exit gate stores source text with newlines collapsed, so Date: is not always at a line start.
  const match = clean(sourceText).match(
    new RegExp(`(?:^|\\n|\\s)Date:\\s*(\\d{1,2})\\s+(${MONTH})\\s+(\\d{4})`, "i"),
  );
  if (!match) return null;
  const label = `${Number(match[1])} ${match[2]} ${match[3]}`;
  return namedMonth(match[3], match[2], Number(match[1]), "day", label);
}

function sentenceAt(text, index) {
  let start = index;
  while (start > 0) {
    const prev = text[start - 1];
    if (prev === "\n" || prev === "!" || prev === "?") break;
    if (prev === "." && !( /\d/.test(text[start - 2] || "") && /\d/.test(text[start] || "") )) break;
    start -= 1;
  }
  let end = index;
  while (end < text.length) {
    const ch = text[end];
    if (ch === "\n" || ch === "!" || ch === "?") break;
    if (ch === "." && !( /\d/.test(text[end - 1] || "") && /\d/.test(text[end + 1] || "") )) break;
    end += 1;
  }
  return { start, end, text: text.slice(start, end) };
}

function occupied(spans, start, end) {
  return spans.some((span) => start < span.end && end > span.start);
}

function anchorsIn(sentence, origin, docDate) {
  const anchors = [];
  const taken = [];
  const add = (start, end, date) => {
    if (!date || occupied(taken, start, end)) return;
    taken.push({ start, end });
    anchors.push({ start: origin + start, end: origin + end, date });
  };
  const asOf = new RegExp(`\\b(?:as of|as at|dated)\\s+(?:(\\d{1,2})\\s+)?(${MONTH})\\s+(\\d{4})\\b`, "gi");
  const endOf = new RegExp(`\\b(?:the\\s+)?end of\\s+(${MONTH})\\s+(\\d{4})\\b`, "gi");
  const dayMonth = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH})\\s+(\\d{4})\\b`, "gi");
  const monthYear = new RegExp(`\\b(${MONTH})\\s+(\\d{4})\\b`, "gi");
  for (const match of sentence.matchAll(asOf)) {
    const day = match[1] ? Number(match[1]) : 0;
    const label = match[1]
      ? `${Number(match[1])} ${match[2]} ${match[3]}`
      : `${match[2]} ${match[3]}`;
    add(match.index, match.index + match[0].length, namedMonth(match[3], match[2], day, match[1] ? "day" : "month", label));
  }
  for (const match of sentence.matchAll(endOf)) {
    const label = `end of ${match[1]} ${match[2]}`;
    add(match.index, match.index + match[0].length, namedMonth(match[2], match[1], 0, "month", label));
  }
  for (const match of sentence.matchAll(dayMonth)) {
    const label = `${Number(match[1])} ${match[2]} ${match[3]}`;
    add(match.index, match.index + match[0].length, namedMonth(match[3], match[2], Number(match[1]), "day", label));
  }
  for (const match of sentence.matchAll(monthYear)) {
    add(match.index, match.index + match[0].length, namedMonth(match[2], match[1], 0, "month", `${match[1]} ${match[2]}`));
  }
  if (docDate) {
    const today = /\b(?:today|currently)\b/gi;
    for (const match of sentence.matchAll(today)) {
      add(match.index, match.index + match[0].length, docDate);
    }
  }
  return anchors;
}

function nearestAnchor(anchors, index) {
  let best = null;
  let bestDist = Infinity;
  for (const anchor of anchors) {
    const dist = index < anchor.start ? anchor.start - index : index > anchor.end ? index - anchor.end : 0;
    if (dist < bestDist) {
      best = anchor;
      bestDist = dist;
    }
  }
  if (!best || bestDist > 48) return null;
  return best;
}

function skipped(sentence, localIndex, length) {
  const before = sentence.slice(Math.max(0, localIndex - 48), localIndex);
  if (/\b(?:up from|down from|versus|vs\.?|compared with|compared to)\s*$/i.test(before)) return true;
  if (/\b(?:to approximately|to about|to around|to roughly)\s*$/i.test(before)) return true;
  const after = sentence.slice(localIndex + length, localIndex + length + 48);
  if (/^\s*(?:two years prior|the prior year|a year earlier|a year ago|previously)\b/i.test(after)) return true;
  if (/\bby 20\d{2}\b/i.test(after)) return true;
  return false;
}

function metricAt(sentence, localIndex) {
  let best = null;
  let bestDist = Infinity;
  let bestRank = Infinity;
  METRICS.forEach(([key, pattern], rank) => {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    const re = new RegExp(pattern.source, flags);
    for (const match of sentence.matchAll(re)) {
      const end = match.index + match[0].length;
      const dist = localIndex >= end ? localIndex - end : match.index - localIndex;
      const abs = Math.abs(dist);
      if (abs < bestDist || (abs === bestDist && rank < bestRank)) {
        best = key;
        bestDist = abs;
        bestRank = rank;
      }
    }
  });
  return best;
}

function readingsIn(text, { requireDate, docDate }) {
  const body = clean(text);
  const out = [];
  for (const match of body.matchAll(MONEY)) {
    const sentence = sentenceAt(body, match.index);
    const local = match.index - sentence.start;
    if (skipped(sentence.text, local, match[0].length)) continue;
    const number = amountNumber(match[2]);
    const unit = unitOf(match[3]);
    const currency = currencyOf(match[1] || match[0][0]);
    if (number == null || !unit || !currency) continue;
    const metric = metricAt(sentence.text, local);
    if (!metric) continue;
    const anchor = requireDate
      ? nearestAnchor(anchorsIn(sentence.text, sentence.start, docDate), match.index)
      : null;
    if (requireDate && !anchor) continue;
    const surface = `${currency} ${match[2].replace(/[ ,']/g, "")} ${unit}`;
    out.push({
      metric,
      currency,
      number,
      unit,
      amountKey: `${currency}|${number}|${unit}`,
      surface,
      date: anchor ? anchor.date : null,
    });
  }
  return out;
}

function asOfPhrase(label) {
  if (/^end of /i.test(label)) return `as of the ${label}`;
  return `as of ${label}`;
}

/**
 * The later dated reading, when the draft's figure is itself a dated reading
 * and another amount of the same metric sits on a different date.
 * B707 R5. This check only clears or softens a problem the judge already
 * raised. It may use figures in the cited passage and figures the judge
 * named in the reason for this sentence. It does not use a figure that
 * appears only elsewhere in the source. The memo's Date line is how the
 * word "today" gets a calendar day. It is not a second figure.
 * When no passage is passed, the whole source is searched, as before.
 * Null when this is not that pair.
 */
export function laterDatedFigure(statement, sourceText, citedPassage, judgeReason) {
  const scoped = citedPassage !== undefined;
  const source = scoped
    ? [clean(citedPassage), clean(judgeReason)].filter(Boolean).join("\n")
    : clean(sourceText);
  const draft = clean(statement);
  if (!source || !draft) return null;
  const docDate = documentDate(scoped ? clean(sourceText) : source);
  const dated = readingsIn(source, { requireDate: true, docDate });
  const draftFigs = readingsIn(draft, { requireDate: false, docDate: null });
  if (dated.length < 2 || !draftFigs.length) return null;
  for (const fig of draftFigs) {
    const hit = dated.find((row) => row.amountKey === fig.amountKey && row.metric === fig.metric);
    if (!hit) continue;
    const family = dated.filter((row) => row.metric === hit.metric);
    const amounts = new Set(family.map((row) => row.amountKey));
    const dates = new Set(family.map((row) => row.date.key));
    if (amounts.size < 2 || dates.size < 2) continue;
    const later = family.reduce((best, row) => (compareDatedReadings(row.date, best.date) > 0 ? row : best));
    const earlierRows = family.filter((row) => (
      row.amountKey !== later.amountKey && compareDatedReadings(row.date, later.date) < 0
    ));
    if (!earlierRows.length) continue;
    const earlier = earlierRows.reduce((best, row) => (compareDatedReadings(row.date, best.date) < 0 ? row : best));
    const draftUsesLatest = hit.amountKey === later.amountKey
      && compareDatedReadings(hit.date, later.date) === 0;
    return {
      metric: later.metric,
      draftUsesLatest,
      laterSurface: later.surface,
      laterDate: later.date.label,
      earlierSurface: earlier.surface,
      earlierDate: earlier.date.label,
      draftSurface: hit.surface,
      draftDate: hit.date.label,
      key: `${later.metric}|${later.surface}|${later.date.label}`,
    };
  }
  return null;
}

export function datedFigureSentence(hit) {
  if (!hit?.laterSurface || !hit?.laterDate) return "";
  return `The later figure in the source is ${hit.laterSurface} ${asOfPhrase(hit.laterDate)}.`;
}

/** The draft already uses the latest dated figure. The card states that and stays green. */
export function latestDatedFigureSentence(hit) {
  if (!hit?.laterSurface || !hit?.laterDate) return "";
  return `The sentence uses the later figure in the source, ${hit.laterSurface} ${asOfPhrase(hit.laterDate)}.`;
}
