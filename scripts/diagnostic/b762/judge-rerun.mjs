/**
 * B762. Re-run only the reading judge on the P3 later-source / status set.
 * Two identical passes, cache off, from saved inputs. Cap USD 10.
 *
 *   node scripts/diagnostic/b762/judge-rerun.mjs
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnvFiles } from "../lib/env.mjs";

delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
loadLocalEnvFiles({ liveMeasurement: true });
delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
process.env.QC_LLM_CACHE = "0";

const { loadAllFixtures } = await import("../lib/fixtures.mjs");
const { loadPipelineSources } = await import("../lib/sources.mjs");
const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
const { calculateLlmCostUsd, callLLM } = await import("../../../lib/observability.js");
const {
  READING_MODEL,
  readingNoteSystem,
  readingSourceBody,
  readingSourceText,
  evidenceFindingsForReader,
  readingUserPrompt,
  otherPassageForJudge,
  writerJsonSchemaForSpan,
} = await import("../../../lib/qc/reading-review.mjs");
const { buildFacts, acceptNote } = await import("../../../lib/qc/reading-contract.mjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const PACK = path.join(FRONTEND, "tests/fixtures/b759-reviews");
const PASS = path.join(ROOT, "scripts/diagnostic/b747/pass-C32.json");
const REPLAY = path.join(__dirname, "replay.json");
const OUT = path.join(__dirname, "judge-rerun.json");
const CAP_USD = 10;

armSpendCap(CAP_USD);

const spend = {
  calls: 0,
  costUsd: 0,
  listUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  cachedInputTokens: 0,
  unpriced: 0,
};
let lastCost = 0;

function listUsd(usage) {
  const input = Number(usage?.inputTokens) || 0;
  const output = Number(usage?.outputTokens) || 0;
  return (input * 5 + output * 25) / 1e6;
}

async function complete(messages, spanName) {
  if (spend.costUsd >= CAP_USD || (lastCost > 0 && spend.costUsd + lastCost > CAP_USD)) {
    throw new Error(`b762 judge re-run: stopping before a call that would cross USD ${CAP_USD}. Spent USD ${spend.costUsd.toFixed(6)}.`);
  }
  const result = await callLLM({
    provider: "anthropic",
    model: READING_MODEL,
    messages,
    temperature: null,
    seed: 1,
    responseFormat: "json",
    jsonSchema: writerJsonSchemaForSpan(spanName),
    spanName,
  });
  const usage = result.usage || {};
  const cost = calculateLlmCostUsd("anthropic", READING_MODEL, usage);
  lastCost = cost;
  spend.calls += 1;
  spend.costUsd += cost;
  spend.listUsd += listUsd(usage);
  spend.inputTokens += Number(usage.inputTokens) || 0;
  spend.outputTokens += Number(usage.outputTokens) || 0;
  spend.cachedInputTokens += Number(usage.cachedInputTokens) || 0;
  if (!Number.isFinite(cost)) spend.unpriced += 1;
  if (spend.costUsd > CAP_USD) {
    throw new Error(`b762 judge re-run: spent USD ${spend.costUsd.toFixed(6)}, over the USD ${CAP_USD} cap.`);
  }
  process.stdout.write(`call ${spend.calls} route USD ${spend.costUsd.toFixed(6)} list USD ${spend.listUsd.toFixed(6)}\n`);
  return typeof result.text === "string" ? result.text : "";
}

function proposalFrom(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  const indices = Array.isArray(parsed.disputedIndices) ? parsed.disputedIndices : parsed.disputedElements;
  return {
    bucket: typeof parsed.bucket === "string" ? parsed.bucket.trim().toLowerCase() : parsed.bucket,
    text: typeof parsed.note === "string" ? parsed.note : "",
    disputedIndices: indices,
    documentValues: Array.isArray(parsed.documentValues) ? parsed.documentValues : undefined,
    completion: typeof parsed.completion === "string" ? parsed.completion.trim().toLowerCase() : undefined,
    evidenceCheck: parsed.evidenceCheck,
    evidenceCheckWhy: parsed.evidenceCheckWhy,
    statementPeriod: parsed.statementPeriod,
    sourcePeriod: parsed.sourcePeriod,
  };
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = String(text || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function sourcesAsLoaded(sources) {
  return (Array.isArray(sources) ? sources : []).map((source, index) => {
    if (typeof source === "string") return { text: source, label: `Source ${index + 1}` };
    return {
      ...source,
      text: typeof source?.text === "string" ? source.text : "",
      label: typeof source?.label === "string" && source.label.trim() ? source.label.trim() : `Source ${index + 1}`,
    };
  });
}

async function readJudge(row) {
  const sources = sourcesAsLoaded(row.sources);
  const judgeText = readingSourceText(sources);
  const factText = readingSourceBody(sources);
  const facts = buildFacts({ statement: row.statement, draft: row.draft || row.statement, sourceText: factText });
  const evidence = row.evidence;
  const user = readingUserPrompt(row.statement, facts, evidence, {
    sourceText: factText,
    otherPassage: otherPassageForJudge(row.statement, factText),
  });
  const system = readingNoteSystem(judgeText, row.eventType || "periodic_update");
  const firstText = await complete([
    { role: "system", content: system },
    { role: "user", content: user },
  ], "b404-note");
  let parsed = proposalFrom(parseJson(firstText));
  let accepted = acceptNote(parsed, facts, [row.statement, judgeText]);
  let raw = firstText;
  if (!accepted.ok) {
    const secondText = await complete([
      { role: "system", content: system },
      { role: "user", content: user },
      { role: "assistant", content: firstText || "{}" },
      { role: "user", content: `The previous reply was refused. Reason: ${accepted.reason}. Return the JSON object again.` },
    ], "b404-note-retry");
    raw = secondText;
    parsed = proposalFrom(parseJson(secondText));
    accepted = acceptNote(parsed, facts, [row.statement, judgeText]);
  }
  return {
    refused: !accepted.ok,
    reason: accepted.ok ? accepted.note?.text || "" : "",
    bucket: accepted.ok ? accepted.note?.bucket || "" : "",
    evidenceCheck: accepted.ok ? accepted.note?.evidenceCheck || parsed?.evidenceCheck || "" : "",
    raw,
    refuseReason: accepted.ok ? "" : accepted.reason,
  };
}

async function loadSet() {
  const replay = JSON.parse(await readFile(REPLAY, "utf8"));
  const pass = JSON.parse(await readFile(PASS, "utf8"));
  const fixtures = await loadAllFixtures();
  const fixtureMap = new Map();
  for (const row of fixtures) {
    const sources = await loadPipelineSources(row.data.sources || []);
    fixtureMap.set(String(row.data.id).padStart(2, "0"), {
      draft: row.data.draft || "",
      sources: sources.map((source, index) => ({
        ...source,
        label: source.label || `Source ${index + 1}`,
      })),
    });
  }
  const rows = [];
  for (const item of replay.p3) {
    if (/^\d+:\d+$/.test(item.id)) {
      const [fixtureId, index] = item.id.split(":");
      const card = pass.cards.find((row) => String(row.fixtureId).padStart(2, "0") === fixtureId.padStart(2, "0") && Number(row.index) === Number(index));
      const fx = fixtureMap.get(fixtureId.padStart(2, "0"));
      rows.push({
        id: item.id,
        statement: card.statement,
        draft: fx.draft,
        sources: fx.sources,
        evidence: evidenceFindingsForReader(card),
        beforeReason: card.shownReason || card.readingNote?.text || "",
        beforeState: card.sentenceState,
        beforeBucket: card.readingNote?.bucket || "",
        eventType: card.outputType || "periodic_update",
      });
      continue;
    }
    const file = item.id.replace(/ S\d+$/, "");
    const index = Number(item.id.match(/ S(\d+)$/)[1]) - 1;
    const review = JSON.parse(await readFile(path.join(PACK, file), "utf8"));
    const analysis = review.analysisResult || review.review || review;
    const card = (analysis.statements[index].qcCard || analysis.statements[index]);
    rows.push({
      id: item.id,
      statement: card.statement,
      draft: review.draft || analysis.draft || "",
      sources: analysis.sources || [],
      evidence: evidenceFindingsForReader(card),
      beforeReason: card.shownReason || card.readingNote?.text || "",
      beforeState: card.sentenceState,
      beforeBucket: card.readingNote?.bucket || "",
      eventType: analysis.eventType || analysis.outputType || "investor_letter",
    });
  }
  return rows;
}

function namesLaterSource(reason) {
  return /30 September 2026|distribution notice|completed the sale|later source/i.test(reason || "");
}

async function runPass(set, passName) {
  const out = [];
  for (const row of set) {
    const result = await readJudge(row);
    out.push({
      id: row.id,
      statement: row.statement,
      beforeState: row.beforeState,
      beforeBucket: row.beforeBucket,
      beforeReason: row.beforeReason,
      ...result,
      namesLaterSource: namesLaterSource(result.reason),
    });
    process.stdout.write(`${passName} ${row.id} bucket ${result.bucket} later ${namesLaterSource(result.reason)}\n`);
  }
  return out;
}

async function main() {
  await mkdir(__dirname, { recursive: true });
  const set = await loadSet();
  const startedAt = new Date().toISOString();
  const pass1 = await runPass(set, "pass1");
  const pass2 = await runPass(set, "pass2");
  const endedAt = new Date().toISOString();
  const report = {
    startedAt,
    endedAt,
    cards: set.length,
    spend,
    pass1,
    pass2,
  };
  await writeFile(OUT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({
    cards: set.length,
    spend,
    r416fPass1: pass1.find((row) => row.id === "r416f.json S5"),
    r416fPass2: pass2.find((row) => row.id === "r416f.json S5"),
  }, null, 2));
}

try {
  await main();
} finally {
  disarmSpendCap();
}
