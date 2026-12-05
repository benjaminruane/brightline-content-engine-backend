/**
 * B657a. Fixed-meaning approximations are true or false by the figure itself.
 * Vague wording is named beside the source figure for the existing reading.
 * Callers: reading-review.mjs (the note and the reader prompt) and exit-gate.mjs
 * (a public proposal). applyConfidentialFigures is called from here for that
 * proposal only. It is also called from public-figures.mjs and the two handlers.
 * The reading prompt change is what moves the pipeline stamp.
 */
import { extractElements, elementFound } from "./b394-elements.mjs";
import { applyConfidentialFigures } from "../style-guide/confidential-figures.mjs";

const VAGUE_NUMBER = /\b(nearly|about|around|approximately|close to)\s+((?:USD|EUR|GBP|CHF|CAD|AUD)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|thousand))?|\d[\d,]*(?:\.\d+)?)/gi;
const VAGUE_WORD = /\b(broadly stable|edged up|edged down|high single-digit|mid single-digit|low single-digit|strong growth|significant growth|modest growth|modest|significant|flat)\b/gi;

function tidy(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function moneyValue(surface) {
  const match = String(surface || "").match(/(\d+(?:\.\d+)?)\s*(million|billion|thousand)?/i);
  if (!match) return null;
  const scale = (match[2] || "").toLowerCase();
  const mult = scale === "billion" ? 1e9 : scale === "million" ? 1e6 : scale === "thousand" ? 1e3 : 1;
  return Number(match[1]) * mult;
}

function nearestMoney(sourceText, surface) {
  const target = moneyValue(surface);
  if (target == null) return "";
  let best = "";
  let gap = Infinity;
  const re = /\b((?:USD|EUR|GBP|CHF|CAD|AUD)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|thousand))?)\b/gi;
  for (const match of String(sourceText || "").matchAll(re)) {
    const value = moneyValue(match[1]);
    if (value == null) continue;
    const rel = Math.abs(value - target) / Math.max(Math.abs(target), 1);
    if (rel < gap) {
      gap = rel;
      best = tidy(match[1]);
    }
  }
  return gap <= 0.5 ? best : "";
}

function nearestCount(sourceText, surface) {
  const target = Number(String(surface).replace(/[^\d.]/g, ""));
  if (!Number.isFinite(target) || target < 1000) return "";
  let best = "";
  let gap = Infinity;
  const re = /\b(\d{1,3}(?:,\d{3})+|\d{4,})\b/g;
  for (const match of String(sourceText || "").matchAll(re)) {
    const value = Number(match[1].replace(/,/g, ""));
    const rel = Math.abs(value - target) / Math.max(target, 1);
    if (rel < gap) {
      gap = rel;
      best = match[1];
    }
  }
  return gap <= 0.5 ? best : "";
}

function nearestPercent(sourceText) {
  const match = String(sourceText || "").match(/-?\d+(?:\.\d+)?\s*(?:%|percent\b)/i);
  return match ? tidy(match[0]) : "";
}

function shownClaim(element, statement) {
  if (element.band) return tidy(element.surface);
  const text = String(statement || "");
  const prefix = text.slice(Math.max(0, element.start - 16), element.start);
  const hedge = prefix.match(/(more than|less than|at least|above|below|over|under)\s*$/i);
  return tidy(`${hedge ? hedge[1] : ""} ${element.surface}`);
}

function falseReason(element, sourceText, statement) {
  const surface = shownClaim(element, statement);
  if (element.band) {
    const beside = nearestPercent(sourceText) || "the source figure";
    return `${beside} does not support ${surface}.`;
  }
  const beside = nearestMoney(sourceText, surface) || nearestCount(sourceText, surface) || nearestPercent(sourceText) || "the source figure";
  return `${beside} does not support ${surface}.`;
}

/** True and false fixed-meaning wording in one sentence. */
export function fixedClaims(statement, sourceText) {
  const elements = extractElements(statement, statement, sourceText);
  const rows = [];
  for (const element of elements) {
    const fixed = element.band || element.hedge === "gt" || element.hedge === "lt" || element.hedge === "gte";
    if (!fixed) continue;
    const holds = elementFound(element, sourceText);
    rows.push({
      surface: element.surface,
      holds,
      reason: holds ? "" : falseReason(element, sourceText, statement),
    });
  }
  return rows;
}

/** Vague wording placed beside the source figure, for the reading model. */
export function vaguePairs(statement, sourceText) {
  const text = String(statement || "");
  const pairs = [];
  for (const match of text.matchAll(VAGUE_NUMBER)) {
    const beside = /USD|EUR|GBP|CHF|CAD|AUD/i.test(match[2])
      ? nearestMoney(sourceText, match[2])
      : (nearestCount(sourceText, match[2]) || nearestMoney(sourceText, match[2]));
    if (beside) pairs.push({ wording: tidy(match[0]), beside });
  }
  for (const match of text.matchAll(VAGUE_WORD)) {
    const beside = nearestPercent(sourceText);
    if (beside) pairs.push({ wording: tidy(match[0]), beside });
  }
  return pairs;
}

/**
 * The mocked judgement step. fair is supported, a stretch is the existing
 * amber beyond state, and misleading wording is the existing red conflicts state.
 */
export function mapVagueJudgement(judgement) {
  const word = String(judgement || "").trim().toLowerCase();
  if (word === "fair") return { bucket: "none", state: "nothing_raised" };
  if (word === "stretch") return { bucket: "beyond", state: "beyond" };
  if (word === "misleading") return { bucket: "conflicts", state: "conflicts" };
  return null;
}

export function approximationBrief(statement, sourceText, visibility) {
  const fixed = fixedClaims(statement, sourceText);
  const vague = vaguePairs(statement, sourceText);
  const lines = [];
  if (fixed.length) {
    lines.push("Fixed wording already checked:");
    for (const row of fixed) {
      lines.push(`- ${tidy(row.surface)} is ${row.holds ? "true" : "false"} of the source.`);
    }
  }
  if (vague.length) {
    lines.push("Vague wording, judged beside the source figure. Fair is none. A stretch is beyond, in one sentence that names both. Misleading, or the wrong direction, is conflicts.");
    for (const row of vague) lines.push(`- "${row.wording}" beside ${row.beside}.`);
  }
  if (String(visibility || "").toLowerCase() === "public") {
    lines.push("This text is public. Do not ask for an investment amount, a valuation, a multiple, an IRR, a DPI, or a return that is only in a restricted source.");
  }
  return lines.join("\n");
}

export function publicInvestmentProblem(statement, sources, visibility) {
  if (String(visibility || "").toLowerCase() !== "public") return "";
  const text = String(statement || "");
  const list = Array.isArray(sources) ? sources : [];
  const restricted = list.filter((source) => String(source?.publicationState || "").toLowerCase() === "restricted");
  const published = list.filter((source) => String(source?.publicationState || "").toLowerCase() === "published_external");
  if (!restricted.length) return "";
  const restrictedText = restricted.map((source) => source?.text || source?.content || "").join("\n");
  const publishedText = published.map((source) => source?.text || source?.content || "").join("\n");
  if (/\b(IRR|DPI|TVPI|MOIC|RVPI)\b/.test(text) && /\b(IRR|DPI|TVPI|MOIC|RVPI)\b/.test(restrictedText) && !/\b(IRR|DPI|TVPI|MOIC|RVPI)\b/.test(publishedText)) {
    return "A public text includes a restricted investment term.";
  }
  if (/\bvaluation\b/i.test(text) && /\d/.test(text) && /\bvaluation\b/i.test(restrictedText) && !/\bvaluation\b/i.test(publishedText)) {
    return "A public text states a restricted valuation.";
  }
  if (/\binvest(?:ed|ing|s)?\s+(?:USD|EUR|GBP|CHF|CAD|AUD)\s*\d/i.test(text) && /\binvest/i.test(restrictedText) && !/\binvest(?:ed|ing|s)?\s+(?:USD|EUR|GBP|CHF|CAD|AUD)\s*\d/i.test(publishedText)) {
    return "A public text states a restricted investment amount.";
  }
  return "";
}

/** A true fixed approximation is supported. A false one keeps the unsupported verdict. Vague wording is left to the note. */
export function settleApproximationNote({ statement, sourceText, note, visibility, sources } = {}) {
  if (!note) return note;
  const investment = publicInvestmentProblem(statement, sources, visibility);
  if (investment) return { ...note, bucket: "conflicts", text: investment };
  const fixed = fixedClaims(statement, sourceText);
  const failed = fixed.filter((row) => !row.holds);
  if (failed.length) return { ...note, bucket: "conflicts", text: failed[0].reason };
  const vague = vaguePairs(statement, sourceText);
  const sourceFold = String(sourceText || "").toLowerCase();
  const echoed = vague.length > 0 && vague.every((pair) => sourceFold.includes(pair.wording.toLowerCase()));
  const supported = { bucket: "none", text: echoed ? "The source uses this wording." : "The source figure supports this wording." };
  const raised = note.refused === true || note.bucket === "beyond" || note.bucket === "conflicts";
  if (!failed.length && echoed && raised) return supported;
  if (!failed.length && !vague.length && fixed.some((row) => row.holds) && raised) return supported;
  return note;
}

/** A public proposal uses the House style approximation, never the exact restricted figure. */
export function guardPublicProposal(text, { visibility, sources, houseStyle } = {}) {
  if (String(visibility || "").toLowerCase() !== "public") return text;
  if (typeof text !== "string" || !text.trim()) return text;
  const choices = houseStyle?.choices || houseStyle || { confidentialFigures: "close" };
  const list = Array.isArray(sources) ? sources : [];
  const opened = text.replace(/['"]/g, "");
  return opened.replace(/\b((?:more than|less than|over|under|above|below|at least|about|around|approximately|nearly|close to)\s+)?((?:USD|EUR|GBP)\s*\d+(?:\.\d+)?\s*(?:million|billion))\b/gi, (full, hedge, money) => {
    if (hedge) return full;
    const rewritten = applyConfidentialFigures(money, list, choices);
    return rewritten && rewritten !== money ? rewritten : full;
  });
}

export function guardCardProposals(card) {
  if (!card || String(card.visibility || "").toLowerCase() !== "public") return card;
  const sources = card.proposalSources;
  if (!Array.isArray(sources) || !sources.length) return card;
  const ctx = { visibility: "public", sources, houseStyle: card.houseStyle };
  const rewrite = (value) => (typeof value === "string" ? guardPublicProposal(value, ctx) : value);
  const proposal = card.conflictProposal && typeof card.conflictProposal === "object"
    ? {
      ...card.conflictProposal,
      proposedChange: rewrite(card.conflictProposal.proposedChange),
      resultingSentence: rewrite(card.conflictProposal.resultingSentence),
    }
    : card.conflictProposal;
  const evidence = card.evidenceProposal && typeof card.evidenceProposal === "object"
    ? {
      ...card.evidenceProposal,
      proposedChange: rewrite(card.evidenceProposal.proposedChange),
      resultingSentence: rewrite(card.evidenceProposal.resultingSentence),
      suggestedDirection: rewrite(card.evidenceProposal.suggestedDirection),
    }
    : card.evidenceProposal;
  return {
    ...card,
    conflictProposal: proposal,
    evidenceProposal: evidence,
    suggestedImprovement: rewrite(card.suggestedImprovement),
    evidenceSuggestedDirection: rewrite(card.evidenceSuggestedDirection),
  };
}
