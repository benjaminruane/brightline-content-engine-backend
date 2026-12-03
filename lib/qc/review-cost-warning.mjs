/**
 * B564. The warning starts at about 20,000 tokens of source.
 * B637. The estimated cost is the measured baseline, about USD 0.10 per statement.
 * About one statement per 21 draft words when the statement count is not known yet.
 */

export const LONG_SOURCE_TOKENS = 20000;

/** The match and the reading note each send the source. */
export const SOURCE_BEARING_CALLS_PER_STATEMENT = 2;

export function sourceTokensFromChars(sourceChars) {
  if (!Number.isFinite(sourceChars) || sourceChars < 0) {
    throw new Error("estimateReviewCostUsd: source character count is missing");
  }
  return Math.ceil(sourceChars / 4);
}

export function tokensSentForReview({ sourceChars, statementCount } = {}) {
  if (!Number.isFinite(statementCount) || statementCount < 1) {
    throw new Error("estimateReviewCostUsd: statement count is missing");
  }
  const tokensPerCall = sourceTokensFromChars(sourceChars);
  const calls = statementCount * SOURCE_BEARING_CALLS_PER_STATEMENT;
  return {
    sourceTokens: tokensPerCall,
    tokensPerCall,
    calls,
    tokensSent: tokensPerCall * calls,
  };
}

export const USD_PER_STATEMENT = 0.1;
export const DRAFT_WORDS_PER_STATEMENT = 21;

export function statementsFromDraftWords(draftWords) {
  const words = Number(draftWords);
  if (!Number.isFinite(words) || words <= 0) return 1;
  return Math.max(1, Math.round(words / DRAFT_WORDS_PER_STATEMENT));
}

export function estimateReviewCostUsd({ sourceChars, statementCount, draftWords } = {}) {
  const count = Number.isFinite(statementCount) && statementCount >= 1
    ? statementCount
    : statementsFromDraftWords(draftWords);
  if (!Number.isFinite(count) || count < 1) {
    throw new Error("estimateReviewCostUsd: statement count is missing");
  }
  if (sourceChars != null && (!Number.isFinite(sourceChars) || sourceChars < 0)) {
    throw new Error("estimateReviewCostUsd: source character count is missing");
  }
  return Math.round(count * USD_PER_STATEMENT * 100) / 100;
}

/** Null when the source is within the threshold. Otherwise the warning the user sees. */
export function reviewCostWarning({ sourceChars, statementCount } = {}) {
  if (!Number.isFinite(sourceChars) || sourceChars < 0) {
    throw new Error("reviewCostWarning: source character count is missing");
  }
  const { sourceTokens } = tokensSentForReview({ sourceChars, statementCount });
  if (sourceTokens <= LONG_SOURCE_TOKENS) return null;
  const costUsd = estimateReviewCostUsd({ sourceChars, statementCount });
  const tokens = Math.round(sourceTokens).toLocaleString("en-GB");
  return {
    sourceChars,
    sourceTokens,
    statementCount,
    costUsd,
    message: `This review sends about ${tokens} tokens of source on each check. The estimated cost is USD ${costUsd.toFixed(2)}. Continue, or cancel.`,
  };
}

export function sourceCharsOf(text) {
  return typeof text === "string" ? text.length : 0;
}
