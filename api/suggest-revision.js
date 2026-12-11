import { withCors } from "../lib/http/with-cors.mjs";
/**
 * Pr9 — Suggest revised draft (generation-side).
 * POST { draftText, statements, outputType?, requiredVersion?, sources? }
 * sources?: [{ index, publicationState }] — optional; absent → no public-source downgrade.
 * → { ok: true, revisedDraft, markers, removalEvents? } | { ok: false, error }
 *
 * Does NOT import or touch the QC pipeline, verdict, or aggregation.
 */

import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { beginBillableRequest, endBillableRequest, enterRequestSpend } from "../lib/spend/ledger.mjs";
import { callLLM, flushObservability, getLlmSpend, hasProviderApiKey } from "../lib/observability.js";
import { STAGE_MODELS } from "../lib/qc/model-config.mjs";
import {
  SUGGEST_STAGE_KEYS,
  collectStageModels,
  systemFingerprintFromCompletion,
} from "../lib/qc/model-fingerprints.mjs";
import { reportModelDrift } from "../lib/qc/model-drift-reporter.mjs";
import {
  buildPublicationMap,
  buildRevisionPrompt,
  finalizeSuggestRevisionText,
  gatherConcerns,
} from "../lib/build-revision-prompt.mjs";
import { runStage1 } from "../lib/revise-stage1.mjs";
import { resolveAuthoringOrganisationName } from "../lib/qc/first-person-actor.mjs";
import {
  findReviewVocabularyHits,
  logReviewVocabularyAttempt,
  REVIEW_VOCABULARY_WARNING,
} from "../lib/pr9-marker-honesty.mjs";
import { beginRequestBudget, FUNCTION_MAX_DURATION_MS } from "../lib/qc/request-budget.mjs";


function safeJsonParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function stripCodeFence(text) {
  if (typeof text !== "string") return "";
  const trimmed = text.trim();
  const fence = /^```(?:\w+)?\s*\n?([\s\S]*?)\n?```\s*$/;
  const match = trimmed.match(fence);
  return match ? match[1].trim() : trimmed;
}

function finalizeOpts(draftText, concerns, traceId, authoringOrganisation) {
  return {
    originalDraft: draftText,
    concerns,
    // Silence never edits (Ben, 2026-08-29). Revise acts only where a source
    // SAYS something. Where no source speaks to a claim the draft is flagged
    // and never touched, so whole-sentence removal no longer runs. The module
    // stays on disk, unreferenced, until stage 1 is proven.
    deterministicUnsupportedRemoval: false,
    authoringOrganisation,
    traceId,
  };
}

/**
 * Log deterministic removalEvents so production Suggest runs are self-documenting.
 * One detail line per actual removal; one summary line always (including removals=0).
 * @param {string} traceId
 * @param {Array<object>} removalEvents
 */
function logDeterministicRemovals(traceId, removalEvents) {
  const trace = typeof traceId === "string" && traceId.trim() ? traceId.trim() : "suggest-revision";
  const events = Array.isArray(removalEvents) ? removalEvents : [];
  const removals = events.filter((e) => e && e.action === "removed");

  for (const ev of removals) {
    const statementId =
      (typeof ev.statementId === "string" && ev.statementId) ||
      (Number.isFinite(ev.statementIndex) ? String(ev.statementIndex) : "-");
    const reason = typeof ev.reason === "string" && ev.reason ? ev.reason : "removed";
    let removed = typeof ev.removedSentenceText === "string" ? ev.removedSentenceText : "";
    if (!removed && typeof ev.statementText === "string") removed = ev.statementText;
    removed = removed.replace(/\s+/g, " ").trim();
    if (removed.length > 120) removed = `${removed.slice(0, 120)}...`;
    const anchor =
      typeof ev.remnantText === "string"
        ? ev.remnantText.replace(/\s+/g, " ").trim()
        : "";
    console.info(
      `[revise-removal] trace=${trace} statementId=${statementId} ` +
        `reason=${reason} removed=${JSON.stringify(removed)} ` +
        `anchor=${JSON.stringify(anchor)}`
    );
  }

  console.info(`[revise-removal] trace=${trace} removals=${removals.length}`);
}

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,POST,OPTIONS", headers: ["x-brightline-diag"] })) return;
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (!(await beginBillableRequest(res, account, req))) return;
  enterRequestSpend();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const modelConfig = STAGE_MODELS["writing-rewrite"];
  beginRequestBudget({
    startedAt: Date.now(),
    maxDurationMs: FUNCTION_MAX_DURATION_MS,
    model: modelConfig.model,
  });
  if (!hasProviderApiKey(modelConfig.provider)) {
    return res.status(500).json({
      ok: false,
      error: "Server is missing provider API key for writing-rewrite",
    });
  }

  try {
    const body = typeof req.body === "string" ? safeJsonParse(req.body) : req.body || {};
    const draftText = typeof body?.draftText === "string" ? body.draftText : "";
    if (!draftText.trim()) {
      return res.status(400).json({ ok: false, error: "Missing draftText" });
    }

    const statements = Array.isArray(body.statements) ? body.statements : null;
    if (!statements) {
      return res.status(400).json({ ok: false, error: "Missing statements array" });
    }

    const outputType = typeof body.outputType === "string" ? body.outputType : undefined;
    const requiredVersion =
      typeof body.requiredVersion === "string" ? body.requiredVersion : undefined;
    const publicationMap = buildPublicationMap(body.sources);

    // Read-only, for the author-statement exemption. Resolution precedence is
    // owned by first-person-actor; with nothing configured it is null and only
    // the first-person path can fire.
    const authoringOrganisation = resolveAuthoringOrganisationName(body?.authoringOrganisation);

    const concerns = gatherConcerns(statements, publicationMap);
    const prompt = buildRevisionPrompt(draftText, concerns, { outputType, requiredVersion });

    const llmMeta = {
      route: "suggest-revision",
      concernCount: concerns.length,
      deterministicUnsupportedRemoval: false,
      ...(outputType ? { outputType } : {}),
      ...(requiredVersion ? { requiredVersion } : {}),
    };

    const reviserFingerprints = new Set();
    async function rewriteOnce(traceName) {
      const completion = await callLLM({
        provider: modelConfig.provider,
        model: modelConfig.model,
        temperature: 0,
        seed: 1,
        messages: [{ role: "user", content: prompt }],
        traceName,
        spanName: traceName,
        metadata: llmMeta,
      });
      const fingerprint = systemFingerprintFromCompletion(completion);
      if (fingerprint) reviserFingerprints.add(fingerprint);
      return stripCodeFence(typeof completion?.text === "string" ? completion.text : "");
    }

    // Stage 1: one call per flagged statement, with code-enforced span
    // constraints. Off unless the caller asks for it; production does not. It
    // produces the same marked-up text shape the whole-draft model returns, so
    // everything below this point is unchanged.
    let stage1 = null;
    if (body.perStatementRevise === true) {
      stage1 = await runStage1(draftText, concerns, {
        sourceText: sourceTextForValidation(body.sources),
        authoringOrganisation,
        callModel: async (stagePrompt, meta) => {
          const completion = await callLLM({
            provider: modelConfig.provider,
            model: modelConfig.model,
            temperature: 0,
            seed: 1,
            responseFormat: "json",
            messages: [{ role: "user", content: stagePrompt }],
            traceName: `suggest-revision-stage1-${meta.index}`,
            spanName: `suggest-revision-stage1-${meta.index}`,
            metadata: { ...llmMeta, stage: "stage1", kind: meta.kind },
          });
          return { text: completion?.text ?? "", usage: completion?.usage ?? null };
        },
      });
    }

    const raw = stage1 ? stage1.revisedDraft : await rewriteOnce("suggest-revision");
    if (!raw) {
      return res.status(500).json({ ok: false, error: "Suggest-revision produced empty revisedDraft" });
    }

    let finalizeTraceId = "suggest-revision";
    let finalized = finalizeSuggestRevisionText(
      raw,
      finalizeOpts(draftText, concerns, finalizeTraceId, authoringOrganisation)
    );
    let vocabHits = findReviewVocabularyHits(finalized.revisedDraft);
    let revisionWarning = null;
    if (vocabHits.length > 0) {
      logReviewVocabularyAttempt({
        traceId: "suggest-revision",
        attempt: 1,
        hits: vocabHits,
        draft: finalized.revisedDraft,
      });
      const rawRetry = await rewriteOnce("suggest-revision-retry");
      if (rawRetry) {
        finalizeTraceId = "suggest-revision-retry";
        const retry = finalizeSuggestRevisionText(
          rawRetry,
          finalizeOpts(draftText, concerns, finalizeTraceId, authoringOrganisation)
        );
        const retryHits = findReviewVocabularyHits(retry.revisedDraft);
        logReviewVocabularyAttempt({
          traceId: "suggest-revision",
          attempt: 2,
          hits: retryHits,
          draft: retry.revisedDraft,
        });
        finalized = retry;
        vocabHits = retryHits;
        if (retryHits.length > 0) revisionWarning = REVIEW_VOCABULARY_WARNING;
      } else {
        revisionWarning = REVIEW_VOCABULARY_WARNING;
      }
    }

    if (!finalized.revisedDraft.trim()) {
      return res.status(500).json({ ok: false, error: "Suggest-revision produced empty revisedDraft" });
    }

    const removalEvents = Array.isArray(finalized.removalEvents) ? finalized.removalEvents : [];
    logDeterministicRemovals(finalizeTraceId, removalEvents);

    // Same treatment as Review: record which serving configuration wrote this
    // revision. Silent when the provider returns no fingerprint for the model.
    const reviserModelConfig = {
      ranAt: new Date().toISOString(),
      reviserFingerprints: [...reviserFingerprints].sort(),
      stageModels: collectStageModels(SUGGEST_STAGE_KEYS),
    };
    await reportModelDrift({
      stage: "reviser",
      model: modelConfig.model,
      fingerprints: reviserModelConfig.reviserFingerprints,
    });

    const payload = {
      ok: true,
      revisedDraft: finalized.revisedDraft,
      markers: finalized.markers,
      removalEvents,
      modelConfig: reviserModelConfig,
    };
    if (revisionWarning) payload.revisionWarning = revisionWarning;
    if (finalized.honestyEvents?.length) payload.honestyEvents = finalized.honestyEvents;
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Suggest-revision failed" });
  } finally {
    await endBillableRequest({ account, route: "suggest-revision", req, spend: getLlmSpend() });
    await flushObservability();
  }
}

/**
 * Every scrap of supplied source text, for the stage 1 invented-fact check.
 * Shape-tolerant: a figure the validator cannot find here is treated as
 * invented, so under-collecting would cause false rejections.
 */
function sourceTextForValidation(sources) {
  const list = Array.isArray(sources) ? sources : [];
  const parts = [];
  for (const s of list) {
    for (const key of ["text", "content", "excerpt", "body", "summary", "label", "name"]) {
      if (typeof s?.[key] === "string") parts.push(s[key]);
    }
  }
  return parts.join("\n\n");
}

export default withCors(handler, {});
