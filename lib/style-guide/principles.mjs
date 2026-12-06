/**
 * Writing principles. One short example each.
 * House style choices are not principles. Compliance rules are not principles.
 */
import { parseAsAtDate } from "../text-tags.mjs";

export const DRAFT_FACTS_LINE = "State only what today's sources support. Do not add a fact, a plan, a priority, an opinion, a characterisation, a causal link, a description of the business, an outlook, a quote, or boilerplate that the sources do not state, except a carried-over assertion from a past text about the same investment, placed once after the news. A description of the company or fund may be carried over only when today's sources or that same-investment past text state it; never invent one. Keep each fact today's sources state unless the length limit forces a cut, including a nil statement the sources make. Say each fact once. Do not invent a filler in place of a source fact. Do not expand a cause beyond the words today's sources use. Do not leave a square-bracket blank, and do not invent a bracketed checklist. When the source gives the size of a move, write that size. When the house style is movement only, state the move and do not write the resulting value or the cash amount of a call or a distribution. An update or a revaluation speaks of the period, not as at the reference date. A transaction opens with In and the month and year when that date is known, as in In November 2026. A since-inception or cumulative figure is not tied to that period; do not attach the period to it. The first sentence after any greeting or press-release headline states the news today's sources state. A past text about a different company supplies structure and tone only. A rewrite follows the whole instruction and keeps a source fact the instruction does not ask to remove.";

export const WRITING_PRINCIPLES = Object.freeze([
  {
    id: "investment_story",
    text: "Tell the investment story, not the paperwork. Leave out notice numbers, payment dates, clauses, accruals, cash-flow adjustments, per-driver decompositions, and a statement that the methodology was unchanged.",
    example: "The fund called capital for two new investments, not Notice 14 dated 3 March.",
  },
  {
    id: "lead_with_what_happened",
    text: "Lead with the news. The main clause carries who, what changed, and by how much together. Put a company or fund description in its own sentence, or after the news, never between an action and its result. A transaction opens with the transaction date when that date is given. An update or a revaluation speaks of the period named by the reference date. The opening date anchors the text, never a second date for a step in the same story. Do not use both dates for the same event. Commentary and opinion, including a special topic and a general commentary, open with their subject and do not invent a dated framing.",
    example: "Norvane Health's valuation rose 7% in the third quarter of 2026. In September 2026, Kestrel Partners Fund IV distributed proceeds from the sale of a 60% stake in Harbourline Foods.",
  },
  {
    id: "only_what_sources_support",
    text: "State only what today's sources support. Connective wording is fine. Do not add a fact, a plan, a priority, an opinion, a characterisation, a causal link, or a capability the sources do not state. An instruction to cover priorities, plans, outlook, or value creation applies only where today's sources state that point. Do not write it in general terms. A carried-over assertion from a past text is marked for the writer. Keep each fact today's sources state unless the length limit forces a cut. Do not invent a filler in place of a source fact. Add a closing sentence only when it adds something the sources support.",
    example: "The company opened four new clinics in the quarter and now operates 68 clinics.",
    incorrect: [
      "Near-term priorities include ramping patient volumes.",
      "The firm is working with management to embed the new clinics.",
      "The company provides general and specialist dental services.",
    ],
  },
  {
    id: "do_not_describe_the_draft",
    text: "A draft never describes itself or names its own text type. It has no title line unless the output type requires one, such as a press release headline, or the user asked for a title.",
    example: "In March 2026, the fund's software holdings fell less than the public software indices.",
    incorrect: [
      "HPIF quarterly commentary",
      "This special topic focuses on the fund's software exposure.",
    ],
  },
  {
    id: "depth_over_breadth",
    text: "Depth over breadth. Tell the element that sets the direction, and tell it well.",
    example: "One reason the commitment was made, with the figure that supports it, rather than a list of every theme in the paper.",
  },
  {
    id: "intelligent_outsider",
    text: "Write for an intelligent outsider. Introduce each company or fund briefly when it is first named, using only a description today's sources or a same-investment past text state. If neither supplies one, name it without inventing a description. The description is its own sentence, or it follows the news. It never sits between an action and its result. Use plain words. Explain source jargon or leave it out. Do not leave an ambiguous it.",
    example: "A description of the company or fund comes only from today's sources or a same-investment past text.",
  },
  {
    id: "speak_for_the_firm",
    text: "An investor letter is the firm writing to its investors. When the main source is third-party research, open in the firm's voice and frame the piece as research being shared, then credit the author's views as theirs. Speak precisely for the firm. Name the authoring organisation only where it is the actor or its own decision is the subject. In a capital call or a distribution the fund calls or distributes, with no named recipient or payer. Do not write that the firm paid a capital call or received a distribution. Name the authoring organisation in commentary and press releases when it acts, and say the firm when that name is empty. Use we in investor letters and LinkedIn posts. The firm's plans are intentions. The words the firm and we mean only the user's own firm. Every other company, fund, manager or general partner is called by its name. The roles in the draft match the source: who paid, who received, who bought and who sold. On a capital call or a distribution, do not name the payer or the recipient. When the source is another manager's or author's commentary, credit that person by name and keep the firm's voice for framing only. The credit carries through the draft, as in Marks argues or in Oaktree's view. Do not give the firm a view the source attributes to someone else. Do not state the firm's own actions, holdings, positioning or decisions unless the source states them as the firm's. If the source gives no firm positioning, do not invent one. The draft may end on the author's conclusion, credited to that author. When the source's subject is a different company, fund or manager, or when no authoring organisation is named and the subject is a named company, name the subject and write about it in the third person, in every output type, including an investor letter and a LinkedIn post. Do not use we or the firm for that subject. Do not describe another author's views as the firm's.",
    example: "We intend to commit. Marks argues that spreads are wide. In September 2026, Kestrel Partners Fund IV called capital to fund the investment the notice names.",
  },
  {
    id: "public_means_public",
    text: "Public means public. In a public text, an exact figure is stated only when a public source states it. A figure from a restricted source is approximated at the account's chosen closeness, and the band must contain the real rate when the figure is growth or a decline. An investment amount, a valuation, a multiple, an IRR, a DPI, or a return is left out unless a public source states it. Do not leave a stub, and do not write up significantly. A complete text states the figures.",
    example: "A restricted source says USD 9.1 million. A public text says more than USD 9 million, or close to USD 10 million when the account chooses the broader wording.",
  },
  {
    id: "end_with_substance",
    text: "End with substance or do not add a closing sentence. A last sentence has to add insight, ideally the team's overall view in its own sentiment, carried with its specifics. Never recap what the draft already said. Do not add a closing sentence that only repeats points already made. Do not promise a section the draft does not deliver. Each sentence must carry a fact or an insight. A sentence that only previews, summarises, or restates a neighbouring sentence is left out.",
    example: "The team expects the entry multiple to be earned back inside four years, because the source ties that payback to the entry multiple and the timetable.",
    incorrect: [
      "supports a compelling risk-reward profile for this new portfolio company",
      "These factors make ABC a compelling investment",
      "The sale of the shares reflected value created during Kestrel's ownership.",
    ],
  },
  {
    id: "keep_the_figures",
    text: "A comparison from the source keeps what is compared with what. If the source says a target was about 75% larger than Fund III, do not apply that 75% to a different fund. Keep the figures. Detail the writer can trim is better than a thin draft, inside the length limit and inside the public rule. The top of the length range is the limit. Stay at or under that number. When the sources support a prime point for this text type, cover that point before the draft stops short of the range.",
    example: "A supported percentage stays, even when a later edit could cut it.",
  },
  {
    id: "deal_status",
    text: "Commentary is written after the firm has decided, so state the firm's decision as made: agreed to invest, committed, or agreed to acquire. Claim completion only when a source says it is done. State the transaction's status as the facts source states it at its own date, such as expected to complete in the first quarter of 2027. A recommendation or a request for approval is not a completion. Another party's recommendation that is itself a fact, such as a board recommending a dividend, stays as stated. Do not make the investment team or a committee the actor of the decision. In the commentary, do not write about how this text was prepared or which sources it used; that belongs only in the Methodology Note.",
    example: "The investment committee paper recommends the commitment. The draft says: In October 2026, Halden Group committed to Aldermoor Capital Fund VI.",
  },
  {
    id: "cash_amounts",
    text: "Do not state cash amounts that were committed, called, distributed, or invested, or the size of the firm's own investment, unless the special instructions ask for them. Ratios, multiples, and percentages may be stated.",
    example: "DPI may be stated. The dollar amount distributed may not, unless the instructions ask.",
    ownInvestment: "The firm's own investment amount may be stated. Do not state cash amounts that were committed, called, or distributed, unless the special instructions ask for them.",
  },
  {
    id: "words_of_size",
    text: "Words of size must match the source. Do not call a small change significant or a large change modest.",
    example: "A 2% move the source calls slight stays slight.",
  },
]);

const OWN_INVESTMENT_EVENTS = new Set(["NEW_DIRECT_INVESTMENT", "ADD_ON_DIRECT_INVESTMENT"]);

export function principleById(id) {
  const found = WRITING_PRINCIPLES.find((row) => row.id === id);
  if (!found) throw new Error(`writing principles: missing ${id}`);
  return found;
}

/**
 * The same principles for Generate, Rewrite, and Adapt.
 * @param {{ eventType?: string }} [opts]
 */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_INDEX = new Map(MONTHS.flatMap((name, index) => {
  const short = name.slice(0, 3).toLowerCase();
  return [[name.toLowerCase(), index], [short, index]];
}));

/** A month and year from a transaction date, or "" when the field cannot be read. */
export function monthAndYear(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return "";
  const iso = text.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (iso) {
    const month = Number(iso[2]);
    if (month >= 1 && month <= 12) return `${MONTHS[month - 1]} ${iso[1]}`;
  }
  const named = text.match(/\b([A-Za-z]+)\.?\s+((?:19|20)\d{2})\b/);
  if (named && MONTH_INDEX.has(named[1].toLowerCase().slice(0, 3)) && MONTHS.some((name) => name.toLowerCase().startsWith(named[1].toLowerCase().slice(0, 3)))) {
    const index = MONTH_INDEX.get(named[1].toLowerCase().slice(0, 3));
    if (named[1].length === 3 || named[1].toLowerCase() === MONTHS[index].toLowerCase()) {
      return `${MONTHS[index]} ${named[2]}`;
    }
  }
  const dayFirst = text.match(/\b(\d{1,2})\s+([A-Za-z]+)\s+((?:19|20)\d{2})\b/);
  if (dayFirst && MONTH_INDEX.has(dayFirst[2].toLowerCase().slice(0, 3))) {
    return `${MONTHS[MONTH_INDEX.get(dayFirst[2].toLowerCase().slice(0, 3))]} ${dayFirst[3]}`;
  }
  return "";
}

const UPDATE_EVENTS = new Set([
  "DIRECT_INVESTMENT_REVALUATION",
  "FUND_REVALUATION",
  "OTHER_UPDATE",
]);

const TRANSACTION_EVENTS = new Set([
  "NEW_DIRECT_INVESTMENT",
  "ADD_ON_DIRECT_INVESTMENT",
  "DIRECT_INVESTMENT_EXIT",
  "NEW_SECONDARY_INVESTMENT",
  "NEW_PRIMARY_COMMITMENT",
  "NEW_FUND_COMMITMENT",
  "FUND_CAPITAL_CALL",
  "FUND_DISTRIBUTION",
]);

/** An update or a revaluation speaks of the reference-date period, not a transaction opening. */
export function isUpdateOrRevaluation(eventType) {
  return UPDATE_EVENTS.has(eventType);
}

/** A dated transaction, a call, a distribution, or a press release. A revaluation is not one. */
export function opensWithDate(eventType, outputType) {
  if (isUpdateOrRevaluation(eventType)) return false;
  if (TRANSACTION_EVENTS.has(eventType)) return true;
  if (eventType === "GENERAL") return String(outputType || "").toLowerCase() === "press_release";
  if (!eventType) return true;
  return false;
}

const QUARTER_ENDS = Object.freeze({
  3: ["first", "Q1"],
  6: ["second", "Q2"],
  9: ["third", "Q3"],
  12: ["fourth", "Q4"],
});

/** House-style period for a reference date. A quarter-end is the quarter. Any other date is its month. */
export function periodFromReferenceDate(raw, periods) {
  const parsed = parseAsAtDate(raw);
  if (!parsed) return "";
  const last = new Date(Date.UTC(parsed.year, parsed.month, 0)).getUTCDate();
  const quarter = parsed.day === last ? QUARTER_ENDS[parsed.month] : null;
  if (quarter) {
    return periods === "abbreviated" ? `in ${quarter[1]} ${parsed.year}` : `in the ${quarter[0]} quarter of ${parsed.year}`;
  }
  return `in ${MONTHS[parsed.month - 1]} ${parsed.year}`;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * An update or a revaluation speaks of the reference-date period.
 * "as at" that date is the same role, so it is rewritten to the period.
 * Callers: api/generate.js, api/rewrite.js.
 */
export function speakUpdatePeriod(draft, { eventType, referenceDate, periods } = {}) {
  const text = String(draft || "");
  if (!isUpdateOrRevaluation(eventType)) return text;
  const period = periodFromReferenceDate(referenceDate, periods);
  const dated = fullDate(referenceDate);
  if (!period || !dated) return text;
  const forms = [
    `${dated.day} ${dated.monthName} ${dated.year}`,
    `${dated.monthName} ${dated.day}, ${dated.year}`,
  ];
  let out = text;
  for (const form of forms) {
    const re = new RegExp(`\\bas\\s+(?:at|of)\\s+${escapeRegExp(form)}\\b`, "gi");
    out = out.replace(re, (match, offset, whole) => {
      const before = String(whole).slice(0, offset);
      const atStart = offset === 0 || /(?:^|[.!?]\s+)$/.test(before);
      return atStart ? `${period.charAt(0).toUpperCase()}${period.slice(1)}` : period;
    });
  }
  return out;
}

export function fullDate(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return null;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const named = text.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+((?:19|20)\d{2})$/);
  if (!iso && !named) return null;
  const year = Number(iso ? iso[1] : named[3]);
  const day = Number(iso ? iso[3] : named[1]);
  let index = -1;
  if (iso) {
    const month = Number(iso[2]);
    if (month >= 1 && month <= 12) index = month - 1;
  } else {
    const key = named[2].toLowerCase();
    const found = MONTH_INDEX.get(key.slice(0, 3));
    if (found != null && (key.length === 3 || key === MONTHS[found].toLowerCase())) index = found;
  }
  if (index < 0 || year < 1000 || year > 9999) return null;
  const dim = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  if (day < 1 || day > dim) return null;
  return { day, monthName: MONTHS[index], year: String(iso ? iso[1] : named[3]) };
}

function openingDateLine(opts, dated) {
  const eventType = typeof opts?.eventType === "string" ? opts.eventType : "";
  const raw = opts?.transactionDate;
  if (isUpdateOrRevaluation(eventType)) {
    const period = periodFromReferenceDate(opts?.referenceDate, opts?.periods);
    if (!period) {
      console.error("[style] an update has no reference date to speak from");
      return "This is an update or a revaluation. Speak of the period the reference date names. The reference date was not found. Do not also open with a transaction date for the same event.";
    }
    return `This is an update or a revaluation. Speak of the period as ${period}. Do not also open with a transaction date for the same event. A since-inception or cumulative figure is not tied to that period; do not write that such a figure was in the period or in the quarter.`;
  }
  const withDay = fullDate(raw);
  if (withDay) {
    const shown = `${withDay.day} ${withDay.monthName} ${withDay.year}`;
    if (!dated) {
      return `This text is commentary or opinion. Open with the subject. Do not invent a month and year as the frame. The transaction date field is ${shown}. Use the day where it reads naturally.`;
    }
    return `The transaction date for this draft is ${shown}. This date includes the day, so do not open with the month and year alone. Use the day where it reads naturally, as in On ${shown}, we agreed. Do not also state the reference-date period for the same event.`;
  }
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!dated) {
    const shown = text ? ` The transaction date field is ${monthAndYear(text) || text}.` : "";
    return `This text is commentary or opinion. Open with the subject. Do not invent a month and year as the frame.${shown}`;
  }
  if (!text) {
    return "The transaction date field is empty. Open with In, then the month and year the source itself gives. Do not also state the reference-date period for the same event.";
  }
  const monthYear = monthAndYear(text);
  if (!monthYear) {
    console.error("[style] the transaction date could not be read as a month and year", text);
    return `The transaction date field is "${text}". It could not be read as a month and year. Open with In, then the month and year the source itself gives. Do not also state the reference-date period for the same event.`;
  }
  return `The transaction date for this draft is ${monthYear}. Open with In ${monthYear}. Open with the month and year from the transaction date field. Do not also state the reference-date period for the same event.`;
}

export function renderPrinciples(opts = {}) {
  const eventType = typeof opts.eventType === "string" ? opts.eventType : "";
  const day = fullDate(opts?.transactionDate);
  const dayShown = day && opensWithDate(eventType, opts?.outputType)
    ? `${day.day} ${day.monthName} ${day.year}`
    : "";
  const blocks = WRITING_PRINCIPLES.map((row) => {
    let text = row.id === "cash_amounts" && OWN_INVESTMENT_EVENTS.has(eventType) && row.ownInvestment
      ? row.ownInvestment
      : row.text;
    let example = row.example;
    if (row.id === "lead_with_what_happened" && dayShown) {
      text = `Lead with the news. The main clause carries who, what changed, and by how much together. Put a company or fund description in its own sentence, or after the news, never between an action and its result. The transaction date is ${dayShown}. Open with that day where it reads naturally, as in On ${dayShown}, we agreed. Do not open with the month and year alone. Do not also state the reference-date period for the same event. Commentary and opinion, including a special topic and a general commentary, open with their subject and do not invent a dated framing.`;
      example = `On ${dayShown}, we agreed the investment.`;
    }
    const incorrect = Array.isArray(row.incorrect)
      ? row.incorrect.filter((item) => eventType !== "GENERAL" || !item.includes("portfolio company"))
      : [];
    const shown = incorrect.length ? `${example} Not: ${incorrect.join(" Not: ")}` : example;
    return `${text} Example: ${shown}`;
  });
  const date = opts && (Object.prototype.hasOwnProperty.call(opts, "transactionDate") || Object.prototype.hasOwnProperty.call(opts, "referenceDate"))
    ? `\n\n${openingDateLine({ ...opts, eventType }, opensWithDate(eventType, opts.outputType))}`
    : "";
  return `Writing principles:\n- ${blocks.join("\n- ")}${date}`;
}
