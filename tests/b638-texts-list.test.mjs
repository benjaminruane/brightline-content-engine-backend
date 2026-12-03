/**
 * B638. The texts list is one account's metadata. No bodies, no other account,
 * two queries however many rows. A deleted text is gone on the next read.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { TEXTS_LIST_SQL, assessmentLabelFromAnalysis, listTextsForAccount } from "../lib/texts-list.mjs";

const SECRET_BODY = "SECRET_BODY the fund holds EUR 9 million";
const SECRET_SOURCE = "SECRET_SOURCE quarterly report full text";

function memoryDb(store) {
  let calls = 0;
  return {
    calls: () => calls,
    async query(sql, params) {
      calls += 1;
      const accountId = params[0];
      if (String(sql).includes("from review_state")) {
        return store.texts
          .filter((row) => row.account_id === accountId && row.deleted !== true)
          .slice()
          .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      }
      if (String(sql).includes("from text_status_events")) {
        return store.events.filter((row) => row.account_id === accountId);
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
}

function row(fields) {
  return {
    account_id: "acct-a",
    review_id: "rev-1",
    draft_head: "Ostara quarterly commentary",
    word_count: 77,
    output_type: "reporting_commentary",
    text_type: "FUND_REVALUATION",
    writing_for: "Ostara Capital",
    last_reviewed_at: "2026-12-01T02:00:00.000Z",
    draft_matches_review: true,
    draft_hash: "hash-draft",
    versions: [{
      id: "v3",
      versionNumber: 3,
      text: "hash-draft",
      meta: { actionLabel: "" },
      review: { analysisResult: {} },
    }],
    analysis: {
      meta: { reviewSummary: { version: 1, readiness: "Needs work" } },
      statements: [{ qcCard: { statement: SECRET_BODY, stampAuthority: "b596", index: 0 } }],
    },
    updated_at: "2026-12-02T08:00:00.000Z",
    sourceText: SECRET_SOURCE,
    ...fields,
  };
}

test("the query is one account, newest first, and does not select source text", () => {
  assert.match(TEXTS_LIST_SQL, /from review_state/);
  assert.match(TEXTS_LIST_SQL, /where r\.account_id = \$1/);
  assert.match(TEXTS_LIST_SQL, /order by r\.updated_at desc/);
  assert.equal(TEXTS_LIST_SQL.includes("state->'sources'"), false);
  assert.equal(TEXTS_LIST_SQL.includes("as draft_text"), false);
});

test("a stamped review keeps the screen label, and an unstamped card is graded", () => {
  assert.equal(assessmentLabelFromAnalysis(null), null);
  assert.equal(assessmentLabelFromAnalysis({
    meta: { reviewSummary: { version: 1, readiness: "Ready" } },
    statements: [{
      qcCard: {
        index: 1,
        stampAuthority: "b596",
        sentenceState: "conflicts",
        statementVerdict: { state: "conflicts" },
        statement: SECRET_BODY,
      },
    }],
  }), "Ready");
  const graded = assessmentLabelFromAnalysis({
    meta: { reviewOptions: { evidenceEnabled: true, editorialEnabled: true, complianceEnabled: true } },
    statements: [{
      qcCard: {
        index: 1,
        stampAuthority: "b596",
        statement: "Sentence 1.",
        sentenceState: "conflicts",
        statementVerdict: { state: "conflicts" },
        editorialVerdict: "clean",
        complianceVerdict: "clean",
        primaryRefTitle: "Brief",
        readingFacts: [{ kind: "figure", surface: "USD 59", status: "not_found" }],
      },
    }],
  });
  assert.equal(graded, "Needs work");
});

test("the list is metadata only, newest first, and stays two queries at 200 rows", async () => {
  const texts = [row({ review_id: "older", updated_at: "2026-11-01T00:00:00.000Z", draft_head: "Older note" })];
  for (let i = 0; i < 199; i += 1) {
    texts.push(row({
      review_id: `rev-${i}`,
      updated_at: `2026-12-02T08:${String(i % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`,
      draft_head: i === 0 ? "Harbourline investor letter" : `Text ${i}`,
    }));
  }
  texts.push(row({
    account_id: "acct-b",
    review_id: "other-account",
    draft_head: "Someone else's text",
  }));
  const sql = memoryDb({ texts, events: [] });
  const list = await listTextsForAccount(sql, "acct-a");
  assert.equal(sql.calls(), 2);
  assert.equal(list.length, 200);
  assert.equal(list.some((item) => item.reviewId === "other-account"), false);
  assert.equal(list.some((item) => item.title === "Someone else's text"), false);
  assert.ok(list[0].lastEdited >= list[1].lastEdited);
  const sample = list.find((item) => item.title === "Harbourline investor letter");
  assert.equal(sample.type, "reporting_commentary");
  assert.equal(sample.writingFor, "Ostara Capital");
  assert.equal(sample.status, "Reviewed");
  assert.equal(sample.statusLabel, "Reviewed");
  assert.equal(sample.version, "v3");
  assert.equal(sample.words, 77);
  assert.equal(sample.assessment, "Needs work");
  assert.equal(sample.lastReviewed, "2026-12-01T02:00:00.000Z");
  const packed = JSON.stringify(list);
  assert.equal(packed.includes(SECRET_BODY), false);
  assert.equal(packed.includes(SECRET_SOURCE), false);
  assert.equal(packed.includes("draft_hash"), false);
  assert.equal(Object.hasOwn(sample, "analysis"), false);
});

test("a text that was never reviewed has no assessment", async () => {
  const sql = memoryDb({
    texts: [row({
      review_id: "fresh",
      last_reviewed_at: null,
      draft_matches_review: false,
      analysis: { meta: { reviewSummary: { version: 1, readiness: "Ready" } } },
      versions: [],
    })],
    events: [],
  });
  const [item] = await listTextsForAccount(sql, "acct-a");
  assert.equal(item.status, "Draft");
  assert.equal(item.assessment, null);
  assert.equal(item.lastReviewed, null);
  assert.equal(item.version, null);
});

test("a Final text keeps its badge, and an edit after Final says so", async () => {
  const store = {
    texts: [
      row({ review_id: "final-clean", draft_hash: "hash-draft" }),
      row({ review_id: "final-edited", draft_hash: "hash-now" }),
    ],
    events: [
      { id: 1, account_id: "acct-a", review_id: "final-clean", version_id: "v3", action: "mark_final", review_code: "reviewed_clear", red_count: 0, payload: {} },
      { id: 2, account_id: "acct-a", review_id: "final-edited", version_id: "v3", action: "mark_final", review_code: "reviewed_clear", red_count: 0, payload: {} },
    ],
  };
  const sql = memoryDb(store);
  const list = await listTextsForAccount(sql, "acct-a");
  const clean = list.find((item) => item.reviewId === "final-clean");
  const edited = list.find((item) => item.reviewId === "final-edited");
  assert.equal(clean.status, "Final");
  assert.equal(clean.statusLabel, "Final");
  assert.equal(edited.status, "Final");
  assert.equal(edited.statusLabel, "Final, edited since its last review");
});

test("a deleted text no longer appears in the list", async () => {
  const store = {
    texts: [row({ review_id: "keep" }), row({ review_id: "gone", draft_head: "Delete me" })],
    events: [],
  };
  const sql = memoryDb(store);
  const before = await listTextsForAccount(sql, "acct-a");
  assert.equal(before.some((item) => item.reviewId === "gone"), true);
  store.texts = store.texts.filter((item) => item.review_id !== "gone");
  const after = await listTextsForAccount(sql, "acct-a");
  assert.equal(after.some((item) => item.reviewId === "gone"), false);
  assert.equal(after.some((item) => item.reviewId === "keep"), true);
});

test("a missing account is refused", async () => {
  const sql = memoryDb({ texts: [], events: [] });
  await assert.rejects(() => listTextsForAccount(sql, ""), /account is missing/);
});
