/**
 * B628. One Generate with a full transaction date. Stops if the estimate is over USD 0.10.
 * No Review. Writes the opening sentence and the route spend.
 *
 *   node scripts/diagnostic/b628/run.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });
process.env.AUTH_MODE = "off";

const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");

const here = path.dirname(fileURLToPath(import.meta.url));
const CAP = 0.1;
const INPUT_USD_PER_TOKEN = 1.25 / 1_000_000;
const OUTPUT_USD_PER_TOKEN = 10 / 1_000_000;

const body = {
  title: "Ostara",
  notes: "",
  scenario: "NEW_DIRECT_INVESTMENT",
  eventType: "NEW_DIRECT_INVESTMENT",
  outputType: "reporting_commentary",
  visibility: "complete",
  maxWords: 80,
  publicSearch: false,
  transactionDate: "12 November 2026",
  investment: "Ostara",
  dealStatus: "Signed or agreed",
  sources: [
    {
      name: "Ostara note",
      role: "facts",
      text: "On 12 November 2026 we agreed a new direct investment of USD 10 million in Ostara.",
    },
  ],
};

const { buildBasePrompt } = await import("../../../lib/prompt-library/index.js");
const built = buildBasePrompt({
  outputType: body.outputType,
  visibility: body.visibility,
  eventType: body.eventType,
  transactionDate: body.transactionDate,
  investment: body.investment,
  dealStatus: body.dealStatus,
  maxWords: body.maxWords,
  sources: body.sources,
});
const dayLine = built.basePromptText.includes("do not open with the month and year alone")
  && built.basePromptText.includes("On 12 November 2026, we agreed");
const inputTokens = Math.ceil((built.basePromptText.length + 2500 + body.sources[0].text.length) / 4);
const outputTokens = 400;
const estimate = inputTokens * INPUT_USD_PER_TOKEN + outputTokens * OUTPUT_USD_PER_TOKEN;
console.log(`Day line in the drafting prompt: ${dayLine}`);
console.log(`Estimated cost USD ${estimate.toFixed(4)} (${inputTokens} input tokens, ${outputTokens} output tokens assumed).`);
if (!dayLine || estimate > CAP) {
  console.log("Not running.");
  process.exit(2);
}

function resStub() {
  return {
    statusCode: 200,
    body: undefined,
    setHeader() {},
    getHeader() {
      return undefined;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
}

armSpendCap(CAP);
const generate = (await import("../../../api/generate.js")).default;
const res = resStub();
try {
  await generate({ method: "POST", headers: {}, body }, res);
} finally {
  disarmSpendCap();
}

const draft = typeof res.body?.draftText === "string" ? res.body.draftText.trim() : "";
const opening = draft.split(/(?<=\.)\s+/)[0] || "";
const spend = res.body?.meta?.llmSpend || null;
const out = {
  status: res.statusCode,
  ok: res.body?.ok === true,
  error: res.body?.error || "",
  transactionDate: body.transactionDate,
  opening,
  draftText: draft,
  llmSpend: spend,
  estimateUsd: Number(estimate.toFixed(6)),
};
mkdirSync(here, { recursive: true });
writeFileSync(path.join(here, "generate.json"), JSON.stringify(out, null, 2));
console.log(`status ${res.statusCode}`);
console.log(`opening: ${opening}`);
console.log(`spend: ${JSON.stringify(spend)}`);
if (!out.ok) process.exit(1);
