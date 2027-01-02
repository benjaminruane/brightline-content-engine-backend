import { withCors } from "../lib/http/with-cors.mjs";
// api/analyse-statements.js
//
// A3.7.6: Thin CORS-safe wrapper for analyse-statements.
// Lazy-loads implementation to ensure CORS headers are always set,
// even if the implementation module fails to import or initialize.
// A3.8.101: Use ESM dynamic import() to load ESM impl module

import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { reportRouteFailure } from "../lib/problem-events.mjs";
import { styleForRequest } from "../lib/style-guide/request-style.mjs";
import { beginBillableRequest, endBillableRequest, enterRequestSpend } from "../lib/spend/ledger.mjs";
import { reviewPayloadForAccount } from "../lib/spend/browser-spend.mjs";
import { runPipelineV4 } from "../lib/qc/pipeline-v4/index.mjs";
import { createTraceId, flushObservability, getLlmSpend, resetLlmSpend, startTrace, updateTraceMetadata, REVIEW_DID_NOT_RUN } from "../lib/observability.js";
import { getDraftHashPrefix } from "../lib/draft-hash.js";
import { prepareUploadedSourcesForPipeline } from "../lib/extract-text-from-source.mjs";
import { NONE_READABLE } from "../lib/unreadable-source.mjs";
import { normalizePublicationState } from "../lib/source-publication-state.mjs";
import {
  buildExcludedSources,
  buildResponseSources,
  shouldExcludePreparedSource,
  splitSourcesForResponse,
} from "../lib/response-sources.mjs";
import { scanDraftForAiProvenance } from "../lib/provenance-scan.mjs";
import { STAGE_MODELS } from "../lib/qc/model-config.mjs";
import { buildModelConfigRecord } from "../lib/qc/model-fingerprints.mjs";
import { reportModelDrift } from "../lib/qc/model-drift-reporter.mjs";
import { enforceCardConsistency } from "../lib/qc/card-consistency.mjs";
import { classifyCard, summariseReview } from "../lib/qc/review-summary.mjs";
import { recordIncompleteEvidenceProblem } from "../lib/qc/shown-verdict.mjs";
import { stampReviewReference } from "../lib/export/review-reference.mjs";
import { stampSourceDisplayNames } from "../lib/qc/b596-stamp.mjs";
import { applyExitGateToResponse } from "../lib/qc/exit-gate.mjs";
import { slimReviewResponse } from "../lib/saved-review-shape.mjs";
import { resolveReviewOptionsFromBody } from "../lib/qc/review-options.mjs";
import { resolveAuthoringOrganisationName } from "../lib/qc/first-person-actor.mjs";
import { ingestionMetaFromPrep } from "../lib/qc/ingestion-meta.mjs";
import {
  beginRequestBudget,
  boundHitSnapshot,
  capacityWaitSnapshot,
  FUNCTION_MAX_DURATION_MS,
  isRateLimitBoundError,
  lastWaitLog,
  providerRefusalSnapshot,
  scheduleSnapshot,
} from "../lib/qc/request-budget.mjs";
import { logPreflightRefusal, preflightReview } from "../lib/qc/preflight-guard.mjs";
import {
  buildIncompleteReviewResponse,
  causeClassFromHandlerError,
  isReviewDeadlineError,
  REVIEW_RUN_DEADLINE_MS,
  REVIEW_STOPPED_MESSAGE,
  reviewOutcomeFromPipeline,
  reviewWasStopped,
} from "../lib/qc/review-deadline.mjs";
import { INCOMPLETE_CAUSES } from "../lib/qc/not-reviewed-reason.mjs";
import { readBuildIdentity } from "../lib/qc/build-identity.mjs";

/** R3.3: soft observability threshold only — no truncation or rejection. */
const LONG_SOURCE_SOFT_CHAR_WARN = 60_000;


export function sendReviewJson(req, res, status, body) {
  applyCors(req, res, { methods: "POST,OPTIONS" });
  res.status(status).json(reviewPayloadForAccount(req?.brightlineAccount, slimReviewResponse(body)));
}

const ROUTE = "analyse-statements";
const OUTPUT_TYPES = new Set([
  "reporting_commentary",
  "investor_letter",
  "press_release",
  "linkedin_post",
]);

function normalizeRequiredVersion(value) {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return v === "public" ? "public" : "complete";
}

function resolveOutputType(body) {
  const fromOptions = typeof body?.options?.outputType === "string" ? body.options.outputType.trim() : "";
  if (OUTPUT_TYPES.has(fromOptions)) return fromOptions;
  const fromRoot = typeof body?.outputType === "string" ? body.outputType.trim() : "";
  if (OUTPUT_TYPES.has(fromRoot)) return fromRoot;
  const fromSelected = Array.isArray(body?.selectedTypes) && typeof body.selectedTypes[0] === "string"
    ? body.selectedTypes[0].trim()
    : "";
  if (OUTPUT_TYPES.has(fromSelected)) return fromSelected;
  return "";
}

/** Optional house name from the request body field authoringOrganisation. Absent or blank is null. */
function resolveAuthoringOrganisation(body) {
  return resolveAuthoringOrganisationName(body?.authoringOrganisation);
}

function resolveAuthoringOrganisationSource(body) {
  return resolveAuthoringOrganisation(body) ? "request" : null;
}

/** B299: Review toggles from request body. Absent is not requested. Loud at this writer. */
function resolveReviewOptions(body) {
  return resolveReviewOptionsFromBody(body);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeBannedWords(input) {
  if (!Array.isArray(input)) return [];
  return Array.from(
    new Set(
      input
        .map((word) => (typeof word === "string" ? word.trim().toLowerCase() : ""))
        .filter(Boolean)
    )
  );
}

function extractSentenceAtIndex(text, index) {
  if (typeof text !== "string" || index < 0 || index >= text.length) return "";
  const left = text.slice(0, index + 1);
  const right = text.slice(index);
  const startOffset = Math.max(left.lastIndexOf("."), left.lastIndexOf("!"), left.lastIndexOf("?"));
  let endOffset = right.search(/[.!?]/);
  if (endOffset === -1) endOffset = right.length - 1;
  const start = startOffset === -1 ? 0 : startOffset + 1;
  const end = index + endOffset + 1;
  return text.slice(start, end).trim();
}

function getBannedWordHits(draftText, bannedWords) {
  const safeText = typeof draftText === "string" ? draftText : "";
  if (!safeText.trim()) return [];
  const out = [];
  for (const word of bannedWords) {
    const pattern = new RegExp(`\\b${escapeRegex(word)}\\b`, "gi");
    let match;
    while ((match = pattern.exec(safeText)) !== null) {
      out.push({
        word,
        sentence: extractSentenceAtIndex(safeText, match.index),
      });
    }
  }
  return out;
}

function mimeTypeForDropLog(original) {
  const m = original && typeof original.mimeType === "string" ? original.mimeType.trim() : "";
  return m || "(none)";
}

async function handler(req, res) {
  const rid = (req.headers && req.headers["x-brightline-rid"]) || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  req._brightlineRid = rid;
  console.log("[A3.14.5][HANDLER_ENTER]", { rid, route: ROUTE });

  if (applyCors(req, res, { methods: "GET,POST,OPTIONS", headers: ["x-brightline-diag"] })) return;
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (!(await beginBillableRequest(res, account, req))) return;
  enterRequestSpend();

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "method_not_allowed" });
  }

  const routeStartedAt = Date.now();
  try {
    resetLlmSpend();
    const traceId = createTraceId();
    const body = typeof req?.body === "string" ? JSON.parse(req.body) : (req?.body || {});
    const houseStyle = await styleForRequest(account, body);
    const draftText = typeof body?.draftText === "string" ? body.draftText : "";
    const candidateSources = Array.isArray(body?.uploadedSources)
      ? body.uploadedSources
      : Array.isArray(body?.sources)
        ? body.sources
        : [];

    const prep = await prepareUploadedSourcesForPipeline(candidateSources);
    const preparedSources = candidateSources.map((original, i) => {
      const row = Array.isArray(prep.sources) && i < prep.sources.length ? prep.sources[i] : null;
      if (row) return row;
      return {
        text: "",
        name: original?.name,
        title: original?.title,
        label: original?.label,
        mimeType: original?.mimeType,
        publicationState: normalizePublicationState(original?.publicationState),
      };
    });

    // R7.B46 / F13: split empty-text + unsupported_scanned sources out so they
    // never enter the aligned `sources` array (index === sourceIndex === supportSpans.sourceRefId).
    const { kept: keptSources, dropped: droppedForExclude } = splitSourcesForResponse(
      preparedSources,
      candidateSources
    );
    if (candidateSources.length > 0 && keptSources.length === 0) {
      await reportRouteFailure({
        account,
        route: "analyse-statements",
        req,
        status: 200,
        error: NONE_READABLE,
        startedAt: routeStartedAt,
      });
      return sendReviewJson(req, res, 200, { ok: false, error: NONE_READABLE });
    }
    {
      let dropIdx = 0;
      for (let i = 0; i < preparedSources.length; i++) {
        if (!shouldExcludePreparedSource(preparedSources[i])) continue;
        const entry = droppedForExclude[dropIdx++];
        if (!entry) continue;
        console.warn(
          `[analyse-statements] source dropped after extraction: label=${entry.label}, mimeType=${mimeTypeForDropLog(
            candidateSources[i]
          )}, reason=${entry.reason}`
        );
      }
    }

    for (const source of keptSources) {
      if (source.text.length > LONG_SOURCE_SOFT_CHAR_WARN) {
        console.warn(
          `[analyse-statements] long source: label=${source.label}, charCount=${source.text.length}. Stage 2 chunking not yet implemented.`
        );
      }
    }
    const sourceLabels = keptSources.map((source) => source.label);
    const sourceCount = new Set(sourceLabels).size;
    const requiredVersion = normalizeRequiredVersion(
      body?.options?.requiredVersion ??
        body?.options?.visibility ??
        body?.versionType ??
        body?.visibility ??
        body?.requiredVersion
    );
    const outputType = resolveOutputType(body);
    const reviewOptions = resolveReviewOptions(body);
    const pipelineOptions = {
      ...(body?.options || {}),
      traceId,
      requiredVersion,
      evidenceEnabled: reviewOptions.evidenceEnabled,
      editorialEnabled: reviewOptions.editorialEnabled,
      complianceEnabled: reviewOptions.complianceEnabled,
      authoringOrganisation: resolveAuthoringOrganisation(body),
      authoringOrganisationSource: resolveAuthoringOrganisationSource(body),
    };
    if (outputType) {
      pipelineOptions.outputType = outputType;
    }
    const eventType = typeof body?.eventType === "string" && body.eventType.trim()
      ? body.eventType.trim()
      : (typeof body?.scenario === "string" ? body.scenario.trim() : "");
    if (eventType) pipelineOptions.eventType = eventType;
    pipelineOptions.houseStyle = houseStyle;
    pipelineOptions.styleChoices = houseStyle;
    if (body?.dealStatus != null && body.dealStatus !== "") pipelineOptions.dealStatus = body.dealStatus;
    if (body?.writerChoices && typeof body.writerChoices === "object" && !Array.isArray(body.writerChoices)) {
      pipelineOptions.writerChoices = body.writerChoices;
    }
    const runStartedAt = new Date().toISOString();
    const draftMetadata = {
      draftHash: getDraftHashPrefix(draftText),
      draftCharCount: draftText.length,
      sourceCount,
      sourceLabels,
      requiredVersion,
      runStartedAt,
    };
    startTrace({
      traceId,
      traceName: "qc-run",
      metadata: draftMetadata,
    });

    updateTraceMetadata(traceId, { pipelineRoute: "v4" });

    const requestStartedAt = Date.now();
    beginRequestBudget({
      startedAt: requestStartedAt,
      maxDurationMs: FUNCTION_MAX_DURATION_MS,
      reviewRunDeadlineMs: REVIEW_RUN_DEADLINE_MS,
      model: STAGE_MODELS["editorial-review"]?.model,
    });

    const gate = preflightReview({
      draftText,
      sources: keptSources,
      editorialSystemTokens: 9088,
      complianceSystemTokens: 3000,
      stage2SystemTokens: 4000,
      stage5SystemTokens: 1600,
    });
    if (gate.refuse) {
      logPreflightRefusal(gate);
      return res.status(200).json(
        buildIncompleteReviewResponse({
          cause: INCOMPLETE_CAUSES.TOO_LARGE,
          expectedSentences: gate.estimate.statementCount,
          reachedSentences: 0,
          pipelineVersion: "v4",
          extraMeta: {
            preflight: {
              wordCount: gate.estimate.wordCount,
              statementCount: gate.estimate.statementCount,
              totalTokens: gate.estimate.totalTokens,
              tpmFloorMs: gate.estimate.tpmFloorMs,
              idleWallMs: gate.estimate.idleWallMs,
              capMs: gate.capMs,
            },
          },
        })
      );
    }

    if (outputType) {
      updateTraceMetadata(traceId, { outputType });
    } else {
      console.warn("[langfuse] outputType missing or invalid for qc-run trace", {
        rawOptionsOutputType: body?.options?.outputType,
        rawRootOutputType: body?.outputType,
        rawSelectedType: Array.isArray(body?.selectedTypes) ? body.selectedTypes[0] : undefined,
      });
    }

    const pipelineResult = await runPipelineV4(draftText, keptSources, pipelineOptions);
    const nothingReviewed = pipelineResult?.nothingReviewed === true;
    const outcome = reviewOutcomeFromPipeline(pipelineResult);
    if (!nothingReviewed && !outcome.complete) {
      return res.status(200).json(
        buildIncompleteReviewResponse({
          cause: INCOMPLETE_CAUSES.ERROR,
          expectedSentences: outcome.expectedSentences,
          reachedSentences: outcome.reachedSentences,
          pipelineVersion: "v4",
        })
      );
    }
    const qcCards = Array.isArray(pipelineResult?.qcCards) ? pipelineResult.qcCards : [];
    if (qcCards.length === 0 && !nothingReviewed) {
      throw new Error("QC pipeline returned empty qcCards");
    }

    const stage1Statements = Array.isArray(pipelineResult?.stage1?.statements)
      ? pipelineResult.stage1.statements
      : [];
    updateTraceMetadata(traceId, { statementCount: stage1Statements.length });
    const statements = qcCards.map((card, index) => {
      const statementText =
        (typeof card?.statement === "string" && card.statement) ||
        (typeof stage1Statements[index]?.text === "string" ? stage1Statements[index].text : "");
      return {
        id: String(card.index),
        text: statementText,
        qcCard: card,
        draftSpan:
          card?.draftSpan && typeof card.draftSpan === "object"
            ? card.draftSpan
            : (Number.isFinite(card?.charStart) && Number.isFinite(card?.charEnd)
                ? { startChar: card.charStart, endChar: card.charEnd }
                : null),
      };
    });

    const bannedWords = normalizeBannedWords(body?.bannedWords);
    const bannedWordHits = bannedWords.length > 0 ? getBannedWordHits(draftText, bannedWords) : [];
    // B45: deterministic AI-tool tracking URL scan (additive; no verdict/pipeline change)
    const provenanceFlags = scanDraftForAiProvenance(draftText);

    // R7.B46: Exact-string contract — sources[i].text === keptSources[i].text (B40 string).
    // Alignment: sources index === sourceIndex === supportSpans.sourceRefId.
    // Inline full text ~20KB/longform PDF; large/many-source cases may later warrant
    // truncation or fetch-on-open — not built here.
    const sources = stampSourceDisplayNames(buildResponseSources(keptSources));
    const excludedSources = buildExcludedSources(droppedForExclude);

    // Which serving configuration produced this run. Additive; not surfaced in
    // the main UI. Stage 2 verdicts can move with no code change, so the
    // fingerprint is recorded alongside the output it produced.
    const modelConfig = buildModelConfigRecord({ qcCards, ranAt: runStartedAt });
    await reportModelDrift({
      stage: "stage2",
      model: STAGE_MODELS["stage2-matching"].model,
      fingerprints: modelConfig.stage2Fingerprints,
    });

    const effectiveReviewOptions = pipelineResult?.reviewOptions ?? reviewOptions;
    const rateLimitBoundHits = pipelineResult?.rateLimitBoundHits ?? boundHitSnapshot();
    for (const stmt of statements) {
      if (stmt?.qcCard && typeof stmt.qcCard === "object") {
        stmt.qcCard.summaryClass = classifyCard(stmt.qcCard, effectiveReviewOptions);
        enforceCardConsistency(stmt.qcCard);
      }
    }
    // B599: one exit gate before the response leaves — name amber/red issues,
    // strip internal voice, keep figure corrections, align summary counts.
    const gated = applyExitGateToResponse(
      {
        statements,
        sources,
        draftText,
        ...(Array.isArray(body?.reuseSpans) ? { reuseSpans: body.reuseSpans } : {}),
        ...(Array.isArray(body?.reuseFinals) ? { reuseFinals: body.reuseFinals } : {}),
        ...(pipelineResult?.reading ? { reading: pipelineResult.reading } : {}),
        meta: {
          reviewOptions: effectiveReviewOptions,
          dealStatus: pipelineOptions.dealStatus ?? body?.dealStatus ?? null,
        },
      },
      {
        dealStatus: pipelineOptions.dealStatus ?? body?.dealStatus ?? null,
        reviewOptions: effectiveReviewOptions,
        visibility: body?.visibility || pipelineOptions.requiredVersion || null,
        houseStyle: body?.houseStyle || null,
      },
    );
    for (let i = 0; i < statements.length; i += 1) {
      if (gated.statements[i]?.qcCard) statements[i].qcCard = gated.statements[i].qcCard;
    }
    const summaryCards = statements
      .map((stmt) => stmt?.qcCard)
      .filter((card) => card && typeof card === "object");
    const reviewSummary = gated.meta?.reviewSummary || summariseReview(summaryCards, effectiveReviewOptions);
    if (reviewSummary && typeof reviewSummary === "object") {
      const fromCards = reviewSummary.rateLimitBoundHits;
      reviewSummary.rateLimitBoundHits = fromCards && fromCards.statements > 0 ? fromCards : rateLimitBoundHits;
    }
    const consistency = pipelineResult?.consistency && typeof pipelineResult.consistency === "object"
      ? pipelineResult.consistency
      : null;
    if (consistency?.status === "reviewed" && reviewSummary) {
      if (Number.isInteger(consistency.count) && consistency.count > 0) {
        reviewSummary.consistencyCount = consistency.count;
      }
      if (Number.isInteger(consistency.judgementCount) && consistency.judgementCount > 0) {
        reviewSummary.mixedMessageCount = consistency.judgementCount;
      }
    }
    // Card numbers stay the claim index (S1 to Sn). Consistency links use
    // consistency.lines[].id, which is not an S number, so a dropped line
    // cannot shift the number a writer sees.

    const ingestionMeta = ingestionMetaFromPrep(prep);
    const sourceIngestionWarning = ingestionMeta.sourceIngestionWarning;
    const totalTextLowWarning = ingestionMeta.totalTextLowWarning;

    await recordIncompleteEvidenceProblem(summaryCards, (problem) => reportRouteFailure({
      account,
      route: problem.route,
      req,
      status: 200,
      error: problem.message,
      startedAt: routeStartedAt,
    }));

    const reviewStopped = reviewWasStopped();
    return res.status(200).json(reviewPayloadForAccount(account, slimReviewResponse({
      ok: true,
      ...(reviewStopped ? { message: REVIEW_STOPPED_MESSAGE } : {}),
      statements,
      references: [],
      // R7.B46: aligned reviewed sources + separately listed excluded (empty-text) sources
      sources,
      // B604 F72: the reading leaves through the exit gate so the note follows the final cards.
      ...(pipelineResult?.reading ? { reading: gated.reading ?? pipelineResult.reading } : {}),
      ...(consistency ? { consistency } : {}),
      recencySummary: Array.isArray(pipelineResult?.recencySummary) ? pipelineResult.recencySummary : [],
      ...(Array.isArray(pipelineResult?.draftMarks) ? { draftMarks: pipelineResult.draftMarks } : {}),
      excludedSources,
      meta: stampReviewReference({
        pipelineVersion: "v4",
        stagesComplete: pipelineResult?._stagesComplete ?? null,
        traceId,
        reviewOptions: effectiveReviewOptions,
        reviewSummary,
        rateLimitBoundHits,
        capacityWait: capacityWaitSnapshot(),
        providerRefusal: providerRefusalSnapshot(),
        rateLimitLastWait: lastWaitLog(),
        stageSchedules: scheduleSnapshot(),
        llmSpend: getLlmSpend(),
        modelConfig,
        build: readBuildIdentity(),
        ...(typeof sourceIngestionWarning === "string" ? { sourceIngestionWarning } : {}),
        ...(totalTextLowWarning === true ? { totalTextLowWarning: true } : {}),
        ...(pipelineResult?.draftCoverage ? { draftCoverage: pipelineResult.draftCoverage } : {}),
        ...(pipelineResult?.evidenceReviewSkipped === true ? { evidenceReviewSkipped: true } : {}),
        ...(nothingReviewed ? { nothingReviewed: true } : {}),
        ...(reviewStopped ? { reviewStopped: true } : {}),
      }, traceId),
      bannedWordHits,
      provenanceFlags,
    })));
  } catch (err) {
    console.error("[QC_V3_HANDLER_ERROR]", err?.message || String(err));
    await reportRouteFailure({
      account,
      route: "analyse-statements",
      req,
      status: 200,
      error: err,
      startedAt: routeStartedAt,
    });
    const cause = causeClassFromHandlerError(err);
    if (isReviewDeadlineError(err) || isRateLimitBoundError(err) || err?.name === "ReviewDidNotStartError") {
      const body = buildIncompleteReviewResponse({
        cause,
        expectedSentences: Number(err?.expectedSentences) || 0,
        reachedSentences: Number(err?.reachedSentences) || 0,
        pipelineVersion: "v4",
        extraMeta: {
          fatal: err?.message ? String(err.message).slice(0, 300) : "Internal error",
          fatalStage: isReviewDeadlineError(err) ? "review_deadline" : "route_exception",
          extractionQuality: "failed",
          extractionQualityReasons: ["route_exception"],
          rateLimitBoundHits: boundHitSnapshot(),
          capacityWait: capacityWaitSnapshot(),
          providerRefusal: providerRefusalSnapshot(),
          reviewDidNotRun: cause !== INCOMPLETE_CAUSES.DEADLINE,
        },
      });
      sendReviewJson(req, res, 200, body);
      return;
    }
    const stopped = err?.code === "review_run_deadline" || err?.code === "match_call_timeout";
    const safeInternalErrorPayload = {
      ok: false,
      error: REVIEW_DID_NOT_RUN,
      statements: [],
      references: [],
      meta: {
        fatal: err?.message ? String(err.message).slice(0, 300) : "Internal error",
        fatalStage: "route_exception",
        extractionQuality: "failed",
        extractionQualityReasons: ["route_exception"],
        rateLimitBoundHits: boundHitSnapshot(),
        capacityWait: capacityWaitSnapshot(),
        providerRefusal: providerRefusalSnapshot(),
        reviewDidNotRun: true,
        build: readBuildIdentity(),
        llmSpend: getLlmSpend(),
      },
    };
    if (stopped) {
      safeInternalErrorPayload.error = REVIEW_STOPPED_MESSAGE;
      safeInternalErrorPayload.message = REVIEW_STOPPED_MESSAGE;
    }
    sendReviewJson(req, res, 200, safeInternalErrorPayload);
    return;
  } finally {
    await endBillableRequest({ account, route: "analyse-statements", req, spend: getLlmSpend() });
    await flushObservability();
  }
}

export default withCors(handler, { problemRoute: "analyse-statements" });
