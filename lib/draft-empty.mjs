/**
 * Empty drafting output. Generate and Rewrite retry once, then refuse.
 * Callers: api/generate.js, api/rewrite.js, tests/b663-cleanup.test.mjs.
 */

export const EMPTY_DRAFT_MESSAGE = "The draft could not be written. Try again.";

/** True when the model returned no usable draft text. */
export function isEmptyModelDraft(text) {
  return typeof text !== "string" || text.trim() === "";
}

/**
 * Press releases need both headline and body. A flat draftText is only a
 * fallback when both fields are missing and that string itself is non-empty.
 */
export function pressFieldsIncomplete(parsed) {
  const headline = typeof parsed?.headline === "string" ? parsed.headline.trim() : "";
  const body = typeof parsed?.body === "string" ? parsed.body.trim() : "";
  return !headline || !body;
}
