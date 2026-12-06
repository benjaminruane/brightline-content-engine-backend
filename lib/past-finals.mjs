/**
 * B656c, generalised in B658. Past texts teach how to write.
 * Today's sources decide what is said. The judge names any assertion that
 * does not rest on today's sources. This file only applies the mark.
 * Selection, the prompt block, the leak check, and that mark are deterministic.
 * Suitability, the sense check, the panel lines, and the note section are
 * judged by the drafting model, then brought into house style.
 * B658 keeps the mark and drops the sentence-kind list.
 * Callers: api/generate.js, api/rewrite.js, api/past-finals.js, lib/past-finals-draft.mjs.
 */

import { currentFinality } from "./text-status.mjs";
import { parseAsAtDate } from "./text-tags.mjs";
import { getEventTypeLabel } from "./event-type.js";
import { getOutputTypeLabel, normalizeOutputType } from "./output-intent.js";
import { countWords } from "./qc/token-estimate.mjs";
import { draftHouseStyleReport } from "./qc/draft-house-style.mjs";
import { SPELLING_PAIRS } from "./qc/house-spelling-check.mjs";
import { resolveStyleChoices } from "./style-guide/render.mjs";
import { spellLargeNumberWords } from "./style-guide/number-words.mjs";
import { sentenceList, splitSentences } from "./text/sentences.mjs";
import { elementFound, extractElements } from "./qc/b394-elements.mjs";

export const PAST_FINAL_WORD_CAP = 1500;
export const METHODOLOGY_SECTION_WORDS = 40;
export const PANEL_LINE_WORDS = 30;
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
  if (!raw || typeof raw !== "object") return { mode: "default", reviewIds: [], writerPicked: false };
  if (raw.mode === "none") return { mode: "none", reviewIds: [], writerPicked: false };
  // B660k: "chosen" counts only when the writer used Choose other texts (writerPicked === true).
  // A stored selection without that flag, including every pre-B660f automatic pick, is automatic.
  if (raw.mode === "chosen" && raw.writerPicked === true) {
    const reviewIds = (Array.isArray(raw.reviewIds) ? raw.reviewIds : [])
      .map((id) => (typeof id === "string" ? id.trim() : ""))
      .filter(Boolean)
      .slice(0, SELECT_LIMIT);
    return { mode: "chosen", reviewIds, writerPicked: true };
  }
  return { mode: "default", reviewIds: [], writerPicked: false };
}

export function sameName(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

/** Keep an internal capital (LinkedIn). Other output-type words stay lower, as the short form already is. */
function outputTypeName(label) {
  const words = String(label || "past text").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "past text";
  return words.map((word) => (/[\p{Lu}]/u.test(word.slice(1)) ? word : word.toLowerCase())).join(" ");
}

function namesOf(row) {
  return (Array.isArray(row?.investments) ? row.investments : [])
    .map((name) => String(name || "").trim())
    .filter(Boolean);
}

/**
 * The past text is about this text's investment. The tag decides.
 * When the tag is empty, the name has to appear in today's sources.
 * Callers: ensureStandingDescription, applyStandingDescriptions, pastFinalGuidance, dropCrossCompanySentences.
 */
function subjectContext(investment, sourcesText) {
  const context = { sourcesText };
  if (investment !== undefined) context.investment = investment;
  return context;
}

export function sameSubject(row, context = {}) {
  const names = namesOf(row);
  if (!names.length) return true;
  const tag = String(context.investment || "").trim();
  if (tag) {
    const folded = tag.toLowerCase();
    return names.some((name) => {
      const other = name.toLowerCase();
      return other === folded || folded.includes(other) || other.includes(folded);
    });
  }
  // A caller that omits the tag keeps the earlier same-company behaviour.
  if (!Object.prototype.hasOwnProperty.call(context, "investment")) return true;
  const source = String(context.sourcesText || "").toLowerCase();
  if (!source.trim()) return true;
  return names.some((name) => source.includes(name.toLowerCase()));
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

export function byRecent(left, right) {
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

function matchesTodayInvestment(row, investments, sourcesText) {
  const wanted = (Array.isArray(investments) ? investments : []).map((name) => String(name || "").trim()).filter(Boolean);
  if (wanted.length) return sharesInvestment(row, wanted);
  const source = String(sourcesText || "").trim();
  if (!source) {
    console.error("[past-finals] no investment tag and no sources, so no past text was selected");
    return false;
  }
  return sameSubject(row, { investment: "", sourcesText: source });
}

/**
 * Finals only, never the text itself. Same investment only.
 * Within that, the same text type first, then other types. At most two.
 * A tie goes to the same output type, then the more recent final.
 * A red card is not a reason to leave a Final out.
 * Callers: resolveSelection, tests.
 */
export function selectPastFinals({ candidates, selfId, textType, investments, outputType, sourcesText, limit = SELECT_LIMIT } = {}) {
  const rows = (Array.isArray(candidates) ? candidates : []).filter((row) => {
    if (!row || row.final !== true) return false;
    if (selfId && row.reviewId === selfId) return false;
    return matchesTodayInvestment(row, investments, sourcesText);
  });
  const wanted = typeof outputType === "string" && outputType.trim() ? normalizeOutputType(outputType) : "";
  return rows.slice().sort((left, right) => {
    if (textType) {
      const leftType = left.textType === textType ? 0 : 1;
      const rightType = right.textType === textType ? 0 : 1;
      if (leftType !== rightType) return leftType - rightType;
    }
    if (wanted) {
      const leftHit = left.outputType === wanted ? 0 : 1;
      const rightHit = right.outputType === wanted ? 0 : 1;
      if (leftHit !== rightHit) return leftHit - rightHit;
    }
    return byRecent(left, right);
  }).slice(0, limit);
}

export function resolveSelection(candidates, choice, { selfId, textType, investments, outputType, sourcesText } = {}) {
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
  return selectPastFinals({ candidates: finals, selfId, textType, investments, outputType, sourcesText });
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

/** One short name for a past text: "Norvane Health investor letter (Final, 30 June 2026)". Uses the past text's output type, not its freeform title. */
export function pastTextShortForm(row, dates) {
  const investment = Array.isArray(row?.investments) ? String(row.investments[0] || "").trim() : "";
  const fromType = row?.outputLabel
    || (row?.outputType ? getOutputTypeLabel(normalizeOutputType(row.outputType)) : "")
    || row?.textTypeLabel
    || "";
  const typeName = outputTypeName(fromType);
  const kind = investment && typeName.toLowerCase().startsWith(investment.toLowerCase())
    ? typeName
    : [investment, typeName].filter(Boolean).join(" ");
  const stated = typeof row?.asAt === "string" ? row.asAt.trim() : "";
  if (stated) return `${kind} (Final, ${stated})`;
  const marked = formatMarkedDate(row?.markedAt, dates);
  return marked ? `${kind} (Final, ${marked})` : `${kind} (Final)`;
}

export function finalLabel(row, dates) {
  return pastTextShortForm(row, dates);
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

const DESC_STOP = new Set(["that", "this", "with", "from", "have", "were", "been", "into", "over", "than", "then", "them", "they", "their", "about", "after", "before", "which", "while", "where", "there", "these", "those", "your", "also", "only", "just", "more", "most", "other", "some", "very", "what", "when", "will", "would", "could", "should", "such"]);
const EXTRA_SPELLING = [
  ["synthesises", "synthesizes"],
  ["synthesise", "synthesize"],
  ["synthesised", "synthesized"],
  ["synthesising", "synthesizing"],
  ["organises", "organizes"],
  ["recognises", "recognizes"],
  ["analyses", "analyzes"],
  ["annualise", "annualize"],
  ["annualised", "annualized"],
  ["annualises", "annualizes"],
  ["annualising", "annualizing"],
];

function contentWords(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((word) => word.length >= 4 && !DESC_STOP.has(word));
}

function stemWord(word) {
  let stem = String(word || "").toLowerCase();
  if (stem.length > 5 && stem.endsWith("ing")) stem = stem.slice(0, -3);
  else if (stem.length > 4 && stem.endsWith("ed")) stem = stem.slice(0, -2);
  else if (stem.length > 4 && stem.endsWith("es")) stem = stem.slice(0, -2);
  else if (stem.length > 4 && stem.endsWith("s")) stem = stem.slice(0, -1);
  return stem;
}

function stemsOf(text) {
  return contentWords(text).map(stemWord);
}

/** Stems of a multi-word name that today's sources already contain. A name alone is not support. */
function nameStemsInSources(sentence, sourcesText) {
  const source = String(sourcesText || "").toLowerCase();
  const names = String(sentence || "").match(/\b[A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+){1,}/g) || [];
  const stems = [];
  for (const name of names) {
    if (!source.includes(name.toLowerCase())) continue;
    stems.push(...stemsOf(name));
  }
  return new Set(stems);
}

function recentFirst(rows) {
  return (Array.isArray(rows) ? rows : []).filter(Boolean).slice().sort(byRecent);
}

function companyFrom(rows) {
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = Array.isArray(row?.investments) ? String(row.investments[0] || "").trim() : "";
    if (name) return name;
  }
  return "";
}

function companyFromSentence(sentence) {
  const match = String(sentence || "").match(/\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+)*)/);
  if (match && !/^(The|This|That|In|A|An|Our|Its)$/.test(match[1])) return match[1];
  console.error("[past-finals] the company name was not on the past text");
  return "the company";
}

/**
 * Today's sources support the meaning when the passage's content is already
 * there, including a paraphrase. Exact wording is not required.
 * A figure the sources do not state is not supported.
 */
function assertionRestsOnSources(sentence, sourcesText) {
  const source = String(sourcesText || "");
  const line = String(sentence || "").trim().replace(/[.!?]+$/, "");
  if (!source.trim() || !line) return false;
  if (source.toLowerCase().includes(line.toLowerCase())) return true;
  const figures = detailKeysIn(sentence).filter((item) => item.key.startsWith("figure:"));
  const sourceFigures = new Set(detailKeysIn(source).filter((item) => item.key.startsWith("figure:")).map((item) => item.key));
  if (figures.some((item) => !sourceFigures.has(item.key))) return false;
  const named = nameStemsInSources(sentence, source);
  const words = stemsOf(sentence).filter((word) => !named.has(word));
  if (!words.length) return true;
  const have = new Set(stemsOf(source));
  if (words.every((word) => have.has(word))) return true;
  if (words.length < 4) return false;
  return words.filter((word) => have.has(word)).length / words.length >= 0.72;
}

/**
 * A sentence whose figures and dates are all absent from today's sources
 * adds a fact. It is removed. A sentence that also states a supported figure stays.
 * Callers: lib/past-finals-draft.mjs.
 */
export function dropUnsupportedFigureSentences(draft, sourcesText) {
  const sourceKeys = new Set(
    detailKeysIn(sourcesText)
      .filter((item) => item.key.startsWith("figure:") || item.key.startsWith("date:"))
      .map((item) => item.key),
  );
  const parts = String(draft || "").split(/(?<=[.!?])\s+/);
  const kept = parts.filter((part) => {
    const own = detailKeysIn(part).filter((item) => item.key.startsWith("figure:") || item.key.startsWith("date:"));
    if (!own.length) return true;
    return own.some((item) => sourceKeys.has(item.key));
  });
  if (kept.length === parts.length) return String(draft || "");
  console.error("[past-finals] a past fact today's sources do not state was removed");
  return kept.join(" ").replace(/[ ]{2,}/g, " ").trim();
}

const CURRENCY_UNIT = /\b(?:USD|EUR|GBP|CHF|AUD|CAD|SEK)\b|[$€£]/;

/** A currency unit with no figure is what is left after the numbers were stripped. */
export function currencyWithoutFigure(sentence) {
  const text = String(sentence || "");
  if (!text.trim() || /\d/.test(text)) return false;
  return CURRENCY_UNIT.test(text);
}

function foreignNames(finals, { investment, sourcesText } = {}) {
  const found = [];
  for (const row of Array.isArray(finals) ? finals : []) {
    if (!row || sameSubject(row, subjectContext(investment, sourcesText))) continue;
    for (const name of namesOf(row)) {
      if (!found.some((item) => sameName(item, name))) found.push(name);
    }
  }
  return found;
}

/**
 * A sentence about a company that is neither today's investment nor in today's sources is removed.
 * A sentence left with a currency unit and no figure is removed whole.
 * Callers: lib/past-finals-draft.mjs.
 */
export function dropCrossCompanySentences(draft, { finals, sourcesText, investment } = {}) {
  const foreign = foreignNames(finals, { investment, sourcesText });
  const pieces = splitSentences(draft);
  let removed = false;
  const kept = pieces.filter((piece) => {
    const sentence = piece.trim();
    if (!sentence) return true;
    const aboutOther = foreign.some((name) => sentence.toLowerCase().includes(name.toLowerCase()));
    if (aboutOther || currencyWithoutFigure(sentence)) {
      removed = true;
      return false;
    }
    return true;
  });
  if (!removed) return String(draft || "");
  console.error("[past-finals] a sentence about another company, or a sentence whose figures were stripped, was removed");
  return kept.join("").replace(/[ ]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function onlyTheName(shared, names) {
  const folded = String(shared || "").toLowerCase().replace(/['’]s$/, "").trim();
  if (!folded) return true;
  return names.some((name) => {
    const other = String(name || "").toLowerCase().trim();
    return other && (other.includes(folded) || folded.includes(other));
  });
}

/**
 * A sentence that says what a company is, when today's sources do not state it
 * and no same-company past text supplies it, is removed.
 * Callers: lib/past-finals-draft.mjs.
 */
export function dropInventedDescriptions(draft, { sourcesText, finals, investment } = {}) {
  const source = String(draft || "");
  const rows = (Array.isArray(finals) ? finals : []).filter((row) => sameSubject(row, subjectContext(investment, sourcesText)));
  const names = [];
  if (String(investment || "").trim()) names.push(String(investment).trim());
  for (const row of rows) names.push(...namesOf(row));
  let removed = false;
  let out = source;
  for (const sentence of sentenceList(source)) {
    if (!/\bis an?\b/i.test(sentence)) continue;
    if (assertionRestsOnSources(sentence, sourcesText)) continue;
    const supplied = rows.some((row) => {
      const shared = longestSharedRun(sentence, row?.text);
      return shared && !onlyTheName(shared, names) && shared.split(/\s+/).filter(Boolean).length >= 4;
    });
    if (supplied) continue;
    removed = true;
    out = out.replace(sentence, "");
  }
  if (!removed) return source;
  console.error("[past-finals] a description today's sources do not state was removed");
  return out.replace(/[ ]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function sourceNewsSentence(sourcesText) {
  const parts = sentenceList(sourcesText);
  const verb = /\b(sale|sold|invest(?:ed|ment|s)?|revalued|fell|rose|risen|agreed|announces?|completed)\b/i;
  return parts.find((part) => verb.test(part)) || "";
}

function sentenceCarriesNews(sentence, news) {
  const line = String(sentence || "").toLowerCase();
  const source = String(news || "").toLowerCase();
  if (!line || !source) return false;
  if (/\bsale\b|\bsold\b/.test(source)) return /\bsale\b|\bsold\b/.test(line);
  const move = source.match(/\b(revalued|fell|rose|risen)\b/);
  if (move) {
    const figures = detailKeysIn(news).filter((item) => item.key.startsWith("figure:"));
    const fig = figures.find((item) => item.key.includes("%")) || figures[0];
    const raw = fig ? fig.key.slice("figure:".length).split("|")[0] : "";
    const plain = raw.replace("%", "").replace(/[.]/g, "\\.");
    const figureOk = !raw || line.includes(String(fig.phrase || "").toLowerCase()) || (plain && new RegExp(`(?<![\\d.])${plain}(?![\\d.])`).test(line));
    return /\b(revalu\w*|fell|fallen|fall|rose|risen|rise|declin\w*)\b/.test(line) && figureOk;
  }
  if (/\binvest|\bannounc|\bagreed\b/.test(source)) return /\binvest|\bannounc|\bagreed\b/.test(line);
  return false;
}

function finishSentence(sentence) {
  const text = String(sentence || "").trim();
  if (!text) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function peelLead(draft) {
  let text = String(draft || "").replace(/\r\n/g, "\n");
  let prefix = "";
  const release = text.match(/^(FOR IMMEDIATE RELEASE)(\n+)([\s\S]*)$/i);
  if (release) {
    prefix = `${release[1]}\n\n`;
    text = release[3];
    const split = text.match(/^([^\n]+)\n\n([\s\S]*)$/);
    if (split && split[1].trim() && !/[.!?]$/.test(split[1].trim())) {
      prefix += `${split[1].trim()}\n\n`;
      text = split[2];
    }
  }
  const dear = text.match(/^(\s*Dear\b[^.!?\n]*[.!?]?\s*)/i);
  if (dear) {
    prefix += dear[1];
    if (!/[.!?]\s*$/.test(prefix)) prefix = `${prefix.trim()}. `;
    text = text.slice(dear[0].length);
  }
  return { prefix, body: text };
}

/**
 * The first body sentence states the news from today's sources.
 * A later news sentence is moved up. A missing one is restored from the sources.
 * Callers: lib/past-finals-draft.mjs.
 */
export function ensureNewsFirst(draft, sourcesText, investment) {
  const original = String(draft || "");
  const news = sourceNewsSentence(sourcesText);
  if (!news) {
    console.error("[past-finals] today's sources named no news sentence");
    return original;
  }
  const { prefix, body } = peelLead(original);
  const sentences = sentenceList(body);
  const idx = sentences.findIndex((sentence) => sentenceCarriesNews(sentence, news));
  if (idx === 0) return original;
  if (idx > 0) {
    const next = [sentences[idx], ...sentences.slice(0, idx), ...sentences.slice(idx + 1)];
    return `${prefix}${next.join(" ")}`.replace(/[ ]{2,}/g, " ").trim();
  }
  console.error("[past-finals] the news sentence was missing, so it was restored from today's sources");
  const restored = finishSentence(news);
  const rest = sentences.join(" ");
  return `${prefix}${restored}${rest ? ` ${rest}` : ""}`.replace(/[ ]{2,}/g, " ").trim();
}

function removalScope(instruction) {
  return String(instruction || "")
    .split(/[.;]|\band\b/i)
    .filter((bit) => /\b(leave out|drop|remove|omit|without|nothing about|no)\b/i.test(bit))
    .join(" ");
}

function factStillThere(sentence, after) {
  const folded = String(after || "").toLowerCase();
  const bare = String(sentence || "").replace(/[.!?]+$/, "").trim().toLowerCase();
  if (bare && folded.includes(bare)) return true;
  const figures = detailKeysIn(sentence).filter((item) => item.key.startsWith("figure:"));
  const stems = stemsOf(sentence).filter((word) => word.length >= 5);
  if (!figures.length) return stems.length >= 2 && stems.every((stem) => folded.includes(stem));
  const numbersThere = figures.every((item) => {
    const num = item.key.slice("figure:".length).split("|")[0].replace("%", "");
    return folded.includes(String(item.phrase || "").toLowerCase()) || (num && folded.includes(num));
  });
  return numbersThere && stems.some((stem) => folded.includes(stem));
}

/**
 * A rewrite keeps a source fact the instruction did not name as something to leave out.
 * Callers: lib/past-finals-draft.mjs.
 */
export function restoreUnnamedSourceFacts({ before, after, sourcesText, instruction, wordLimit } = {}) {
  const nextText = String(after || "");
  const scopeStems = new Set(stemsOf(removalScope(instruction)));
  const missing = [];
  for (const sentence of sentenceList(before)) {
    if (factStillThere(sentence, nextText)) continue;
    if (!assertionRestsOnSources(sentence, sourcesText)) continue;
    const stems = stemsOf(sentence).filter((word) => word.length >= 5);
    if (scopeStems.size && stems.some((stem) => scopeStems.has(stem))) continue;
    missing.push(sentence.trim());
  }
  if (!missing.length) return nextText;
  const cap = Number(wordLimit);
  if (Number.isInteger(cap) && cap > 0 && countWords(nextText) + countWords(missing.join(" ")) > cap) {
    console.error("[past-finals] a source fact was left out because the length limit was already met");
    return nextText;
  }
  console.error("[past-finals] a source fact the instruction did not name was put back");
  const parts = sentenceList(nextText);
  if (!parts.length) return missing.join(" ");
  if (/\bend with\b/i.test(String(instruction || ""))) {
    const last = parts.pop();
    return [...parts, ...missing, last].join(" ").replace(/[ ]{2,}/g, " ").trim();
  }
  return [...parts, ...missing].join(" ").replace(/[ ]{2,}/g, " ").trim();
}

export function overlapsPastText(sentence, finals) {
  return (Array.isArray(finals) ? finals : []).some((row) => sharedWords(sentence, row?.text) >= 4);
}

/**
 * Remove a sentence the sense check named when today's sources do not support
 * its meaning and it is not a past-text carry-over.
 * Callers: lib/past-finals-draft.mjs.
 */
export function dropNamedInventions(draft, { sourcesText, named, finals } = {}) {
  const source = String(draft || "");
  const target = String(named || "").trim().toLowerCase();
  if (!source.trim() || !target) return source;
  const quotes = [...String(named).matchAll(/"([^"]+)"/g)].map((match) => match[1].toLowerCase());
  const parts = source.split(/(?<=[.!?])\s+/);
  const kept = [];
  let removed = false;
  for (const part of parts) {
    const sentence = part.trim();
    const folded = sentence.toLowerCase();
    const namedIt = (folded.length > 12 && (target.includes(folded) || folded.includes(target)))
      || quotes.some((quote) => quote && (folded.includes(quote) || quote.includes(folded)));
    if (!namedIt || assertionRestsOnSources(sentence, sourcesText) || overlapsPastText(sentence, finals)) {
      kept.push(part);
      continue;
    }
    removed = true;
    console.error("[past-finals] a sentence the sources do not support was removed");
  }
  if (!removed) return source;
  return kept.join(" ").replace(/[ ]{2,}/g, " ").trim();
}

/** Drop figures a borrowed description must not keep. keepKeys are figures today's sources already state. */
export function dropDescriptionFigures(sentence, keepKeys) {
  const keep = keepKeys instanceof Set ? keepKeys : null;
  let out = String(sentence || "");
  const items = detailKeysIn(out).filter((item) => item.key.startsWith("figure:") && !(keep && keep.has(item.key)));
  for (const item of items.sort((left, right) => right.start - left.start)) {
    let end = item.end;
    const noun = item.key.split("|")[1];
    if (noun) {
      const slice = out.slice(item.start, item.end);
      const at = slice.toLowerCase().lastIndexOf(noun.toLowerCase());
      if (at > 0) end = item.start + at;
    }
    let start = item.start;
    const before = out.slice(Math.max(0, start - 32), start);
    const hedge = before.match(/(?:about|around|approximately|roughly|nearly|some|over|under|more than|less than)\s+$/i);
    if (hedge) start -= hedge[0].length;
    const left = out.slice(0, start);
    const right = out.slice(end);
    const gap = /[A-Za-z]$/.test(left) && /^[A-Za-z]/.test(right) ? " " : "";
    out = `${left}${gap}${right}`;
  }
  return out.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();
}

function sharedWords(left, right) {
  const have = new Set(contentWords(right));
  return contentWords(left).filter((word) => have.has(word)).length;
}

function judgeMatch(sentence, judged) {
  const rows = Array.isArray(judged) ? judged : [];
  return rows.find((item) => {
    const quoted = String(item?.sentence || "").trim();
    if (!quoted) return false;
    const left = sentence.toLowerCase();
    const right = quoted.toLowerCase();
    if (left.includes(right) || right.includes(left)) return true;
    return sharedWords(sentence, quoted) >= 4;
  }) || null;
}

function pastTextFor(sentence, usable, named) {
  const line = String(sentence || "").replace(/[.!?]+$/, "").trim().toLowerCase();
  const holders = usable.filter((row) => {
    const text = String(row?.text || "").toLowerCase();
    return (line && text.includes(line)) || sharedWords(sentence, row?.text) >= 3;
  });
  if (holders.length) return recentFirst(holders)[0];
  if (named?.reviewId) {
    const row = usable.find((item) => item.reviewId === named.reviewId);
    if (row) return row;
    console.error("[past-finals] a carried sentence named a past text that is not in use", named.reviewId);
  }
  const picked = recentFirst(usable)[0] || null;
  if (picked) console.error("[past-finals] a carried sentence was not matched to a past text", picked.reviewId);
  return picked;
}

/**
 * Pull a standing company or fund description out of a past-final sentence.
 * A whole description sentence is kept. An appositive that names what the
 * company is ("X, a provider of Y, was revalued…") becomes its own sentence.
 * Callers: ensureStandingDescription.
 */
export function standingDescriptionFromPastSentence(sentence, company, sourcesText, keepFigures) {
  const raw = String(sentence || "").trim().replace(/\s+/g, " ");
  const name = String(company || "").trim();
  if (!raw || !name) return "";
  if (!raw.toLowerCase().includes(name.toLowerCase())) return "";

  const candidates = [];
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const appositive = new RegExp(
    `\\b(${escaped})(,\\s+)((?:a|an|the)\\s+[^,]{8,240})(,\\s+)`,
    "i",
  );
  const embedded = raw.match(appositive);
  if (embedded) {
    candidates.push(`${embedded[1]} is ${embedded[3]}`.replace(/\s+/g, " ").trim());
  }

  const cleanedWhole = dropDescriptionFigures(raw, keepFigures).replace(/[.!?]+$/, "").trim();
  if (cleanedWhole) candidates.push(cleanedWhole);

  for (const candidate of candidates) {
    if (detailKeysIn(candidate).some((item) => item.key.startsWith("figure:") || item.key.startsWith("date:"))) continue;
    const cleaned = dropDescriptionFigures(candidate, keepFigures).replace(/[.!?]+$/, "").trim();
    if (!cleaned || cleaned.split(/\s+/).filter(Boolean).length < 6) continue;
    if (currencyWithoutFigure(cleaned)) continue;
    if (assertionRestsOnSources(cleaned, sourcesText)) continue;
    if (detailKeysIn(cleaned).some((item) => item.key.startsWith("figure:") || item.key.startsWith("date:"))) continue;
    if (!cleaned.toLowerCase().includes(name.toLowerCase())) continue;
    return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
  }
  return "";
}

/**
 * When today's sources lack a company or fund description and a past text
 * in use supplies one, put that sentence after the news so it can be marked.
 * Callers: lib/past-finals-draft.mjs.
 */
export function ensureStandingDescription({ draft, finals, sourcesText, investment } = {}) {
  const source = typeof draft === "string" ? draft : "";
  const usable = (Array.isArray(finals) ? finals : []).filter((row) => (
    row && row.relation !== "different" && row.used !== false && sameSubject(row, subjectContext(investment, sourcesText))
  ));
  if (!usable.length || !source.trim()) return { draft: source, sentence: "", reviewId: "" };
  const keepFigures = new Set(detailKeysIn(sourcesText).filter((item) => item.key.startsWith("figure:")).map((item) => item.key));
  const folded = source.toLowerCase();
  for (const row of recentFirst(usable)) {
    const company = Array.isArray(row?.investments) ? String(row.investments[0] || "").trim() : "";
    // Already present: draft already carries a standing description from this past text.
    for (const piece of splitSentences(source)) {
      if (standingDescriptionFromPastSentence(piece, company, sourcesText, keepFigures)) {
        return { draft: source, sentence: "", reviewId: "" };
      }
    }
    for (const piece of splitSentences(row.text)) {
      const sentence = standingDescriptionFromPastSentence(piece, company, sourcesText, keepFigures);
      if (!sentence) continue;
      const bare = sentence.replace(/[.!?]+$/, "").toLowerCase();
      if (folded.includes(bare)) return { draft: source, sentence: "", reviewId: "" };
      const parts = source.split(/(?<=[.!?])\s+/).filter((part) => part.trim());
      if (!parts.length) return { draft: sentence, sentence, reviewId: row.reviewId || "" };
      // After the first news sentence. A greeting-only opening (no digits) stays ahead of the news.
      let insertAt = 0;
      if (/^dear\b/i.test(parts[0].trim()) && parts.length > 1 && !/\d/.test(parts[0])) insertAt = 1;
      const next = [...parts.slice(0, insertAt + 1), sentence, ...parts.slice(insertAt + 1)]
        .join(" ")
        .replace(/[ ]{2,}/g, " ")
        .trim();
      return { draft: next, sentence, reviewId: row.reviewId || "" };
    }
  }
  return { draft: source, sentence: "", reviewId: "" };
}

/**
 * Mark an assertion the judge says does not rest on today's sources.
 * A past final judged a different kind of event is not a source for it.
 * Callers: lib/past-finals-draft.mjs.
 */
export function applyStandingDescriptions({ draft, finals, sourcesText, judged, investment } = {}) {
  const source = typeof draft === "string" ? draft : "";
  const usable = (Array.isArray(finals) ? finals : []).filter((row) => (
    row && row.relation !== "different" && row.used !== false && sameSubject(row, subjectContext(investment, sourcesText))
  ));
  if (!usable.length || !source.trim()) return { draft: source, marks: [] };
  const keepFigures = new Set(detailKeysIn(sourcesText).filter((item) => item.key.startsWith("figure:")).map((item) => item.key));
  const marks = [];
  let out = "";
  for (const piece of splitSentences(source)) {
    const leading = (piece.match(/^\s*/) || [""])[0];
    const body = piece.slice(leading.length);
    const sentence = body.trimEnd();
    const trailing = body.slice(sentence.length);
    if (!sentence) {
      out += piece;
      continue;
    }
    const named = judgeMatch(sentence, judged);
    if (!named) {
      out += piece;
      continue;
    }
    if (assertionRestsOnSources(sentence, sourcesText)) {
      out += piece;
      continue;
    }
    const cleaned = dropDescriptionFigures(sentence, keepFigures);
    if (!cleaned) {
      out += piece;
      continue;
    }
    const row = pastTextFor(cleaned, usable, named);
    if (!row) {
      out += piece;
      continue;
    }
    const shared = carriedOverPhrase(cleaned, row.text, sourcesText)
      || carriedOverPhrase(cleaned, dropDescriptionFigures(row.text, keepFigures), sourcesText);
    if (!shared) {
      out += piece;
      continue;
    }
    const phrase = shared;
    const bare = String(phrase || "").replace(/[.!?'’]+$/g, "").trim().toLowerCase();
    if (bare && String(sourcesText || "").toLowerCase().includes(bare)) {
      out += piece;
      continue;
    }
    if (assertionRestsOnSources(phrase, sourcesText)) {
      out += piece;
      continue;
    }
    if (!phrase || phrase.split(/\s+/).filter(Boolean).length < 3) {
      out += piece;
      continue;
    }
    const start = out.length + leading.length;
    out += piece;
    const at = sentence.indexOf(phrase);
    const phraseStart = at >= 0 ? start + at : start;
    const company = companyFrom([row]) || companyFromSentence(cleaned);
    marks.push({
      key: `description:${phraseStart}:${phrase.toLowerCase().replace(/\s+/g, " ")}`,
      kind: "description",
      phrase,
      start: phraseStart,
      end: phraseStart + phrase.length,
      reviewId: row.reviewId || "",
      title: row.title || "past text",
      shortForm: pastTextShortForm(row),
      company,
    });
  }
  return { draft: out, marks };
}

export function descriptionMessage(phrase, title) {
  return `"${phrase}" comes from your ${title || "past text"}, not today's sources. Check it is still accurate, or add a source that backs it.`;
}

/** House-style quotation marks around the passage, after the rest of the notice has been styled. */
export function styleNotice(phrase, rest, houseStyle) {
  const choices = resolveStyleChoices(houseStyle || {});
  const shell = styleFeatureCopy(rest, houseStyle);
  const mark = choices.quotes === "double" ? "\"" : "'";
  return `${mark}${String(phrase || "").trim()}${mark} ${shell}`;
}

function wordRuns(text) {
  const runs = [];
  const re = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
  let match = re.exec(String(text || ""));
  while (match) {
    runs.push({ word: match[0].toLowerCase(), start: match.index, end: match.index + match[0].length });
    match = re.exec(String(text || ""));
  }
  return runs;
}

/** The longest run of words the sentence shares with the past text. Exact slice of the sentence. */
export function longestSharedRun(sentence, pastText) {
  const left = wordRuns(sentence);
  const right = wordRuns(pastText).map((row) => row.word);
  let best = null;
  for (let i = 0; i < left.length; i += 1) {
    for (let j = 0; j < right.length; j += 1) {
      let count = 0;
      while (i + count < left.length && j + count < right.length && left[i + count].word === right[j + count]) count += 1;
      if (count >= 4 && (!best || count > best.count)) {
        best = { count, start: left[i].start, end: left[i + count - 1].end };
      }
    }
  }
  if (!best) return "";
  const source = String(sentence || "");
  let end = best.end;
  const tail = source.slice(end).match(/^[.'’,]*/);
  if (tail) end += tail[0].length;
  return source.slice(best.start, end).trim();
}

function stripSourceBackedFigures(phrase, sourcesText) {
  let out = String(phrase || "");
  const sourceKeys = new Set(detailKeysIn(sourcesText).map((item) => item.key));
  const items = detailKeysIn(out).filter((item) => (
    (item.key.startsWith("figure:") || item.key.startsWith("date:")) && sourceKeys.has(item.key)
  ));
  for (const item of items.sort((left, right) => right.start - left.start)) {
    out = `${out.slice(0, item.start)}${out.slice(item.end)}`;
  }
  return out.replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").replace(/^[\s,;]+|[\s,;]+$/g, "").trim();
}

/** The part of a sentence that came from the past text, without today's figures. */
export function carriedOverPhrase(sentence, pastText, sourcesText) {
  const shared = longestSharedRun(sentence, pastText);
  const base = shared || "";
  if (!base) return "";
  const trimmed = stripSourceBackedFigures(base, sourcesText);
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 3 ? trimmed : "";
}

function mapOutsideQuoted(text, edit) {
  const parts = String(text || "").split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/);
  return parts.map((part, index) => (index % 2 === 1 ? part : edit(part))).join("");
}

function applyFeatureSpelling(text, spelling) {
  const pairs = [...EXTRA_SPELLING, ...SPELLING_PAIRS];
  return mapOutsideQuoted(text, (chunk) => {
    let out = chunk;
    for (const [british, us] of pairs) {
      const from = spelling === "UK" ? us : british;
      const to = spelling === "UK" ? british : us;
      out = out.replace(new RegExp(`\\b${from}\\b`, "gi"), (match) => (
        match[0] === match[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to
      ));
    }
    return out;
  });
}

/** House style for a panel line, a warning, a leak message, or the note. Quoted draft text stays as written. */
const TODAY_TEXTS = /\btoday['\u2019]s\s+texts?\b/gi;

/** Panel lines, notices, and the note say today's sources. Any apostrophe. */
export function sayTodaysSources(text) {
  return String(text || "").replace(TODAY_TEXTS, (word) => {
    const next = /texts/i.test(word) ? "today's sources" : "today's source";
    return word[0] === word[0].toUpperCase() ? `${next.charAt(0).toUpperCase()}${next.slice(1)}` : next;
  });
}

function keepOutputTypeCase(text) {
  return String(text || "").replace(/\blinkedin(\s+posts?)\b/gi, (_all, rest) => `LinkedIn${rest}`);
}

export function styleFeatureCopy(text, houseStyle) {
  const choices = resolveStyleChoices(houseStyle || {});
  const swapped = mapOutsideQuoted(keepOutputTypeCase(text), sayTodaysSources);
  const spelled = applyFeatureSpelling(swapped, choices.spelling);
  const numbered = mapOutsideQuoted(spelled, (chunk) => spellLargeNumberWords(chunk, choices));
  return draftHouseStyleReport(numbered, { houseStyle: choices, styleChoices: choices }).text;
}

export function fitPanelLine(text) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const sentence = raw.split(/(?<=[.!?])\s+/)[0].trim();
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length <= PANEL_LINE_WORDS) {
    return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
  }
  console.error("[past-finals] panel line was cut to 30 words", words.length);
  const cut = words.slice(0, PANEL_LINE_WORDS).join(" ");
  return /[.!?]$/.test(cut) ? cut : `${cut}.`;
}

function descriptionForModel(row, sourcesText, investment) {
  const company = String((namesOf(row)[0] || investment || "")).trim();
  if (!company || !sameSubject(row, subjectContext(investment, sourcesText))) return "";
  const keepFigures = new Set(detailKeysIn(sourcesText).filter((item) => item.key.startsWith("figure:")).map((item) => item.key));
  for (const piece of splitSentences(row?.text)) {
    const sentence = standingDescriptionFromPastSentence(piece, company, sourcesText, keepFigures);
    if (sentence) return sentence;
  }
  return "";
}

/** Sentences a same-investment past text may contribute. Callers: pastFinalGuidance, senseMessages. */
export function carryOverSentences(finals, sourcesText, investment) {
  const out = [];
  for (const row of Array.isArray(finals) ? finals : []) {
    const sentence = descriptionForModel(row, sourcesText, investment);
    if (sentence && !out.includes(sentence)) out.push(sentence);
  }
  return out;
}

export function pastFinalGuidance(rows, sourcesText = "", { investment } = {}) {
  const list = Array.isArray(rows) ? rows.filter((row) => row && typeof row.text === "string" && row.text.trim() && row.relation !== "different" && row.used !== false) : [];
  if (!list.length) return "";
  if (!String(sourcesText || "").trim()) console.error("[past-finals] today's sources were empty while past texts were in use");
  const lines = list.map((row, index) => {
    const cross = !sameSubject(row, subjectContext(investment, sourcesText));
    const description = cross ? "" : descriptionForModel(row, sourcesText, investment);
    const use = cross
      ? "This text is about a different company. Borrow its structure, order, and tone only. Do not reuse a fact, a figure, a name, or a description from it."
      : row.relation === "opposite"
        ? "Borrow the order of topics only. Do not reuse its wording."
        : "Borrow its structure, the order of topics, its tone, and recurring phrasing.";
    const place = description ? ` Place this once, in its own sentence after the news: ${description}` : "";
    const because = typeof row.because === "string" && row.because.trim() ? ` ${row.because.trim()}` : "";
    return `${index + 1}. ${row.label || row.title || "Past final"}. ${use}${because}${place}\n${row.text.trim()}`;
  });
  return [
    "Past finals (lowest authority):",
    "Follow a past final only where the writer's instructions, the writing rules, the house style, and the structure of this type of text leave room. Where a past final contradicts any of those, drop that habit.",
    "A past final teaches how to write: structure, the order of topics, tone, and recurring phrasing. Today's sources decide what is said. The first sentence after any greeting or press-release headline states the news today's sources state. A past text about a different company supplies structure and tone only.",
    "Anything the draft asserts about the company, the transaction, or the world must rest on today's sources. A sentence that adds a fact, a plan, a priority, an opinion, a characterisation, or a causal link the sources do not state is left out. Keep each fact today's sources state unless the length limit forces a cut, including a nil statement such as no investments or no distributions when the sources say so. Do not invent a filler in place of a source fact. Do not expand a cause beyond the words today's sources use. Say each fact once. Leave out an assertion that only a past text provides, unless the text would read incomplete without it. What the company or fund is, when today's sources do not state it and the past text is about that same investment, is given below as an input. Place that sentence once after the news. An assertion that is kept is marked for the writer to check. Mark a passage only when today's sources do not support its meaning. A paraphrase whose meaning today's sources already state is not a carry-over.",
    ...lines,
  ].join("\n\n");
}

function modelLine(found) {
  const explanation = typeof found?.explanation === "string" ? found.explanation.trim() : "";
  const because = typeof found?.because === "string" ? found.because.trim() : "";
  return plainPastFinalLine(explanation || because);
}

export function applySuitability(selected, judgment) {
  const usable = [];
  const dropped = [];
  const rows = Array.isArray(judgment?.finals) ? judgment.finals : [];
  for (const row of Array.isArray(selected) ? selected : []) {
    const found = rows.find((item) => item?.reviewId === row.reviewId);
    const relation = found?.relation;
    const explanation = modelLine(found);
    if (relation !== "same" && relation !== "opposite" && relation !== "different") {
      console.error("[past-finals] suitability was not read", row.reviewId);
      dropped.push({
        ...row,
        used: false,
        explanation: "This past final was not compared with today's sources, so it was not used.",
      });
      continue;
    }
    if (!explanation) console.error("[past-finals] panel line was not returned", row.reviewId);
    if (relation === "different") {
      dropped.push({
        ...row,
        used: false,
        relation,
        because: explanation,
        explanation: explanation || `Not used: your ${row.title || "past text"} is a different kind of text.`,
      });
      continue;
    }
    usable.push({ ...row, relation, because: explanation, explanation });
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

const FAILURE_CODES = new Set([
  "news_not_first",
  "date_rule",
  "missing_source_fact",
  "unsupported_assertion",
  "repeated_information",
  "resulting_amount_shown",
  "instruction_not_followed",
]);

function statedFalse(value) {
  return value === false || value === "false";
}

function statedTrue(value) {
  return value === true || value === "true";
}

function failureRow(code, which) {
  const row = { code };
  const named = typeof which === "string" ? which.trim() : "";
  if (named) row.which = named;
  return row;
}

function pushFailure(out, seen, code, which) {
  if (!FAILURE_CODES.has(code)) return;
  const row = failureRow(code, which);
  const key = `${row.code}|${row.which || ""}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push(row);
}

/**
 * The model lists the evidence. These codes are that list, not a rewrite of the draft.
 * A missing list is logged. It is not treated as a pass.
 */
export function failuresFromEvidence(raw, { movementOnly = false } = {}) {
  const out = [];
  const seen = new Set();
  const facts = Array.isArray(raw?.facts) ? raw.facts : null;
  if (!facts) console.error("[past-finals] sense check returned no fact list");
  else if (!facts.length) console.error("[past-finals] sense check fact list was empty");
  else {
    for (const item of facts) {
      if (!item || !statedFalse(item.present) || statedTrue(item.cut)) continue;
      const fact = typeof item.fact === "string" ? item.fact.trim() : "";
      if (!fact) {
        console.error("[past-finals] a missing fact had no words");
        continue;
      }
      pushFailure(out, seen, "missing_source_fact", fact);
    }
  }
  const sentences = Array.isArray(raw?.sentences) ? raw.sentences : null;
  if (!sentences) console.error("[past-finals] sense check returned no sentence list");
  else {
    for (const item of sentences) {
      if (String(item?.support || "").trim() !== "unsupported") continue;
      const words = typeof item?.words === "string" && item.words.trim()
        ? item.words.trim()
        : (typeof item?.sentence === "string" ? item.sentence.trim() : "");
      if (!words) {
        console.error("[past-finals] an unsupported sentence had no words");
        continue;
      }
      pushFailure(out, seen, "unsupported_assertion", words);
    }
  }
  for (const item of Array.isArray(raw?.repeats) ? raw.repeats : []) {
    const which = typeof item === "string" ? item.trim() : String(item?.which || item?.text || "").trim();
    if (which) pushFailure(out, seen, "repeated_information", which);
  }
  if (movementOnly) {
    for (const item of Array.isArray(raw?.resultingAmounts) ? raw.resultingAmounts : []) {
      const which = typeof item === "string" ? item.trim() : String(item?.which || "").trim();
      if (which) pushFailure(out, seen, "resulting_amount_shown", which);
    }
  }
  if (statedTrue(raw?.newsNotFirst)) pushFailure(out, seen, "news_not_first", raw?.newsSentence);
  if (statedTrue(raw?.dateRuleBroken)) pushFailure(out, seen, "date_rule", raw?.dateSentence);
  for (const item of Array.isArray(raw?.instructionMisses) ? raw.instructionMisses : []) {
    const which = typeof item === "string" ? item.trim() : "";
    if (which) pushFailure(out, seen, "instruction_not_followed", which);
  }
  return out;
}

const PLACEHOLDER_MARK = /\[(?:QUOTE|BOILERPLATE|City|Date|Speaker Name|Title|Firm Name)\b[^\]]*\]/gi;

export function placeholderFailures(draft) {
  const out = [];
  const seen = new Set();
  for (const match of String(draft || "").matchAll(PLACEHOLDER_MARK)) {
    pushFailure(out, seen, "unsupported_assertion", match[0]);
  }
  return out;
}

export function excuseMovementOmissions(failures, { movementOnly = false, sourcesText = "", draft = "" } = {}) {
  if (!movementOnly) return Array.isArray(failures) ? failures : [];
  const source = String(sourcesText || "");
  const body = String(draft || "");
  if (!/\d+(?:\.\d+)?\s*%/.test(body)) return Array.isArray(failures) ? failures : [];
  return (Array.isArray(failures) ? failures : []).filter((item) => {
    if (item.code !== "missing_source_fact") return true;
    const which = String(item.which || "");
    const amount = which.match(/\b([A-Z]{3}\s+[\d,]+(?:\.\d+)?(?:\s+(?:million|billion|thousand))?)/);
    if (!amount) return true;
    const escaped = amount[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return !new RegExp(`\\bto\\s+${escaped}\\b`, "i").test(source);
  });
}

export function withoutCarryOverFailures(failures, finals, sourcesText, investment) {
  const lines = carryOverSentences(finals, sourcesText, investment).map((sentence) => sentence.toLowerCase().replace(/[.!?]+$/g, "").trim()).filter(Boolean);
  return (Array.isArray(failures) ? failures : []).filter((item) => {
    if (item.code !== "unsupported_assertion" && item.code !== "missing_source_fact") return true;
    const which = String(item.which || "").toLowerCase().replace(/[.!?]+$/g, "").trim();
    if (!which) return true;
    return !lines.some((line) => line.includes(which) || which.includes(line));
  });
}

export function combineCheckFailures(raw, { movementOnly = false, draft = "" } = {}) {
  const out = [];
  const seen = new Set();
  for (const item of [
    ...failuresFromEvidence(raw, { movementOnly }),
    ...normaliseFailures(raw?.failures),
    ...placeholderFailures(draft),
  ]) {
    pushFailure(out, seen, item.code, item.which);
  }
  return out;
}

export function normaliseFailures(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of rows) {
    const code = typeof item === "string" ? item.trim() : String(item?.code || "").trim();
    if (!FAILURE_CODES.has(code)) continue;
    const which = item && typeof item === "object" && typeof item.which === "string" ? item.which.trim() : "";
    const row = { code };
    if (which) row.which = which;
    out.push(row);
  }
  return out;
}

export function normaliseSense(raw) {
  // B660i: the judgement call no longer returns pass. Absence means pass.
  const pass = raw && Object.prototype.hasOwnProperty.call(raw, "pass")
    ? raw.pass === true
    : true;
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
  const listed = Array.isArray(raw?.carried) ? raw.carried : (Array.isArray(raw?.descriptions) ? raw.descriptions : []);
  const carried = listed
    .map((item) => ({
      sentence: typeof item?.sentence === "string" ? item.sentence.trim() : "",
      reviewId: typeof item?.reviewId === "string" ? item.reviewId.trim() : "",
    }))
    .filter((item) => item.sentence);
  const generic = /^read this draft against today's sources before you use it\.?$/i.test(rawLine);
  const shown = generic ? "" : lookAt;
  if (!pass && !shown) console.error("[past-finals] sense check gave no line");
  const borrowed = typeof raw?.borrowed === "string" ? raw.borrowed.trim() : "";
  const setAside = typeof raw?.setAside === "string" ? raw.setAside.trim() : "";
  const why = typeof raw?.why === "string" ? raw.why.trim() : "";
  return { pass, lookAt: shown, reasons, methodologySection, finals, carried, descriptions: carried, borrowed, setAside, why, failures: normaliseFailures(raw?.failures) };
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

const NAME_GLUE = new Set(["during", "after", "before", "following", "over", "under", "within", "across", "since", "until", "from", "with", "into", "about", "around", "near", "including", "between"]);

/** A name is present when today's sources contain it, in any case, including inside a longer phrase. */
export function nameInSources(phrase, sourcesText) {
  const source = String(sourcesText || "").toLowerCase();
  const words = String(phrase || "").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || !source) return false;
  for (let i = 0; i < words.length; i += 1) {
    const slice = words.slice(i);
    if (slice.length < 2) break;
    if (NAME_GLUE.has(slice[0].toLowerCase()) && i === 0) continue;
    if (source.includes(slice.join(" ").toLowerCase())) return true;
  }
  return false;
}

function leakMessage(phrase, title) {
  return `"${phrase}" comes from your ${title} and isn't in today's sources. Check it, or add a source that backs it.`;
}

function detailKind(key) {
  if (String(key || "").startsWith("figure:")) return "figure";
  if (String(key || "").startsWith("date:")) return "date";
  if (String(key || "").startsWith("name:")) return "name";
  return "";
}

/** The Review element that covers the same draft span, when there is one. */
function reviewElementFor(item, elements) {
  const kind = detailKind(item?.key);
  if (!kind || !item) return null;
  return (Array.isArray(elements) ? elements : []).find((element) => (
    element?.kind === kind
    && Number.isFinite(element.start)
    && Number.isFinite(element.end)
    && element.start < item.end
    && item.start < element.end
  )) || null;
}

/**
 * B668. "In today's sources" uses Review's figure, date and name matching
 * (elementFound / extractElements). Dates still accept the transaction date
 * and coarser/finer covering that detailKeysIn already used, for month-only
 * forms Review does not extract. Callers of leakCheck: completePastFinals
 * (lib/past-finals-draft.mjs) and the B656 / B656a / B660 / B668 tests.
 */
function detailInText(item, element, text, { allowTransactionDate = false, transactionDate = "" } = {}) {
  const body = typeof text === "string" ? text : "";
  if (item?.when) {
    if (element && elementFound(element, body)) return true;
    const dates = detailKeysIn(body).filter((entry) => entry.when).map((entry) => entry.when);
    if (allowTransactionDate) {
      const stated = looseDate(transactionDate);
      if (stated) dates.push(stated);
    }
    return dates.some((when) => dateCovers(when, item.when));
  }
  if (element) return elementFound(element, body);
  if (item?.key?.startsWith("name:")) {
    return nameInSources(item.phrase, body) || body.toLowerCase().includes(String(item.phrase || "").toLowerCase());
  }
  return detailKeysIn(body).some((entry) => entry.key === item.key);
}

export function leakCheck({ draft, finals, sourcesText, transactionDate } = {}) {
  const source = typeof draft === "string" ? draft : "";
  const today = typeof sourcesText === "string" ? sourcesText : "";
  const inDraft = detailKeysIn(source);
  const reviewElements = extractElements(source, source, today);
  const rows = Array.isArray(finals) ? finals : [];
  const leaks = [];
  const seen = new Set();
  for (const item of inDraft) {
    if (seen.has(item.key)) continue;
    const element = reviewElementFor(item, reviewElements);
    if (detailInText(item, element, today, { allowTransactionDate: true, transactionDate })) continue;
    const row = rows.find((final) => detailInText(item, element, final?.text || "")) || null;
    if (!row) continue;
    seen.add(item.key);
    const title = pastTextShortForm(row);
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

function mentionsAccuracy(text) {
  return /\b(inaccuracies|inaccuracy|accuracy|accurate|accurately)\b/i.test(String(text || ""));
}

function carriedLine(carried) {
  if (!carried) return "";
  const title = carried.title || "past text";
  return `A sentence from your ${title} was carried over and is marked for you to check.`;
}

function ensureCarried(text, carried) {
  if (!carried) return typeof text === "string" ? text : "";
  const line = carriedLine(carried, []);
  const denied = /set aside (?:a |the |its )?description|avoids reusing|did not reuse|without reusing|not reused|leaving aside its|left aside its|no unsupported|nothing was carried|no sentences were carried/i;
  const parts = String(text || "").split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter((part) => part && !denied.test(part) && !assertsSourceOnly(part));
  const body = parts.join(" ");
  if (/was carried over and is marked|was reused and is marked/i.test(body)) return body;
  return body ? `${line} ${body}` : line;
}

/** One plain sentence when the judge does not return a usable section. */
export function methodologyFallback(usable, carried) {
  const rows = Array.isArray(usable) ? usable : [];
  const titles = rows.map((row) => String(row?.title || "").trim()).filter(Boolean);
  const named = titles.length ? titles.join(" and ") : "past texts";
  const extra = carried ? ` ${carriedLine(carried, rows)}` : "";
  if (rows.some((row) => row.relation === "opposite")) {
    if (carried) return `This draft followed only the order of topics in your ${named}, because the news runs the other way.${extra}`;
    return `This draft followed only the order of topics in your ${named}, because the news runs the other way, and the wording comes from today's sources.`;
  }
  if (carried) return `This draft followed the structure and tone of your ${named}.${extra}`;
  return `This draft followed the structure and tone of your ${named}, using only today's facts.`;
}

/** One sentence naming each past text once. It does not repeat the panel. */
export function pastTextsSentence(usable) {
  const names = (Array.isArray(usable) ? usable : []).map((row) => pastTextShortForm(row)).filter(Boolean);
  if (!names.length) return "";
  if (names.length === 1) return `The draft follows your ${names[0]}.`;
  const last = names[names.length - 1];
  return `The draft follows your ${names.slice(0, -1).join(", your ")} and your ${last}.`;
}

export function composeMethodologySection({ prose, usable, carried } = {}) {
  const sentence = pastTextsSentence(usable);
  if (sentence) return { text: sentence, fallback: false };
  const model = typeof prose === "string" ? prose.trim() : "";
  const words = model ? model.split(/\s+/).filter(Boolean) : [];
  let chosen = "";
  let fallback = false;
  if (model && !mentionsAccuracy(model) && words.length >= 12) {
    chosen = model;
  } else {
    if (model && mentionsAccuracy(model)) {
      console.error("[past-finals] methodology section mentioned accuracy");
    } else {
      console.error("[past-finals] methodology section fell back");
    }
    chosen = methodologyFallback(usable, carried);
    fallback = true;
  }
  return { text: fitMethodologySection(ensureCarried(chosen, carried)), fallback };
}

export function methodologySectionFrom(args) {
  return composeMethodologySection(args).text;
}

/**
 * A quote in a judge sentence is replaced with the draft's own span when the
 * same words are there. Case and punctuation stay as the draft wrote them.
 */
export function restoreDraftQuotes(line, draft) {
  const text = String(line || "");
  const source = String(draft || "");
  if (!text || !source) return text;
  return text.replace(/"([^"]+)"/g, (full, quoted) => {
    const exact = quoteSpan(source, quoted);
    return exact ? `"${exact}"` : full;
  });
}

function quoteSpan(source, quoted) {
  if (source.includes(quoted)) return quoted;
  const folded = source.toLowerCase().indexOf(String(quoted).toLowerCase());
  if (folded >= 0) return source.slice(folded, folded + quoted.length);
  const words = String(quoted).match(/[A-Za-z0-9]+/g) || [];
  if (words.length < 3) return "";
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^A-Za-z0-9]+");
  const match = new RegExp(pattern, "i").exec(source);
  return match ? match[0] : "";
}

const SOURCE_BOUND = /\b(sources?|today(?:'s|s)?)\b/i;
const SOURCE_EXCLUSIVE = /\b(only|solely|strictly|exclusively)\b|\bno\b[\s\S]{0,80}\bbeyond\b|\bnothing\b[\s\S]{0,60}\b(?:beyond|outside|other than)\b|\b(?:not|nothing|no)\b[\s\S]{0,40}\b(?:introduced|added)\b|\bbeyond those\b/i;
const SOURCE_ABOUT = /\b(figures?|claims?|facts?|information|details?|content|material|draft|text|commentary|wording|names?|dates?|introduced|added|invented|presented|presents|contains|uses|used|based|drawn|taken)\b/i;

/** A sentence that says the draft's contents came only from the source. Meaning, not a phrase list. */
export function assertsSourceOnly(sentence) {
  const text = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!text || !SOURCE_BOUND.test(text) || !SOURCE_EXCLUSIVE.test(text)) return false;
  return SOURCE_ABOUT.test(text);
}

export function withoutFalseSourceClaim(note, untrue) {
  if (!untrue) return typeof note === "string" ? note : "";
  const parts = String(note || "").split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = parts.filter((part) => !assertsSourceOnly(part));
  if (kept.length !== parts.length) console.error("[past-finals] methodology note claimed only source facts");
  return kept.join(" ").trim();
}

export function plainPastFinalLine(text) {
  const line = String(text || "").trim();
  if (!line) return "";
  const prepared = sayTodaysSources(line);
  return prepared.replace(/\b(today's\s+sources?|sources?)\b/gi, (word) => {
    if (/^today/i.test(word)) return word;
    const next = /sources/i.test(word) ? "texts" : "text";
    const capital = word[0] === word[0].toUpperCase();
    return capital ? next[0].toUpperCase() + next.slice(1) : next;
  });
}

const NOTE_TOPICS = [
  [/\bvaluation\b/i, /\bvaluation\b/i],
  [/\bIRR\b/, /\bIRR\b/],
  [/\bDPI\b/, /\bDPI\b/],
  [/\bTVPI\b/, /\bTVPI\b/],
  [/\bMOIC\b/, /\bMOIC\b/],
  [/\bmultiple\b/i, /\bmultiple\b/i],
];

/** Drop a note sentence that describes a topic the draft does not contain. */
export function noteOnlyAboutDraft(note, draft) {
  const body = String(draft || "");
  const parts = String(note || "").split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = parts.filter((part) => NOTE_TOPICS.every(([noteRe, draftRe]) => !noteRe.test(part) || draftRe.test(body)));
  if (kept.length !== parts.length) console.error("[past-finals] methodology note described something absent from the draft");
  return kept.join(" ").trim();
}

export function leaksStillInDraft(draft, leaks) {
  const source = typeof draft === "string" ? draft : "";
  const present = detailKeysIn(source);
  const keys = new Set(present.map((item) => item.key));
  return (Array.isArray(leaks) ? leaks : []).flatMap((item) => {
    if (String(item?.key || "").startsWith("description:")) {
      const phrase = typeof item.phrase === "string" ? item.phrase : "";
      const at = phrase ? source.indexOf(phrase) : -1;
      if (at < 0) return [];
      return [{ ...item, start: at, end: at + phrase.length }];
    }
    if (!item?.key || !keys.has(item.key)) return [];
    const again = present.find((detail) => detail.key === item.key);
    return [again ? { ...item, phrase: again.phrase, start: again.start, end: again.end } : item];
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

/** Marked version body only. No draft fallback, no drafting cap, no 20,000-character cut. */
export function markedVersionText(versions, versionId) {
  if (!versionId) return "";
  const rows = asArray(versions);
  const marked = rows.find((row) => row?.id === versionId);
  return typeof marked?.text === "string" ? marked.text.trim() : "";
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
    const versionId = finality?.versionId || "";
    const investments = asArray(row?.investments).map((name) => String(name || "").trim()).filter(Boolean);
    const portfolioCompanies = asArray(row?.portfolioCompanies ?? row?.portfolio_companies)
      .map((name) => String(name || "").trim())
      .filter(Boolean);
    const outputType = normalizeOutputType(row?.outputType || row?.output_type || "");
    const textType = typeof row?.textType === "string" ? row.textType : (row?.text_type || "");
    const fullText = markedVersionText(row?.versions, versionId);
    const text = finalVersionText(row?.draftText ?? row?.draft_text, row?.versions, versionId);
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
      portfolioCompanies,
      asAt: typeof row?.asAt === "string" ? row.asAt : (row?.as_at || ""),
      markedAt: finality?.markedAt || null,
      versionId,
      redCount: finality?.redCount == null ? 0 : Number(finality.redCount),
      title,
      text: capped.text,
      fullText,
      wordCount: countWords(fullText),
    };
    candidate.label = finalLabel(candidate, dates);
    return candidate;
  }).filter((row) => row.reviewId);
}

/**
 * B670. Marked final wording only: one version's id+text from the current
 * mark_final event. Never pulls versions[].review, analysisResult, or cards.
 * Callers: loadPastFinalCandidates (GET /api/past-finals, Generate, Rewrite).
 */
export const PAST_FINAL_READ_SQL = `
with marked as (
  select e.review_id,
         e.version_id,
         row_number() over (partition by e.review_id order by e.id desc) as rn
    from text_status_events e
   where e.account_id = $1
     and e.action = 'mark_final'
     and not exists (
       select 1
         from text_status_events later
        where later.review_id = e.review_id
          and later.account_id = e.account_id
          and later.id > e.id
          and later.action = 'reopen'
     )
)
select r.review_id,
       r.text_name,
       case
         when coalesce((
           select nullif(trim(v->>'text'), '')
             from jsonb_array_elements(coalesce(r.state->'versions', '[]'::jsonb)) v
            where v->>'id' = m.version_id
            limit 1
         ), '') = ''
         then left(coalesce(r.state->>'draftText', ''), 20000)
         else ''
       end as draft_text,
       coalesce(r.state->>'scenario', '') as text_type,
       coalesce(r.state->'selectedTypes'->>0, '') as output_type,
       coalesce(r.state->'textTags'->'investments', '[]'::jsonb) as investments,
       coalesce(r.state->'textTags'->'portfolioCompanies', '[]'::jsonb) as portfolio_companies,
       coalesce(r.state->'asAt'->>'date', '') as as_at,
       coalesce((
         select jsonb_build_array(jsonb_build_object(
           'id', v->>'id',
           'text', v->>'text'
         ))
           from jsonb_array_elements(coalesce(r.state->'versions', '[]'::jsonb)) v
          where v->>'id' = m.version_id
          limit 1
       ), '[]'::jsonb) as versions,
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
  inner join marked m on m.review_id = r.review_id and m.rn = 1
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

/** Library list row: full marked version, not the drafting cap. */
export function publicLibraryFinal(row) {
  const text = typeof row?.fullText === "string" ? row.fullText : (typeof row?.text === "string" ? row.text : "");
  return {
    reviewId: row.reviewId,
    title: row.title,
    label: row.label,
    text,
    versionId: row.versionId || "",
    investments: Array.isArray(row.investments) ? row.investments : [],
    portfolioCompanies: Array.isArray(row.portfolioCompanies) ? row.portfolioCompanies : [],
    textType: row.textType,
    textTypeLabel: row.textTypeLabel,
    outputType: row.outputType || "",
    outputLabel: row.outputLabel,
    asAt: row.asAt || "",
    markedAt: row.markedAt || null,
    wordCount: countWords(text),
  };
}

/**
 * Finals with a marked version body. Empty marked text is omitted and logged.
 * Callers: api/past-finals.js.
 */
export function libraryFromCandidates(candidates) {
  const out = [];
  for (const row of Array.isArray(candidates) ? candidates : []) {
    if (!row || row.final !== true) continue;
    const text = typeof row.fullText === "string" ? row.fullText.trim() : "";
    if (!text) {
      console.error("[past-finals] library omitted a final with no marked text", row.reviewId || "");
      continue;
    }
    out.push(publicLibraryFinal({ ...row, fullText: text }));
  }
  return out;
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
