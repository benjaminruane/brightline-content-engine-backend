/**
 * B676. Texts dashboard title hover loads at most ~300 characters of draft text.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  TEXT_EXCERPT_LIMIT,
  TEXT_EXCERPT_SQL,
  clipTextExcerpt,
  loadTextExcerpt,
} from "../lib/text-excerpt.mjs";

test("clipTextExcerpt keeps a short draft and caps a long one near 300 characters", () => {
  assert.equal(clipTextExcerpt(""), "");
  assert.equal(clipTextExcerpt("  Hello there.  "), "Hello there.");
  assert.equal(clipTextExcerpt("x".repeat(TEXT_EXCERPT_LIMIT)), "x".repeat(TEXT_EXCERPT_LIMIT));
  const long = `${"word ".repeat(80)}end`;
  const clipped = clipTextExcerpt(long);
  assert.equal(clipped.length <= TEXT_EXCERPT_LIMIT, true);
  assert.equal(clipped.includes("end"), false);
  assert.equal(/\s$/.test(clipped), false);
});

test("the excerpt query never selects the full state blob", () => {
  assert.equal(/\bselect\s+state\b/i.test(TEXT_EXCERPT_SQL), false);
  assert.equal(TEXT_EXCERPT_SQL.includes("state->>'draftText'"), true);
  assert.equal(TEXT_EXCERPT_SQL.includes(String(TEXT_EXCERPT_LIMIT)), true);
  assert.equal(TEXT_EXCERPT_SQL.includes("account_id = $2"), true);
});

test("loadTextExcerpt returns a small owned excerpt and refuses a miss", async () => {
  const body = `${"alpha ".repeat(60)}tail`;
  const sql = {
    async query(text, params) {
      assert.equal(text, TEXT_EXCERPT_SQL);
      assert.deepEqual(params, ["review_b676_01", "acc_1"]);
      return [{ excerpt: body.slice(0, TEXT_EXCERPT_LIMIT) }];
    },
  };
  const hit = await loadTextExcerpt(sql, { reviewId: "review_b676_01", accountId: "acc_1" });
  assert.equal(hit.ok, true);
  assert.equal(hit.reviewId, "review_b676_01");
  assert.equal(hit.excerpt.length <= TEXT_EXCERPT_LIMIT, true);
  assert.equal(hit.excerpt.includes("tail"), false);

  const miss = await loadTextExcerpt({
    async query() { return []; },
  }, { reviewId: "review_missing_01", accountId: "acc_1" });
  assert.equal(miss.ok, false);
  assert.equal(miss.reason, "not_found");

  const bad = await loadTextExcerpt({
    async query() { throw new Error("should not run"); },
  }, { reviewId: "", accountId: "acc_1" });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "invalid_review_id");
});

test("the HTTP route is a GET with reviewId and never loads review-state", () => {
  const src = readFileSync(new URL("../api/text-excerpt.js", import.meta.url), "utf8");
  assert.equal(src.includes("loadTextExcerpt"), true);
  assert.equal(src.includes("review-state"), false);
  assert.equal(src.includes("GET"), true);
  assert.equal(src.includes("req.query"), true);
});
