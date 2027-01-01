/**
 * B751. The writer can confirm an amber evidence point from their own knowledge.
 * The finding stays. The mark belongs to the exact sentence. Keep
 * src/modules/drafting/checkedByYou.js in step with this file.
 */
import { shownState } from "./shown-verdict.mjs";

export const CHECKED_BY_YOU_LABEL = "Checked by you";
export const CHECKED_BY_YOU_HOVER = "You confirmed this yourself. Your sources do not settle it.";
export const CHECKED_BY_YOU_BUTTON = "I have checked this";

const AMBER_EVIDENCE = new Set(["beyond", "partial", "note_withheld"]);

export function checkedByYouKey(sentence) {
  return typeof sentence === "string" ? sentence.replace(/\s+/g, " ").trim() : "";
}

export function checkedByYouFromState(state) {
  const src = state && typeof state === "object" ? state.checkedByYou : null;
  if (!src || typeof src !== "object" || Array.isArray(src)) return {};
  const out = {};
  for (const [key, value] of Object.entries(src)) {
    const sentence = checkedByYouKey(key);
    if (!sentence) continue;
    if (value === true || value === "true") out[sentence] = true;
  }
  return out;
}

function statementState(card) {
  const shown = shownState(card);
  if (typeof shown === "string" && shown) return shown;
  if (typeof card?.sentenceState === "string" && card.sentenceState) return card.sentenceState;
  if (typeof card?.statementVerdict?.state === "string") return card.statementVerdict.state;
  return "";
}

export function evidenceIsOpenAmber(card) {
  if (!card || typeof card !== "object") return false;
  if (card.editMode === "accept" || card.editMode === "modify") return false;
  return AMBER_EVIDENCE.has(statementState(card));
}

export function cardOffersCheckedByYou(card) {
  return evidenceIsOpenAmber(card);
}

export function cardIsCheckedByYou(card) {
  return card?.checkedByYou === true && evidenceIsOpenAmber(card);
}

function sentenceOf(row, card) {
  if (typeof card?.statement === "string" && card.statement.trim()) return card.statement;
  if (typeof row?.text === "string" && row.text.trim()) return row.text;
  if (typeof row?.statement === "string" && row.statement.trim()) return row.statement;
  return "";
}

export function applyWriterCheckedByYou(card, marked) {
  if (!card || typeof card !== "object") return card;
  if (marked === true && evidenceIsOpenAmber(card)) {
    if (card.checkedByYou === true) return card;
    return { ...card, checkedByYou: true };
  }
  if (card.checkedByYou === true) {
    const next = { ...card };
    delete next.checkedByYou;
    return next;
  }
  return card;
}

export function applyCheckedByYou(rows, marks) {
  const list = Array.isArray(rows) ? rows : [];
  if (marks == null) return list;
  const chosen = marks && typeof marks === "object" && !Array.isArray(marks) ? marks : {};
  if (!Object.keys(chosen).length) {
    let changed = false;
    const cleared = list.map((row) => {
      const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : row;
      if (card?.checkedByYou !== true) return row;
      changed = true;
      const nextCard = applyWriterCheckedByYou(card, false);
      return row?.qcCard ? { ...row, qcCard: nextCard } : nextCard;
    });
    return changed ? cleared : list;
  }
  let changed = false;
  const next = list.map((row) => {
    const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : row;
    const key = checkedByYouKey(sentenceOf(row, card));
    const marked = Boolean(key && chosen[key] === true);
    const nextCard = applyWriterCheckedByYou(card, marked);
    if (nextCard === card) return row;
    changed = true;
    return row?.qcCard ? { ...row, qcCard: nextCard } : nextCard;
  });
  return changed ? next : list;
}

export function checkedByYouCount(rows) {
  const list = Array.isArray(rows) ? rows : [];
  let count = 0;
  for (const row of list) {
    const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : row;
    if (cardIsCheckedByYou(card)) count += 1;
  }
  return count;
}

export function checkedByYouCountLine(count) {
  const n = Number(count) || 0;
  if (n === 1) return "1 sentence checked by the writer";
  if (n > 1) return `${n} sentences checked by the writer`;
  return "";
}

export function checkedByYouSentence(count) {
  const line = checkedByYouCountLine(count);
  if (!line) return "";
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

export function checkedByYouCountFromState(state, version) {
  const marks = checkedByYouFromState(state);
  if (!Object.keys(marks).length) return 0;
  const review = version?.review;
  const rows = Array.isArray(review?.statementRows)
    ? review.statementRows
    : (Array.isArray(review?.analysisResult?.statements) ? review.analysisResult.statements : []);
  return checkedByYouCount(applyCheckedByYou(rows, marks));
}
