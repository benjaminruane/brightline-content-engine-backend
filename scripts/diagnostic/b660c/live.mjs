/**
 * B660c live check. Real generate handler. Real stored past-final shapes.
 * Cache ON (production default). Cap USD 0.06. No Review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

// Cache ON as in production. Still load local secrets; do not force the live-measurement cache off.
loadLocalEnvFiles({ liveMeasurement: false });
delete process.env.QC_LLM_CACHE;
delete process.env.QC_LLM_CACHE_DISK;
process.env.QC_LLM_CACHE = "1";

const CAP = 0.06;
const ALREADY = Number(process.env.B660C_ALREADY) || 0;
const dir = path.dirname(fileURLToPath(import.meta.url));

const HARROW_SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
const NORVANE_SOURCE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";

/** Preview Final 6a979129-9c56-429e-95cc-6b90ba14821a, marked text. */
const NORVANE_FINAL_TEXT = "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026. The uplift reflects EBITDA growth of 15% year on year, supported by two clinic acquisitions completed in the quarter. The company now operates 64 clinics. We continue to see attractive opportunities to consolidate a fragmented market.";
/** Preview Final b9910825-dd68-4244-9114-9fd4236906b7, marked text. */
const HARROW_FINAL_TEXT = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods. The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors. Net IRR since inception stands at 14.1%. We remain confident in the portfolio's momentum heading into the second half of the year.";

function source(text) {
  return [{
    id: "src-1",
    kind: "paste",
    name: "Pasted source 1",
    title: "Pasted source 1",
    role: "facts",
    publicationState: "restricted",
    text,
  }];
}

function sqlFinal(item) {
  return {
    review_id: item.reviewId,
    text_name: item.title,
    draft_text: item.text,
    text_type: item.textType,
    output_type: item.outputType,
    investments: item.investments,
    as_at: item.asAt,
    versions: [{ id: "v1", text: item.text }],
    events: [{
      id: 1,
      action: "mark_final",
      createdAt: item.markedAt,
      versionId: "v1",
      reviewCode: "",
      redCount: 0,
    }],
  };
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

const HARROW_FINAL = {
  reviewId: "b9910825-dd68-4244-9114-9fd4236906b7",
  title: "reporting commentary",
  text: HARROW_FINAL_TEXT,
  textType: "FUND_REVALUATION",
  outputType: "reporting_commentary",
  investments: ["Harrow Peak Growth Fund II"],
  asAt: "30 June 2026",
  markedAt: "2026-12-05T08:31:18.745Z",
};

const NORVANE_FINAL = {
  reviewId: "6a979129-9c56-429e-95cc-6b90ba14821a",
  title: "investor letter",
  text: NORVANE_FINAL_TEXT,
  textType: "DIRECT_INVESTMENT_REVALUATION",
  outputType: "investor_letter",
  investments: ["Norvane Health"],
  asAt: "30 June 2026",
  markedAt: "2026-12-05T08:33:10.344Z",
};

function problemsFor(name, draft, leaks) {
  const problems = [];
  const text = String(draft || "");
  if (/as at 30 September 2026/i.test(text)) problems.push("uses as at for the reference date");
  if (!/third quarter of 2026|in Q3 2026/i.test(text)) problems.push("does not speak of the period");
  if (/since inception[^.!?\n]{0,40}\bin the (period|quarter|third quarter)\b/i.test(text)) {
    problems.push("ties since-inception IRR to the period");
  }
  if (name === "harrow") {
    if (!/4\.8%/.test(text)) problems.push("does not state the 4.8% fall");
    if (/392/.test(text)) problems.push("states the resulting EUR 392 million");
    if (!/12\.3%/.test(text)) problems.push("drops the IRR");
    if (!/Calder Systems/i.test(text)) problems.push("drops Calder Systems");
    if (!/no new investments|made no new investments/i.test(text)) problems.push("drops the no-investments fact");
    if (!/no distributions|paid no distributions/i.test(text)) problems.push("drops the no-distributions fact");
    if (!/Meridal Foods/i.test(text)) problems.push("drops Meridal Foods");
    // AMEND: stored Harrow Final supplies no standing description; do not invent one.
    if (/European growth equity fund/i.test(text)) problems.push("invented a fund description the past Final never stated");
  }
  if (name === "norvane") {
    if (/62 million|EUR 62/.test(text)) problems.push("states the resulting valuation");
    if (!/7%/.test(text)) problems.push("does not state the 7% move");
    const described = /provider of outpatient physiotherapy clinics|physiotherapy clinics in the Netherlands/i.test(text);
    const marked = (leaks || []).some((item) => /physiotherapy|Netherlands/i.test(item.phrase || "") && /not today's sources/.test(item.message || ""));
    if (!described) problems.push("the standing description is missing");
    if (described && !marked) problems.push("the description is not marked");
  }
  return problems;
}

async function main() {
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { getGuardSpend, resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  const { isLlmCacheEnabled } = await import("../../../lib/qc/llm-cache.mjs");
  process.env.AUTH_MODE = "on";
  if (!isLlmCacheEnabled()) {
    console.error("expected QC_LLM_CACHE on for this live check");
  }
  const account = {
    id: "b660c-live",
    email: "b660c@example.com",
    name: "B660c",
    spelling: "US",
    thousands: "comma",
    style_choices: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
  const generate = (await import("../../../api/generate.js")).default;
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (ALREADY + Number(spent) + Number(next) > CAP) {
      const err = new Error(`live cap USD ${CAP}`);
      err.name = "SpendCapError";
      throw err;
    }
  });

  const jobs = [
    {
      name: "harrow",
      finals: [HARROW_FINAL],
      body: {
        eventType: "FUND_REVALUATION",
        outputType: "reporting_commentary",
        visibility: "complete",
        versionType: "complete",
        investment: "Harrow Peak Growth Fund II",
        investments: ["Harrow Peak Growth Fund II"],
        sources: source(HARROW_SOURCE),
        publicSearch: false,
        pastFinals: { mode: "chosen", reviewIds: [HARROW_FINAL.reviewId] },
      },
    },
    {
      name: "norvane",
      finals: [NORVANE_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_REVALUATION",
        outputType: "investor_letter",
        visibility: "complete",
        versionType: "complete",
        investment: "Norvane Health",
        investments: ["Norvane Health"],
        sources: source(NORVANE_SOURCE),
        publicSearch: false,
        pastFinals: { mode: "chosen", reviewIds: [NORVANE_FINAL.reviewId] },
      },
    },
  ];

  const runs = [];
  let spent = 0;
  for (const job of jobs) {
    setSqlOverrideForTests({
      query(text) {
        const sql = String(text);
        if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) return [account];
        if (sql.includes("review_state")) return job.finals.map(sqlFinal);
        return [];
      },
    });
    const res = resOf();
    let error = "";
    const started = Date.now();
    try {
      await generate({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b660c" },
        body: job.body,
      }, res);
    } catch (err) {
      error = err?.message || String(err);
    }
    const ms = Date.now() - started;
    const guard = Number(getGuardSpend().costUsd) || 0;
    const routeCost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    const cost = Math.max(routeCost, Number((guard - spent).toFixed(6)));
    spent += cost;
    const draft = res.body?.draftText || "";
    const past = res.body?.pastFinals || {};
    const leaks = past.leaks || [];
    const panel = (past.usage || []).map((item) => item.explanation).filter(Boolean);
    const problems = [];
    if (res.statusCode !== 200) problems.push(`status ${res.statusCode} ${res.body?.error || error}`);
    if (error && !problems.length) problems.push(error);
    problems.push(...problemsFor(job.name, draft, leaks));
    if (panel.some((line) => /today['\u2019]s texts/i.test(line))) problems.push("panel says today's texts");
    runs.push({
      name: job.name,
      status: res.statusCode,
      error,
      costUsd: cost,
      runningUsd: Number(spent.toFixed(6)),
      ms,
      draft,
      panel,
      leaks: leaks.map((item) => ({ phrase: item.phrase, message: item.message })),
      senseLine: past.senseLine || "",
      methodologyNote: res.body?.methodologyNote || "",
      problems,
    });
    console.log(JSON.stringify({ name: job.name, status: res.statusCode, costUsd: cost, runningUsd: Number(spent.toFixed(6)), ms, problems }));
  }

  const out = {
    capUsd: CAP,
    spentUsd: Number((ALREADY + spent).toFixed(6)),
    roundSpentUsd: Number(spent.toFixed(6)),
    round: Number(process.env.B660C_ROUND) || 1,
    cacheOn: true,
    runs,
  };
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  if (runs.some((row) => row.problems?.length)) process.exitCode = 1;
}

mkdirSync(dir, { recursive: true });
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
