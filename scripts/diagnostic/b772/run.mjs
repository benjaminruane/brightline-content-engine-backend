/**
 * B772. Pre-release measurement under the B762 reading guidance.
 * Two identical runs of the labelled corpus, ClearPoint, Calloway and
 * Harbourline cold. Measurement only. Cache on for the corpus, cache off
 * for Harbourline. Caution-only flags on confirmed cards are reported,
 * not gating. 14:12 is the known disagreement.
 *
 * Estimate from B747 actuals. Cap USD 25 route.
 *
 *   node scripts/diagnostic/b772/run.mjs
 *   node scripts/diagnostic/b772/run.mjs --resume
 *   node scripts/diagnostic/b772/run.mjs --score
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
const BASELINE_PASS = path.join(__dirname, "../b747/pass-C32.json");
const CEILING = 25;
const BATCH_ROUTE_CAP = 3;
const MEASURED_STAMP = "177dcc653071fe20";
const OPTIONS = ["C3"];
const EVIDENCE_CAP = 7;
const STABILITY_CAP = 9;
const CURRENT_CONFIRMED = 4;
const AIMED_KEYS = ["14:11", "14:12"];
const KNOWN_DISAGREEMENT = "14:12";
const SAMPLE_IDS = ["19"];
const B747 = {
  catchExcluded: 11,
  catchRaw: 11,
  groupCaught: 11,
  cleanFlags: 0,
  evidenceFlags: 7,
  cautionOnly: 4,
  runToRun: 9,
};
const CURRENT_CALLOWAY = [
  { fixtureId: "calloway", leftName: "Headline", rightName: "S2", leftQuote: "Calloway NAV up 12% in the third quarter", rightQuote: "NAV rose 8.4% in the quarter" },
  { fixtureId: "calloway", leftName: "S3", rightName: "S4", leftQuote: "Haldor Wind", rightQuote: "Haldor Energy" },
  { fixtureId: "calloway", leftName: "S2", rightName: "S8", leftQuote: "EUR 412 million at 30 September", rightQuote: "EUR 421 million at quarter end" },
];

/** B747 C32 per-fixture route and list. Used only to size batches. */
const HIST = {
  "01": { route: 0.3808, list: 1.1522 },
  "02": { route: 0.2757, list: 0.6048 },
  "03": { route: 0.2650, list: 0.6060 },
  "04": { route: 0.6660, list: 1.4086 },
  "05": { route: 0.2400, list: 0.5202 },
  "06": { route: 0.3284, list: 0.7886 },
  "07": { route: 0.2150, list: 0.4554 },
  "08": { route: 0.5371, list: 1.4189 },
  "09": { route: 0.4076, list: 1.0332 },
  "10": { route: 0.2008, list: 0.4375 },
  "11": { route: 0.3866, list: 0.9845 },
  "12": { route: 0.2722, list: 0.5859 },
  "13": { route: 0.4616, list: 1.1459 },
  "14": { route: 0.3461, list: 0.8492 },
  "15": { route: 1.3185, list: 3.8833 },
  "16": { route: 0.3556, list: 0.8992 },
  "17": { route: 0.3399, list: 0.8747 },
  "18": { route: 0.3394, list: 0.7617 },
  "19": { route: 0.4475, list: 1.0748 },
  "20": { route: 0.2402, list: 0.5395 },
  "22": { route: 0.1623, list: 0.3081 },
  "23": { route: 0.1769, list: 0.3330 },
  "24": { route: 0.2238, list: 0.4843 },
  "25": { route: 0.3448, list: 0.7853 },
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
  const out = { resume: false, score: false };
  for (const arg of argv) {
    if (arg === "--resume") out.resume = true;
    else if (arg === "--score") out.score = true;
    else if (arg.startsWith("-")) throw new Error(`b772: unknown argument ${arg}`);
  }
  return out;
}

function passPath(pass) {
  return path.join(__dirname, `pass-${pass}.json`);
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

function subtractByModel(end, start) {
  const byModel = {};
  const keys = new Set([...Object.keys(end || {}), ...Object.keys(start || {})]);
  for (const key of keys) {
    const a = end?.[key] || {};
    const b = start?.[key] || {};
    byModel[key] = {
      calls: (a.calls || 0) - (b.calls || 0),
      inputTokens: (a.inputTokens || 0) - (b.inputTokens || 0),
      cachedInputTokens: (a.cachedInputTokens || 0) - (b.cachedInputTokens || 0),
      outputTokens: (a.outputTokens || 0) - (b.outputTokens || 0),
      costUsd: (a.costUsd || 0) - (b.costUsd || 0),
      unpricedCalls: (a.unpricedCalls || 0) - (b.unpricedCalls || 0),
    };
  }
  return byModel;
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
  const pretty = !String(filePath).includes("pass-");
  await writeFile(tmp, pretty ? `${JSON.stringify(value, null, 2)}\n` : `${JSON.stringify(value)}\n`);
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
  if (!state) throw new Error("b772: shown state is missing");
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
    statementCount: Array.isArray(freeze) ? freeze.length : 0,
    argv: ["node", "b772", "--allow-over-cap", "--allow-long-source"],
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
    ...(Array.isArray(freeze) && freeze.length ? {
      frozenStatements: freeze.map((row) => ({
        text: row.text,
        charStart: row.charStart,
        charEnd: row.charEnd,
        index: row.index,
      })),
    } : {}),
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
  if (!sentences.length) throw new Error("b772: clean-text sentences are missing");
  return sentences.map((text, index) => {
    const at = draft.indexOf(text);
    if (at < 0) throw new Error(`b772: clean-text sentence ${index + 1} is not in the draft`);
    return { text, index, charStart: at, charEnd: at + text.length, occurrence: 0 };
  });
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

function baselineLabel(card) {
  return typeof card?.faceLabel === "string" ? card.faceLabel : "";
}

function moveDirection(humanLabel, before, after) {
  const wasCaught = !QUIET_LABELS.has(before || "");
  const nowCaught = !QUIET_LABELS.has(after || "");
  if (humanLabel === "conflicting" || humanLabel === "no_support") {
    if (!wasCaught && nowCaught) return "better";
    if (wasCaught && !nowCaught) return "worse";
    return "sideways";
  }
  if (humanLabel === "confirmed") {
    if (wasCaught && !nowCaught) return "better";
    if (!wasCaught && nowCaught) return "worse";
    return "sideways";
  }
  return "sideways";
}

function faceMap(doc) {
  const cards = Array.isArray(doc?.cards) ? doc.cards : [];
  return new Map(cards.map((card) => [keyOf(card), card]));
}

function runToRunDiffs(a, b) {
  const left = faceMap(a);
  const right = faceMap(b);
  const keys = new Set([...left.keys(), ...right.keys()]);
  const diffs = [];
  for (const key of [...keys].sort()) {
    const oldCard = left.get(key);
    const nextCard = right.get(key);
    const oldLabel = oldCard?.faceLabel ?? "missing";
    const next = nextCard?.faceLabel ?? "missing";
    if (oldLabel === next) continue;
    diffs.push({
      key,
      pass1: oldLabel,
      pass2: next,
      pass1Tone: oldCard?.combinedTone ?? "",
      pass2Tone: nextCard?.combinedTone ?? "",
      text: nextCard?.statement || oldCard?.statement || "",
    });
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

function callowayScore(lostReal) {
  return 3 - (Array.isArray(lostReal) ? lostReal.length : 0);
}

function findHarbourlineCard(cards, needle) {
  return (cards || []).find((card) => String(card.statement || "").includes(needle)) || null;
}

function signaturePair(pairs) {
  return (pairs || []).some((pair) => {
    const blob = `${pair.leftName || ""} ${pair.rightName || ""} ${pair.leftQuote || ""} ${pair.rightQuote || ""}`.toLowerCase();
    return blob.includes("halden group") && (blob.includes("limited partner") || blob.includes("s1"));
  });
}

function laterNoticeNamed(text) {
  const blob = String(text || "").toLowerCase();
  return blob.includes("distribution notice")
    || blob.includes("8 october")
    || blob.includes("30 september")
    || blob.includes("completed the sale");
}

function tableShown(card) {
  const excerpt = String(card?.primaryExcerpt || "");
  return excerpt.trim().length > 0 && (/678/.test(excerpt) || /net asset value/i.test(excerpt) || /eur m/i.test(excerpt));
}

function scoreHarbourline(run) {
  const cards = Array.isArray(run?.cards) ? run.cards : [];
  const s12 = findHarbourlineCard(cards, "net asset value stood at EUR 652 million");
  const s1 = findHarbourlineCard(cards, "limited partner in Kestrel Partners Fund IV");
  const s5 = findHarbourlineCard(cards, "expected to complete in the third quarter");
  const s12Ok = Boolean(s12) && (s12.faceLabel === "Nothing raised" || s12.faceLabel === "Nothing to raise") && tableShown(s12);
  const s1Ok = Boolean(s1) && !signaturePair(run?.consistency?.pairs);
  const s5Reason = s5 ? reasonOf(s5) : "";
  const s5Ok = Boolean(s5) && laterNoticeNamed(s5Reason);
  return {
    s12: s12 ? {
      label: s12.faceLabel || "",
      tone: s12.combinedTone || "",
      excerpt: s12.primaryExcerpt || "",
      reason: reasonOf(s12),
      ok: s12Ok,
    } : { ok: false, missing: true },
    s1: s1 ? {
      label: s1.faceLabel || "",
      pairs: run?.consistency?.pairs || [],
      ok: s1Ok,
    } : { ok: false, missing: true },
    s5: s5 ? {
      label: s5.faceLabel || "",
      reason: s5Reason,
      ok: s5Ok,
    } : { ok: false, missing: true },
    pass: s12Ok && s1Ok && s5Ok,
  };
}

async function writeFindings(doc, baseline) {
  const { joinKey } = await import("../accuracy/lib.mjs");
  const { loadGateContext } = await import("../b496/replay.mjs");
  const cards = Array.isArray(doc.cards) ? doc.cards : [];
  const ctx = await loadGateContext();
  const byJoin = new Map(cards.map((card) => [joinKey(card.fixtureId, card.statement, card.occurrence), card]));
  const priorByKey = faceMap(baseline);

  const faultyMisses = [];
  let faultyN = 0;
  let faultyCaught = 0;
  let catchN = 0;
  let catchCaught = 0;
  let knownQuiet = true;
  let caught134 = false;
  const humanByKey = new Map();
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    const key = card ? keyOf(card) : `${pad(row.fixtureId)}:?`;
    humanByKey.set(key, row.label);
    if (row.label !== "conflicting" && row.label !== "no_support") continue;
    faultyN += 1;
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

  const cleanFixture = JSON.parse(await readFile(CLEAN_PATH, "utf8"));
  const cleanCards = Array.isArray(doc.cleanText?.cards) ? doc.cleanText.cards : [];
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
    const oldTone = old.combinedTone || "";
    const nextTone = card.combinedTone || "";
    if (oldLabel === next && oldTone === nextTone) continue;
    const key = keyOf(card);
    moves.push({
      key,
      oldLabel,
      next,
      oldTone,
      nextTone,
      direction: moveDirection(humanByKey.get(key), oldLabel, next),
      text: card.statement || "",
      beforeReason: reasonOf(old),
      afterReason: reasonOf(card),
      bucket: String(card?.readingNote?.bucket || "").toLowerCase(),
    });
  }

  const spend = doc.spend || {};
  const stamp = doc.pipelineStamp || "";
  const storedFixtures = (doc.fixtures || []).filter((row) => row?.ok).length;
  const complete = !doc.stopped && storedFixtures === 24 && cards.length >= 288 && cleanCards.length >= 10;
  const lines = [];
  lines.push(`# B772 ${doc.pass || "pass"} score`);
  lines.push("");
  lines.push(`Catch: ${catchCaught} of ${catchN}, with 14:12 excluded. Raw catch: ${faultyCaught} of ${faultyN}. Group A: ${groupCaught} of ${ctx.design.faults.length}. B747 C32 was 11 of 12 excluded, raw 11 of 13, group A 11 of 11.`);
  lines.push(`14:12 known disagreement: ${knownQuiet ? "quiet" : "raised"}.`);
  lines.push(`13:4: ${caught134 ? "caught" : "quiet"}.`);
  lines.push(`Clean-text false flags beyond S8: ${cleanFlags.length}.`);
  lines.push(`ClearPoint S8: ${s8Caught ? "caught" : "miss"}.`);
  lines.push(`Evidence flags on confirmed cards: ${evidenceFlags.length}. B747 cap is ${EVIDENCE_CAP}.`);
  lines.push(`Caution-only flags on confirmed cards: ${cautionOnly.length}. Reported, not gating.`);
  lines.push(`Cards that differ from B747 C32: ${moves.length} of ${compared}.`);
  lines.push(`Cost: route ${money(spend.costUsd)}, list ${money(spend.listUsd)}. Calls ${spend.calls || 0}. Unpriced ${spend.unpricedCalls || 0}.`);
  lines.push(`Tokens: input ${spend.inputTokens || 0}, cached input ${spend.cachedInputTokens || 0}, output ${spend.outputTokens || 0}.`);
  lines.push(`Pipeline stamp: ${stamp || "missing"}.`);
  lines.push(`Complete: ${complete ? "yes" : "no"}.`);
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
  lines.push("ClearPoint Q1 2026. Expected flag: S8 procedures singular only. Any other red or amber card is a false flag.");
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
  if (s8Caught) lines.push("S8 was flagged. That is the expected catch.");
  else if (s8Miss) {
    lines.push("S8 was quiet. That is a miss. Reported, not a false flag.");
    lines.push(`- S8 ${s8Miss.label} (${s8Miss.tone || "none"})`);
    lines.push(`  ${s8Miss.text}`);
    lines.push(`  ${s8Miss.reason}`);
  } else lines.push("S8 was not in this pass.");
  lines.push("");
  lines.push("## Evidence flags on confirmed cards");
  lines.push("");
  if (!evidenceFlags.length) lines.push("None.");
  for (const row of evidenceFlags) {
    lines.push(`- ${row.key} ${row.faceLabel} (${row.tone})`);
    lines.push(`  ${row.text}`);
    lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## Caution-only flags on confirmed cards");
  lines.push("");
  if (!cautionOnly.length) lines.push("None.");
  for (const row of cautionOnly) {
    lines.push(`- ${row.key} ${row.label} (${row.tone})`);
    lines.push(`  ${row.text}`);
    for (const note of row.cautionNotes) lines.push(`  ${note}`);
    if (!row.cautionNotes.length) lines.push(`  ${row.reason}`);
  }
  lines.push("");
  lines.push("## Cards that differ from B747 C32");
  lines.push("");
  if (!moves.length) lines.push("No card label or colour moved.");
  for (const row of moves) {
    lines.push(`- ${row.key} ${row.direction}: ${row.oldLabel} (${row.oldTone || "none"}) -> ${row.next} (${row.nextTone || "none"})`);
    lines.push(`  ${row.text}`);
    lines.push(`  Before: ${row.beforeReason}`);
    lines.push(`  After: ${row.afterReason}`);
  }
  lines.push("");
  lines.push("## Per-card labels and colours");
  lines.push("");
  for (const card of cards) {
    lines.push(`- ${keyOf(card)} ${card.faceLabel || ""} (${card.combinedTone || "none"})`);
  }
  const scorePath = path.join(__dirname, `score-${doc.pass || "pass"}.md`);
  await writeFile(scorePath, `${lines.join("\n")}\n`);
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
    evidenceFlags: evidenceFlags.length,
    cautionOnly: cautionOnly.length,
    moves,
    compared,
    stamp,
    complete,
    faultyMisses,
    cleanFlagRows: cleanFlags,
    evidenceFlagRows: evidenceFlags,
    cautionOnlyRows: cautionOnly,
    s8Caught,
    s8Miss,
    groupMisses,
  };
}

async function runCorpusPass({ rt, pass, resume, shared }) {
  const PASS_PATH = passPath(pass);
  rt.applyModelConfiguration("C3");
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
      pass: String(pass),
      config: "C3",
      label: "B772",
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
    if (!fixture) throw new Error(`b772: fixture ${id} is missing`);
    const freeze = frozenByFixture.get(id) || [];
    if (!freeze.length) throw new Error(`b772: fixture ${id} has no frozen sentences`);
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
      spendRoute: after.costUsd - before.costUsd,
      spendList: after.listUsd - before.listUsd,
      consistency: result.consistency,
      ...result.noteFields,
    });
    done.add(id);
    await store();
    log(`P${pass} F${id} cards=${result.statementCount} wallMs=${Date.now() - t0} route=${after.costUsd.toFixed(4)} list=${after.listUsd.toFixed(4)} calls=${after.calls} delta=${(after.costUsd - before.costUsd).toFixed(4)} shared=${shared.route.toFixed(4)}`);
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
    log(`P${pass} clean-text cards=${result.statementCount} wallMs=${Date.now() - t0} route=${after.costUsd.toFixed(4)} list=${after.listUsd.toFixed(4)}`);
  }

  const sessionStarted = Date.now();
  rt.beginCacheRun();
  if (!done.has("19")) await runFixture("19");
  if (!doc.cleanText?.ok) await runClean();

  const remaining = order.filter((id) => !done.has(id));
  const batches = planBatches(remaining, (id) => HIST[id]?.route || 0);
  log(`BATCHES P${pass} ${batches.length} for ${remaining.length} fixtures.`);
  for (const batch of batches) {
    const expRoute = batch.reduce((sum, id) => sum + (HIST[id]?.route || 0), 0);
    const before = await currentSpend();
    log(`BATCH P${pass} ${batch.join(",")} expected route=${expRoute.toFixed(2)} running route=${before.costUsd.toFixed(2)}`);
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
  return doc;
}

async function runCalloway(rt) {
  rt.applyModelConfiguration("C3");
  const draft = await readFile(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/draft.txt"), "utf8");
  const sourceText = await readFile(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/source.txt"), "utf8");
  const pricing = rt.getLlmPricingTable();
  const before = spendView(rt.getLlmSpend(), pricing);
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
  const after = spendView(rt.getLlmSpend(), pricing);
  return {
    wallMs: Date.now() - t0,
    spendRoute: after.costUsd - before.costUsd,
    spendList: after.listUsd - before.listUsd,
    consistency: compactConsistency(pipeline?.consistency),
  };
}

async function runHarbourline(rt) {
  rt.applyModelConfiguration("C3");
  const contentDir = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
  const textFile = (name) => readFile(path.join(contentDir, name), "utf8");
  const draft = await textFile("harbourline-draft.txt");
  const sources = [
    { text: await textFile("harbourline-press.txt"), label: "Harbourline press", publicationState: "published_external" },
    { text: await textFile("harbourline-distribution.txt"), label: "Harbourline distribution", publicationState: "restricted" },
    { text: await textFile("harbourline-letter.txt"), label: "Harbourline quarterly", publicationState: "restricted" },
  ];
  const pricing = rt.getLlmPricingTable();
  const before = spendView(rt.getLlmSpend(), pricing);
  const t0 = Date.now();
  const pipeline = await rt.runPipelineV4(draft, sources, {
    pipelineRoute: "v4",
    requiredVersion: "complete",
    outputType: "investor_letter",
    eventType: "DIRECT_INVESTMENT_EXIT",
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
    skipCommentary: false,
  });
  const rawCards = Array.isArray(pipeline?.qcCards) ? pipeline.qcCards : [];
  const gated = gateCards(rawCards, {
    draft,
    sources,
    visibility: "complete",
    eventType: "DIRECT_INVESTMENT_EXIT",
    reading: pipeline?.reading || null,
  }, rt);
  const cards = gated.cards.map((card, index) => compactCard(
    "harbourline",
    card,
    index,
    0,
    "investor_letter",
    faceOf(card, rt),
  ));
  const after = spendView(rt.getLlmSpend(), pricing);
  return {
    wallMs: Date.now() - t0,
    spendRoute: after.costUsd - before.costUsd,
    spendList: after.listUsd - before.listUsd,
    cards,
    consistency: compactConsistency(pipeline?.consistency),
  };
}

function passGates(summary, lostReal, harbourline) {
  const why = [];
  if (!summary.complete) why.push("the pass is incomplete");
  if (!(summary.catchCaught >= B747.catchExcluded && summary.catchN === 12)) {
    why.push(`catch is ${summary.catchCaught} of ${summary.catchN}, with 14:12 excluded (raw ${summary.faultyCaught} of ${summary.faultyN}); B747 was ${B747.catchExcluded} of 12`);
  }
  if (!(summary.faultyCaught >= B747.catchRaw)) {
    why.push(`raw catch is ${summary.faultyCaught} of ${summary.faultyN}; B747 was ${B747.catchRaw} of 13`);
  }
  if (!summary.caught134) why.push("13:4 was quiet");
  if (!(summary.groupCaught === 11 && summary.groupN === 11)) why.push(`group A is ${summary.groupCaught} of ${summary.groupN}`);
  if (summary.cleanFlags !== 0) why.push(`clean-text false flags beyond S8 are ${summary.cleanFlags}`);
  if ((summary.evidenceFlags || 0) > EVIDENCE_CAP) why.push(`evidence flags on confirmed cards are ${summary.evidenceFlags}, above ${EVIDENCE_CAP}`);
  if (callowayScore(lostReal) !== 3) why.push(`Calloway is ${callowayScore(lostReal)} of 3`);
  if (!harbourline?.pass) {
    if (!harbourline?.s12?.ok) why.push("Harbourline S12 is not Nothing raised with the table shown");
    if (!harbourline?.s1?.ok) why.push("Harbourline S1 still has a signature pair, or the card is missing");
    if (!harbourline?.s5?.ok) why.push("Harbourline S5 reason does not name the later notice");
  }
  return { pass: why.length === 0, why };
}

async function writeCombinedFindings(state) {
  const lines = [];
  lines.push("# B772. Pre-release measurement under the B762 reading guidance, two identical runs");
  lines.push("");
  lines.push("Measurement only. Product code, prompts, labels and saved data were not changed.");
  lines.push("");
  lines.push(`Stamp: ${state.stamp || MEASURED_STAMP}. Models: 0.9.19 C3 pins. Release: not done.`);
  lines.push("");
  if (state.estimate) {
    lines.push("## Estimate");
    lines.push("");
    lines.push(`Two-run route ${money(state.estimate.twoRun.routeUsd)}, list ${money(state.estimate.twoRun.listUsd)}. Stop USD ${CEILING} route.`);
    lines.push("");
  }
  for (const pass of [1, 2]) {
    const row = state.passes?.[pass];
    if (!row) continue;
    const s = row.summary || {};
    const spend = row.doc?.spend || {};
    lines.push(`## Pass ${pass}`);
    lines.push("");
    lines.push(`Catch: ${s.catchCaught} of ${s.catchN}, with 14:12 excluded. Raw catch: ${s.faultyCaught} of ${s.faultyN}. Group A: ${s.groupCaught} of ${s.groupN}.`);
    lines.push(`13:4: ${s.caught134 ? "caught" : "quiet"}. 14:12: ${s.knownQuiet ? "quiet" : "raised"}.`);
    lines.push(`Clean-text false flags beyond S8: ${s.cleanFlags}. Evidence flags on confirmed cards: ${s.evidenceFlags}. Caution-only: ${s.cautionOnly}.`);
    lines.push(`ClearPoint S8: ${s.s8Caught ? "caught" : "miss"}.`);
    lines.push(`Calloway: ${state.calloway?.[pass] ?? "missing"} of 3.`);
    const harbour = state.harbourline?.[pass];
    if (harbour) {
      lines.push(`Harbourline S12: ${harbour.s12?.ok ? "holds" : "miss"}. S1 no signature pair: ${harbour.s1?.ok ? "holds" : "miss"}. S5 names later notice: ${harbour.s5?.ok ? "holds" : "miss"}.`);
    }
    lines.push(`Cost: route ${money(spend.costUsd)}, list ${money(spend.listUsd)}. Calls ${spend.calls || 0}.`);
    lines.push(`Cards moved against B747 C32: ${(s.moves || []).length} of ${s.compared || 0}.`);
    lines.push("");
  }
  if (state.diffs) {
    lines.push("## Run-to-run");
    lines.push("");
    lines.push(`Differences: ${state.diffs.diffs.length} of ${state.diffs.compared}. Cap ${STABILITY_CAP}.`);
    if (!state.diffs.diffs.length) lines.push("No card changed.");
    for (const row of state.diffs.diffs) {
      lines.push(`- ${row.key}: ${row.pass1} (${row.pass1Tone || "none"}) -> ${row.pass2} (${row.pass2Tone || "none"})`);
    }
    lines.push("");
  }
  if (state.gates) {
    lines.push("## Gates");
    lines.push("");
    lines.push(`${state.gates.pass ? "PASS" : "FAIL"}${state.gates.why.length ? ". " + state.gates.why.join(". ") : ""}`);
    lines.push("");
  }
  lines.push("## Cost");
  lines.push("");
  lines.push(`Route ${money(state.spend?.costUsd)}. List ${money(state.spend?.listUsd)}. Calls ${state.spend?.calls || 0}. Unpriced ${state.spend?.unpricedCalls || 0}.`);
  lines.push(`Tokens: input ${state.spend?.inputTokens || 0}, cached ${state.spend?.cachedInputTokens || 0}, output ${state.spend?.outputTokens || 0}.`);
  if (state.wallMs) lines.push(`Duration: ${(state.wallMs / 60000).toFixed(1)} minutes.`);
  lines.push("");
  lines.push("Browser: skipped. Measurement only. No visible surface changed.");
  await writeFile(FINDINGS_PATH, `${lines.join("\n")}\n`);
}

async function scoreAll(state, baseline) {
  for (const pass of [1, 2]) {
    const doc = state.passes[pass]?.doc;
    if (!doc) continue;
    const summary = await writeFindings(doc, baseline);
    state.passes[pass] = { doc, summary };
    const lost = lostPairs(CURRENT_CALLOWAY, collectPairs(doc));
    state.calloway[pass] = callowayScore(lost);
    state.lost.push(...lost.map((pair) => ({ pass, ...pair })));
    if (doc.harbourline) state.harbourline[pass] = scoreHarbourline(doc.harbourline);
  }
  const p1 = state.passes[1];
  const p2 = state.passes[2];
  if (p1 && p2) {
    state.diffs = runToRunDiffs(p1.doc, p2.doc);
    const why = [];
    const g1 = passGates(p1.summary, lostPairs(CURRENT_CALLOWAY, collectPairs(p1.doc)), state.harbourline[1]);
    const g2 = passGates(p2.summary, lostPairs(CURRENT_CALLOWAY, collectPairs(p2.doc)), state.harbourline[2]);
    for (const row of g1.why) why.push(`pass 1: ${row}`);
    for (const row of g2.why) why.push(`pass 2: ${row}`);
    if (state.diffs.diffs.length > STABILITY_CAP) {
      why.push(`run-to-run differences are ${state.diffs.diffs.length} of ${state.diffs.compared}, above ${STABILITY_CAP}`);
    }
    state.gates = { pass: why.length === 0, why };
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnvFiles();
  process.env.QC_LLM_CACHE = "1";
  if (!process.env.QC_LLM_CACHE_DISK) process.env.QC_LLM_CACHE_DISK = DEFAULT_LLM_CACHE_DISK_PATH;
  delete process.env.QC_READING_VIEW;
  await mkdir(__dirname, { recursive: true });
  if (!args.resume && !args.score) writeFileSync(PROGRESS_PATH, "");

  const rt = await loadRuntime();
  const estimate = JSON.parse(await readFile(ESTIMATE_PATH, "utf8"));
  if (estimate.twoRun.routeUsd > CEILING) {
    throw new Error(`b772: two-run route estimate ${estimate.twoRun.routeUsd} exceeds USD ${CEILING}.`);
  }

  const baseline = JSON.parse(await readFile(BASELINE_PASS, "utf8"));
  const state = {
    passes: {},
    diffs: null,
    lost: [],
    gates: null,
    estimate,
    calloway: {},
    harbourline: {},
    stamp: rt.reviewContentStamp(),
  };

  if (args.score) {
    for (const pass of [1, 2]) {
      try {
        const doc = JSON.parse(await readFile(passPath(pass), "utf8"));
        state.passes[pass] = { doc };
      } catch (err) {
        if (!err || err.code !== "ENOENT") throw err;
      }
    }
    try {
      const decision = JSON.parse(await readFile(path.join(__dirname, "decision.json"), "utf8"));
      state.spend = decision.spend;
      state.wallMs = decision.wallMs;
    } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
    await scoreAll(state, baseline);
    await writeCombinedFindings(state);
    return;
  }

  if (!rt.isLlmCacheEnabled()) throw new Error("b772: QC_LLM_CACHE is off");
  if (!rt.hasProviderApiKey("openai")) throw new Error("OPENAI_API_KEY required");
  if (!rt.hasProviderApiKey("anthropic")) throw new Error("ANTHROPIC_API_KEY required");
  const stampNow = rt.reviewContentStamp();
  if (stampNow !== MEASURED_STAMP) {
    throw new Error(`b772: stamp is ${stampNow}, expected ${MEASURED_STAMP}.`);
  }

  const started = Date.now();
  rt.resetLlmSpend();
  rt.armSpendCap(CEILING);
  const shared = { route: 0, list: 0 };
  log(`STAMP ${stampNow}. Cap USD ${CEILING} route. Cache on. Two identical passes.`);
  log(`ESTIMATE two-run route=${estimate.twoRun.routeUsd.toFixed(4)} list=${estimate.twoRun.listUsd.toFixed(4)}`);

  for (const pass of [1, 2]) {
    const passStart = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
    const doc = await runCorpusPass({ rt, pass, resume: args.resume, shared });
    const calloway = await runCalloway(rt);
    doc.calloway = calloway;
    process.env.QC_LLM_CACHE = "0";
    const harbourline = await runHarbourline(rt);
    process.env.QC_LLM_CACHE = "1";
    doc.harbourline = harbourline;
    const passEnd = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
    doc.spend = {
      calls: passEnd.calls - passStart.calls,
      inputTokens: passEnd.inputTokens - passStart.inputTokens,
      cachedInputTokens: passEnd.cachedInputTokens - passStart.cachedInputTokens,
      outputTokens: passEnd.outputTokens - passStart.outputTokens,
      costUsd: passEnd.costUsd - passStart.costUsd,
      listUsd: passEnd.listUsd - passStart.listUsd,
      unpricedCalls: passEnd.unpricedCalls - passStart.unpricedCalls,
      unpricedModels: passEnd.unpricedModels,
      byModel: subtractByModel(passEnd.byModel, passStart.byModel),
    };
    await writeJson(passPath(pass), doc);
    state.passes[pass] = { doc };
    log(`PASS ${pass} route=${doc.spend.costUsd.toFixed(4)} list=${doc.spend.listUsd.toFixed(4)} calloway=${calloway.spendRoute.toFixed(4)} harbourline=${harbourline.spendRoute.toFixed(4)}`);
  }

  await scoreAll(state, baseline);
  state.spend = spendView(rt.getLlmSpend(), rt.getLlmPricingTable());
  state.wallMs = Date.now() - started;
  await writeJson(path.join(__dirname, "decision.json"), {
    gates: state.gates,
    estimate: state.estimate,
    calloway: state.calloway,
    harbourline: state.harbourline,
    diffs: state.diffs,
    spend: state.spend,
    wallMs: state.wallMs,
    stamp: state.stamp,
  });
  await writeCombinedFindings(state);
  await rt.flushObservability();
  log(`DONE stamp=${state.stamp} route=${state.spend.costUsd.toFixed(4)} gates=${state.gates?.pass ? "PASS" : "FAIL"}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
