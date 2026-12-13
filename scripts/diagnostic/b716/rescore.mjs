/**
 * B716. Full labelled re-score on the branch stamp.
 * Compared with the B712 pass, which is the last score before the rule
 * "a sentence the source does not address is beyond, not none".
 * Plus the clean-text fixture. Cache on. Evidence, Editorial and Caution on.
 * Frozen sentences, same set as B685. Today's exit gate runs on those cards.
 *
 * Fixture 19 plus the clean-text fixture is billed first. The rest runs only
 * when the route projection is at or under USD 17. That route figure is the
 * real cost. List is recorded and does not stop the run.
 * A batch is not started when it would take the running route total past
 * USD 17. A batch's expected route cost stays at or under USD 3, so one
 * batch's overshoot stays under USD 3.
 *
 *   node scripts/diagnostic/b716/rescore.mjs
 *   node scripts/diagnostic/b716/rescore.mjs --resume
 *   node scripts/diagnostic/b716/rescore.mjs --score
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
const PASS_PATH = path.join(__dirname, "pass-1.json");
const ESTIMATE_PATH = path.join(__dirname, "estimate.json");
const FINDINGS_PATH = path.join(__dirname, "rescore-summary.md");
const PROGRESS_PATH = path.join(__dirname, "progress.log");
const CLEAN_PATH = path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json");
const PRIOR_PASS = path.join(__dirname, "../b712/pass-1.json");
const CEILING = 17;
const BATCH_ROUTE_CAP = 3;
const PRIOR_STAMP = "55409a797234566f";
const CONFIRMED_CAP = 7;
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
  const out = { resume: false, score: false };
  for (const arg of argv) {
    if (arg === "--resume") out.resume = true;
    else if (arg === "--score") out.score = true;
    else if (arg.startsWith("-")) throw new Error(`b716: unknown argument ${arg}`);
  }
  return out;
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
  return {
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
  lines.push("# B716 rescore");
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
  lines.push(`Pipeline stamp: ${stamp || "missing"}. Previous stamp ${PRIOR_STAMP}. ${stamp && stamp !== PRIOR_STAMP ? "It moved, because the judge prompt changed." : "It matches the previous stamp."}`);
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadLocalEnvFiles();
  process.env.QC_LLM_CACHE = "1";
  if (!process.env.QC_LLM_CACHE_DISK) process.env.QC_LLM_CACHE_DISK = DEFAULT_LLM_CACHE_DISK_PATH;
  delete process.env.QC_READING_VIEW;

  if (args.score) {
    const doc = JSON.parse(await readFile(PASS_PATH, "utf8"));
    const summary = await writeFindings(doc);
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  await mkdir(__dirname, { recursive: true });
  if (!args.resume) writeFileSync(PROGRESS_PATH, "");

  const rt = await loadRuntime();
  if (!rt.isLlmCacheEnabled()) throw new Error("b716: QC_LLM_CACHE is off");
  if (!process.env.QC_LLM_CACHE_DISK) throw new Error("b716: disk cache path is missing");
  if (!rt.hasProviderApiKey("openai")) throw new Error("OPENAI_API_KEY required");
  if (!rt.hasProviderApiKey("anthropic")) throw new Error("ANTHROPIC_API_KEY required");
  const stamp = rt.reviewContentStamp();
  log(`STAMP ${stamp}. Cache on. Disk ${process.env.QC_LLM_CACHE_DISK}.`);

  const pricing = rt.getLlmPricingTable();
  const frozenByFixture = await loadFreeze();
  const allFixtures = filterFixtures(await loadAllFixtures(), {
    ids: Object.keys(HIST),
  });
  const order = corpusIdsInOrder(allFixtures);
  assertFreezeCountForSelectedIds(
    { fixtures: order.map((id) => ({ fixtureId: id, statements: frozenByFixture.get(id) || [] })) },
    order,
  );

  let doc;
  if (args.resume) {
    doc = JSON.parse(await readFile(PASS_PATH, "utf8"));
    if (!Array.isArray(doc.fixtures) || !Array.isArray(doc.cards)) {
      throw new Error("b716: the pass file does not parse as a pass");
    }
  } else {
    doc = {
      pass: "1",
      label: "B716",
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
  if (args.resume && doc.finishedAt) {
    const paused = Date.now() - Date.parse(doc.finishedAt);
    if (Number.isFinite(paused) && paused > 0) doc.pauseMs = (Number(doc.pauseMs) || 0) + paused;
    delete doc.finishedAt;
    delete doc.stopped;
  }
  doc.pipelineStamp = stamp;

  const done = new Set((doc.fixtures || []).filter((row) => row?.ok).map((row) => pad(row.fixtureId)));
  const priorSpend = doc.spend || null;
  const alreadyRoute = Number(priorSpend?.costUsd) || 0;
  if (alreadyRoute >= CEILING) {
    throw new Error(`b716: route already spent USD ${alreadyRoute.toFixed(2)} is at the ceiling of USD ${CEILING}.`);
  }
  rt.resetLlmSpend();
  rt.armSpendCap(CEILING);
  if (alreadyRoute > 0) {
    const inputTokens = Math.max(1, Math.round((alreadyRoute / 2.5) * 1_000_000));
    rt.recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens, outputTokens: 0 });
    rt.resetLlmSpend();
  }
  log(`CAP route USD ${CEILING}. Already spent USD ${alreadyRoute.toFixed(4)}. The guard counts that spend.`);
  rt.beginCacheRun();
  const sessionStarted = Date.now();

  const fixtureById = new Map(allFixtures.map((fixture) => [pad(fixture.data.id), fixture]));

  async function currentSpend() {
    return addViews(priorSpend, spendView(rt.getLlmSpend(), pricing));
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
    if (!fixture) throw new Error(`b716: fixture ${id} is missing`);
    const freeze = frozenByFixture.get(id) || [];
    if (!freeze.length) throw new Error(`b716: fixture ${id} has no frozen sentences`);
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
      ...result.noteFields,
    });
    done.add(id);
    await store();
    log(`F${id} cards=${result.statementCount} wallMs=${Date.now() - t0} route=${after.costUsd.toFixed(4)} list=${after.listUsd.toFixed(4)} calls=${after.calls} delta=${(after.costUsd - before.costUsd).toFixed(4)}`);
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
      ...result.noteFields,
    };
    await store();
    log(`clean-text cards=${result.statementCount} wallMs=${Date.now() - t0} route=${after.costUsd.toFixed(4)} list=${after.listUsd.toFixed(4)} delta=${(after.costUsd - before.costUsd).toFixed(4)}`);
  }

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
  const flatRoute = perCardRoute * cardTotal;
  const flatList = perCardList * cardTotal;
  const scaledRoute = histAllRoute * scaleRoute;
  const scaledList = histAllList * scaleList;
  const cacheNow = rt.endCacheRun();
  const avoided = Number(cacheNow?.costAvoidedUsd) || 0;
  const coldPerCard = sampleCards.length ? (sampleRoute + avoided) / sampleCards.length : perCardRoute;
  const coldRoute = coldPerCard * cardTotal + cleanRoute;
  const projectedRoute = Math.max(flatRoute, scaledRoute) + cleanRoute;
  const projectedList = Math.max(flatList, scaledList) + cleanList;
  const decisionRoute = (cacheNow?.hitRate || 0) > 0.1 ? Math.max(projectedRoute, coldRoute) : projectedRoute;
  const estimate = {
    sampleIds: SAMPLE_IDS,
    sampleCards: sampleCards.length,
    corpusCards: cardTotal,
    perCardRoute,
    perCardList,
    sampleRoute,
    sampleList,
    cleanRoute,
    cleanList,
    scaleRoute,
    scaleList,
    flatRoute,
    scaledRoute,
    projectedRoute,
    projectedList,
    coldRoute,
    decisionRoute,
    cacheHitRate: cacheNow?.hitRate || 0,
    decidedAt: new Date().toISOString(),
  };
  doc.estimate = estimate;
  await writeJson(ESTIMATE_PATH, estimate);
  await store();
  log(`ESTIMATE sample cards=${sampleCards.length} perCard route=${perCardRoute.toFixed(4)} list=${perCardList.toFixed(4)} projected route=${projectedRoute.toFixed(4)} list=${projectedList.toFixed(4)} decision=${decisionRoute.toFixed(4)} cacheHitRate=${((cacheNow?.hitRate || 0) * 100).toFixed(1)}%`);

  if (!(sampleRoute > 0)) {
    throw new Error(`b716: sample route spend is ${sampleRoute}. Not projecting from a missing cost.`);
  }
  if (!(sampleList > 0)) {
    throw new Error(`b716: sample list price is ${sampleList}. Not projecting from a missing price.`);
  }
  if (spendNow.unpricedCalls > 0) {
    doc.stopped = `Sample has ${spendNow.unpricedCalls} unpriced calls. The projection would be an undercount. Not running the rest.`;
    doc.finishedAt = new Date().toISOString();
    await store();
    await writeFindings(doc);
    throw new Error(doc.stopped);
  }
  if (decisionRoute > CEILING) {
    doc.stopped = `Projection route ${decisionRoute.toFixed(2)} is above USD ${CEILING}. List projection ${projectedList.toFixed(2)} is recorded and is not the stop. Not running the rest.`;
    doc.finishedAt = new Date().toISOString();
    await store();
    await writeFindings(doc);
    throw new Error(doc.stopped);
  }
  delete doc.stopped;

  rt.beginCacheRun();
  const remaining = order.filter((id) => !done.has(id));
  const batches = planBatches(remaining, (id) => (HIST[id]?.route || 0) * scaleRoute);
  log(`BATCHES ${batches.length} for ${remaining.length} fixtures. Batch cap route USD ${BATCH_ROUTE_CAP}.`);
  for (const batch of batches) {
    const expRoute = batch.reduce((sum, id) => sum + (HIST[id]?.route || 0) * scaleRoute, 0);
    const expList = batch.reduce((sum, id) => sum + (HIST[id]?.list || 0) * scaleList, 0);
    const before = await currentSpend();
    log(`BATCH ${batch.join(",")} expected route=${expRoute.toFixed(2)} list=${expList.toFixed(2)} running route=${before.costUsd.toFixed(2)} list=${before.listUsd.toFixed(2)}`);
    if (before.costUsd + expRoute > CEILING) {
      doc.stopped = `Stopped before ${batch.join(",")}. Running route ${before.costUsd.toFixed(2)} plus expected route ${expRoute.toFixed(2)} would pass USD ${CEILING}. List ${before.listUsd.toFixed(2)} is recorded and is not the stop.`;
      log(doc.stopped);
      break;
    }
    for (const id of batch) await runFixture(id);
  }

  const cacheRest = rt.endCacheRun();
  doc.cacheStats = {
    hits: (cacheNow?.hits || 0) + (cacheRest?.hits || 0),
    misses: (cacheNow?.misses || 0) + (cacheRest?.misses || 0),
    costAvoidedUsd: (cacheNow?.costAvoidedUsd || 0) + (cacheRest?.costAvoidedUsd || 0),
  };
  doc.cardCount = doc.cards.length;
  doc.finishedAt = new Date().toISOString();
  doc.wallMs = Date.now() - sessionStarted + (doc.priorWallMs || 0);
  await store();
  await rt.flushObservability();
  const summary = await writeFindings(doc);
  log(`DONE cards=${doc.cardCount} route=${doc.spend.costUsd.toFixed(4)} list=${doc.spend.listUsd.toFixed(4)} catch=${summary.faultyCaught}/${summary.faultyN} groupA=${summary.groupCaught}/${summary.groupN}`);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
