/**
 * B747. Reapply the B746 13:4 other-passage judge input.
 * Pass 1 is the stored B746 C31 pass. Pass 2 is an identical second pass,
 * cache on, the same way as B742's second pass, so run-to-run differences
 * are real and not copied from pass 1.
 * Caution-only flags on confirmed cards are reported, not gating.
 * 14:12 is the known disagreement. Catch is of 12, with 14:12 excluded.
 * Evidence, Editorial and Caution on. Frozen sentences.
 *
 * Estimate from fixture 19 plus ClearPoint.
 * Total cap USD 15 route, checked between batches.
 * One batch overshoot stays under USD 3.
 *
 *   node scripts/diagnostic/b747/run.mjs
 *   node scripts/diagnostic/b747/run.mjs --resume
 *   node scripts/diagnostic/b747/run.mjs --score
 */
import { execSync } from "node:child_process";
import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnvFiles } from "../lib/env.mjs";
import { filterFixtures, loadAllFixtures } from "../lib/fixtures.mjs";
import { DEFAULT_LLM_CACHE_DISK_PATH } from "../lib/llm-cache-disk.mjs";
import { loadPipelineSources } from "../lib/sources.mjs";
import { padFixtureId } from "../accuracy/lib.mjs";
import {
  assertFreezeCountForSelectedIds,
  assertMatchesFreeze,
  frozenRowsByFixture,
} from "../accuracy/run-evidence.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const ESTIMATE_PATH = path.join(__dirname, "estimate.json");
const FINDINGS_PATH = path.join(__dirname, "findings.md");
const PROGRESS_PATH = path.join(__dirname, "progress.log");
const CLEAN_PATH = path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json");
const PRIOR_PASS = path.join(__dirname, "../b712/pass-1.json");
const PASS1_SOURCE = path.join(__dirname, "../b746/pass-C31.json");
const CEILING = 15;
const BATCH_ROUTE_CAP = 3;
const PRIOR_STAMP = "d15e17380564b4e8";
const MEASURED_STAMP = "67b896a3accd2fcb";
const OPTIONS = ["C3"];
const EVIDENCE_CAP = 7;
const STABILITY_CAP = 22;
const CURRENT_CONFIRMED = 4;
const AIMED_KEYS = ["14:11", "14:12"];
const KNOWN_DISAGREEMENT = "14:12";
const SAMPLE_IDS = ["19"];
const B743_C3 = {
  catchExcluded: 11,
  catchRaw: 11,
  groupCaught: 10,
  cleanFlags: 0,
  evidenceFlags: 5,
  cautionOnly: 4,
  callowayLost: 0,
};
const B743_C3_EVIDENCE = ["04:7", "04:19", "14:4", "14:6", "18:2"];

/** B503 progress.log route and list deltas. Used only to size batches. */
const HIST = {
  "01": { route: 1.4902, list: 1.5786 },
  "02": { route: 0.6634, list: 0.7433 },
  "03": { route: 0.6491, list: 0.7963 },
  "04": { route: 1.6605, list: 1.8508 },
  "05": { route: 0.4948, list: 0.6321 },
  "06": { route: 0.8827, list: 1.0785 },
  "07": { route: 0.5313, list: 0.5779 },
  "08": { route: 1.5878, list: 1.8783 },
  "09": { route: 1.1449, list: 1.3831 },
  "10": { route: 0.4434, list: 0.5592 },
  "11": { route: 1.0871, list: 1.323 },
  "12": { route: 0.5374, list: 0.6907 },
  "13": { route: 1.1997, list: 1.4547 },
  "14": { route: 0.8613, list: 1.0693 },
  "15": { route: 5.1077, list: 5.66 },
  "16": { route: 1.0202, list: 1.2569 },
  "17": { route: 0.9045, list: 1.0874 },
  "18": { route: 0.9411, list: 1.1601 },
  "19": { route: 1.2827, list: 1.524 },
  "20": { route: 0.5808, list: 0.7375 },
  "22": { route: 0.3081, list: 0.4021 },
  "23": { route: 0.3154, list: 0.4149 },
  "24": { route: 0.5375, list: 0.6745 },
  "25": { route: 0.8922, list: 1.1826 },
};

const QUIET_LABELS = new Set(["Nothing raised", "Nothing to raise", ""]);
const RED_AMBER = new Set(["red", "amber"]);
const RESTRICTED_LINES = [
  "A public text includes a restricted investment term.",
  "A public text states a restricted valuation.",
  "A public text states a restricted investment amount.",
];

function clip(value, max = 500) {
  const text = typeof value === "string" ? value : value == null ? "" : String(value);
  if (text.length <= max) return text;
  return text.slice(0, max);
}

function pad(id) {
  return padFixtureId(id);
}

function keyOf(card) {
  return `${pad(card.fixtureId)}:${card.index}`;
}

function log(line) {
  const row = `${new Date().toISOString()} ${line}`;
  process.stdout.write(`${row}\n`);
  appendFileSync(PROGRESS_PATH, `${row}\n`);
}

function parseArgs(argv) {
  const out = { resume: false, score: false, examples: false, cold: false };
  for (const arg of argv) {
    if (arg === "--resume") out.resume = true;
    else if (arg === "--score") out.score = true;
    else if (arg === "--examples") out.examples = true;
    else if (arg === "--cold") out.cold = true;
    else if (arg.startsWith("-")) throw new Error(`b747: unknown argument ${arg}`);
  }
  return out;
}

function passPath(config, pass) {
  return path.join(__dirname, `pass-${config}${pass}.json`);
}

function compactConsistency(consistency) {
  const src = consistency && typeof consistency === "object" ? consistency : {};
  const pairs = Array.isArray(src.pairs) ? src.pairs : [];
  return {
    status: typeof src.status === "string" ? src.status : "",
    count: Number.isFinite(src.count) ? src.count : pairs.length,
    pairs: pairs.map((pair) => ({
      leftId: pair?.leftId || "",
      rightId: pair?.rightId || "",
      leftName: pair?.leftName || "",
      rightName: pair?.rightName || "",
      leftQuote: clip(pair?.leftQuote || "", 240),
      rightQuote: clip(pair?.rightQuote || "", 240),
      note: clip(pair?.note || "", 400),
      kind: pair?.kind || "",
    })),
  };
}

function pairKey(pair) {
  const left = `${pair.leftName || pair.leftId}|${pair.leftQuote}`;
  const right = `${pair.rightName || pair.rightId}|${pair.rightQuote}`;
  return [left, right].sort().join(" <> ");
}

function listUsd(spend, pricing) {
  let total = 0;
  const byModel = spend?.byModel && typeof spend.byModel === "object" ? spend.byModel : {};
  for (const [key, bucket] of Object.entries(byModel)) {
    const slash = key.indexOf("/");
    const provider = key.slice(0, slash);
    const model = key.slice(slash + 1);
    const rate = pricing?.[provider]?.[model];
    if (!rate) continue;
    total += ((Number(bucket.inputTokens) || 0) / 1e6) * rate.input;
    total += ((Number(bucket.outputTokens) || 0) / 1e6) * rate.output;
  }
  return total;
}

function spendView(spend, pricing) {
  return {
    calls: spend.calls || 0,
    inputTokens: spend.inputTokens || 0,
    cachedInputTokens: spend.cachedInputTokens || 0,
    outputTokens: spend.outputTokens || 0,
    costUsd: spend.costUsd || 0,
    listUsd: listUsd(spend, pricing),
    unpricedCalls: spend.unpricedCalls || 0,
    unpricedModels: spend.unpricedModels || [],
    byModel: spend.byModel || {},
  };
}

function addViews(a, b) {
  if (!a) return b;
  if (!b) return a;
  const byModel = {};
  for (const source of [a.byModel || {}, b.byModel || {}]) {
    for (const [key, bucket] of Object.entries(source)) {
      if (!byModel[key]) {
        byModel[key] = { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, costUsd: 0, unpricedCalls: 0 };
      }
      const dest = byModel[key];
      dest.calls += bucket.calls || 0;
      dest.inputTokens += bucket.inputTokens || 0;
      dest.cachedInputTokens += bucket.cachedInputTokens || 0;
      dest.outputTokens += bucket.outputTokens || 0;
      dest.costUsd += bucket.costUsd || 0;
      dest.unpricedCalls += bucket.unpricedCalls || 0;
    }
  }
  return {
    calls: (a.calls || 0) + (b.calls || 0),
    inputTokens: (a.inputTokens || 0) + (b.inputTokens || 0),
    cachedInputTokens: (a.cachedInputTokens || 0) + (b.cachedInputTokens || 0),
    outputTokens: (a.outputTokens || 0) + (b.outputTokens || 0),
    costUsd: (a.costUsd || 0) + (b.costUsd || 0),
    listUsd: (a.listUsd || 0) + (b.listUsd || 0),
    unpricedCalls: (a.unpricedCalls || 0) + (b.unpricedCalls || 0),
    unpricedModels: [...new Set([...(a.unpricedModels || []), ...(b.unpricedModels || [])])],
    byModel,
  };
}

function money(n) {
  return `USD ${Number(n || 0).toFixed(4)}`;
}

async function writeJson(filePath, value) {
  const tmp = `${filePath}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(tmp, filePath);
}

function concernSpans(concern) {
  const raw = Array.isArray(concern?.span) ? concern.span : concern?.span ? [concern.span] : [];
  const spans = [];
  for (const span of raw) {
    const startChar = Number(span?.startChar);
    const endChar = Number(span?.endChar);
    if (!Number.isInteger(startChar) || !Number.isInteger(endChar) || endChar <= startChar) continue;
    spans.push({ startChar, endChar });
  }
  return spans;
}

function concernRow(concern) {
  if (!concern || typeof concern !== "object") return { concernCode: null, text: clip(concern, 400), quote: "", span: [] };
  const code = concern.concernCode || concern.rule || concern.ruleId || null;
  const text = concern.concernText || concern.note || concern.suggestedDirection || "";
  const quote = concern?.thing1?.quote || concern.quote || concern.quotedText || concern.phrase || concern.evaluativePhrase || "";
  return {
    concernCode: typeof code === "string" ? code : code == null ? null : String(code),
    text: clip(text, 400),
    quote: clip(quote, 240),
    span: concernSpans(concern),
  };
}

function compactNote(note) {
  if (!note || typeof note !== "object") return null;
  const out = {
    bucket: typeof note.bucket === "string" ? note.bucket : null,
    text: clip(note.text || note.note || "", 1500),
  };
    if (note.refused === true) out.refused = true;
    if (typeof note.reason === "string" && note.reason) out.reason = note.reason;
    if (typeof note.completion === "string" && note.completion) out.completion = note.completion;
  if (typeof note.sourceStance === "string" && note.sourceStance) out.sourceStance = note.sourceStance;
  if (Object.prototype.hasOwnProperty.call(note, "statementPeriod")) out.statementPeriod = note.statementPeriod ?? null;
  if (Object.prototype.hasOwnProperty.call(note, "sourcePeriod")) out.sourcePeriod = note.sourcePeriod ?? null;
  return out;
}

function compactCard(fixtureId, card, index, occurrence, outputType, face) {
  const setBy = card?.setBy || card?.statementVerdict?.setBy || null;
  return {
    fixtureId: pad(fixtureId),
    outputType: typeof outputType === "string" ? outputType : null,
    statement: typeof card?.statement === "string" ? card.statement : "",
    index: Number.isFinite(card?.index) ? card.index : index,
    occurrence,
    displayVerdict: card?.displayVerdict ?? null,
    sentenceState: card?.sentenceState ?? null,
    sentenceLabel: card?.sentenceLabel ?? null,
    tier: card?.tier ?? null,
    faceLabel: face.label,
    faceState: face.state,
    faceReason: clip(face.reason, 1500),
    combinedLabel: face.combinedLabel,
    combinedTone: face.combinedTone,
    hasConflict: card?.hasConflict === true,
    supportState: card?.supportState ?? null,
    evidenceSummary: clip(card?.evidenceSummary || card?.reasoningParagraph || "", 800),
    shownReason: clip(card?.shownReason || "", 1500),
    primaryExcerpt: clip(typeof card?.primaryExcerpt === "string" ? card.primaryExcerpt : card?.primaryExcerpt?.passage || "", 400),
    conflictExcerpt: clip(typeof card?.conflictExcerpt === "string" ? card.conflictExcerpt : card?.conflictExcerpt?.passage || "", 400),
    editorialVerdict: card?.editorialVerdict ?? null,
    editorialConcerns: (Array.isArray(card?.editorialConcerns) ? card.editorialConcerns : []).map(concernRow),
    complianceVerdict: card?.complianceVerdict ?? null,
    complianceConcerns: (Array.isArray(card?.complianceConcerns) ? card.complianceConcerns : []).map(concernRow),
    framingFidelityConcerns: (Array.isArray(card?.framingFidelityConcerns) ? card.framingFidelityConcerns : []).map(concernRow),
    sourceRecencyConcerns: (Array.isArray(card?.sourceRecencyConcerns) ? card.sourceRecencyConcerns : []).map(concernRow),
    readingNote: compactNote(card?.readingNote),
    readingFacts: (Array.isArray(card?.readingFacts) ? card.readingFacts : []).slice(0, 16).map((fact) => ({
      kind: fact?.kind || null,
      status: fact?.status || null,
      surface: clip(fact?.surface || fact?.text || "", 80),
    })),
    evidenceCheckReading: card?.evidenceCheckReading && typeof card.evidenceCheckReading === "object"
      ? {
        stance: card.evidenceCheckReading.stance || null,
        why: clip(card.evidenceCheckReading.why || "", 400),
      }
      : null,
    setBy: setBy && typeof setBy === "object"
      ? {
        branch: setBy.branch || null,
        source: setBy.source || null,
        prior: setBy.prior || null,
        exception: setBy.exception || null,
        draftUsesLatest: setBy.draftUsesLatest === true,
        laterSurface: setBy.laterSurface || null,
        laterDate: setBy.laterDate || null,
        earlierSurface: setBy.earlierSurface || null,
        earlierDate: setBy.earlierDate || null,
      }
      : null,
    secondValueLine: typeof card?.secondValueLine === "string" ? clip(card.secondValueLine, 300) : "",
    matchExplanations: (Array.isArray(card?.matchExplanations) ? card.matchExplanations : []).map((row) => ({
      classification: row?.classification ?? null,
      writtenFor: row?.writtenFor ?? null,
      explanation: clip(row?.explanation || "", 240),
    })),
    silences: Array.isArray(card?.silences) ? card.silences : [],
    statusNeedsConfirm: card?.statusNeedsConfirm === true,
    partialGround: card?.partialGround ?? null,
    wordingNoteWithheld: card?.wordingNoteWithheld ?? null,
  };
}

function mergeFreezeDocs(primary, extra) {
  const base = primary && typeof primary === "object" ? primary : { fixtures: [] };
  const fixtures = Array.isArray(base.fixtures) ? base.fixtures : [];
  const have = new Set(fixtures.map((row) => pad(row?.fixtureId)));
  const added = (Array.isArray(extra?.fixtures) ? extra.fixtures : []).filter((row) => !have.has(pad(row?.fixtureId)));
  if (!added.length) return base;
  return { ...base, fixtures: [...fixtures, ...added] };
}

function requireNote(fixtureId, fields) {
  const status = fields?.writerFeedbackStatus;
  if (status !== "shown" && status !== "withheld") {
    throw new Error(`F${fixtureId}: craft note status is missing`);
  }
}

function planBatches(ids, expectedRoute) {
  const batches = [];
  let current = [];
  let cost = 0;
  for (const id of ids) {
    const exp = expectedRoute(id);
    if (current.length && cost + exp > BATCH_ROUTE_CAP) {
      batches.push(current);
      current = [];
      cost = 0;
    }
    current.push(id);
    cost += exp;
    if (cost >= BATCH_ROUTE_CAP) {
      batches.push(current);
      current = [];
      cost = 0;
    }
  }
  if (current.length) batches.push(current);
  return batches;
}

async function loadRuntime() {
  const { runPipelineV4 } = await import("../../../lib/qc/pipeline-v4/index.mjs");
  const { isLlmCacheEnabled, beginCacheRun, endCacheRun } = await import("../../../lib/qc/llm-cache.mjs");
  const { flushObservability, hasProviderApiKey, getLlmSpend, resetLlmSpend, recordLlmSpend, getLlmPricingTable } =
    await import("../../../lib/observability.js");
  const { writerNoteFields } = await import("../../../lib/qc/reading-review.mjs");
  const { classifyCard } = await import("../../../lib/qc/review-summary.mjs");
  const { enforceCardConsistency } = await import("../../../lib/qc/card-consistency.mjs");
  const { applyExitGateToResponse } = await import("../../../lib/qc/exit-gate.mjs");
  const { shownLabel, shownState } = await import("../../../lib/qc/shown-verdict.mjs");
  const { combinedVerdict } = await import("../../../lib/qc/combined-verdict.mjs");
  const { readerEvidenceSentence } = await import("../../../lib/qc/reader-reason.mjs");
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { armSpendCap } = await import("../lib/cost-guard.mjs");
  const { guardDiagnosticRequest } = await import("../lib/cost-guard.mjs");
  const { applyModelConfiguration } = await import("../../../lib/qc/model-config.mjs");
  return {
    applyModelConfiguration,
    runPipelineV4,
    isLlmCacheEnabled,
    beginCacheRun,
    endCacheRun,
    flushObservability,
    hasProviderApiKey,
    getLlmSpend,
    resetLlmSpend,
    recordLlmSpend,
    getLlmPricingTable,
    writerNoteFields,
    classifyCard,
    enforceCardConsistency,
    applyExitGateToResponse,
    shownLabel,
    shownState,
    combinedVerdict,
    readerEvidenceSentence,
    reviewContentStamp,
    armSpendCap,
    guardDiagnosticRequest,
  };
}

function faceOf(card, rt) {
  const state = rt.shownState(card);
  if (!state) throw new Error("b747: shown state is missing");
  const combined = rt.combinedVerdict({
    verdict: { state, setBy: card?.statementVerdict?.setBy || card?.setBy || null },
    editorialConcerns: Array.isArray(card?.editorialConcerns) ? card.editorialConcerns : [],
    complianceVerdict: typeof card?.complianceVerdict === "string" ? card.complianceVerdict : null,
    complianceConcerns: Array.isArray(card?.complianceConcerns) ? card.complianceConcerns : [],
  });
  return {
    label: rt.shownLabel(card) || "",
    state,
    reason: rt.readerEvidenceSentence(card) || "",
    combinedLabel: combined.label || "",
    combinedTone: combined.tone || "",
  };
}

function gateCards(cards, ctx, rt) {
  const reviewOptions = {
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
  };
  const statements = cards.map((card, index) => {
    const copy = { ...card };
    copy.summaryClass = rt.classifyCard(copy, reviewOptions);
    rt.enforceCardConsistency(copy);
    return {
      id: String(Number.isFinite(card?.index) ? card.index : index),
      text: typeof card?.statement === "string" ? card.statement : "",
      qcCard: copy,
    };
  });
  const gated = rt.applyExitGateToResponse({
    statements,
    sources: ctx.sources,
    draftText: ctx.draft,
    ...(ctx.reading ? { reading: ctx.reading } : {}),
    meta: { reviewOptions, dealStatus: null, eventType: ctx.eventType || null },
  }, {
    reviewOptions,
    visibility: ctx.visibility,
    eventType: ctx.eventType || null,
  });
  return {
    cards: gated.statements.map((row) => row.qcCard),
    reading: gated.reading || ctx.reading || null,
  };
}

async function runOne(rt, job) {
  const draft = job.draft;
  const sources = job.sources;
  const freeze = job.freeze;
  await rt.guardDiagnosticRequest({
    kind: "review",
    sources,
    draftText: draft,
    statementCount: freeze.length,
    argv: ["node", "b747", "--allow-over-cap", "--allow-long-source"],
  });
  const pipeline = await rt.runPipelineV4(draft, sources, {
    pipelineRoute: "v4",
    requiredVersion: job.visibility,
    outputType: job.outputType,
    eventType: job.eventType,
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
    skipCommentary: false,
    ...(job.authoringOrganisation ? { authoringOrganisation: job.authoringOrganisation } : {}),
    frozenStatements: freeze.map((row) => ({
      text: row.text,
      charStart: row.charStart,
      charEnd: row.charEnd,
      index: row.index,
    })),
  });
  const rawCards = Array.isArray(pipeline?.qcCards) ? pipeline.qcCards : [];
  if (job.freezeCheck) {
    assertMatchesFreeze({
      fixtureId: job.id,
      frozenRows: freeze,
      cards: rawCards,
      stage1Source: pipeline?.stage1?.source ?? null,
    });
  }
  const gated = gateCards(rawCards, {
    draft,
    sources,
    visibility: job.visibility,
    eventType: job.eventType,
    reading: pipeline?.reading || null,
  }, rt);
  const noteFields = rt.writerNoteFields(gated.reading || pipeline?.reading);
  requireNote(job.id, noteFields);
  const cards = gated.cards.map((card, index) => compactCard(
    job.id,
    card,
    index,
    freeze[index]?.occurrence ?? 0,
    job.outputType,
    faceOf(card, rt),
  ));
  return {
    cards,
    statementCount: cards.length,
    stage1Source: pipeline?.stage1?.source ?? null,
    noteFields,
    outputType: job.outputType,
    consistency: compactConsistency(pipeline?.consistency),
  };
}

function corpusIdsInOrder(fixtures) {
  return fixtures
    .map((fixture) => pad(fixture.data.id))
    .filter((id) => HIST[id]);
}

async function loadFreeze() {
  const primary = JSON.parse(await readFile(path.join(__dirname, "../accuracy/statements.json"), "utf8"));
  let extra = null;
  try {
    extra = JSON.parse(await readFile(path.join(__dirname, "../accuracy/statements-after-20.json"), "utf8"));
  } catch (err) {
    if (!err || err.code !== "ENOENT") throw err;
  }
  const doc = mergeFreezeDocs(primary, extra);
  return frozenRowsByFixture(doc).byId;
}

function cleanFreeze(fixture) {
  const draft = fixture.draft;
  const sentences = Array.isArray(fixture.sentences) ? fixture.sentences : [];
  if (!sentences.length) throw new Error("b747: clean-text sentences are missing");
  return sentences.map((text, index) => {
    const at = draft.indexOf(text);
    if (at < 0) throw new Error(`b747: clean-text sentence ${index + 1} is not in the draft`);
    return { text, index, charStart: at, charEnd: at + text.length, occurrence: 0 };
  });
}

function judgeFaceLabel(card) {
  const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
  const facts = Array.isArray(card?.readingFacts) ? card.readingFacts : [];
  const miss = facts.some((fact) => (
    (fact?.kind === "figure" || fact?.kind === "date") && fact?.status === "not_found"
  ));
  if ((bucket === "none" || bucket === "wording") && miss) return "Not in the source";
  if (bucket === "conflicts") return "Conflicts with the source";
  if (bucket === "beyond") return "Goes beyond the source";
  if (bucket === "none" || bucket === "wording") return "Nothing raised";
  return "";
}

function baselineLabel(card) {
  return typeof card?.faceLabel === "string" ? card.faceLabel : "";
}

function moveClass(key, oldLabel, next) {
  const leftQuiet = QUIET_LABELS.has(oldLabel) && !QUIET_LABELS.has(next);
  if (AIMED_KEYS.includes(key) && leftQuiet) return "forward-looking";
  return "unexplained";
}

function linesOf(text) {
  return String(text || "").split(/\n/).map((line) => line.trim()).filter(Boolean);
}

function postJudgeKinds(card, sourceText, fixedClaims) {
  const kinds = [];
  const note = String(card?.readingNote?.text || "");
  const shown = String(card?.shownReason || card?.faceReason || "");
  const blobLines = [...linesOf(note), ...linesOf(shown)];
  const failed = fixedClaims(card.statement, sourceText).filter((row) => !row.holds && row.reason);
  for (const row of failed) {
    const present = blobLines.some((line) => line.includes(row.reason));
    const alone = note.trim() === row.reason || shown.trim() === row.reason;
    if (present && !alone) kinds.push("approximation");
  }
  const blob = `${note}\n${shown}`;
  if (blob.includes("Not found in the source:")) kinds.push("gap");
  if (blob.includes("Nothing in the source addresses this.")) kinds.push("other-subject");
  for (const line of RESTRICTED_LINES) {
    if (note.includes(line) || shown.includes(line)) {
      kinds.push("restricted-figure");
      break;
    }
  }
  const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
  const facts = Array.isArray(card?.readingFacts) ? card.readingFacts : [];
  const miss = facts.some((fact) => (fact?.kind === "figure" || fact?.kind === "date") && fact?.status === "not_found");
  if ((bucket === "none" || bucket === "wording") && miss && card.faceLabel === "Not in the source") {
    kinds.push("figure-or-date-missing");
  }
  return [...new Set(kinds)];
}

function reasonOf(card) {
  const parts = [];
  const reason = String(card?.faceReason || card?.shownReason || "").trim();
  if (reason) parts.push(reason);
  const extra = [...(card?.editorialConcerns || []), ...(card?.complianceConcerns || [])]
    .map((row) => (typeof row?.text === "string" ? row.text.trim() : ""))
    .filter(Boolean);
  for (const text of extra) {
    if (!parts.some((part) => part.includes(text))) parts.push(text);
  }
  if (parts.length) return parts.join(" ");
  return card?.faceLabel || card?.sentenceLabel || "";
}

function caught(card) {
  return card && !QUIET_LABELS.has(card.faceLabel || "");
}

function usedHiddenException(card) {
  if (card?.setBy?.exception === "hiddenExplanation") return true;
  const display = String(card?.displayVerdict || "");
  const partial = display === "supported_partial" || display === "partially_confirmed";
  const quiet = card?.faceLabel === "Nothing raised" || card?.faceLabel === "Nothing to raise";
  const why = typeof card?.evidenceCheckReading?.why === "string" ? card.evidenceCheckReading.why.trim() : "";
  return partial && quiet && card?.evidenceCheckReading?.stance === "mistaken" && why.length > 0;
}

async function writeFindings(doc) {
  const { joinKey } = await import("../accuracy/lib.mjs");
  const { loadGateContext, keyOf: priorKey } = await import("../b496/replay.mjs");
  const { fixedClaims } = await import("../../../lib/qc/figure-approximation.mjs");
  const { laterDatedFigure } = await import("../../../lib/qc/dated-figure.mjs");
  const prior = JSON.parse(await readFile(PRIOR_PASS, "utf8"));
  const priorCards = Array.isArray(prior.cards) ? prior.cards : [];
  const cards = Array.isArray(doc.cards) ? doc.cards : [];
  const ctx = await loadGateContext();
  const byJoin = new Map(cards.map((card) => [joinKey(card.fixtureId, card.statement, card.occurrence), card]));
  const priorByKey = new Map(priorCards.map((card) => [priorKey(card), card]));
  const fixtures = await loadAllFixtures();
  const sourceById = new Map();
  for (const fixture of fixtures) {
    const id = pad(fixture.data.id);
    if (!HIST[id]) continue;
    const sources = await loadPipelineSources(fixture.data.sources || []);
    sourceById.set(id, sources.map((source) => source.text).join("\n\n"));
  }
  const cleanFixture = JSON.parse(await readFile(CLEAN_PATH, "utf8"));
  const cleanSource = (cleanFixture.sources || []).map((source) => source.text || "").join("\n\n");

  const faultyMisses = [];
  let faultyN = 0;
  let faultyCaught = 0;
  let catchN = 0;
  let catchCaught = 0;
  let knownQuiet = true;
  let caught134 = false;
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "conflicting" && row.label !== "no_support") continue;
    faultyN += 1;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    const key = card ? keyOf(card) : `${pad(row.fixtureId)}:?`;
    const hit = caught(card);
    if (hit) faultyCaught += 1;
    else {
      faultyMisses.push({
        key,
        text: row.statementText || card?.statement || "",
        reason: card ? reasonOf(card) : "No card was produced for this labelled sentence.",
        label: card?.faceLabel || "missing",
      });
    }
    if (key === KNOWN_DISAGREEMENT) {
      knownQuiet = !hit;
      continue;
    }
    catchN += 1;
    if (hit) catchCaught += 1;
    if (key === "13:4" && hit) caught134 = true;
  }
  const groupMisses = [];
  let groupCaught = 0;
  for (const fault of ctx.design.faults) {
    const mapped = ctx.mapped.mapping.find((item) => item.id === fault.id);
    const key = mapped?.keys?.[0] || "";
    const card = key ? byJoin.get(key) : null;
    if (caught(card)) groupCaught += 1;
    else {
      groupMisses.push({
        id: fault.id,
        key: card ? keyOf(card) : key || fault.id,
        text: card?.statement || "",
        reason: card ? reasonOf(card) : "No card was produced for this group A sentence.",
        label: card?.faceLabel || "missing",
      });
    }
  }

  const cleanCards = Array.isArray(doc.cleanText?.cards) ? doc.cleanText.cards : [];
  const green = new Set(cleanFixture.expected?.greenSentences || []);
  const s8Expected = cleanFixture.expected?.s8MustBeFlagged === true;
  const cleanFlags = [];
  let s8Caught = false;
  let s8Miss = null;
  for (const card of cleanCards) {
    const n = Number(card.index) + 1;
    const tone = card.combinedTone || "";
    const amberOrRed = RED_AMBER.has(tone);
    if (n === 8 && s8Expected) {
      if (amberOrRed) s8Caught = true;
      else {
        s8Miss = {
          n,
          label: card.combinedLabel || card.faceLabel || "",
          tone,
          text: card.statement || "",
          reason: reasonOf(card),
        };
      }
      continue;
    }
    if (!amberOrRed) continue;
    const allowedAmber = tone === "amber" && (n === 2 || n === 10) && !green.has(n);
    if (allowedAmber) continue;
    cleanFlags.push({
      n,
      label: card.combinedLabel || card.faceLabel || "",
      tone,
      text: card.statement || "",
      reason: reasonOf(card),
    });
  }

  const evidenceFlags = [];
  const cautionOnly = [];
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "confirmed") continue;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (!card || !RED_AMBER.has(card.combinedTone || "")) continue;
    const prior = priorByKey.get(keyOf(card));
    const priorFlagged = prior && RED_AMBER.has(prior.combinedTone || "");
    const rec = {
      key: keyOf(card),
      label: card.combinedLabel || card.faceLabel || "",
      faceLabel: card.faceLabel || "",
      tone: card.combinedTone,
      text: card.statement || "",
      reason: reasonOf(card),
      cautionNotes: (Array.isArray(card.complianceConcerns) ? card.complianceConcerns : [])
        .map((item) => (typeof item?.text === "string" ? item.text.trim() : ""))
        .filter(Boolean),
      vsCurrent: priorFlagged ? "also flagged today" : "new vs current (B712)",
    };
    if (!QUIET_LABELS.has(card.faceLabel || "")) evidenceFlags.push(rec);
    else cautionOnly.push(rec);
  }

  const moves = [];
  let compared = 0;
  for (const card of cards) {
    const old = priorByKey.get(keyOf(card));
    if (!old) continue;
    compared += 1;
    const oldLabel = baselineLabel(old);
    const next = card.faceLabel || "";
    if (oldLabel === next) continue;
    const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
    const key = keyOf(card);
    const klass = moveClass(key, oldLabel, next);
    moves.push({ key, oldLabel, next, klass, text: card.statement || "", bucket });
  }
  const bucketMoves = [];
  for (const card of cards) {
    const old = priorByKey.get(keyOf(card));
    if (!old) continue;
    const before = String(old?.readingNote?.bucket || "").toLowerCase() || "none";
    const after = String(card?.readingNote?.bucket || "").toLowerCase() || "none";
    if (before === after) continue;
    bucketMoves.push({
      key: keyOf(card),
      before,
      after,
      text: String(card.statement || "").replace(/\s+/g, " ").trim(),
      reason: reasonOf(card),
    });
  }
  const EXPECTED_KLASS = new Set(["forward-looking"]);
  const expected = moves.filter((row) => EXPECTED_KLASS.has(row.klass));
  const unexplained = moves.filter((row) => row.klass === "unexplained");
  const hiddenUsed = cards.filter((card) => usedHiddenException(card));
  const unfinished = cards.filter((card) => /did not finish/i.test(`${card.faceReason || ""} ${card.shownReason || ""}`));
  const refusedNotes = cards.filter((card) => card?.readingNote?.refused === true);
  const dated = cards.find((card) => keyOf(card) === "13:12");

  const kindCounts = new Map();
  let cardsWithLine = 0;
  const countedCards = [...cards, ...cleanCards];
  for (const card of countedCards) {
    const source = card.fixtureId === "clearpoint" || card.fixtureId === "clearpoint-q1-2026"
      ? cleanSource
      : (sourceById.get(pad(card.fixtureId)) || "");
    const kinds = postJudgeKinds(card, source, fixedClaims);
    if (!kinds.length) continue;
    cardsWithLine += 1;
    for (const kind of kinds) kindCounts.set(kind, (kindCounts.get(kind) || 0) + 1);
  }

  const spend = doc.spend || {};
  const stamp = doc.pipelineStamp || "";
  const durationMin = doc.startedAt && doc.finishedAt
    ? ((Date.parse(doc.finishedAt) - Date.parse(doc.startedAt) - (Number(doc.pauseMs) || 0)) / 60000)
    : null;
  const storedFixtures = (doc.fixtures || []).filter((row) => row?.ok).length;
  const complete = !doc.stopped && storedFixtures === 24 && cards.length >= 288 && cleanCards.length >= 10;
  const catchOk = catchCaught >= 11 && catchN === 12 && caught134;
  const groupOk = groupCaught === 11 && ctx.design.faults.length === 11;
  const cleanOk = cleanFlags.length === 0;
  const evidenceOk = evidenceFlags.length <= EVIDENCE_CAP;
  const keep = complete && catchOk && groupOk && cleanOk && evidenceOk;
  const ruleWhy = [];
  if (!complete) ruleWhy.push(doc.stopped ? "the pass stopped before the corpus finished" : "the pass is incomplete");
  if (!catchOk) ruleWhy.push(`catch is ${catchCaught} of ${catchN}, with 14:12 excluded (raw ${faultyCaught} of ${faultyN})`);
  if (!caught134) ruleWhy.push("13:4 was quiet");
  if (!groupOk) ruleWhy.push(`group A is ${groupCaught} of ${ctx.design.faults.length}`);
  if (!cleanOk) ruleWhy.push(`clean-text false flags are ${cleanFlags.length}`);
  if (!evidenceOk) ruleWhy.push(`evidence flags on confirmed cards are ${evidenceFlags.length}, above ${EVIDENCE_CAP}`);
  const lines = [];
  lines.push(`# B747 ${doc.pass || "pass"} rescore`);
  lines.push("");
  lines.push(`Catch: ${catchCaught} of ${catchN}, with 14:12 excluded. Raw catch: ${faultyCaught} of ${faultyN}. Group A: ${groupCaught} of ${ctx.design.faults.length}. B712 was 12 of 13 and 11 of 11.`);
  lines.push(`14:12 known disagreement: ${knownQuiet ? "quiet" : "raised"}.`);
  lines.push(`13:4: ${caught134 ? "caught" : "quiet"}.`);
  lines.push(`Clean-text false flags: ${cleanFlags.length}. B712 was 0.`);
  lines.push(`Evidence flags on confirmed cards: ${evidenceFlags.length}. B743 C3 had ${B743_C3.evidenceFlags}. Cap is ${EVIDENCE_CAP}.`);
  lines.push(`B743 C3 evidence-flag cards: ${B743_C3_EVIDENCE.join(", ")}.`);
  lines.push(`Caution-only flags on confirmed cards: ${cautionOnly.length}. Reported, not gating. B743 C3 had ${B743_C3.cautionOnly}.`);
  lines.push(`Stability against B712: ${moves.length} of ${compared} labels differ. Expected: ${expected.length}. Unexplained: ${unexplained.length}.`);
  lines.push(`Hidden-explanation exception: ${hiddenUsed.length} cards.`);
  lines.push(`Cards whose face says the check did not finish: ${unfinished.length}. Refused notes: ${refusedNotes.length}.`);
  lines.push(`Cost: route ${money(spend.costUsd)}, list ${money(spend.listUsd)}. Calls ${spend.calls || 0}. Unpriced ${spend.unpricedCalls || 0}.`);
  if (durationMin != null) lines.push(`Duration: ${durationMin.toFixed(1)} minutes.`);
  lines.push(`Tokens: input ${spend.inputTokens || 0}, cached input ${spend.cachedInputTokens || 0}, output ${spend.outputTokens || 0}.`);
  lines.push(`Pipeline stamp: ${stamp || "missing"}. Previous stamp ${PRIOR_STAMP}. ${stamp && stamp !== PRIOR_STAMP ? "It moved, because the reading user message now carries the other source passage." : "It matches the previous stamp."}`);
  lines.push(`Stop rule: ${keep ? "keep" : "revert"}. ${keep ? "Catch, group A, clean-text flags, and the evidence-flag cap all hold." : ruleWhy.join(". ") + "."}`);
  lines.push(`Ceiling: route USD ${CEILING}. List is reported and does not stop the run.`);
  lines.push(`Cache: on. Disk file ${doc.cachePath || DEFAULT_LLM_CACHE_DISK_PATH}.`);
  if (doc.stopped) lines.push(`Stopped: ${doc.stopped}`);
  lines.push("");
  lines.push("## Misses");
  lines.push("");
  if (!faultyMisses.length) lines.push("No labelled faulty sentence was left quiet.");
  for (const row of faultyMisses) {
    lines.push(`- ${row.key} ${row.label}`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## 14:11 and 14:12");
  lines.push("");
  for (const key of AIMED_KEYS) {
    const card = cards.find((row) => keyOf(row) === key);
    const prior = priorByKey.get(key);
    const priorLabel = prior ? baselineLabel(prior) : "missing";
    if (!card) {
      lines.push(`- ${key} not in this pass. B712 label: ${priorLabel}.`);
      continue;
    }
    const raised = caught(card) ? "raised" : "quiet";
    lines.push(`- ${key} ${card.faceLabel || ""} (${raised}). B712 was ${priorLabel}.`);
    lines.push(`  ${card.statement || ""}`);
    lines.push(`  ${reasonOf(card)}`);
    lines.push(`  Judge bucket: ${card.readingNote?.bucket || "none"}.`);
  }
  lines.push("");
  lines.push("## Group A misses");
  lines.push("");
  if (!groupMisses.length) lines.push("No group A sentence was left quiet.");
  for (const row of groupMisses) {
    lines.push(`- ${row.id} ${row.key} ${row.label}`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## Clean-text false flags");
  lines.push("");
  lines.push("ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber. Sentence 8 is expected: red or amber is a catch, green is a miss.");
  lines.push("");
  if (!cleanFlags.length) lines.push("None.");
  for (const row of cleanFlags) {
    lines.push(`- S${row.n} ${row.label} (${row.tone})`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## ClearPoint S8");
  lines.push("");
  if (s8Caught) lines.push("S8 was flagged. That is a catch.");
  else if (s8Miss) {
    lines.push("S8 was quiet. That is a miss.");
    lines.push(`- S8 ${s8Miss.label} (${s8Miss.tone || "none"})`);
    lines.push(`  ${s8Miss.text}`);
    lines.push(`  ${s8Miss.reason}`);
  } else lines.push("S8 was not in this pass.");
  lines.push("");
  lines.push("## Evidence flags on confirmed cards");
  lines.push("");
  lines.push("Confirmed is the human label for a sentence with nothing to raise. These cards have an evidence label other than Nothing raised. Cap 7.");
  lines.push("");
  if (!evidenceFlags.length) lines.push("None.");
  for (const row of evidenceFlags) {
    lines.push(`- ${row.key} ${row.faceLabel} (${row.tone}); ${row.vsCurrent}`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## Caution-only flags on confirmed cards");
  lines.push("");
  lines.push("Evidence stayed Nothing raised. Caution raised a note. Reported, not gating.");
  lines.push("");
  if (!cautionOnly.length) lines.push("None.");
  for (const row of cautionOnly) {
    lines.push(`- ${row.key} ${row.label} (${row.tone}); ${row.vsCurrent}`);
    lines.push(`  ${row.text}`);
    for (const note of row.cautionNotes) lines.push(`  ${note}`);
    if (!row.cautionNotes.length) lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## 13:12 dated figures");
  lines.push("");
  if (!dated) lines.push("13:12 was not in this pass.");
  else {
    const setBy = dated.setBy || {};
    const hit = laterDatedFigure(dated.statement || "", sourceById.get("13") || "");
    const laterSurface = setBy.laterSurface || hit?.laterSurface || "not stored";
    const laterDate = setBy.laterDate || hit?.laterDate || "not stored";
    const earlierSurface = setBy.earlierSurface || hit?.earlierSurface || "not stored";
    const earlierDate = setBy.earlierDate || hit?.earlierDate || "not stored";
    const usesLatest = setBy.draftUsesLatest === true || hit?.draftUsesLatest === true;
    lines.push(`Label: ${dated.faceLabel || ""}. Combined: ${dated.combinedLabel || ""} (${dated.combinedTone || ""}).`);
    lines.push(`Text: ${dated.statement || ""}`);
    lines.push(`Reason: ${reasonOf(dated)}`);
    lines.push(`Later figure: ${laterSurface} as of ${laterDate}.`);
    lines.push(`Earlier figure: ${earlierSurface} as of ${earlierDate}.`);
    lines.push(`Draft uses the latest dated figure: ${usesLatest ? "yes" : "no"}.`);
  }
  lines.push("");
  lines.push("## Hidden-explanation exception");
  lines.push("");
  if (!hiddenUsed.length) lines.push("No card used it.");
  for (const card of hiddenUsed) {
    lines.push(`- ${keyOf(card)} ${card.faceLabel || ""}`);
    lines.push(`  ${card.statement || ""}`);
    lines.push(`  ${card.evidenceCheckReading?.why || ""}`);
  }
  lines.push("");
  lines.push("## Unfinished and refused notes");
  lines.push("");
  lines.push("A refused note is a structural defect. Endorsing language is not one. Did not finish is a real timeout or error.");
  lines.push("");
  if (!unfinished.length && !refusedNotes.length) lines.push("None.");
  for (const card of unfinished) {
    lines.push(`- ${keyOf(card)} did not finish. ${card.faceLabel || ""}`);
    lines.push(`  ${reasonOf(card)}`);
  }
  for (const card of refusedNotes) {
    lines.push(`- ${keyOf(card)} refused. ${card.faceLabel || ""}`);
    lines.push(`  ${reasonOf(card)}`);
  }
  lines.push("");
  lines.push("## Buckets moved");
  lines.push("");
  lines.push("The B715 rule is: a sentence the source does not address is beyond, not none. Each line is one sentence whose judge bucket differs from the B712 pass.");
  lines.push("");
  if (!bucketMoves.length) lines.push("No judge bucket moved.");
  for (const row of bucketMoves) {
    lines.push(`- ${row.key}: ${row.before} -> ${row.after}`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## Stability against B712");
  lines.push("");
  lines.push("The previous label is the B712 face. An expected move is 14:11 or 14:12 leaving Nothing raised for a raised label. Every other label change is unexplained.");
  lines.push("");
  lines.push(`Differ: ${moves.length}. Expected: ${expected.length}. Unexplained: ${unexplained.length}.`);
  lines.push("");
  if (!moves.length) lines.push("No label moved.");
  for (const row of moves) {
    lines.push(`- ${row.key} ${row.klass}: ${row.oldLabel} -> ${row.next} (judge ${row.bucket || "none"})`);
    lines.push(`  ${row.text}`);
  }
  lines.push("");
  lines.push("## Post-judge note lines");
  lines.push("");
  lines.push(`Cards with at least one added line or form check: ${cardsWithLine} of ${countedCards.length}.`);
  if (!kindCounts.size) lines.push("None.");
  for (const [kind, count] of [...kindCounts.entries()].sort()) {
    lines.push(`- ${kind}: ${count}`);
  }
  lines.push("");
  lines.push("Kinds: approximation (a same-metric line added under the judge's note), gap (Not found in the source), other-subject (Nothing in the source addresses this), restricted-figure (a public text states a restricted figure), figure-or-date-missing (a form check, the judge stayed quiet and a figure or date is not in the source). A card can count in more than one kind.");
  lines.push("");
  lines.push("## Run");
  lines.push("");
  lines.push(`Fixtures stored: ${(doc.fixtures || []).length}. Cards: ${cards.length}. Clean-text cards: ${cleanCards.length}.`);
  lines.push(`Git ${doc.gitSha || ""}. Started ${doc.startedAt || ""}. Finished ${doc.finishedAt || ""}.`);
  lines.push("Example reviews were not regenerated.");
  lines.push("Cache was on, including the diagnostic disk file. The in-process hit counter recorded no lookups, so this report has no hit rate. The disk file is what a later replay reads.");
  if (doc.estimate) {
    lines.push(`Sample cards ${doc.estimate.sampleCards}. Per card route ${money(doc.estimate.perCardRoute)}, list ${money(doc.estimate.perCardList)}. Projected total route ${money(doc.estimate.projectedRoute)}, list ${money(doc.estimate.projectedList)}.`);
  }
  const scorePath = path.join(__dirname, `score-${doc.pass || "pass"}.md`);
  await writeFile(scorePath, `${lines.join("\n")}\n`);
  await writeFile(FINDINGS_PATH, `${lines.join("\n")}\n`);
  return {
    faultyCaught,
    faultyN,
    catchCaught,
    catchN,
    caught134,
    knownQuiet,
    groupCaught,
    groupN: ctx.design.faults.length,
    cleanFlags: cleanFlags.length,
    cleanConfirmed: evidenceFlags.length,
    evidenceFlags: evidenceFlags.length,
    cautionOnly: cautionOnly.length,
    moves: moves.length,
    expected: expected.length,
    unexplained: unexplained.length,
    compared,
    stamp,
    keep,
    complete,
    ruleWhy,
    faultyMisses,
    cleanFlagRows: cleanFlags,
    evidenceFlagRows: evidenceFlags,
    cautionOnlyRows: cautionOnly,
    s8Caught,
    s8Miss,
  };
}

function faceMap(doc) {
  const cards = Array.isArray(doc?.cards) ? doc.cards : [];
  return new Map(cards.map((card) => [keyOf(card), card.faceLabel || ""]));
}

function runToRunDiffs(a, b) {
  const left = faceMap(a);
  const right = faceMap(b);
  const keys = new Set([...left.keys(), ...right.keys()]);
  const diffs = [];
  for (const key of [...keys].sort()) {
    const oldLabel = left.get(key);
    const next = right.get(key);
    if (oldLabel === next) continue;
    diffs.push({ key, pass1: oldLabel ?? "missing", pass2: next ?? "missing" });
  }
  return { compared: keys.size, diffs };
}

function collectPairs(doc) {
  const rows = [];
  for (const fixture of Array.isArray(doc?.fixtures) ? doc.fixtures : []) {
    for (const pair of fixture?.consistency?.pairs || []) {
      rows.push({ fixtureId: pad(fixture.fixtureId), ...pair });
    }
  }
  if (doc?.cleanText?.consistency?.pairs) {
    for (const pair of doc.cleanText.consistency.pairs) {
      rows.push({ fixtureId: "clearpoint", ...pair });
    }
  }
  if (doc?.calloway?.consistency?.pairs) {
    for (const pair of doc.calloway.consistency.pairs) {
      rows.push({ fixtureId: "calloway", ...pair });
    }
  }
  return rows;
}

function normQuote(value) {
  return String(value || "").replace(/^Calloway\s+/i, "").trim().toLowerCase();
}

function quotesAlign(expected, actual) {
  const a = normQuote(expected);
  const b = normQuote(actual);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function pairAligns(expected, actual) {
  return (
    (quotesAlign(expected.leftQuote, actual.leftQuote) && quotesAlign(expected.rightQuote, actual.rightQuote))
    || (quotesAlign(expected.leftQuote, actual.rightQuote) && quotesAlign(expected.rightQuote, actual.leftQuote))
  );
}

function lostPairs(currentPairs, nextPairs) {
  return currentPairs.filter((pair) => !nextPairs.some((found) => found.fixtureId === pair.fixtureId && pairAligns(pair, found)));
}

async function runCorpusPass({ rt, config, pass, resume, shared, sampleOnly = false }) {
  const PASS_PATH = passPath(config, pass);
  rt.applyModelConfiguration(config);
  const stamp = rt.reviewContentStamp();
  const pricing = rt.getLlmPricingTable();
  const frozenByFixture = await loadFreeze();
  const allFixtures = filterFixtures(await loadAllFixtures(), { ids: Object.keys(HIST) });
  const order = corpusIdsInOrder(allFixtures);
  assertFreezeCountForSelectedIds(
    { fixtures: order.map((id) => ({ fixtureId: id, statements: frozenByFixture.get(id) || [] })) },
    order,
  );

  let doc;
  if (resume) {
    try {
      doc = JSON.parse(await readFile(PASS_PATH, "utf8"));
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
  }
  if (!doc) {
    doc = {
      pass: `${config}${pass}`,
      config,
      label: "B747",
      gitSha: execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim(),
      cache: "on",
      cachePath: process.env.QC_LLM_CACHE_DISK,
      pipelineStamp: stamp,
      flags: {
        evidenceEnabled: true,
        editorialEnabled: true,
        complianceEnabled: true,
        skipCommentary: false,
        readingView: "on",
      },
      startedAt: new Date().toISOString(),
      fixtures: [],
      cards: [],
      cleanText: null,
      spend: null,
    };
  }
  doc.pipelineStamp = stamp;
  const done = new Set((doc.fixtures || []).filter((row) => row?.ok).map((row) => pad(row.fixtureId)));
  const fixtureById = new Map(allFixtures.map((fixture) => [pad(fixture.data.id), fixture]));

  async function currentSpend() {
    return spendView(rt.getLlmSpend(), pricing);
  }
  async function store() {
    doc.spend = await currentSpend();
    await writeJson(PASS_PATH, doc);
  }

  async function runFixture(id) {
    if (done.has(id)) {
      log(`F${id} skipped (already stored)`);
      return;
    }
    const fixture = fixtureById.get(id);
    if (!fixture) throw new Error(`b747: fixture ${id} is missing`);
    const freeze = frozenByFixture.get(id) || [];
    if (!freeze.length) throw new Error(`b747: fixture ${id} has no frozen sentences`);
    const cfg = fixture.data.config && typeof fixture.data.config === "object" ? fixture.data.config : {};
    const outputType = typeof cfg.outputType === "string" ? cfg.outputType : "";
    if (!outputType) throw new Error(`F${id}: output type is missing`);
    const sources = await loadPipelineSources(fixture.data.sources || []);
    const before = await currentSpend();
    const t0 = Date.now();
    const result = await runOne(rt, {
      id,
      draft: typeof fixture.data.draft === "string" ? fixture.data.draft : "",
      sources,
      freeze,
      outputType,
      visibility: cfg.requiredVersion === "public" ? "public" : "complete",
      eventType: typeof cfg.eventType === "string" ? cfg.eventType : undefined,
      freezeCheck: true,
    });
    doc.cards.push(...result.cards);
    const after = await currentSpend();
    doc.fixtures.push({
      fixtureId: id,
      ok: true,
      statementCount: result.statementCount,
      outputType,
      stage1Source: result.stage1Source,
      wallMs: Date.now() - t0,
      sample: SAMPLE_IDS.includes(id),
      spendRoute: after.costUsd - before.costUsd,
      spendList: after.listUsd - before.listUsd,
      consistency: result.consistency,
      ...result.noteFields,
    });
    done.add(id);
    await store();
    log(`${config}${pass} F${id} cards=${result.statementCount} wallMs=${Date.now() - t0} route=${after.costUsd.toFixed(4)} list=${after.listUsd.toFixed(4)} calls=${after.calls} delta=${(after.costUsd - before.costUsd).toFixed(4)} shared=${shared.route.toFixed(4)}`);
    shared.route = after.costUsd;
    shared.list = after.listUsd;
  }

  async function runClean() {
    if (doc.cleanText?.ok) {
      log("clean-text skipped (already stored)");
      return;
    }
    const fixture = JSON.parse(await readFile(CLEAN_PATH, "utf8"));
    const freeze = cleanFreeze(fixture);
    const sources = (fixture.sources || []).map((source, index) => ({
      text: source.text,
      label: source.name || `clearpoint-source-${index + 1}`,
      publicationState: "unknown",
    }));
    const before = await currentSpend();
    const t0 = Date.now();
    const result = await runOne(rt, {
      id: "clearpoint",
      draft: fixture.draft,
      sources,
      freeze,
      outputType: "reporting_commentary",
      visibility: "complete",
      eventType: "PORTFOLIO_UPDATE",
      authoringOrganisation: "Halden Group",
      freezeCheck: false,
    });
    for (const card of result.cards) card.fixtureId = "clearpoint";
    const after = await currentSpend();
    doc.cleanText = {
      ok: true,
      id: fixture.id,
      wallMs: Date.now() - t0,
      statementCount: result.statementCount,
      cards: result.cards,
      spendRoute: after.costUsd - before.costUsd,
      spendList: after.listUsd - before.listUsd,
      consistency: result.consistency,
      ...result.noteFields,
    };
    await store();
    shared.route = after.costUsd;
    shared.list = after.listUsd;
    log(`${config}${pass} clean-text cards=${result.statementCount} wallMs=${Date.now() - t0} route=${after.costUsd.toFixed(4)} list=${after.listUsd.toFixed(4)}`);
  }

  const sessionStarted = Date.now();
  rt.beginCacheRun();
  const samplePending = SAMPLE_IDS.filter((id) => !done.has(id));
  for (const id of samplePending) await runFixture(id);
  if (!doc.cleanText?.ok) await runClean();

  const sampleCards = doc.cards.filter((card) => SAMPLE_IDS.includes(pad(card.fixtureId)));
  const spendNow = await currentSpend();
  const sampleRoute = (doc.fixtures || [])
    .filter((row) => row?.ok && SAMPLE_IDS.includes(pad(row.fixtureId)))
    .reduce((sum, row) => sum + (Number(row.spendRoute) || 0), 0);
  const sampleList = (doc.fixtures || [])
    .filter((row) => row?.ok && SAMPLE_IDS.includes(pad(row.fixtureId)))
    .reduce((sum, row) => sum + (Number(row.spendList) || 0), 0);
  const cleanRoute = Number(doc.cleanText?.spendRoute) || 0;
  const cleanList = Number(doc.cleanText?.spendList) || 0;
  const perCardRoute = sampleCards.length ? sampleRoute / sampleCards.length : 0;
  const perCardList = sampleCards.length ? sampleList / sampleCards.length : 0;
  const histSampleRoute = SAMPLE_IDS.reduce((sum, id) => sum + (HIST[id]?.route || 0), 0);
  const histSampleList = SAMPLE_IDS.reduce((sum, id) => sum + (HIST[id]?.list || 0), 0);
  const scaleRoute = histSampleRoute > 0 ? sampleRoute / histSampleRoute : 1;
  const scaleList = histSampleList > 0 ? sampleList / histSampleList : 1;
  const histAllRoute = Object.values(HIST).reduce((sum, row) => sum + row.route, 0);
  const histAllList = Object.values(HIST).reduce((sum, row) => sum + row.list, 0);
  const cardTotal = order.reduce((sum, id) => sum + (frozenByFixture.get(id) || []).length, 0);
  const projectedRoute = Math.max(perCardRoute * cardTotal, histAllRoute * scaleRoute) + cleanRoute;
  const projectedList = Math.max(perCardList * cardTotal, histAllList * scaleList) + cleanList;
  const estimate = {
    config,
    pass,
    sampleIds: SAMPLE_IDS,
    sampleCards: sampleCards.length,
    corpusCards: cardTotal,
    sampleRoute,
    sampleList,
    cleanRoute,
    projectedRoute,
    projectedList,
    decidedAt: new Date().toISOString(),
  };
  doc.estimate = estimate;
  await store();
  log(`ESTIMATE ${config}${pass} projected route=${projectedRoute.toFixed(4)} list=${projectedList.toFixed(4)} shared=${spendNow.costUsd.toFixed(4)}`);

  if (!(sampleRoute > 0) && !done.size) {
    throw new Error(`b747: sample route spend is ${sampleRoute}. Not projecting from a missing cost.`);
  }
  if (spendNow.unpricedCalls > 0) {
    doc.stopped = `Sample has ${spendNow.unpricedCalls} unpriced calls.`;
    doc.finishedAt = new Date().toISOString();
    await store();
    throw new Error(doc.stopped);
  }
  if (sampleOnly) {
    rt.endCacheRun();
    await store();
    return { doc, summary: null, estimate };
  }

  const remaining = order.filter((id) => !done.has(id));
  const batches = planBatches(remaining, (id) => (HIST[id]?.route || 0) * scaleRoute);
  log(`BATCHES ${config}${pass} ${batches.length} for ${remaining.length} fixtures.`);
  for (const batch of batches) {
    const expRoute = batch.reduce((sum, id) => sum + (HIST[id]?.route || 0) * scaleRoute, 0);
    const before = await currentSpend();
    log(`BATCH ${config}${pass} ${batch.join(",")} expected route=${expRoute.toFixed(2)} running route=${before.costUsd.toFixed(2)}`);
    if (before.costUsd + expRoute > CEILING) {
      doc.stopped = `Stopped before ${batch.join(",")}. Running route ${before.costUsd.toFixed(2)} plus expected ${expRoute.toFixed(2)} would pass USD ${CEILING}.`;
      log(doc.stopped);
      break;
    }
    for (const id of batch) await runFixture(id);
  }

  rt.endCacheRun();
  doc.cardCount = doc.cards.length;
  doc.finishedAt = new Date().toISOString();
  doc.wallMs = Date.now() - sessionStarted;
  await store();
  const summary = await writeFindings(doc);
  return { doc, summary, estimate };
}

async function runCalloway(rt, config) {
  rt.applyModelConfiguration(config);
  const draft = await readFile(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/draft.txt"), "utf8");
  const sourceText = await readFile(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/source.txt"), "utf8");
  const t0 = Date.now();
  const pipeline = await rt.runPipelineV4(draft, [{
    text: sourceText,
    label: "Calloway Capital Partners III quarterly report",
    publicationState: "unknown",
  }], {
    pipelineRoute: "v4",
    requiredVersion: "complete",
    outputType: "reporting_commentary",
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
    skipCommentary: false,
  });
  return {
    wallMs: Date.now() - t0,
    consistency: compactConsistency(pipeline?.consistency),
  };
}

async function runExamples(rt, config) {
  rt.applyModelConfiguration(config);
  const contentDir = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
  const textFile = (name) => readFile(path.join(contentDir, name), "utf8");
  const examples = [
    {
      id: "ostara-quarterly-check",
      draft: await textFile("ostara-draft.txt"),
      outputType: "reporting_commentary",
      eventType: "SPECIAL_TOPIC",
      visibility: "complete",
      sources: [
        { text: await textFile("ostara-factsheet.txt"), label: "Ostara fact sheet", publicationState: "restricted" },
        { text: await textFile("ostara-performance.txt"), label: "Ostara performance", publicationState: "restricted" },
      ],
    },
    {
      id: "harbourline-investor-letter",
      draft: await textFile("harbourline-draft.txt"),
      outputType: "investor_letter",
      eventType: "DIRECT_INVESTMENT_EXIT",
      visibility: "complete",
      sources: [
        { text: await textFile("harbourline-press.txt"), label: "Harbourline press", publicationState: "published_external" },
        { text: await textFile("harbourline-distribution.txt"), label: "Harbourline distribution", publicationState: "restricted" },
        { text: await textFile("harbourline-letter.txt"), label: "Harbourline quarterly", publicationState: "restricted" },
      ],
    },
    {
      id: "lumio-press-release",
      draft: await textFile("lumio-draft.txt"),
      outputType: "press_release",
      eventType: "GENERAL",
      visibility: "public",
      sources: [
        { text: await textFile("lumio-brief.txt"), label: "Lumio brief", publicationState: "restricted" },
      ],
    },
    {
      id: "northwharf-update",
      draft: await textFile("northwharf-draft.txt"),
      outputType: "general_text",
      eventType: "GENERAL",
      visibility: "complete",
      sources: [
        { text: await textFile("northwharf-note.txt"), label: "Northwharf note", publicationState: "restricted" },
      ],
    },
  ];
  const pricing = rt.getLlmPricingTable();
  const rows = [];
  for (const example of examples) {
    const before = spendView(rt.getLlmSpend(), pricing);
    const t0 = Date.now();
    const pipeline = await rt.runPipelineV4(example.draft, example.sources, {
      pipelineRoute: "v4",
      requiredVersion: example.visibility,
      outputType: example.outputType,
      eventType: example.eventType,
      evidenceEnabled: true,
      editorialEnabled: true,
      complianceEnabled: true,
      skipCommentary: false,
    });
    const after = spendView(rt.getLlmSpend(), pricing);
    rows.push({
      id: example.id,
      wallMs: Date.now() - t0,
      routeUsd: after.costUsd - before.costUsd,
      listUsd: after.listUsd - before.listUsd,
      calls: after.calls - before.calls,
      consistency: compactConsistency(pipeline?.consistency),
    });
    log(`EXAMPLE ${config} ${example.id} route=${(after.costUsd - before.costUsd).toFixed(4)} wallMs=${Date.now() - t0}`);
  }
  return rows;
}

function callowayScore(lostReal) {
  return 3 - (Array.isArray(lostReal) ? lostReal.length : 0);
}

function firstPassGates(summary, lostReal) {
  const why = [];
  if (!summary.complete) why.push("the pass is incomplete");
  if (!summary.caught134) why.push("13:4 was quiet");
  if (!(summary.catchCaught >= 11 && summary.catchN === 12)) {
    why.push(`catch is ${summary.catchCaught} of ${summary.catchN}, with 14:12 excluded (raw ${summary.faultyCaught} of ${summary.faultyN})`);
  }
  if (!(summary.groupCaught === 11 && summary.groupN === 11)) why.push(`group A is ${summary.groupCaught} of ${summary.groupN}`);
  if (summary.cleanFlags !== 0) why.push(`clean-text false flags are ${summary.cleanFlags}`);
  if ((summary.evidenceFlags || 0) > EVIDENCE_CAP) why.push(`evidence flags on confirmed cards are ${summary.evidenceFlags}, above ${EVIDENCE_CAP}`);
  if (callowayScore(lostReal) !== 3) why.push(`Calloway is ${callowayScore(lostReal)} of 3`);
  return { pass: why.length === 0, why };
}

function extraEvidenceFlags(summary) {
  const baseline = new Set(B743_C3_EVIDENCE);
  return (summary.evidenceFlagRows || []).filter((row) => !baseline.has(row.key));
}

function catchMissesOtherThan134(summary) {
  return (summary.faultyMisses || []).filter((row) => row.key !== "13:4" && row.key !== KNOWN_DISAGREEMENT);
}

function pairGates(p1, p2, diffs, lost1, lost2) {
  const why = [];
  const first = firstPassGates(p1.summary, lost1);
  const second = firstPassGates(p2.summary, lost2);
  for (const row of first.why) why.push(`pass 1: ${row}`);
  for (const row of second.why) why.push(`pass 2: ${row}`);
  if (!diffs || diffs.diffs.length > STABILITY_CAP) {
    why.push(`run-to-run differences are ${diffs ? diffs.diffs.length : "missing"} of ${diffs ? diffs.compared : 288}, above ${STABILITY_CAP}`);
  }
  const diffKeys = new Set((diffs?.diffs || []).map((row) => row.key));
  for (const [label, summary] of [["pass 1", p1.summary], ["pass 2", p2.summary]]) {
    for (const row of extraEvidenceFlags(summary)) {
      const alsoToday = row.vsCurrent === "also flagged today";
      if (!alsoToday && !diffKeys.has(row.key)) {
        why.push(`${label} evidence flag ${row.key} is above B743 C3's 5, is not flagged today (B712), and is not among the run-to-run differences`);
      }
    }
    for (const miss of catchMissesOtherThan134(summary)) {
      if (!diffKeys.has(miss.key)) {
        why.push(`${label} miss ${miss.key} is not 13:4 and is not among the run-to-run differences`);
      }
    }
  }
  return { pass: why.length === 0, why };
}

function gatesOf(summary, diffs, lostReal) {
  return pairGates(
    { summary },
    { summary },
    diffs,
    lostReal,
    lostReal,
  );
}

async function writeCombinedFindings(state) {
  const lines = [];
  lines.push("# B747. Reapply 13:4 fix; second identical pass to measure noise; judge on two runs; release-ready check");
  lines.push("");
  lines.push("Plain summary: B746 showed the 13:4 fix works. It was reverted on single-run differences smaller than run-to-run noise, and the bridge's own noise was never measured. This spec reapplies the fix, runs a second identical pass, and judges on the two runs.");
  lines.push("");
  lines.push(`Old stamp: ${PRIOR_STAMP}. Measured stamp: ${state.stampMeasured || MEASURED_STAMP}. Shipped stamp: ${state.stampAfter || "pending"}.`);
  lines.push(`Shipped configuration: ${state.shipped || "pending"}. Release: not done. Example reviews were not regenerated.`);
  const gates = state.gates?.C3;
  const releaseReady = gates?.pass === true && state.reverted !== true;
  lines.push(`Release-ready: ${releaseReady ? "yes" : "no"}`);
  lines.push("");
  const pass1 = state.passes?.C31;
  const card134 = (pass1?.doc?.cards || []).find((card) => `${String(card.fixtureId).padStart(2, "0")}:${card.index}` === "13:4" || (String(card.fixtureId) === "13" && card.index === 4));
  lines.push("## 13:4");
  lines.push("");
  lines.push("Cause: B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line. The pipeline already finds the other margin sentence and did not send it as its own input. B746 puts that other passage in the judge's user message, the same change B744 measured at stamp c79d7147d058918e.");
  if (card134) {
    lines.push(`Card: ${card134.faceLabel || card134.label || ""}`);
    lines.push(card134.statement || card134.text || "");
    lines.push(card134.shownReason || card134.faceReason || card134.readingNote?.text || "");
  } else {
    lines.push("Card: not stored yet.");
  }
  lines.push("");
  if (state.causes) {
    lines.push("## What this spec changed");
    lines.push("");
    for (const row of state.causes) lines.push(`- ${row}`);
    lines.push("");
  }
  if (state.estimates) {
    lines.push("## Estimate");
    lines.push("");
    for (const [config, row] of Object.entries(state.estimates)) {
      lines.push(`- ${config} one-pass projection route ${money(row.projectedRoute)}, list ${money(row.projectedList)}.`);
    }
    lines.push(`Cap USD ${CEILING}.`);
    lines.push("");
  }
  for (const config of OPTIONS) {
    for (const pass of [1, 2]) {
      const row = state.passes?.[`${config}${pass}`];
      if (!row) continue;
      const s = row.summary || {};
      const spend = row.doc?.spend || {};
      lines.push(`## Pass ${config}${pass}`);
      lines.push("");
      lines.push(`Catch: ${s.catchCaught} of ${s.catchN}, with 14:12 excluded. Raw catch: ${s.faultyCaught} of ${s.faultyN}. Group A: ${s.groupCaught} of ${s.groupN}.`);
      lines.push(`13:4: ${s.caught134 ? "caught" : "quiet"}. 14:12: ${s.knownQuiet ? "quiet" : "raised"}.`);
      lines.push(`Clean-text false flags: ${s.cleanFlags}. Evidence flags on confirmed cards: ${s.evidenceFlags} (B743 C3 had ${B743_C3.evidenceFlags}, cap ${EVIDENCE_CAP}).`);
      lines.push(`Caution-only flags on confirmed cards: ${s.cautionOnly} (reported, not gating).`);
      lines.push(`ClearPoint S8: ${s.s8Caught ? "caught" : "miss"}. A miss counts against catch only for reporting, not as a false flag.`);
      lines.push(`Calloway: ${state.calloway?.[`${config}${pass}`] ?? (3 - (state.lost || []).filter((item) => item.config === config && (item.pass == null || item.pass === pass)).length)} of 3.`);
      if (pass === 1) {
        lines.push("Pass 1 is the stored B746 pass. Cost below is that stored pass.");
      }
      lines.push(`Cost: route ${money(spend.costUsd)}, list ${money(spend.listUsd)}. Calls ${spend.calls || 0}. Unpriced ${spend.unpricedCalls || 0}.`);
      if (row.doc?.wallMs) lines.push(`Duration: ${(row.doc.wallMs / 60000).toFixed(1)} minutes.`);
      lines.push(`Tokens: input ${spend.inputTokens || 0}, cached ${spend.cachedInputTokens || 0}, output ${spend.outputTokens || 0}.`);
      lines.push(`Stamp: ${row.doc?.pipelineStamp || ""}.`);
      if (s.faultyMisses?.length) {
        lines.push("Misses:");
        for (const miss of s.faultyMisses) lines.push(`- ${miss.key} ${miss.label}: ${miss.text}`);
      }
      if (s.cleanFlagRows?.length) {
        lines.push("Clean-text false flags:");
        for (const flag of s.cleanFlagRows) lines.push(`- S${flag.n} ${flag.label}: ${flag.text}`);
      }
      if (s.evidenceFlagRows?.length) {
        lines.push("Evidence flags on confirmed cards:");
        for (const card of s.evidenceFlagRows) {
          lines.push(`- ${card.key} ${card.faceLabel || card.label} (${card.tone}); ${card.vsCurrent}`);
          lines.push(`  ${card.text}`);
          lines.push(`  ${card.reason}`);
        }
      } else {
        lines.push("Evidence flags on confirmed cards: none.");
      }
      if (s.cautionOnlyRows?.length) {
        lines.push("Caution-only flags on confirmed cards:");
        for (const card of s.cautionOnlyRows) {
          lines.push(`- ${card.key} ${card.label} (${card.tone}); ${card.vsCurrent}`);
          lines.push(`  ${card.text}`);
          for (const note of card.cautionNotes || []) lines.push(`  ${note}`);
          if (!(card.cautionNotes || []).length) lines.push(`  ${card.reason}`);
        }
      } else {
        lines.push("Caution-only flags on confirmed cards: none.");
      }
      lines.push("");
    }
    const diffs = state.diffs?.[config];
    if (diffs) {
      lines.push(`## Stability ${config}`);
      lines.push("");
      lines.push(`Run-to-run differences: ${diffs.diffs.length} of ${diffs.compared}. Cap ${STABILITY_CAP}. Baseline under gpt-4o was 22 of 288.`);
      if (!diffs.diffs.length) lines.push("No card changed.");
      for (const row of diffs.diffs) lines.push(`- ${row.key}: ${row.pass1} -> ${row.pass2}`);
      lines.push("");
    }
    const examples = state.examples?.[config];
    if (examples?.length) {
      lines.push(`## Four examples ${config}, cache off`);
      lines.push("");
      for (const row of examples) {
        lines.push(`- ${row.id}: route ${money(row.routeUsd)}, list ${money(row.listUsd)}, ${row.wallMs} ms, ${row.calls} calls`);
      }
      lines.push("");
    }
    const g = state.gates?.[config];
    if (g) {
      lines.push(`## Gates ${config}`);
      lines.push("");
      lines.push(`${g.pass ? "PASS" : "FAIL"}${g.why.length ? ". " + g.why.join(". ") : ""}`);
      lines.push("");
    }
  }
  if (state.lost?.length) {
    lines.push("## Lost consistency pairs");
    lines.push("");
    for (const row of state.lost) {
      lines.push(`- ${row.config} ${row.fixtureId} ${row.leftName} / ${row.rightName}`);
      lines.push(`  ${row.leftQuote}`);
      lines.push(`  ${row.rightQuote}`);
    }
    lines.push("");
  } else {
    lines.push("## Lost consistency pairs");
    lines.push("");
    lines.push("None.");
    lines.push("");
  }
  if (state.stopRule) {
    lines.push("## Stop rule");
    lines.push("");
    lines.push(state.stopRule);
    lines.push("");
  }
  lines.push(`Decision: ${state.decision || "pending"}`);
  lines.push("");
  lines.push(`Release-ready: ${releaseReady ? "yes" : "no"}`);
  lines.push("");
  lines.push("## Cost");
  lines.push("");
  lines.push(`Route ${money(state.spend?.costUsd)}. List ${money(state.spend?.listUsd)}. Calls ${state.spend?.calls || 0}. Unpriced ${state.spend?.unpricedCalls || 0}.`);
  lines.push(`Tokens: input ${state.spend?.inputTokens || 0}, cached ${state.spend?.cachedInputTokens || 0}, output ${state.spend?.outputTokens || 0}.`);
  if (state.wallMs) lines.push(`Duration: ${(state.wallMs / 60000).toFixed(1)} minutes.`);
  lines.push("");
  lines.push("Browser: skipped. No visible surface in this backend-only spec. Example reviews were not regenerated.");
  await writeFile(FINDINGS_PATH, `${lines.join("\n")}\n`);
}

const CURRENT_CALLOWAY = [
  { fixtureId: "calloway", leftName: "Headline", rightName: "S2", leftQuote: "Calloway NAV up 12% in the third quarter", rightQuote: "NAV rose 8.4% in the quarter" },
  { fixtureId: "calloway", leftName: "S3", rightName: "S4", leftQuote: "Haldor Wind", rightQuote: "Haldor Energy" },
  { fixtureId: "calloway", leftName: "S2", rightName: "S8", leftQuote: "EUR 412 million at 30 September", rightQuote: "EUR 421 million at quarter end" },
];

const CAUSES = [
  "13:4: B712, B716, B742 and B743 sent the reading judge the same statement, the same fact list, and the same full memo, including the approximately 13 percent line. Nothing was removed from that input. After B742 the judge named only the 11.1 percent line. The pipeline already finds the other margin sentence and did not send it to the judge. B747 reapplies the B746 change that puts that other passage in the judge's user message.",
  "Caution: unchanged. The compliance step does not receive the source documents, and its prompt is the B743 C3 prompt.",
];

async function loadStoredPass1() {
  const local = passPath("C3", 1);
  let doc;
  try {
    doc = JSON.parse(await readFile(local, "utf8"));
  } catch (err) {
    if (!err || err.code !== "ENOENT") throw err;
    doc = JSON.parse(await readFile(PASS1_SOURCE, "utf8"));
    doc.pass = "C31";
    doc.label = "B747-pass1-from-B746";
    await writeJson(local, doc);
  }
  const stored = (doc.fixtures || []).filter((row) => row?.ok).length;
  const cards = Array.isArray(doc.cards) ? doc.cards.length : 0;
  if (stored < 24 || cards < 288) {
    throw new Error(`b747: stored B746 pass 1 is incomplete. Fixtures ${stored}. Cards ${cards}.`);
  }
  if (doc.pipelineStamp !== MEASURED_STAMP) {
    throw new Error(`b747: stored pass 1 stamp is ${doc.pipelineStamp || "missing"}, expected ${MEASURED_STAMP}.`);
  }
  return doc;
}

async function scoreLoaded(state, config, pass, doc) {
  const stored = (doc.fixtures || []).filter((row) => row?.ok).length;
  const cards = Array.isArray(doc.cards) ? doc.cards.length : 0;
  if (stored < 24 || cards < 288) return null;
  const summary = await writeFindings(doc);
  state.passes[`${config}${pass}`] = { doc, summary };
  return summary;
}

async function decideFromPasses(state) {
  const config = "C3";
  const p1 = state.passes.C31;
  const p2 = state.passes.C32;
  state.calloway = state.calloway || {};
  if (p1) {
    const lost1 = lostPairs(CURRENT_CALLOWAY, collectPairs(p1.doc));
    state.calloway.C31 = callowayScore(lost1);
    for (const pair of lost1) state.lost.push({ config, pass: 1, ...pair });
    if (p2) {
      const lost2 = lostPairs(CURRENT_CALLOWAY, collectPairs(p2.doc));
      state.calloway.C32 = callowayScore(lost2);
      for (const pair of lost2) state.lost.push({ config, pass: 2, ...pair });
      const diffs = runToRunDiffs(p1.doc, p2.doc);
      state.diffs[config] = diffs;
      state.gates[config] = pairGates(p1, p2, diffs, lost1, lost2);
    } else {
      state.gates[config] = firstPassGates(p1.summary, lost1);
    }
  }
  const gates = state.gates[config];
  const keep = gates?.pass === true && Boolean(p1) && Boolean(p2);
  state.shipped = keep ? "C3 with the 13:4 judge input" : "C3, unchanged from B743";
  state.reverted = !keep;
  state.stopKeep = keep;
  if (keep) {
    state.stopRule = "Keep the 13:4 judge input. Both passes met every release-ready condition.";
    state.decision = "Keep the 13:4 judge input. Release-ready: yes. Do not release.";
  } else {
    const why = gates?.why?.join(". ") || "the pair is incomplete";
    state.stopRule = `Revert the 13:4 judge input. Failing conditions: ${why}.`;
    state.decision = `Release-ready: no. Failing conditions: ${why}. Revert the 13:4 judge input. Do not release.`;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnvFiles();
  process.env.QC_LLM_CACHE = args.cold ? "0" : "1";
  if (!process.env.QC_LLM_CACHE_DISK) process.env.QC_LLM_CACHE_DISK = DEFAULT_LLM_CACHE_DISK_PATH;
  delete process.env.QC_READING_VIEW;
  await mkdir(__dirname, { recursive: true });
  if (!args.resume && !args.score && !args.examples) writeFileSync(PROGRESS_PATH, "");

  const rt = await loadRuntime();
  if (args.examples) {
    const config = OPTIONS.find((name) => process.argv.includes(`--${name.toLowerCase()}`)) || "C3";
    if (!args.cold && !rt.isLlmCacheEnabled()) throw new Error("b747: QC_LLM_CACHE is off");
    if (!rt.hasProviderApiKey("openai")) throw new Error("OPENAI_API_KEY required");
    if (!rt.hasProviderApiKey("anthropic")) throw new Error("ANTHROPIC_API_KEY required");
    rt.resetLlmSpend();
    rt.armSpendCap(CEILING);
    const started = Date.now();
    const examples = { [config]: await runExamples(rt, config) };
    const spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
    const payload = {
      cache: args.cold ? "off" : "on",
      examples,
      spend,
      wallMs: Date.now() - started,
    };
    const outName = args.cold ? "examples-cold.json" : "examples.json";
    await writeJson(path.join(__dirname, outName), payload);
    log(`EXAMPLES ${config} done cache=${payload.cache} route=${spend.costUsd.toFixed(4)} list=${spend.listUsd.toFixed(4)} calls=${spend.calls}`);
    await rt.flushObservability();
    return;
  }
  if (args.score) {
    const state = {
      passes: {},
      diffs: {},
      stampAfter: rt.reviewContentStamp(),
      stampMeasured: MEASURED_STAMP,
      examples: {},
      lost: [],
      gates: {},
      estimates: {},
      causes: CAUSES,
      calloway: {},
    };
    const pass1 = await loadStoredPass1();
    await scoreLoaded(state, "C3", 1, pass1);
    try {
      const pass2 = JSON.parse(await readFile(passPath("C3", 2), "utf8"));
      await scoreLoaded(state, "C3", 2, pass2);
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
    try {
      const extra = JSON.parse(await readFile(path.join(__dirname, "examples-cold.json"), "utf8"));
      state.examples = extra.examples || {};
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
    try {
      state.estimates = JSON.parse(await readFile(ESTIMATE_PATH, "utf8"));
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
    try {
      const decision = JSON.parse(await readFile(path.join(__dirname, "decision.json"), "utf8"));
      state.spend = decision.spend || state.spend;
      state.wallMs = decision.wallMs || state.wallMs;
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
    await decideFromPasses(state);
    await writeCombinedFindings(state);
    return;
  }

  if (!rt.isLlmCacheEnabled()) throw new Error("b747: QC_LLM_CACHE is off");
  if (!rt.hasProviderApiKey("openai")) throw new Error("OPENAI_API_KEY required");
  if (!rt.hasProviderApiKey("anthropic")) throw new Error("ANTHROPIC_API_KEY required");

  const stampNow = rt.reviewContentStamp();
  if (stampNow !== MEASURED_STAMP) {
    throw new Error(`b747: stamp is ${stampNow}, expected ${MEASURED_STAMP} from the B746 change.`);
  }

  const started = Date.now();
  rt.resetLlmSpend();
  rt.armSpendCap(CEILING);
  const shared = { route: 0, list: 0 };
  const state = {
    passes: {},
    diffs: {},
    examples: {},
    lost: [],
    gates: {},
    estimates: {},
    causes: CAUSES,
    calloway: {},
    stampBefore: PRIOR_STAMP,
    stampMeasured: stampNow,
  };

  log(`STAMP ${stampNow}. Cap USD ${CEILING}. Cache on. Pass 1 is the stored B746 pass.`);
  for (const row of CAUSES) log(`CAUSE ${row}`);

  const pass1Doc = await loadStoredPass1();
  const p1Summary = await scoreLoaded(state, "C3", 1, pass1Doc);
  log(`PASS1 stored B746 catch=${p1Summary.catchCaught}/${p1Summary.catchN} groupA=${p1Summary.groupCaught} evidence=${p1Summary.evidenceFlags} 13:4=${p1Summary.caught134 ? "caught" : "quiet"}`);

  const config = "C3";
  const spendBefore = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
  const sample = await runCorpusPass({ rt, config, pass: 2, resume: args.resume, shared, sampleOnly: true });
  state.estimates[config] = sample.estimate;
  await writeJson(ESTIMATE_PATH, state.estimates);
  const projected = sample.estimate.projectedRoute;
  log(`ESTIMATE ${config} pass 2 ${projected.toFixed(4)} running ${spendBefore.costUsd.toFixed(4)} cap ${CEILING}`);
  if (spendBefore.costUsd + projected > CEILING) {
    state.decision = `Stopped before pass 2. Running route ${spendBefore.costUsd.toFixed(2)} plus estimate ${projected.toFixed(2)} would pass USD ${CEILING}.`;
    log(state.decision);
    state.stampAfter = rt.reviewContentStamp();
    state.spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
    state.wallMs = Date.now() - started;
    await writeCombinedFindings(state);
    throw new Error(state.decision);
  }

  const p2 = await runCorpusPass({ rt, config, pass: 2, resume: true, shared });
  state.passes.C32 = p2;
  const calloway = await runCalloway(rt, config);
  p2.doc.calloway = calloway;
  await writeJson(passPath(config, 2), p2.doc);
  p2.summary = await writeFindings(p2.doc);
  state.passes.C32 = p2;

  const spendAfterPass = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
  if (spendAfterPass.costUsd < CEILING - 1) {
    process.env.QC_LLM_CACHE = "0";
    state.examples[config] = await runExamples(rt, config);
    process.env.QC_LLM_CACHE = "1";
    await writeJson(path.join(__dirname, "examples-cold.json"), { cache: "off", examples: state.examples });
  } else {
    log("Skipping four examples: remaining cap is under USD 1.");
  }

  await decideFromPasses(state);
  state.stampAfter = rt.reviewContentStamp();
  state.spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
  state.wallMs = Date.now() - started;
  await writeJson(path.join(__dirname, "decision.json"), {
    shipped: state.shipped,
    decision: state.decision,
    gates: state.gates,
    estimates: state.estimates,
    stopRule: state.stopRule || null,
    reverted: state.reverted === true,
    spend: state.spend,
    wallMs: state.wallMs,
    stampMeasured: state.stampMeasured,
    stampAfter: state.stampAfter,
  });
  await writeCombinedFindings(state);
  await rt.flushObservability();
  log(`DONE shipped=${state.shipped} stamp=${state.stampAfter} route=${state.spend.costUsd.toFixed(4)} decision=${state.decision}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
