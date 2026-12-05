/**
 * B659. Whole-sentence claim coverage without sentence-type lists.
 * A multi-word claim whose content words are mostly absent from the sources
 * is an unsupported span. Deterministic. No model call.
 */

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

const STOP = new Set([
  "that", "this", "with", "from", "which", "while", "where", "when", "than", "then",
  "into", "onto", "over", "under", "after", "before", "about", "their", "there",
  "these", "those", "have", "been", "were", "will", "would", "could", "should",
  "continued", "including", "through", "during", "between", "among", "other",
  "others", "also", "only", "more", "most", "such", "each", "both", "same",
  "group", "company", "investment", "investments", "quarter", "year",
]);

function contentWords(text) {
  const body = clean(text).toLowerCase();
  const words = body.match(/[a-z][a-z0-9'-]{3,}/g) || [];
  return words.filter((word) => !STOP.has(word) && !/^\d+$/.test(word));
}

/**
 * @returns {string[]} unsupported spans from the draft (empty when fully covered)
 */
export function unsupportedClaimSpans(statement, sourceText) {
  const source = clean(sourceText).toLowerCase();
  const body = clean(statement);
  if (!body || !source) return [];

  const chunks = body
    .split(/,\s*(?:including|which|and)\s+|;\s+|(?<=\.)\s+/i)
    .map(clean)
    .filter((chunk) => chunk.length >= 12);

  const gaps = [];
  for (const chunk of chunks) {
    const words = contentWords(chunk);
    if (words.length < 2) continue;
    const hits = words.filter((word) => source.includes(word));
    if (hits.length < Math.ceil(words.length * 0.5)) {
      const span = chunk.replace(/[.!?]+$/, "").trim();
      if (span && !gaps.includes(span)) gaps.push(span);
    }
  }

  // Whole-sentence fallback when no clause split fired but content is mostly absent.
  if (!gaps.length) {
    const words = contentWords(body);
    if (words.length >= 4) {
      const hits = words.filter((word) => source.includes(word));
      if (hits.length < Math.ceil(words.length * 0.4)) {
        gaps.push(body.replace(/[.!?]+$/, "").trim());
      }
    }
  }
  return gaps;
}
