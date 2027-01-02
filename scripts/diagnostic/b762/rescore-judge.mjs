/**
 * B762. Re-score saved judge replies with the live proposalFrom mapping.
 * No model call.
 *
 *   node scripts/diagnostic/b762/rescore-judge.mjs
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadAllFixtures } from "../lib/fixtures.mjs";
import { loadPipelineSources } from "../lib/sources.mjs";
import { acceptNote, buildFacts } from "../../../lib/qc/reading-contract.mjs";
import { readingSourceBody, readingSourceText } from "../../../lib/qc/reading-review.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const PACK = path.join(FRONTEND, "tests/fixtures/b759-reviews");
const PASS = path.join(ROOT, "scripts/diagnostic/b747/pass-C32.json");
const IN = path.join(__dirname, "judge-rerun.json");
const OUT = path.join(__dirname, "judge-rerun-scored.json");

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

function namesLaterSource(reason) {
  return /30 September 2026|distribution notice|completed the sale/i.test(reason || "");
}

function namesWriterChange(reason) {
  return /may need to|should|change|update|overtaken|still describes|no longer/i.test(reason || "");
}

async function cardContext(id) {
  if (/^\d+:\d+$/.test(id)) {
    const [fixtureId, index] = id.split(":");
    const pass = JSON.parse(await readFile(PASS, "utf8"));
    const card = pass.cards.find((row) => String(row.fixtureId).padStart(2, "0") === fixtureId.padStart(2, "0") && Number(row.index) === Number(index));
    const fixtures = await loadAllFixtures();
    const fx = fixtures.find((row) => String(row.data.id).padStart(2, "0") === fixtureId.padStart(2, "0"));
    const sources = (await loadPipelineSources(fx.data.sources || [])).map((source, i) => ({
      ...source,
      label: source.label || `Source ${i + 1}`,
    }));
    return { statement: card.statement, draft: fx.data.draft || card.statement, sources };
  }
  const file = id.replace(/ S\d+$/, "");
  const index = Number(id.match(/ S(\d+)$/)[1]) - 1;
  const review = JSON.parse(await readFile(path.join(PACK, file), "utf8"));
  const analysis = review.analysisResult || review.review || review;
  const card = analysis.statements[index].qcCard || analysis.statements[index];
  return {
    statement: card.statement,
    draft: review.draft || analysis.draft || card.statement,
    sources: sourcesAsLoaded(analysis.sources || []),
  };
}

async function scorePass(rows) {
  const out = [];
  for (const row of rows) {
    const ctx = await cardContext(row.id);
    const sources = sourcesAsLoaded(ctx.sources);
    const factText = readingSourceBody(sources);
    const judgeText = readingSourceText(sources);
    const facts = buildFacts({ statement: ctx.statement, draft: ctx.draft, sourceText: factText });
    const parsed = proposalFrom(parseJson(row.raw));
    const accepted = acceptNote(parsed, facts, [ctx.statement, judgeText]);
    const reason = accepted.ok ? accepted.note.text : "";
    out.push({
      id: row.id,
      statement: row.statement,
      beforeState: row.beforeState,
      beforeBucket: row.beforeBucket,
      beforeReason: row.beforeReason,
      refused: !accepted.ok,
      refuseReason: accepted.ok ? "" : accepted.reason,
      bucket: accepted.ok ? accepted.note.bucket : "",
      reason,
      namesLaterSource: namesLaterSource(reason),
      namesWriterChange: namesWriterChange(reason),
    });
  }
  return out;
}

const saved = JSON.parse(await readFile(IN, "utf8"));
const pass1 = await scorePass(saved.pass1);
const pass2 = await scorePass(saved.pass2);
const report = { spend: saved.spend, pass1, pass2 };
await writeFile(OUT, `${JSON.stringify(report, null, 2)}\n`);
for (const [name, rows] of [["pass1", pass1], ["pass2", pass2]]) {
  console.log("====", name);
  for (const row of rows) {
    console.log(row.id, row.refused ? `REFUSED ${row.refuseReason}` : row.bucket, "later", row.namesLaterSource, "change", row.namesWriterChange);
    console.log(" ", row.reason);
  }
}
