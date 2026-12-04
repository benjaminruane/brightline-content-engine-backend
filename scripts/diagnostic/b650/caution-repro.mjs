/**
 * B650. One Caution call for the Harbourline IRR sentence.
 * Replays the messages from the failed B649 span. Ceiling USD 0.05
 * at the gpt-4o rate this call uses. Does not print the prompt.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const { listObservationsV2 } = await import("../lib/langfuse-public.mjs");
const { STAGE_MODELS } = await import("../../../lib/qc/model-config.mjs");
const { getLlmPricingTable, callLLM, getGuardSpend, resetGuardSpend, setSpendListener } = await import(
  "../../../lib/observability.js"
);

const CAP = 0.05;
const TRACE = "2bec6fb6e68236fb06c44c1856362e8e";
const modelConfig = STAGE_MODELS["compliance-review"];
const rate = getLlmPricingTable()?.openai?.[modelConfig.model];
if (!rate) {
  console.error(`No published price for ${modelConfig.model}. Not running.`);
  process.exit(2);
}

const listed = await listObservationsV2({
  fromStartTime: "2026-12-04T08:28:23.000Z",
  toStartTime: "2026-12-04T08:28:26.000Z",
  traceId: TRACE,
  fields: "core,basic,io,usage,metadata",
  limit: 50,
});
if (!listed.ok) {
  console.error(`Langfuse list failed: ${listed.error || listed.status}`);
  process.exit(2);
}
const failed = listed.rows.find(
  (row) =>
    row.name === "qc-compliance-review" &&
    row.level === "ERROR" &&
    row.metadata?.statementIndex === 12
);
if (!failed || !Array.isArray(failed.input)) {
  console.error("The failed Caution span for sentence 12 was not found. Not running.");
  process.exit(2);
}

function charsOf(messages) {
  let chars = 0;
  for (const message of messages) {
    if (typeof message?.content === "string") chars += message.content.length;
  }
  return chars;
}

const inputChars = charsOf(failed.input);
const inputTokens = Math.max(1, Math.ceil(inputChars / 4));
const estimateUsd = (inputTokens * rate.input + 1000 * rate.output) / 1_000_000;
console.log(
  `Estimate USD ${estimateUsd.toFixed(4)} at ${modelConfig.model} (${inputTokens} input tokens, 1000 output). Ceiling USD ${CAP.toFixed(2)}.`
);
if (estimateUsd > CAP) {
  console.error("That is above the ceiling. Not running.");
  process.exit(2);
}

resetGuardSpend();
setSpendListener((spent) => {
  const cost = Number(spent?.costUsd) || 0;
  if (cost <= CAP) return;
  const err = new Error(`Spending guard stopped the run. Spent USD ${cost.toFixed(4)}. Ceiling USD ${CAP.toFixed(2)}.`);
  err.code = "cost_cap";
  throw err;
});

const started = Date.now();
let result;
try {
  result = await callLLM({
    provider: modelConfig.provider,
    model: modelConfig.model,
    temperature: 0,
    messages: failed.input,
    responseFormat: "json",
    traceName: "qc-run",
    spanName: "qc-compliance-review",
    metadata: { stage: "compliance", statementIndex: 12, spec: "b650" },
  });
} catch (err) {
  const spent = getGuardSpend();
  const record = {
    statementIndex: 12,
    model: modelConfig.model,
    provider: modelConfig.provider,
    maxTokens: null,
    inputChars,
    estimateUsd,
    costUsd: Number(spent?.costUsd) || 0,
    latencyMs: Date.now() - started,
    finishReason: null,
    contentFilter: false,
    output: "",
    error: err instanceof Error ? err.message : String(err),
  };
  writeRecord(record);
  console.log(JSON.stringify(record, null, 2));
  process.exit(0);
}

const choice = result?.raw?.choices?.[0] || null;
const finishReason = choice?.finish_reason || null;
const spent = getGuardSpend();
const record = {
  statementIndex: 12,
  model: result?.model || modelConfig.model,
  provider: modelConfig.provider,
  maxTokens: null,
  inputChars,
  estimateUsd,
  costUsd: Number(spent?.costUsd) || 0,
  latencyMs: result?.latencyMs ?? Date.now() - started,
  finishReason,
  contentFilter: finishReason === "content_filter",
  output: typeof result?.text === "string" ? result.text : "",
  usage: result?.usage || null,
  error: null,
};
writeRecord(record);
console.log(JSON.stringify(record, null, 2));

function writeRecord(record) {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "caution-repro.json"), `${JSON.stringify(record, null, 2)}\n`);
}
