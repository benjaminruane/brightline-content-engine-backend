/**
 * A review run is one analyse-statements request that completed a model call.
 * endBillableRequest writes one spend_events row per request. The models
 * column is set only when recordLlmSpend ran. A request that failed before
 * any check still writes a row, with models null, because enterRequestSpend
 * has already started. Reopening a saved review and loading an example do
 * not call analyse-statements, so they have no row here.
 * A later re-review is a new request and a new row.
 */

export const REVIEW_RUN_ROUTE = "analyse-statements";

export function countsAsReviewRun(row) {
  const models = typeof row?.models === "string" ? row.models.trim() : "";
  return row?.route === REVIEW_RUN_ROUTE && models.length > 0;
}

export function reviewRunCount(rows) {
  return (Array.isArray(rows) ? rows : []).filter(countsAsReviewRun).length;
}

/** Lifetime count for one account. Same rule as countsAsReviewRun. */
export function reviewRunCountSql() {
  return `(select count(*)::int from spend_events rev
              where rev.account_id = a.id
                and rev.route = '${REVIEW_RUN_ROUTE}'
                and nullif(btrim(rev.models), '') is not null)`;
}
