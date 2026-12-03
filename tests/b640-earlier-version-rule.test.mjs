/**
 * B640. "on vN" is set only when the status is Draft and an earlier version
 * was reviewed. Reviewed and Final keep the assessment on the current text.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { projectTextList } from "../lib/text-list-meta.mjs";
import { listTextsForAccount } from "../lib/texts-list.mjs";

function memoryDb(store) {
  return {
    async query(sql, params) {
      const text = String(sql);
      if (text.includes("text_status_events")) {
        return store.events.filter((row) => row.account_id === params[0]);
      }
      if (text.includes("from review_state")) {
        return store.texts.filter((row) => row.account_id === params[0]);
      }
      throw new Error(`unexpected query: ${text}`);
    },
  };
}

function filled(fields) {
  return {
    account_id: "acct-a",
    review_id: "rev-1",
    text_name: null,
    updated_at: "2026-12-02T08:00:00.000Z",
    filled_at: "2026-12-02T08:00:00.000Z",
    word_count: 40,
    source_count: 1,
    output_type: "reporting_commentary",
    text_type: "DIRECT_INVESTMENT_EXIT",
    writing_for: "Ostara Capital",
    visibility: "Complete",
    draft_head: "Ostara is a 2019 vintage",
    version_label: "v5",
    reviewed_version: "v4",
    draft_matches: true,
    has_review: true,
    last_reviewed_at: "2026-12-01T02:00:00.000Z",
    final_edited: false,
    assessment_label: "Needs work",
    ...fields,
  };
}

test("a Reviewed or Final text keeps its assessment, and a Draft names the earlier version", async () => {
  const sql = memoryDb({
    texts: [
      filled({ review_id: "reviewed", draft_matches: true, version_label: "v5", reviewed_version: "v4" }),
      filled({
        review_id: "draft",
        draft_matches: false,
        version_label: "v2",
        reviewed_version: "v1",
        assessment_label: "Needs significant work",
      }),
      filled({ review_id: "final", version_label: "v5", reviewed_version: "v4" }),
    ],
    events: [{
      id: 1,
      account_id: "acct-a",
      review_id: "final",
      version_id: "v5",
      action: "mark_final",
      review_code: "reviewed_red",
      red_count: 2,
      payload: {},
    }],
  });
  const list = await listTextsForAccount(sql, "acct-a");
  const reviewed = list.find((row) => row.reviewId === "reviewed");
  const draft = list.find((row) => row.reviewId === "draft");
  const final = list.find((row) => row.reviewId === "final");
  assert.equal(reviewed.status, "Reviewed");
  assert.equal(reviewed.version, "v5");
  assert.equal(reviewed.assessment, "Needs work");
  assert.equal(reviewed.assessmentVersion, null);
  assert.equal(draft.status, "Draft");
  assert.equal(draft.version, "v2");
  assert.equal(draft.assessmentVersion, "v1");
  assert.equal(final.status, "Final");
  assert.equal(final.statusLabel, "Final, 2 red cards open");
  assert.equal(final.assessmentVersion, null);
});

test("the projection uses the status rule when the version moved and the review still matches", () => {
  const reviewedText = "Ostara is a 2019 vintage";
  const current = projectTextList({
    draftText: reviewedText,
    lastAnalysedAt: "2026-12-01T02:00:00.000Z",
    lastAssessedDraftText: reviewedText,
    analysisResult: { meta: { reviewSummary: { version: 1, readiness: "Needs work" } } },
    versions: [
      { id: "v4", versionNumber: 4, text: reviewedText, review: { analysisResult: {} } },
      { id: "v5", versionNumber: 5, text: "A later version that is not the current draft", meta: { actionLabel: "House style" } },
    ],
  }, []);
  assert.equal(current.draftMatches, true);
  assert.equal(current.versionLabel, "v5");
  assert.equal(current.reviewedVersion, "v4");
  assert.equal(current.assessmentVersion, null);

  const edited = projectTextList({
    draftText: "Edited after the review",
    lastAnalysedAt: "2026-12-01T02:00:00.000Z",
    lastAssessedDraftText: "The reviewed wording",
    analysisResult: { meta: { reviewSummary: { version: 1, readiness: "Needs work" } } },
    versions: [
      { id: "v1", versionNumber: 1, text: "The reviewed wording", review: { analysisResult: {} } },
      { id: "v2", versionNumber: 2, text: "Edited after the review", meta: { actionLabel: "" } },
    ],
  }, []);
  assert.equal(edited.draftMatches, false);
  assert.equal(edited.assessmentVersion, "v1");

  const final = projectTextList({
    draftText: "Edited after the review",
    lastAnalysedAt: "2026-12-01T02:00:00.000Z",
    lastAssessedDraftText: "The reviewed wording",
    analysisResult: { meta: { reviewSummary: { version: 1, readiness: "Needs work" } } },
    versions: [
      { id: "v1", versionNumber: 1, text: "The reviewed wording", review: { analysisResult: {} } },
      { id: "v2", versionNumber: 2, text: "Edited after the review", meta: { actionLabel: "" } },
    ],
  }, [{ id: 1, action: "mark_final", reviewCode: "reviewed_clear", redCount: 0, versionId: "v2" }]);
  assert.equal(final.assessmentVersion, null);
});
