/**
 * B630. Measured Review cost from stored reviews, 27 Sep 2026 to 1 Dec 2026.
 * About USD 0.10 per statement. About USD 0.37 per 100 draft words when the
 * statement count is not known yet. Source length under about 5,000 words
 * did not move the cost. This is the figure a paid run should estimate.
 * The long-source warning uses the same USD 0.10 per statement.
 */

export const MEASURED_USD_PER_STATEMENT = 0.1;
export const MEASURED_USD_PER_100_DRAFT_WORDS = 0.37;

export function measuredReviewCostUsd({ statementCount, draftWords } = {}) {
  if (Number.isFinite(statementCount) && statementCount >= 1) {
    return Math.round(statementCount * MEASURED_USD_PER_STATEMENT * 100) / 100;
  }
  if (Number.isFinite(draftWords) && draftWords > 0) {
    return Math.round((draftWords / 100) * MEASURED_USD_PER_100_DRAFT_WORDS * 100) / 100;
  }
  throw new Error("measuredReviewCostUsd: statement count and draft length are missing");
}
