/**
 * B656. Past finals guide a new draft's structure and tone.
 * Selection, the prompt block, the leak check, and the note section are
 * deterministic. Suitability and the sense check are separate model passes.
 * Callers: api/generate.js, api/rewrite.js, api/past-finals.js.
 */

import { currentFinality } from "./text-status.mjs";
import { parseAsAtDate } from "./text-tags.mjs";
import { getEventTypeLabel } from "./event-type.js";
import { getOutputTypeLabel, normalizeOutputType } from "./output-intent.js";
import { countWords } from "./qc/token-estimate.mjs";

export const PAST_FINAL_WORD_CAP = 1500;
export const METHODOLOGY_SECTION_WORDS = 40;
const SELECT_LIMIT = 2;

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};

const NUMBER_WORD_PATTERN = Object.keys(NUMBER_WORDS).sort((left, right) => right.length - left.length).join("|");
const DATE_PATTERN = "(?:\\d{1,2}\\s+[A-Za-z]+\\s+(?:19|20)\\d{2}|[A-Za-z]+\\s+\\d{1,2},?\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2}-\\d{2}-\\d{2})";
const DATE_RE = new RegExp(DATE_PATTERN, "gi");
const MONTH_PHRASE_RE = new RegExp(`\\b(?:(?:in|on)\\s+)?(${MONTH_NAMES.join("|")})(?:\\s+((?:19|20)\\d{2}))?\\b`, "gi");
const YEAR_RE = /\b((?:19|20)\d{2})\b/g;
const FIGURE_RE = new RegExp(
  `\\b(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|${NUMBER_WORD_PATTERN})(?:\\s*(%|percent|per cent))?(?:\\s+([A-Za-z][A-Za-z-]{2,}))?`,
  "gi",
);
const NOUN_STOP = new Set(["and", "the", "at", "of", "under", "a", "to", "in", "on", "for", "with", "from", "by", "or", "as"]);
// AUTHOR-NAME-BLIND: a name in a past final that is not in today's sources is a leak, and the authoring organisation is one of those names. If the house name is not in today's sources, the writer should see it.
const NAME_RE = /\b([A-Z][a-z]+(?:\s+(?:[A-Z][a-z]+|[IVX]{2,4})){1,5})\b/g;
const NAME_STOP = new Set(["The", "This", "That", "These", "Those", "Final", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]);

export function pastFinalsRequested(body) {
  return Boolean(body) && Object.prototype.hasOwnProperty.call(body, "pastFinals");
}

export function choiceFromBody(body) {
  const raw = body?.pastFinals;
  if (!raw || typeof raw !== "object") return { mode: "default", reviewIds: [] };
  if (raw.mode === "none") return { mode: "none", reviewIds: [] };
  if (raw.mode === "chosen") {
    const reviewIds = (Array.isArray(raw.reviewIds) ? raw.reviewIds : [])
      .map((id) => (typeof id === "string" ? id.trim() : ""))
      .filter(Boolean)
      .slice(0, SELECT_LIMIT);
    return { mode: "chosen", reviewIds };
  }
  return { mode: "default", reviewIds: [] };
}

function sameName(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

function sharesInvestment(row, investments) {
  const wanted = (Array.isArray(investments) ? investments : []).map((name) => String(name || "").trim()).filter(Boolean);
  const have = Array.isArray(row?.investments) ? row.investments : [];
  return wanted.some((name) => have.some((item) => sameName(item, name)));
}

function timeOf(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asAtTime(row) {
  const parsed = parseAsAtDate(row?.asAt);
  if (!parsed) return null;
  return Date.UTC(parsed.year, parsed.month - 1, parsed.day);
}

function byRecent(left, right) {
  const leftAsAt = asAtTime(left);
  const rightAsAt = asAtTime(right);
  if (leftAsAt != null || rightAsAt != null) {
    if (leftAsAt == null) return 1;
    if (rightAsAt == null) return -1;
    if (rightAsAt !== leftAsAt) return rightAsAt - leftAsAt;
  }
  const leftMarked = timeOf(left?.markedAt);
  const rightMarked = timeOf(right?.markedAt);
  if (leftMarked == null && rightMarked == null) return String(left?.reviewId || "").localeCompare(String(right?.reviewId || ""));
  if (leftMarked == null) return 1;
  if (rightMarked == null) return -1;
  if (rightMarked !== leftMarked) return rightMarked - leftMarked;
  return String(left?.reviewId || "").localeCompare(String(right?.reviewId || ""));
}

/**
 * Finals only, never the text itself. Same investment and text type first.
 * If that set is empty, the same text type for any investment. At most two.
 * A red card is not a reason to leave a Final out.
 */
export function selectPastFinals({ candidates, selfId, textType, investments, outputType, limit = SELECT_LIMIT } = {}) {
  const rows = (Array.isArray(candidates) ? candidates : []).filter((row) => {
    if (!row || row.final !== true) return false;
    if (selfId && row.reviewId === selfId) return false;
    if (textType && row.textType !== textType) return false;
    return true;
  });
  const shared = rows.filter((row) => sharesInvestment(row, investments));
  const pool = shared.length ? shared : rows;
  const wanted = typeof outputType === "string" && outputType.trim() ? normalizeOutputType(outputType) : "";
  return pool.slice().sort((left, right) => {
    if (wanted) {
      const leftHit = left.outputType === wanted ? 0 : 1;
      const rightHit = right.outputType === wanted ? 0 : 1;
      if (leftHit !== rightHit) return leftHit - rightHit;
    }
    return byRecent(left, right);
  }).slice(0, limit);
}

export function resolveSelection(candidates, choice, { selfId, textType, investments, outputType } = {}) {
  const mode = choice?.mode === "none" || choice?.mode === "chosen" ? choice.mode : "default";
  if (mode === "none") return [];
  const finals = (Array.isArray(candidates) ? candidates : []).filter((row) => row?.final === true && row.reviewId !== selfId);
  if (mode === "chosen") {
    const wanted = Array.isArray(choice.reviewIds) ? choice.reviewIds : [];
    const picked = [];
    for (const id of wanted) {
      const row = finals.find((item) => item.reviewId === id);
      if (!row) {
        console.error("[past-finals] chosen text is not a final", id);
        continue;
      }
      picked.push(row);
      if (picked.length >= SELECT_LIMIT) break;
    }
    return picked;
  }
  return selectPastFinals({ candidates: finals, selfId, textType, investments, outputType });
}

export function formatMarkedDate(iso, dates) {
  const parsed = timeOf(iso);
  if (parsed == null) return "";
  const date = new Date(parsed);
  const day = date.getUTCDate();
  const month = MONTH_NAMES[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  if (dates === "month_day") return `${month} ${day}, ${year}`;
  return `${day} ${month} ${year}`;
}

export function finalLabel(row, dates) {
  const investment = Array.isArray(row?.investments) ? String(row.investments[0] || "").trim() : "";
  const title = typeof row?.title === "string" && row.title.trim()
    ? row.title.trim()
    : (row?.outputLabel || row?.textTypeLabel || "Past final");
  const head = [investment, title].filter(Boolean).join(", ");
  const stated = typeof row?.asAt === "string" ? row.asAt.trim() : "";
  if (stated) return `${head} (Final, as at ${stated})`;
  const marked = formatMarkedDate(row?.markedAt, dates);
  return marked ? `${head} (Final, ${marked})` : `${head} (Final)`;
}

export function followingStyleLine(rows) {
  const parts = (Array.isArray(rows) ? rows : []).map((row) => row?.label).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return `Following the style of: ${parts[0]}.`;
  const last = parts[parts.length - 1];
  return `Following the style of: ${parts.slice(0, -1).join(", ")} and ${last}.`;
}

export function capPastFinalText(text) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (words.length <= PAST_FINAL_WORD_CAP) return { text: words.join(" "), truncated: false };
  console.error("[past-finals] past final truncated", words.length);
  return { text: words.slice(0, PAST_FINAL_WORD_CAP).join(" "), truncated: true };
}

export function appendPastFinalBlock(prompt, block) {
  const base = typeof prompt === "string" ? prompt : "";
  const extra = typeof block === "string" ? block.trim() : "";
  if (!extra) return base;
  return `${base}\n\n${extra}`;
}

export function pastFinalGuidance(rows) {
  const list = Array.isArray(rows) ? rows.filter((row) => row && typeof row.text === "string" && row.text.trim()) : [];
  if (!list.length) return "";
  const lines = list.map((row, index) => {
    const use = row.relation === "opposite"
      ? "Borrow the order of topics only. Do not reuse its wording."
      : "Borrow its structure, the order of topics, its tone, and recurring phrasing.";
    const because = typeof row.because === "string" && row.because.trim() ? ` ${row.because.trim()}` : "";
    return `${index + 1}. ${row.label || row.title || "Past final"}. ${use}${because}\n${row.text.trim()}`;
  });
  return [
    "Past finals (lowest authority):",
    "Follow a past final only where the writer's instructions, the writing rules, the house style, and the structure of this type of text leave room. Where a past final contradicts any of those, drop that habit.",
    "A past final is a reference for structure, order, tone, and recurring phrasing. Every figure, date, name, event, and factual description of the company, the transaction, or its context must come from today's sources. Do not copy a fact or a description from a past final.",
    ...lines,
  ].join("\n\n");
}

const POSITIVE_DIRECTION = /\b(rose|rise|rising|grew|grown|growing|growth|gain|gained|gains|ahead|increased|increase|increasing|profit|profitable|improved|improvement|expanded|expanding)\b/i;
const NEGATIVE_DIRECTION = /\b(fell|fall|fallen|falling|decline|declined|declining|drop|dropped|dropping|loss|lost|losses|behind|decreased|decrease|decreasing|deficit|shrank|shrinking|contracted|contraction)\b/i;

/** Opposite is a reversal for the reader. A larger amount or a later date is the same situation. */
export function directionReversed(text) {
  const value = String(text || "");
  return POSITIVE_DIRECTION.test(value) && NEGATIVE_DIRECTION.test(value);
}

export function applySuitability(selected, judgment) {
  const usable = [];
  const dropped = [];
  const rows = Array.isArray(judgment?.finals) ? judgment.finals : [];
  for (const row of Array.isArray(selected) ? selected : []) {
    const found = rows.find((item) => item?.reviewId === row.reviewId);
    let relation = found?.relation;
    const because = typeof found?.because === "string" ? found.because.trim() : "";
    if (relation === "opposite" && because && !directionReversed(because)) {
      console.error("[past-finals] opposite was a difference of size, not direction", row.reviewId);
      relation = "same";
    }
    if (relation !== "same" && relation !== "opposite" && relation !== "different") {
      console.error("[past-finals] suitability was not read", row.reviewId);
      dropped.push({
        ...row,
        used: false,
        explanation: "This past final was not compared with today's sources, so it was not used.",
      });
      continue;
    }
    if (relation === "different") {
      dropped.push({
        ...row,
        used: false,
        explanation: because || "Not used: this past final describes a different kind of event.",
      });
      continue;
    }
    usable.push({ ...row, relation, because });
  }
  return { usable, dropped };
}

export function fitMethodologySection(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  if (words.length <= METHODOLOGY_SECTION_WORDS + 15) return words.join(" ");
  return words.slice(0, METHODOLOGY_SECTION_WORDS).join(" ");
}

export function attachMethodologySection(note, section) {
  const body = typeof note === "string" ? note.trim() : "";
  const extra = fitMethodologySection(section);
  if (!extra) return body;
  return body ? `${body}\n\n${extra}` : extra;
}

export function normaliseSense(raw) {
  const pass = raw?.pass === true;
  const rawLine = typeof raw?.lookAt === "string" ? raw.lookAt.trim() : "";
  const lineWords = rawLine.split(/\s+/).filter(Boolean);
  const lookAt = (/[.!?]$/.test(rawLine) && lineWords.length >= 4) || lineWords.length >= 8
    ? rawLine
    : "";
  const reasons = (Array.isArray(raw?.reasons) ? raw.reasons : [])
    .filter((item) => typeof item === "string" && item.trim())
    .map((item) => item.trim());
  const methodologySection = fitMethodologySection(raw?.methodologySection);
  const finals = Array.isArray(raw?.finals) ? raw.finals : [];
  const generic = /^read this draft against today's sources before you use it\.?$/i.test(rawLine);
  const shown = generic ? "" : lookAt;
  if (!pass && !shown) console.error("[past-finals] sense check gave no line");
  const borrowed = typeof raw?.borrowed === "string" ? raw.borrowed.trim() : "";
  const setAside = typeof raw?.setAside === "string" ? raw.setAside.trim() : "";
  const why = typeof raw?.why === "string" ? raw.why.trim() : "";
  return { pass, lookAt: shown, reasons, methodologySection, finals, borrowed, setAside, why };
}

function overlaps(start, end, spans) {
  return spans.some((span) => start < span.end && end > span.start);
}

function numberKey(raw, percent) {
  const word = NUMBER_WORDS[String(raw || "").toLowerCase()];
  const digits = word != null ? String(word) : String(raw || "").replace(/,/g, "");
  const value = Number(digits);
  if (!Number.isFinite(value)) return "";
  if (value >= 1900 && value <= 2099 && String(Math.trunc(value)) === digits) return "";
  const num = String(value);
  return percent ? `${num}%` : num;
}

function nounKey(raw) {
  const text = String(raw || "").toLowerCase().replace(/[^a-z-]/g, "").trim();
  if (!text || NOUN_STOP.has(text)) return "";
  return text;
}

function monthIndex(name) {
  return MONTH_NAMES.findIndex((month) => month.toLowerCase() === String(name || "").toLowerCase()) + 1;
}

export function looseDate(raw) {
  const text = String(raw || "").trim().replace(/,/g, "");
  if (!text) return null;
  const full = parseAsAtDate(text);
  if (full) return { year: full.year, month: full.month, day: full.day };
  const monthYear = new RegExp(`^(${MONTH_NAMES.join("|")})\\s+((?:19|20)\\d{2})$`, "i").exec(text);
  if (monthYear) return { year: Number(monthYear[2]), month: monthIndex(monthYear[1]), day: 0 };
  const monthOnly = new RegExp(`^(?:in\\s+|on\\s+)?(${MONTH_NAMES.join("|")})$`, "i").exec(text);
  if (monthOnly) return { year: 0, month: monthIndex(monthOnly[1]), day: 0 };
  const yearOnly = /^((?:19|20)\d{2})$/.exec(text);
  if (yearOnly) return { year: Number(yearOnly[1]), month: 0, day: 0 };
  return null;
}

/** A source date covers a draft date when it is the same date or a finer one. */
export function dateCovers(source, draft) {
  if (!source || !draft) return false;
  if (draft.year && source.year !== draft.year) return false;
  if (draft.month && source.month !== draft.month) return false;
  if (draft.day && source.day !== draft.day) return false;
  if (draft.year && !source.year) return false;
  if (draft.month && !source.month) return false;
  if (draft.day && !source.day) return false;
  return Boolean(draft.year || draft.month || draft.day);
}

function pushDate(found, dates, { key, phrase, start, end, when }) {
  dates.push({ start, end });
  found.push({ key, phrase, start, end, when });
}

export function detailKeysIn(text) {
  const source = typeof text === "string" ? text : "";
  const found = [];
  const dates = [];
  DATE_RE.lastIndex = 0;
  let match = DATE_RE.exec(source);
  while (match) {
    const parsed = parseAsAtDate(match[0]);
    if (parsed) {
      pushDate(found, dates, {
        key: `date:${parsed.iso}`,
        phrase: match[0],
        start: match.index,
        end: match.index + match[0].length,
        when: { year: parsed.year, month: parsed.month, day: parsed.day },
      });
    }
    match = DATE_RE.exec(source);
  }
  MONTH_PHRASE_RE.lastIndex = 0;
  match = MONTH_PHRASE_RE.exec(source);
  while (match) {
    const start = match.index;
    const end = start + match[0].length;
    const month = monthIndex(match[1]);
    const year = match[2] ? Number(match[2]) : 0;
    if (month && !overlaps(start, end, dates)) {
      const key = year ? `date:${year}-${String(month).padStart(2, "0")}` : `date:m:${month}`;
      pushDate(found, dates, {
        key,
        phrase: match[0],
        start,
        end,
        when: { year, month, day: 0 },
      });
    }
    match = MONTH_PHRASE_RE.exec(source);
  }
  YEAR_RE.lastIndex = 0;
  match = YEAR_RE.exec(source);
  while (match) {
    const start = match.index;
    const end = start + match[0].length;
    if (!overlaps(start, end, dates)) {
      pushDate(found, dates, {
        key: `date:y:${match[1]}`,
        phrase: match[0],
        start,
        end,
        when: { year: Number(match[1]), month: 0, day: 0 },
      });
    }
    match = YEAR_RE.exec(source);
  }
  FIGURE_RE.lastIndex = 0;
  match = FIGURE_RE.exec(source);
  while (match) {
    const start = match.index;
    const end = start + match[0].length;
    const percent = Boolean(match[2]);
    const keyNumber = numberKey(match[1], percent);
    if (keyNumber && !overlaps(start, end, dates)) {
      const noun = nounKey(match[3]);
      let phrase = match[0].trim();
      let spanEnd = end;
      if (match[3] && !noun) {
        phrase = phrase.slice(0, phrase.length - match[3].length).trim();
        spanEnd = start + phrase.length;
      }
      found.push({ key: `figure:${keyNumber}|${noun}`, phrase, start, end: spanEnd });
    }
    match = FIGURE_RE.exec(source);
  }
  NAME_RE.lastIndex = 0;
  match = NAME_RE.exec(source);
  while (match) {
    const phrase = match[1];
    const words = phrase.split(/\s+/);
    if (words.every((word) => NAME_STOP.has(word)) || overlaps(match.index, match.index + phrase.length, dates)) {
      match = NAME_RE.exec(source);
      continue;
    }
    found.push({
      key: `name:${phrase.toLowerCase()}`,
      phrase,
      start: match.index,
      end: match.index + phrase.length,
    });
    match = NAME_RE.exec(source);
  }
  return found;
}

function leakMessage(phrase, title) {
  return `"${phrase}" comes from your ${title} and isn't in today's sources. Check it, or add a source that backs it.`;
}

export function leakCheck({ draft, finals, sourcesText, transactionDate } = {}) {
  const inDraft = detailKeysIn(draft);
  const sourceItems = detailKeysIn(sourcesText);
  const inSources = new Set(sourceItems.map((item) => item.key));
  const sourceDates = sourceItems.filter((item) => item.when).map((item) => item.when);
  const stated = looseDate(transactionDate);
  if (stated) sourceDates.push(stated);
  const fromFinals = new Map();
  const finalDates = [];
  for (const row of Array.isArray(finals) ? finals : []) {
    for (const item of detailKeysIn(row?.text)) {
      if (!fromFinals.has(item.key)) fromFinals.set(item.key, row);
      if (item.when) finalDates.push({ when: item.when, row });
    }
  }
  const leaks = [];
  const seen = new Set();
  for (const item of inDraft) {
    if (seen.has(item.key)) continue;
    let row = null;
    if (item.when) {
      if (sourceDates.some((when) => dateCovers(when, item.when))) continue;
      row = finalDates.find((entry) => dateCovers(entry.when, item.when))?.row || null;
    } else {
      if (inSources.has(item.key)) continue;
      row = fromFinals.get(item.key) || null;
    }
    if (!row) continue;
    seen.add(item.key);
    const title = row.title || "past final";
    leaks.push({
      key: item.key,
      phrase: item.phrase,
      start: item.start,
      end: item.end,
      reviewId: row.reviewId || "",
      message: leakMessage(item.phrase, title),
    });
  }
  return leaks;
}

const GRAM_STOP = new Set(["that", "this", "with", "from", "have", "were", "been", "into", "over", "than", "then", "them", "they", "their", "about", "after", "before", "which", "while", "where", "there", "these", "those"]);

function wordsOf(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
}

function gramsOf(words, size) {
  const out = [];
  for (let i = 0; i + size <= words.length; i += 1) out.push(words.slice(i, i + size).join(" "));
  return out;
}

function substantialGram(gram) {
  const long = gram.split(" ").filter((word) => word.length >= 4 && !GRAM_STOP.has(word));
  return long.length >= 3;
}

/** A run of words from a past final that the draft repeats and today's sources do not contain. */
export function borrowedDescriptions({ draft, finals, sourcesText } = {}) {
  const draftGrams = new Set();
  const sourceGrams = new Set();
  for (const size of [7, 6, 5]) {
    for (const gram of gramsOf(wordsOf(draft), size)) draftGrams.add(gram);
    for (const gram of gramsOf(wordsOf(sourcesText), size)) sourceGrams.add(gram);
  }
  const found = [];
  for (const row of Array.isArray(finals) ? finals : []) {
    let best = "";
    for (const size of [7, 6, 5]) {
      for (const gram of gramsOf(wordsOf(row?.text), size)) {
        if (!substantialGram(gram) || !draftGrams.has(gram) || sourceGrams.has(gram)) continue;
        if (gram.length > best.length) best = gram;
      }
    }
    if (best) found.push({ reviewId: row?.reviewId || "", title: row?.title || "past final", phrase: best });
  }
  return found;
}

export function descriptionLine(row) {
  if (!row?.phrase) return "";
  return `The description "${row.phrase}" comes from your ${row.title || "past final"}, not today's sources.`;
}

function mentionsAccuracy(text) {
  return /\b(inaccuracies|inaccuracy|accuracy|accurate|accurately)\b/i.test(String(text || ""));
}

function scrubAccuracy(text) {
  return String(text || "")
    .replace(/\b(inaccuracies|inaccuracy|accuracy|accurate|accurately)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim();
}

function sectionFromRows(usable) {
  const rows = Array.isArray(usable) ? usable : [];
  const named = rows.map((row) => row.title || "a past final").join(" and ") || "the past finals";
  const because = scrubAccuracy(rows.find((row) => row.because)?.because || "").replace(/\.+$/g, "").trim();
  const why = because ? `${because}.` : "";
  if (rows.some((row) => row.relation === "opposite")) {
    const reason = why || "The news runs the other way.";
    return `Borrowed the order of topics from ${named}. Set aside the wording. ${reason} Figures, dates, names, and descriptions still come from today's sources.`;
  }
  const reason = why || "The draft follows today's sources.";
  return `Borrowed the structure, tone, and phrasing from ${named}. Set aside figures and descriptions those texts add beyond today's sources. ${reason}`;
}

export function methodologySectionFrom({ prose, borrowed, setAside, why, usable } = {}) {
  const model = typeof prose === "string" ? prose.trim() : "";
  if (model && !mentionsAccuracy(model) && model.split(/\s+/).filter(Boolean).length >= 12) {
    return fitMethodologySection(model);
  }
  const taken = scrubAccuracy(borrowed).replace(/\.+$/g, "").trim();
  const aside = scrubAccuracy(setAside).replace(/\.+$/g, "").trim();
  const reason = scrubAccuracy(why).replace(/\.+$/g, "").trim();
  let text = "";
  if (taken || aside || reason) {
    const borrowedBit = taken ? `Borrowed ${taken}.` : "Borrowed the structure of the past texts.";
    const asideBit = aside ? `Set aside ${aside}` : "Set aside nothing further from those texts";
    const whyBit = reason ? `, because ${reason}.` : ".";
    text = scrubAccuracy(`${borrowedBit} ${asideBit}${whyBit}`);
  }
  if (!text) text = sectionFromRows(usable);
  return fitMethodologySection(text);
}

const ONLY_FACTS = /only the (?:figures|facts|dates|names|information)|using only the|explicitly provided in today|only facts from/i;

export function withoutFalseSourceClaim(note, untrue) {
  if (!untrue) return typeof note === "string" ? note : "";
  const parts = String(note || "").split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = parts.filter((part) => !ONLY_FACTS.test(part));
  if (kept.length !== parts.length) console.error("[past-finals] methodology note claimed only source facts");
  return kept.join(" ").trim();
}

export function plainPastFinalLine(text) {
  const line = String(text || "").trim();
  if (!line) return "";
  return line.replace(/\b(today's\s+sources?|sources?)\b/gi, (word) => {
    if (/^today/i.test(word)) return word;
    const next = /sources/i.test(word) ? "texts" : "text";
    const capital = word[0] === word[0].toUpperCase();
    return capital ? next[0].toUpperCase() + next.slice(1) : next;
  });
}

export function leaksStillInDraft(draft, leaks) {
  const present = new Set(detailKeysIn(draft).map((item) => item.key));
  return (Array.isArray(leaks) ? leaks : []).filter((item) => item?.key && present.has(item.key)).map((item) => {
    const again = detailKeysIn(draft).find((detail) => detail.key === item.key);
    return again ? { ...item, phrase: again.phrase, start: again.start, end: again.end } : item;
  });
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function finalVersionText(draftText, versions, versionId) {
  const rows = asArray(versions);
  const marked = versionId ? rows.find((row) => row?.id === versionId) : null;
  const markedText = typeof marked?.text === "string" ? marked.text.trim() : "";
  if (markedText) return markedText;
  return typeof draftText === "string" ? draftText : "";
}

export function candidatesFromRows(rows, dates) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const events = asArray(row?.events).map((event) => ({
      id: Number(event?.id) || 0,
      action: event?.action || "",
      createdAt: event?.createdAt || event?.created_at || null,
      versionId: event?.versionId || event?.version_id || "",
      reviewCode: event?.reviewCode || event?.review_code || "",
      redCount: event?.redCount == null && event?.red_count == null ? null : Number(event?.redCount ?? event?.red_count),
    }));
    const finality = currentFinality(events);
    const investments = asArray(row?.investments).map((name) => String(name || "").trim()).filter(Boolean);
    const outputType = normalizeOutputType(row?.outputType || row?.output_type || "");
    const textType = typeof row?.textType === "string" ? row.textType : (row?.text_type || "");
    const text = finalVersionText(row?.draftText ?? row?.draft_text, row?.versions, finality?.versionId);
    const capped = capPastFinalText(text);
    const title = (typeof row?.textName === "string" && row.textName.trim())
      || (typeof row?.text_name === "string" && row.text_name.trim())
      || getOutputTypeLabel(outputType);
    const candidate = {
      reviewId: row?.reviewId || row?.review_id || "",
      final: Boolean(finality),
      textType,
      textTypeLabel: getEventTypeLabel(textType),
      outputType,
      outputLabel: getOutputTypeLabel(outputType),
      investments,
      asAt: typeof row?.asAt === "string" ? row.asAt : (row?.as_at || ""),
      markedAt: finality?.markedAt || null,
      redCount: finality?.redCount == null ? 0 : Number(finality.redCount),
      title,
      text: capped.text,
    };
    candidate.label = finalLabel(candidate, dates);
    return candidate;
  }).filter((row) => row.reviewId);
}

export const PAST_FINAL_READ_SQL = `
select r.review_id,
       r.text_name,
       left(coalesce(r.state->>'draftText', ''), 20000) as draft_text,
       coalesce(r.state->>'scenario', '') as text_type,
       coalesce(r.state->'selectedTypes'->>0, '') as output_type,
       coalesce(r.state->'textTags'->'investments', '[]'::jsonb) as investments,
       coalesce(r.state->'asAt'->>'date', '') as as_at,
       coalesce(r.state->'versions', '[]'::jsonb) as versions,
       coalesce((
         select jsonb_agg(jsonb_build_object(
           'id', e.id,
           'action', e.action,
           'createdAt', e.created_at,
           'versionId', e.version_id,
           'reviewCode', e.review_code,
           'redCount', e.red_count
         ) order by e.id)
           from text_status_events e
          where e.review_id = r.review_id
            and e.account_id = r.account_id
       ), '[]'::jsonb) as events
  from review_state r
 where r.account_id = $1
`.trim();

export function publicFinal(row) {
  return {
    reviewId: row.reviewId,
    title: row.title,
    label: row.label,
    textType: row.textType,
    textTypeLabel: row.textTypeLabel,
    outputLabel: row.outputLabel,
    investments: row.investments,
    asAt: row.asAt || "",
    markedAt: row.markedAt || null,
  };
}

export function readJudgeJson(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(body.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export function countNoteWords(text) {
  return countWords(typeof text === "string" ? text : "");
}
