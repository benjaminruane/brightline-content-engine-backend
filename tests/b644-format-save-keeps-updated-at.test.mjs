/**
 * B644. A format-only save keeps review_state.updated_at. A real edit moves it.
 * Last edited is this column. Callers of saveReviewState:
 * api/review-state.js passes preserveUpdatedAt only when the body says true.
 * lib/text-status-service.mjs useTextAsNew inserts a new row and does not pass the flag.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { saveReviewState } from "../lib/db/review-state.mjs";

const REVIEW_ID = "b644review01";
const OWNER = "owner-b644-keep";
const KEPT = new Date("2026-12-02T08:00:00.000Z");
const MOVED = new Date("2026-12-04T03:00:00.000Z");

function fakeSql(row) {
  const calls = [];
  return {
    calls,
    async query(text, params) {
      calls.push(text);
      const sql = String(text).toLowerCase().replace(/\s+/g, " ");
      if (sql.startsWith("select")) return [{ ...row }];
      if (sql.includes("updated_at = review_state.updated_at")) {
        row.state = JSON.parse(params[2]);
        return [{ review_id: row.review_id, updated_at: row.updated_at }];
      }
      if (sql.includes("updated_at = now()")) {
        row.updated_at = MOVED;
        row.state = JSON.parse(params[2]);
        return [{ review_id: row.review_id, updated_at: row.updated_at }];
      }
      throw new Error(`unexpected sql ${sql}`);
    },
  };
}

test("a format-only save keeps updated_at and a real edit moves it", async () => {
  const row = {
    review_id: REVIEW_ID,
    owner_key: OWNER,
    state: { draftText: "Ostara", maxWords: null },
    updated_at: KEPT,
    account_id: null,
  };
  row.account_id = "acct-b644";
  const formatSql = fakeSql(row);
  const kept = await saveReviewState(formatSql, {
    reviewId: REVIEW_ID,
    ownerKey: OWNER,
    accountId: "acct-b644",
    state: { draftText: "Ostara", maxWords: null, qcSessionMeta: { evidenceEnabled: true } },
    preserveUpdatedAt: true,
  });
  assert.equal(kept.ok, true);
  assert.equal(kept.updatedAt, KEPT);
  assert.match(formatSql.calls[1], /updated_at = review_state\.updated_at/);
  assert.equal(formatSql.calls[1].includes("updated_at = now()"), false);

  const editSql = fakeSql(row);
  const moved = await saveReviewState(editSql, {
    reviewId: REVIEW_ID,
    ownerKey: OWNER,
    state: { draftText: "Ostara raised the line." },
    preserveUpdatedAt: false,
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.updatedAt, MOVED);
  assert.match(editSql.calls[1], /updated_at = now\(\)/);
});
