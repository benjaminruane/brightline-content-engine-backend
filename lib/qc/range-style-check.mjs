/**
 * B601. Numeric ranges as "12-15" with the unit once.
 * Skip change/movement "from X to Y" and worded date ranges.
 * House-style notes only. No model call.
 */

const CHANGE_VERBS =
  /\b(?:rose|fell|increased|decreased|grew|declined|moved|went|climbed|dropped|improved|widened|narrowed|shifted|jumped|slid)\b/i;

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** True when "X to Y" describes a movement, not a static range. */
export function isMovementRange(sentence, matchIndex) {
  const before = sentence.slice(Math.max(0, matchIndex - 80), matchIndex);
  if (CHANGE_VERBS.test(before)) return true;
  if (/\bfrom\s+[\d$€££EURUSDGBP]/i.test(before + sentence.slice(matchIndex, matchIndex + 20))) {
    // "from 11.2x to 11.9x"
    if (/\bfrom\b/i.test(before.slice(-30))) return true;
  }
  return false;
}

/** Worded month/season ranges stay as written. */
export function isWordedDateRange(left, right) {
  const months = /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;
  return months.test(clean(left)) || months.test(clean(right));
}

/**
 * Find "X to Y" numeric ranges that should be "X-Y".
 * @returns {Array<{ surface: string, proposal: string, message: string }>}
 */
export function findRangeStyleNotes(statement) {
  // B707. CHANGE_VERBS decides whether "X to Y" is a movement. That is a word
  // list deciding meaning, so the note is removed. It is listed for the
  // reading-instructions batch.
  void statement;
  return [];
}

export function applyRangeStyleNotesToCard(card, { enabled = true } = {}) {
  if (!enabled) return card;
  const statement = clean(card?.statement || card?.text || "");
  const found = findRangeStyleNotes(statement);
  if (!found.length) return card;
  const existing = Array.isArray(card.houseStyleConcerns) ? card.houseStyleConcerns : [];
  const ids = new Set(existing.map((row) => row?.id || row?.message));
  const added = [];
  for (const note of found) {
    if (ids.has(note.id) || ids.has(note.message)) continue;
    added.push({
      id: note.id,
      ruleId: "numeric_range",
      kind: "house_range",
      message: note.message,
      surface: note.surface,
      preferred: note.proposal,
      proposedChange: note.proposal,
      severity: "note",
    });
  }
  if (!added.length) return card;
  return {
    ...card,
    houseStyleConcerns: [...existing, ...added],
  };
}
