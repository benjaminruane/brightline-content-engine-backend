/**
 * B689. The writer's status confirmation on one card.
 * Applied after the review. Not a source, not a prompt input, not in the pipeline stamp.
 * Keep src/modules/drafting/statusChoice.js in step with this file.
 */
import { DEAL_STATUS_DEFAULT, DEAL_STATUS_OPTIONS } from "../deal-status.mjs";
import { combinedVerdict } from "./combined-verdict.mjs";
import { SHOWN_LABELS } from "./shown-verdict.mjs";

const RANK = Object.freeze({
  Approved: 1,
  "Signed or agreed": 2,
  Completed: 3,
});

const STAGE_WORD = /\b(?:completed|completion|invested|signed|agreed|approved|committed|closed|status)\b/i;
const DATED = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|\d{4})\b/;

const CLAIM_PHRASE = Object.freeze({
  Completed: "has completed",
  "Signed or agreed": "is signed",
  Approved: "is approved",
});

const CHOICE_PHRASE = Object.freeze({
  Completed: "completed",
  "Signed or agreed": "signed",
  Approved: "approved",
});

export function statusChoiceKey(sentence) {
  return typeof sentence === "string" ? sentence.replace(/\s+/g, " ").trim() : "";
}

export function statusConfirmedLine(choice) {
  return `Status confirmed: ${choice} (your choice)`;
}

function sentencesOf(text) {
  const body = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (!body) return [];
  return body.split(/(?<=\.)\s+/).map((part) => part.trim()).filter(Boolean);
}

function isStatusSentence(sentence) {
  return STAGE_WORD.test(sentence) && !DATED.test(sentence);
}

function remainderReason(text) {
  return sentencesOf(text).filter((sentence) => !isStatusSentence(sentence)).join(" ");
}

function lowerReason(claimed, choice) {
  const claim = CLAIM_PHRASE[claimed];
  const picked = CHOICE_PHRASE[choice];
  if (!claim || !picked) return "";
  return `The sentence says the transaction ${claim}, while the confirmed status is ${picked}.`;
}

function toneWord(tone) {
  if (tone === "none" || tone === "green") return "green";
  if (tone === "red" || tone === "amber" || tone === "grey") return tone;
  return "green";
}

function evidenceClass(state) {
  if (state === "conflicts") return "conflicting";
  if (state === "not_in_source") return "notSupported";
  if (state === "beyond" || state === "partial") return "beyond";
  if (state === "note_withheld") return "needsLook";
  if (state === "nothing_raised" || state === "nothing_to_raise") return "nothingRaised";
  return null;
}

function withSummary(card, state, tone) {
  const summary = card.summaryClass && typeof card.summaryClass === "object" ? card.summaryClass : null;
  if (!summary) return card.summaryClass ?? null;
  const cardTone = toneWord(tone);
  const evidence = evidenceClass(state);
  return {
    ...summary,
    ...(evidence ? { evidence } : {}),
    cardTone,
    needsAttention: cardTone === "red" || cardTone === "amber",
  };
}

function faceCombined(card, verdict) {
  try {
    return combinedVerdict({
      verdict,
      editorialConcerns: Array.isArray(card.editorialConcerns) ? card.editorialConcerns : [],
      complianceVerdict: typeof card.complianceVerdict === "string" ? card.complianceVerdict : null,
      complianceConcerns: Array.isArray(card.complianceConcerns) ? card.complianceConcerns : [],
    });
  } catch {
    const state = verdict.state;
    const tone = state === "conflicts" || state === "not_in_source" ? "red" : (state === "nothing_raised" ? "none" : "amber");
    return { state, tone, label: SHOWN_LABELS[state] || "", tier: null, setBy: null };
  }
}

function stampFace(card, state, reason) {
  const verdict = {
    ...(card.statementVerdict && typeof card.statementVerdict === "object" ? card.statementVerdict : {}),
    state,
    label: SHOWN_LABELS[state] || "",
  };
  const combined = faceCombined(card, verdict);
  const evidenceLabel = SHOWN_LABELS[state] || "";
  return {
    ...card,
    sentenceState: state,
    statementVerdict: verdict,
    combinedVerdict: combined,
    sentenceLabel: combined.label || evidenceLabel,
    evidenceLabel,
    shownReason: reason,
    evidenceSummary: reason,
    evidenceLine: reason,
    summaryClass: withSummary(card, state, combined.tone),
  };
}

function cardState(card) {
  const stamped = card?.statementVerdict?.state;
  if (typeof stamped === "string" && stamped) return stamped;
  return typeof card?.sentenceState === "string" ? card.sentenceState : "";
}

function coveringFace(card) {
  const state = cardState(card);
  const rest = remainderReason(card.shownReason || card.evidenceSummary || "");
  if (!rest) return { state: "nothing_raised", reason: "The source supports the sentence." };
  const hard = state === "conflicts" || state === "not_in_source";
  if (hard) return { state, reason: rest };
  if (DATED.test(rest)) return { state: "conflicts", reason: rest };
  if (state) return { state, reason: rest };
  return { state: "nothing_raised", reason: rest };
}

function lowerFace(card, claimed, choice) {
  const plain = lowerReason(claimed, choice);
  const rest = remainderReason(card.shownReason || card.evidenceSummary || "");
  const state = cardState(card);
  const hard = state === "conflicts" || state === "not_in_source";
  const dated = Boolean(rest) && DATED.test(rest);
  if (hard || dated) {
    return {
      state: hard ? state : "conflicts",
      reason: rest ? `${plain} ${rest}` : plain,
    };
  }
  return { state: "note_withheld", reason: plain };
}

/**
 * @param {object} card
 * @param {string} choice One of the four status buttons, or empty to leave the card alone.
 * @returns {object} The same card when the choice does not apply.
 */
export function applyWriterStatusChoice(card, choice) {
  if (!card || typeof card !== "object" || card.statusDependent !== true) return card;
  const picked = typeof choice === "string" ? choice.trim() : "";
  if (!DEAL_STATUS_OPTIONS.includes(picked)) return card;
  const marked = {
    ...card,
    statusChoice: picked,
    statusConfirmedLine: statusConfirmedLine(picked),
    chosenStatus: picked,
  };
  if (picked === DEAL_STATUS_DEFAULT) return marked;
  const claimed = typeof card.claimedStatus === "string" ? card.claimedStatus.trim() : "";
  const claimRank = RANK[claimed] || 0;
  const choiceRank = RANK[picked] || 0;
  if (!claimRank || !choiceRank) return marked;
  const face = choiceRank < claimRank ? lowerFace(card, claimed, picked) : coveringFace(card);
  return stampFace(marked, face.state, face.reason);
}

/**
 * @param {object[]} rows Statement rows. Stored cards are not mutated.
 * @param {Record<string, string>} choices Sentence text to the writer's status.
 * @returns {object[]} The same array when no row changes.
 */
export function applyStatusChoices(rows, choices) {
  if (!Array.isArray(rows)) return rows;
  const map = choices && typeof choices === "object" && !Array.isArray(choices) ? choices : {};
  let changed = false;
  const next = rows.map((row) => {
    const card = row?.qcCard;
    if (!card || typeof card !== "object") return row;
    const key = statusChoiceKey(card.statement || row.text || row.statement || "");
    const picked = typeof map[key] === "string" ? map[key].trim() : "";
    const applied = applyWriterStatusChoice(card, picked);
    if (applied === card) return row;
    changed = true;
    return { ...row, qcCard: applied };
  });
  return changed ? next : rows;
}
