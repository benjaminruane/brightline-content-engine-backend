/**
 * B763. Mark as final uses the derived red and checked counts from the client.
 * A request without those counts is refused. Saved Final texts keep the
 * recorded badge on load.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  DERIVED_COUNTS_MISSING,
  DERIVED_COUNTS_MISSING_MESSAGE,
  planMark,
  reviewCondition,
  textStatusView,
} from "../lib/text-status.mjs";

const WHEN = "2027-01-02T04:00:00.000Z";

function version(id, text, review = null, number = 1) {
  return {
    id,
    versionNumber: number,
    version: number,
    text,
    createdAt: WHEN,
    meta: { actionLabel: "Your upload" },
    ...(review ? { review } : {}),
  };
}

function reviewOf(reds) {
  const statements = [
    { qcCard: { combinedVerdict: { tone: "green" } } },
    ...Array.from({ length: reds }, () => ({ qcCard: { combinedVerdict: { tone: "red" } } })),
  ];
  return {
    analysisResult: { ok: true, statements },
    statementRows: statements,
    lastAssessedDraftText: "The fund raised 12 million.",
  };
}

function stateWith(versions) {
  const latest = versions[versions.length - 1];
  return {
    draftText: latest.text,
    versions,
    selectedVersionId: latest.id,
    analysisResult: latest.review?.analysisResult || null,
    statementRows: latest.review?.statementRows || [],
  };
}

test("a mark request without derived counts is refused and does not recount stamps", () => {
  const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(2))]);
  const refused = planMark(state, [], "v1");
  assert.equal(refused.ok, false);
  assert.equal(refused.error, DERIVED_COUNTS_MISSING);
  assert.equal(refused.message, DERIVED_COUNTS_MISSING_MESSAGE);
  assert.throws(
    () => reviewCondition(state, "v1"),
    (err) => err.code === DERIVED_COUNTS_MISSING && err.message === DERIVED_COUNTS_MISSING_MESSAGE,
  );
});

test("the server records the derived counts the client sent, not a stamp recount", () => {
  const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(2))]);
  const marked = planMark(state, [], "v1", { redCount: 0, checkedCount: 1 });
  assert.equal(marked.ok, true);
  assert.equal(marked.event.reviewCode, "reviewed_clear");
  assert.equal(marked.event.redCount, 0);
  assert.equal(marked.event.sentence, "Reviewed. No red cards open. 1 sentence checked by the writer.");
});

test("a saved Final keeps the recorded badge on load and does not recount", () => {
  const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(2))]);
  const events = [{
    id: 1,
    action: "mark_final",
    versionId: "v1",
    reviewCode: "reviewed_red",
    redCount: 2,
    createdAt: WHEN,
    sentence: "Reviewed. 2 red cards open.",
  }];
  const view = textStatusView(state, events);
  assert.equal(view.final, true);
  assert.equal(view.badge, "Final, 2 red cards open");
  assert.equal(view.status, "Final");
});
