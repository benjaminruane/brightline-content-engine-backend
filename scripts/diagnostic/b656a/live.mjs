/**
 * B656a live drafting check. Fixtures only. Not a user account.
 * Cap USD 0.10 in total. Stops before the next call once the cap is reached.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.1;
const dir = path.dirname(fileURLToPath(import.meta.url));

const shopifySource = "Halden Group invests USD 8 million in Shopify's Series B at a USD 40 million pre-money valuation. Shopify has about 18,000 merchants. Annualised revenue was USD 9.1 million in October 2026, up 65 percent. The company is profitable. Proceeds will fund international expansion and a payments product. Note dated 28 November 2026.";
const shopifyDescription = "Shopify is a SaaS platform that enables small and mid-sized businesses to set up and run online stores.";

const fixtures = {
  shopify: {
    transactionDate: "November 2026",
    sources: [{ text: shopifySource }],
    finals: [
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
        text: `${shopifyDescription} The Series A raised USD 5 million at a USD 25 million pre-money valuation. About 10,000 customers use Shopify.`,
      },
    ],
    brief: "Write a LinkedIn post of about 70 words on this new direct investment. Do not write a title.",
  },
  abc: {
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
  clean: {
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
        relationHint: "same",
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
    completePastFinals,
    redraftMessages,
    suitabilityMessages,
  } = await import("../../../lib/past-finals-draft.mjs");

  const judge = STAGE_MODELS["summarize-source"];
  const writer = STAGE_MODELS["writing-generate"];
  const runs = [];
  let spent = 0;
  let stopped = "";
  const room = () => spent + spendOf(getLlmSpend());

  for (const name of ["shopify", "abc", "clean"]) {
    for (let pass = 1; pass <= 2; pass += 1) {
      if (spent >= CAP) {
        stopped = `cap reached before ${name} run ${pass}`;
        break;
      }
      resetLlmSpend();
      const started = Date.now();
      const fixture = fixtures[name];
      const sourcesText = fixture.sources.map((row) => row.text).join("\n\n");
      const steps = [];
      const note = (label) => {
        steps.push({ name: label, costUsd: spendOf(getLlmSpend()), ms: Date.now() - started });
      };
      note("start");
      const callModel = (args) => callLLM({
        provider: args.provider,
        model: args.model,
        temperature: args.temperature ?? 0,
        messages: args.messages,
        traceName: args.traceName,
        spanName: args.spanName,
        metadata: { route: "b656a-live" },
      });
      const suitability = await callModel({
        provider: judge.provider,
        model: judge.model,
        temperature: 0,
        messages: suitabilityMessages({ sourcesText, finals: fixture.finals }),
        traceName: "past-final-suitability",
        spanName: "past-final-suitability",
      });
      note("suitability");
      const judgment = readJudgeJson(suitability?.text || "");
      const { usable, dropped } = applySuitability(fixture.finals, judgment);
      const block = pastFinalGuidance(usable);
      const prompt = appendPastFinalBlock([
        fixture.brief,
        "Every figure, date, name, event, and factual description must come from today's sources.",
        "Then a Methodology Note of at most 80 words on how the sources were used.",
        "Return JSON only: {\"draftText\":\"\",\"methodologyNote\":\"\"}.",
        "",
        "Today's sources:",
        sourcesText,
      ].join("\n"), block);
      let draftText = "";
      let methodologyNote = "";
      if (room() < CAP && usable.length) {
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
          metadata: { route: "b656a-live" },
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
            if (room() >= CAP) return "";
            const retry = await callLLM({
              provider: writer.provider,
              model: writer.model,
              temperature: 0.2,
              messages: redraftMessages({ ...args, sourcesText }),
              traceName: "writing-generate-past-final",
              spanName: "writing-generate-past-final",
              metadata: { route: "b656a-live" },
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
        draft: finished?.draft || draftText,
        relation: usable.map((row) => ({ reviewId: row.reviewId, relation: row.relation, because: row.because })),
        panel: (finished?.pastFinals?.usage || []).map((row) => row.explanation),
        sensePass: !(finished?.pastFinals?.senseLine),
        senseLine: finished?.pastFinals?.senseLine || "",
        senseRecorded: finished?.pastFinals?.senseRecorded || [],
        redrafted: finished?.redrafted === true,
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
      process.stdout.write(`${JSON.stringify({ fixture: name, pass, costUsd: spend.costUsd, spent, relation: usable.map((row) => row.relation), redrafted: finished?.redrafted === true, senseLine: finished?.pastFinals?.senseLine || "", leaks: (finished?.pastFinals?.leaks || []).length })}\n`);
    }
    if (stopped) break;
  }

  const total = runs.reduce((sum, row) => sum + (Number(row.costUsd) || 0), 0);
  const record = { capUsd: CAP, totalUsd: total, stopped, runs };
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(record, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ totalUsd: total, runs: runs.length, stopped })}\n`);
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
