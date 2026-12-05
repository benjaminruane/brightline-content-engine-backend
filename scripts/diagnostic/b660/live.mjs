/**
 * B660 live check. Real generate and rewrite handlers.
 * Cap USD 0.30. No Review.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.3;
const NEXT_DRAFT = 0.05;
const dir = path.dirname(fileURLToPath(import.meta.url));

const HARROW_SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
const NORVANE_SOURCE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
const PRESS_SOURCE = "Press release, 2 December 2026, published on the Halden Group website. Halden Group announces a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.";
const EXIT_SOURCE = "Exit memo, 20 November 2026. Halden Group completed the sale of its stake in Lindqvist Marine, a Swedish manufacturer of electric outboard motors, to Arlo Propulsion, a strategic buyer. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.";
const REWRITE_INSTRUCTION = "Keep it factual: no outlook, no opinions and nothing about future value creation or market consolidation. End with the clinic count.";

function source(text, publicationState) {
  return [{
    id: "src-1",
    kind: "paste",
    name: "Pasted source 1",
    title: "Pasted source 1",
    role: "facts",
    publicationState,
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
  title: "investor letter",
  text: "Harrow Peak Growth Fund II is a European growth equity fund.",
  textType: "FUND_REVALUATION",
  outputType: "investor_letter",
  investments: ["Harrow Peak Growth Fund II"],
  asAt: "30 June 2026",
  markedAt: "2026-07-01T00:00:00.000Z",
};

const NORVANE_FINAL = {
  reviewId: "norvane-q2",
  title: "investor letter",
  text: "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium. At 30 June 2026 the company operated 64 clinics.",
  textType: "DIRECT_INVESTMENT_REVALUATION",
  outputType: "investor_letter",
  investments: ["Norvane Health"],
  asAt: "30 June 2026",
  markedAt: "2026-07-01T00:00:00.000Z",
};

const EXIT_FINAL = {
  reviewId: "lindqvist-note",
  title: "Reporting commentary",
  text: "Lindqvist Marine makes electric outboard motors in Sweden.",
  textType: "OTHER_UPDATE",
  outputType: "reporting_commentary",
  investments: ["Lindqvist Marine"],
  asAt: "30 June 2026",
  markedAt: "2026-07-01T00:00:00.000Z",
};

function problemsFor(name, draft, leaks) {
  const problems = [];
  const text = String(draft || "");
  if (name === "fund-revaluation") {
    if (!/4\.8%/.test(text)) problems.push("does not state the 4.8% fall");
    if (/392/.test(text)) problems.push("states the resulting EUR 392 million");
    if (/in september 2026/i.test(text) && /third quarter/i.test(text)) problems.push("uses both a month opening and the quarter");
  }
  if (name === "norvane-revaluation" || name === "norvane-rewrite") {
    if (/62 million|EUR 62/.test(text)) problems.push("states the resulting valuation");
    if (/near-term priorities|working with management|embed the new clinics|utilization|patient experience|value creation/i.test(text)) problems.push("invents a priority or an outlook");
  }
  if (name === "norvane-revaluation") {
    const first = text.split(/(?<=[.!?])\s+/)[0] || "";
    if (/netherlands|physiotherapy|belgium/i.test(first)) problems.push("the description leads, not the news");
    if (!/7%/.test(text)) problems.push("does not state the 7% move");
    const described = /netherlands|physiotherapy/i.test(text);
    const marked = (leaks || []).some((item) => /netherlands|physiotherapy/i.test(item.phrase || "") && /not today's sources/.test(item.message || ""));
    if (!described) problems.push("the standing description is missing");
    if (described && !marked) problems.push("the standing description is not marked");
  }
  if (name === "norvane-rewrite") {
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    const last = sentences[sentences.length - 1] || "";
    if (!/clinic/i.test(last)) problems.push("does not end with the clinic count");
  }
  if (name === "press-release") {
    if (!text.includes("\n")) problems.push("the headline is not on its own line");
    if (/general and specialist|patient experience|diagnostic capabilities/i.test(text)) problems.push("invents services or patient experience");
  }
  if (name === "exit") {
    const falseLeak = (leaks || []).some((item) => /halden group/i.test(`${item.phrase || ""} ${item.message || ""}`) && /isn't in today's sources|not today's sources/i.test(item.message || ""));
    if (falseLeak) problems.push("flags Halden Group as missing from today's sources");
  }
  return problems;
}

async function main() {
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { getGuardSpend, resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  process.env.AUTH_MODE = "on";
  const account = {
    id: "b660-live",
    email: "b660@example.com",
    name: "B660",
    spelling: "US",
    thousands: "comma",
    style_choices: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
  const generate = (await import("../../../api/generate.js")).default;
  const rewrite = (await import("../../../api/rewrite.js")).default;
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (Number(spent) + Number(next) > CAP) {
      const err = new Error(`live cap USD ${CAP}`);
      err.name = "SpendCapError";
      throw err;
    }
  });

  const runs = [];
  let spent = 0;
  let norvaneDraft = "";

  const jobs = [
    {
      name: "fund-revaluation",
      handler: generate,
      finals: [HARROW_FINAL],
      body: {
        eventType: "FUND_REVALUATION",
        outputType: "reporting_commentary",
        visibility: "complete",
        versionType: "complete",
        investment: "Harrow Peak Growth Fund II",
        investments: ["Harrow Peak Growth Fund II"],
        sources: source(HARROW_SOURCE, "restricted"),
        publicSearch: false,
        pastFinals: { mode: "chosen", reviewIds: ["harrow-q2"] },
      },
    },
    {
      name: "norvane-revaluation",
      handler: generate,
      finals: [NORVANE_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_REVALUATION",
        outputType: "investor_letter",
        visibility: "complete",
        versionType: "complete",
        investment: "Norvane Health",
        investments: ["Norvane Health"],
        sources: source(NORVANE_SOURCE, "restricted"),
        publicSearch: false,
        pastFinals: { mode: "chosen", reviewIds: ["norvane-q2"] },
      },
    },
    {
      name: "norvane-rewrite",
      handler: rewrite,
      finals: [NORVANE_FINAL],
      body: () => ({
        eventType: "DIRECT_INVESTMENT_REVALUATION",
        outputType: "investor_letter",
        visibility: "complete",
        versionType: "complete",
        investment: "Norvane Health",
        investments: ["Norvane Health"],
        text: norvaneDraft,
        instructions: REWRITE_INSTRUCTION,
        sources: source(NORVANE_SOURCE, "restricted"),
        publicSearch: false,
        pastFinals: { mode: "chosen", reviewIds: ["norvane-q2"] },
      }),
    },
    {
      name: "press-release",
      handler: generate,
      finals: [],
      body: {
        eventType: "NEW_DIRECT_INVESTMENT",
        outputType: "press_release",
        visibility: "public",
        versionType: "public",
        investment: "Brightwell Dental",
        investments: ["Brightwell Dental"],
        sources: source(PRESS_SOURCE, "published_external"),
        publicSearch: false,
        pastFinals: { mode: "none", reviewIds: [] },
      },
    },
    {
      name: "exit",
      handler: generate,
      finals: [EXIT_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_EXIT",
        outputType: "reporting_commentary",
        visibility: "complete",
        versionType: "complete",
        investment: "Lindqvist Marine",
        investments: ["Lindqvist Marine"],
        sources: source(EXIT_SOURCE, "restricted"),
        publicSearch: false,
        pastFinals: { mode: "chosen", reviewIds: ["lindqvist-note"] },
      },
    },
  ];

  for (const job of jobs) {
    if (job.name === "norvane-rewrite" && !norvaneDraft) {
      runs.push({ name: job.name, skipped: true, reason: "the Norvane draft was empty" });
      continue;
    }
    if (spent + NEXT_DRAFT > CAP) {
      runs.push({ name: job.name, skipped: true, reason: `spent USD ${spent.toFixed(4)} plus the next draft would pass USD ${CAP}` });
      continue;
    }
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
    const body = typeof job.body === "function" ? job.body() : job.body;
    try {
      await job.handler({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b660" },
        body,
      }, res);
    } catch (err) {
      error = err?.message || String(err);
    }
    const guard = Number(getGuardSpend().costUsd) || 0;
    const routeCost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    const cost = Math.max(routeCost, Number((guard - spent).toFixed(6)));
    spent += cost;
    const draft = res.body?.draftText || "";
    if (job.name === "norvane-revaluation") norvaneDraft = draft;
    const leaks = res.body?.pastFinals?.leaks || [];
    const problems = [];
    if (res.statusCode !== 200) problems.push(`status ${res.statusCode} ${res.body?.error || error}`);
    if (error && !problems.length) problems.push(error);
    problems.push(...problemsFor(job.name, draft, leaks));
    const row = {
      name: job.name,
      status: res.statusCode,
      error,
      costUsd: cost,
      runningUsd: Number(spent.toFixed(6)),
      draft,
      leaks: leaks.map((item) => ({ phrase: item.phrase, message: item.message })),
      methodologyNote: res.body?.methodologyNote || "",
      problems,
    };
    runs.push(row);
    console.log(JSON.stringify({ name: row.name, status: row.status, costUsd: row.costUsd, runningUsd: row.runningUsd, problems: row.problems }));
  }

  const out = { capUsd: CAP, spentUsd: Number(spent.toFixed(6)), runs };
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  if (runs.some((row) => row.problems?.length)) process.exitCode = 1;
}

mkdirSync(dir, { recursive: true });
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
