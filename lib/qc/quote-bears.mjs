/**
 * B692. Whether a quote bears on the sentence is the judge's classification.
 * confirmed, partially_confirmed, and conflicting bear.
 * no_support does not, including a passage the matcher kept.
 * A missing match list is not silence. Display only. It does not change the verdict.
 */

const BEARING = new Set(["confirmed", "partially_confirmed", "conflicting"]);
const UNSUPPORTED = new Set(["not_supported", "no_support", "no_clear_support"]);

function textOf(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * B707. The evidence quote the card shows. Post-judge figure checks
 * compare a sentence only with figures inside this passage.
 */
export function citedPassageOf(card) {
  if (!card || typeof card !== "object") return "";
  if (typeof card.primaryExcerptText === "string" && card.primaryExcerptText.trim()) {
    return card.primaryExcerptText.trim();
  }
  if (typeof card.primaryExcerpt === "string" && card.primaryExcerpt.trim()) {
    return card.primaryExcerpt.trim();
  }
  if (card.primaryExcerpt && typeof card.primaryExcerpt.passage === "string" && card.primaryExcerpt.passage.trim()) {
    return card.primaryExcerpt.passage.trim();
  }
  if (typeof card.sourceQuote === "string" && card.sourceQuote.trim()) {
    return card.sourceQuote.trim();
  }
  return "";
}

export function rowBears(row) {
  if (!row || typeof row !== "object") return false;
  const fields = [row.classification, row.writtenFor, row.preBackstopClassification, row.explanationFor];
  if (fields.some((value) => BEARING.has(textOf(value)))) return true;
  const rewrites = Array.isArray(row.classificationRewrites) ? row.classificationRewrites : [];
  return rewrites.some((item) => BEARING.has(textOf(item?.from)));
}

export function sourcesSilent(card) {
  if (!card || typeof card !== "object") return false;
  const matches = Array.isArray(card.matchExplanations) ? card.matchExplanations : null;
  const spans = Array.isArray(card.supportSpans) ? card.supportSpans : [];
  if ((matches || []).some(rowBears) || spans.some(rowBears)) return false;
  if (matches && matches.length > 0 && matches.every((row) => !rowBears(row))) return true;
  const display = textOf(card.displayVerdict || card.supportState).toLowerCase();
  if (UNSUPPORTED.has(display) && matches && matches.length === 0) return true;
  return false;
}

const STOCK_SILENCE = /^Nothing in the source addresses this\.?$/i;

/**
 * Drop the extra gap line. On a silent card, also drop a stock sentence
 * that was added after the judge's own reason. A reason that is only that
 * sentence stays.
 */
export function withoutUncoveredGap(reason) {
  const lines = String(reason || "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^Not found in the source:/i.test(line));
  return withoutAppendedSilence(lines.join("\n").trim());
}

function withoutAppendedSilence(body) {
  if (!body) return "";
  const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2 && STOCK_SILENCE.test(lines[lines.length - 1])) {
    return lines.slice(0, -1).join("\n").trim();
  }
  const parts = body.split(/(?<=\.)\s+/);
  if (parts.length >= 2 && STOCK_SILENCE.test(parts[parts.length - 1].trim())) {
    return parts.slice(0, -1).join(" ").trim();
  }
  return body;
}
