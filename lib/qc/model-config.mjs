/**
 * Model ids only. Never a floating alias that the provider can promote
 * behind the same name.
 *
 * gpt-4o and gpt-4o-mini shut down on 14 January 2027. Their named
 * replacement is gpt-6-luna. OpenAI lists that id with no dated snapshot.
 * gpt-5.1-2025-11-13 stays on writing, adapt, and ask until its own
 * 1 April 2027 shutdown.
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

/** Sensitive steps on configuration B. Consistency find uses document-level-review. */
export const SENSITIVE_STAGE_KEYS = Object.freeze([
  "stage1b-claim-spans",
  "stage2-matching",
  "editorial-style-review",
  "document-level-review",
]);

const SOL_LOW = Object.freeze({
  provider: "openai",
  model: "gpt-6.2-sol",
  reasoningEffort: "low",
});

export const STAGE_MODELS = {
  "stage1-splitting": { ...LUNA_NONE },
  "stage1b-claim-spans": { ...LUNA_NONE },
  "stage2-matching": { ...LUNA_NONE },
  "stage5-commentary": { ...LUNA_NONE },
  "editorial-review": { ...LUNA_NONE },
  "editorial-style-review": { ...LUNA_NONE },
  "document-level-review": { ...LUNA_NONE },
  "compliance-review": { ...LUNA_NONE },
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
 * Diagnostic switch between configuration A (all luna none) and B
 * (sensitive steps on gpt-6.2-sol at effort low). Product code leaves
 * STAGE_MODELS at the shipped configuration.
 *
 * @param {"A"|"B"} which
 */
export function applyModelConfiguration(which) {
  const name = String(which || "").trim().toUpperCase();
  if (name !== "A" && name !== "B") {
    throw new Error(`applyModelConfiguration: expected A or B, got ${which}`);
  }
  for (const key of SENSITIVE_STAGE_KEYS) {
    STAGE_MODELS[key] = name === "B" ? { ...SOL_LOW } : { ...LUNA_NONE };
  }
}
