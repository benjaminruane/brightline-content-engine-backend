/**
 * B444. The craft note talks about the writing. It is not the per-sentence
 * evidence note, and it is not checked against NOTE_BANNED_PHRASES.
 * This list bans only a claim that the evidence check passed.
 * A bare word such as confirmed, verified, correct, or supported is ordinary
 * editorial English and is not on this list.
 */

export const CRAFT_NOTE_BANNED_PHRASES = [
  { phrase: "the source confirms", pattern: /the source confirms/i },
  { phrase: "confirms the statement", pattern: /confirms the statement/i },
  { phrase: "verified against the source", pattern: /verified against the source/i },
  { phrase: "verified by the source", pattern: /verified by the source/i },
  { phrase: "the figures are verified", pattern: /the figures are verified/i },
  { phrase: "figures are verified", pattern: /figures are verified/i },
  { phrase: "supported by the source", pattern: /supported by the source/i },
  { phrase: "the source supports", pattern: /the source supports/i },
  { phrase: "confirmed by the source", pattern: /confirmed by the source/i },
  { phrase: "confirmed against the source", pattern: /confirmed against the source/i },
  { phrase: "aligns with the source", pattern: /aligns with the source/i },
  { phrase: "the source verifies", pattern: /the source verifies/i },
  { phrase: "evidence confirms", pattern: /evidence confirms/i },
  { phrase: "the evidence check passed", pattern: /the evidence check passed/i },
  { phrase: "source confirms", pattern: /\bsource confirms\b/i },
];

/** The phrase that asserts the evidence check passed, or null. */
export function craftNoteEndorsement(text) {
  if (typeof text !== "string") throw new Error("craftNoteEndorsement: text is missing");
  const hit = CRAFT_NOTE_BANNED_PHRASES.find((row) => row.pattern.test(text));
  return hit ? hit.phrase : null;
}

const SUPPORT_CLAIM = /the source confirms|confirms the statement|verified against the source|verified by the source|the figures are verified|figures are verified|supported by the source|the source supports|confirmed by the source|confirmed against the source|aligns with the source|the source verifies|evidence confirms|the evidence check passed|\bsource confirms\b/i;

const UNSUPPORTED_STATES = new Set(["conflicts", "not_in_source", "beyond", "partial"]);

function flat(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function cardState(card) {
  return card?.combinedVerdict?.state || card?.statementVerdict?.state || card?.sentenceState || "";
}

/** Text the cards and pairs already state: labels, reasons, quotes, and what the source supports. */
export function statedByCards(cards, pairs) {
  const parts = [];
  for (const card of Array.isArray(cards) ? cards : []) {
    parts.push(
      card?.sentenceLabel,
      card?.combinedVerdict?.label,
      card?.shownReason,
      card?.reason,
      card?.evidenceSummary,
      card?.statement,
    );
    for (const fact of Array.isArray(card?.readingFacts) ? card.readingFacts : []) {
      if (fact?.status === "matched") parts.push(fact.surface);
    }
  }
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    parts.push(pair?.note, pair?.leftQuote, pair?.rightQuote, pair?.sourceSupports, pair?.leftName, pair?.rightName);
  }
  return flat(parts.filter((part) => typeof part === "string" && part.trim()).join("\n"));
}

function distinctive(text) {
  return flat(text)
    .replace(/[%,]/g, " ")
    .split(" ")
    .map((word) => word.trim())
    .filter((word) => word && (/\d/.test(word) || word.length > 5))
    .filter((word) => !/^(?:source|supports|support|confirms|confirm|verified|figures|against|sentence|opening|draft|statement)$/.test(word));
}

/**
 * B724. The note may state anything this review's cards state.
 * A support phrase is refused only when a card does not support the sentence
 * and the note's claim is not already in those cards or pairs.
 * With no cards and no pairs, a support phrase is still a claim nothing states.
 */
export function unsupportedNoteClaim(text, { cards = [], pairs = [] } = {}) {
  if (typeof text !== "string") throw new Error("unsupportedNoteClaim: text is missing");
  const list = Array.isArray(cards) ? cards : [];
  const pairList = Array.isArray(pairs) ? pairs : [];
  if (!SUPPORT_CLAIM.test(text)) return null;
  const corpus = statedByCards(list, pairList);
  const unsupported = list.filter((card) => UNSUPPORTED_STATES.has(cardState(card)));
  if ((list.length || pairList.length) && !unsupported.length) return null;
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const hit = sentence.match(SUPPORT_CLAIM);
    if (!hit) continue;
    const phrase = hit[0].toLowerCase();
    const tokens = distinctive(sentence);
    if (corpus && corpus.includes(flat(sentence))) continue;
    const stated = tokens.some((word) => corpus.includes(word));
    if (stated) continue;
    if (!list.length && !pairList.length) return phrase;
    if (unsupported.length) return phrase;
  }
  return null;
}
