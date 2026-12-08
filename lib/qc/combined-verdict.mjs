/**
 * B421. One verdict for all four reviewers.
 * statementVerdict stays the evidence and ledger verdict.
 * This object also sees editorial, style, and compliance.
 * Strongest first.
 */
import { isHouseStyleConcern } from "./house-style.mjs";
import { isCautionRuleId } from "./general-caution.mjs";
import { CAUSAL_EVIDENCE_RULE, concernRule } from "./statement-verdict.mjs";

export const COMBINED_STATES = [
  "not_in_source",
  "conflicts",
  "compliance_risk",
  "beyond",
  "partial",
  "note_withheld",
  "wording",
  "caution",
  "nothing_raised",
];

const LABELS = {
  not_in_source: "Not in the source",
  conflicts: "Conflicts with the source",
  compliance_risk: "Caution",
  beyond: "Goes beyond the source",
  partial: "Goes beyond the source",
  note_withheld: "Needs a look",
  wording: "Craft notes or cautions",
  caution: "Caution",
  nothing_raised: "Nothing raised",
};

export const COMBINED_TONE = {
  not_in_source: "red",
  conflicts: "red",
  compliance_risk: "amber",
  beyond: "amber",
  partial: "amber",
  note_withheld: "amber",
  wording: "grey",
  caution: "grey",
  nothing_raised: "none",
};

function pack(state, tone, tier, setBy) {
  return { state, tone, tier, label: LABELS[state], setBy: setBy ?? null };
}

/** A dropped gross or net changes what the figure means. Other soft notes do not. */
export function dropsGrossOrNet(concern) {
  return concernRule(concern) === "return_figure_gross_net_qualifier_missing";
}

function listOf(value, name) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new Error(`combinedVerdict: ${name} is not a list`);
  }
  return value;
}

/**
 * @param {{ verdict: object, editorialConcerns: object[], complianceVerdict?: string|null, complianceConcerns: object[] }} input
 */
export function combinedVerdict({ verdict, editorialConcerns, complianceVerdict, complianceConcerns } = {}) {
  if (!verdict || typeof verdict.state !== "string" || !verdict.state) {
    throw new Error("combinedVerdict: statement verdict is missing");
  }
  const editorial = listOf(editorialConcerns, "editorial concerns");
  const compliance = listOf(complianceConcerns, "compliance concerns");
  const complianceState = typeof complianceVerdict === "string" ? complianceVerdict : "";

  if (verdict.state === "not_in_source") {
    return pack("not_in_source", "red", "demands", { source: "fact", ...(verdict.setBy || {}) });
  }
  if (verdict.state === "conflicts") {
    return pack("conflicts", "red", "demands", { source: "note", ...(verdict.setBy || {}) });
  }
  if (complianceState === "hard_concern") {
    const onlyCaution = compliance.length > 0 && compliance.every((concern) => isCautionRuleId(concernRule(concern)));
    if (onlyCaution) return pack("caution", "grey", "light", { source: "compliance", verdict: "caution" });
    return pack("compliance_risk", "amber", "light", { source: "compliance", verdict: "hard_concern" });
  }
  if (verdict.state === "beyond") {
    return pack("beyond", "amber", "light", verdict.setBy || { source: "note" });
  }
  if (verdict.state === "partial") {
    return pack("partial", "amber", "light", verdict.setBy || { source: "display" });
  }
  if (verdict.state === "note_withheld") {
    return pack("note_withheld", "amber", "light", verdict.setBy || { source: "note", refused: true });
  }
  if (compliance.some(dropsGrossOrNet)) {
    return pack("note_withheld", "amber", "light", { source: "compliance", rule: "gross_net" });
  }
  if (compliance.some((concern) => isCautionRuleId(concernRule(concern)))) {
    return pack("caution", "grey", "light", { source: "compliance", verdict: "caution" });
  }
  if (compliance.length > 0 || complianceState === "soft_concern") {
    return pack("wording", "grey", "light", { source: "compliance", verdict: complianceState || "soft_concern" });
  }
  const remainingEditorial = editorial.filter((concern) => (
    concernRule(concern) !== CAUSAL_EVIDENCE_RULE && !isHouseStyleConcern(concern)
  ));
  if (remainingEditorial.length > 0) {
    return pack("wording", "grey", "light", { source: "editorial", rule: concernRule(remainingEditorial[0]) });
  }
  return pack("nothing_raised", "none", "quiet", null);
}

const COUNT_LINES = [
  { states: ["conflicts"], one: "conflicts with the source", many: "conflict with the source" },
  { states: ["not_in_source"], one: "is not in the source", many: "are not in the source" },
  { states: ["compliance_risk"], one: "caution", many: "cautions" },
  { states: ["beyond", "partial"], one: "goes beyond the source", many: "go beyond the source" },
  { states: ["note_withheld"], one: "needs a look", many: "need a look" },
  { states: ["wording"], one: "has craft notes or cautions", many: "have craft notes or cautions" },
  { states: ["caution"], one: "needs caution", many: "need caution" },
];

function cardCarriedOver(card) {
  const date = typeof card?.carriedFromFinal?.date === "string" ? card.carriedFromFinal.date.trim() : "";
  if (!date) return false;
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  return state === "beyond" || state === "partial";
}

/** Counts by combined state, worst first. Zero counts are omitted. */
export function assessmentCountLines(cards, resolve) {
  if (typeof resolve !== "function") {
    throw new Error("assessmentCountLines: resolver is missing");
  }
  const rows = Array.isArray(cards) ? cards : [];
  const counts = new Map();
  let carried = 0;
  for (const card of rows) {
    const state = resolve(card)?.state;
    if (!state) throw new Error("assessmentCountLines: combined state is missing");
    if (cardCarriedOver(card) && (state === "beyond" || state === "partial")) {
      carried += 1;
      continue;
    }
    counts.set(state, (counts.get(state) || 0) + 1);
  }
  const lines = [];
  for (const row of COUNT_LINES) {
    const count = row.states.reduce((sum, state) => sum + (counts.get(state) || 0), 0);
    if (count < 1) continue;
    lines.push({ states: row.states, count, text: `${count} ${count === 1 ? row.one : row.many}` });
    if (row.states.includes("beyond") && carried > 0) {
      const verb = carried === 1 ? "was" : "were";
      lines.push({
        states: ["carried_over"],
        count: carried,
        text: `${carried} ${verb} carried over from a final text, not in today's sources.`,
      });
      carried = 0;
    }
  }
  if (carried > 0) {
    const verb = carried === 1 ? "was" : "were";
    lines.push({
      states: ["carried_over"],
      count: carried,
      text: `${carried} ${verb} carried over from a final text, not in today's sources.`,
    });
  }
  return lines;
}
