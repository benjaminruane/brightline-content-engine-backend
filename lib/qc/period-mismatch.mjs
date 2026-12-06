/**
 * B677. A statement about one period is contradicted only by a source that
 * speaks to that same period. Figures for a different period are not a
 * disagreement. A missing period field is not a mismatch: old notes stay put.
 *
 * Callers: statementVerdict, floorState, applyExitGate.
 */
import { normalizePeriodToken, periodsDoNotOverlap } from "./pipeline-v4/stage2-match-sources.mjs";

/**
 * "different" when both periods are stated and do not overlap.
 * "silent" when the sentence states a period and the source period is explicit null.
 * "same" when both periods are stated and overlap.
 * null when this pair does not say.
 */
function pairKind(pair) {
  if (!pair || typeof pair !== "object") return null;
  const hasStatement = Object.prototype.hasOwnProperty.call(pair, "statementPeriod");
  const hasSource = Object.prototype.hasOwnProperty.call(pair, "sourcePeriod");
  if (!hasStatement && !hasSource) return null;
  const statement = normalizePeriodToken(pair.statementPeriod);
  if (!statement) return null;
  const rawSource = pair.sourcePeriod;
  const sourceBlank = rawSource == null || (typeof rawSource === "string" && !rawSource.trim());
  if (hasSource && sourceBlank) return "silent";
  const source = normalizePeriodToken(rawSource);
  if (!source) return null;
  if (periodsDoNotOverlap({ statementPeriod: statement, sourcePeriod: source })) return "different";
  return "same";
}

function pairsOn(card) {
  const note = card?.readingNote;
  if (!note || typeof note !== "object") return [];
  if (
    !Object.prototype.hasOwnProperty.call(note, "statementPeriod")
    && !Object.prototype.hasOwnProperty.call(note, "sourcePeriod")
  ) {
    return [];
  }
  return [note];
}

/**
 * True only when the reader note says the source does not speak to the
 * sentence's period. A note with no period fields is not a mismatch.
 */
export function statedPeriodMismatch(card) {
  const pairs = pairsOn(card);
  if (!pairs.length) return false;
  let mismatch = false;
  for (const pair of pairs) {
    const kind = pairKind(pair);
    if (kind === "same") return false;
    if (kind === "different" || kind === "silent") mismatch = true;
  }
  return mismatch;
}
