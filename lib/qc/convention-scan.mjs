/**
 * B691. House-style notes for the five convention choices.
 * Wired from exit-gate (not stamped), like range and growth notes.
 * Exact phrase swaps carry preferred/surface for one-click Accept.
 * Oxford comma stays a flag only: On keeps the scan note and adds a
 * judgement line; Off drops the note.
 */
import { quotationRanges } from "./mechanics-scan.mjs";
import { resolveStyleChoices } from "../style-guide/render.mjs";
import { MANAGER_FORMS } from "../style-guide/auto-fix.mjs";

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function insideQuote(start, end, ranges) {
  return ranges.some(([from, to]) => start >= from && end <= to);
}

function collect(text, pattern, buildReplacement) {
  const quoted = quotationRanges(text);
  const hits = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    const end = start + match[0].length;
    if (insideQuote(start, end, quoted)) continue;
    const replacement = buildReplacement(match);
    if (replacement == null || replacement === match[0]) continue;
    hits.push({ quote: match[0], start, end, replacement });
  }
  return hits;
}

function titleCasePhrase(phrase, sample) {
  if (!sample || sample[0] !== sample[0].toUpperCase()) return phrase;
  return phrase.replace(/\b([a-z])/g, (ch) => ch.toUpperCase());
}

export function findManagerTermNotes(statement, houseStyle) {
  const text = typeof statement === "string" ? statement : "";
  if (!text.trim()) return [];
  const choices = resolveStyleChoices(houseStyle);
  const targetId = choices.managerTerm;
  const target = MANAGER_FORMS[targetId] || MANAGER_FORMS.manager;
  // Flag every other firm-term form, including bare "manager(s)". Auto-fix
  // never rewrites these; the writer accepts one instance at a time.
  const sources = Object.keys(MANAGER_FORMS).filter((id) => id !== targetId);
  const hits = [];
  for (const id of sources) {
    const form = MANAGER_FORMS[id];
    const plural = new RegExp(`\\b${form.plural.replace(/ /g, "\\s+")}\\b`, "gi");
    const singular = new RegExp(`\\b${form.singular.replace(/ /g, "\\s+")}\\b`, "gi");
    hits.push(...collect(text, plural, (match) => titleCasePhrase(target.plural, match[0])));
    hits.push(...collect(text, singular, (match) => titleCasePhrase(target.singular, match[0])));
  }
  hits.sort((a, b) => a.start - b.start);
  // Longer phrases first when spans nest (e.g. "portfolio manager" vs "manager").
  const kept = [];
  for (const hit of hits) {
    if (kept.some((row) => hit.start >= row.start && hit.end <= row.end)) continue;
    kept.push(hit);
  }
  return kept.map((hit) => ({
    id: `manager_term_${hit.start}`,
    ruleId: "general_partner",
    surface: hit.quote,
    preferred: hit.replacement,
    message: `Write ${hit.replacement} for the firm running a fund (${hit.quote} → ${hit.replacement}).`,
  }));
}

export function findComparablesNotes(statement, houseStyle) {
  const text = typeof statement === "string" ? statement : "";
  if (!text.trim()) return [];
  const choices = resolveStyleChoices(houseStyle);
  const wantListed = choices.comparables === "listed";
  const pattern = wantListed
    ? /\bpublic\s+market\s+comparables\b/gi
    : /\blisted\s+comparables\b/gi;
  const replacement = wantListed ? "listed comparables" : "public market comparables";
  return collect(text, pattern, () => replacement).map((hit) => ({
    id: `comparables_${hit.start}`,
    ruleId: "public_market_comparables",
    surface: hit.quote,
    preferred: hit.replacement,
    message: `Write ${hit.replacement} (${hit.quote} → ${hit.replacement}).`,
  }));
}

export function findYearOnYearNotes(statement, houseStyle) {
  const text = typeof statement === "string" ? statement : "";
  if (!text.trim()) return [];
  const choices = resolveStyleChoices(houseStyle);
  const bridge = choices.yearOnYear === "over" ? "over" : "on";
  const other = bridge === "over" ? "on" : "over";
  const pattern = new RegExp(`\\b(year|quarter|month)(?:[\\s-]+)${other}(?:[\\s-]+)\\1\\b`, "gi");
  return collect(text, pattern, (match) => {
    const word = match[1];
    const base = word.toLowerCase();
    const offset = match.index;
    const after = text.slice(offset + match[0].length);
    const beforeNoun = /^\s+(?!and\b|or\b|but\b|the\b|a\b|an\b|of\b|to\b|in\b|for\b|with\b|from\b|by\b|as\b|is\b|was\b|were\b|are\b|be\b)[a-z]/i.test(after);
    const form = beforeNoun ? `${base}-${bridge}-${base}` : `${base} ${bridge} ${base}`;
    return match[0][0] === match[0][0].toUpperCase() ? form[0].toUpperCase() + form.slice(1) : form;
  }).map((hit) => ({
    id: `year_on_year_${hit.start}`,
    ruleId: "year_on_year",
    surface: hit.quote,
    preferred: hit.replacement,
    message: `Write ${hit.replacement} (${hit.quote} → ${hit.replacement}).`,
  }));
}

export function findCountryAbbrevNotes(statement, houseStyle) {
  const text = typeof statement === "string" ? statement : "";
  if (!text.trim()) return [];
  const choices = resolveStyleChoices(houseStyle);
  const wantDotted = choices.countryAbbrev === "dotted";
  const hits = wantDotted
    ? [
      ...collect(text, /\bUS\b/g, () => "U.S."),
      ...collect(text, /\bUK\b/g, () => "U.K."),
    ]
    : [
      ...collect(text, /\bU\.S\./g, () => "US"),
      ...collect(text, /\bU\.K\./g, () => "UK"),
    ];
  hits.sort((a, b) => a.start - b.start);
  return hits.map((hit) => ({
    id: `country_abbrev_${hit.start}`,
    ruleId: "country_abbreviation",
    surface: hit.quote,
    preferred: hit.replacement,
    message: `Write ${hit.replacement} (${hit.quote} → ${hit.replacement}).`,
  }));
}

const OXFORD_JUDGEMENT =
  "Finding the right spot needs judgement, so there is no automatic fix.";

function concernCode(row) {
  return String(row?.concernCode || row?.rule || row?.ruleId || "").trim();
}

function commaPositionClear(row) {
  const spans = Array.isArray(row?.span) ? row.span : [];
  return spans.some((span) => (
    Number.isInteger(span?.startChar)
    && Number.isInteger(span?.endChar)
    && span.endChar > span.startChar
  ));
}

function withOxfordJudgement(row) {
  const base = clean(row?.message || row?.note || row?.concernText || row?.text || "");
  if (!base) return row;
  if (base.includes(OXFORD_JUDGEMENT)) return row;
  const message = `${base} ${OXFORD_JUDGEMENT}`;
  return {
    ...row,
    message,
    note: message,
    concernText: message,
    text: message,
    judgement: true,
  };
}

/**
 * Append convention notes and gate Oxford comma by the account choice.
 */
export function applyConventionNotesToCard(card, { houseStyle } = {}) {
  const statement = clean(card?.statement || card?.text || "");
  const choices = resolveStyleChoices(houseStyle || card?.houseStyle);
  let existing = Array.isArray(card?.houseStyleConcerns) ? card.houseStyleConcerns.slice() : [];

  if (choices.oxfordComma === "off") {
    existing = existing.filter((row) => concernCode(row) !== "oxford_comma");
  } else {
    existing = existing.map((row) => (
      concernCode(row) === "oxford_comma" && !commaPositionClear(row) ? withOxfordJudgement(row) : row
    ));
  }

  const found = [
    ...findManagerTermNotes(statement, choices),
    ...findComparablesNotes(statement, choices),
    ...findYearOnYearNotes(statement, choices),
    ...findCountryAbbrevNotes(statement, choices),
  ];
  const ids = new Set(existing.map((row) => row?.id || row?.message));
  const added = [];
  for (const note of found) {
    if (ids.has(note.id) || ids.has(note.message)) continue;
    added.push({
      id: note.id,
      ruleId: note.ruleId,
      concernCode: note.ruleId,
      kind: "house_convention",
      message: note.message,
      note: note.message,
      concernText: note.message,
      text: note.message,
      surface: note.surface,
      quote: note.surface,
      preferred: note.preferred,
      proposedChange: note.preferred,
      severity: "note",
    });
  }
  if (!added.length && existing === card?.houseStyleConcerns) return card;
  if (!added.length && existing.length === (card?.houseStyleConcerns || []).length) {
    const same = existing.every((row, index) => row === card.houseStyleConcerns[index]);
    if (same) return card;
  }
  return {
    ...card,
    houseStyleConcerns: [...existing, ...added],
  };
}
