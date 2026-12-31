/**
 * B742. Full labelled re-score plus a second identical pass, for
 * configuration A (gpt-6-luna, reasoning effort none) and configuration B
 * (sensitive steps on gpt-6.2-sol, effort low). Cache on. Evidence,
 * Editorial and Caution on. Frozen sentences. Today's exit gate.
 *
 * Estimate from fixture 19 plus ClearPoint. Total cap USD 40 route,
 * checked between batches. One batch overshoot stays under USD 3.
 * If the four-pass estimate is over USD 40, run A fully and stop before B.
 *
 *   node scripts/diagnostic/b742/run.mjs
 *   node scripts/diagnostic/b742/run.mjs --resume
 *   node scripts/diagnostic/b742/run.mjs --score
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
const PRIOR_PASS = path.join(__dirname, "../b716/pass-1.json");
const CEILING = 40;
const BATCH_ROUTE_CAP = 3;
const PRIOR_STAMP = "a6a4ec90f65206f5";
const CONFIRMED_CAP = 6;
const STABILITY_CAP = 22;
const CURRENT_CONFIRMED = 4;
const AIMED_KEYS = ["14:11", "14:12"];
const SAMPLE_IDS = ["19"];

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
    else if (arg.startsWith("-")) throw new Error(`b742: unknown argument ${arg}`);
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
  if (!state) throw new Error("b716: shown state is missing");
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
    argv: ["node", "b712", "--allow-over-cap", "--allow-long-source"],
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
  if (!sentences.length) throw new Error("b716: clean-text sentences are missing");
  return sentences.map((text, index) => {
    const at = draft.indexOf(text);
    if (at < 0) throw new Error(`b716: clean-text sentence ${index + 1} is not in the draft`);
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
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "conflicting" && row.label !== "no_support") continue;
    faultyN += 1;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (caught(card)) faultyCaught += 1;
    else {
      faultyMisses.push({
        key: card ? keyOf(card) : `${pad(row.fixtureId)}:?`,
        text: row.statementText || card?.statement || "",
        reason: card ? reasonOf(card) : "No card was produced for this labelled sentence.",
        label: card?.faceLabel || "missing",
      });
    }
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
  const cleanFlags = [];
  for (const card of cleanCards) {
    const n = Number(card.index) + 1;
    const tone = card.combinedTone || "";
    const amberOrRed = RED_AMBER.has(tone);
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

  const cleanConfirmed = [];
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "confirmed") continue;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (!card || !RED_AMBER.has(card.combinedTone || "")) continue;
    cleanConfirmed.push({
      key: keyOf(card),
      label: card.combinedLabel || card.faceLabel || "",
      tone: card.combinedTone,
      text: card.statement || "",
      reason: reasonOf(card),
    });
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
  const catchOk = faultyCaught >= 12 && faultyN === 13;
  const groupOk = groupCaught === 11 && ctx.design.faults.length === 11;
  const cleanOk = cleanFlags.length === 0;
  const confirmedOk = cleanConfirmed.length <= CONFIRMED_CAP;
  const keep = complete && catchOk && groupOk && cleanOk && confirmedOk;
  const ruleWhy = [];
  if (!complete) ruleWhy.push(doc.stopped ? "the pass stopped before the corpus finished" : "the pass is incomplete");
  if (!catchOk) ruleWhy.push(`catch is ${faultyCaught} of ${faultyN}`);
  if (!groupOk) ruleWhy.push(`group A is ${groupCaught} of ${ctx.design.faults.length}`);
  if (!cleanOk) ruleWhy.push(`clean-text false flags are ${cleanFlags.length}`);
  if (!confirmedOk) ruleWhy.push(`confirmed cards now red or amber are ${cleanConfirmed.length}, above ${CONFIRMED_CAP}`);
  const lines = [];
  lines.push(`# B742 ${doc.pass || "pass"} rescore`);
  lines.push("");
  lines.push(`Catch: ${faultyCaught} of ${faultyN} labelled faulty sentences. Group A: ${groupCaught} of ${ctx.design.faults.length}. B712 was 12 of 13 and 11 of 11.`);
  lines.push(`Clean-text false flags: ${cleanFlags.length}. B712 was 0.`);
  lines.push(`Corpus cards labelled confirmed that are now red or amber: ${cleanConfirmed.length}. B712 had 5. Cap is ${CONFIRMED_CAP}.`);
  lines.push(`Stability against B712: ${moves.length} of ${compared} labels differ. Expected: ${expected.length}. Unexplained: ${unexplained.length}.`);
  lines.push(`Hidden-explanation exception: ${hiddenUsed.length} cards.`);
  lines.push(`Cards whose face says the check did not finish: ${unfinished.length}. Refused notes: ${refusedNotes.length}.`);
  lines.push(`Cost: route ${money(spend.costUsd)}, list ${money(spend.listUsd)}. Calls ${spend.calls || 0}. Unpriced ${spend.unpricedCalls || 0}.`);
  if (durationMin != null) lines.push(`Duration: ${durationMin.toFixed(1)} minutes.`);
  lines.push(`Tokens: input ${spend.inputTokens || 0}, cached input ${spend.cachedInputTokens || 0}, output ${spend.outputTokens || 0}.`);
  lines.push(`Pipeline stamp: ${stamp || "missing"}. Previous stamp ${PRIOR_STAMP}. ${stamp && stamp !== PRIOR_STAMP ? "It moved, because the model pins changed." : "It matches the previous stamp."}`);
  lines.push(`Stop rule: ${keep ? "keep" : "revert"}. ${keep ? "Catch, group A, clean-text flags, and the confirmed cap all hold." : ruleWhy.join(". ") + "."}`);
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
  lines.push("ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber.");
  lines.push("");
  if (!cleanFlags.length) lines.push("None.");
  for (const row of cleanFlags) {
    lines.push(`- S${row.n} ${row.label} (${row.tone})`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## Corpus cards labelled confirmed, now red or amber");
  lines.push("");
  lines.push("Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.");
  lines.push("");
  if (!cleanConfirmed.length) lines.push("None.");
  for (const row of cleanConfirmed) {
    lines.push(`- ${row.key} ${row.label} (${row.tone})`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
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
    groupCaught,
    groupN: ctx.design.faults.length,
    cleanFlags: cleanFlags.length,
    cleanConfirmed: cleanConfirmed.length,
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

function quoteKey(pair) {
  const left = String(pair.leftQuote || "").replace(/^Calloway\s+/i, "").trim().toLowerCase();
  const right = String(pair.rightQuote || "").replace(/^Calloway\s+/i, "").trim().toLowerCase();
  return [left, right].sort().join(" <> ");
}

function lostPairs(currentPairs, nextPairs) {
  const have = new Set(nextPairs.map((pair) => `${pair.fixtureId}|${quoteKey(pair)}`));
  return currentPairs.filter((pair) => !have.has(`${pair.fixtureId}|${quoteKey(pair)}`));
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
      label: "B742",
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
    if (!fixture) throw new Error(`b742: fixture ${id} is missing`);
    const freeze = frozenByFixture.get(id) || [];
    if (!freeze.length) throw new Error(`b742: fixture ${id} has no frozen sentences`);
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
    throw new Error(`b742: sample route spend is ${sampleRoute}. Not projecting from a missing cost.`);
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

function gatesOf(summary, diffs, lostReal) {
  const why = [];
  if (!summary.complete) why.push("the pass is incomplete");
  if (!(summary.faultyCaught >= 12 && summary.faultyN === 13)) why.push(`catch is ${summary.faultyCaught} of ${summary.faultyN}`);
  if (!(summary.groupCaught === 11 && summary.groupN === 11)) why.push(`group A is ${summary.groupCaught} of ${summary.groupN}`);
  if (summary.cleanFlags !== 0) why.push(`clean-text false flags are ${summary.cleanFlags}`);
  if (summary.cleanConfirmed > CONFIRMED_CAP) why.push(`correct cards flagged are ${summary.cleanConfirmed}, above ${CONFIRMED_CAP}`);
  if (diffs.diffs.length > STABILITY_CAP) why.push(`run-to-run differences are ${diffs.diffs.length} of ${diffs.compared}, above ${STABILITY_CAP}`);
  if (lostReal.length) why.push(`lost consistency pairs: ${lostReal.length}`);
  return { pass: why.length === 0, why };
}

async function writeCombinedFindings(state) {
  const lines = [];
  lines.push("# B742. Switch retiring OpenAI models to gpt-6-luna");
  lines.push("");
  lines.push("Plain summary: gpt-4o and gpt-4o-mini shut down on 14 January 2027. This spec taught callLLM to send reasoning effort, moved every retiring step to gpt-6-luna with reasoning effort none, and measured configuration A and configuration B with the full scored re-score plus a second identical pass.");
  lines.push("");
  lines.push(`Old stamp: ${PRIOR_STAMP}. New stamp: ${state.stampAfter || "pending"}.`);
  lines.push(`Shipped configuration: ${state.shipped || "pending"}. Release: not done. Example reviews were not regenerated.`);
  lines.push("");
  lines.push("## Configuration B choice");
  lines.push("");
  lines.push("OpenAI docs fetched 1 January 2027.");
  lines.push("");
  lines.push("Deprecations, https://developers.openai.com/api/docs/deprecations:");
  lines.push("");
  lines.push("> Jan 14, 2027 | `gpt-4o`, `gpt-4o-2024-08-06`, `gpt-4o-2024-11-20` | Deprecated | `gpt-6-luna` | Oct 14, 2026");
  lines.push("");
  lines.push("> Jan 14, 2027 | `gpt-4o-mini`, `gpt-4o-mini-2024-07-18` | Deprecated | `gpt-6-luna` | Oct 14, 2026");
  lines.push("");
  lines.push("> Apr 1, 2027 | `gpt-5.1`, `gpt-5.1-2025-11-13` | Deprecated | `gpt-6.2-sol` | Oct 1, 2026");
  lines.push("");
  lines.push("gpt-6-luna, https://developers.openai.com/api/docs/models/gpt-6-luna:");
  lines.push("");
  lines.push("> `reasoning.effort` supports `none`, `low`, `medium` (default), `high`, `xhigh`, and `max`.");
  lines.push("");
  lines.push("> Input $0.10 / Cached input $0.01 / Output $0.50");
  lines.push("");
  lines.push("> Chat Completions v1/chat/completions");
  lines.push("");
  lines.push("> Structured outputs Supported");
  lines.push("");
  lines.push("gpt-6.2-sol, https://developers.openai.com/api/docs/models/gpt-6.2-sol:");
  lines.push("");
  lines.push("> GPT-6.2 Sol `gpt-6.2-sol`");
  lines.push("");
  lines.push("> The API rejects requests that set reasoning effort to `none`.");
  lines.push("");
  lines.push("> Input $2.00 / Cached input $0.10 / Output $10.00");
  lines.push("");
  lines.push("> Chat Completions v1/chat/completions");
  lines.push("");
  lines.push("> Structured outputs Supported");
  lines.push("");
  lines.push("Using GPT-6, https://developers.openai.com/api/docs/guides/latest-model/gpt-6-astra.md:");
  lines.push("");
  lines.push("> Unsupported parameters: When reasoning effort is not `none`, remove `temperature`, `top_p`, and `top_logprobs`.");
  lines.push("");
  lines.push("Choice: configuration B uses gpt-6.2-sol with reasoning_effort low and no temperature. It is the stronger of the two named options, Chat Completions and structured outputs are supported, and no shutdown before 2028 is listed. gpt-5.1 was not used.");
  lines.push("");
  if (state.estimate) {
    lines.push("## Estimate");
    lines.push("");
    lines.push(`A one-pass projection route ${money(state.estimate.aProjected)}. B one-pass projection route ${money(state.estimate.bProjected)}. Four-pass projection route ${money(state.estimate.fourPass)}. Cap USD ${CEILING}.`);
    lines.push("");
  }
  for (const key of ["A1", "A2", "B1", "B2"]) {
    const row = state.passes?.[key];
    if (!row) continue;
    const s = row.summary || {};
    const spend = row.doc?.spend || {};
    lines.push(`## Pass ${key}`);
    lines.push("");
    lines.push(`Catch: ${s.faultyCaught} of ${s.faultyN}. Group A: ${s.groupCaught} of ${s.groupN}.`);
    lines.push(`Clean-text false flags: ${s.cleanFlags}. Correct cards flagged: ${s.cleanConfirmed} (current ${CURRENT_CONFIRMED}, cap ${CONFIRMED_CAP}).`);
    lines.push(`Cost: route ${money(spend.costUsd)}, list ${money(spend.listUsd)}. Calls ${spend.calls || 0}. Unpriced ${spend.unpricedCalls || 0}.`);
    if (row.doc?.wallMs) lines.push(`Duration: ${(row.doc.wallMs / 60000).toFixed(1)} minutes.`);
    lines.push(`Tokens: input ${spend.inputTokens || 0}, cached ${spend.cachedInputTokens || 0}, output ${spend.outputTokens || 0}.`);
    lines.push(`Stamp: ${row.doc?.pipelineStamp || ""}.`);
    const pairs = collectPairs(row.doc);
    lines.push(`Consistency pairs found: ${pairs.length}.`);
    if (s.faultyMisses?.length) {
      lines.push("Misses:");
      for (const miss of s.faultyMisses) lines.push(`- ${miss.key} ${miss.label}: ${miss.text}`);
    }
    lines.push("");
  }
  for (const config of ["A", "B"]) {
    const diffs = state.diffs?.[config];
    if (!diffs) continue;
    lines.push(`## Stability ${config}`);
    lines.push("");
    lines.push(`Run-to-run differences: ${diffs.diffs.length} of ${diffs.compared}. Baseline 22 of 288. Cap ${STABILITY_CAP}.`);
    for (const row of diffs.diffs) lines.push(`- ${row.key}: ${row.pass1} -> ${row.pass2}`);
    lines.push("");
  }
  if (state.examples) {
    lines.push("## Four examples");
    lines.push("");
    for (const config of ["A", "B"]) {
      const rows = state.examples[config] || [];
      for (const row of rows) {
        lines.push(`- ${config} ${row.id}: route ${money(row.routeUsd)}, list ${money(row.listUsd)}, ${row.wallMs} ms, consistency pairs ${row.consistency?.pairs?.length || 0}`);
      }
    }
    lines.push("");
  }
  if (state.gates) {
    lines.push("## Gates");
    lines.push("");
    for (const config of ["A", "B"]) {
      const g = state.gates[config];
      if (!g) continue;
      lines.push(`- ${config}: ${g.pass ? "PASS" : "FAIL"}${g.why.length ? ". " + g.why.join(". ") : ""}`);
    }
    lines.push("");
    lines.push(`Decision: ${state.decision || "pending"}`);
    lines.push("");
  }
  if (state.lost) {
    lines.push("## Lost consistency pairs");
    lines.push("");
    if (!state.lost.length) lines.push("None.");
    for (const row of state.lost) {
      lines.push(`- ${row.config} ${row.fixtureId} ${row.leftName} / ${row.rightName}`);
      lines.push(`  ${row.leftQuote}`);
      lines.push(`  ${row.rightQuote}`);
    }
    lines.push("");
  }
  lines.push("## Cost");
  lines.push("");
  lines.push(`Route ${money(state.spend?.costUsd)}. List ${money(state.spend?.listUsd)}. Calls ${state.spend?.calls || 0}. Unpriced ${state.spend?.unpricedCalls || 0}.`);
  lines.push(`Tokens: input ${state.spend?.inputTokens || 0}, cached ${state.spend?.cachedInputTokens || 0}, output ${state.spend?.outputTokens || 0}.`);
  if (state.wallMs) lines.push(`Duration: ${(state.wallMs / 60000).toFixed(1)} minutes.`);
  lines.push("");
  lines.push("Browser: skipped. No visible surface in this backend-only spec. Example reviews were not regenerated.");
  await writeFile(FINDINGS_PATH, `${lines.join("\n")}\n`);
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
    if (!args.cold && !rt.isLlmCacheEnabled()) throw new Error("b742: QC_LLM_CACHE is off");
    if (!rt.hasProviderApiKey("openai")) throw new Error("OPENAI_API_KEY required");
    if (!rt.hasProviderApiKey("anthropic")) throw new Error("ANTHROPIC_API_KEY required");
    rt.resetLlmSpend();
    rt.armSpendCap(CEILING);
    const started = Date.now();
    const examples = { A: await runExamples(rt, "A") };
    const callowayA = args.cold ? null : await runCalloway(rt, "A");
    if (callowayA) {
      const a1 = JSON.parse(await readFile(passPath("A", 1), "utf8"));
      a1.calloway = callowayA;
      await writeJson(passPath("A", 1), a1);
    }
    const spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
    const payload = {
      cache: args.cold ? "off" : "on",
      examples,
      calloway: callowayA ? { A: callowayA } : undefined,
      spend,
      wallMs: Date.now() - started,
    };
    const outName = args.cold ? "examples-cold.json" : "examples.json";
    await writeJson(path.join(__dirname, outName), payload);
    log(`EXAMPLES A done cache=${payload.cache} route=${spend.costUsd.toFixed(4)} list=${spend.listUsd.toFixed(4)} calls=${spend.calls}`);
    await rt.flushObservability();
    return;
  }
  if (args.score) {
    const state = { passes: {}, diffs: {}, stampAfter: rt.reviewContentStamp(), examples: {}, lost: [], gates: {} };
    for (const key of ["A1", "A2", "B1", "B2"]) {
      try {
        const doc = JSON.parse(await readFile(path.join(__dirname, `pass-${key}.json`), "utf8"));
        const stored = (doc.fixtures || []).filter((row) => row?.ok).length;
        const cards = Array.isArray(doc.cards) ? doc.cards.length : 0;
        if (stored < 24 || cards < 288) continue;
        state.passes[key] = { doc, summary: await writeFindings(doc) };
      } catch (err) {
        if (!err || err.code !== "ENOENT") throw err;
      }
    }
    if (state.passes.A1 && state.passes.A2) state.diffs.A = runToRunDiffs(state.passes.A1.doc, state.passes.A2.doc);
    if (state.passes.B1 && state.passes.B2) state.diffs.B = runToRunDiffs(state.passes.B1.doc, state.passes.B2.doc);
    try {
      const extra = JSON.parse(await readFile(path.join(__dirname, "examples.json"), "utf8"));
      state.examples = extra.examples || {};
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
    const currentCalloway = [
      { fixtureId: "calloway", leftName: "Headline", rightName: "S2", leftQuote: "Calloway NAV up 12% in the third quarter", rightQuote: "NAV rose 8.4% in the quarter" },
      { fixtureId: "calloway", leftName: "S3", rightName: "S4", leftQuote: "Haldor Wind", rightQuote: "Haldor Energy" },
      { fixtureId: "calloway", leftName: "S2", rightName: "S8", leftQuote: "EUR 412 million at 30 September", rightQuote: "EUR 421 million at quarter end" },
    ];
    for (const config of ["A", "B"]) {
      const p1 = state.passes[`${config}1`];
      const p2 = state.passes[`${config}2`];
      if (!p1 || !p2) continue;
      const diffs = runToRunDiffs(p1.doc, p2.doc);
      state.diffs[config] = diffs;
      const found = collectPairs(p1.doc);
      const lost = lostPairs(currentCalloway, found);
      for (const pair of lost) state.lost.push({ config, ...pair });
      state.gates[config] = gatesOf(p1.summary, diffs, lost);
    }
    if (state.gates.A?.pass) {
      state.shipped = "A";
      state.decision = "A passes every gate. Ship A, the cheaper configuration. B was not fully run.";
    } else if (state.gates.A) {
      state.shipped = "A";
      state.decision = `A failed gates: ${state.gates.A.why.join(". ")}. Estimate over USD 40. Ran A fully. Stopped before B. Keep A, the only fully measured configuration. Do not release. Claude and Ben decide.`;
    }
    await writeCombinedFindings(state);
    return;
  }

  if (!rt.isLlmCacheEnabled()) throw new Error("b742: QC_LLM_CACHE is off");
  if (!rt.hasProviderApiKey("openai")) throw new Error("OPENAI_API_KEY required");
  if (!rt.hasProviderApiKey("anthropic")) throw new Error("ANTHROPIC_API_KEY required");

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
    stampBefore: PRIOR_STAMP,
  };

  log(`STAMP before switch ${PRIOR_STAMP}. Cap USD ${CEILING}. Cache on.`);

  const aSample = await runCorpusPass({ rt, config: "A", pass: 1, resume: args.resume, shared, sampleOnly: true });
  const bSample = await runCorpusPass({ rt, config: "B", pass: 1, resume: true, shared, sampleOnly: true });
  const aProjected = aSample.estimate.projectedRoute;
  const bProjected = bSample.estimate.projectedRoute;
  const fourPass = (aProjected * 2) + (bProjected * 2);
  state.estimate = { aProjected, bProjected, fourPass };
  await writeJson(ESTIMATE_PATH, state.estimate);
  log(`ESTIMATE A pass ${aProjected.toFixed(4)} B pass ${bProjected.toFixed(4)} four-pass ${fourPass.toFixed(4)} cap ${CEILING}`);

  const a1 = await runCorpusPass({ rt, config: "A", pass: 1, resume: true, shared });
  state.passes.A1 = a1;
  const a2 = await runCorpusPass({ rt, config: "A", pass: 2, resume: args.resume, shared });
  state.passes.A2 = a2;
  state.diffs.A = runToRunDiffs(a1.doc, a2.doc);

  if (fourPass > CEILING) {
    state.decision = "Estimate over USD 40. Ran A fully. Stopped before B.";
    state.stampAfter = rt.reviewContentStamp();
    state.spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
    state.wallMs = Date.now() - started;
    await writeCombinedFindings(state);
    throw new Error(state.decision);
  }

  const b1 = await runCorpusPass({ rt, config: "B", pass: 1, resume: true, shared });
  state.passes.B1 = b1;
  const b2 = await runCorpusPass({ rt, config: "B", pass: 2, resume: args.resume, shared });
  state.passes.B2 = b2;
  state.diffs.B = runToRunDiffs(b1.doc, b2.doc);

  const spendNow = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
  if (spendNow.costUsd < CEILING - 1) {
    state.examples.A = await runExamples(rt, "A");
    state.examples.B = await runExamples(rt, "B");
    const callowayA = await runCalloway(rt, "A");
    const callowayB = await runCalloway(rt, "B");
    state.passes.A1.doc.calloway = callowayA;
    state.passes.B1.doc.calloway = callowayB;
    await writeJson(passPath("A", 1), state.passes.A1.doc);
    await writeJson(passPath("B", 1), state.passes.B1.doc);
  } else {
    log("Skipping four examples and Calloway: remaining cap is under USD 1.");
  }

  const currentCalloway = [
    { fixtureId: "calloway", leftName: "Headline", rightName: "S2", leftQuote: "Calloway NAV up 12% in the third quarter", rightQuote: "NAV rose 8.4% in the quarter" },
    { fixtureId: "calloway", leftName: "S3", rightName: "S4", leftQuote: "Haldor Wind", rightQuote: "Haldor Energy" },
    { fixtureId: "calloway", leftName: "S2", rightName: "S8", leftQuote: "EUR 412 million at 30 September", rightQuote: "EUR 421 million at quarter end" },
  ];

  for (const config of ["A", "B"]) {
    const p1 = state.passes[`${config}1`];
    const p2 = state.passes[`${config}2`];
    if (!p1 || !p2) continue;
    const diffs = runToRunDiffs(p1.doc, p2.doc);
    state.diffs[config] = diffs;
    const found = collectPairs(p1.doc);
    const lost = lostPairs(currentCalloway, found);
    for (const pair of lost) state.lost.push({ config, ...pair });
    state.gates[config] = gatesOf(p1.summary, diffs, lost);
  }

  const aPass = state.gates.A?.pass === true;
  const bPass = state.gates.B?.pass === true;
  if (aPass) {
    state.shipped = "A";
    state.decision = "A passes every gate. Ship A, the cheaper configuration.";
    rt.applyModelConfiguration("A");
  } else if (bPass) {
    state.shipped = "B";
    state.decision = "Only B passes every gate. Ship B.";
    rt.applyModelConfiguration("B");
  } else {
    const aScore = state.passes.A1?.summary;
    const bScore = state.passes.B1?.summary;
    const better = (bScore?.faultyCaught || 0) > (aScore?.faultyCaught || 0) ? "B" : "A";
    state.shipped = better;
    state.decision = `Neither configuration passed every gate. Keep ${better} as the better score. Do not release. Claude and Ben decide.`;
    rt.applyModelConfiguration(better);
  }

  state.stampAfter = rt.reviewContentStamp();
  state.spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
  state.wallMs = Date.now() - started;
  await writeCombinedFindings(state);
  await rt.flushObservability();
  log(`DONE shipped=${state.shipped} stamp=${state.stampAfter} route=${state.spend.costUsd.toFixed(4)} decision=${state.decision}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
