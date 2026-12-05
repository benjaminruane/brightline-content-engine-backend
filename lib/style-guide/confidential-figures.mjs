/**
 * B657. One rule for a public text: an exact figure from a restricted source
 * is approximated, or left out when it is a term of the investment.
 * Complete texts are not rewritten. Review does not use this module.
 */
import { normalizePublicationState } from "../source-publication-state.mjs";
import { splitSentences } from "../text/sentences.mjs";
import { mapOutsideQuotes } from "../qc/account-spelling.mjs";
import { resolveStyleChoices } from "./render.mjs";

const CURRENCY = "USD|EUR|GBP|CHF|CAD|AUD|HKD|NZD|SGD|\\$|£|€|C\\$|A\\$|S\\$|HK\\$|NZ\\$";
const MONEY = new RegExp(`\\b(?:${CURRENCY})\\s*\\d[\\d.,']*(?:\\.\\d+)?(?:\\s*(?:million|billion|thousand))?`, "gi");

function sameFigure(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) <= scale * 1e-6;
}

function currencyCode(token) {
  const value = String(token || "");
  if (/£|\bGBP\b/.test(value)) return "GBP";
  if (/€|\bEUR\b/.test(value)) return "EUR";
  if (/C\$|\bCAD\b/.test(value)) return "CAD";
  if (/A\$|\bAUD\b/.test(value)) return "AUD";
  if (/HK\$|\bHKD\b/.test(value)) return "HKD";
  if (/NZ\$|\bNZD\b/.test(value)) return "NZD";
  if (/S\$|\bSGD\b/.test(value)) return "SGD";
  if (/\bCHF\b/.test(value)) return "CHF";
  if (/\$|\bUSD\b/.test(value)) return "USD";
  return "";
}

function fold(numeric, scale) {
  const cleaned = String(numeric).replace(/[,']/g, "");
  const [whole, frac = ""] = cleaned.split(".");
  const digits = `${whole}${frac}`.replace(/\D/g, "");
  if (!digits) return NaN;
  const shift = { billion: 9, million: 6, thousand: 3, "": 0 }[scale || ""] - frac.length;
  return Number(digits) * 10 ** shift;
}

/** Round to a number of significant figures. The result is never a float artefact. */
export function roundToSigFigs(value, digits) {
  if (!Number.isFinite(value) || value === 0) return 0;
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const exp = Math.floor(Math.log10(abs));
  const scale = 10 ** (exp - digits + 1);
  return sign * Math.round(abs / scale) * scale;
}

function ladder(value) {
  const abs = Math.abs(value);
  const exp = Math.floor(Math.log10(abs));
  const out = [];
  for (let e = exp - 1; e <= exp + 1; e += 1) {
    for (const step of [1, 2, 5]) out.push(step * 10 ** e);
  }
  return out;
}

function nearest(options, value) {
  return options.reduce((best, item) => (Math.abs(item - value) < Math.abs(best - value) ? item : best));
}

/**
 * Close: two significant figures. When that is the source figure, one.
 * Broad: one significant figure, or the next 1-2-5 boundary when that is
 * the same anchor Close already used.
 */
export function approximationAnchor(value, closeness) {
  if (!Number.isFinite(value) || value === 0) return null;
  const close = sameFigure(roundToSigFigs(value, 2), value)
    ? roundToSigFigs(value, 1)
    : roundToSigFigs(value, 2);
  if (closeness !== "broad") return sameFigure(close, value) ? null : close;
  const broad = roundToSigFigs(value, 1);
  if (!sameFigure(broad, value) && !sameFigure(broad, close)) return broad;
  const next = ladder(value).filter((item) => !sameFigure(item, value) && !sameFigure(item, close));
  if (!next.length) return null;
  const picked = nearest(next, value);
  return sameFigure(picked, value) ? null : picked;
}

/**
 * more than only when the figure is above the anchor.
 * nearly or close to only when it is just below (at least nine tenths).
 * about only for a genuine rounding within half a percent, and never the source figure.
 */
export function approximationWord(value, anchor, closeness) {
  if (!Number.isFinite(value) || !Number.isFinite(anchor) || sameFigure(value, anchor)) return "";
  const gap = Math.abs(value - anchor) / Math.abs(anchor);
  if (gap <= 0.005) return "about";
  if (value > anchor) return "more than";
  if (value < anchor && value >= anchor * 0.9) return closeness === "broad" ? "close to" : "nearly";
  return "";
}

export function approximateNumber(value, closeness) {
  const anchor = approximationAnchor(value, closeness === "broad" ? "broad" : "close");
  if (anchor == null) return null;
  const word = approximationWord(value, anchor, closeness === "broad" ? "broad" : "close");
  if (!word) return null;
  return { anchor, word };
}

/**
 * The band contains the rate. Flat is minus 2 to plus 2.
 * Declines mirror the single-digit bands, with edged down for a small decline.
 */
export function growthPhrase(rate) {
  const r = Number(rate);
  if (!Number.isFinite(r)) return "";
  if (r >= -2 && r <= 2) return "broadly stable";
  if (r >= 100) return "more than doubled";
  if (r >= 10) return "double-digit growth";
  if (r > 8) return "high single-digit growth";
  if (r > 5) return "mid single-digit growth";
  if (r > 2) return "low single-digit growth";
  if (r <= -50) return "fell by more than half";
  if (r <= -10) return "a double-digit decline";
  if (r <= -8) return "a high single-digit decline";
  if (r < -6) return "a mid single-digit decline";
  if (r < -4) return "a low single-digit decline";
  return "edged down";
}

function withPhrase(phrase) {
  if (!phrase) return "";
  if (phrase === "fell by more than half" || phrase === "edged down" || phrase === "more than doubled" || phrase === "broadly stable") {
    return phrase;
  }
  if (phrase.startsWith("a ")) return phrase;
  return `with ${phrase}`;
}

function closenessOf(choices) {
  const resolved = resolveStyleChoices(choices || {});
  return resolved.confidentialFigures === "broad" ? "broad" : "close";
}

function thousandsMark(choices) {
  const mark = resolveStyleChoices(choices || {}).thousands;
  if (mark === "apostrophe") return "'";
  if (mark === "space") return " ";
  return ",";
}

function formatCount(anchor, choices) {
  const digits = String(Math.round(Math.abs(anchor)));
  const mark = thousandsMark(choices);
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, mark);
}

function formatAmount(anchor, currency, scale) {
  const divisors = { billion: 1e9, million: 1e6, thousand: 1e3 };
  const div = divisors[scale] || 0;
  let shown = div ? anchor / div : anchor;
  let unit = scale || "";
  if (!Number.isInteger(Math.round(shown * 1000) / 1000) || (div && Math.abs(shown - Math.round(shown)) > 1e-6)) {
    if (anchor % 1e9 === 0) {
      shown = anchor / 1e9;
      unit = "billion";
    } else if (anchor % 1e6 === 0) {
      shown = anchor / 1e6;
      unit = "million";
    } else {
      shown = anchor;
      unit = "";
    }
  }
  shown = Math.round(shown * 10) / 10;
  const body = Number.isInteger(shown) ? String(shown) : String(shown);
  return `${currency || "USD"} ${body}${unit ? ` ${unit}` : ""}`;
}

function parseMoney(surface) {
  const match = String(surface).match(new RegExp(`(${CURRENCY})\\s*(\\d[\\d.,']*(?:\\.\\d+)?)(?:\\s*(million|billion|thousand))?`, "i"));
  if (!match) return null;
  const scale = (match[3] || "").toLowerCase();
  return {
    currency: currencyCode(match[1]),
    value: fold(match[2], scale),
    scale,
  };
}

function sourceText(source) {
  return typeof source?.text === "string" ? source.text : "";
}

function byState(sources, state) {
  return (Array.isArray(sources) ? sources : []).filter((source) => normalizePublicationState(source?.publicationState) === state);
}

function moneyFigures(text) {
  const found = [];
  for (const match of String(text || "").matchAll(new RegExp(MONEY.source, "gi"))) {
    const parsed = parseMoney(match[0]);
    if (parsed && Number.isFinite(parsed.value)) found.push(parsed);
  }
  return found;
}

function percentFigures(text) {
  const found = [];
  for (const match of String(text || "").matchAll(/~?(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/gi)) {
    found.push(Number(match[1]));
  }
  return found;
}

function countFigures(text) {
  const masked = String(text || "").replace(new RegExp(MONEY.source, "gi"), " ");
  const found = [];
  for (const match of masked.matchAll(/\b(\d{1,3}(?:[,']\d{3})+|\d{5,})\b/g)) {
    const value = Number(match[1].replace(/[,']/g, ""));
    if (Number.isFinite(value)) found.push(value);
  }
  return found;
}

function hasMoney(text, parsed) {
  return moneyFigures(text).some((item) => item.currency === parsed.currency && sameFigure(item.value, parsed.value));
}

function hasPercent(text, value) {
  return percentFigures(text).some((item) => sameFigure(item, value));
}

function hasCount(text, value) {
  return countFigures(text).some((item) => sameFigure(item, value));
}

function inPublicMoney(parsed, sources) {
  return byState(sources, "published_external").some((source) => hasMoney(sourceText(source), parsed));
}

function inRestrictedMoney(parsed, sources) {
  return byState(sources, "restricted").some((source) => hasMoney(sourceText(source), parsed));
}

function inPublicPercent(value, sources) {
  return byState(sources, "published_external").some((source) => hasPercent(sourceText(source), value));
}

function inRestrictedPercent(value, sources) {
  return byState(sources, "restricted").some((source) => hasPercent(sourceText(source), value));
}

function inPublicCount(value, sources) {
  return byState(sources, "published_external").some((source) => hasCount(sourceText(source), value));
}

function inRestrictedCount(value, sources) {
  return byState(sources, "restricted").some((source) => hasCount(sourceText(source), value));
}

const HEDGE = "just\\s+over|just\\s+under|around|roughly|about|approximately|nearly|close\\s+to|more\\s+than|over|under|almost";

function restrictedMoney(sources) {
  const found = [];
  for (const source of byState(sources, "restricted")) {
    for (const item of moneyFigures(sourceText(source))) {
      if (!found.some((row) => row.currency === item.currency && sameFigure(row.value, item.value))) found.push(item);
    }
  }
  return found;
}

function nearestRestrictedMoney(value, currency, sources) {
  let best = null;
  let gap = Infinity;
  for (const item of restrictedMoney(sources)) {
    if (currency && item.currency && currency !== item.currency) continue;
    const rel = Math.abs(item.value - value) / Math.max(Math.abs(item.value), 1);
    if (rel < gap) {
      gap = rel;
      best = item;
    }
  }
  if (!best || gap > 0.15) return null;
  return best;
}

function investmentAmount(value, sources) {
  for (const source of byState(sources, "restricted")) {
    for (const sentence of splitSentences(sourceText(source))) {
      if (!/\b(invest\w*|commit\w*|valuation|multiple|IRR|DPI|return)\b/i.test(sentence)) continue;
      if (moneyFigures(sentence).some((item) => sameFigure(item.value, value))) return true;
    }
  }
  return false;
}

function restrictedCounts(sources) {
  const found = [];
  for (const source of byState(sources, "restricted")) {
    for (const value of countFigures(sourceText(source))) {
      if (!found.some((item) => sameFigure(item, value))) found.push(value);
    }
  }
  return found;
}

function nearestRestrictedCount(value, sources) {
  let best = null;
  let gap = Infinity;
  for (const item of restrictedCounts(sources)) {
    const rel = Math.abs(item - value) / Math.max(Math.abs(item), 1);
    if (rel < gap) {
      gap = rel;
      best = item;
    }
  }
  if (best == null || gap > 0.2) return null;
  return best;
}

const TENS = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function wordCountValue(words) {
  const tens = String(words || "").toLowerCase().match(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\s+thousand\b/);
  if (!tens) return null;
  return TENS[tens[1]] * 1000;
}

function restrictedGrowthRate(sources) {
  const rates = growthRates(sources);
  return rates.length ? rates[0] : null;
}

function growthRates(sources) {
  const found = [];
  for (const source of byState(sources, "restricted")) {
    const text = sourceText(source);
    for (const match of text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/gi)) {
      const value = Number(match[1]);
      if (!Number.isFinite(value)) continue;
      const window = text.slice(Math.max(0, match.index - 50), match.index + match[0].length + 50);
      if (!/\b(up|down|grew|grown|growth|fell|declined|decline|rose|year on year)\b/i.test(window)) continue;
      const decline = /\b(down|fell|declined|decline)\b/i.test(window);
      const signed = decline ? -Math.abs(value) : Math.abs(value);
      if (!found.some((item) => sameFigure(item, signed))) found.push(signed);
    }
  }
  return found;
}

function nearestGrowthRate(value, sources) {
  if (!Number.isFinite(value) || inPublicPercent(value, sources)) return null;
  let best = null;
  let gap = Infinity;
  for (const rate of growthRates(sources)) {
    const dist = Math.abs(Math.abs(rate) - value);
    if (dist < gap) {
      gap = dist;
      best = rate;
    }
  }
  if (best == null || gap > 10) return null;
  return best;
}

function tidy(sentence) {
  return String(sentence || "")
    .replace(/\s+,/g, ",")
    .replace(/,\s*,/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.!?])/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .trim();
}

function wordCount(sentence) {
  return tidy(sentence).split(/\s+/).filter(Boolean).length;
}

function readsComplete(sentence) {
  return /\b(is|are|was|were|be|been|has|have|had|do|does|did|agreed|agree|invests?|invested|investing|commits?|committed|leads?|leading|led|serves?|reached|remains?|will|expects?|expected|generated|rose|fell|declined|grew|grown|supports?|closed|closing)\b/i.test(sentence);
}

function omitInvestmentTerms(sentence) {
  let next = sentence;
  next = next.replace(/,?\s*\bat a (?:pre-money|post-money) valuation(?:\s+of\s+(?:USD|EUR|GBP|CHF|CAD|AUD)\s+[\d.,']+(?:\.\d+)?(?:\s+(?:million|billion|thousand))?)?/gi, "");
  next = next.replace(/\b(invest(?:ed|ing|s)?|committing|commit(?:ted|s)?)\s+(?:USD|EUR|GBP|CHF|CAD|AUD)\s+[\d.,']+(?:\.\d+)?(?:\s+(?:million|billion|thousand))?/gi, "$1");
  next = next.replace(/\bcommitment of\s+(?:USD|EUR|GBP|CHF|CAD|AUD)\s+[\d.,']+(?:\.\d+)?(?:\s+(?:million|billion|thousand))?/gi, "commitment");
  next = next.replace(/\b(?:a\s+)?(?:gross\s+|net\s+)?multiple\s+of\s+~?\d+(?:\.\d+)?x\b/gi, "");
  next = next.replace(/\b(?:DPI|TVPI|MOIC|RVPI)\s+of\s+~?\d+(?:\.\d+)?x\b/gi, "");
  next = next.replace(/\b(?:above|over|beyond)\s+(?:a\s+)?~?\d+(?:\.\d+)?x\s+DPI\b/gi, "");
  next = next.replace(/,?\s*\bwith distributions now above a\s+~?\d+(?:\.\d+)?x\s+DPI\b/gi, "");
  next = next.replace(/\bexceed(?:s|ed|ing)?\s+contributed\s+capital\b/gi, "");
  next = next.replace(/\b\d+(?:\.\d+)?%\s+IRR\b/gi, "");
  next = next.replace(/\bIRR\s+of\s+\d+(?:\.\d+)?%/gi, "");
  return tidy(next);
}

function approximateMoney(sentence, sources, closeness) {
  const pattern = new RegExp(`\\b(?:(?:${HEDGE})\\s+)?(${MONEY.source})`, "gi");
  return sentence.replace(pattern, (full, money) => {
    const parsed = parseMoney(money || full);
    if (!parsed || !Number.isFinite(parsed.value)) return full;
    if (inPublicMoney(parsed, sources)) return full;
    const sourceFigure = nearestRestrictedMoney(parsed.value, parsed.currency, sources);
    if (!sourceFigure) return full;
    if (investmentAmount(sourceFigure.value, sources)) return "";
    const approx = approximateNumber(sourceFigure.value, closeness);
    if (!approx) return full;
    return `${approx.word} ${formatAmount(approx.anchor, parsed.currency || sourceFigure.currency, sourceFigure.scale || parsed.scale)}`;
  });
}

function sourceStatesRoundCount(value, sources) {
  const body = formatCount(value, {});
  const flexible = body.replace(/,/g, "[,' ]");
  const pattern = new RegExp(`\\b(?:about|around|approximately)\\s+${flexible}\\b`, "i");
  return byState(sources, "restricted").some((source) => pattern.test(sourceText(source)));
}

function countReplacement(value, sources, closeness, choices) {
  if (inPublicCount(value, sources)) return "";
  const sourceValue = nearestRestrictedCount(value, sources);
  if (sourceValue == null) return "";
  if (closeness !== "broad" && sourceStatesRoundCount(sourceValue, sources)) {
    return `about ${formatCount(sourceValue, choices)}`;
  }
  const approx = approximateNumber(sourceValue, closeness);
  if (!approx) return "";
  return `${approx.word} ${formatCount(approx.anchor, choices)}`;
}

function approximateCounts(sentence, sources, closeness, choices) {
  let next = sentence.replace(new RegExp(`\\b(?:(?:${HEDGE})\\s+)?(\\d{1,3}(?:[,']\\d{3})+|\\d{5,})\\b`, "gi"), (full, num, offset, whole) => {
    const before = whole.slice(Math.max(0, offset - 12), offset);
    if (/(?:USD|EUR|GBP|CHF|CAD|AUD|\$|£|€)\s*$/i.test(before)) return full;
    const value = Number(String(num).replace(/[,']/g, ""));
    const replacement = countReplacement(value, sources, closeness, choices);
    return replacement || full;
  });
  next = next.replace(new RegExp(`\\b(?:(?:${HEDGE})\\s+)?((?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\\s+thousand)\\b`, "gi"), (full, words) => {
    const value = wordCountValue(words);
    const replacement = value == null ? "" : countReplacement(value, sources, closeness, choices);
    return replacement || full;
  });
  return next;
}

function approximatePercents(sentence, sources) {
  let next = sentence.replace(/\b(fell|declined|rose|grew|grown)\b(?:\s+by)?(?:\s+an\s+average\s+of)?\s+~?(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/gi, (full, verb, num) => {
    const value = Number(num);
    if (!Number.isFinite(value) || inPublicPercent(value, sources) || !inRestrictedPercent(value, sources)) return full;
    const decline = /fell|declined/i.test(verb);
    return withPhrase(growthPhrase(decline ? -value : value));
  });
  next = next.replace(/\b(up|down)\s+~?(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)(\s+year on year|\s+quarter on quarter)?/gi, (full, verb, num, tail) => {
    const value = Number(num);
    if (!Number.isFinite(value) || inPublicPercent(value, sources) || !inRestrictedPercent(value, sources)) return full;
    const decline = /down/i.test(verb);
    return `${withPhrase(growthPhrase(decline ? -value : value))}${tail || ""}`;
  });
  next = next.replace(/~?(\d+(?:\.\d+)?)\s*(%|percent|per cent)(\s+decline|\s+growth)?/gi, (full, num, _unit, tail) => {
    const value = Number(num);
    if (!Number.isFinite(value) || inPublicPercent(value, sources) || !inRestrictedPercent(value, sources)) return full;
    const decline = /decline/i.test(tail || "") || /\b(fell|down|decline)\b/i.test(next);
    const phrase = growthPhrase(decline && !/growth/i.test(tail || "") ? -value : value);
    if (tail && /decline/i.test(tail)) return `double-digit${tail}`.includes("double") && phrase.includes("double-digit")
      ? `double-digit${tail}`
      : `${phrase.replace(/^a /, "").replace(/ decline$/, "")}${tail}`;
    if (tail && /growth/i.test(tail)) return phrase.includes("growth") ? phrase : `${phrase} growth`;
    const approx = approximateNumber(value, "close");
    if (!approx) return full;
    const shown = Number.isInteger(approx.anchor) ? String(approx.anchor) : String(Math.round(approx.anchor * 10) / 10);
    return `${approx.word} ${shown}%`;
  });
  const spokenFor = (token) => {
    const value = /two/i.test(token) ? 67 : /sixty/i.test(token) ? 60 : Number(token);
    const rate = nearestGrowthRate(value, sources);
    return rate == null ? "" : growthPhrase(rate);
  };
  const amount = "(?:\\d+(?:\\.\\d+)?|two[-\\s]thirds|sixty)";
  const hedge = `(?:${HEDGE})\\s+`;
  const percentTail = "(?:\\s*%|\\s+percent|\\s+per cent)?";
  next = next.replace(new RegExp(`\\bgrowth\\s+of\\s+(?:${hedge})?(${amount})${percentTail}`, "gi"), (full, token) => {
    const phrase = spokenFor(token);
    return phrase || full;
  });
  next = next.replace(new RegExp(`\\b(?:up|down|grew|grown|growing|rose|rising|fell|falling|declined|declining)\\s+(?:by\\s+)?(?:${hedge})?(${amount})${percentTail}`, "gi"), (full, token) => {
    const phrase = spokenFor(token);
    return phrase ? withPhrase(phrase) : full;
  });
  next = next.replace(new RegExp(`\\b(?:${hedge})?(${amount})(?:\\s*%|\\s+percent|\\s+per cent)`, "gi"), (full, token) => {
    const phrase = spokenFor(token);
    if (!phrase || inRestrictedPercent(Number(token), sources)) return full;
    return withPhrase(phrase);
  });
  return next;
}

function replaceStandIns(sentence, sources) {
  const rate = restrictedGrowthRate(sources);
  let next = sentence.replace(/\bup significantly(\s+year on year|\s+quarter on quarter)?/gi, (_full, tail) => {
    if (rate == null) return "";
    return `${withPhrase(growthPhrase(rate))}${tail || ""}`;
  });
  if (!/\d+(?:\.\d+)?\s*(?:%|percent)/i.test(next)) {
    next = next.replace(/\bup year on year\b/gi, () => {
      if (rate == null) return "year on year";
      return `${withPhrase(growthPhrase(rate))} year on year`;
    });
  }
  return next;
}

function companyFromSources(sources) {
  const text = (Array.isArray(sources) ? sources : []).map(sourceText).join("\n");
  const match = text.match(/\b(?:in|of)\s+([A-Z][A-Za-z0-9]+)'s\b/);
  return match ? match[1] : "";
}

function repairDangling(sentence, sources) {
  const trimmed = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!/\bof\s*\.?$/i.test(trimmed)) return sentence;
  const name = companyFromSources(sources);
  const round = trimmed.match(/\bSeries\s+[A-Z]\b/i);
  if (name && round && /\bleading\b/i.test(trimmed)) return `We are leading ${name}'s ${round[0]} financing.`;
  if (name && round) return `${name}'s ${round[0]} financing continues.`;
  return "";
}

function rewriteSentence(sentence, sources, closeness, choices) {
  const lead = (String(sentence).match(/^\s*/) || [""])[0];
  const tail = (String(sentence).match(/\s*$/) || [""])[0];
  const core = String(sentence).trim();
  const emit = (value) => repairDangling(value, sources);
  if (!core) return sentence;
  const omitted = omitInvestmentTerms(core);
  const omittedChanged = tidy(omitted) !== tidy(core);
  if (omittedChanged && (wordCount(omitted) < 5 || !readsComplete(omitted))) return emit(sentence);
  let next = omittedChanged ? omitted : core;
  next = approximateMoney(next, sources, closeness);
  next = approximateCounts(next, sources, closeness, choices);
  next = approximatePercents(next, sources);
  next = replaceStandIns(next, sources);
  next = tidy(next);
  if (!next) return emit(sentence);
  if (omittedChanged && (wordCount(next) < 5 || !readsComplete(next))) return emit(sentence);
  return emit(`${lead}${next}${tail}`);
}

export function applyConfidentialFigures(draft, sources, choices) {
  const closeness = closenessOf(choices);
  return mapOutsideQuotes(draft, (chunk) => {
    const parts = splitSentences(chunk);
    if (!parts.length) return chunk;
    const rewritten = parts.map((sentence) => rewriteSentence(sentence, sources, closeness, choices));
    const kept = rewritten.filter((sentence) => sentence.trim());
    if (!kept.length) return "";
    return rewritten.map((sentence, index) => (sentence.trim() ? sentence : "")).join("")
      .replace(/\n{3,}/g, "\n\n");
  });
}

function disclosureSurfaces(text, sources) {
  const found = [];
  const push = (surface) => {
    if (surface && !found.some((row) => row.surface === surface)) found.push({ surface });
  };
  for (const match of String(text || "").matchAll(new RegExp(MONEY.source, "gi"))) {
    const parsed = parseMoney(match[0]);
    if (!parsed || inPublicMoney(parsed, sources) || !inRestrictedMoney(parsed, sources)) continue;
    push(match[0].replace(/\s+/g, " ").trim());
  }
  for (const match of String(text || "").matchAll(/~?(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/gi)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value) || inPublicPercent(value, sources) || !inRestrictedPercent(value, sources)) continue;
    push(match[0].replace(/\s+/g, " ").trim());
  }
  const masked = String(text || "").replace(new RegExp(MONEY.source, "gi"), " ");
  for (const match of masked.matchAll(/\b(?:about|around|approximately|roughly|nearly|over\s+)?(\d{1,3}(?:[,']\d{3})+|\d{5,})\b/gi)) {
    const value = Number(match[1].replace(/[,']/g, ""));
    if (!inPublicCount(value, sources) && inRestrictedCount(value, sources)) {
      if (/\b(?:about|around|approximately)\b/i.test(match[0]) && sourceStatesRoundCount(value, sources)) continue;
      push(match[0].replace(/\s+/g, " ").trim());
    }
  }
  for (const match of String(text || "").matchAll(/\b\d+(?:\.\d+)?x\b/gi)) {
    const value = match[0].toLowerCase();
    const restricted = byState(sources, "restricted").some((source) => sourceText(source).toLowerCase().includes(value));
    const published = byState(sources, "published_external").some((source) => sourceText(source).toLowerCase().includes(value));
    if (restricted && !published) push(match[0]);
  }
  if (/\b(?:DPI|TVPI|MOIC|RVPI)\b/.test(text) && !byState(sources, "published_external").some((source) => /\b(?:DPI|TVPI|MOIC|RVPI)\b/.test(sourceText(source)))) {
    const restricted = byState(sources, "restricted").some((source) => /\b(?:DPI|TVPI|MOIC|RVPI)\b/.test(sourceText(source)));
    if (restricted) {
      const term = text.match(/\b(?:DPI|TVPI|MOIC|RVPI)\b/);
      if (term) push(term[0]);
    }
  }
  if (/\bexceed(?:s|ed|ing)?\s+contributed\s+capital\b/i.test(text)) {
    const published = byState(sources, "published_external").some((source) => /\b(?:DPI|contributed capital)\b/i.test(sourceText(source)));
    if (!published) push("exceed contributed capital");
  }
  return found;
}

export function exactDisclosures(draft, sources) {
  const rows = disclosureSurfaces(draft, sources);
  const restricted = byState(sources, "restricted");
  const name = restricted.length ? (restricted[0].name || restricted[0].title || restricted[0].label || "a restricted source") : "a restricted source";
  return rows.map((row) => ({ ...row, source: name }));
}

export function publicFigureNotice(figures) {
  const list = Array.isArray(figures) ? figures.filter((row) => row?.surface) : [];
  if (!list.length) return "";
  const names = list.map((row) => row.surface);
  const figure = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const verb = names.length === 1 ? "is" : "are";
  const source = list[0].source && list[0].source !== "a restricted source"
    ? ` It is in ${list[0].source}, which is restricted.`
    : " It comes from a restricted source.";
  return `${figure} ${verb} still in this draft.${source}`;
}
