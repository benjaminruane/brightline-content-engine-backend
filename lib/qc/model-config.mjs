/**
 * Model ids only. Never a floating alias that the provider can promote
 * behind the same name.
 *
 * gpt-4o and gpt-4o-mini shut down on 14 January 2027. Their named
 * replacement is gpt-6-luna. OpenAI lists that id with no dated snapshot.
 * gpt-5.1-2025-11-13 stays on writing, adapt, and ask until its own
 * 1 April 2027 shutdown. B743 also pins the five sensitive QC steps to
 * that snapshot, because C1 and C2 failed more gates. A follow-up is
 * needed before 1 April 2027. Do not release: B743 gates failed.
 *
 * Adding a model here means adding its price to PRICING in
 * lib/observability.js. The table is keyed on the exact string. A model
 * that is not listed is priced at the highest published rates and warned.
 *
 * reasoningEffort is sent as reasoning_effort on OpenAI Chat Completions.
 * Luna requires it. When it is not "none", callLLM omits temperature.
 *
 * See scripts/diagnostic/model-pinning-options.md and
 * scripts/diagnostic/b742/findings.md.
 */

const LUNA_NONE = Object.freeze({
  provider: "openai",
  model: "gpt-6-luna",
  reasoningEffort: "none",
});

/**
 * Sensitive steps. Consistency find uses document-level-review.
 * Compliance is Caution. Stage 2 matching includes retry, elicit, and widened.
 */
export const SENSITIVE_STAGE_KEYS = Object.freeze([
  "stage1b-claim-spans",
  "stage2-matching",
  "editorial-style-review",
  "document-level-review",
  "compliance-review",
]);

const LUNA_LOW = Object.freeze({
  provider: "openai",
  model: "gpt-6-luna",
  reasoningEffort: "low",
});

const SOL_LOW = Object.freeze({
  provider: "openai",
  model: "gpt-6.2-sol",
  reasoningEffort: "low",
});

/** gpt-5.1 keeps today's call shape: temperature, no reasoning_effort. */
const GPT51 = Object.freeze({
  provider: "openai",
  model: "gpt-5.1-2025-11-13",
});

const CONFIG_PINS = Object.freeze({
  A: LUNA_NONE,
  C1: LUNA_LOW,
  C2: SOL_LOW,
  C3: GPT51,
  B: SOL_LOW,
});

export const STAGE_MODELS = {
  "stage1-splitting": { ...LUNA_NONE },
  "stage1b-claim-spans": { ...GPT51 },
  "stage2-matching": { ...GPT51 },
  "stage5-commentary": { ...LUNA_NONE },
  "editorial-review": { ...LUNA_NONE },
  "editorial-style-review": { ...GPT51 },
  "document-level-review": { ...GPT51 },
  "compliance-review": { ...GPT51 },
  "style-review": { ...LUNA_NONE },

  "claim-extraction": { ...LUNA_NONE },
  "claim-verifier": { ...LUNA_NONE },
  "writing-generate": { provider: "openai", model: "gpt-5.1-2025-11-13" },
  "writing-rewrite": { provider: "openai", model: "gpt-5.1-2025-11-13" },
  adapt: { provider: "openai", model: "gpt-5.1-2025-11-13" },
  "ask-query": { provider: "openai", model: "gpt-5.1-2025-11-13" },
  "query-sources": { provider: "openai", model: "gpt-5.1-2025-11-13" },
  "summarize-source": { ...LUNA_NONE },
  "summarize-source-usage": { ...LUNA_NONE },
  "summarize-rewrite-label": { ...LUNA_NONE },
  "synthesize-review": { ...LUNA_NONE },
  // Same snapshot as READING_MODEL in reading-review.mjs. Not imported there:
  // that file loads the editorial reviewer, which loads this table.
  "constructive-feedback": { provider: "anthropic", model: "claude-opus-4-7" },
  "output-scoring": { ...LUNA_NONE },
  "editorial-duplication-judge": { ...LUNA_NONE },
  "framing-fidelity-judge": { ...LUNA_NONE },
};

/**
 * Provider, model, and reasoning_effort for one STAGE_MODELS row.
 * A missing row is loud. Callers spread this into callLLM.
 *
 * @param {string} stageKey
 * @returns {{ provider: string, model: string, reasoning_effort?: string }}
 */
export function llmArgsForStage(stageKey) {
  const row = STAGE_MODELS[stageKey];
  if (!row || typeof row.model !== "string" || !row.model.trim()) {
    throw new Error(`STAGE_MODELS is missing ${stageKey}`);
  }
  const args = {
    provider: row.provider,
    model: row.model,
  };
  if (typeof row.reasoningEffort === "string" && row.reasoningEffort.trim()) {
    args.reasoning_effort = row.reasoningEffort.trim();
  }
  return args;
}

/**
 * Cache identity for a stage. Includes reasoning effort so two efforts on
 * the same model id cannot share a stored result.
 *
 * @param {{ model?: string, reasoningEffort?: string }|null|undefined} row
 * @returns {string}
 */
export function cacheModelId(row) {
  const model = typeof row?.model === "string" ? row.model.trim() : "";
  const effort = typeof row?.reasoningEffort === "string" ? row.reasoningEffort.trim() : "";
  return effort ? `${model}#${effort}` : model;
}

/**
 * Diagnostic switch. A is every retiring step on gpt-6-luna, effort none.
 * C1, C2 and C3 move only the sensitive steps. B is the B742 name for C2.
 * Product code leaves STAGE_MODELS at the shipped configuration.
 *
 * @param {"A"|"B"|"C1"|"C2"|"C3"} which
 */
export function applyModelConfiguration(which) {
  const name = String(which || "").trim().toUpperCase();
  const pin = CONFIG_PINS[name];
  if (!pin) {
    throw new Error(`applyModelConfiguration: expected A, B, C1, C2 or C3, got ${which}`);
  }
  for (const key of SENSITIVE_STAGE_KEYS) {
    STAGE_MODELS[key] = { ...pin };
  }
}
