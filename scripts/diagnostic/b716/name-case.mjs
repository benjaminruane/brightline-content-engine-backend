/**
 * B716 step 2. Calloway consistency, two runs. Local handler, preview
 * database, cache off. Stops before a run whose estimate would pass the
 * shared USD 6 cap for steps 2, 5 and 6.
 *
 *   node scripts/diagnostic/b716/name-case.mjs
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
const FIXTURE = path.resolve(ROOT, "scripts/live/fixtures/calloway-consistency");
const SHARED_CAP = 6;
const ONE_RUN = 0.45;
const RUNS = 2;
const TEST_USER = "user_3NNKfbKM5XNd6JicZRhJE0H0BIq";

function money(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

function textFile(name) {
  return readFileSync(path.join(FIXTURE, name), "utf8");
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
  const claimIndex = Number.isFinite(card.index) ? card.index : index;
  return {
    sentenceId: `S${claimIndex + 1}`,
    index: claimIndex,
    sentence: String(card.statement || row?.text || "").replace(/\s+/g, " ").trim(),
    colour: card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "",
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
  };
}

function pairTheme(pair) {
  const quotes = `${pair?.leftQuote || ""} ${pair?.rightQuote || ""} ${pair?.note || ""}`;
  if (/12\s*%/.test(quotes) && /8\.4/.test(quotes)) return "12-vs-8.4";
  if (/Haldor Wind/i.test(quotes) && /Haldor Energy/i.test(quotes)) return "haldor-name";
  if (/412/.test(quotes) && /421/.test(quotes)) return "412-vs-421";
  if (/22/.test(quotes) && /million/i.test(quotes)) return "restatement-22";
  if (/30 June/i.test(quotes) && /30 September/i.test(quotes)) return "dated-nav";
  return "other";
}

function check(run) {
  const pairs = run?.pairs || [];
  const themes = pairs.map(pairTheme);
  const expected = ["12-vs-8.4", "haldor-name", "412-vs-421"];
  const extra = themes.filter((theme) => !expected.includes(theme));
  const missing = expected.filter((theme) => !themes.includes(theme));
  const headline = pairs.find((pair) => pairTheme(pair) === "12-vs-8.4");
  const names = [headline?.leftName, headline?.rightName].filter(Boolean);
  return {
    pass: pairs.length === 3 && missing.length === 0 && extra.length === 0 && names.includes("Headline"),
    themes,
    missing,
    extra,
    headlineNames: names,
    pairs: pairs.map((pair) => ({
      theme: pairTheme(pair),
      leftName: pair.leftName,
      rightName: pair.rightName,
      leftQuote: pair.leftQuote,
      rightQuote: pair.rightQuote,
      note: pair.note,
      sourceSupports: pair.sourceSupports || "",
    })),
  };
}

async function main() {
  const estimateUsd = money(ONE_RUN * RUNS);
  console.log(`estimate USD ${estimateUsd.toFixed(4)} shared cap USD ${SHARED_CAP.toFixed(2)}`);
  console.log("calloway-consistency 0.45 x 2 = 0.90 (B713 runs were USD 0.447367 and USD 0.36799)");
  if (estimateUsd > SHARED_CAP) {
    throw new Error(`estimate USD ${estimateUsd.toFixed(4)} would pass the USD ${SHARED_CAP.toFixed(2)} cap. Not started.`);
  }

  mkdirSync(__dirname, { recursive: true });
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { CONSISTENCY_INSTRUCTION } = await import("../../../lib/qc/consistency.mjs");
  const stamp = reviewContentStamp();
  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") throw new Error(`refusing to review: database target is ${target.label}, not preview`);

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
  armSpendCap(SHARED_CAP);

  const job = {
    draft: textFile("draft.txt"),
    sources: [{
      id: "b716-calloway-txt",
      name: "Calloway Infrastructure Partners III Q3 2026",
      text: textFile("source.txt"),
      role: "facts",
      mimeType: "text/plain",
      publicationState: "restricted",
    }],
  };

  const runs = [];
  let routeUsd = 0;
  let failed = "";
  const started = new Date().toISOString();
  try {
    for (let pass = 1; pass <= RUNS; pass += 1) {
      if (money(routeUsd + ONE_RUN) > SHARED_CAP) {
        throw new Error(`run ${pass} estimate would pass the shared cap (spent USD ${routeUsd.toFixed(4)})`);
      }
      const res = resOf();
      const t0 = Date.now();
      await analyse({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b716" },
        body: {
          draftText: job.draft,
          outputType: "reporting_commentary",
          eventType: "PORTFOLIO_UPDATE",
          scenario: "PORTFOLIO_UPDATE",
          visibility: "complete",
          versionType: "complete",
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
      const cost = money(spend.costUsd);
      routeUsd = money(routeUsd + cost);
      const consistency = body.consistency && typeof body.consistency === "object" ? body.consistency : {};
      const run = {
        run: pass,
        ok: res.statusCode === 200 && body.ok !== false,
        status: res.statusCode,
        error: body.error || body.message || "",
        wallMs: Date.now() - t0,
        routeUsd: cost,
        calls: spend.calls ?? null,
        inputTokens: spend.inputTokens ?? null,
        outputTokens: spend.outputTokens ?? null,
        cachedInputTokens: spend.cachedInputTokens ?? null,
        consistencyCall: consistency.call || null,
        pairs: Array.isArray(consistency.pairs) ? consistency.pairs : [],
        dropped: Array.isArray(consistency.dropped) ? consistency.dropped : [],
        lines: (Array.isArray(consistency.lines) ? consistency.lines : []).map((line) => ({
          id: line.id,
          name: line.name,
          dropped: line.dropped === true,
          statementIndex: line.statementIndex,
          text: String(line.text || "").replace(/\s+/g, " ").trim(),
        })),
        cards: (Array.isArray(body.statements) ? body.statements : []).map(cardOf),
      };
      runs.push({ ...run, check: check(run) });
      console.log(`calloway run ${pass} ${run.ok ? "ok" : "FAIL"} route USD ${cost.toFixed(6)} total ${routeUsd.toFixed(6)} pairs ${run.pairs.length} themes ${check(run).themes.join(", ")} headline ${check(run).headlineNames.join(" / ")}`);
      if (!run.ok) throw new Error(`run ${pass} failed: ${run.error || res.statusCode}`);
    }
  } catch (err) {
    failed = err?.message || String(err);
    console.error(failed);
  } finally {
    disarmSpendCap();
  }

  const sentence = CONSISTENCY_INSTRUCTION.split("\n").find((line) => line.startsWith("The same entity named two different ways"));
  const out = {
    started,
    finished: new Date().toISOString(),
    stamp,
    estimateUsd,
    sharedCapUsd: SHARED_CAP,
    routeUsd,
    cache: "off",
    user: TEST_USER,
    database: "preview",
    instructionSentence: sentence || "",
    failed,
    runs: runs.map((row) => ({
      run: row.run,
      ok: row.ok,
      routeUsd: row.routeUsd,
      calls: row.calls,
      wallMs: row.wallMs,
      consistencyCall: row.consistencyCall,
      check: row.check,
      cards: row.cards.map((card) => ({ sentenceId: card.sentenceId, label: card.label, colour: card.colour })),
      lines: row.lines,
    })),
  };
  writeFileSync(path.join(__dirname, "name-case.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote name-case.json route USD ${routeUsd.toFixed(6)} failed ${failed || "no"}`);
  if (failed) process.exitCode = 1;
}

main();
