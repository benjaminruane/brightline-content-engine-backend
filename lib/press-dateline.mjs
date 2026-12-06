/**
 * B547. The press-release dateline placeholder stays only when the source
 * lacks the city or the date.
 */
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const DATE_RE = new RegExp(
  `\\b(?:\\d{1,2}\\s+(?:${MONTHS})\\s+\\d{4}|(?:${MONTHS})\\s+\\d{1,2},?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2})\\b`,
  "i"
);
// AUTHOR-NAME-BLIND: this finds a city after "in" or "at" so a dateline can be filled. It is not a person or an organisation.
const CITY_RE = /\b(?:in|at)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/;
const PLACEHOLDER_RE = /\[City\],\s*\[Date\]\.?\s*/g;

export function sourceHasCity(text) {
  return CITY_RE.test(String(text || ""));
}

export function sourceHasDate(text) {
  return DATE_RE.test(String(text || ""));
}

export function omitDatelineWhenSourceHasBoth(draft, sourceText) {
  if (typeof draft !== "string") return draft;
  const source = String(sourceText || "");
  if (!sourceHasCity(source) || !sourceHasDate(source)) return draft;
  return draft.replace(PLACEHOLDER_RE, "");
}

const BODY_START = new RegExp(
  `\\b(?:In|On)\\s+(?:${MONTHS})(?:\\s+\\d{1,2},?)?\\s+(?:19|20)\\d{2}\\b|\\b\\d{1,2}\\s+(?:${MONTHS})\\s+(?:19|20)\\d{2}\\b`,
  "i",
);

/**
 * A press release keeps the release line, the headline, and the body on separate lines.
 * A draft that runs them together is split at the first dated sentence.
 */
export function separatePressReleaseHeadline(draft) {
  if (typeof draft !== "string" || !draft.trim()) return draft;
  const flat = draft.replace(/\r\n/g, "\n").replace(/[ \t]*\n[ \t]*/g, " ").replace(/[ \t]{2,}/g, " ").trim();
  const marker = /for immediate release/i.exec(flat);
  if (!marker) return `FOR IMMEDIATE RELEASE\n\n${splitUnmarkedHeadline(flat)}`;
  const rest = flat.slice(marker.index + marker[0].length).trim();
  const body = BODY_START.exec(rest);
  if (!body || body.index < 8) return `FOR IMMEDIATE RELEASE\n\n${splitUnmarkedHeadline(rest)}`.trim();
  const headline = rest.slice(0, body.index).replace(/[\s.:]+$/g, "").trim();
  const bodyText = rest.slice(body.index).trim();
  return ["FOR IMMEDIATE RELEASE", "", headline, "", bodyText].join("\n");
}

/**
 * The app places a press headline on its own line. The model returns the two fields.
 * The release line is the press-release convention. A missing field is logged.
 */
export function layOutPressRelease({ headline, body }) {
  const head = String(headline || "").replace(/\s+/g, " ").trim().replace(/[,:;.\s]+$/g, "");
  const rest = String(body || "").trim();
  if (!head || !rest) console.error("[press] headline or body was missing");
  const lines = ["FOR IMMEDIATE RELEASE", ""];
  if (head) lines.push(head, "");
  if (rest) lines.push(rest);
  return lines.join("\n").trim();
}

export function pressModelFields(parsed) {
  const headline = typeof parsed?.headline === "string" ? parsed.headline.trim() : "";
  const body = typeof parsed?.body === "string" ? parsed.body.trim() : "";
  if (!headline && !body) return "";
  return layOutPressRelease({ headline, body });
}

/**
 * Press releases always end as headline and body on separate lines.
 * Prefer the model's headline/body fields; otherwise split a flat draft.
 * Callers: api/generate.js, api/rewrite.js, scripts/diagnostic/b660h/measure.mjs.
 */
export function ensurePressLayout(parsed, draftText = "") {
  const fromFields = pressModelFields(parsed);
  if (fromFields) return fromFields;
  const text = String(draftText || "").trim();
  if (!text) {
    console.error("[press] headline or body was missing");
    return "";
  }
  return separatePressReleaseHeadline(text);
}

const PLACEHOLDER_ASKS = [
  [
    "Open with 'FOR IMMEDIATE RELEASE' on its own line.",
    "Return the headline and the body as separate fields. Do not write FOR IMMEDIATE RELEASE in either field.",
  ],
  [
    "After the headline, open the lead with the dateline placeholder '[City], [Date]', unless the source gives both the city and the date.",
    "The lead answers who, what, when, and where from today's sources. Do not write a dateline placeholder.",
  ],
  [
    "If a quote is provided (speaker name and title), include it as a direct quote in the second paragraph, attributed exactly as given. If no quote is provided, include a clearly marked placeholder: [QUOTE: Insert quote from [Speaker Name], [Title]]",
    "Include a quote only when today's sources give the speaker's words. Do not write a quote placeholder.",
  ],
  [
    "Close with a short boilerplate paragraph placeholder: [BOILERPLATE: About [Firm Name]]",
    "Describe the firm only when today's sources describe it. Do not write a boilerplate placeholder.",
  ],
  [
    "Open with FOR IMMEDIATE RELEASE. After the headline, open the lead with the dateline placeholder '[City], [Date]', unless the source gives both the city and the date.",
    "Return the headline and the body as separate fields. The lead uses the city and the date only when today's sources state them. Do not write a placeholder.",
  ],
];

/** Drafting prompts do not ask for bracketed placeholders. Review copy is unchanged. */
export function draftingTextWithoutPlaceholders(text) {
  let out = String(text || "");
  for (const [from, to] of PLACEHOLDER_ASKS) out = out.split(from).join(to);
  return out;
}

function splitUnmarkedHeadline(flat) {
  const first = flat.match(/^([A-Z][\w'&.-]+\s+[A-Z][\w'&.-]+)\b/);
  if (first) {
    const again = flat.indexOf(first[1], first[1].length);
    const period = flat.search(/[.!?]/);
    if (again >= 12 && (period === -1 || again < period)) {
      return `${flat.slice(0, again).trim()}\n\n${flat.slice(again).trim()}`;
    }
  }
  const sentence = flat.match(/^(.+?[.!?])\s+(\S[\s\S]+)$/);
  if (sentence) return `${sentence[1]}\n\n${sentence[2]}`;
  return flat;
}
