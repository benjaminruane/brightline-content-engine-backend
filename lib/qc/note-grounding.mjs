/**
 * B705. After the judge. Proposals follow the source. Notes stay only when
 * the text has the problem they name. A silent card says so in one sentence
 * and carries no house style, editorial, or proposed change.
 *
 * Caller: applyExitGate. No other caller.
 * The reviewer instruction files are inside the pipeline stamp. This file is not.
 */
import { isAuthoringOrganisationName } from "./first-person-actor.mjs";
import { citedPassageOf, sourcesSilent } from "./quote-bears.mjs";

export const OFF_TOPIC_REASON = "This sentence is about a subject the sources do not cover.";
const CLEAN_EDITORIAL = "No editorial or style concerns identified under the listed rules.";
const CLEAN_CAUTION = "No caution concerns identified under the listed rules.";

const RAISED = new Set(["beyond", "not_in_source", "partial", "conflicts", "unsupported"]);

const NUMBER_RE = /\b(\d[\d,]*(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi;

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function ruleOf(concern) {
  return clean(concern?.ruleId || concern?.rule || concern?.concernCode);
}

function quoted(text) {
  const out = [];
  const re = /['"\u2018\u2019\u201c\u201d]([^'"\u2018\u2019\u201c\u201d]+)['"\u2018\u2019\u201c\u201d]/g;
  let match = re.exec(String(text || ""));
  while (match) {
    const body = clean(match[1]);
    if (body) out.push(body);
    match = re.exec(String(text || ""));
  }
  return out;
}

function listOf(value) {
  return Array.isArray(value) ? value.map((row) => (row && typeof row === "object" ? { ...row } : row)) : null;
}

function definedForms(draft) {
  const forms = [];
  const re = /\(\s*(?:the\s+)?["\u201c\u201d']([A-Za-z][A-Za-z-]*)["\u201d\u201c']\s*\)/g;
  let match = re.exec(draft);
  while (match) {
    forms.push(match[1]);
    match = re.exec(draft);
  }
  return forms;
}

function usesMatchDefinedForm(draft, canonical) {
  const re = new RegExp(`\\b${canonical.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
  const uses = draft.match(re) || [];
  if (!uses.length) return true;
  return uses.every((use) => use === canonical);
}

function termFrom(concern) {
  const blob = [concern?.note, concern?.suggestedDirection, concern?.concernText].map(clean).join(" ");
  const quotes = quoted(blob);
  for (const quote of quotes) {
    const word = quote.match(/\b([A-Za-z][A-Za-z-]*)\b/g) || [];
    const named = word.find((part) => part[0] === part[0].toUpperCase() && part.length > 1);
    if (named) return named;
  }
  return "";
}

export function definedTermIsConsistent(draft, concern) {
  const text = typeof draft === "string" ? draft : "";
  const forms = definedForms(text);
  const named = termFrom(concern);
  if (named) {
    const canonical = forms.find((form) => form.toLowerCase() === named.toLowerCase());
    if (!canonical) return true;
    return usesMatchDefinedForm(text, canonical);
  }
  if (!forms.length) return true;
  return forms.every((form) => usesMatchDefinedForm(text, form));
}

function priorDraft(draft, statement) {
  const text = typeof draft === "string" ? draft : "";
  const sentence = clean(statement);
  if (!text || !sentence) return null;
  const at = text.indexOf(sentence);
  if (at < 0) return null;
  return text.slice(0, at);
}

export function repeatIsGrounded(draft, statement, concern) {
  const prior = priorDraft(draft, statement);
  if (prior == null) return null;
  const phrases = quoted([concern?.note, concern?.concernText, concern?.suggestedDirection].map(clean).join(" "));
  return phrases.some((phrase) => {
    if (phrase.split(/\s+/).length < 3) return false;
    if (clean(phrase) === clean(statement)) return false;
    return prior.toLowerCase().includes(phrase.toLowerCase());
  });
}

function namesOf(text) {
  return String(text || "").match(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g) || [];
}

function sentencesOf(text) {
  return String(text || "").split(/(?<=[.!?])\s+/).map(clean).filter(Boolean);
}

export function chiefExecutiveAlreadyInSource(sentence, source, concern, houseName = null) {
  const blob = `${clean(concern?.note)} ${clean(sentence)}`;
  if (!/chief executive/i.test(sentence)) return false;
  for (const name of namesOf(blob)) {
    if (isAuthoringOrganisationName(name, houseName)) continue;
    if (!sentence.includes(name)) continue;
    const hit = sentencesOf(source).find((line) => line.includes(name) && /chief executive/i.test(line));
    if (hit) return true;
  }
  return false;
}

function sourceCorpus(card, sourceText) {
  return [
    sourceText,
    card?.primaryExcerptText,
    typeof card?.primaryExcerpt === "string" ? card.primaryExcerpt : "",
  ].map(clean).filter(Boolean).join("\n");
}

function numbersIn(text) {
  const found = [];
  const re = new RegExp(NUMBER_RE.source, "gi");
  let match = re.exec(String(text || ""));
  while (match) {
    found.push({ raw: match[1], index: match.index, end: match.index + match[1].length });
    match = re.exec(String(text || ""));
  }
  return found;
}

function neighborWords(text, index, end) {
  const before = String(text || "").slice(Math.max(0, index - 48), index).toLowerCase().match(/[a-z]{4,}/g) || [];
  const after = String(text || "").slice(end, end + 48).toLowerCase().match(/[a-z]{4,}/g) || [];
  return [...before.slice(-3), ...after.slice(0, 3)];
}

function numberValue(raw) {
  const word = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
    seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  };
  const lower = String(raw || "").toLowerCase();
  if (Object.prototype.hasOwnProperty.call(word, lower)) return word[lower];
  const parsed = Number(String(raw).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function sourceSettledSwap(statement, source) {
  const draftNumbers = numbersIn(statement);
  const sourceNumbers = numbersIn(source);
  let best = null;
  for (const draftNumber of draftNumbers) {
    const draftNeighbors = neighborWords(statement, draftNumber.index, draftNumber.end);
    for (const sourceNumber of sourceNumbers) {
      if (draftNumber.raw.toLowerCase() === sourceNumber.raw.toLowerCase()) continue;
      const draftValue = numberValue(draftNumber.raw);
      const sourceValue = numberValue(sourceNumber.raw);
      if (draftValue != null && sourceValue != null && draftValue === sourceValue) continue;
      const sourceNeighbors = neighborWords(source, sourceNumber.index, sourceNumber.end);
      const overlap = draftNeighbors.filter((word) => sourceNeighbors.includes(word));
      const unique = [...new Set(overlap)];
      if (unique.length < 2) continue;
      if (!best || unique.length > best.overlap) {
        best = {
          overlap: unique.length,
          from: draftNumber.raw,
          to: sourceNumber.raw,
          index: draftNumber.index,
          end: draftNumber.end,
        };
      }
    }
  }
  if (!best) return null;
  const instruction = `Change '${best.from}' to '${best.to}'.`;
  const resulting = `${statement.slice(0, best.index)}${best.to}${statement.slice(best.end)}`;
  return { instruction, resulting, from: best.from, to: best.to };
}

function sourceBacked(direction, source) {
  const parts = quoted(direction);
  if (parts.length < 2) return false;
  const replacement = parts[parts.length - 1];
  return clean(source).toLowerCase().includes(replacement.toLowerCase());
}

function directionOf(concern) {
  return clean(concern?.suggestedDirection || concern?.proposedChange);
}

function firstDirection(lists) {
  for (const list of lists) {
    for (const row of list || []) {
      const text = directionOf(row);
      if (text) return text;
    }
  }
  return null;
}

function dropRule(concern, draft, statement, source, houseName) {
  const rule = ruleOf(concern);
  if (rule === "active_voice_preference") return "active_voice_preference";
  if (rule === "defined_term_capitalisation") {
    if (!draft) return null;
    if (definedTermIsConsistent(draft, concern)) return "defined_term_capitalisation";
  }
  if (rule === "repeated_information") {
    const grounded = repeatIsGrounded(draft, statement, concern);
    if (grounded === false) return "repeated_information";
  }
  if (rule === "named_individual_attribution_in_public_content") {
    if (chiefExecutiveAlreadyInSource(statement, source, concern, houseName)) return "named_individual_attribution_in_public_content";
  }
  return null;
}

function filterConcerns(list, draft, statement, source, houseName) {
  if (!Array.isArray(list)) return { kept: list, dropped: [] };
  const kept = [];
  const dropped = [];
  for (const row of list) {
    const why = dropRule(row, draft, statement, source, houseName);
    if (why) {
      console.log(`[b705] ${why} note dropped`);
      dropped.push(row);
    } else {
      kept.push(row);
    }
  }
  return { kept, dropped };
}

function stripSuggestions(card) {
  const next = { ...card };
  if (Array.isArray(next.houseStyleConcerns)) next.houseStyleConcerns = [];
  if (Array.isArray(next.editorialConcerns) && next.editorialVerdict !== "not_reviewed") {
    next.editorialConcerns = [];
    next.editorialVerdict = "clean";
    next.editorialNote = CLEAN_EDITORIAL;
  }
  next.editorialSuggestedDirection = null;
  next.editorialSuggestedRewrite = null;
  next.suggestedImprovement = null;
  next.evidenceProposal = null;
  next.conflictProposal = null;
  if (Array.isArray(next.complianceConcerns)) {
    next.complianceConcerns = next.complianceConcerns.map((row) => ({
      ...row,
      suggestedDirection: null,
      proposedChange: null,
    }));
  }
  next.complianceSuggestedDirection = null;
  next.complianceSuggestedRewrite = null;
  return next;
}

function alignProposal(card, statement, source) {
  const next = { ...card };
  const editorial = listOf(next.editorialConcerns) || [];
  const house = listOf(next.houseStyleConcerns) || [];
  const internal = editorial.filter((row) => ruleOf(row) === "internal_plausibility");
  const oldInternal = internal.map(directionOf);
  const passage = citedPassageOf(card);
  const swap = passage ? sourceSettledSwap(statement, passage) : null;
  if (swap && internal.length) {
    for (const row of internal) {
      if (!sourceBacked(directionOf(row), source)) row.suggestedDirection = swap.instruction;
    }
    const cardDir = clean(next.editorialSuggestedDirection);
    const ownsCard = !cardDir || oldInternal.includes(cardDir);
    if (ownsCard) {
      next.editorialSuggestedDirection = swap.instruction;
      next.suggestedImprovement = swap.instruction;
      if (!next.evidenceProposal?.resultingSentence) {
        next.evidenceProposal = {
          kind: "evidence",
          proposedChange: swap.instruction,
          suggestedDirection: swap.instruction,
          resultingSentence: swap.resulting,
        };
      }
    }
  } else if (swap && !house.length && !sourceBacked(clean(next.editorialSuggestedDirection), source) && clean(next.editorialSuggestedDirection)) {
    next.editorialSuggestedDirection = swap.instruction;
    next.suggestedImprovement = swap.instruction;
    if (!next.evidenceProposal?.resultingSentence) {
      next.evidenceProposal = {
        kind: "evidence",
        proposedChange: swap.instruction,
        suggestedDirection: swap.instruction,
        resultingSentence: swap.resulting,
      };
    }
  } else if (internal.length) {
    for (const row of internal) {
      if (!sourceBacked(directionOf(row), source)) row.suggestedDirection = null;
    }
    const cardDir = clean(next.editorialSuggestedDirection);
    if (cardDir && oldInternal.includes(cardDir) && !sourceBacked(cardDir, source)) {
      next.editorialSuggestedDirection = firstDirection([editorial, house]);
      if (clean(next.suggestedImprovement) === cardDir) next.suggestedImprovement = null;
    }
  }
  if (listOf(next.editorialConcerns)) next.editorialConcerns = editorial;
  return next;
}

/**
 * @param {object} card
 * @param {{ draftText?: string, sourceText?: string }} [context]
 */
export function groundNotesAndFixes(card, { draftText = "", sourceText = "" } = {}) {
  if (!card || typeof card !== "object") return { card, reason: "", changed: false };
  const statement = clean(card.statement || card.text || "");
  const draft = typeof draftText === "string" ? draftText : "";
  const source = sourceCorpus(card, sourceText);
  const rules = [
    ...(Array.isArray(card.editorialConcerns) ? card.editorialConcerns : []),
    ...(Array.isArray(card.houseStyleConcerns) ? card.houseStyleConcerns : []),
    ...(Array.isArray(card.complianceConcerns) ? card.complianceConcerns : []),
  ].map(ruleOf);
  if (!draft && rules.some((rule) => rule === "repeated_information" || rule === "defined_term_capitalisation")) {
    console.error("[b705] draft text is missing; repeat and defined-term notes were not checked");
  }
  if (!source && rules.includes("internal_plausibility")) {
    console.error("[b705] source text is missing; proposals were not aligned to the source");
  }

  let next = { ...card, statement };
  const houseName = card.authoringOrganisation ?? null;
  const editorial = filterConcerns(listOf(next.editorialConcerns) || (Array.isArray(next.editorialConcerns) ? [] : null), draft, statement, source, houseName);
  const house = filterConcerns(listOf(next.houseStyleConcerns) || (Array.isArray(next.houseStyleConcerns) ? [] : null), draft, statement, source, houseName);
  const compliance = filterConcerns(listOf(next.complianceConcerns) || (Array.isArray(next.complianceConcerns) ? [] : null), draft, statement, source, houseName);
  if (Array.isArray(next.editorialConcerns)) next.editorialConcerns = editorial.kept;
  if (Array.isArray(next.houseStyleConcerns)) next.houseStyleConcerns = house.kept;
  if (Array.isArray(next.complianceConcerns)) next.complianceConcerns = compliance.kept;

  const droppedDirections = new Set(
    [...editorial.dropped, ...house.dropped, ...compliance.dropped].map(directionOf).filter(Boolean),
  );
  if (droppedDirections.has(clean(next.editorialSuggestedDirection))) {
    next.editorialSuggestedDirection = firstDirection([next.editorialConcerns, next.houseStyleConcerns]);
  }
  if (droppedDirections.has(clean(next.complianceSuggestedDirection))) {
    next.complianceSuggestedDirection = firstDirection([next.complianceConcerns]);
  }
  if (droppedDirections.has(clean(next.suggestedImprovement))) next.suggestedImprovement = null;

  if (Array.isArray(next.editorialConcerns) && next.editorialConcerns.length === 0 && editorial.dropped.length && next.editorialVerdict !== "not_reviewed") {
    next.editorialVerdict = "clean";
    next.editorialNote = CLEAN_EDITORIAL;
    if (!firstDirection([next.houseStyleConcerns])) next.editorialSuggestedDirection = null;
  }
  if (Array.isArray(next.complianceConcerns) && next.complianceConcerns.length === 0 && compliance.dropped.length && next.complianceVerdict !== "not_reviewed") {
    next.complianceVerdict = "clean";
    next.complianceNote = CLEAN_CAUTION;
    next.complianceSuggestedDirection = null;
    next.complianceSuggestedRewrite = null;
  }

  const canAlign = Boolean(clean(sourceText) || clean(typeof card.primaryExcerpt === "string" ? card.primaryExcerpt : "") || clean(card.primaryExcerptText));
  if (canAlign) next = alignProposal(next, statement, source);

  const state = clean(next.sentenceState || next.statementVerdict?.state || "");
  if (sourcesSilent(next) && RAISED.has(state)) {
    next = stripSuggestions(next);
    return { card: next, reason: OFF_TOPIC_REASON, changed: true };
  }
  const changed = editorial.dropped.length > 0
    || house.dropped.length > 0
    || compliance.dropped.length > 0
    || clean(next.editorialSuggestedDirection) !== clean(card.editorialSuggestedDirection)
    || clean(next.suggestedImprovement) !== clean(card.suggestedImprovement)
    || Boolean(next.evidenceProposal?.resultingSentence) !== Boolean(card.evidenceProposal?.resultingSentence);
  return { card: next, reason: "", changed };
}
