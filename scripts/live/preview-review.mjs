/**
 * B708. Create one fixture text as the preview test user, run one Review on
 * the deployed preview, and save the response.
 *
 *   node scripts/live/preview-review.mjs calloway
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
  },
};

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

function readFixtureText(fileName) {
  const filePath = path.join(FIXTURE_DIR, fileName);
  const text = readFileSync(filePath, "utf8");
  if (!text.trim()) throw new Error(`${fileName} is empty`);
  return text;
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

function editorState(fixture, draft, sourceText) {
  const now = new Date().toISOString();
  return {
    draftText: draft,
    textName: "B708 Calloway",
    selectedTypes: [fixture.outputType],
    scenario: fixture.eventType,
    outputType: fixture.outputType,
    versionType: fixture.visibility,
    sources: [{
      id: "b708-calloway-txt",
      name: fixture.sourceName,
      text: sourceText,
      role: "facts",
      mimeType: "text/plain",
      publicationState: "restricted",
    }],
    versions: [{
      id: randomUUID(),
      text: draft,
      label: "Original",
      createdAt: now,
    }],
  };
}

function reviewBody(fixture, draft, sourceText, reviewId) {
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
    sources: [{
      id: "b708-calloway-txt",
      name: fixture.sourceName,
      text: sourceText,
      role: "facts",
      mimeType: "text/plain",
      publicationState: "restricted",
    }],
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

function writeOutputs(fixture, record) {
  mkdirSync(OUT_DIR, { recursive: true });
  const json = `${JSON.stringify(record, null, 2)}\n`;
  assertSafeToWrite(json);
  writeFileSync(path.join(OUT_DIR, `${fixture.outBase}.json`), json);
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
  const draft = readFixtureText(fixture.draftFile);
  const sourceText = readFixtureText(fixture.sourceFile);
  const reviewId = randomUUID();
  const ownerKey = randomUUID();
  const state = editorState(fixture, draft, sourceText);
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
    body: JSON.stringify(reviewBody(fixture, draft, sourceText, reviewId)),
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
  const cards = cardsFromBody(review.body);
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
