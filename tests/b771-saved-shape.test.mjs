/**
 * B771. The server reads old embedded saves and new reviewRecords saves.
 * Final lock compares the expanded Review, not the stored copies.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { expandSavedState, slimAnalysisResult, slimReviewResponse } from "../lib/saved-review-shape.mjs";
import { firstReviewDetailLine } from "../lib/account-alerts.mjs";
import { projectTextList } from "../lib/text-list-meta.mjs";
import { textHasSubstance } from "../lib/text-substance.mjs";
import { guardFinalSave, reviewCondition, textStatusView } from "../lib/text-status.mjs";

const WHEN = "2027-01-02T04:00:00.000Z";

function card(text) {
  return {
    text,
    qcCard: {
      statement: text,
      sourceCorpus: "Harbourline Foods produces chilled ready meals.",
      draftSentences: [text],
      displayVerdict: "supported",
    },
  };
}

function oldState() {
  const statements = [card("Harbourline Foods produces chilled ready meals.")];
  const analysisResult = {
    ok: true,
    statements,
    sources: [{ id: "s1", name: "memo.txt", text: "Harbourline Foods produces chilled ready meals.", index: 0 }],
  };
  const review = {
    analysisResult,
    statementRows: statements,
    lastAssessedDraftText: statements[0].text,
    analysisStatus: "done",
  };
  return {
    draftText: statements[0].text,
    sources: analysisResult.sources,
    analysisResult,
    statementRows: statements,
    lastAssessedDraftText: statements[0].text,
    versions: [{
      id: "v1",
      versionNumber: 1,
      version: 1,
      text: statements[0].text,
      createdAt: WHEN,
      meta: { actionLabel: "Your upload" },
      review,
    }],
    selectedVersionId: "v1",
  };
}

function newStateFrom(old) {
  const expanded = expandSavedState(old);
  const slimAnalysis = slimAnalysisResult(expanded.analysisResult);
  const record = {
    analysisResult: slimAnalysis,
    lastAssessedDraftText: expanded.lastAssessedDraftText,
    analysisStatus: "done",
  };
  return {
    draftText: expanded.draftText,
    sources: expanded.sources,
    lastAssessedDraftText: expanded.lastAssessedDraftText,
    reviewRecords: { rv_one: record },
    liveReviewId: "rv_one",
    versions: [{
      id: "v1",
      versionNumber: 1,
      version: 1,
      text: expanded.draftText,
      createdAt: WHEN,
      meta: { actionLabel: "Your upload" },
      reviewId: "rv_one",
    }],
    selectedVersionId: "v1",
  };
}

test("old and new saved shapes expand to the same Review", () => {
  const old = oldState();
  const next = newStateFrom(old);
  const loadedOld = expandSavedState(old);
  const loadedNew = expandSavedState(next);
  assert.equal(loadedNew.analysisResult.statements[0].qcCard.sourceCorpus.includes("Harbourline"), true);
  assert.equal(loadedNew.analysisResult.sources[0].text.includes("Harbourline"), true);
  assert.equal(loadedNew.versions[0].review.analysisResult.statements.length, 1);
  assert.equal(loadedOld.versions[0].review.analysisResult.statements.length, 1);
  const events = [{
    id: 1,
    action: "mark_final",
    versionId: "v1",
    reviewCode: "reviewed_clear",
    redCount: 0,
    createdAt: WHEN,
  }];
  assert.equal(textStatusView(next, events).final, true);
  const locked = guardFinalSave(old, next, events);
  assert.equal(locked.ok, true, (locked.fields || []).join(","));
});

test("the Review response drops card copies and source text", () => {
  const slim = slimReviewResponse({
    ok: true,
    statements: oldState().analysisResult.statements,
    sources: oldState().analysisResult.sources,
  });
  assert.equal(slim.sources[0].text, undefined);
  assert.equal(slim.statements[0].qcCard.sourceCorpus, undefined);
  assert.equal(slim.statements[0].qcCard.draftSentences, undefined);
  assert.equal(slim.statements[0].qcCard.displayVerdict, "supported");
});

test("Mark as final still sees a reviewed version on the new shape", () => {
  const next = newStateFrom(oldState());
  const condition = reviewCondition(next, "v1", { redCount: 0, checkedCount: 0 });
  assert.equal(condition.code, "reviewed_clear");
});

test("the texts list and first-review line still read a new-shape save", () => {
  const old = oldState();
  const next = newStateFrom(old);
  const oldList = projectTextList(old, []);
  const newList = projectTextList(next, []);
  assert.equal(newList.hasReview, oldList.hasReview);
  assert.equal(newList.assessmentLabel, oldList.assessmentLabel);
  assert.equal(newList.reviewedVersion, oldList.reviewedVersion);
  assert.equal(textHasSubstance(next), true);
  assert.equal(firstReviewDetailLine(next, "rev_1"), firstReviewDetailLine(old, "rev_1"));
});
