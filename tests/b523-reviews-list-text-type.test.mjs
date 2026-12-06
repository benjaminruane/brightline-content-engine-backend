/**
 * B523. A saved scenario is the list type. A blank scenario is no type.
 * B676. The old reviews-list SQL is gone; listedTextType still shapes labels.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { listedTextType } from "../lib/db/accounts.mjs";

test("a saved scenario is the list type, and a blank one is none", () => {
  assert.equal(listedTextType("FUND_CAPITAL_CALL"), "FUND_CAPITAL_CALL");
  assert.equal(listedTextType("NEW_DIRECT_INVESTMENT"), "NEW_DIRECT_INVESTMENT");
  assert.equal(listedTextType(""), null);
  assert.equal(listedTextType("   "), null);
  assert.equal(listedTextType(null), null);
  assert.equal(listedTextType(undefined), null);
});
