/**
 * B713. Local handler, preview database, cache off.
 * Calloway consistency fixture, two runs. Lumio, one run. Norvane, two runs.
 * Stops before a run whose estimate would pass USD 2.20.
 *
 *   node scripts/diagnostic/b713/live.mjs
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
process.env.QC_LLM_CACHE = "0";
process.env.BRIGHTLINE_EDITORIAL_REVIEW = "1";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const EXAMPLES = path.resolve(FRONTEND, "src/modules/examples/content");
const FIXTURE = path.resolve(ROOT, "scripts/live/fixtures/calloway-consistency");
const CAP_USD = 2.2;
const TEST_USER = "user_3NNKfbKM5XNd6JicZRhJE0H0BIq";

const ESTIMATE = {
  "calloway-consistency": 0.45,
  "lumio-press-release": 0.36,
  "norvane-q3": 0.40,
};

const PLAN = [
  { key: "calloway-consistency", runs: 2 },
  { key: "lumio-press-release", runs: 1 },
  { key: "norvane-q3", runs: 2 },
];

const RECITAL = /\bEBITDA\b|patient volume|clinic count|\brevalu/i;

function money(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

function textFile(name, dir) {
  return readFileSync(path.join(dir, name), "utf8");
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

function cardOf(row, index) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  return {
    sentenceId: row?.lineId || `S${index + 1}`,
    index: card.index ?? index,
    sentence: String(card.statement || row?.text || "").replace(/\s+/g, " ").trim(),
    colour: card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "",
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    reason: String(card.shownReason || card.evidenceSummary || "").replace(/\s+/g, " ").trim(),
  };
}

function firstSentence(text) {
  const body = String(text || "").replace(/\s+/g, " ").trim();
  const cut = body.search(/[.?!](\s|$)/);
  return cut >= 0 ? body.slice(0, cut + 1) : body;
}

function opensOnClaim(reason, pattern) {
  const text = String(reason || "").replace(/\s+/g, " ").trim();
  const first = firstSentence(text);
  if (!text || RECITAL.test(text)) return false;
  if (/^The source\b/i.test(first)) return false;
  return pattern.test(first);
}

function pairTheme(pair) {
  const quotes = `${pair?.leftQuote || ""} ${pair?.rightQuote || ""}`;
  if (/12\s*%/.test(quotes) && /8\.4/.test(quotes)) return "12-vs-8.4";
  if (/Haldor Wind/i.test(quotes) && /Haldor Energy/i.test(quotes)) return "haldor-name";
  if (/412/.test(quotes) && /421/.test(quotes)) return "412-vs-421";
  if (/22/.test(quotes) && /million/i.test(quotes)) return "restatement-22";
  return "other";
}

function callowayCheck(run) {
  const pairs = run?.pairs || [];
  const themes = pairs.map(pairTheme);
  const expected = ["12-vs-8.4", "haldor-name", "412-vs-421"];
  const extra = themes.filter((theme) => !expected.includes(theme));
  const missing = expected.filter((theme) => !themes.includes(theme));
  const nav = pairs.find((pair) => pairTheme(pair) === "412-vs-421");
  const support = /412/.test(String(nav?.sourceSupports || ""));
  return {
    pass: pairs.length === 3 && missing.length === 0 && extra.length === 0 && support,
    themes,
    support: nav?.sourceSupports || "",
    missing,
    extra,
  };
}

function norvaneCheck(run) {
  const byId = new Map((run?.cards || []).map((card) => [card.sentenceId, card]));
  const rows = [
    ["S5", /management|embed|utili[sz]ation|staffing|quality of care/i],
    ["S6", /priorit|ramp|standard/i],
    ["S7", /structural demand|value creation|organic expansion|physiotherapy|outpatient/i],
  ].map(([id, pattern]) => {
    const card = byId.get(id);
    const reason = card?.reason || "";
    return {
      id,
      pass: opensOnClaim(reason, pattern),
      reason,
      first: firstSentence(reason),
    };
  });
  return { pass: rows.every((row) => row.pass), rows };
}

function estimateTotal() {
  return money(PLAN.reduce((sum, item) => sum + ESTIMATE[item.key] * item.runs, 0));
}

async function previewSql() {
  const { neon } = await import("@neondatabase/serverless");
  const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
  if (!url) throw new Error("preview database url is missing");
  return neon(url);
}

async function loadNorvane(sql) {
  const state = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["634ce4cd-5177-4671-ad9e-c50dc8732e0a"],
  ))[0]?.state;
  if (!state) return { skip: "Norvane preview row is missing." };
  const version = (state.versions || []).find((item) => /embed the new clinics/i.test(item.text || item.draftText || ""));
  const draft = version?.text || version?.draftText || "";
  const sources = (state.sources || [])
    .filter((source) => typeof source.text === "string" && source.text.trim())
    .map((source, index) => ({
      id: source.id || `b713-norvane-${index + 1}`,
      name: source.name || source.title || "Norvane source",
      text: source.text,
      role: source.role || "facts",
      mimeType: "text/plain",
      publicationState: source.publicationState || "restricted",
    }));
  if (!draft || !sources.length) return { skip: "Norvane version or source text is missing." };
  return {
    draft,
    sources,
    outputType: state.selectedTypes?.[0] || "investor_letter",
    eventType: state.scenario || "DIRECT_INVESTMENT_REVALUATION",
    visibility: state.versionType || "complete",
  };
}

function jobsOf(norvane) {
  return {
    "calloway-consistency": {
      draft: textFile("draft.txt", FIXTURE),
      sources: [{
        id: "b713-calloway-txt",
        name: "Calloway Infrastructure Partners III Q3 2026",
        text: textFile("source.txt", FIXTURE),
        role: "facts",
        mimeType: "text/plain",
        publicationState: "restricted",
      }],
      outputType: "reporting_commentary",
      eventType: "PORTFOLIO_UPDATE",
      visibility: "complete",
    },
    "lumio-press-release": {
      draft: textFile("lumio-draft.txt", EXAMPLES),
      sources: [{
        id: "b713-lumio-brief",
        name: "Lumio Kettle product brief",
        text: textFile("lumio-brief.txt", EXAMPLES),
        role: "facts",
        mimeType: "text/plain",
        publicationState: "restricted",
      }],
      outputType: "press_release",
      eventType: "GENERAL",
      visibility: "public",
    },
    "norvane-q3": norvane,
  };
}

async function main() {
  const started = new Date();
  const estimateUsd = estimateTotal();
  console.log(`estimate USD ${estimateUsd.toFixed(4)} cap USD ${CAP_USD.toFixed(2)}`);
  console.log("calloway-consistency 0.45 x 2 = 0.90 (B715 Calloway one run about 0.34, planted draft is longer)");
  console.log("lumio-press-release 0.36 x 1 (B715 estimate per review)");
  console.log("norvane-q3 0.40 x 2 = 0.80 (B715 two-run route was 0.707988)");
  if (estimateUsd > CAP_USD) {
    throw new Error(`estimate USD ${estimateUsd.toFixed(4)} would pass the USD ${CAP_USD.toFixed(2)} cap. Not started.`);
  }

  mkdirSync(__dirname, { recursive: true });
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const stamp = reviewContentStamp();
  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") throw new Error(`refusing to review: database target is ${target.label}, not preview`);

  const sql = await previewSql();
  const norvane = await loadNorvane(sql);
  const jobs = jobsOf(norvane);

  const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const analyse = (await import("../../../api/analyse-statements.js")).default;
  const account = {
    id: TEST_USER,
    email: "brightline-test+clerk_test@example.com",
    name: "Brightline Test",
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
  armSpendCap(CAP_USD);

  const runs = [];
  const skipped = [];
  let routeUsd = 0;
  let calls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedInputTokens = 0;
  let failed = "";
  try {
    for (const item of PLAN) {
      const job = jobs[item.key];
      if (job?.skip) {
        skipped.push({ key: item.key, reason: job.skip });
        console.log(`skip ${item.key}: ${job.skip}`);
        continue;
      }
      const need = money(ESTIMATE[item.key] * item.runs);
      if (money(routeUsd + need) > CAP_USD) {
        skipped.push({ key: item.key, reason: `estimate USD ${need.toFixed(4)} would pass the USD ${CAP_USD.toFixed(2)} cap (spent USD ${routeUsd.toFixed(4)})` });
        console.log(`stop before ${item.key}: estimate would cross the cap`);
        continue;
      }
      for (let pass = 1; pass <= item.runs; pass += 1) {
        const res = resOf();
        const t0 = Date.now();
        await analyse({
          method: "POST",
          headers: { origin: "http://localhost:5173", authorization: "Bearer b713" },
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
        const wallMs = Date.now() - t0;
        const body = res.body || {};
        const spend = body?.meta?.llmSpend || {};
        const cost = money(spend.costUsd);
        routeUsd = money(routeUsd + cost);
        calls += Number(spend.calls) || 0;
        inputTokens += Number(spend.inputTokens) || 0;
        outputTokens += Number(spend.outputTokens) || 0;
        cachedInputTokens += Number(spend.cachedInputTokens) || 0;
        const consistency = body.consistency && typeof body.consistency === "object" ? body.consistency : {};
        const run = {
          key: item.key,
          run: pass,
          ok: res.statusCode === 200 && body.ok !== false,
          status: res.statusCode,
          error: body.error || body.message || "",
          wallMs,
          routeUsd: cost,
          calls: spend.calls ?? null,
          inputTokens: spend.inputTokens ?? null,
          outputTokens: spend.outputTokens ?? null,
          cachedInputTokens: spend.cachedInputTokens ?? null,
          consistencyStatus: consistency.status || "",
          consistencyCount: body?.meta?.reviewSummary?.consistencyCount ?? consistency.count ?? null,
          consistencyCall: consistency.call || null,
          pairs: Array.isArray(consistency.pairs) ? consistency.pairs : [],
          dropped: Array.isArray(consistency.dropped) ? consistency.dropped : [],
          lines: (Array.isArray(consistency.lines) ? consistency.lines : []).map((line) => ({
            id: line.id,
            dropped: line.dropped === true,
            statementIndex: line.statementIndex,
            text: String(line.text || "").replace(/\s+/g, " ").trim(),
          })),
          writerFeedback: String(body?.reading?.writerFeedback || "").replace(/\s+/g, " ").trim(),
          readiness: body?.meta?.reviewSummary?.readiness || "",
          cards: (Array.isArray(body.statements) ? body.statements : []).map(cardOf),
        };
        runs.push(run);
        console.log(`${item.key} run ${pass} ${run.ok ? "ok" : "FAIL"} route USD ${cost.toFixed(4)} total ${routeUsd.toFixed(4)} pairs ${run.pairs.length} consistency ${run.consistencyCall?.costUsd ?? "n/a"} in ${run.consistencyCall?.ms ?? "n/a"} ms`);
        if (!run.ok) throw new Error(`${item.key} run ${pass} failed: ${run.error || res.statusCode}`);
      }
    }
  } catch (err) {
    failed = err?.message || String(err);
    console.error(failed);
  } finally {
    disarmSpendCap();
  }

  const ended = new Date();
  const calloway = runs.filter((row) => row.key === "calloway-consistency").map((row) => ({
    run: row.run,
    ...callowayCheck(row),
  }));
  const norvaneRuns = runs.filter((row) => row.key === "norvane-q3").map((row) => ({
    run: row.run,
    ...norvaneCheck(row),
  }));
  const payload = {
    started: started.toISOString(),
    ended: ended.toISOString(),
    minutes: Math.round(((ended - started) / 60000) * 10) / 10,
    stamp,
    estimateUsd,
    capUsd: CAP_USD,
    routeUsd,
    calls,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    database: "preview",
    cache: "off",
    testUser: TEST_USER,
    failed,
    skipped,
    calloway,
    norvane: norvaneRuns,
    runs,
  };
  writeFileSync(path.join(__dirname, "live.json"), JSON.stringify(payload, null, 2));
  console.log(`wrote live.json stamp ${stamp} route USD ${routeUsd.toFixed(4)} failed=${failed || "no"}`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
