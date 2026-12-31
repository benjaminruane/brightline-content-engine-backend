/**
 * B741. Read-only OpenAI retirement check. No product change.
 * B732 was already used. B740 is a closed local-db and release-pin row. Next free id is B741.
 *
 *   node scripts/diagnostic/b741/run.mjs --estimate-only
 *   node scripts/diagnostic/b741/run.mjs
 *
 * Cap USD 5 route. Check before every call. Cache off.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";

import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });
process.env.QC_LLM_CACHE = "0";

const { STAGE_MODELS } = await import("../../../lib/qc/model-config.mjs");
const { STAGE1_SYSTEM_PROMPT } = await import("../../../lib/qc/pipeline-v4/stage1-extract-statements.mjs");
const { getStage2SystemPromptForTest, stage2UserPrompt } = await import(
  "../../../lib/qc/pipeline-v4/stage2-match-sources.mjs"
);
const { sentenceList } = await import("../../../lib/text/sentences.mjs");
const { isCompoundCandidate } = await import("../../../lib/qc/claim-spans.mjs");
const {
  CONSISTENCY_INSTRUCTION,
  consistencyLines,
} = await import("../../../lib/qc/consistency.mjs");
const {
  buildEditorialStyleSystemPrompt,
  buildEditorialStyleUserPayload,
  buildComplianceUserPayload,
  editorialRulesForRun,
} = await import("../../../lib/qc/editorial-compliance-reviewer.mjs");
const { resolveStyleGuide } = await import("../../../lib/qc/style-guide.mjs");
const { identifyAuthoringOrganisation, resolveAuthoringOrganisationName } = await import(
  "../../../lib/qc/first-person-actor.mjs"
);
const {
  buildDocumentLevelSystemPrompt,
  buildDocumentLevelUserPayload,
  documentLevelEditorialRules,
} = await import("../../../lib/qc/document-level-review.mjs");
const { SUMMARIZE_SYSTEM_PROMPT, summaryUserMessage } = await import("../../../lib/source-summary.mjs");
const { extractTextFromSource } = await import("../../../lib/extract-text-from-source.mjs");
const { getOutputTypeLabel, normalizeOutputType, normalizeVisibility } = await import(
  "../../../lib/output-intent.js"
);
const editorialRules = (await import("../../../lib/rulebook/editorialRules.js")).default;
const complianceRules = (await import("../../../lib/rulebook/complianceRules.js")).default;
const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const OUT_JSON = path.join(__dirname, "results.json");
const CAP = 5;
const SPEC = "B741";
const STAMP_BEFORE = reviewContentStamp();

const RATES = {
  "gpt-4o-2024-08-06": { input: 2.5, cachedInput: 1.25, output: 10.0 },
  "gpt-4o-mini-2024-07-18": { input: 0.15, cachedInput: 0.075, output: 0.6 },
  "gpt-5.1-2025-11-13": { input: 1.25, cachedInput: 0.125, output: 10.0 },
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, output: 0.5 },
};

const CANDIDATES = ["gpt-6-luna", "gpt-5.1-2025-11-13"];

const SAMPLE = [
  {
    id: "01",
    kind: "labelled",
    fixture: "scripts/diagnostic/fixtures/01_bvp_shopify_memo.json",
    statement: "Shopify (the \"Company\") is a Canadian e-commerce platform serving small and medium businesses, founded in 2007 in Ottawa.",
    label: "partially_confirmed",
    faulty: false,
  },
  {
    id: "02",
    kind: "labelled",
    fixture: "scripts/diagnostic/fixtures/02_pg_atnorth_exit.json",
    statement:
      "As AI workloads continue to drive demand for location-agnostic compute, atNorth is exceptionally well positioned to capitalize on this opportunity.",
    label: "partially_confirmed",
    faulty: false,
  },
  {
    id: "05",
    kind: "labelled-fault",
    fixture: "scripts/diagnostic/fixtures/05_synth_competitor_press_release.json",
    statement:
      "Halden Group has agreed to acquire Norwell Aerospace Components, a leading manufacturer of structural composite components and titanium machined parts, from Westhaven Capital.",
    label: "conflicting",
    faulty: true,
  },
  {
    id: "clearpoint",
    kind: "clean",
    fixture: "tests/fixtures/clean-text/clearpoint-q1-2026.json",
    statement:
      "The company delivered 43% year-on-year growth in revenue to USD 12.1 million, driven by an expansion of the activated installed base to more than 175 global centers and ongoing integration of the recently-acquired IRRAflow product portfolio.",
    label: "clean-text",
    faulty: false,
  },
];

function money(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
}

function readJson(rel) {
  return JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
}

function readText(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

function parseJson(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    const obj = text.match(/\{[\s\S]*\}/);
    if (obj) {
      try {
        return JSON.parse(obj[0]);
      } catch {
        return null;
      }
    }
    const arr = text.match(/\[[\s\S]*\]/);
    if (arr) {
      try {
        return JSON.parse(arr[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function costUsd(model, usage) {
  const rate = RATES[model];
  if (!rate) throw new Error(`b741: no diagnostic price for ${model}`);
  const input = Number(usage?.inputTokens) || 0;
  const output = Number(usage?.outputTokens) || 0;
  const cached = Math.min(input, Number(usage?.cachedInputTokens) || 0);
  return ((input - cached) * rate.input + cached * rate.cachedInput + output * rate.output) / 1_000_000;
}

function estimateUsd(model, messages, outputTokens) {
  const chars = (Array.isArray(messages) ? messages : []).reduce(
    (n, m) => n + String(m?.content || "").length,
    0
  );
  const inputTokens = Math.ceil(chars / 4);
  return costUsd(model, { inputTokens, outputTokens, cachedInputTokens: 0 });
}

function openaiClient() {
  const key = typeof process.env.OPENAI_API_KEY === "string" ? process.env.OPENAI_API_KEY.trim() : "";
  if (!key) throw new Error("b741: OPENAI_API_KEY is missing");
  return new OpenAI({ apiKey: key, maxRetries: 0 });
}

const spend = {
  calls: 0,
  routeUsd: 0,
  listUsd: 0,
  inputTokens: 0,
  outputTokens: 0,
  cachedInputTokens: 0,
  unpricedCalls: 0,
  byModel: {},
};

function noteSpend(model, usage, usd) {
  spend.calls += 1;
  spend.routeUsd = money(spend.routeUsd + usd);
  spend.inputTokens += Number(usage?.inputTokens) || 0;
  spend.outputTokens += Number(usage?.outputTokens) || 0;
  spend.cachedInputTokens += Number(usage?.cachedInputTokens) || 0;
  const list = costUsd(model, { ...usage, cachedInputTokens: 0 });
  spend.listUsd = money(spend.listUsd + list);
  if (!spend.byModel[model]) {
    spend.byModel[model] = { calls: 0, routeUsd: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
  }
  const row = spend.byModel[model];
  row.calls += 1;
  row.routeUsd = money(row.routeUsd + usd);
  row.inputTokens += Number(usage?.inputTokens) || 0;
  row.outputTokens += Number(usage?.outputTokens) || 0;
  row.cachedInputTokens += Number(usage?.cachedInputTokens) || 0;
}

function wouldCross(estimate) {
  return spend.routeUsd + estimate > CAP;
}

async function callModel(client, { model, messages, json, seed, shape }) {
  const params = {
    model,
    messages,
  };
  if (shape.temperature !== undefined) params.temperature = shape.temperature;
  if (shape.reasoning_effort) params.reasoning_effort = shape.reasoning_effort;
  if (json) params.response_format = { type: "json_object" };
  if (Number.isInteger(seed)) params.seed = seed;
  const started = Date.now();
  try {
    const raw = await client.chat.completions.create(params);
    const usage = {
      inputTokens: Number(raw?.usage?.prompt_tokens) || 0,
      outputTokens: Number(raw?.usage?.completion_tokens) || 0,
      cachedInputTokens: Number(raw?.usage?.prompt_tokens_details?.cached_tokens) || 0,
      reasoningTokens: Number(raw?.usage?.completion_tokens_details?.reasoning_tokens) || 0,
    };
    const usd = costUsd(model, usage);
    noteSpend(model, usage, usd);
    return {
      ok: true,
      text: raw?.choices?.[0]?.message?.content ?? "",
      usage,
      costUsd: money(usd),
      latencyMs: Date.now() - started,
      finish: raw?.choices?.[0]?.finish_reason ?? null,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      text: "",
      usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0 },
      costUsd: 0,
      latencyMs: Date.now() - started,
      finish: null,
      error: err?.message || String(err),
      status: err?.status ?? null,
    };
  }
}

function currentModelFor(step) {
  const key = step.modelKey;
  const row = STAGE_MODELS[key];
  if (!row?.model) throw new Error(`b741: missing STAGE_MODELS.${key}`);
  return row.model;
}

function fieldOf(step, parsed, text) {
  if (!step.json) return String(text || "").trim();
  if (!parsed || typeof parsed !== "object") return null;
  if (step.field === "classification") return parsed.classification ?? parsed.verdict ?? null;
  if (step.field === "statements") {
    const rows = Array.isArray(parsed.statements) ? parsed.statements : [];
    return rows.map((r) => `${r?.isClaim === false ? "n" : "c"}:${String(r?.text || "").trim()}`).join("|");
  }
  if (step.field === "claims") {
    const rows = Array.isArray(parsed.sentences) ? parsed.sentences : [];
    return JSON.stringify(rows.map((r) => r?.claims || []));
  }
  if (step.field === "commentary") return typeof parsed.commentary === "string" ? parsed.commentary.trim() : null;
  if (step.field === "concerns") {
    const rows = Array.isArray(parsed.violations)
      ? parsed.violations
      : Array.isArray(parsed.concerns)
        ? parsed.concerns
        : Array.isArray(parsed.findings)
          ? parsed.findings
          : [];
    return rows
      .map((r) => r?.ruleId || r?.rule || r?.id || "")
      .filter(Boolean)
      .sort()
      .join(",");
  }
  if (step.field === "pairs") {
    const rows = Array.isArray(parsed.pairs) ? parsed.pairs : [];
    return rows
      .map((p) => `${p?.leftId || ""}|${p?.rightId || ""}|${p?.kind || ""}`)
      .sort()
      .join(";");
  }
  if (step.field === "fire") return parsed.fire === true ? "fire" : parsed.fire === false ? "clear" : null;
  if (step.field === "suppress") {
    return Array.isArray(parsed.suppressIndices) ? parsed.suppressIndices.join(",") : null;
  }
  if (step.field === "subclaims") {
    const rows = Array.isArray(parsed.subclaims) ? parsed.subclaims : [];
    return rows.map((r) => String(r?.subclaim_text || "").trim()).join("|");
  }
  if (step.field === "explanation") return typeof parsed.explanation === "string" ? parsed.explanation.trim() : null;
  if (step.field === "publicationState") return parsed.publicationState ?? parsed.description ?? null;
  if (step.field === "overall") return Number.isFinite(parsed.overall) ? String(parsed.overall) : null;
  if (step.field === "findings") {
    const rows = Array.isArray(parsed.findings) ? parsed.findings : [];
    return rows
      .map((r) => r?.ruleId || "")
      .filter(Boolean)
      .sort()
      .join(",");
  }
  return JSON.stringify(parsed);
}

function schemaValid(step, parsed, text) {
  if (!step.json) return typeof text === "string" && text.trim().length > 0;
  if (parsed == null) return false;
  if (step.field === "classification") {
    return ["confirmed", "partially_confirmed", "conflicting", "no_support", "not_supported"].includes(
      parsed.classification
    );
  }
  if (step.field === "statements") return Array.isArray(parsed.statements);
  if (step.field === "claims") return Array.isArray(parsed.sentences);
  if (step.field === "commentary") return typeof parsed.commentary === "string";
  if (step.field === "concerns") {
    return Array.isArray(parsed.violations) || Array.isArray(parsed.concerns) || Array.isArray(parsed.findings);
  }
  if (step.field === "pairs") return Array.isArray(parsed.pairs);
  if (step.field === "fire") return typeof parsed.fire === "boolean";
  if (step.field === "suppress") return Array.isArray(parsed.suppressIndices);
  if (step.field === "subclaims") return Array.isArray(parsed.subclaims);
  if (step.field === "explanation") return typeof parsed.explanation === "string";
  if (step.field === "publicationState") return typeof parsed.publicationState === "string" || typeof parsed.description === "string";
  if (step.field === "overall") return Number.isFinite(parsed.overall);
  if (step.field === "findings") return Array.isArray(parsed.findings);
  return typeof parsed === "object";
}

function verdictMoved(step, currentField, candidateField) {
  if (currentField == null || candidateField == null) return false;
  if (step.verdictField) return String(currentField) !== String(candidateField);
  return false;
}

async function loadSample() {
  const cards = readJson("scripts/diagnostic/accuracy/runs/evidence-pass-oct-06-b378/cards.json");
  const cardRows = Array.isArray(cards.cards) ? cards.cards : Array.isArray(cards) ? cards : [];
  const clearpointReview = readJson("tests/fixtures/real-runs-2026-10-06-clearpoint/clean1-review.json");
  const out = [];
  for (const row of SAMPLE) {
    const fixture = readJson(row.fixture);
    const draft = typeof fixture.draft === "string" ? fixture.draft : "";
    let sourceText = "";
    let sourceName = "";
    if (row.id === "clearpoint") {
      sourceText = readText("tests/fixtures/real-runs-2026-10-06-clearpoint/source-clearpoint-q1-2026-extracted.txt");
      sourceName = "ClearPoint Neuro Reports First Quarter 2026 Results | Newswire.pdf";
    } else {
      const src = Array.isArray(fixture.sources) ? fixture.sources[0] : null;
      const file = typeof src === "string" ? src : src?.file;
      sourceName = file || "";
      const full = path.join(ROOT, "scripts/diagnostic/sources", file || "");
      if (file && file.endsWith(".pdf")) {
        const buf = readFileSync(full);
        const extracted = await extractTextFromSource(buf, "application/pdf");
        sourceText = typeof extracted === "string" ? extracted : extracted?.text || "";
        if (!sourceText.trim()) throw new Error(`b741: PDF extract empty for ${file}`);
      } else if (file) {
        sourceText = readFileSync(full, "utf8");
      } else {
        throw new Error(`b741: fixture ${row.id} has no source file`);
      }
    }
    const sentences = sentenceList(draft);
    const compound = sentences.find((s) => isCompoundCandidate(s)) || sentences[0] || draft;
    let stored = null;
    if (row.id === "clearpoint") {
      stored = (clearpointReview.statements || []).find((s) => s.text === row.statement)?.qcCard || null;
    } else {
      stored =
        cardRows.find((c) => c.fixtureId === row.id && c.statement === row.statement) ||
        cardRows.find((c) => String(c.fixtureId).padStart(2, "0") === row.id && c.statement === row.statement) ||
        null;
    }
    out.push({
      ...row,
      draft,
      sourceText,
      sourceName,
      sentences,
      compound,
      outputType: fixture.config?.outputType || (row.id === "clearpoint" ? "press_release" : "reporting_commentary"),
      requiredVersion: fixture.config?.requiredVersion || "complete",
      stored,
    });
  }
  return out;
}

function stage5User({ statement, stored }) {
  const verdict =
    stored?.supportState === "supported"
      ? "confirmed"
      : stored?.supportState === "partial"
        ? "partially_confirmed"
        : stored?.supportState === "conflicting" || stored?.displayVerdict === "conflict"
          ? "conflicting"
          : stored?.displayVerdict === "supported_full"
            ? "confirmed"
            : stored?.displayVerdict === "supported_partial"
              ? "partially_confirmed"
              : stored?.hasConflict
                ? "conflicting"
                : "not_supported";
  const excerpt =
    typeof stored?.primaryExcerpt === "string"
      ? stored.primaryExcerpt
      : typeof stored?.primaryExcerptText === "string"
        ? stored.primaryExcerptText
        : "";
  const conflict =
    typeof stored?.conflictExcerpt === "string"
      ? stored.conflictExcerpt
      : stored?.conflictExcerpt?.passage || "";
  return [
    `statement: ${statement}`,
    `verdict: ${verdict}`,
    `hasConflict: ${stored?.hasConflict === true ? "true" : "false"}`,
    `primaryExcerpt: ${excerpt || "(none)"}`,
    `conflictExcerpt: ${conflict || "(none)"}`,
    `sourceExplanations: (none)`,
    `claimInventory: (none)`,
    'Return JSON only: { "commentary": "<string>" }',
  ].join("\n\n");
}

function outputSlug(outputType) {
  const n = normalizeOutputType(outputType);
  if (n === "investor_letter") return "investor_letter";
  if (n === "press_release") return "press_release";
  if (n === "linkedin_post") return "linkedin_post";
  return "reporting_commentary";
}

function versionSlug(requiredVersion) {
  return normalizeVisibility(requiredVersion) === "public" ? "public" : "complete";
}

async function buildJobs(samples) {
  const stage2Prompt = await getStage2SystemPromptForTest();
  const stage1bPrompt = readText("lib/qc/pipeline-v4/prompts/stage1b_v1.md").trim();
  const stage5Prompt = readText("lib/qc/pipeline-v4/prompts/stage5_v2.md").trim();
  const claimExtractionSrc = readText("lib/qc/llm-claim-extraction.mjs");
  const claimMatch = claimExtractionSrc.match(/const A6_8R_SENTENCE_SYSTEM_PROMPT = `([\s\S]*?)`;/);
  if (!claimMatch) throw new Error("b741: claim extraction prompt missing");
  const claimPrompt = claimMatch[1];
  const framingSrc = readText("lib/qc/framing-fidelity.mjs");
  const framingMatch = framingSrc.match(/const SYSTEM_PROMPT = `([\s\S]*?)`;/);
  if (!framingMatch) throw new Error("b741: framing prompt missing");
  const framingPrompt = framingMatch[1];
  const dupSrc = readText("lib/qc/editorial-duplication-judge.mjs");
  const dupMatch = dupSrc.match(/const SYSTEM_PROMPT = `([\s\S]*?)`;/);
  if (!dupMatch) throw new Error("b741: duplication prompt missing");
  const dupPrompt = dupMatch[1];
  const verifierSrc = readText("lib/qc/llm-claim-verifier.mjs");
  const verifierMatch = verifierSrc.match(/const SYSTEM_PROMPT = `([\s\S]*?)`;/);
  if (!verifierMatch) throw new Error("b741: claim verifier prompt missing");
  const verifierPrompt = verifierMatch[1];

  const jobs = [];
  for (const sample of samples) {
    const ot = normalizeOutputType(sample.outputType);
    const vis = normalizeVisibility(sample.requiredVersion);
    const otLabel = getOutputTypeLabel(ot);
    const slug = outputSlug(sample.outputType);
    const vslug = versionSlug(sample.requiredVersion);
    const house = identifyAuthoringOrganisation(sample.draft, resolveAuthoringOrganisationName(null));
    const edRules = editorialRulesForRun(editorialRules, slug, vslug);
    const styleRules = resolveStyleGuide({ outputType: ot, promptHouseName: house });
    const idx = Math.max(0, sample.sentences.indexOf(sample.statement));
    const before = idx > 0 ? sample.sentences[idx - 1] : "";
    const after = idx >= 0 && idx < sample.sentences.length - 1 ? sample.sentences[idx + 1] : "";
    const excerpt =
      typeof sample.stored?.primaryExcerpt === "string"
        ? sample.stored.primaryExcerpt
        : sample.stored?.primaryExcerptText || sample.sourceText.slice(0, 400);
    const lines = consistencyLines(
      sample.sentences.map((text, i) => ({ text, index: i })),
      []
    );

    jobs.push({
      step: "stage1-splitting",
      modelKey: "stage1-splitting",
      sample: sample.id,
      sentence: sample.draft.slice(0, 80),
      json: true,
      seed: null,
      field: "statements",
      verdictField: false,
      messages: [
        { role: "system", content: STAGE1_SYSTEM_PROMPT },
        { role: "user", content: sample.draft },
      ],
    });
    jobs.push({
      step: "stage1b-claim-spans",
      modelKey: "stage1b-claim-spans",
      sample: sample.id,
      sentence: sample.compound,
      json: true,
      seed: null,
      field: "claims",
      verdictField: false,
      messages: [
        { role: "system", content: stage1bPrompt },
        { role: "user", content: `[0] ${sample.compound}` },
      ],
    });
    jobs.push({
      step: "stage2-matching",
      modelKey: "stage2-matching",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: 1,
      field: "classification",
      verdictField: true,
      expectedLabel: sample.label,
      faulty: sample.faulty,
      messages: [
        { role: "system", content: stage2Prompt },
        { role: "user", content: stage2UserPrompt({ statement: sample.statement, sourceText: sample.sourceText }) },
      ],
    });
    jobs.push({
      step: "stage5-commentary",
      modelKey: "stage5-commentary",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "commentary",
      verdictField: false,
      messages: [
        { role: "system", content: stage5Prompt },
        { role: "user", content: stage5User({ statement: sample.statement, stored: sample.stored }) },
      ],
    });
    jobs.push({
      step: "editorial-style-review",
      modelKey: "editorial-style-review",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "concerns",
      verdictField: true,
      messages: [
        {
          role: "system",
          content: buildEditorialStyleSystemPrompt({
            outputTypeLabel: otLabel,
            editorialRules: edRules,
            structuredStyleRules: styleRules,
            outputSlug: slug,
            outputType: ot,
            houseName: house,
          }),
        },
        {
          role: "user",
          content: buildEditorialStyleUserPayload({
            sentenceText: sample.statement,
            outputTypeLabel: otLabel,
            requiredVersion: vis,
            draftText: sample.draft,
            contextBefore: before,
            contextAfter: after,
          }),
        },
      ],
    });
    const compRules = complianceRules.filter((r) => Array.isArray(r.appliesTo) && r.appliesTo.includes(slug));
    jobs.push({
      step: "compliance-review",
      modelKey: "compliance-review",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "concerns",
      verdictField: true,
      messages: [
        {
          role: "system",
          content: `You are a compliance reviewer. Return JSON only with a violations array.\nRULES:\n${compRules
            .map((r) => `- ${r.id}: ${r.description}`)
            .join("\n")}`,
        },
        {
          role: "user",
          content: buildComplianceUserPayload(sample.statement, {
            outputTypeLabel: otLabel,
            requiredVersion: vis,
            sources: [{ name: sample.sourceName, text: sample.sourceText, publicationState: "unknown" }],
          }),
        },
      ],
    });
    const docRules = documentLevelEditorialRules(edRules);
    jobs.push({
      step: "document-level-review",
      modelKey: "document-level-review",
      sample: sample.id,
      sentence: sample.draft.slice(0, 80),
      json: true,
      seed: null,
      field: "findings",
      verdictField: true,
      messages: [
        {
          role: "system",
          content: buildDocumentLevelSystemPrompt({
            outputTypeLabel: otLabel,
            rules: docRules.length ? docRules : editorialRules.filter((r) =>
              ["materiality", "repeated_information", "audience_calibration_jargon", "voice_consistency"].includes(r.id)
            ),
            outputSlug: slug,
            houseName: house,
          }),
        },
        {
          role: "user",
          content: buildDocumentLevelUserPayload({
            draftText: sample.draft,
            sentences: sample.sentences,
            outputTypeLabel: otLabel,
            requiredVersion: vis,
          }),
        },
      ],
    });
    jobs.push({
      step: "consistency-find",
      modelKey: "document-level-review",
      sample: sample.id,
      sentence: sample.draft.slice(0, 80),
      json: true,
      seed: null,
      field: "pairs",
      verdictField: true,
      messages: [
        { role: "system", content: CONSISTENCY_INSTRUCTION },
        {
          role: "user",
          content: lines.map((line) => `${line.id}. ${line.text}`).join("\n\n"),
        },
      ],
    });
    jobs.push({
      step: "framing-fidelity-judge",
      modelKey: "framing-fidelity-judge",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "fire",
      verdictField: true,
      messages: [
        { role: "system", content: framingPrompt },
        {
          role: "user",
          content: `Statement:\n${sample.statement}\n\nMatched source passages:\n[1] ${excerpt}`,
        },
      ],
    });
    jobs.push({
      step: "editorial-duplication-judge",
      modelKey: "editorial-duplication-judge",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "suppress",
      verdictField: true,
      messages: [
        { role: "system", content: dupPrompt },
        {
          role: "user",
          content: `Statement: ${sample.statement}\nEvidence-conflict explanation: The source names a different actor or figure.\n\nNotes:\n${JSON.stringify(
            [{ index: 0, ruleId: "hyperbole_vs_qualitative", concernText: "The wording overstates the source." }],
            null,
            2
          )}`,
        },
      ],
    });
    jobs.push({
      step: "claim-extraction",
      modelKey: "claim-extraction",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "subclaims",
      verdictField: false,
      messages: [
        { role: "system", content: claimPrompt },
        {
          role: "user",
          content: `Sentence:\n"""\n${sample.statement}\n"""\n\nReturn a JSON object with a single key "subclaims" whose value is an array of objects, each with "subclaim_index" and "subclaim_text".`,
        },
      ],
    });
    jobs.push({
      step: "claim-verifier",
      modelKey: "claim-verifier",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "explanation",
      verdictField: false,
      messages: [
        { role: "system", content: verifierPrompt },
        {
          role: "user",
          content: `You will receive the atomic claim being checked, a verdict hint (for context only), and a selected excerpt.\n\nClaim:\n${sample.statement}\n\nVerdict hint (provided for context only — do not override your reading):\nsupported\n\nSelected excerpt:\n${excerpt}\n\nReturn exactly this JSON shape (and nothing else):\n{\n  "explanation": "<one to two sentence plain-language explanation>"\n}`,
        },
      ],
    });
    jobs.push({
      step: "summarize-source",
      modelKey: "summarize-source",
      sample: sample.id,
      sentence: sample.sourceName,
      json: true,
      seed: null,
      field: "publicationState",
      verdictField: false,
      messages: [
        { role: "system", content: SUMMARIZE_SYSTEM_PROMPT },
        { role: "user", content: summaryUserMessage(otLabel, sample.sourceText.slice(0, 2000)) },
      ],
    });
    jobs.push({
      step: "summarize-source-usage",
      modelKey: "summarize-source-usage",
      sample: sample.id,
      sentence: sample.statement,
      json: false,
      seed: null,
      field: "text",
      verdictField: false,
      messages: [
        {
          role: "system",
          content:
            "You are a document analyst. In one sentence of maximum 20 words, describe specifically what content from this source document was used in the draft. Begin with a verb (e.g. 'Provided', 'Supplied', 'Contributed'). Reference the actual subject matter — for example financial figures, product details, market context. Do not write generic descriptions. Do not describe the source document type.",
        },
        {
          role: "user",
          content: `Source name: ${sample.sourceName}\nSnippet: ${sample.sourceText.slice(0, 400)}\nDraft excerpt: ${sample.statement}`,
        },
      ],
    });
    jobs.push({
      step: "summarize-rewrite-label",
      modelKey: "summarize-rewrite-label",
      sample: sample.id,
      sentence: sample.statement,
      json: false,
      seed: null,
      field: "text",
      verdictField: false,
      messages: [
        {
          role: "user",
          content: `Summarise this rewrite instruction in 5–8 words from the writer's perspective. Be concrete and specific. Examples: 'Shortened text to 30 words', 'Expanded focus on investment thesis', 'Sharpened wording and removed marketing language'. Return only the summary, no punctuation at the end.\n\nInstruction:\nShorten this sentence and keep the figures: ${sample.statement}`,
        },
      ],
    });
    jobs.push({
      step: "output-scoring",
      modelKey: "output-scoring",
      sample: sample.id,
      sentence: sample.statement,
      json: true,
      seed: null,
      field: "overall",
      verdictField: false,
      messages: [
        {
          role: "system",
          content:
            'You are a strict but fair evaluator. Return ONLY JSON: {"overall": number, "clarity": number, "accuracy": number, "tone": number, "structure": number}',
        },
        { role: "user", content: `Score this content:\n${sample.statement}` },
      ],
    });
    jobs.push({
      step: "synthesize-review",
      modelKey: "synthesize-review",
      sample: sample.id,
      sentence: sample.draft.slice(0, 80),
      json: false,
      seed: null,
      field: "text",
      verdictField: false,
      messages: [
        {
          role: "system",
          content:
            "You are a senior investment content editor. Return one narrative paragraph only, 100-200 words. State this verdict in your first sentence, in these exact words: Ready.",
        },
        {
          role: "user",
          content: JSON.stringify({ draftText: sample.draft, readiness: "Ready" }),
        },
      ],
    });
  }
  return jobs;
}

function inventory() {
  return [
    {
      step: "stage1-splitting",
      file: "lib/qc/pipeline-v4/stage1-extract-statements.mjs",
      lines: "255-268",
      model: STAGE_MODELS["stage1-splitting"].model,
      temperature: 0,
      json: "json_object",
      jsonSchema: false,
      tools: false,
      seed: null,
      maxTokens: "provider default; callLLM sends no max_tokens",
      callsPerTypicalReview: "1, plus 1 retry if the payload fails validation",
    },
    {
      step: "stage1b-claim-spans",
      file: "lib/qc/pipeline-v4/stage1b-extract-claim-spans.mjs",
      lines: "116-128",
      model: STAGE_MODELS["stage1b-claim-spans"].model,
      temperature: 0,
      json: "json_object",
      jsonSchema: false,
      tools: false,
      seed: null,
      maxTokens: "provider default",
      callsPerTypicalReview: "0 or 1 batched call when QC_CLAIM_SPANS is on (default ON) and a compound candidate exists",
    },
    {
      step: "stage2-matching",
      file: "lib/qc/pipeline-v4/stage2-match-sources.mjs",
      lines: "1504-1513",
      model: STAGE_MODELS["stage2-matching"].model,
      temperature: 0,
      json: "json_object",
      jsonSchema: false,
      tools: false,
      seed: 1,
      maxTokens: "provider default",
      callsPerTypicalReview:
        "Harbourline 0.9.18 example: 105 gpt-4o calls total. Stage 2 is one call per statement x source, plus widened, passage retry, and span elicit.",
    },
    {
      step: "stage2-widened / passage retry / span elicit",
      file: "lib/qc/pipeline-v4/stage2-match-multipassage.mjs and stage2-match-sources.mjs",
      lines: "multipassage 93-104; retry 1442-1455; elicit 1807-1819",
      model: STAGE_MODELS["stage2-matching"].model,
      temperature: 0,
      json: "json_object",
      seed: "1 on retry and elicit; widened omits seed",
      callsPerTypicalReview: "only when the first match needs a wider pass, a refused confirmation, or an unsupported span",
    },
    {
      step: "stage5-commentary",
      file: "lib/qc/pipeline-v4/stage5-generate-commentary.mjs",
      lines: "186-198",
      model: STAGE_MODELS["stage5-commentary"].model,
      temperature: 0,
      json: "json_object",
      seed: null,
      callsPerTypicalReview: "1 per statement (Harbourline 13)",
    },
    {
      step: "editorial-style-review (live combined Editorial+Style)",
      file: "lib/qc/editorial-compliance-reviewer.mjs",
      lines: "2243-2258",
      model: STAGE_MODELS["editorial-style-review"].model,
      temperature: 0,
      json: "json_object",
      seed: null,
      callsPerTypicalReview: "1 per statement",
    },
    {
      step: "editorial-review (legacy separate key, still pinned)",
      file: "lib/qc/editorial-compliance-reviewer.mjs",
      lines: "2136-2148",
      model: STAGE_MODELS["editorial-review"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 on the live v4 path; combined call is used",
    },
    {
      step: "style-review (legacy separate key, still pinned)",
      file: "lib/qc/editorial-compliance-reviewer.mjs",
      lines: "2088-2100",
      model: STAGE_MODELS["style-review"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 on the live v4 path; combined call is used",
    },
    {
      step: "compliance-review",
      file: "lib/qc/editorial-compliance-reviewer.mjs",
      lines: "2499-2515",
      model: STAGE_MODELS["compliance-review"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "1 per statement",
    },
    {
      step: "document-level-review",
      file: "lib/qc/document-level-review.mjs",
      lines: "345-357",
      model: STAGE_MODELS["document-level-review"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 on the live v4 path (runDocumentLevelReview is not imported by pipeline-v4). Consistency find reuses this model key.",
    },
    {
      step: "consistency find",
      file: "lib/qc/consistency.mjs",
      lines: "555-586",
      model: STAGE_MODELS["document-level-review"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "2 find calls (B723 union of two finds). Verify is claude-opus-4-7 and is unaffected.",
    },
    {
      step: "synthesize-review",
      file: "api/synthesize-review.js",
      lines: "82-124",
      model: STAGE_MODELS["synthesize-review"].model,
      temperature: 0,
      json: false,
      callsPerTypicalReview: "0 on a typical Review. Endpoint remains. B434: frontend helper is unreferenced.",
    },
    {
      step: "claim-extraction",
      file: "lib/qc/llm-claim-extraction.mjs",
      lines: "233-244, fallback model gpt-4o-mini at line 28",
      model: STAGE_MODELS["claim-extraction"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 on the live v4 path. No importer of extractClaimsFromDraftLLM.",
    },
    {
      step: "claim-verifier",
      file: "lib/qc/llm-claim-verifier.mjs",
      lines: "75-86",
      model: STAGE_MODELS["claim-verifier"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 on the live v4 path. No importer of verifyClaimWithLLM.",
    },
    {
      step: "summarize-source",
      file: "api/summarize-source.js",
      lines: "80-91",
      model: STAGE_MODELS["summarize-source"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 during Review. 1 per uploaded source when the writer adds a source. Harbourline example recorded 1 mini call.",
    },
    {
      step: "suggest-roles",
      file: "api/suggest-roles.js",
      lines: "70-81",
      model: STAGE_MODELS["summarize-source"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 on a one-source Review (code path returns without a model). 1 when several sources need roles.",
    },
    {
      step: "summarize-source-usage",
      file: "api/summarize-source-usage.js",
      lines: "56-73",
      model: STAGE_MODELS["summarize-source-usage"].model,
      temperature: 0,
      json: false,
      callsPerTypicalReview: "0 on Review. Used by generate/rewrite.",
    },
    {
      step: "summarize-rewrite-label",
      file: "api/summarize-rewrite-label.js",
      lines: "43-58",
      model: STAGE_MODELS["summarize-rewrite-label"].model,
      temperature: 0,
      json: false,
      callsPerTypicalReview: "0 on Review. 1 per rewrite instruction.",
    },
    {
      step: "output-scoring",
      file: "helpers/scoring.js",
      lines: "63-75",
      model: STAGE_MODELS["output-scoring"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0. scoreOutput has no caller in api/ or lib/.",
    },
    {
      step: "editorial-duplication-judge",
      file: "lib/qc/editorial-duplication-judge.mjs",
      lines: "103-114",
      model: STAGE_MODELS["editorial-duplication-judge"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 unless a conflicting card also has editorial or caution notes",
    },
    {
      step: "framing-fidelity-judge",
      file: "lib/qc/framing-fidelity.mjs",
      lines: "160-174",
      model: STAGE_MODELS["framing-fidelity-judge"].model,
      temperature: 0,
      json: "json_object",
      callsPerTypicalReview: "0 unless a supported card carries evaluative wording the pre-filter keeps",
    },
  ];
}

function outsideConfig() {
  return [
    {
      site: "lib/qc/llm-claim-extraction.mjs DEFAULT_MODEL",
      value: "gpt-4o-mini",
      note: "Used only if STAGE_MODELS['claim-extraction'] is missing. The table currently has the dated snapshot.",
    },
    {
      site: "lib/qc/request-budget.mjs, preflight-guard.mjs, stage-schedule.mjs, token-estimate.mjs",
      value: "gpt-4o-2024-08-06 / gpt-4o-mini substring",
      note: "TPM defaults and token estimates, not completion calls.",
    },
    {
      site: "lib/observability.js callOpenAI",
      value: "caller-supplied model",
      note: "Deprecated wrapper. Live product callers use callLLM. Remaining callers are historical eval tests.",
    },
    {
      site: "scripts/diagnostic/*",
      value: "hard-coded gpt-4o-2024-08-06 or gpt-4o-mini",
      note: "Diagnostic and historical eval scripts. Not the Review path.",
    },
    {
      site: "gpt-4.1 / gpt-4.1-mini",
      value: "none",
      note: "No occurrence in this backend.",
    },
  ];
}

async function probeShapes(client) {
  const probes = [];
  const messages = [
    { role: "system", content: "Return JSON only." },
    { role: "user", content: 'Return {"ok":true}.' },
  ];
  const shapes = [
    { id: "today", temperature: 0 },
    { id: "today-plus-none", temperature: 0, reasoning_effort: "none" },
    { id: "omit-temperature-none", reasoning_effort: "none" },
  ];
  for (const model of CANDIDATES) {
    for (const shape of shapes) {
      const est = estimateUsd(model, messages, 20);
      if (wouldCross(est)) {
        probes.push({ model, shape: shape.id, skipped: true, reason: "cap" });
        continue;
      }
      const result = await callModel(client, { model, messages, json: true, seed: 1, shape });
      probes.push({
        model,
        shape: shape.id,
        ok: result.ok,
        error: result.error,
        status: result.status,
        text: result.text,
        usage: result.usage,
        costUsd: result.costUsd,
        latencyMs: result.latencyMs,
      });
    }
  }
  return probes;
}

function pickShape(probes, model) {
  const today = probes.find((p) => p.model === model && p.shape === "today" && p.ok);
  if (today) return { temperature: 0 };
  const none = probes.find((p) => p.model === model && p.shape === "today-plus-none" && p.ok);
  if (none) return { temperature: 0, reasoning_effort: "none" };
  const omit = probes.find((p) => p.model === model && p.shape === "omit-temperature-none" && p.ok);
  if (omit) return { reasoning_effort: "none" };
  return { temperature: 0 };
}

async function main() {
  const estimateOnly = process.argv.includes("--estimate-only");
  const startedAt = new Date().toISOString();
  const samples = await loadSample();
  const jobs = await buildJobs(samples);
  const modelsFor = (job) => [currentModelFor(job), ...CANDIDATES];
  let estimate = 0;
  for (const job of jobs) {
    for (const model of modelsFor(job)) {
      estimate += estimateUsd(model, job.messages, job.json ? 250 : 180);
    }
  }
  estimate = money(estimate + 0.01);
  console.log(`B741 estimate USD ${estimate.toFixed(6)} jobs ${jobs.length} models 3 cap ${CAP}`);
  if (estimateOnly) {
    mkdirSync(__dirname, { recursive: true });
    writeFileSync(
      path.join(__dirname, "estimate.json"),
      JSON.stringify({ spec: SPEC, estimateUsd: estimate, jobs: jobs.length, cap: CAP, stamp: STAMP_BEFORE }, null, 2)
    );
    process.exit(0);
  }

  const client = openaiClient();
  const probes = await probeShapes(client);
  const shapes = {
    current4o: { temperature: 0 },
    currentMini: { temperature: 0 },
    "gpt-6-luna": pickShape(probes, "gpt-6-luna"),
    "gpt-5.1-2025-11-13": pickShape(probes, "gpt-5.1-2025-11-13"),
  };

  const rows = [];
  let stopped = null;
  for (const job of jobs) {
    const current = currentModelFor(job);
    const models = [current, ...CANDIDATES];
    const byModel = {};
    for (const model of models) {
      const est = estimateUsd(model, job.messages, job.json ? 250 : 180);
      if (wouldCross(est)) {
        stopped = { step: job.step, sample: job.sample, model, spent: spend.routeUsd, estimate: est };
        break;
      }
      const shape =
        model === current
          ? { temperature: 0 }
          : model === "gpt-6-luna"
            ? shapes["gpt-6-luna"]
            : shapes["gpt-5.1-2025-11-13"];
      const result = await callModel(client, {
        model,
        messages: job.messages,
        json: job.json,
        seed: job.seed,
        shape,
      });
      const parsed = job.json ? parseJson(result.text) : null;
      byModel[model] = {
        ...result,
        parsed,
        schemaValid: result.ok && schemaValid(job, parsed, result.text),
        field: fieldOf(job, parsed, result.text),
      };
      console.log(
        `${job.step} ${job.sample} ${model} ok=${result.ok} usd=${result.costUsd} ms=${result.latencyMs} spent=${spend.routeUsd}`
      );
    }
    const currentField = byModel[current]?.field ?? null;
    const flags = [];
    for (const model of CANDIDATES) {
      const cand = byModel[model];
      if (!cand) continue;
      if (verdictMoved(job, currentField, cand.field)) {
        flags.push({
          model,
          sentence: job.sentence,
          current: currentField,
          candidate: cand.field,
        });
      }
    }
    rows.push({
      step: job.step,
      sample: job.sample,
      sentence: job.sentence,
      expectedLabel: job.expectedLabel || null,
      faulty: job.faulty === true,
      currentModel: current,
      byModel,
      verdictFlags: flags,
    });
    if (stopped) break;
  }

  const byStep = {};
  for (const row of rows) {
    if (!byStep[row.step]) {
      byStep[row.step] = {
        step: row.step,
        currentModel: row.currentModel,
        samples: 0,
        schemaValid: {},
        agreement: {},
        latencyMs: {},
        costUsd: {},
        verdictFlags: [],
      };
    }
    const bucket = byStep[row.step];
    bucket.samples += 1;
    for (const [model, result] of Object.entries(row.byModel)) {
      if (!bucket.schemaValid[model]) bucket.schemaValid[model] = { ok: 0, n: 0 };
      bucket.schemaValid[model].n += 1;
      if (result.schemaValid) bucket.schemaValid[model].ok += 1;
      if (!bucket.latencyMs[model]) bucket.latencyMs[model] = [];
      bucket.latencyMs[model].push(result.latencyMs);
      if (!bucket.costUsd[model]) bucket.costUsd[model] = 0;
      bucket.costUsd[model] = money(bucket.costUsd[model] + (result.costUsd || 0));
      if (model !== row.currentModel) {
        if (!bucket.agreement[model]) bucket.agreement[model] = { same: 0, n: 0 };
        bucket.agreement[model].n += 1;
        if (result.field != null && result.field === row.byModel[row.currentModel]?.field) {
          bucket.agreement[model].same += 1;
        }
      }
    }
    bucket.verdictFlags.push(...row.verdictFlags.map((f) => ({ ...f, sample: row.sample })));
  }

  const stampAfter = reviewContentStamp();
  const endedAt = new Date().toISOString();
  const doc = {
    spec: SPEC,
    requestedId: "B732",
    idNote: "B732 is already a closed row and a committed test prefix. B740 is a closed local-db and release-pin row. This diagnostic uses B741.",
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    stampBefore: STAMP_BEFORE,
    stampAfter,
    stampUnchanged: stampAfter === STAMP_BEFORE,
    capUsd: CAP,
    estimateUsd: estimate,
    stopped,
    spend,
    probes,
    shapes,
    inventory: inventory(),
    outsideConfig: outsideConfig(),
    sample: SAMPLE,
    byStep,
    rows,
    harbourlineTypical: {
      source: "lib/examples/saved/harbourline-investor-letter.json meta.llmSpend, stamp a6a4ec90f65206f5",
      statements: 13,
      calls: 120,
      gpt4oCalls: 105,
      gpt4oInput: 348267,
      gpt4oCached: 185856,
      gpt4oOutput: 8121,
      miniCalls: 1,
    },
  };
  mkdirSync(__dirname, { recursive: true });
  writeFileSync(OUT_JSON, JSON.stringify(doc, null, 2));
  console.log(
    `B741 done calls=${spend.calls} route=${spend.routeUsd} list=${spend.listUsd} stamp=${stampAfter} unchanged=${doc.stampUnchanged}`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exit(1);
});

