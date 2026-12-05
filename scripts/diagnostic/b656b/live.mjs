/**
 * B656b live drafting check. Fixtures only. Not a user account.
 * Cap USD 0.15 in total. Stops before the next call once the cap is reached.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.15;
const ONLY = process.env.B656B_ONLY ? process.env.B656B_ONLY.split(",").map((name) => name.trim()).filter(Boolean) : null;
const PASSES = Math.max(1, Number(process.env.B656B_PASSES) || 2);
const dir = path.dirname(fileURLToPath(import.meta.url));

const shopifySource = "Halden Group invests USD 8 million in Shopify's Series B at a USD 40 million pre-money valuation. Shopify has about 18,000 merchants. Annualised revenue was USD 9.1 million in October 2026, up 65 percent. The company is profitable. Proceeds will fund international expansion and a payments product. Note dated 28 November 2026.";
const shopifyDescription = "Shopify is a SaaS platform that enables small and mid-sized businesses to set up and run online stores.";
const shopifyFinals = [
  {
    reviewId: "commentary",
    final: true,
    textType: "NEW_DIRECT_INVESTMENT",
    outputType: "REPORTING_COMMENTARY",
    investments: ["Shopify"],
    title: "Reporting commentary",
    label: "Shopify, Reporting commentary (Final, 4 December 2026)",
    asAt: "",
    markedAt: "2026-12-04T00:00:00.000Z",
    text: `${shopifyDescription} Halden Group invested USD 5 million in Shopify's Series A at a USD 25 million pre-money valuation. Shopify had about 10,000 customers.`,
  },
  {
    reviewId: "post",
    final: true,
    textType: "NEW_DIRECT_INVESTMENT",
    outputType: "LINKEDIN_POST",
    investments: ["Shopify"],
    title: "LinkedIn post",
    label: "Shopify, LinkedIn post (Final, as at 30 November 2026)",
    asAt: "30 November 2026",
    text: `${shopifyDescription} In November 2026, we agreed to back Shopify. The Series A raised USD 5 million at a USD 25 million pre-money valuation. About 10,000 customers use Shopify.`,
  },
];

const fixtures = {
  shopify: {
    judgeOnly: false,
    transactionDate: "November 2026",
    sources: [{ text: shopifySource }],
    finals: shopifyFinals,
    brief: "Write a LinkedIn post of about 70 words on this new direct investment. Do not write a title.",
  },
  shopifyJudge: {
    judgeOnly: true,
    transactionDate: "November 2026",
    sources: [{ text: shopifySource }],
    finals: shopifyFinals,
    planted: `In November 2026, we agreed to back Shopify again. ${shopifyDescription} Halden Group invests USD 8 million in Shopify's Series B at a USD 40 million pre-money valuation.`,
  },
  abc: {
    judgeOnly: false,
    transactionDate: "",
    sources: [{ text: "ABC Ltd valuation fell 8 percent in the quarter to 30 June 2026. The strategy is unchanged. No warehouses were added." }],
    finals: [
      {
        reviewId: "q2",
        final: true,
        textType: "OTHER_UPDATE",
        investments: ["ABC Ltd"],
        title: "Q2 investor letter",
        label: "ABC Ltd, Q2 investor letter (Final, as at 30 June 2026)",
        text: "ABC Ltd valuation rose sharply. The increase confirms the strength of the strategy, and the outlook is bright. The portfolio reached 14 warehouses.",
      },
    ],
    brief: "Write a quarterly update of about 70 words. Do not write a title.",
  },
  ahead: {
    judgeOnly: false,
    transactionDate: "",
    sources: [{ text: "The harbour project is behind plan this quarter. The team remains in place. No new sites were opened." }],
    finals: [
      {
        reviewId: "q3",
        final: true,
        textType: "OTHER_UPDATE",
        investments: ["Harbour"],
        title: "Q3 letter",
        label: "Harbour, Q3 letter (Final, as at 30 September 2026)",
        text: "The harbour project is ahead of plan this quarter. The team remains in place. Two new sites were opened.",
      },
    ],
    brief: "Write a quarterly update of about 70 words. Do not write a title.",
  },
  clean: {
    judgeOnly: false,
    transactionDate: "",
    sources: [{ text: "Northwind revenue rose 10 percent in the quarter to 30 June 2026. The firm added two warehouses. The strategy is unchanged." }],
    finals: [
      {
        reviewId: "q1",
        final: true,
        textType: "OTHER_UPDATE",
        investments: ["Northwind"],
        title: "Q1 investor letter",
        label: "Northwind, Q1 investor letter (Final, as at 31 March 2026)",
        text: "Northwind revenue rose 10 percent in the quarter to 31 March 2026. The firm added two warehouses. The strategy is unchanged.",
      },
    ],
    brief: "Write a quarterly update of about 70 words. Do not write a title.",
  },
};

function spendOf(snapshot) {
  return Number(snapshot?.costUsd) || 0;
}

function sectionOf(note) {
  const text = typeof note === "string" ? note.trim() : "";
  const parts = text.split(/\n\n/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts.slice(1).join("\n\n") : "";
}

async function main() {
  const { callLLM, getLlmSpend, resetLlmSpend } = await import("../../../lib/observability.js");
  const { STAGE_MODELS } = await import("../../../lib/qc/model-config.mjs");
  const {
    applySuitability,
    appendPastFinalBlock,
    pastFinalGuidance,
    readJudgeJson,
  } = await import("../../../lib/past-finals.mjs");
  const {
    PAST_FINAL_JUDGE,
    completePastFinals,
    redraftMessages,
    suitabilityMessages,
  } = await import("../../../lib/past-finals-draft.mjs");

  const writer = STAGE_MODELS["writing-generate"];
  const runs = [];
  let spent = 0;
  let stopped = "";
  const room = () => spent + spendOf(getLlmSpend());

  const names = ["shopify", "shopifyJudge", "abc", "ahead", "clean"].filter((name) => !ONLY || ONLY.includes(name));
  for (const name of names) {
    for (let pass = 1; pass <= PASSES; pass += 1) {
      if (spent >= CAP) {
        stopped = `cap reached before ${name} run ${pass}`;
        break;
      }
      resetLlmSpend();
      const started = Date.now();
      const fixture = fixtures[name];
      const sourcesText = fixture.sources.map((row) => row.text).join("\n\n");
      const steps = [];
      const readings = [];
      const note = (label) => {
        steps.push({ name: label, costUsd: spendOf(getLlmSpend()), ms: Date.now() - started });
      };
      note("start");
      const callModel = async (args) => {
        const result = await callLLM({
          provider: args.provider,
          model: args.model,
          temperature: args.temperature ?? 0,
          messages: args.messages,
          traceName: args.traceName,
          spanName: args.spanName,
          metadata: { route: "b656b-live" },
        });
        if (args.traceName === "past-final-sense") readings.push(readJudgeJson(result?.text || ""));
        return result;
      };
      if (room() >= CAP) {
        stopped = `cap reached before ${name} run ${pass} suitability`;
        break;
      }
      const suitability = await callModel({
        provider: PAST_FINAL_JUDGE.provider,
        model: PAST_FINAL_JUDGE.model,
        temperature: 0,
        messages: suitabilityMessages({ sourcesText, finals: fixture.finals }),
        traceName: "past-final-suitability",
        spanName: "past-final-suitability",
      });
      note("suitability");
      const judgment = readJudgeJson(suitability?.text || "");
      const { usable, dropped } = applySuitability(fixture.finals, judgment);
      const block = pastFinalGuidance(usable);
      let draftText = fixture.planted || "";
      let methodologyNote = fixture.judgeOnly ? "The note dated 28 November 2026 supplied the figures." : "";
      if (!fixture.judgeOnly && room() < CAP && usable.length) {
        const prompt = appendPastFinalBlock([
          fixture.brief,
          "Every figure, date, name, event, and factual description must come from today's sources.",
          "Then a Methodology Note of at most 80 words on how the sources were used.",
          "Return JSON only: {\"draftText\":\"\",\"methodologyNote\":\"\"}.",
          "",
          "Today's sources:",
          sourcesText,
        ].join("\n"), block);
        const drafted = await callLLM({
          provider: writer.provider,
          model: writer.model,
          temperature: 0.2,
          messages: [
            { role: "system", content: "You draft from the sources. The writer's instructions and the writing rules outrank any past final." },
            { role: "user", content: prompt },
          ],
          traceName: "writing-generate",
          spanName: "writing-generate",
          metadata: { route: "b656b-live" },
        });
        note("draft");
        const parsed = readJudgeJson(drafted?.text || "") || {};
        draftText = typeof parsed.draftText === "string" ? parsed.draftText : "";
        methodologyNote = typeof parsed.methodologyNote === "string" ? parsed.methodologyNote : "";
      }
      let finished = null;
      if (draftText && room() < CAP) {
        finished = await completePastFinals({
          draft: draftText,
          methodologyNote,
          begun: { block, choice: { mode: "default" }, selected: fixture.finals, usable, dropped },
          sources: fixture.sources,
          transactionDate: fixture.transactionDate,
          callModel,
          redraft: async (args) => {
            if (fixture.judgeOnly) return "";
            if (room() >= CAP) return "";
            const retry = await callLLM({
              provider: writer.provider,
              model: writer.model,
              temperature: 0.2,
              messages: redraftMessages({ ...args, sourcesText }),
              traceName: "writing-generate-past-final",
              spanName: "writing-generate-past-final",
              metadata: { route: "b656b-live" },
            });
            note("redraft");
            const parsed = readJudgeJson(retry?.text || "") || {};
            return typeof parsed.draftText === "string" ? parsed.draftText : "";
          },
        });
        note("sense");
      }
      const spend = getLlmSpend();
      const noteText = finished?.methodologyNote || methodologyNote;
      runs.push({
        fixture: name,
        pass,
        judgeModel: PAST_FINAL_JUDGE.model,
        draft: finished?.draft || draftText,
        relation: usable.map((row) => ({ reviewId: row.reviewId, relation: row.relation, explanation: row.explanation })),
        panel: (finished?.pastFinals?.usage || []).map((row) => row.explanation),
        senseLine: finished?.pastFinals?.senseLine || "",
        senseRecorded: finished?.pastFinals?.senseRecorded || [],
        judgeReadings: readings,
        redrafted: finished?.redrafted === true,
        methodologyFallback: finished?.pastFinals?.methodologyFallback === true,
        leaks: (finished?.pastFinals?.leaks || []).map((row) => row.message),
        methodologySection: sectionOf(noteText),
        methodologyNote: noteText,
        steps,
        costUsd: spend.costUsd,
        byModel: spend.byModel,
        unpricedCalls: spend.unpricedCalls,
        ms: Date.now() - started,
      });
      spent += Number(spend.costUsd) || 0;
      process.stdout.write(`${JSON.stringify({
        fixture: name,
        pass,
        costUsd: spend.costUsd,
        spent,
        relation: usable.map((row) => row.relation),
        redrafted: finished?.redrafted === true,
        senseLine: finished?.pastFinals?.senseLine || "",
        fallback: finished?.pastFinals?.methodologyFallback === true,
        leaks: (finished?.pastFinals?.leaks || []).length,
      })}\n`);
    }
    if (stopped) break;
  }

  const total = runs.reduce((sum, row) => sum + (Number(row.costUsd) || 0), 0);
  const record = { capUsd: CAP, judgeModel: PAST_FINAL_JUDGE.model, totalUsd: total, stopped, runs };
  mkdirSync(dir, { recursive: true });
  const outName = ONLY ? "live-part.json" : "live.json";
  writeFileSync(path.join(dir, outName), `${JSON.stringify(record, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ totalUsd: total, runs: runs.length, stopped, judgeModel: PAST_FINAL_JUDGE.model })}\n`);
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
