/**
 * B724. Regenerate the reviewer's note twice for R-0C58 and twice for 8f58265e.
 * Cap USD 0.60 for all four. No other model calls.
 *
 *   node scripts/diagnostic/b724/note-check.mjs
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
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

const { neon } = await import("@neondatabase/serverless");
const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
const { applyConsistencyToNote, consistencyFindingsText } = await import("../../../lib/qc/consistency.mjs");
const { READING_MODEL, writerJsonSchemaForSpan, writerNote } = await import("../../../lib/qc/reading-review.mjs");
const { applyExitGate } = await import("../../../lib/qc/exit-gate.mjs");
const { calculateLlmCostUsd, callLLM } = await import("../../../lib/observability.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAP_USD = 0.6;
const ALREADY_USD = 0.175751;
const REVIEWS = [
  { name: "R-0C58", reviewId: "7fd60ad9-cf73-444c-9d2b-459bde9d1dd1" },
  { name: "8f58265e", reviewId: "8f58265e-71de-4802-be82-ad42990e6aee" },
];

armSpendCap(CAP_USD);

const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
if (!url) throw new Error("b724 note check: preview database url is missing");
const sql = neon(url);

const spend = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
let lastCost = 0;

async function complete(messages, spanName) {
  const total = ALREADY_USD + spend.costUsd;
  if (total >= CAP_USD || (lastCost > 0 && total + lastCost > CAP_USD)) {
    throw new Error(`b724 note check: stopping before a call that would cross USD ${CAP_USD}. Spent USD ${total.toFixed(6)}.`);
  }
  const result = await callLLM({
    provider: "anthropic",
    model: READING_MODEL,
    messages,
    temperature: null,
    seed: 1,
    responseFormat: "json",
    jsonSchema: writerJsonSchemaForSpan(spanName),
    spanName: spanName || "b724-note-check",
  });
  const usage = result.usage || {};
  const cost = calculateLlmCostUsd("anthropic", READING_MODEL, usage);
  lastCost = cost;
  spend.calls += 1;
  spend.costUsd += cost;
  spend.inputTokens += Number(usage.inputTokens) || 0;
  spend.outputTokens += Number(usage.outputTokens) || 0;
  spend.cachedInputTokens += Number(usage.cachedInputTokens) || 0;
  if (ALREADY_USD + spend.costUsd > CAP_USD) {
    throw new Error(`b724 note check: spent USD ${(ALREADY_USD + spend.costUsd).toFixed(6)}, over the USD ${CAP_USD} cap.`);
  }
  process.stdout.write(`call ${spend.calls} USD ${spend.costUsd.toFixed(6)}\n`);
  return typeof result.text === "string" ? result.text : "";
}

function gateCards(analysis, state) {
  const draft = typeof state?.draftText === "string" && state.draftText.trim()
    ? state.draftText
    : (typeof analysis?.draft === "string" ? analysis.draft : "");
  if (!draft.trim()) throw new Error("b724 note check: the draft is missing");
  const sources = Array.isArray(analysis?.sources) ? analysis.sources : [];
  const sourceText = sources.map((source) => (typeof source?.text === "string" ? source.text : "")).filter(Boolean).join("\n\n");
  const statements = Array.isArray(analysis?.statements) ? analysis.statements : [];
  if (!statements.length) throw new Error("b724 note check: the statements are missing");
  const cards = statements.map((row) => {
    const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : null;
    if (!card) throw new Error("b724 note check: a statement has no card");
    return applyExitGate({ ...card, sourceCorpus: card.sourceCorpus || sourceText || null }, {
      reviewOptions: analysis?.meta?.reviewOptions || null,
      sourceTexts: sources.map((source) => (typeof source?.text === "string" ? source.text : "")).filter((text) => text.trim()),
      draftText: draft,
      eventType: "PORTFOLIO_UPDATE",
    });
  });
  const pairs = Array.isArray(analysis?.consistency?.pairs) ? analysis.consistency.pairs : [];
  const findings = [
    cards.map((card) => {
      const sentence = card.statement || card.text || "";
      const label = card.combinedVerdict?.label || "";
      const reason = card.shownReason || "";
      if (!sentence || !label) throw new Error("b724 note check: a gated card has no sentence or label");
      return `Sentence: ${sentence}\nLabel: ${label}${reason ? `\nReason: ${reason}` : ""}`;
    }).join("\n\n"),
    consistencyFindingsText(pairs),
  ].filter(Boolean).join("\n\n");
  return { draft, cards, pairs, findings };
}

const runs = [];
try {
  for (const review of REVIEWS) {
    const [row] = await sql.query(`select state from review_state where review_id = $1`, [review.reviewId]);
    const analysis = row?.state?.analysisResult;
    if (!analysis) throw new Error(`b724 note check: ${review.name} has no analysis`);
    const reading = analysis.reading || {};
    const face = gateCards(analysis, row.state);
    const notes = [];
    for (let pass = 1; pass <= 2; pass += 1) {
      const settled = await writerNote(face.draft, complete, {
        eventType: "PORTFOLIO_UPDATE",
        outputType: "reporting_commentary",
        findings: face.findings,
        cards: face.cards,
        pairs: face.pairs,
      });
      const shown = applyConsistencyToNote(settled, face.pairs);
      notes.push({
        pass,
        writerFeedbackStatus: shown.writerFeedbackStatus,
        writerFeedbackRefusal: shown.writerFeedbackRefusal || null,
        note: shown.writerFeedback,
        attempts: Array.isArray(settled.writerFeedbackAttempts) ? settled.writerFeedbackAttempts : [],
      });
      process.stdout.write(`${review.name} pass ${pass} ${shown.writerFeedbackStatus}\n`);
    }
    const s1 = face.cards[0];
    runs.push({
      name: review.name,
      reviewId: review.reviewId,
      storedReference: analysis?.meta?.reviewReference || review.name,
      storedStatus: reading.writerFeedbackStatus || null,
      storedRefusal: reading.writerFeedbackRefusal || null,
      storedAttempts: Array.isArray(reading.writerFeedbackAttempts) ? reading.writerFeedbackAttempts : [],
      s1Label: s1?.combinedVerdict?.label || "",
      s1State: s1?.combinedVerdict?.state || "",
      notes,
    });
  }
} finally {
  disarmSpendCap();
}

await mkdir(__dirname, { recursive: true });
const record = {
  model: READING_MODEL,
  capUsd: CAP_USD,
  priorUsd: ALREADY_USD,
  spend,
  totalUsd: Number((ALREADY_USD + spend.costUsd).toFixed(6)),
  runs,
};
await writeFile(path.join(__dirname, "live.json"), `${JSON.stringify(record, null, 2)}\n`);
process.stdout.write(`b724 notes calls=${spend.calls} USD ${spend.costUsd.toFixed(6)} tokens in=${spend.inputTokens} out=${spend.outputTokens}\n`);
