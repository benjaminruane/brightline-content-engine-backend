/**
 * B748. User-facing About this app models, derived from the live pins.
 * STAGE_MODELS is the QC and writing configuration. An unknown id is shown
 * as itself, so a future pin is never hidden.
 */
import { STAGE_MODELS } from "./qc/model-config.mjs";

export const ABOUT_AI_TODAY =
  "OpenAI GPT-5.1 checks each sentence against your sources, looks for inconsistencies and cautions, and generates drafts. OpenAI GPT-6 Luna handles the other review steps and smaller tasks such as describing your sources. Anthropic Claude Opus 4.7 reads each sentence's evidence and writes the reviewer's note.";

const ROLE_STAGES = Object.freeze({
  sourceCheck: "stage2-matching",
  consistency: "document-level-review",
  caution: "compliance-review",
  drafts: "writing-generate",
  otherReview: "stage1-splitting",
  describeSources: "summarize-source",
  reviewerNote: "constructive-feedback",
});

/**
 * @param {string} modelId
 * @returns {string}
 */
export function displayNameForModel(modelId) {
  const id = typeof modelId === "string" ? modelId.trim() : "";
  if (!id) {
    throw new Error("displayNameForModel: model id is missing");
  }
  if (id.startsWith("gpt-5.1")) return "OpenAI GPT-5.1";
  if (id === "gpt-6-luna") return "OpenAI GPT-6 Luna";
  if (id === "claude-opus-4-7") return "Anthropic Claude Opus 4.7";
  return id;
}

function modelOf(config, stageKey) {
  const row = config?.[stageKey];
  const model = typeof row?.model === "string" ? row.model.trim() : "";
  if (!model) {
    throw new Error(`about models: ${stageKey} is missing`);
  }
  return model;
}

function joinClauses(clauses) {
  if (clauses.length === 1) return `${clauses[0]}.`;
  if (clauses.length === 2) return `${clauses[0]}, and ${clauses[1]}.`;
  return `${clauses.slice(0, -1).join(", ")}, and ${clauses[clauses.length - 1]}.`;
}

function checkSentence(roles) {
  const check = roles.sourceCheck.displayName;
  const consistency = roles.consistency.displayName;
  const caution = roles.caution.displayName;
  const drafts = roles.drafts.displayName;
  if (check === consistency && check === caution && check === drafts) {
    return `${check} checks each sentence against your sources, looks for inconsistencies and cautions, and generates drafts.`;
  }
  const clauses = [`${check} checks each sentence against your sources`];
  if (consistency === caution) {
    clauses.push(`${consistency} looks for inconsistencies and cautions`);
  } else {
    clauses.push(`${consistency} looks for inconsistencies`);
    clauses.push(`${caution} looks for cautions`);
  }
  clauses.push(`${drafts} generates drafts`);
  return joinClauses(clauses);
}

function otherSentence(roles) {
  const other = roles.otherReview.displayName;
  const describe = roles.describeSources.displayName;
  if (other === describe) {
    return `${other} handles the other review steps and smaller tasks such as describing your sources.`;
  }
  return `${other} handles the other review steps. ${describe} handles smaller tasks such as describing your sources.`;
}

function noteSentence(roles) {
  return `${roles.reviewerNote.displayName} reads each sentence's evidence and writes the reviewer's note.`;
}

/**
 * @param {typeof STAGE_MODELS} [config]
 * @returns {{ text: string, roles: Array<{ role: string, model: string, displayName: string }> }}
 */
export function aboutAiFromConfig(config = STAGE_MODELS) {
  const roles = {};
  const list = [];
  for (const [role, stageKey] of Object.entries(ROLE_STAGES)) {
    const model = modelOf(config, stageKey);
    const displayName = displayNameForModel(model);
    roles[role] = { role, model, displayName };
    list.push(roles[role]);
  }
  const text = `${checkSentence(roles)} ${otherSentence(roles)} ${noteSentence(roles)}`;
  return { text, roles: list };
}
