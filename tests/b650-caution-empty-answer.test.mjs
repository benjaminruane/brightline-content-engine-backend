/**
 * B650. A Caution connection drop is retried once.
 * A second drop stays incomplete. It is not recorded as an empty answer, and it is not clean.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test, vi } from "vitest";
import * as observability from "../lib/observability.js";
import { runEditorialComplianceReview } from "../lib/qc/editorial-compliance-reviewer.mjs";
import {
  isConnectionError,
  isZeroTokenFailure,
  notReviewedReasonFromFailure,
  NOT_REVIEWED_REASONS,
} from "../lib/qc/not-reviewed-reason.mjs";

const STATEMENT = "The fund reports an IRR of 15.9 percent.";

const CLEAN_EDITORIAL_JSON = JSON.stringify({
  verdict: "clean",
  concerns: [],
  verdictNote: "No editorial or style concerns identified under the listed rules.",
});

function emptyQcCard() {
  return {
    suppressInQcWorkbench: false,
    editorialVerdict: null,
    editorialConcerns: null,
    editorialNote: null,
    editorialSuggestedDirection: null,
    editorialSuggestedRewrite: null,
    complianceVerdict: null,
    complianceConcerns: null,
    complianceNote: null,
    complianceSuggestedDirection: null,
    complianceSuggestedRewrite: null,
  };
}

function connectionError() {
  const err = new Error("Connection error.");
  err.latencyMs = 518;
  return err;
}

async function reviewWith(stubCallLLM) {
  const qcCard = emptyQcCard();
  vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
  vi.spyOn(observability, "callLLM").mockImplementation(stubCallLLM);
  await runEditorialComplianceReview(
    [{ text: STATEMENT, qcCard }],
    {
      pipelineRoute: "v4",
      outputType: "investor_letter",
      requiredVersion: "complete",
      draftText: STATEMENT,
      sources: [{ text: "Net IRR 15.9% at 30 June 2026.", label: "quarterly" }],
      editorialEnabled: true,
      complianceEnabled: true,
      authoringOrganisation: "Brightline",
    }
  );
  return qcCard;
}

const prevGate = process.env.BRIGHTLINE_EDITORIAL_REVIEW;

beforeEach(() => {
  process.env.BRIGHTLINE_EDITORIAL_REVIEW = "1";
});

afterEach(() => {
  if (prevGate === undefined) delete process.env.BRIGHTLINE_EDITORIAL_REVIEW;
  else process.env.BRIGHTLINE_EDITORIAL_REVIEW = prevGate;
  vi.restoreAllMocks();
});

describe("B650 Caution connection error", () => {
  test("a fast connection error is a failed call, not an empty answer", () => {
    const err = connectionError();
    assert.equal(isConnectionError(err), true);
    assert.equal(isZeroTokenFailure(err), false);
    assert.equal(notReviewedReasonFromFailure(err), NOT_REVIEWED_REASONS.THROWN_CALL);
    const empty = new Error("provider returned nothing");
    empty.latencyMs = 228;
    assert.equal(isZeroTokenFailure(empty), true);
  });

  test("one connection error is retried, and the reply completes the check", async () => {
    let complianceCalls = 0;
    const qcCard = await reviewWith(async (args) => {
      if (args?.spanName === "qc-compliance-review") {
        complianceCalls += 1;
        if (complianceCalls === 1) throw connectionError();
        return { text: JSON.stringify({ violations: [] }) };
      }
      return { text: CLEAN_EDITORIAL_JSON };
    });
    assert.equal(complianceCalls, 2);
    assert.notEqual(qcCard.complianceVerdict, "not_reviewed");
    assert.equal(qcCard.complianceNotReviewedReason ?? null, null);
  });

  test("a second connection error stays incomplete and is not clean", async () => {
    let complianceCalls = 0;
    const qcCard = await reviewWith(async (args) => {
      if (args?.spanName === "qc-compliance-review") {
        complianceCalls += 1;
        throw connectionError();
      }
      return { text: CLEAN_EDITORIAL_JSON };
    });
    assert.equal(complianceCalls, 2);
    assert.equal(qcCard.complianceVerdict, "not_reviewed");
    assert.equal(qcCard.complianceNotReviewedReason, NOT_REVIEWED_REASONS.THROWN_CALL);
    assert.notEqual(qcCard.editorialVerdict, "not_reviewed");
  });

  test("a different failure is not retried", async () => {
    let complianceCalls = 0;
    const qcCard = await reviewWith(async (args) => {
      if (args?.spanName === "qc-compliance-review") {
        complianceCalls += 1;
        throw new Error("provider down");
      }
      return { text: CLEAN_EDITORIAL_JSON };
    });
    assert.equal(complianceCalls, 1);
    assert.equal(qcCard.complianceVerdict, "not_reviewed");
    assert.equal(qcCard.complianceNotReviewedReason, NOT_REVIEWED_REASONS.THROWN_CALL);
  });
});
