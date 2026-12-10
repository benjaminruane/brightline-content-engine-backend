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

/** Drop the extra gap line. The reason already says the sources do not cover the sentence. */
export function withoutUncoveredGap(reason) {
  const lines = String(reason || "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^Not found in the source:/i.test(line));
  return lines.join("\n").trim();
}
