/**
 * B660. A number word above the account's spelling ceiling becomes a numeral.
 * Quoted text is left alone by the caller.
 */
import { spellThroughFor } from "./render.mjs";

const WORD_VALUE = Object.freeze({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
});

const SCALE = Object.freeze({
  hundred: 100,
  thousand: 1000,
  million: 1000000,
  billion: 1000000000,
});

const WORD = Object.keys(WORD_VALUE).sort((left, right) => right.length - left.length).join("|");
const NUMBER_WORD_RE = new RegExp(
  `\\b(${WORD}(?:[-\\s](?:${WORD}))?)(?:\\s+(hundred))?(?:\\s+(thousand|million|billion))?\\b`,
  "gi",
);

function valueOf(head, hundred, scale) {
  const parts = String(head || "").toLowerCase().split(/[-\s]+/).filter(Boolean);
  let total = 0;
  for (const part of parts) {
    const value = WORD_VALUE[part];
    if (!Number.isInteger(value)) return null;
    total += value;
  }
  if (!total) return null;
  if (hundred) total *= 100;
  if (scale) total *= SCALE[String(scale).toLowerCase()] || 1;
  return total;
}

function grouped(value, thousands) {
  const mark = thousands === "apostrophe" ? "'" : thousands === "space" ? " " : ",";
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, mark);
}

/** Number words above the account ceiling, written as numerals. */
export function spellLargeNumberWords(text, choices) {
  const source = typeof text === "string" ? text : "";
  if (!source) return source;
  const ceiling = spellThroughFor(choices);
  return source.replace(NUMBER_WORD_RE, (full, head, hundred, scale) => {
    const value = valueOf(head, hundred, scale);
    if (!Number.isInteger(value) || value <= ceiling) return full;
    return grouped(value, choices?.thousands);
  });
}
