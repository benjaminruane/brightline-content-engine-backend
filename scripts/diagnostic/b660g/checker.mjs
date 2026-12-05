/**
 * B660g. One evidence check on six planted drafts. Cache ON. No Generate, no Rewrite, no Review.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";
import { CASES, plantedFaultFound } from "./fixtures.mjs";

loadLocalEnvFiles({ liveMeasurement: false });
delete process.env.QC_LLM_CACHE;
delete process.env.QC_LLM_CACHE_DISK;
process.env.QC_LLM_CACHE = "1";

const CAP = 0.08;
const dir = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const { callLLM, getGuardSpend, resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  const { combineCheckFailures, excuseMovementOmissions, readJudgeJson, withoutCarryOverFailures } = await import("../../../lib/past-finals.mjs");
  const { PAST_FINAL_JUDGE, senseMessages } = await import("../../../lib/past-finals-draft.mjs");
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (Number(spent) + Number(next) > CAP) {
      const err = new Error(`checker cap USD ${CAP}`);
      err.name = "SpendCapError";
      throw err;
    }
  });
  console.log(`stamp ${reviewContentStamp()}`);
  console.log(`model ${PAST_FINAL_JUDGE.model}`);
  const runs = [];
  for (const item of CASES) {
    const started = Date.now();
    const messages = senseMessages({
      draft: item.draft,
      sourcesText: item.sourcesText,
      finals: item.finals,
      candidates: [],
      movementOnly: true,
      wordLimit: 0,
      investment: item.investment || "",
    });
    const completion = await callLLM({
      provider: PAST_FINAL_JUDGE.provider,
      model: PAST_FINAL_JUDGE.model,
      temperature: 0,
      messages,
      traceName: "past-final-sense",
      spanName: "past-final-sense",
      metadata: { route: "b660g-checker", case: item.name },
    });
    const raw = readJudgeJson(completion?.text || "") || {};
    const checks = excuseMovementOmissions(
      withoutCarryOverFailures(
        combineCheckFailures(raw, { movementOnly: true, draft: item.draft }),
        item.finals,
        item.sourcesText,
        item.investment || "",
      ),
      { movementOnly: true, sourcesText: item.sourcesText, draft: item.draft },
    );
    const pass = plantedFaultFound(item.name, checks);
    const ms = Date.now() - started;
    console.log(`${pass ? "PASS" : "FAIL"} ${item.name} ${ms}ms checks=${JSON.stringify(checks)}`);
    runs.push({
      name: item.name,
      pass,
      ms,
      checks,
      draft: item.draft,
      raw,
    });
  }
  const spent = Number(getGuardSpend().costUsd) || 0;
  const payload = { spentUsd: spent, capUsd: CAP, runs };
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(payload, null, 2)}\n`);
  const lines = [
    "# B660g checker",
    "",
    `Spent USD ${spent}. Cap USD ${CAP}.`,
    "",
  ];
  for (const run of runs) {
    lines.push(`## ${run.name} ${run.pass ? "PASS" : "FAIL"} ${run.ms} ms`);
    lines.push("");
    lines.push("Draft:");
    lines.push("");
    lines.push(run.draft);
    lines.push("");
    lines.push(`Failures: ${JSON.stringify(run.checks)}`);
    lines.push("");
    lines.push("Model JSON:");
    lines.push("");
    lines.push("```");
    lines.push(JSON.stringify(run.raw, null, 2));
    lines.push("```");
    lines.push("");
  }
  writeFileSync(path.join(dir, "RESULT.md"), `${lines.join("\n")}\n`);
  if (runs.some((run) => !run.pass)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
