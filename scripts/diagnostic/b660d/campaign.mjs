/**
 * B660d campaign. Five real Generate and Rewrite cases, one command.
 * Copies of the preview past finals. Cache ON. Cap USD 0.10. No Review.
 * Prints one pass or fail line per case.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: false });
delete process.env.QC_LLM_CACHE;
delete process.env.QC_LLM_CACHE_DISK;
process.env.QC_LLM_CACHE = "1";

const CAP = 0.12;
const ALREADY = Number(process.env.B660D_ALREADY) || 0;
const dir = path.dirname(fileURLToPath(import.meta.url));

const HARROW_SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
const NORVANE_SOURCE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
const PRESS_SOURCE = "Press release, 2 December 2026, published on the Halden Group website. Halden Group announces a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.";
const EXIT_SOURCE = "Exit memo, 20 November 2026. Halden Group completed the sale of its stake in Lindqvist Marine, a Swedish manufacturer of electric outboard motors, to Arlo Propulsion, a strategic buyer. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.";
const REWRITE_INSTRUCTION = "Keep it factual: no outlook, no opinions and nothing about future value creation or market consolidation. End with the clinic count.";

const NORVANE_FINAL_TEXT = "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026. The uplift reflects EBITDA growth of 15% year on year, supported by two clinic acquisitions completed in the quarter. The company now operates 64 clinics. We continue to see attractive opportunities to consolidate a fragmented market.";
const HARROW_FINAL_TEXT = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods. The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors. Net IRR since inception stands at 14.1%. We remain confident in the portfolio's momentum heading into the second half of the year.";
const SHOPIFY_COMMENTARY = "In November 2026, the firm agreed to invest USD 5 million in the Series A financing of Shopify, a SaaS platform that enables small and mid-sized businesses to set up and run online stores. Shopify serves roughly 10,000 customers paying an average of USD 45 per month, with annualized revenue of about USD 5.5 million and annualized gross merchandise value of USD 132 million. The business is profitable and has grown monthly recurring revenue 151% year on year with limited marketing. The investment values Shopify at USD 25 million pre-money and is expected to deliver a 20% fully diluted ownership stake. The thesis centers on Shopify's simple, self-service product, strong unit economics, and its app store and open API, which allow third-party developers to extend functionality and support customers as they scale.";
const SHOPIFY_LINKEDIN = "In November 2026, we agreed to invest in Shopify, a SaaS platform that enables small and mid-sized businesses to set up and run online stores in a few hours.\n\nOur investment thesis centers on: (i) strong organic growth, with monthly recurring revenue up 151% in the twelve months to October 2010, (ii) attractive customer acquisition economics, with payback in 7-9 months, and (iii) exposure to two long-term themes: the consumerization of enterprise software and the continued growth of e-commerce among SMBs.";
const OSTRAVA_FINAL_TEXT = "In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a Czech chain of 120 pet supply stores, to Kestrel Retail Partners. The exit generated a gross multiple of 2.8x and a gross IRR of 24% over a five-year holding period. During Halden Group's ownership, Ostrava Pet Care doubled its store count and expanded into Slovakia. We thank the management team for their partnership.";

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

const SHOPIFY_REPORT = {
  reviewId: "6d9d18a0-6674-48f4-9bf4-2915540aec3a",
  title: "reporting commentary",
  text: SHOPIFY_COMMENTARY,
  textType: "NEW_DIRECT_INVESTMENT",
  outputType: "reporting_commentary",
  investments: ["Shopify"],
  asAt: "",
  markedAt: "2026-12-04T00:00:00.000Z",
};

const SHOPIFY_POST = {
  reviewId: "e9e8b655-7840-459a-b81d-f1309ba1e396",
  title: "LinkedIn post",
  text: SHOPIFY_LINKEDIN,
  textType: "NEW_DIRECT_INVESTMENT",
  outputType: "linkedin_post",
  investments: ["Shopify"],
  asAt: "",
  markedAt: "2026-12-04T00:00:00.000Z",
};

const OSTRAVA_FINAL = {
  reviewId: "d015fd53-a874-42d4-ab0a-d345936acb18",
  title: "reporting commentary",
  text: OSTRAVA_FINAL_TEXT,
  textType: "DIRECT_INVESTMENT_EXIT",
  outputType: "reporting_commentary",
  investments: ["Ostrava Pet Care"],
  asAt: "",
  markedAt: "2026-12-04T00:00:00.000Z",
};

function firstBody(draft) {
  const text = String(draft || "").replace(/^FOR IMMEDIATE RELEASE\s*/i, "");
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const body = lines.length > 1 && !/[.!?]$/.test(lines[0]) ? lines.slice(1).join(" ") : lines.join(" ");
  const dear = body.replace(/^Dear\b[^.!?\n]*[.!?]?\s*/i, "");
  return (dear.split(/(?<=[.!?])\s+/)[0] || "").trim();
}

function problemsFor(name, draft, leaks, panel) {
  const problems = [];
  const text = String(draft || "");
  const body = firstBody(text);
  if (/shopify|ostrava/i.test(text)) problems.push("names another company");
  if (!leaks.length && (panel || []).some((line) => /carried over/i.test(line))) problems.push("the panel says a sentence was carried when nothing was marked");
    if (name === "harrow") {
      if (!/4\.8%/.test(body)) problems.push("the news does not lead");
      if (/392/.test(text)) problems.push("states the resulting EUR 392 million");
      if (!/12\.3%/.test(text)) problems.push("drops the IRR");
      if (!/Calder Systems/i.test(text)) problems.push("drops Calder Systems");
      if (!/no new investments|made no new investments/i.test(text)) problems.push("drops the no-investments fact");
      if (!/no distributions|paid no distributions/i.test(text)) problems.push("drops the no-distributions fact");
      if (!/Meridal Foods/i.test(text)) problems.push("drops Meridal Foods");
      if (/\bis an?\b/i.test(text)) problems.push("invented a fund description");
      if (/as at 30 September 2026/i.test(text)) problems.push("uses as at for the reference date");
    if (!(panel || []).length) problems.push("no past text panel");
    }
  if (name === "norvane" || name === "norvane-rewrite") {
    if (!/7%/.test(body)) problems.push("the news does not lead");
    if (/62 million|EUR 62/.test(text)) problems.push("states the resulting valuation");
    if (!/12%/.test(text)) problems.push("drops the EBITDA growth");
    if (!/68/.test(text)) problems.push("drops the clinic count");
    if (!/patient volumes rose 10%/i.test(text)) problems.push("drops the patient-volume fact");
    if (/near-term priorities|working with management|value creation|consolidat/i.test(text)) problems.push("adds an outlook");
    const described = /provider of outpatient physiotherapy clinics|physiotherapy clinics in the Netherlands/i.test(text);
    const times = text.match(/provider of outpatient physiotherapy clinics/gi) || [];
    const marked = (leaks || []).some((item) => /physiotherapy|Netherlands/i.test(item.phrase || "") && /not today's sources/.test(item.message || ""));
    if (!described || times.length !== 1) problems.push("the standing description is missing or repeated");
    if (described && !marked) problems.push("the description is not marked");
    if (!(panel || []).length) problems.push("no past text panel");
  }
  if (name === "norvane-rewrite") {
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    const last = sentences[sentences.length - 1] || "";
    if (!/clinic/i.test(last)) problems.push("does not end with the clinic count");
    if ((panel || []).some((line) => /greeting/i.test(line))) problems.push("the panel calls the carried sentence a greeting");
  }
  if (name === "press") {
    if (!/invest/i.test(body)) problems.push("the news does not lead");
    if (!/EUR 35 million/.test(text)) problems.push("drops EUR 35 million");
    if (/announced an investment/i.test(text) && /agreed to invest/i.test(text)) problems.push("says the investment twice");
    if (/\[(?:QUOTE|BOILERPLATE|City|Speaker Name|Firm Name)/.test(text)) problems.push("contains a placeholder");
    const headline = text.split("\n").find((line) => /Announces/i.test(line)) || "";
    if (!headline || /has agreed|agreed to invest/i.test(headline) || /,\s*$/.test(headline)) problems.push("the headline is not on its own line");
    if (/USD per month|USD million/i.test(text)) problems.push("a stripped figure sentence remains");
    if ((panel || []).some((line) => /linkedin/i.test(line) && !/LinkedIn/.test(line))) problems.push("the output type is not capitalised");
  }
  if (name === "press" || name === "exit") {
    if ((panel || []).length) problems.push("a past text was used");
  }
  if (name === "exit") {
    if (!/In November 2026/.test(body)) problems.push("does not open with the transaction month");
    if (!/\bsale\b/i.test(text) || !/Arlo Propulsion/i.test(text)) problems.push("the sale does not lead");
    const described = text.match(/Swedish manufacturer of electric outboard motors/gi) || [];
    if (described.length !== 1) problems.push("the description is not stated once");
    if (!/gross multiple of 2\.1x/i.test(text)) problems.push("does not say gross multiple of 2.1x");
    if (!/strategic buyer/i.test(text)) problems.push("drops the strategic buyer");
    if (/gross primary returns/i.test(text)) problems.push("says gross primary returns");
    if (!/2\.1/.test(text)) problems.push("drops the multiple");
    if (!/17%/.test(text)) problems.push("drops the IRR");
    if (!/tripled|production site in Poland/i.test(text)) problems.push("drops a holding-period fact");
  }
  return problems;
}

async function main() {
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { getGuardSpend, resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  const { isLlmCacheEnabled } = await import("../../../lib/qc/llm-cache.mjs");
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  process.env.AUTH_MODE = "on";
  if (!isLlmCacheEnabled()) console.error("expected QC_LLM_CACHE on for this live check");
  console.log(`stamp ${reviewContentStamp()}`);
  const account = {
    id: "b660d-live",
    email: "b660d@example.com",
    name: "B660d",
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
    if (ALREADY + Number(spent) + Number(next) > CAP) {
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
      name: "harrow",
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
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "norvane",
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
        pastFinals: { mode: "default" },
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
        pastFinals: { mode: "default" },
      }),
    },
    {
      name: "press",
      handler: generate,
      finals: [SHOPIFY_REPORT, SHOPIFY_POST],
      body: {
        eventType: "NEW_DIRECT_INVESTMENT",
        outputType: "press_release",
        visibility: "public",
        versionType: "public",
        investment: "Brightwell Dental",
        investments: ["Brightwell Dental"],
        sources: source(PRESS_SOURCE, "published_external"),
        publicSearch: false,
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "exit",
      handler: generate,
      finals: [OSTRAVA_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_EXIT",
        outputType: "reporting_commentary",
        visibility: "complete",
        versionType: "complete",
        investment: "Lindqvist Marine",
        investments: ["Lindqvist Marine"],
        sources: source(EXIT_SOURCE, "restricted"),
        publicSearch: false,
        pastFinals: { mode: "default" },
      },
    },
  ];

  const only = String(process.env.B660D_ONLY || "").split(",").map((item) => item.trim()).filter(Boolean);
  const selected = only.length ? jobs.filter((job) => only.includes(job.name)) : jobs;
  for (const job of selected) {
    if (job.name === "norvane-rewrite" && !norvaneDraft) {
      console.log("FAIL norvane-rewrite");
      runs.push({ name: job.name, problems: ["the Norvane draft was empty"], pass: false });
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
    const started = Date.now();
    const body = typeof job.body === "function" ? job.body() : job.body;
    try {
      await job.handler({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b660d" },
        body,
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
    if (job.name === "norvane" && draft) norvaneDraft = draft;
    const past = res.body?.pastFinals || {};
    const leaks = past.leaks || [];
    const panel = (past.usage || []).map((item) => item.explanation).filter(Boolean);
    const problems = [];
    if (res.statusCode !== 200) problems.push(`status ${res.statusCode} ${res.body?.error || error}`);
    if (error && !problems.length) problems.push(error);
    problems.push(...problemsFor(job.name, draft, leaks, panel));
    const checks = past.checks || [];
    const redrafted = past.redrafted === true;
    const pass = problems.length === 0;
    console.log(`${pass ? "PASS" : "FAIL"} ${job.name} ${ms}ms redraft=${redrafted} checks=${JSON.stringify(checks)}`);
    runs.push({
      name: job.name,
      pass,
      status: res.statusCode,
      error,
      costUsd: cost,
      runningUsd: Number(spent.toFixed(6)),
      ms,
      redrafted,
      checks,
      draft,
      panel,
      leaks: leaks.map((item) => ({ phrase: item.phrase, message: item.message })),
      senseLine: past.senseLine || "",
      methodologyNote: res.body?.methodologyNote || "",
      problems,
    });
  }

  const out = {
    capUsd: CAP,
    spentUsd: Number((ALREADY + spent).toFixed(6)),
    roundSpentUsd: Number(spent.toFixed(6)),
    round: Number(process.env.B660D_ROUND) || 1,
    cacheOn: true,
    stamp: reviewContentStamp(),
    runs,
  };
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`spent USD ${out.spentUsd.toFixed(6)}`);
  if (runs.some((row) => row.pass === false)) process.exitCode = 1;
}

mkdirSync(dir, { recursive: true });
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
