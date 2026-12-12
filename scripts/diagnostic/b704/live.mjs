/**
 * B704. One live Review each of Harbourline, Calloway (plain text) and Ostara
 * plus Shopify, on the B702 test account. Preview database. Never Ben's texts.
 *
 *   node scripts/diagnostic/b704/live.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const EXAMPLES = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
const B702_FIX = path.resolve(__dirname, "../b702/fixtures");
const CAP_USD = 3;
const TEST_ACCOUNT = {
  id: "user_b702_test",
  email: "b702-test@brightline.example",
  name: "B702 Test Account",
};
const BEN_ACCOUNT = "user_3MEXd29Q5DiKgX1ExsWZy0HcYtW";
const EXPECTED_STAMP = "81fb402ada31691b";

function textFile(name) {
  return readFileSync(path.join(EXAMPLES, name), "utf8");
}

function resOf() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; },
  };
}

function colourOf(card) {
  const tone = card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "";
  if (tone === "red" || tone === "amber" || tone === "green" || tone === "none" || tone === "grey") {
    return tone === "none" ? "green" : tone;
  }
  return tone || "unknown";
}

function cardOf(row, index) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  return {
    sentenceId: `S${index + 1}`,
    sentence: card.statement || row?.text || "",
    colour: colourOf(card),
    storedColour: card?.summaryClass?.cardTone || "",
    screenColour: card?.combinedVerdict?.tone || "",
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    reason: card.shownReason || card.evidenceSummary || "",
    sentenceState: card.sentenceState || "",
    statusNeedsConfirm: card.statusNeedsConfirm === true,
    statusDependent: card.statusDependent === true,
    askGoverningSource: card.askGoverningSource === true,
  };
}

async function main() {
  const started = new Date();
  mkdirSync(__dirname, { recursive: true });
  if (!process.env.OPENAI_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    throw new Error("API keys are missing");
  }
  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") {
    throw new Error(`refusing to review: database target is ${target.label}, not preview`);
  }
  console.log(`[database] review target ${target.label}`);
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const analyse = (await import("../../../api/analyse-statements.js")).default;
  const stamp = reviewContentStamp();
  if (stamp !== EXPECTED_STAMP) throw new Error(`stamp moved to ${stamp}`);

  const account = {
    id: TEST_ACCOUNT.id,
    email: TEST_ACCOUNT.email,
    name: TEST_ACCOUNT.name,
    spelling: "UK",
    thousands: "comma",
    style_choices: null,
    monthly_allowance_usd: 500,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  setSqlOverrideForTests({
    query(text) {
      const q = String(text);
      if (q.includes("from accounts") || q.includes("into accounts") || q.includes("update accounts")) return [account];
      if (q.includes("llm_spend") || q.includes("spend_ledger") || q.includes("account_spend")) return [];
      if (q.includes("review_state") || q.includes("past_final") || q.includes("text_status")) return [];
      return [];
    },
  });
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));

  const b702 = JSON.parse(readFileSync(path.resolve(__dirname, "../b702/results.json"), "utf8"));
  const ostaraSaved = JSON.parse(readFileSync(path.join(ROOT, "lib/examples/saved/ostara-quarterly-check.json"), "utf8"));
  const ostaraDraft = b702.texts.find((row) => row.key === "ostara-shopify")?.draft || "";
  if (!ostaraDraft.includes("Shopify")) throw new Error("Ostara draft is missing the Shopify sentences");
  function job(label, draft, sources, outputType, eventType, visibility) {
    if (!draft || !sources.length) throw new Error(`${label} is missing a draft or a source`);
    return { textId: `b704-${label}`, draft, sources, outputType, eventType, visibility, label };
  }
  const jobs = [
    job(
      "harbourline-investor-letter",
      textFile("harbourline-draft.txt"),
      [
        { id: "b704-harbourline-press", name: "Kestrel Partners sale of Harbourline Foods", text: textFile("harbourline-press.txt"), role: "facts", mimeType: "text/plain", publicationState: "published_external" },
        { id: "b704-harbourline-distribution", name: "Kestrel Partners Fund IV distribution notice", text: textFile("harbourline-distribution.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
        { id: "b704-harbourline-quarterly", name: "Kestrel Partners Fund IV quarterly report, Q2 2026", text: textFile("harbourline-letter.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
      ],
      "investor_letter",
      "DIRECT_INVESTMENT_EXIT",
      "complete",
    ),
    job(
      "calloway-plain-text",
      readFileSync(path.join(B702_FIX, "calloway-draft.txt"), "utf8"),
      [{
        id: "b704-calloway-txt",
        name: "Calloway Infrastructure Partners III Q3 2026",
        text: readFileSync(path.join(B702_FIX, "calloway-source.txt"), "utf8"),
        role: "facts",
        mimeType: "text/plain",
        publicationState: "restricted",
      }],
      "reporting_commentary",
      "PORTFOLIO_UPDATE",
      "complete",
    ),
    job(
      "ostara-shopify",
      ostaraDraft,
      (ostaraSaved.review.sources || []).map((source) => ({
        id: source.id,
        name: source.displayName || source.label,
        text: source.text,
        role: "facts",
        mimeType: "text/plain",
        publicationState: source.publicationState || "restricted",
      })),
      "reporting_commentary",
      "OTHER_UPDATE",
      "complete",
    ),
  ];

  armSpendCap(CAP_USD);
  const runs = [];
  try {
    for (const job of jobs) {
      const t0 = Date.now();
      const res = resOf();
      await analyse({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b704" },
        body: {
          draftText: job.draft,
          outputType: job.outputType,
          eventType: job.eventType,
          scenario: job.eventType,
          visibility: job.visibility,
          versionType: job.visibility,
          dealStatus: "",
          sources: job.sources,
          evidenceEnabled: true,
          editorialEnabled: true,
          complianceEnabled: true,
          publicSearch: false,
        },
      }, res);
      const body = res.body || {};
      const spend = body?.meta?.llmSpend || {};
      const cards = (Array.isArray(body.statements) ? body.statements : []).map(cardOf);
      const run = {
        key: job.label,
        textId: job.textId,
        ms: Date.now() - t0,
        ok: res.statusCode === 200 && body.ok !== false,
        statusCode: res.statusCode,
        error: body.error || "",
        stamp: body?.meta?.pipelineStamp || body?.meta?.contentStamp || "",
        routeUsd: spend.costUsd ?? null,
        calls: spend.calls ?? null,
        inputTokens: spend.inputTokens ?? null,
        cachedInputTokens: spend.cachedInputTokens ?? null,
        outputTokens: spend.outputTokens ?? null,
        cards,
      };
      if (job.label === "ostara-shopify") {
        const sources = Array.isArray(body.sources) && body.sources.length ? body.sources : job.sources;
        writeFileSync(path.join(__dirname, "ostara.json"), `${JSON.stringify({
          sources,
          statements: body.statements || [],
        }, null, 2)}\n`);
      }
      runs.push(run);
      console.log(`${job.label} ${run.ok ? "ok" : "FAIL"} route USD ${Number(run.routeUsd || 0).toFixed(4)} ${run.ms} ms ${run.cards.length} cards`);
      for (const card of cards) {
        if (/doubled|12%|IRR|1\.3 billion|Danish|Portland|agreed to invest/i.test(card.sentence)) {
          console.log(`  ${card.sentenceId} ${card.label} screen=${card.screenColour} stored=${card.storedColour}`);
          console.log(`  ${card.reason.slice(0, 240)}`);
        }
      }
      if (run.governing) console.log("  governing", JSON.stringify(run.governing));
    }
  } finally {
    disarmSpendCap();
  }

  const ended = new Date();
  const out = {
    started: started.toISOString(),
    ended: ended.toISOString(),
    stamp,
    testAccount: TEST_ACCOUNT.id,
    benAccountNotReviewed: BEN_ACCOUNT,
    capUsd: CAP_USD,
    routeUsd: Math.round(runs.reduce((sum, run) => sum + (Number(run.routeUsd) || 0), 0) * 10000) / 10000,
    runs,
  };
  writeFileSync(path.join(__dirname, "results.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote results. route USD ${out.routeUsd}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
