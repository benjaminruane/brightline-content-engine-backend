/**
 * B660b live check. Real generate handler. Two drafts. Cap USD 0.10. No Review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.10;
const ALREADY = Number(process.env.B660B_ALREADY) || 0;
const dir = path.dirname(fileURLToPath(import.meta.url));

const HARROW_SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
const NORVANE_SOURCE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";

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
  reviewId: "harrow-q2",
  title: "Q2 reporting commentary",
  text: "Harrow Peak Growth Fund II is a European growth equity fund.",
  textType: "FUND_REVALUATION",
  outputType: "reporting_commentary",
  investments: ["Harrow Peak Growth Fund II"],
  asAt: "30 June 2026",
  markedAt: "2026-07-01T00:00:00.000Z",
};

const NORVANE_FINAL = {
  reviewId: "norvane-q2",
  title: "Q2 investor letter",
  text: "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium. At 30 June 2026 the company operated 64 clinics.",
  textType: "DIRECT_INVESTMENT_REVALUATION",
  outputType: "investor_letter",
  investments: ["Norvane Health"],
  asAt: "30 June 2026",
  markedAt: "2026-07-01T00:00:00.000Z",
};

function problemsFor(name, draft, leaks) {
  const problems = [];
  const text = String(draft || "");
  if (/as at 30 September 2026/i.test(text)) problems.push("uses as at for the reference date");
  if (!/third quarter of 2026|in Q3 2026/i.test(text)) problems.push("does not speak of the period");
  if (/\b(believe|confident|outperform|supports the higher|combination of|Other portfolio movements were limited|Other portfolio companies were broadly stable|near-term prospects)\b/i.test(text)) {
    problems.push("adds an opinion, a causal link, or an invented filler");
  }
  if (name === "harrow") {
    if (!/4\.8%/.test(text)) problems.push("does not state the 4.8% fall");
    if (/392/.test(text)) problems.push("states the resulting EUR 392 million");
    if (!/12\.3%/.test(text)) problems.push("drops the IRR");
    if (!/Calder Systems/i.test(text)) problems.push("drops Calder Systems");
    if (!/no new investments|made no new investments/i.test(text)) problems.push("drops the no-investments fact");
    if (!/no distributions|paid no distributions/i.test(text)) problems.push("drops the no-distributions fact");
    if (!/Meridal Foods/i.test(text)) problems.push("drops Meridal Foods");
    if (!/European growth equity fund/i.test(text)) problems.push("the standing description is missing");
    else {
      const marked = (leaks || []).some((item) => /growth equity fund|European/i.test(item.phrase || "") && /not today's sources/.test(item.message || ""));
      if (!marked) problems.push("the fund description is not marked");
      const typeOk = (leaks || []).some((item) => /reporting commentary \(Final, 30 June 2026\)/i.test(item.message || ""));
      if (!typeOk) problems.push("the mark does not use reporting commentary");
    }
  }
  if (name === "norvane") {
    if (/62 million|EUR 62/.test(text)) problems.push("states the resulting valuation");
    if (!/7%/.test(text)) problems.push("does not state the 7% move");
    const described = /netherlands|physiotherapy/i.test(text);
    const marked = (leaks || []).some((item) => /netherlands|physiotherapy/i.test(item.phrase || "") && /not today's sources/.test(item.message || ""));
    if (!described) problems.push("the standing description is missing");
    if (described && !marked) problems.push("the description is not marked");
    const typeOk = (leaks || []).some((item) => /investor letter \(Final, 30 June 2026\)/i.test(item.message || ""));
    if (described && !typeOk) problems.push("the mark does not use investor letter");
    const falseMark = (leaks || []).some((item) => /uplift reflects|ebitda growth/i.test(item.phrase || "") && /not today's sources/.test(item.message || ""));
    if (falseMark) problems.push("marks a paraphrase today's sources support");
  }
  return problems;
}

async function main() {
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { getGuardSpend, resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  process.env.AUTH_MODE = "on";
  const account = {
    id: "b660b-live",
    email: "b660b@example.com",
    name: "B660b",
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
        pastFinals: { mode: "chosen", reviewIds: ["harrow-q2"] },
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
        pastFinals: { mode: "chosen", reviewIds: ["norvane-q2"] },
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
        headers: { origin: "http://localhost:5173", authorization: "Bearer b660b" },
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
    if (panel.some((line) => /today['\u2019]s texts|\btexts\b/i.test(line) && /source|september|2026/i.test(line))) {
      if (panel.some((line) => /today['\u2019]s texts/i.test(line))) problems.push("panel says today's texts");
    }
    if (/today['\u2019]s texts/i.test(res.body?.methodologyNote || "")) problems.push("note says today's texts");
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
    round: Number(process.env.B660B_ROUND) || 1,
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
