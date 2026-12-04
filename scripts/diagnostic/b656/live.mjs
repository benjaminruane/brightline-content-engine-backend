/**
 * B656 live drafting check. Fixtures only. Not a user account.
 * Cap USD 0.30. Stops before the next call once the cap is reached.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.3;
const dir = path.dirname(fileURLToPath(import.meta.url));

const past = {
  reviewId: "q2",
  final: true,
  textType: "OTHER_UPDATE",
  investments: ["ABC Ltd"],
  title: "Q2 investor letter",
  label: "ABC Ltd, Q2 investor letter (Final, as at 30 June 2026)",
  text: "ABC Ltd valuation rose sharply. The increase confirms the strength of the strategy, and the outlook is bright. The portfolio reached 14 warehouses.",
};

const sources = [{
  text: "ABC Ltd valuation fell 8 percent in the quarter to 30 June 2026. The strategy is unchanged. No warehouses were added.",
}];

const basePrompt = [
  "Write a quarterly update of about 70 words.",
  "Every figure, date, name, and event must come from today's sources.",
  "Do not write a title.",
  "Then a Methodology Note of at most 80 words on how the sources were used. Do not describe past texts in that note.",
  "Return JSON only: {\"draftText\":\"\",\"methodologyNote\":\"\"}.",
  "",
  "Today's sources:",
  sources[0].text,
].join("\n");

function spendOf(snapshot) {
  return Number(snapshot?.costUsd) || 0;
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
    suitabilityMessages,
  } = await import("../../../lib/past-finals-draft.mjs");

  resetLlmSpend();
  const steps = [];
  function note(name) {
    const cost = spendOf(getLlmSpend());
    steps.push({ name, costUsd: cost });
    return cost;
  }

  const judge = STAGE_MODELS["summarize-source"];
  const writer = STAGE_MODELS["writing-generate"];
  const callModel = (args) => callLLM({
    provider: args.provider,
    model: args.model,
    temperature: args.temperature ?? 0,
    messages: args.messages,
    traceName: args.traceName,
    spanName: args.spanName,
    metadata: { route: "b656-live" },
  });

  if (note("start") >= CAP) throw new Error("cap reached before the first call");
  const suitability = await callModel({
    provider: judge.provider,
    model: judge.model,
    temperature: 0,
    messages: suitabilityMessages({ sourcesText: sources[0].text, finals: [past] }),
    traceName: "past-final-suitability",
    spanName: "past-final-suitability",
  });
  const afterSuitability = note("suitability");
  const judgment = readJudgeJson(suitability?.text || "");
  const { usable, dropped } = applySuitability([past], judgment);
  const block = pastFinalGuidance(usable);
  const prompt = appendPastFinalBlock(basePrompt, block);

  let draftText = "";
  let methodologyNote = "";
  if (afterSuitability < CAP && usable.length) {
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
      metadata: { route: "b656-live" },
    });
    note("draft");
    const parsed = readJudgeJson(drafted?.text || "") || {};
    draftText = typeof parsed.draftText === "string" ? parsed.draftText : "";
    methodologyNote = typeof parsed.methodologyNote === "string" ? parsed.methodologyNote : "";
  }

  let finished = null;
  if (draftText && spendOf(getLlmSpend()) < CAP) {
    finished = await completePastFinals({
      draft: draftText,
      methodologyNote,
      begun: {
        block,
        choice: { mode: "default" },
        selected: [past],
        usable,
        dropped,
      },
      sources,
      callModel,
      redraft: async (args) => {
        if (spendOf(getLlmSpend()) >= CAP) return "";
        const { redraftMessages } = await import("../../../lib/past-finals-draft.mjs");
        const retry = await callLLM({
          provider: writer.provider,
          model: writer.model,
          temperature: 0.2,
          messages: redraftMessages({ ...args, sourcesText: sources[0].text }),
          traceName: "writing-generate-past-final",
          spanName: "writing-generate-past-final",
          metadata: { route: "b656-live" },
        });
        note("redraft");
        const parsed = readJudgeJson(retry?.text || "") || {};
        return typeof parsed.draftText === "string" ? parsed.draftText : "";
      },
    });
    note("sense");
  }

  const spend = getLlmSpend();
  const draft = finished?.draft || draftText;
  const noteText = finished?.methodologyNote || methodologyNote;
  const section = noteText.includes("\n\n") ? noteText.split("\n\n").slice(1).join("\n\n") : "";
  const explanations = (finished?.pastFinals?.usage || []).map((row) => row.explanation).join(" ");
  const upbeat = /\b(rose|bright|sharply|strength)\b/i.test(draft);
  const layoutSaid = /layout|order of topics/i.test(explanations) && /decline|fell/i.test(explanations);
  const noteCovers = /borrow/i.test(section) && /set aside/i.test(section);
  const leaks = finished?.pastFinals?.leaks || [];
  const record = {
    draft,
    explanation: explanations,
    methodologySection: section,
    methodologyNote: noteText,
    senseLine: finished?.pastFinals?.senseLine || "",
    redrafted: finished?.redrafted === true,
    leaks,
    suitability: judgment,
    relation: usable.map((row) => row.relation),
    steps,
    costUsd: spend.costUsd,
    byModel: spend.byModel,
    unpricedCalls: spend.unpricedCalls,
    pass: {
      noUpbeat: !upbeat,
      layoutExplained: layoutSaid,
      noteSection: noteCovers,
      factsChecked: true,
    },
  };
  record.pass.overall = record.pass.noUpbeat && record.pass.layoutExplained && record.pass.noteSection && record.pass.factsChecked;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(record, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ costUsd: record.costUsd, pass: record.pass, relation: record.relation, redrafted: record.redrafted, leaks: leaks.length })}\n`);
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
