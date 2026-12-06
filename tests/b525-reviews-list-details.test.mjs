/**
 * B525. draftExcerpt keeps a whole word and stops at 160 characters.
 * B676. The old /api/reviews list is gone; the Texts list and text-excerpt
 * route cover listing and hover excerpts.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { draftExcerpt, isEmptyListedText } from "../lib/db/accounts.mjs";

test("the excerpt keeps a whole word and stops at 160 characters", () => {
  assert.equal(draftExcerpt(""), null);
  assert.equal(draftExcerpt("   "), null);
  assert.equal(draftExcerpt(null), null);
  assert.equal(draftExcerpt("  A short note.  "), "A short note.");
  assert.equal(draftExcerpt("x".repeat(160)), "x".repeat(160));
  assert.equal(draftExcerpt("x".repeat(161)), `${"x".repeat(160)}...`);

  const words = Array.from({ length: 50 }, (_, index) => `word${index}`).join(" ");
  const excerpt = draftExcerpt(words);
  assert.equal(excerpt.endsWith("..."), true);
  assert.equal(excerpt.slice(0, -3).endsWith(" "), false);
  assert.equal(/\s/.test(excerpt.slice(0, -3).slice(-1)), false);
  assert.equal(excerpt.slice(0, -3).length <= 160, true);
  assert.equal(words.startsWith(excerpt.slice(0, -3)), true);
  const hours = `${"a".repeat(154)}hours. and then more`;
  assert.equal(hours.slice(0, 160).endsWith("hours."), true);
  const cut = draftExcerpt(hours);
  assert.equal(cut.includes("hours...."), false);
  assert.equal(cut.endsWith("hours..."), true);
});

test("an empty text stays off the listed set", () => {
  assert.equal(isEmptyListedText({ word_count: 0, source_count: 0, last_reviewed_at: null }), true);
  assert.equal(isEmptyListedText({ word_count: 12, source_count: 0, last_reviewed_at: null }), false);
  assert.equal(isEmptyListedText({ word_count: 0, source_count: 1, last_reviewed_at: null }), false);
  assert.equal(isEmptyListedText({
    word_count: 0,
    source_count: 0,
    last_reviewed_at: "2026-11-18T02:00:00.000Z",
  }), false);
});
