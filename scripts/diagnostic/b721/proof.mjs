/**
 * B721. Product-path consistency only. The B720 text set, twice.
 * Then every labelled-corpus draft that is not already in that set, twice.
 * No evidence re-score. Estimate first. Stop before a call that would cross
 * the consistency budget. The shared cap is USD 4, with room held for the
 * deployed check and the example reviews.
 *
 *   node scripts/diagnostic/b721/proof.mjs --estimate-only
 *   node scripts/diagnostic/b721/proof.mjs --proof-only
 *   node scripts/diagnostic/b721/proof.mjs --sweep-only
 *
 * The first proof (route USD 0.25599) already counts toward the USD 4 cap.
 * A Calloway run that keeps the two figure pairs and misses only Haldor is
 * allowed. Any other miss stops the run.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });
process.env.QC_LLM_CACHE = "0";

const { sentenceList } = await import("../../../lib/text/sentences.mjs");
const {
  CONSISTENCY_INSTRUCTION,
  CONSISTENCY_NAME_VERIFY_QUESTION,
  CONSISTENCY_VERIFY_QUESTION,
  consistencyLines,
  runConsistencyReview,
} = await import("../../../lib/qc/consistency.mjs");
const { getGuardSpend, getLlmPricingTable } = await import("../../../lib/observability.js");
const { measuredReviewCostUsd } = await import("../../../lib/qc/review-cost-baseline.mjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const B718 = path.resolve(__dirname, "../b718/fixtures");
const FRONT = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
const FIXTURES = path.resolve(__dirname, "../fixtures");
const CAP = 4;
/** First proof, proof.json routeUsd before this re-run. Also the B721 ledger row. */
const PRIOR_ROUTE_USD = 0.25599;
const DEPLOYED_RESERVE = 0.95;
const EXAMPLE_RESERVE = 1.7;
const ESTIMATE_ONLY = process.argv.includes("--estimate-only");
const PROOF_ONLY = process.argv.includes("--proof-only") || (!process.argv.includes("--sweep-only") && !ESTIMATE_ONLY);
const SWEEP_ONLY = process.argv.includes("--sweep-only");
const FIND_OUTPUT = 200;
const VERIFY_OUTPUT = 180;

const PRICING = getLlmPricingTable();
const FIND_RATE = PRICING?.openai?.["gpt-4o-2024-08-06"];
const VERIFY_RATE = PRICING?.anthropic?.["claude-opus-4-7"];
if (!FIND_RATE || !VERIFY_RATE) throw new Error("b721: a published price is missing");

function money(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
}

function readText(file) {
  if (!existsSync(file)) throw new Error(`b721: missing text ${file}`);
  const text = readFileSync(file, "utf8");
  if (!text.trim()) throw new Error(`b721: empty text ${file}`);
  return text;
}

function draftLines(text) {
  const source = String(text || "").replace(/\r\n/g, "\n");
  const statements = [];
  let searchFrom = 0;
  for (const chunk of source.split("\n")) {
    const trimmed = chunk.trim();
    if (!trimmed) {
      searchFrom = Math.min(source.length, searchFrom + chunk.length + 1);
      continue;
    }
    const sentences = sentenceList(trimmed);
    const pieces = sentences.length ? sentences : [trimmed];
    for (const piece of pieces) {
      const at = source.indexOf(piece, searchFrom);
      if (at < 0) throw new Error(`b721: could not place a line: ${piece.slice(0, 80)}`);
      statements.push({ text: piece, charStart: at, charEnd: at + piece.length, index: statements.length });
      searchFrom = at + piece.length;
    }
  }
  return consistencyLines(statements, []);
}

function norm(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function loadProofTexts() {
  const old = (name) => path.join(B718, name);
  const fixture = (name) => path.join(__dirname, "../b719/fixtures", name);
  const example = (name) => path.join(FRONT, name);
  const clearpoint = JSON.parse(readText(path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json")));
  return [
    { id: "01-strong-difficult", expect: "judgement", left: "strong quarter", right: "difficult quarter", pairs: 1, text: readText(old("01-strong-difficult.txt")) },
    { id: "02-on-track-behind", expect: "judgement", left: "on track", right: "behind plan", pairs: 1, text: readText(old("02-on-track-behind.txt")) },
    { id: "03-execution", expect: "judgement", left: "executed well", right: "disappointed", pairs: 3, text: readText(old("03-execution.txt")) },
    { id: "05-explained-writedown", expect: "judgement", left: "strong quarter", right: "difficult quarter", pairs: 1, text: readText(old("05-explained-writedown.txt")) },
    { id: "04-balanced-margins", expect: "clean", pairs: 0, text: readText(old("04-balanced-margins.txt")) },
    { id: "05b-reconciled-writedown", expect: "clean", pairs: 0, text: readText(fixture("05b-reconciled-writedown.txt")) },
    { id: "06-two-investments", expect: "clean", pairs: 0, text: readText(old("06-two-investments.txt")) },
    { id: "07-hedge-targets", expect: "clean", pairs: 0, text: readText(fixture("07-hedge-targets.txt")) },
    { id: "08-outlook-next-year", expect: "clean", pairs: 0, text: readText(fixture("08-outlook-next-year.txt")) },
    { id: "clearpoint-q1-2026", expect: "clean", pairs: 0, text: clearpoint.draft },
    { id: "ostara-quarterly-check", expect: "clean", pairs: 0, text: readText(example("ostara-draft.txt")) },
    { id: "harbourline-investor-letter", expect: "clean", pairs: 0, text: readText(example("harbourline-draft.txt")) },
    { id: "lumio-press-release", expect: "clean", pairs: 0, text: readText(example("lumio-draft.txt")) },
    { id: "northwharf-update", expect: "clean", pairs: 0, text: readText(example("northwharf-draft.txt")) },
    { id: "calloway-consistency", expect: "calloway", pairs: 3, text: readText(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/draft.txt")) },
  ];
}

function loadHeldOut(proofTexts) {
  const seen = new Set(proofTexts.map((item) => norm(item.text)));
  const names = readdirSync(FIXTURES).filter((name) => name.endsWith(".json") && !name.startsWith("_")).sort();
  const out = [];
  for (const name of names) {
    const data = JSON.parse(readFileSync(path.join(FIXTURES, name), "utf8"));
    if (typeof data.draft !== "string" || !data.draft.trim()) continue;
    if (seen.has(norm(data.draft))) continue;
    out.push({ id: String(data.id || name.replace(/\.json$/, "")), label: data.label || name, text: data.draft });
  }
  return out;
}

function estimateUsd(rate, inputChars, outputTokens) {
  const inputTokens = Math.ceil(Number(inputChars) / 4);
  return (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000;
}

function reviewEstimate(text, pairs) {
  const lines = draftLines(text);
  const user = lines.map((line) => `${line.id}. ${line.text}`).join("\n\n");
  const question = Math.max(CONSISTENCY_VERIFY_QUESTION.length, CONSISTENCY_NAME_VERIFY_QUESTION.length);
  const find = estimateUsd(FIND_RATE, CONSISTENCY_INSTRUCTION.length + user.length, FIND_OUTPUT);
  const verify = estimateUsd(VERIFY_RATE, question + user.length, VERIFY_OUTPUT) * Math.max(0, pairs);
  return money(find + verify);
}

function exampleEstimate() {
  const names = ["ostara-draft.txt", "harbourline-draft.txt", "lumio-draft.txt", "northwharf-draft.txt"];
  return names.reduce((sum, name) => {
    const words = readText(path.join(FRONT, name)).trim().split(/\s+/).filter(Boolean).length;
    return sum + measuredReviewCostUsd({ draftWords: words });
  }, 0);
}

function hasBoth(pair, lines, a, b) {
  const left = lines.find((line) => line.id === pair.leftId);
  const right = lines.find((line) => line.id === pair.rightId);
  const blob = norm(`${pair.leftQuote} ${pair.rightQuote} ${left?.text || ""} ${right?.text || ""}`);
  return blob.includes(a) && blob.includes(b);
}

function scoreRun(item, result) {
  const pairs = result.pairs || [];
  if (result.status !== "reviewed") {
    return { outcome: "not_reviewed", pass: false, clean: false };
  }
  if (item.expect === "judgement") {
    const hit = pairs.find((pair) => hasBoth(pair, result.lines, item.left, item.right));
    const further = pairs.filter((pair) => pair !== hit);
    return {
      outcome: hit ? (further.length ? "flagged, plus further" : "flagged") : "missed",
      pass: Boolean(hit),
      clean: false,
      further: further.length,
    };
  }
  if (item.expect === "clean") {
    return {
      outcome: pairs.length ? "flagged" : "clean",
      pass: pairs.length === 0,
      clean: pairs.length === 0 && result.clean === true,
    };
  }
  const nav = pairs.filter((pair) => pair.kind === "fact" && hasBoth(pair, result.lines, "12%", "8.4"));
  const names = pairs.filter((pair) => pair.kind === "fact" && hasBoth(pair, result.lines, "haldor wind", "haldor energy"));
  const figures = pairs.filter((pair) => pair.kind === "fact" && hasBoth(pair, result.lines, "412", "421"));
  const matched = new Set([...nav, ...names, ...figures]);
  const extra = pairs.filter((pair) => !matched.has(pair));
  const haldor = names.length === 1;
  const figuresHeld = nav.length === 1 && figures.length === 1 && extra.length === 0 && names.length <= 1;
  const pass = figuresHeld && (haldor || names.length === 0);
  let outcome = "changed";
  if (pass && haldor) outcome = "three fact pairs";
  else if (pass) outcome = "haldor missed";
  return {
    outcome,
    pass,
    haldor,
    haldorOnly: pass && !haldor,
    clean: false,
    extra: extra.length,
  };
}

function quotePair(pair, verifyRow) {
  return {
    kind: pair.kind,
    subject: pair.subject || "",
    question: verifyRow?.question || (pair.subject === "name" ? "name" : "contradiction"),
    leftQuote: pair.leftQuote,
    rightQuote: pair.rightQuote,
    leftName: pair.leftName,
    rightName: pair.rightName,
    note: pair.note,
    verifierReason: verifyRow?.reason || "",
    verdict: verifyRow?.verdict || "",
  };
}

function quoteVerifyRow(row) {
  return {
    id: row.id,
    subject: row.subject || "",
    question: row.question || "",
    leftQuote: row.leftQuote || "",
    rightQuote: row.rightQuote || "",
    verdict: row.verdict || "",
    verifierReason: row.reason || "",
  };
}

function spent() {
  return money(Number(getGuardSpend().costUsd) || 0);
}

function writeJson(name, value) {
  mkdirSync(__dirname, { recursive: true });
  writeFileSync(path.join(__dirname, name), `${JSON.stringify(value, null, 2)}\n`);
}

const startedAt = new Date().toISOString();
const proofTexts = loadProofTexts();
const heldOut = loadHeldOut(proofTexts);
const proofOne = proofTexts.reduce((sum, item) => sum + reviewEstimate(item.text, item.pairs), 0);
const sweepOne = heldOut.reduce((sum, item) => sum + reviewEstimate(item.text, 1), 0);
function savedProofRoute() {
  const file = path.join(__dirname, "proof.json");
  if (!existsSync(file)) return 0;
  const saved = JSON.parse(readFileSync(file, "utf8"));
  return money(Number(saved.routeUsd) || 0);
}

const committedProofRoute = SWEEP_ONLY ? savedProofRoute() : 0;
const SCRIPT_CAP = money(CAP - PRIOR_ROUTE_USD - committedProofRoute - DEPLOYED_RESERVE - EXAMPLE_RESERVE);
const examples = money(exampleEstimate());
const proofTwo = money(proofOne * 2);
const sweepTwo = money(sweepOne * 2);
const estimate = {
  priorRouteUsd: PRIOR_ROUTE_USD,
  proofTwoRuns: proofTwo,
  sweepTwoRunsAssumingOnePair: sweepTwo,
  deployedReserve: DEPLOYED_RESERVE,
  exampleMeasuredBaseline: examples,
  exampleReserve: EXAMPLE_RESERVE,
  scriptCap: SCRIPT_CAP,
  sharedCap: CAP,
  total: money(PRIOR_ROUTE_USD + proofTwo + sweepTwo + DEPLOYED_RESERVE + EXAMPLE_RESERVE),
  heldOut: heldOut.length,
  proofTexts: proofTexts.length,
  committedProofRoute,
};

console.log(JSON.stringify(estimate, null, 2));
if (estimate.total > CAP) {
  console.error(`b721: estimate USD ${estimate.total} would cross the USD ${CAP} cap. Not started.`);
  process.exit(2);
}
if (ESTIMATE_ONLY) process.exit(0);

const doc = {
  startedAt,
  estimate,
  baselineUsd: spent(),
  proof: [],
  sweep: [],
  stopped: "",
  routeUsd: 0,
};

function roomFor(next) {
  return money(spent() - doc.baselineUsd + next) <= SCRIPT_CAP;
}

async function oneReview(text) {
  const lines = draftLines(text);
  const next = reviewEstimate(text, 2);
  if (!roomFor(next)) {
    doc.stopped = "cap";
    return null;
  }
  const before = spent();
  const result = await runConsistencyReview({ lines });
  const after = spent();
  return {
    status: result.status,
    reason: result.reason || "",
    clean: result.clean === true,
    count: result.count,
    judgementCount: result.judgementCount,
    pairs: (result.pairs || []).map((pair) => quotePair(pair, (result.verify?.rows || []).find((row) => row.id === pair.id))),
    dropped: result.dropped || [],
    verifyRows: (result.verify?.rows || []).map(quoteVerifyRow),
    lines: result.lines,
    costUsd: money(after - before),
    ms: (result.call?.ms || 0) + (result.verify?.ms || 0),
  };
}

if (!SWEEP_ONLY) for (const item of proofTexts) {
  const runs = [];
  for (let run = 1; run <= 2; run += 1) {
    if (doc.stopped) break;
    const review = await oneReview(item.text);
    if (!review) break;
    const scored = scoreRun(item, review);
    runs.push({
      run,
      outcome: scored.outcome,
      pass: scored.pass,
      haldor: scored.haldor === true,
      haldorOnly: scored.haldorOnly === true,
      status: review.status,
      clean: review.clean,
      pairs: review.pairs,
      verifyRows: review.verifyRows,
      dropped: review.dropped,
      costUsd: review.costUsd,
      ms: review.ms,
    });
    console.log(`proof ${item.id} run ${run}: ${scored.outcome} USD ${review.costUsd}`);
    writeJson("proof.json", doc);
  }
  doc.proof.push({ id: item.id, expect: item.expect, runs });
  doc.routeUsd = money(spent() - doc.baselineUsd);
  writeJson("proof.json", doc);
}

let proofPass = true;
if (!SWEEP_ONLY) {
  proofPass = doc.proof.length === proofTexts.length
    && doc.proof.every((item) => item.runs.length === 2 && item.runs.every((run) => run.pass === true));
  const haldorOnly = proofPass && doc.proof.some((item) => item.runs.some((run) => run.haldorOnly === true));
  doc.proofPass = proofPass;
  doc.haldorBestEffort = haldorOnly;
  doc.decision = !proofPass ? "stop" : (haldorOnly ? "haldor-best-effort" : "pass");
  writeJson("proof.json", doc);
  if (!proofPass) {
    doc.stopped = doc.stopped || "proof";
    doc.endedAt = new Date().toISOString();
    doc.routeUsd = money(spent() - doc.baselineUsd);
    doc.guard = getGuardSpend();
    writeJson("proof.json", doc);
    console.error("b721: proof bar failed on something other than Haldor. Sweep not started.");
    process.exit(2);
  }
  if (PROOF_ONLY) {
    doc.endedAt = new Date().toISOString();
    doc.routeUsd = money(spent() - doc.baselineUsd);
    doc.guard = getGuardSpend();
    doc.stopped = "proof-only";
    writeJson("proof.json", doc);
    console.log(`b721 proof ${doc.decision} route USD ${doc.routeUsd}`);
    process.exit(0);
  }
}

for (const item of heldOut) {
  const runs = [];
  for (let run = 1; run <= 2; run += 1) {
    if (doc.stopped) break;
    const review = await oneReview(item.text);
    if (!review) break;
    runs.push({
      run,
      status: review.status,
      reason: review.reason,
      clean: review.clean,
      pairs: review.pairs,
      verifyRows: review.verifyRows,
      dropped: review.dropped,
      costUsd: review.costUsd,
      ms: review.ms,
    });
    console.log(`sweep ${item.id} run ${run}: ${review.pairs.length} pairs USD ${review.costUsd}`);
    writeJson("sweep.json", { startedAt, heldOut: doc.sweep, stopped: doc.stopped, routeUsd: money(spent() - doc.baselineUsd) });
  }
  doc.sweep.push({ id: item.id, label: item.label, runs });
}
doc.endedAt = new Date().toISOString();
doc.routeUsd = money(spent() - doc.baselineUsd);
doc.guard = getGuardSpend();
if (!SWEEP_ONLY) writeJson("proof.json", doc);
writeJson("sweep.json", {
  startedAt: doc.startedAt,
  endedAt: doc.endedAt,
  heldOut: doc.sweep,
  stopped: doc.stopped,
  routeUsd: doc.routeUsd,
  guard: doc.guard,
});
console.log(`b721 proof ${proofPass ? "pass" : "fail"} route USD ${doc.routeUsd} stopped ${doc.stopped || "no"}`);
if (doc.stopped === "cap") process.exit(2);
