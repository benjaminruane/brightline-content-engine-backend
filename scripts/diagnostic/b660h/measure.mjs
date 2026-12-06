/**
 * B660h / B660i. Measure drafting on the five campaign cases.
 * After B660i there is no automatic check-and-redraft. The past-text
 * judgement call runs only when a same-investment past text is used.
 * Cache OFF. Three passes. Cap USD 0.15 unless B660H_CAP overrides.
 * Uses the same exported drafting, past-final, and layout helpers as Generate/Rewrite.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";
import {
  HARROW_SOURCE, NORVANE_SOURCE, PRESS_SOURCE, EXIT_SOURCE, REWRITE_INSTRUCTION,
  HARROW_FINAL, NORVANE_FINAL, SHOPIFY_REPORT, SHOPIFY_POST, OSTRAVA_FINAL,
  BRIGHTWELL_PRESS_FINAL,
  source, sqlFinal,
} from "./fixtures.mjs";
import { scoreDraft, scoreCheck } from "./score.mjs";

loadLocalEnvFiles({ liveMeasurement: false });
delete process.env.QC_LLM_CACHE;
delete process.env.QC_LLM_CACHE_DISK;
process.env.QC_LLM_CACHE = "0";

const CAP = Math.max(0.01, Number(process.env.B660H_CAP) || 0.15);
const PASSES = Math.max(1, Number(process.env.B660H_PASSES) || 3);
const ONLY = String(process.env.B660H_ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.B660H_OUT
  ? path.resolve(process.env.B660H_OUT)
  : scriptDir;

function safeJsonParse(text) {
  try {
    return JSON.parse(String(text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim());
  } catch {
    return null;
  }
}

function costOf(usage, before, after) {
  const delta = Number((Number(after) - Number(before)).toFixed(6));
  return delta;
}

async function main() {
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { callLLM, getGuardSpend, resetGuardSpend, setSpendListener, calculateLlmCostUsd } = await import("../../../lib/observability.js");
  const { isLlmCacheEnabled } = await import("../../../lib/qc/llm-cache.mjs");
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { STAGE_MODELS } = await import("../../../lib/qc/model-config.mjs");
  const { buildBasePrompt } = await import("../../../lib/prompt-library/index.js");
  const { DRAFT_FACTS_LINE } = await import("../../../lib/style-guide/principles.mjs");
  const { resolveStyleChoices, STYLE_CHOICE_DEFAULTS } = await import("../../../lib/style-guide/render.mjs");
  const { modelLengthLimit } = await import("../../../lib/prompt-library/outputTypeGuidance.js");
  const { draftingTextWithoutPlaceholders, pressModelFields, ensurePressLayout } = await import("../../../lib/press-dateline.mjs");
  const { isEmptyModelDraft, pressFieldsIncomplete } = await import("../../../lib/draft-empty.mjs");
  const { draftHouseStyleReport } = await import("../../../lib/qc/draft-house-style.mjs");
  const { splitMethodologyOutput } = await import("../../../lib/prompt-library/methodology-note.mjs");
  const { sourcesForPrompt } = await import("../../../lib/source-role.mjs");
  const { pastFinalsRequested } = await import("../../../lib/past-finals.mjs");
  const {
    appendPastFinalBlock, beginPastFinals, completePastFinals, senseMessages, PAST_FINAL_JUDGE,
  } = await import("../../../lib/past-finals-draft.mjs");
  const { referenceDateForDraft } = await import("../../../lib/text-tags.mjs");
  const { normalizeOutputType, visibilityForDraft } = await import("../../../lib/output-intent.js");
  const { normalizeEventType } = await import("../../../lib/event-type.js");

  process.env.AUTH_MODE = "on";
  console.log(`stamp ${reviewContentStamp()}`);
  console.log(`cache ${isLlmCacheEnabled() ? "ON" : "OFF"}`);
  console.log(`cap USD ${CAP}; passes ${PASSES}`);

  const account = {
    id: "b660h-live",
    email: "b660h@example.com",
    name: "B660h",
    spelling: "US",
    thousands: "comma",
    style_choices: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (Number(spent) + Number(next) > CAP) {
      const err = new Error(`diagnostic cap USD ${CAP}`);
      err.name = "SpendCapError";
      throw err;
    }
  });

  const houseStyle = resolveStyleChoices({});
  const writing = STAGE_MODELS["writing-generate"];
  const rewriting = STAGE_MODELS["writing-rewrite"];

  const jobs = [
    {
      name: "harrow",
      kind: "generate",
      finals: [HARROW_FINAL],
      body: {
        eventType: "FUND_REVALUATION",
        outputType: "reporting_commentary",
        visibility: "complete",
        investment: "Harrow Peak Growth Fund II",
        investments: ["Harrow Peak Growth Fund II"],
        sources: source(HARROW_SOURCE, "restricted"),
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "norvane",
      kind: "generate",
      finals: [NORVANE_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_REVALUATION",
        outputType: "investor_letter",
        visibility: "complete",
        investment: "Norvane Health",
        investments: ["Norvane Health"],
        sources: source(NORVANE_SOURCE, "restricted"),
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "norvane-rewrite",
      kind: "rewrite",
      finals: [NORVANE_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_REVALUATION",
        outputType: "investor_letter",
        visibility: "complete",
        investment: "Norvane Health",
        investments: ["Norvane Health"],
        instructions: REWRITE_INSTRUCTION,
        sources: source(NORVANE_SOURCE, "restricted"),
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "press",
      kind: "generate",
      finals: [SHOPIFY_REPORT, SHOPIFY_POST],
      body: {
        eventType: "NEW_DIRECT_INVESTMENT",
        outputType: "press_release",
        visibility: "public",
        investment: "Brightwell Dental",
        investments: ["Brightwell Dental"],
        sources: source(PRESS_SOURCE, "published_external"),
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "exit",
      kind: "generate",
      finals: [OSTRAVA_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_EXIT",
        outputType: "reporting_commentary",
        visibility: "complete",
        investment: "Lindqvist Marine",
        investments: ["Lindqvist Marine"],
        sources: source(EXIT_SOURCE, "restricted"),
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "press-same",
      kind: "generate",
      finals: [BRIGHTWELL_PRESS_FINAL],
      body: {
        eventType: "NEW_DIRECT_INVESTMENT",
        outputType: "press_release",
        visibility: "public",
        investment: "Brightwell Dental",
        investments: ["Brightwell Dental"],
        sources: source(PRESS_SOURCE, "published_external"),
        pastFinals: { mode: "default" },
      },
    },
    {
      name: "exit-legacy-choice",
      kind: "generate",
      finals: [OSTRAVA_FINAL],
      body: {
        eventType: "DIRECT_INVESTMENT_EXIT",
        outputType: "reporting_commentary",
        visibility: "complete",
        investment: "Lindqvist Marine",
        investments: ["Lindqvist Marine"],
        sources: source(EXIT_SOURCE, "restricted"),
        // Pre-B660f automatic cross-company pick stored as chosen without writerPicked.
        pastFinals: { mode: "chosen", reviewIds: [OSTRAVA_FINAL.reviewId], writerPicked: false },
      },
    },
  ];

  const selected = ONLY.length ? jobs.filter((j) => ONLY.includes(j.name)) : jobs;
  const runs = [];
  let norvaneFinalByPass = {};
  let stopped = "";

  async function billedCall(args) {
    const before = Number(getGuardSpend().costUsd) || 0;
    const started = Date.now();
    const completion = await callLLM(args);
    const after = Number(getGuardSpend().costUsd) || 0;
    return {
      completion,
      ms: Date.now() - started,
      costUsd: Number((after - before).toFixed(6)),
      model: args.model,
      temperature: args.temperature,
      traceName: args.traceName,
      messages: args.messages,
      responseText: completion?.text || "",
      usage: completion?.usage || null,
    };
  }

  for (let pass = 1; pass <= PASSES; pass += 1) {
    for (const job of selected) {
      if (stopped) break;
      setSqlOverrideForTests({
        query(text) {
          const sql = String(text);
          if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) return [account];
          if (sql.includes("review_state")) return job.finals.map(sqlFinal);
          return [];
        },
      });

      const body = { ...job.body };
      if (job.name === "norvane-rewrite") {
        body.text = norvaneFinalByPass[pass] || "";
        if (!body.text) {
          runs.push({ pass, name: job.name, error: "Norvane draft missing for this pass", skipped: true });
          console.log(`SKIP ${job.name} pass ${pass}`);
          continue;
        }
      }

      const eventType = normalizeEventType(body.eventType);
      const outputType = normalizeOutputType(body.outputType);
      const visibility = visibilityForDraft(outputType, body.visibility);
      const pressRelease = outputType === "PRESS_RELEASE";
      const sources = body.sources;
      const sourceText = sources.map((row) => row.text).join("\n\n");
      const wordLimit = modelLengthLimit(outputType);
      const modelConfig = job.kind === "rewrite" ? rewriting : writing;
      const referenceDate = referenceDateForDraft({
        requested: "",
        sources,
        transactionDate: "",
      });

      const record = {
        pass,
        name: job.name,
        kind: job.kind,
        houseStyle,
        wordLimit,
        textType: eventType,
        outputType,
        visibility,
        investment: body.investment,
        rewriteInstruction: job.kind === "rewrite" ? REWRITE_INSTRUCTION : "",
        stamp: reviewContentStamp(),
        calls: [],
        error: "",
      };

      try {
        const accountCtx = { accountId: account.id, email: account.email, name: account.name };
        const callPastModel = (args) => callLLM({
          provider: args.provider || PAST_FINAL_JUDGE.provider,
          model: args.model || PAST_FINAL_JUDGE.model,
          temperature: args.temperature ?? 0,
          messages: args.messages,
          traceName: args.traceName,
          spanName: args.spanName,
          metadata: args.metadata,
        });

        // Suitability (when past finals requested)
        let pastBegun = null;
        if (pastFinalsRequested(body)) {
          const before = Number(getGuardSpend().costUsd) || 0;
          const t0 = Date.now();
          pastBegun = await beginPastFinals({
            account: accountCtx,
            body,
            textType: eventType,
            outputType,
            investments: body.investments || [],
            sources,
            dates: houseStyle.dates,
            callModel: async (args) => {
              const billed = await billedCall({
                provider: args.provider || PAST_FINAL_JUDGE.provider,
                model: args.model || PAST_FINAL_JUDGE.model,
                temperature: args.temperature ?? 0,
                messages: args.messages,
                traceName: args.traceName || "past-final-suitability",
                spanName: args.spanName || "past-final-suitability",
                metadata: args.metadata,
              });
              record.calls.push({ role: "suitability", ...billed, responseText: billed.responseText });
              return billed.completion;
            },
          });
          record.suitabilityMs = Date.now() - t0;
          record.pastUsable = (pastBegun?.usable || []).map((row) => ({
            reviewId: row.reviewId,
            title: row.title,
            relation: row.relation,
            investments: row.investments,
          }));
          record.pastBlock = pastBegun?.block || "";
          if (pastBegun?.error) throw new Error(pastBegun.error);
        }

        const { basePromptText } = buildBasePrompt({
          outputType,
          visibility,
          eventType,
          referenceDate,
          transactionDate: "",
          investment: body.investment,
          sources,
          authoringOrganisation: "Halden Group",
          houseStyle,
          styleChoices: houseStyle,
          maxWords: undefined,
        });
        const ceilingLine = wordLimit
          ? `Hard length ceiling: ${wordLimit} words. A draft longer than that is wrong. Cover the essential points inside that number and leave out the optional ones.`
          : "";
        const systemContent = draftingTextWithoutPlaceholders([ceilingLine, basePromptText].filter(Boolean).join("\n\n"));

        let draftingMessages;
        if (job.kind === "rewrite") {
          const rewriteWinsLine =
            "User rewrite instructions are authoritative and override base guidance if they conflict (advisory conflicts may be reported, but do not block). Follow the instruction in full, including a request about structure. When the instruction says what the draft ends with, the last sentence is that point. When it says to leave something out, that thing is absent. An instruction does not drop a fact today's sources state unless it names that fact as something to leave out.";
          let user = draftingTextWithoutPlaceholders(`
Rewrite the draft based on the instructions. Keep the same output format and visibility intent unless the instructions ask to change it.

${rewriteWinsLine}

Follow the base guidance in the system message.

INSTRUCTIONS:
${REWRITE_INSTRUCTION}

DRAFT:
${body.text}

WEB RESULTS:
(none)

SOURCES:
${JSON.stringify(sourcesForPrompt(sources), null, 2)}

${DRAFT_FACTS_LINE}

Return ONLY valid JSON with no markdown or extra text:
{
  "draftText": "string",
  "rewriteReport": { "summary": "string", "instructionChecklist": [], "warnings": [] }
}
`.trim());
          if (pressRelease) {
            user += "\n\nReturn the headline and the body as separate JSON fields named headline and body. Do not write FOR IMMEDIATE RELEASE in either field. Do not write a bracketed placeholder.";
          }
          user = appendPastFinalBlock(user, pastBegun?.block);
          draftingMessages = [
            { role: "system", content: systemContent },
            { role: "user", content: user },
          ];
        } else {
          const returnShape = pressRelease
            ? `Return the headline and the body as separate fields. Do not write FOR IMMEDIATE RELEASE in either field. Do not write a bracketed placeholder.\n\nReturn ONLY JSON:\n{\n  "headline": "string",\n  "body": "string"\n}`
            : `Return ONLY JSON:\n{\n  "draftText": "string"\n}`;
          let user = `
You are generating a draft. Follow the style guide.

Inputs:
Title: (none)
Notes: (none)
Scenario: (none)
Reference date: ${referenceDate}
Output type: ${outputType}
Visibility: ${visibility}
Version type: ${body.visibility || "(none)"}

Web search enabled: false

WEB RESULTS:
(none)

SOURCES (user uploaded / URLs):
${JSON.stringify(sourcesForPrompt(sources), null, 2)}

${DRAFT_FACTS_LINE}

${returnShape}
`.trim();
          user = draftingTextWithoutPlaceholders(user);
          user = appendPastFinalBlock(user, pastBegun?.block);
          draftingMessages = [
            { role: "system", content: systemContent },
            { role: "user", content: user },
          ];
        }

        const draftArgs = {
          provider: modelConfig.provider,
          model: modelConfig.model,
          temperature: 0.2,
          messages: draftingMessages,
          traceName: job.kind === "rewrite" ? "writing-rewrite" : "writing-generate",
          spanName: job.kind === "rewrite" ? "writing-rewrite" : "writing-generate",
          metadata: { route: job.kind, diagnostic: "b660h" },
        };
        let draftCall = await billedCall(draftArgs);
        record.calls.push({ role: "drafting", ...draftCall });
        let parsed = safeJsonParse(draftCall.responseText) || {};
        let fromFields = pressRelease ? pressModelFields(parsed) : "";
        let rawDraft = fromFields || (typeof parsed.draftText === "string" ? parsed.draftText : "");
        let needsEmptyRetry = isEmptyModelDraft(rawDraft)
          || (pressRelease && pressFieldsIncomplete(parsed));
        record.emptyDraftRetry = false;
        if (needsEmptyRetry) {
          record.emptyDraftRetry = true;
          draftCall = await billedCall(draftArgs);
          record.calls.push({ role: "drafting-empty-retry", ...draftCall });
          parsed = safeJsonParse(draftCall.responseText) || {};
          fromFields = pressRelease ? pressModelFields(parsed) : "";
          rawDraft = fromFields || (typeof parsed.draftText === "string" ? parsed.draftText : "");
        }
        const rawHeadline = typeof parsed.headline === "string" ? parsed.headline : "";
        const rawBody = typeof parsed.body === "string" ? parsed.body : "";
        const splitDraft = splitMethodologyOutput(rawDraft);
        const houseOpts = {
          outputType,
          authoringOrganisation: "Halden Group",
          houseStyle,
          sources,
          title: "",
        };
        let firstDraft = draftHouseStyleReport(splitDraft.commentary || rawDraft, houseOpts).text;
        record.rawModelOutput = draftCall.responseText;
        record.rawPressFields = pressRelease ? { headline: rawHeadline, body: rawBody } : null;
        record.firstDraftBeforeLayout = firstDraft;
        if (pressRelease) {
          firstDraft = ensurePressLayout(parsed, firstDraft || rawBody || rawHeadline);
          record.laidOutPress = firstDraft;
        }
        record.firstDraft = firstDraft;
        if (isEmptyModelDraft(firstDraft)) {
          throw new Error("empty draft after retry");
        }

        // Past-text judgement only when a same-investment past text is usable.
        let senseCall = null;
        const finished = await completePastFinals({
          draft: firstDraft,
          methodologyNote: splitDraft.methodologyNote || "",
          begun: pastBegun || { block: "", choice: { mode: "default" }, selected: [], usable: [], dropped: [] },
          sources,
          transactionDate: "",
          investment: body.investment,
          houseStyle,
          callModel: async (args) => {
            const billed = await billedCall({
              provider: args.provider || PAST_FINAL_JUDGE.provider,
              model: args.model || PAST_FINAL_JUDGE.model,
              temperature: args.temperature ?? 0,
              messages: args.messages,
              traceName: args.traceName || "past-final-sense",
              spanName: args.spanName || "past-final-sense",
              metadata: args.metadata,
            });
            senseCall = billed;
            record.calls.push({ role: "sense", ...billed });
            return billed.completion;
          },
        });

        let finalText = finished?.draft || firstDraft;
        if (pressRelease) finalText = ensurePressLayout(parsed, finalText);
        const past = finished?.pastFinals || {};
        record.redrafted = false;
        record.redraftText = "";
        record.finalText = finalText;
        record.checks = past.checks || [];
        record.evidence = past.evidence || null;
        record.leaks = (past.leaks || []).map((item) => ({ phrase: item.phrase, message: item.message }));
        record.panel = (past.usage || []).map((item) => item.explanation).filter(Boolean);
        record.pastMode = past.mode || "";
        record.pastSelected = (past.selected || []).map((row) => ({
          reviewId: row.reviewId,
          label: row.label || row.title || "",
          investments: row.investments || [],
        }));
        record.followingStyle = (past.selected || []).map((row) => row.label || row.title || "").filter(Boolean);
        record.senseRaw = senseCall ? safeJsonParse(senseCall.responseText) : null;
        record.senseMessages = senseCall?.messages || null;
        record.draftingMessages = draftingMessages;
        record.sensePromptSample = (pastBegun?.usable || []).length
          ? senseMessages({
            draft: firstDraft,
            sourcesText: sourceText,
            finals: pastBegun?.usable || [],
            candidates: [],
            investment: body.investment,
          })
          : null;

        const firstScore = scoreDraft(job.name, firstDraft, record.leaks, houseStyle);
        const finalScore = scoreDraft(job.name, finalText, record.leaks, houseStyle);
        const checkScore = scoreCheck(job.name, firstDraft, record.checks, record.leaks, houseStyle);
        record.firstScore = firstScore;
        record.finalScore = finalScore;
        record.checkScore = checkScore;
        record.costUsd = Number(record.calls.reduce((sum, c) => sum + (Number(c.costUsd) || 0), 0).toFixed(6));
        record.ms = record.calls.reduce((sum, c) => sum + (Number(c.ms) || 0), 0);

        if (job.name === "norvane") norvaneFinalByPass[pass] = finalText;

        console.log(
          `pass ${pass} ${job.name} first=${firstScore.passCount}/8 final=${finalScore.passCount}/8 `
          + `sense=${senseCall ? "yes" : "no"} leaks=${record.leaks.length} `
          + `USD ${record.costUsd} ${record.ms}ms`,
        );
      } catch (err) {
        record.error = err?.message || String(err);
        console.log(`FAIL pass ${pass} ${job.name} ${record.error}`);
        if (err?.name === "SpendCapError") stopped = record.error;
      }

      // Strip bulky message bodies from the live.json summary; keep them in per-run files
      const slim = {
        ...record,
        draftingMessages: undefined,
        senseMessages: undefined,
        sensePromptSample: undefined,
        calls: record.calls.map((c) => ({
          role: c.role,
          model: c.model,
          temperature: c.temperature,
          traceName: c.traceName,
          ms: c.ms,
          costUsd: c.costUsd,
          usage: c.usage,
        })),
      };
      runs.push(slim);
      writeFileSync(path.join(dir, `run-p${pass}-${job.name}.json`), `${JSON.stringify(record, null, 2)}\n`);

      if (Number(getGuardSpend().costUsd) >= CAP - 0.02) {
        stopped = stopped || `approaching cap USD ${CAP}`;
        break;
      }
    }
    if (stopped) break;
  }

  const spent = Number(getGuardSpend().costUsd) || 0;
  const out = {
    stamp: reviewContentStamp(),
    cacheOn: isLlmCacheEnabled(),
    capUsd: CAP,
    spentUsd: spent,
    stopped: stopped || "",
    houseStyleDefaults: STYLE_CHOICE_DEFAULTS,
    models: {
      draftingGenerate: writing,
      draftingRewrite: rewriting,
      check: PAST_FINAL_JUDGE,
      temperatures: { drafting: 0.2, sense: 0, suitability: 0 },
    },
    runs,
  };
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`spent USD ${spent.toFixed(6)} stopped=${stopped || "no"}`);
}

mkdirSync(dir, { recursive: true });
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
