/**
 * B708. Create one fixture text as the preview test user, run one Review on
 * the deployed preview, and save the response.
 *
 *   node scripts/live/preview-review.mjs calloway
 *   node scripts/live/preview-review.mjs ostara
 *   node scripts/live/preview-review.mjs b707
 *   node scripts/live/preview-review.mjs --probe
 *
 * The deployed function keeps its own QC_LLM_CACHE. This script cannot turn
 * that off. Provider cache figures are taken from the response.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { getLlmPricingTable } from "../../lib/observability.js";
import {
  PREVIEW_BACKEND,
  PREVIEW_ORIGIN,
  PREVIEW_TEST_EMAIL,
  PREVIEW_TEST_USER_ID,
  previewJson,
  redactPreviewError,
  revokePreviewSessions,
} from "./preview-session.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const FIXTURE_DIR = path.join(ROOT, "scripts/diagnostic/b702/fixtures");
const OUT_DIR = path.join(ROOT, "scripts/diagnostic/b708");

const CALLOWAY_CAP_USD = 0.6;
const CALLOWAY_ESTIMATE_USD = 0.4;

const FIXTURES = {
  calloway: {
    name: "calloway",
    estimateUsd: CALLOWAY_ESTIMATE_USD,
    estimateSource: "scripts/diagnostic/b706/live.json calloway-plain-text run 1 routeUsd 0.3754, rounded up",
    capUsd: CALLOWAY_CAP_USD,
    draftFile: "calloway-draft.txt",
    sourceFile: "calloway-source.txt",
    sourceName: "Calloway Infrastructure Partners III Q3 2026",
    outputType: "reporting_commentary",
    eventType: "PORTFOLIO_UPDATE",
    visibility: "complete",
    outBase: "calloway-deployed",
    textName: "B708 Calloway",
    sourceId: "b708-calloway-txt",
  },
  ostara: {
    name: "ostara",
    estimateUsd: 0.55,
    estimateSource: "scripts/diagnostic/b704/results.json Ostara route USD 0.5013 with cache on, rounded up. B706 Ostara route USD 0.9326 was cache off and is not the estimate.",
    capUsd: 1.5,
    outputType: "reporting_commentary",
    eventType: "OTHER_UPDATE",
    visibility: "complete",
    outBase: "ostara-deployed",
    textName: "B707 Ostara",
    load: "ostara",
  },
  "calloway-mixed": {
    name: "calloway-mixed",
    estimateUsd: 0.5,
    estimateSource: "B721 Calloway mixed route USD 0.486214, rounded up. B716 Calloway consistency route USD 0.391625 was the earlier figure.",
    capUsd: 0.8,
    draftFile: "draft.txt",
    sourceFile: "source.txt",
    fixtureDir: "scripts/live/fixtures/calloway-mixed",
    sourceName: "Calloway Infrastructure Partners III Q3 2026",
    outputType: "reporting_commentary",
    eventType: "PORTFOLIO_UPDATE",
    visibility: "complete",
    outBase: "live",
    outDir: "scripts/diagnostic/b722",
    skipSummary: true,
    skipResponse: true,
    detail: true,
    textName: "B721 Calloway mixed",
    sourceId: "b721-calloway-mixed-txt",
  },
  "calloway-consistency": {
    name: "calloway-consistency",
    estimateUsd: 0.45,
    estimateSource: "B716 name-case local runs, route USD 0.444068 and USD 0.350001",
    capUsd: 0.6,
    draftFile: "draft.txt",
    sourceFile: "source.txt",
    fixtureDir: "scripts/live/fixtures/calloway-consistency",
    sourceName: "Calloway Infrastructure Partners III Q3 2026",
    outputType: "reporting_commentary",
    eventType: "PORTFOLIO_UPDATE",
    visibility: "complete",
    outBase: "calloway-consistency-deployed",
    outDir: "scripts/diagnostic/b716",
    skipSummary: true,
    skipResponse: true,
    detail: true,
    textName: "B716 Calloway consistency",
    sourceId: "b716-calloway-txt",
  },
  gp: {
    name: "gp",
    estimateUsd: 0.72,
    estimateSource: "B712 deployed GP route USD 0.655927, rounded up. B715 local estimate USD 0.72.",
    capUsd: 0.9,
    outputType: "general_text",
    eventType: "GENERAL",
    visibility: "complete",
    outBase: "gp-deployed",
    outDir: "scripts/diagnostic/b716",
    skipSummary: true,
    skipResponse: true,
    detail: true,
    textName: "B716 GP Industries",
    load: "gp",
  },
};

const B707_CAP_USD = 1.5;

function requireFixture(name) {
  const fixture = FIXTURES[name];
  if (!fixture) {
    const known = Object.keys(FIXTURES).join(", ") || "(none)";
    throw new Error(`fixture ${name || "(missing)"} is not registered. Known: ${known}`);
  }
  if (!(fixture.estimateUsd > 0) || !(fixture.capUsd > 0)) {
    throw new Error(`fixture ${name} is missing an estimate or a cap`);
  }
  return fixture;
}

function readFixtureText(fileName, dir) {
  const filePath = dir ? path.resolve(ROOT, dir, fileName) : path.join(FIXTURE_DIR, fileName);
  const text = readFileSync(filePath, "utf8");
  if (!text.trim()) throw new Error(`${fileName} is empty`);
  return text;
}

async function loadGp() {
  const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
  if (!url) throw new Error("preview database url is missing. GP was not loaded.");
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  const draftRow = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["8a7b1482-69d7-4246-9a89-fa30ac85aa49"],
  ))[0]?.state;
  const pasteRow = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["e069cb46-cb43-4ca0-aeed-8d4de30d440c"],
  ))[0]?.state;
  const draft = draftRow?.draftText || "";
  const sourceText = pasteRow?.sources?.[0]?.text || "";
  if (!draft || !sourceText) {
    throw new Error("GP Industries is not available as a fixture. The 22 Nov draft or the 25 Nov paste source is missing on preview.");
  }
  return {
    draft,
    sources: [{
      id: "b716-gp-source",
      name: "GP Industries 30th anniversary press release (13 November 2025)",
      text: sourceText,
      role: "facts",
      mimeType: "text/plain",
      publicationState: "published_external",
    }],
    outputType: draftRow.selectedTypes?.[0] || "general_text",
    eventType: draftRow.scenario || "GENERAL",
    visibility: draftRow.versionType || "complete",
  };
}

function loadOstara() {
  const packed = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b702/results.json"), "utf8"));
  const draft = packed.texts?.find((row) => row.key === "ostara-shopify")?.draft || "";
  if (!draft.includes("Shopify")) throw new Error("Ostara draft is missing Shopify");
  const saved = JSON.parse(readFileSync(path.join(ROOT, "lib/examples/saved/ostara-quarterly-check.json"), "utf8"));
  const sources = (saved.review?.sources || []).map((source, index) => ({
    id: source.id || `b707-ostara-${index + 1}`,
    name: source.displayName || source.label || source.name || `Ostara source ${index + 1}`,
    text: source.text || "",
    role: "facts",
    mimeType: "text/plain",
    publicationState: source.publicationState || "restricted",
  })).filter((source) => source.text.trim());
  if (!sources.length) throw new Error("Ostara has no source text");
  return { draft, sources };
}

async function loadInputs(fixture) {
  if (fixture.load === "gp") return loadGp();
  if (fixture.load === "ostara") return loadOstara();
  const text = readFixtureText(fixture.sourceFile, fixture.fixtureDir);
  return {
    draft: readFixtureText(fixture.draftFile, fixture.fixtureDir),
    sources: [{
      id: fixture.sourceId || "b708-calloway-txt",
      name: fixture.sourceName,
      text,
      role: "facts",
      mimeType: "text/plain",
      publicationState: "restricted",
    }],
  };
}

function colourOf(card) {
  const tone = card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "";
  if (tone === "none") return "green";
  return tone || "unknown";
}

function cardsFromBody(body) {
  const rows = Array.isArray(body?.statements) ? body.statements : [];
  return rows.map((row, index) => {
    const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
    return {
      sentenceId: `S${index + 1}`,
      sentence: card.statement || row?.text || "",
      colour: colourOf(card),
      label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    };
  });
}

function listUsd(spend) {
  const pricing = getLlmPricingTable();
  const byModel = spend?.byModel && typeof spend.byModel === "object" ? spend.byModel : null;
  if (!byModel || Object.keys(byModel).length === 0) {
    return { listUsd: null, missingModels: ["byModel missing"] };
  }
  let total = 0;
  const missingModels = [];
  for (const [key, bucket] of Object.entries(byModel)) {
    const slash = key.indexOf("/");
    const provider = slash >= 0 ? key.slice(0, slash) : "";
    const model = slash >= 0 ? key.slice(slash + 1) : key;
    const rate = pricing?.[provider]?.[model];
    if (!rate) {
      missingModels.push(key);
      continue;
    }
    total += ((Number(bucket.inputTokens) || 0) / 1e6) * rate.input;
    total += ((Number(bucket.outputTokens) || 0) / 1e6) * rate.output;
  }
  return {
    listUsd: missingModels.length ? null : Math.round(total * 1e6) / 1e6,
    missingModels,
  };
}

function assertSafeToWrite(text) {
  if (/sk_(test|live)_/.test(text)) {
    throw new Error("refusing to write a file that contains a Clerk secret");
  }
  if (/Bearer\s+eyJ/.test(text)) {
    throw new Error("refusing to write a file that contains a bearer token");
  }
}

function accountSummary(body) {
  return {
    email: body?.email ?? null,
    name: body?.name ?? null,
    isAdmin: body?.isAdmin === true,
    allowanceUsd: body?.allowanceUsd ?? null,
    spentThisMonthUsd: body?.spentThisMonthUsd ?? null,
  };
}

async function probeAccount() {
  const result = await previewJson("/api/account", { method: "GET", timeoutMs: 30000 });
  const email = result.body?.email ?? null;
  return {
    status: result.status,
    email,
    account: result.status === 200 ? accountSummary(result.body) : null,
    error: result.status === 200 ? "" : (result.body?.error || ""),
  };
}

function editorState(fixture, draft, sources) {
  const now = new Date().toISOString();
  return {
    draftText: draft,
    textName: fixture.textName || fixture.name,
    selectedTypes: [fixture.outputType],
    scenario: fixture.eventType,
    outputType: fixture.outputType,
    versionType: fixture.visibility,
    sources,
    versions: [{
      id: randomUUID(),
      text: draft,
      label: "Original",
      createdAt: now,
    }],
  };
}

function reviewBody(fixture, draft, sources, reviewId) {
  return {
    reviewId,
    draftText: draft,
    outputType: fixture.outputType,
    eventType: fixture.eventType,
    scenario: fixture.eventType,
    visibility: fixture.visibility,
    versionType: fixture.visibility,
    selectedTypes: [fixture.outputType],
    dealStatus: "",
    sources,
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
    publicSearch: false,
  };
}

function stampFrom(body, health) {
  const meta = body?.meta && typeof body.meta === "object" ? body.meta : {};
  return {
    pipelineVersion: meta.pipelineVersion ?? null,
    build: meta.build ?? null,
    pipelineStamp: meta.pipelineStamp ?? null,
    contentStamp: meta.contentStamp ?? null,
    healthBuild: health?.build ?? null,
    healthVersion: health?.version ?? null,
    healthAuthMode: health?.authMode ?? null,
  };
}

function noteRows(card, kind, list) {
  return (Array.isArray(list) ? list : []).map((row) => ({
    kind,
    rule: row?.ruleId || row?.concernCode || row?.rule || "",
    note: String(row?.note || row?.concernText || row?.message || "").replace(/\s+/g, " ").trim(),
  }));
}

function cardsForFixture(body, fixture) {
  if (!fixture.detail) return cardsFromBody(body);
  const rows = Array.isArray(body?.statements) ? body.statements : [];
  return detailCards(body).map((card, index) => {
    const qc = rows[index]?.qcCard && typeof rows[index].qcCard === "object" ? rows[index].qcCard : {};
    return {
      ...card,
      notes: [
        ...noteRows(qc, "house", qc.houseStyleConcerns),
        ...noteRows(qc, "editorial", qc.editorialConcerns),
        ...noteRows(qc, "caution", qc.complianceConcerns),
      ],
    };
  });
}

function faultSlice(body) {
  const rows = Array.isArray(body?.statements) ? body.statements : [];
  const reading = body?.reading && typeof body.reading === "object" ? body.reading : {};
  const clip = (value) => String(value || "").replace(/\s+/g, " ").trim();
  return {
    writerFeedback: typeof reading.writerFeedback === "string" ? reading.writerFeedback : null,
    writerFeedbackStatus: reading.writerFeedbackStatus ?? null,
    writerFeedbackRefusal: reading.writerFeedbackRefusal ?? null,
    writerFeedbackRefused: typeof reading.writerFeedbackRefused === "string" ? clip(reading.writerFeedbackRefused) : null,
    writerFeedbackAttempts: Array.isArray(reading.writerFeedbackAttempts)
      ? reading.writerFeedbackAttempts.map((row) => ({
        reason: row?.reason ?? null,
        text: clip(row?.text),
      }))
      : null,
    cards: rows.map((row, index) => {
      const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
      return {
        sentenceId: `S${index + 1}`,
        sentence: clip(card.statement || row?.text),
        sentenceState: card.sentenceState || card.statementVerdict?.state || "",
        label: card.sentenceLabel || card?.combinedVerdict?.label || "",
        bucket: card.readingNote?.bucket || "",
        setBy: card.setBy || card.statementVerdict?.setBy || null,
        silences: Array.isArray(card.silences) ? card.silences : [],
        noteRejections: Array.isArray(card.noteRejections) ? card.noteRejections : [],
        wordingNoteWithheld: card.wordingNoteWithheld || null,
        facts: (Array.isArray(card.readingFacts) ? card.readingFacts : []).map((fact) => ({
          kind: fact?.kind || "",
          surface: fact?.surface || "",
          status: fact?.status || "",
        })),
        house: (Array.isArray(card.houseStyleConcerns) ? card.houseStyleConcerns : []).map((concern) => ({
          rule: concern?.concernCode || concern?.rule || "",
          note: clip(concern?.note || concern?.text),
          judgement: concern?.judgement === true,
        })),
      };
    }),
  };
}

function consistencyOf(body) {
  const consistency = body?.consistency && typeof body.consistency === "object" ? body.consistency : {};
  const clip = (value) => String(value || "").replace(/\s+/g, " ").trim();
  return {
    pairs: (Array.isArray(consistency.pairs) ? consistency.pairs : []).map((pair) => ({
      leftId: pair.leftId || "",
      rightId: pair.rightId || "",
      leftName: pair.leftName || "",
      rightName: pair.rightName || "",
      leftQuote: clip(pair.leftQuote),
      rightQuote: clip(pair.rightQuote),
      note: clip(pair.note),
      kind: pair.kind || "",
      subject: pair.subject || "",
      sourceSupports: clip(pair.sourceSupports),
    })),
    lines: (Array.isArray(consistency.lines) ? consistency.lines : []).map((line) => ({
      id: line.id,
      name: line.name || "",
      dropped: line.dropped === true,
      statementIndex: line.statementIndex,
      text: clip(line.text),
    })),
    findCalls: Number.isFinite(consistency.findCalls) ? consistency.findCalls : null,
    addedCostUsd: Number.isFinite(Number(consistency.addedCostUsd)) ? Number(consistency.addedCostUsd) : null,
    findCostUsd: Number.isFinite(Number(consistency.call?.costUsd)) ? Number(consistency.call.costUsd) : null,
  };
}

function writeOutputs(fixture, record) {
  const overrideDir = typeof process.env.PREVIEW_REVIEW_OUT_DIR === "string" ? process.env.PREVIEW_REVIEW_OUT_DIR.trim() : "";
  const overrideBase = typeof process.env.PREVIEW_REVIEW_OUT_BASE === "string" ? process.env.PREVIEW_REVIEW_OUT_BASE.trim() : "";
  const dir = overrideDir
    ? path.resolve(ROOT, overrideDir)
    : (fixture.outDir ? path.resolve(ROOT, fixture.outDir) : OUT_DIR);
  const base = overrideBase || fixture.outBase;
  mkdirSync(dir, { recursive: true });
  const stored = { ...record };
  if (fixture.skipResponse) delete stored.response;
  const json = `${JSON.stringify(stored, null, 2)}\n`;
  assertSafeToWrite(json);
  writeFileSync(path.join(dir, `${base}.json`), json);
  if (fixture.skipSummary) return;
  const lines = [];
  lines.push("# B708 Calloway on the deployed preview");
  lines.push("");
  lines.push(`Test user ${PREVIEW_TEST_USER_ID}. Email on the account response: ${record.probe?.email || "(missing)"}.`);
  lines.push(`Backend ${PREVIEW_BACKEND}.`);
  lines.push(`Origin ${PREVIEW_ORIGIN}.`);
  lines.push(`Estimate USD ${record.estimateUsd} from ${record.estimateSource}. Cap USD ${record.capUsd}.`);
  lines.push(record.crossedCap ? "Cap crossed. The review was not sent." : "Cap not crossed before the review was sent.");
  lines.push(`Route USD ${record.cost?.routeUsd ?? "(missing)"}. List USD ${record.cost?.listUsd ?? "(missing)"}.`);
  lines.push(`Calls ${record.cost?.calls ?? "(missing)"}. Unpriced calls ${record.cost?.unpricedCalls ?? "(missing)"}.`);
  lines.push(`Input tokens ${record.cost?.inputTokens ?? "(missing)"}. Cached input tokens ${record.cost?.cachedInputTokens ?? "(missing)"}. Output tokens ${record.cost?.outputTokens ?? "(missing)"}.`);
  lines.push(`Cache: ${record.cache}`);
  lines.push(`Pipeline version ${record.stamp?.pipelineVersion ?? "(missing)"}. Build commit ${record.stamp?.build?.commit ?? "(missing)"}. Content stamp on the response ${record.stamp?.pipelineStamp || record.stamp?.contentStamp || "(absent)"}.`);
  lines.push(`Health commit ${record.stamp?.healthBuild?.commit ?? "(missing)"}. Health auth ${record.stamp?.healthAuthMode ?? "(missing)"}.`);
  lines.push(`Spend on this account before USD ${record.spentBefore ?? "(missing)"}, after USD ${record.spentAfter ?? "(missing)"}.`);
  lines.push(`Wall clock ${record.wallClock?.start} to ${record.wallClock?.end}, ${record.wallClock?.totalMinutes} minutes.`);
  lines.push("");
  lines.push("## Card colours");
  lines.push("");
  if (!record.cards?.length) lines.push("No cards.");
  for (const card of record.cards || []) {
    lines.push(`- ${card.sentenceId}: ${card.colour}. ${card.label}. ${card.sentence}`);
  }
  lines.push("");
  writeFileSync(path.join(OUT_DIR, "summary.md"), `${lines.join("\n")}\n`);
}

function detailCards(body) {
  const rows = Array.isArray(body?.statements) ? body.statements : [];
  return rows.map((row, index) => {
    const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
    const excerpt = typeof card.primaryExcerptText === "string" && card.primaryExcerptText.trim()
      ? card.primaryExcerptText.trim()
      : (typeof card.primaryExcerpt === "string" ? card.primaryExcerpt.trim() : "");
    return {
      sentenceId: `S${index + 1}`,
      sentence: card.statement || row?.text || "",
      colour: colourOf(card),
      label: card.sentenceLabel || card?.combinedVerdict?.label || "",
      shownTone: card.summaryClass?.cardTone || "",
      storedTone: card.combinedVerdict?.tone || "",
      reason: card.shownReason || "",
      fix: card.conflictProposal?.proposedChange || card.suggestedImprovement || card.editorialSuggestedDirection || "",
      excerpt,
      bucket: card.readingNote?.bucket || "",
      note: card.readingNote?.text || "",
    };
  });
}

async function runOneReview(fixture) {
  const loaded = await loadInputs(fixture);
  const draft = loaded.draft;
  const sources = loaded.sources;
  const reviewId = randomUUID();
  const ownerKey = randomUUID();
  const state = editorState(fixture, draft, sources);
  const saved = await previewJson("/api/review-state", {
    method: "POST",
    timeoutMs: 30000,
    headers: {
      "content-type": "application/json",
      "x-owner-key": ownerKey,
    },
    body: JSON.stringify({ reviewId, state }),
  });
  if (saved.status !== 200) {
    throw new Error(`text create returned ${saved.status} ${saved.body?.error || ""}`.trim());
  }
  const listed = await previewJson("/api/texts", { method: "GET", timeoutMs: 30000 });
  if (listed.status !== 200) throw new Error(`text list returned ${listed.status}`);
  const texts = Array.isArray(listed.body?.texts) ? listed.body.texts : [];
  if (!texts.find((row) => row?.reviewId === reviewId)) {
    throw new Error("the new text is not on the test user's list. No review was started.");
  }
  console.log(`${fixture.name} text created reviewId ${reviewId}. texts on this account ${texts.length}`);
  const health = await previewJson("/api/health", { method: "GET", timeoutMs: 20000 });
  const reviewStarted = Date.now();
  const review = await previewJson("/api/analyse-statements", {
    method: "POST",
    timeoutMs: 240000,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(reviewBody(fixture, draft, sources, reviewId)),
  });
  const reviewMs = Date.now() - reviewStarted;
  const spend = review.body?.meta?.llmSpend && typeof review.body.meta.llmSpend === "object"
    ? review.body.meta.llmSpend
    : null;
  const priced = listUsd(spend);
  const routeUsd = spend && Number.isFinite(Number(spend.costUsd)) ? Math.round(Number(spend.costUsd) * 1e6) / 1e6 : null;
  const ended = new Date();
  const stored = {
    ...state,
    lastAnalysedAt: ended.toISOString(),
    analysisResult: review.body,
  };
  await previewJson("/api/review-state", {
    method: "POST",
    timeoutMs: 30000,
    headers: {
      "content-type": "application/json",
      "x-owner-key": ownerKey,
    },
    body: JSON.stringify({ reviewId, state: stored }),
  });
  if (review.status !== 200 || review.body?.ok === false) {
    throw new Error(`${fixture.name} review returned ${review.status} ${review.body?.error || ""}`.trim());
  }
  return {
    fixture: fixture.name,
    reviewId,
    reviewMs,
    routeUsd,
    listUsd: priced.listUsd,
    calls: spend?.calls ?? null,
    unpricedCalls: spend?.unpricedCalls ?? null,
    inputTokens: spend?.inputTokens ?? null,
    cachedInputTokens: spend?.cachedInputTokens ?? null,
    outputTokens: spend?.outputTokens ?? null,
    byModel: spend?.byModel ?? null,
    pipelineVersion: review.body?.meta?.pipelineVersion ?? null,
    build: review.body?.meta?.build ?? null,
    healthCommit: health.status === 200 ? health.body?.build?.commit ?? null : null,
    cards: detailCards(review.body),
  };
}

function writeB707(record) {
  const dir = path.join(ROOT, "scripts/diagnostic/b707");
  mkdirSync(dir, { recursive: true });
  const json = `${JSON.stringify(record, null, 2)}\n`;
  assertSafeToWrite(json);
  writeFileSync(path.join(dir, "live.json"), json);
  const lines = [];
  lines.push("# B707 live check on the deployed preview");
  lines.push("");
  lines.push(`Deployed commit ${record.healthCommit || "(missing)"}.`);
  lines.push(`Estimate USD ${record.estimateUsd}. Cap USD ${record.capUsd}. Route USD ${record.routeUsd}.`);
  lines.push(`Estimate source: ${record.estimateSource}`);
  lines.push("Choosing the quarterly report as governing is a browser step. It is not a backend call. That item was skipped.");
  lines.push("");
  for (const run of record.runs) {
    lines.push(`## ${run.fixture}`);
    lines.push("");
    lines.push(`Route USD ${run.routeUsd ?? "(missing)"}. List USD ${run.listUsd ?? "(missing)"}. Calls ${run.calls ?? "(missing)"}.`);
    lines.push(`Health commit ${run.healthCommit || "(missing)"}. Pipeline ${run.pipelineVersion || "(missing)"}.`);
    for (const card of run.cards) {
      const same = card.shownTone && card.storedTone ? card.shownTone === card.storedTone : card.colour === (card.storedTone === "none" ? "green" : card.storedTone);
      lines.push(`- ${card.sentenceId}: ${card.colour}. ${card.label}. stored ${card.storedTone || "(missing)"} shown ${card.shownTone || "(missing)"}. colours match ${same}.`);
      lines.push(`  ${card.sentence}`);
      if (card.reason) lines.push(`  ${card.reason}`);
      if (card.fix) lines.push(`  fix: ${card.fix}`);
    }
    lines.push("");
  }
  writeFileSync(path.join(dir, "live-summary.md"), `${lines.join("\n")}\n`);
}

async function runB707(started) {
  const fixtures = [requireFixture("calloway"), requireFixture("ostara")];
  const estimate = Math.round(fixtures.reduce((sum, row) => sum + row.estimateUsd, 0) * 1000) / 1000;
  const source = fixtures.map((row) => `${row.name} USD ${row.estimateUsd} from ${row.estimateSource}`).join("; ");
  console.log(`b707 estimate USD ${estimate}. cap USD ${B707_CAP_USD}. ${source}`);
  if (estimate > B707_CAP_USD) {
    throw new Error(`estimate USD ${estimate} is over the cap USD ${B707_CAP_USD}. No review was started.`);
  }
  const probe = await probeAccount();
  if (probe.status !== 200) throw new Error(`account probe returned ${probe.status} ${probe.error || ""}`.trim());
  if (probe.email !== PREVIEW_TEST_EMAIL) {
    throw new Error(`account email is not the preview test user (${probe.email || "missing"}). No text was created.`);
  }
  const runs = [];
  let spent = 0;
  for (const fixture of fixtures) {
    const remaining = fixtures.slice(runs.length).reduce((sum, row) => sum + row.estimateUsd, 0);
    if (spent + remaining > B707_CAP_USD) {
      throw new Error(`spent USD ${spent} plus the remaining estimate USD ${remaining} is over the cap. The next review was not started.`);
    }
    const run = await runOneReview(fixture);
    runs.push(run);
    spent = Math.round((spent + (Number(run.routeUsd) || 0)) * 1e6) / 1e6;
    console.log(`${fixture.name} route USD ${run.routeUsd} running total USD ${spent}`);
    if (spent > B707_CAP_USD) {
      throw new Error(`route USD ${spent} crossed the cap USD ${B707_CAP_USD} after ${fixture.name}.`);
    }
  }
  const ended = new Date();
  const record = {
    started: started.toISOString(),
    ended: ended.toISOString(),
    testUserId: PREVIEW_TEST_USER_ID,
    backend: PREVIEW_BACKEND,
    origin: PREVIEW_ORIGIN,
    estimateUsd: estimate,
    estimateSource: source,
    capUsd: B707_CAP_USD,
    routeUsd: spent,
    healthCommit: runs[0]?.healthCommit || null,
    runs,
  };
  writeB707(record);
  console.log(`b707 wrote live.json route USD ${spent}`);
}

async function main() {
  const started = new Date();
  const arg = process.argv[2] || "";
  if (arg === "--probe") {
    const probe = await probeAccount();
    console.log(`probe status ${probe.status} email ${probe.email || "(none)"} error ${probe.error || "(none)"}`);
    if (probe.status !== 200) throw new Error(`account probe returned ${probe.status}`);
    if (probe.email !== PREVIEW_TEST_EMAIL) {
      throw new Error(`account email is not the preview test user (${probe.email || "missing"})`);
    }
    console.log(`allowance USD ${probe.account.allowanceUsd} spent USD ${probe.account.spentThisMonthUsd} admin ${probe.account.isAdmin}`);
    return;
  }
  if (arg === "b707") {
    await runB707(started);
    return;
  }
  const fixture = requireFixture(arg);
  console.log(`estimate USD ${fixture.estimateUsd} from ${fixture.estimateSource}. cap USD ${fixture.capUsd}`);
  if (fixture.estimateUsd > fixture.capUsd) {
    throw new Error(`estimate USD ${fixture.estimateUsd} is over the cap USD ${fixture.capUsd}. No review was started.`);
  }
  const probe = await probeAccount();
  console.log(`probe status ${probe.status} email ${probe.email || "(none)"}`);
  if (probe.status !== 200) throw new Error(`account probe returned ${probe.status} ${probe.error || ""}`.trim());
  if (probe.email !== PREVIEW_TEST_EMAIL) {
    throw new Error(`account email is not the preview test user (${probe.email || "missing"}). No text was created.`);
  }
  const spentBefore = probe.account.spentThisMonthUsd;
  const loaded = await loadInputs(fixture);
  const runFixture = {
    ...fixture,
    outputType: loaded.outputType || fixture.outputType,
    eventType: loaded.eventType || fixture.eventType,
    visibility: loaded.visibility || fixture.visibility,
  };
  const draft = loaded.draft;
  const sources = loaded.sources;
  const reviewId = randomUUID();
  const ownerKey = randomUUID();
  const state = editorState(runFixture, draft, sources);
  const saved = await previewJson("/api/review-state", {
    method: "POST",
    timeoutMs: 30000,
    headers: {
      "content-type": "application/json",
      "x-owner-key": ownerKey,
    },
    body: JSON.stringify({ reviewId, state }),
  });
  if (saved.status !== 200) {
    throw new Error(`text create returned ${saved.status} ${saved.body?.error || ""}`.trim());
  }
  const listed = await previewJson("/api/texts", { method: "GET", timeoutMs: 30000 });
  if (listed.status !== 200) throw new Error(`text list returned ${listed.status}`);
  const texts = Array.isArray(listed.body?.texts) ? listed.body.texts : [];
  const mine = texts.find((row) => row?.reviewId === reviewId);
  if (!mine) throw new Error("the new text is not on the test user's list. No review was started.");
  console.log(`text created reviewId ${reviewId}. texts on this account ${texts.length}`);

  const health = await previewJson("/api/health", { method: "GET", timeoutMs: 20000 });
  const reviewStarted = Date.now();
  const review = await previewJson("/api/analyse-statements", {
    method: "POST",
    timeoutMs: 240000,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(reviewBody(runFixture, draft, sources, reviewId)),
  });
  const reviewMs = Date.now() - reviewStarted;
  const spend = review.body?.meta?.llmSpend && typeof review.body.meta.llmSpend === "object"
    ? review.body.meta.llmSpend
    : null;
  if (!spend) console.error("[preview-review] the response has no llmSpend");
  const priced = listUsd(spend);
  if (priced.missingModels.length) {
    console.error(`[preview-review] list USD not computed: ${priced.missingModels.join(", ")}`);
  }
  const routeUsd = spend && Number.isFinite(Number(spend.costUsd)) ? Math.round(Number(spend.costUsd) * 1e6) / 1e6 : null;
  const after = await probeAccount();
  const cards = cardsForFixture(review.body, fixture);
  const stamp = stampFrom(review.body, health.status === 200 ? health.body : null);
  const ended = new Date();
  const totalMinutes = Math.round(((ended.getTime() - started.getTime()) / 60000) * 10) / 10;
  const record = {
    fixture: fixture.name,
    testUserId: PREVIEW_TEST_USER_ID,
    reviewId,
    backend: PREVIEW_BACKEND,
    origin: PREVIEW_ORIGIN,
    estimateUsd: fixture.estimateUsd,
    estimateSource: fixture.estimateSource,
    capUsd: fixture.capUsd,
    crossedCap: routeUsd != null && routeUsd > fixture.capUsd,
    cache: "The script does not set QC_LLM_CACHE. The deployed preview keeps its own memory cache, default on. These figures are the provider cache on the response, not a local disk cache.",
    probe: probe.account,
    spentBefore,
    spentAfter: after.status === 200 ? after.account.spentThisMonthUsd : null,
    textCountOnAccount: texts.length,
    reviewStatus: review.status,
    reviewOk: review.status === 200 && review.body?.ok !== false,
    reviewMs,
    reviewError: review.body?.error || "",
    cards,
    consistency: fixture.detail ? consistencyOf(review.body) : undefined,
    faults: fixture.detail ? faultSlice(review.body) : undefined,
    stamp,
    cost: {
      routeUsd,
      listUsd: priced.listUsd,
      missingModels: priced.missingModels,
      calls: spend?.calls ?? null,
      unpricedCalls: spend?.unpricedCalls ?? null,
      unpricedModels: spend?.unpricedModels ?? null,
      inputTokens: spend?.inputTokens ?? null,
      cachedInputTokens: spend?.cachedInputTokens ?? null,
      outputTokens: spend?.outputTokens ?? null,
      byModel: spend?.byModel ?? null,
    },
    wallClock: {
      start: started.toISOString(),
      end: ended.toISOString(),
      totalMinutes,
    },
    response: review.body,
  };
  writeOutputs(fixture, record);
  const stored = {
    ...state,
    lastAnalysedAt: ended.toISOString(),
    analysisResult: review.body,
  };
  const second = await previewJson("/api/review-state", {
    method: "POST",
    timeoutMs: 30000,
    headers: {
      "content-type": "application/json",
      "x-owner-key": ownerKey,
    },
    body: JSON.stringify({ reviewId, state: stored }),
  });
  console.log(`review status ${review.status} ok ${record.reviewOk} ms ${reviewMs} route USD ${routeUsd ?? "(missing)"}`);
  console.log(`stored review on the text: ${second.status} ${second.body?.error || ""}`.trim());
  for (const card of cards) {
    console.log(`${card.sentenceId} ${card.colour} ${card.label}`);
  }
  console.log(`stamp pipeline ${stamp.pipelineVersion || "(missing)"} build ${stamp.build?.commit || "(missing)"} content ${stamp.pipelineStamp || stamp.contentStamp || "(absent)"}`);
  console.log(`health ${stamp.healthBuild?.commit || "(missing)"} auth ${stamp.healthAuthMode || "(missing)"}`);
  console.log(`spent before ${spentBefore} after ${record.spentAfter}`);
  if (review.status !== 200 || review.body?.ok === false) {
    throw new Error(`review returned ${review.status} ${review.body?.error || ""}`.trim());
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main()
    .catch((err) => {
      console.error(redactPreviewError(err));
      process.exitCode = 1;
    })
    .finally(() => revokePreviewSessions());
}
