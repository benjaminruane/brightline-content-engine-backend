/**
 * B473. A later transaction state is a disagreement.
 * Proposed binds nobody. Committed pledges the capital. Invested means the money has left.
 * The stored verdict is not rewritten. The source passage is the one the card already holds.
 */

import { confirmationSupportsStatement, writingInputsSource } from "../deal-status.mjs";
import { sourceCorpus } from "./quoted-span.mjs";

const QUIET = new Set(["nothing_raised", "nothing_to_raise"]);

const READS = [
  { kind: "done", via: "invested", rank: 2, re: /\b(?:have|has)\s+invested\b/i },
  { kind: "done", via: "completion", rank: 2, re: /\b(?:confirm completion of the transaction|completion of (?:the transaction|its acquisition)|completed the (?:sale|acquisition|transaction))\b/i },
  { kind: "done", via: "closed", rank: 2, re: /\b(?:transaction closed|closed (?:its |the )?acquisition|which closed)\b/i },
  { kind: "done", via: "acquired", rank: 2, re: /\bacquired\b/i },
  { kind: "committed", via: "committed", rank: 1, re: /\b(?:have|has|having)\s+committed\b/i },
  { kind: "proposed", via: "approval", rank: 0, re: /\bseek(?:s|ing)?\s+(?:(?:partnership|IC)\s+)?approval\b/i },
  { kind: "proposed", via: "recommend", rank: 0, re: /\bwe recommend\b/i },
  { kind: "proposed", via: "would", rank: 0, re: /\bwould acquire\b/i },
];

const DONE_CLAIM = [
  /\bnew investment\b/i,
  /\bhold(?:s|ing)?\s+(?:a|an|the|its|our)\s+(?:\w+\s+){0,3}stake\b/i,
];

function clean(text) {
  return typeof text === "string" ? text.trim() : "";
}

/** The statement itself says the transaction is done. A pending letter around it does not. */
export function statementClaimsDone(text) {
  const body = clean(text);
  if (!body) return false;
  for (const row of READS) {
    if (row.rank >= 1 && row.re.test(body)) return true;
  }
  return DONE_CLAIM.some((pattern) => pattern.test(body));
}

function readingState(card) {
  const fromVerdict = card?.statementVerdict?.state;
  if (typeof fromVerdict === "string" && fromVerdict) return fromVerdict;
  if (typeof card?.sentenceState === "string" && card.sentenceState) return card.sentenceState;
  return "";
}

function readState(text) {
  const body = clean(text);
  if (!body) return null;
  let best = null;
  for (const row of READS) {
    if (!row.re.test(body)) continue;
    if (!best || row.rank > best.rank) best = row;
  }
  return best;
}

/** B659. True when the source corpus already states the transaction is done. */
export function sourceStatesDone(card) {
  if (!card || typeof card !== "object") return false;
  const parts = [];
  if (typeof card.sourceCorpus === "string" && card.sourceCorpus.trim()) {
    parts.push(card.sourceCorpus);
  }
  parts.push(...sourceCorpus(card));
  const hit = readState(parts.join("\n"));
  return Boolean(hit && hit.rank >= 2);
}

/** The transaction status the existing reader finds in a passage. Null when it finds none. */
export function statusReading(text) {
  const hit = readState(text);
  if (!hit) return null;
  return { kind: hit.kind, via: hit.via };
}

/**
 * Proposed sits before Approved. Committed is the signed rung. Done is Completed.
 * The reader's own ranks are unchanged.
 */
function comparableRank(hit) {
  if (!hit) return null;
  if (hit.rank >= 2) return 3;
  if (hit.rank === 1) return 2;
  return 0;
}

/**
 * The writer's confirmation supports a draft status at or before it.
 * A missing confirmation supports nothing. An unknown value is refused by the writer.
 */
export function confirmationCoversDraft(statement, dealStatus) {
  const confirmation = writingInputsSource(dealStatus);
  if (!confirmation) return false;
  if (confirmationSupportsStatement(statement, dealStatus)) return true;
  const draft = readState(statement);
  if (!draft) return false;
  return comparableRank(draft) <= confirmation.rank;
}

function sourcePhrase(hit) {
  if (hit.via === "recommend") return "is still recommending the investment";
  if (hit.via === "would") return "is still proposing the acquisition";
  if (hit.kind === "proposed") return "is still seeking approval";
  if (hit.kind === "committed") return "describes the money as committed";
  if (hit.via === "completion") return "describes the transaction as complete";
  if (hit.via === "closed") return "describes the transaction as closed";
  if (hit.via === "acquired") return "describes the company as acquired";
  return "describes the money as invested";
}

function draftPhrase(hit) {
  if (hit.via === "recommend") return "says the firm is recommending the investment";
  if (hit.via === "would") return "says the firm would acquire the company";
  if (hit.kind === "proposed") return "says the firm is seeking approval";
  if (hit.kind === "committed") return "says the firm has committed";
  if (hit.via === "completion") return "says the transaction is complete";
  if (hit.via === "closed") return "says the transaction has closed";
  if (hit.via === "acquired") return "says the firm has acquired the company";
  return "says the firm has invested";
}

/**
 * The draft states a later transaction state than the source passage.
 * Null when the source states no transaction state, or the two states match.
 */
export function transactionShift(card) {
  if (!card || typeof card !== "object") return null;
  const statement = clean(card.statement);
  if (!statement) return null;
  if (confirmationCoversDraft(statement, card.dealStatus)) return null;
  const draft = readState(statement);
  if (!draft) return null;
  const source = readState(sourceCorpus(card).join("\n"));
  if (!source) return null;
  if (draft.rank <= source.rank) return null;
  return {
    draft: draft.kind,
    draftVia: draft.via,
    source: source.kind,
    sourceVia: source.via,
    sentence: `The source and the statement disagree, because the source ${sourcePhrase(source)} while the statement ${draftPhrase(draft)}.`,
  };
}

/** A quiet card, or a card whose reading was refused, whose draft is a later state than the source. */
export function transactionDemand(card) {
  if (card?.readingNote?.refused === true || QUIET.has(readingState(card))) return transactionShift(card);
  return null;
}
