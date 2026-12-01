/**
 * B629. A non-admin never receives a saved example review.
 * An admin receives it only when the stamp matches the current Review.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { exampleReviewResponse } from "../lib/examples/saved-review.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";

const review = { statements: [{ id: "s1", text: "On 12 November 2026 we agreed." }], meta: { reviewReference: "R-AB12" } };
const record = { reviewStamp: "current", savedOn: "2026-12-01", review };

test("a non-admin receives no saved review", () => {
  const result = exampleReviewResponse({ isAdmin: false, record, currentStamp: "current" });
  assert.equal(result.status, 404);
  assert.equal(JSON.stringify(result.body).includes("statements"), false);
  assert.equal(result.body.review, undefined);
});

test("an admin sees the saved review only when the stamp matches", () => {
  const match = exampleReviewResponse({ isAdmin: true, record, currentStamp: "current" });
  assert.equal(match.status, 200);
  assert.equal(match.body.match, true);
  assert.equal(match.body.savedOn, "2026-12-01");
  assert.equal(match.body.review.statements[0].id, "s1");
  const stale = exampleReviewResponse({ isAdmin: true, record, currentStamp: "newer" });
  assert.equal(stale.status, 200);
  assert.equal(stale.body.match, false);
  assert.equal(JSON.stringify(stale.body).includes("statements"), false);
  const missing = exampleReviewResponse({ isAdmin: true, record: null, currentStamp: "current" });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.review, undefined);
});

test("the review stamp is a stable hash", () => {
  const stamp = reviewContentStamp();
  assert.equal(stamp, reviewContentStamp());
  assert.match(stamp, /^[0-9a-f]{16}$/);
});
