/**
 * B723. Regenerate the reviewer's note once for the stored B722 review.
 * The findings no longer include "the source supports". Cap USD 0.40.
 *
 *   node scripts/diagnostic/b723/note-check.mjs
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnvFiles } from "../lib/env.mjs";

delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
loadLocalEnvFiles({ liveMeasurement: true });
delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
if (process.env.PREVIEW_DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL = process.env.PREVIEW_DATABASE_URL_UNPOOLED;
  process.env.DATABASE_URL_UNPOOLED = process.env.PREVIEW_DATABASE_URL_UNPOOLED;
}

const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
const { applyConsistencyToNote, consistencyFindingsText } = await import("../../../lib/qc/consistency.mjs");
const { READING_MODEL, writerJsonSchemaForSpan, writerNote } = await import("../../../lib/qc/reading-review.mjs");
const { calculateLlmCostUsd, callLLM } = await import("../../../lib/observability.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAP_USD = 0.4;
const LIVE = path.join(__dirname, "../b722/live.json");
const DRAFT = path.join(__dirname, "../../live/fixtures/calloway-mixed/draft.txt");
const OUT = path.join(__dirname, "note.json");

armSpendCap(CAP_USD);

const stored = JSON.parse(await readFile(LIVE, "utf8"));
const draft = await readFile(DRAFT, "utf8");
const pairs = stored?.consistency?.pairs || [];
const findings = [
  (stored.cards || []).map((card) => {
    const sentence = card.sentence || "";
    const label = card.label || "";
    const reason = card.reason || card.note || "";
    if (!sentence) return "";
    return `Sentence: ${sentence}\nLabel: ${label || "Nothing raised"}${reason ? `\nReason: ${reason}` : ""}`;
  }).filter(Boolean).join("\n\n"),
  consistencyFindingsText(pairs),
].filter(Boolean).join("\n\n");

if (/the source supports/i.test(findings)) {
  throw new Error("b723 note check: findings still contain the source supports");
}

const spend = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
let lastCost = 0;

async function complete(messages, spanName) {
  if (spend.costUsd >= CAP_USD || (lastCost > 0 && spend.costUsd + lastCost > CAP_USD)) {
    throw new Error(`b723 note check: stopping before a call that would cross USD ${CAP_USD}. Spent USD ${spend.costUsd.toFixed(6)}.`);
  }
  const result = await callLLM({
    provider: "anthropic",
    model: READING_MODEL,
    messages,
    temperature: null,
    seed: 1,
    responseFormat: "json",
    jsonSchema: writerJsonSchemaForSpan(spanName),
    spanName: spanName || "b723-note-check",
  });
  const usage = result.usage || {};
  const cost = calculateLlmCostUsd("anthropic", READING_MODEL, usage);
  lastCost = cost;
  spend.calls += 1;
  spend.costUsd += cost;
  spend.inputTokens += Number(usage.inputTokens) || 0;
  spend.outputTokens += Number(usage.outputTokens) || 0;
  spend.cachedInputTokens += Number(usage.cachedInputTokens) || 0;
  if (spend.costUsd > CAP_USD) {
    throw new Error(`b723 note check: spent USD ${spend.costUsd.toFixed(6)}, over the USD ${CAP_USD} cap.`);
  }
  return typeof result.text === "string" ? result.text : "";
}

let settled;
try {
  settled = await writerNote(draft, complete, {
    eventType: "PORTFOLIO_UPDATE",
    outputType: "reporting_commentary",
    findings,
    cards: (stored.cards || []).map((card) => ({ statement: card.sentence, sentenceLabel: card.label, shownReason: card.reason })),
  });
} finally {
  disarmSpendCap();
}

const shown = applyConsistencyToNote(settled, pairs);
const record = {
  reviewId: stored.reviewId,
  model: READING_MODEL,
  capUsd: CAP_USD,
  spend,
  findingsHadBannedPhrase: false,
  writerFeedbackStatus: shown.writerFeedbackStatus,
  writerFeedbackRefusal: shown.writerFeedbackRefusal || null,
  note: shown.writerFeedback,
};
await writeFile(OUT, `${JSON.stringify(record, null, 2)}\n`);
process.stdout.write(`b723 note ${shown.writerFeedbackStatus} calls=${spend.calls} USD ${spend.costUsd.toFixed(6)}\n`);
process.stdout.write(`${shown.writerFeedback}\n`);
