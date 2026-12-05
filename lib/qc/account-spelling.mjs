/**
 * B547. Drafting follows the account's spelling, not the source's.
 * The pairs are the ones a source commonly copies across.
 */
const UK_TO_US = [
  ["neighbours", "neighbors"],
  ["neighbour", "neighbor"],
  ["organised", "organized"],
  ["organising", "organizing"],
  ["organisation", "organization"],
  ["organisations", "organizations"],
  ["recognised", "recognized"],
  ["recognising", "recognizing"],
  ["favour", "favor"],
  ["favours", "favors"],
  ["favourite", "favorite"],
  ["colour", "color"],
  ["colours", "colors"],
  ["labour", "labor"],
  ["honour", "honor"],
  ["behaviour", "behavior"],
  ["centre", "center"],
  ["centres", "centers"],
  ["defence", "defense"],
  ["labelled", "labeled"],
  ["travelled", "traveled"],
  ["modelling", "modeling"],
  ["litre", "liter"],
  ["litres", "liters"],
  ["programme", "program"],
  ["programmes", "programs"],
  ["realisation", "realization"],
  ["realisations", "realizations"],
  ["realise", "realize"],
  ["realised", "realized"],
  ["realising", "realizing"],
  ["annualise", "annualize"],
  ["annualised", "annualized"],
  ["annualises", "annualizes"],
  ["annualising", "annualizing"],
  ["capitalise", "capitalize"],
  ["capitalised", "capitalized"],
  ["capitalises", "capitalizes"],
  ["capitalising", "capitalizing"],
  ["finalise", "finalize"],
  ["finalised", "finalized"],
  ["finalises", "finalizes"],
  ["finalising", "finalizing"],
];

function swapCase(from, to, text) {
  const pattern = new RegExp(`\\b${from}\\b`, "gi");
  return text.replace(pattern, (match) => {
    if (match[0] === match[0].toUpperCase()) return to[0].toUpperCase() + to.slice(1);
    return to;
  });
}

/** Leave quoted spans untouched. A possessive apostrophe is not a quote. */
export function mapOutsideQuotes(text, mapFn) {
  const source = String(text ?? "");
  let out = "";
  let start = 0;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch !== "\"" && ch !== "'") {
      i += 1;
      continue;
    }
    const prev = source[i - 1] || "";
    const next = source[i + 1] || "";
    if (ch === "'" && /[A-Za-z]/.test(prev) && /[A-Za-z]/.test(next)) {
      i += 1;
      continue;
    }
    let close = i + 1;
    while (close < source.length && source[close] !== ch) close += 1;
    if (close >= source.length) {
      i += 1;
      continue;
    }
    out += mapFn(source.slice(start, i));
    out += source.slice(i, close + 1);
    start = close + 1;
    i = close + 1;
  }
  out += mapFn(source.slice(start));
  return out;
}

export function applyAccountSpelling(text, spelling) {
  if (typeof text !== "string") return text;
  if (spelling !== "US" && spelling !== "UK") {
    if (typeof spelling === "string" && spelling.trim()) console.error("[style] spelling has no transform", spelling);
    return text;
  }
  return mapOutsideQuotes(text, (chunk) => {
    let out = chunk;
    for (const [uk, us] of UK_TO_US) {
      if (spelling === "US") out = swapCase(uk, us, out);
      else out = swapCase(us, uk, out);
    }
    return out;
  });
}
