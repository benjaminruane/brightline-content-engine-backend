/**
 * B676. Short draft excerpt for the Texts dashboard title hover.
 * At most ~300 characters of the latest draft. Never the full review state.
 */
import { asNamedDbError } from "./db/client.mjs";
import { validateReviewId } from "./db/review-state.mjs";

export const TEXT_EXCERPT_LIMIT = 300;

export const TEXT_EXCERPT_SQL = `
select left(btrim(coalesce(state->>'draftText', '')), ${TEXT_EXCERPT_LIMIT}) as excerpt
  from review_state
 where review_id = $1
   and account_id = $2
`.trim();

export function clipTextExcerpt(draft, limit = TEXT_EXCERPT_LIMIT) {
  const text = typeof draft === "string" ? draft.trim() : "";
  if (!text) return "";
  const cap = Number(limit);
  const max = Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : TEXT_EXCERPT_LIMIT;
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const next = text.charAt(max);
  if (/\s/.test(next) || !next) return head.trimEnd();
  const space = head.lastIndexOf(" ");
  if (space <= 0) return head.trimEnd();
  return head.slice(0, space).trimEnd();
}

export async function loadTextExcerpt(sql, { reviewId, accountId }) {
  if (!validateReviewId(reviewId)) {
    return { ok: false, reason: "invalid_review_id" };
  }
  if (typeof accountId !== "string" || !accountId.trim()) {
    return { ok: false, reason: "sign_in_required" };
  }
  let rows;
  try {
    rows = await sql.query(TEXT_EXCERPT_SQL, [reviewId.trim(), accountId.trim()]);
  } catch (err) {
    throw asNamedDbError(err);
  }
  const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (!row) return { ok: false, reason: "not_found" };
  return { ok: true, reviewId: reviewId.trim(), excerpt: clipTextExcerpt(row.excerpt) };
}
