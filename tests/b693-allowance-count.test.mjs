/**
 * B693. Allowance: block when the record is unreadable, never lose a failed
 * save, count a charged-then-failed call, text cost sums every job, under the
 * limit a job always finishes, manager term is never auto-swapped.
 */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { applyConventionNotesToCard, findManagerTermNotes } from "../lib/qc/convention-scan.mjs";
import {
  estimatedUsageFromMessages,
  recordLlmSpend,
  runWithLlmSpend,
  getLlmSpend,
  usageFromProviderError,
} from "../lib/observability.js";
import {
  ALLOWANCE_UNREADABLE,
  ALLOWANCE_UNREADABLE_MESSAGE,
  allowanceBlocks,
  resetsOnIso,
  usedFraction,
} from "../lib/spend/allowance.mjs";
import { textCostUsd } from "../lib/spend/admin-costs.mjs";
import {
  beginBillableRequest,
  clearPendingSpendForTests,
  endBillableRequest,
  pendingSpendSnapshot,
  spentThisMonthUsd,
} from "../lib/spend/ledger.mjs";
import { applyGuideAutoFix } from "../lib/style-guide/auto-fix.mjs";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";

afterEach(() => {
  clearPendingSpendForTests();
  setSqlOverrideForTests(null);
  setSessionReaderForTests(null);
  vi.unstubAllEnvs();
});

test("pipeline stamp stays put", () => {
  assert.equal(reviewContentStamp(), "81fb402ada31691b");
});

test("unreadable spend record blocks a person with an allowance and not an admin", async () => {
  vi.stubEnv("AUTH_MODE", "on");
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
  setSqlOverrideForTests({
    async query() {
      throw new Error("ledger down");
    },
  });
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  const allowed = await beginBillableRequest(res, {
    accountId: "acc_writer",
    email: "writer@example.com",
  }, { headers: { "x-timezone": "Asia/Singapore" } });
  assert.equal(allowed, false);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error, ALLOWANCE_UNREADABLE);
  assert.equal(res.body.message, ALLOWANCE_UNREADABLE_MESSAGE);

  const adminRes = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  const adminAllowed = await beginBillableRequest(adminRes, {
    accountId: "acc_admin",
    email: "admin@example.com",
  });
  assert.equal(adminAllowed, true);
});

test("a failed save is retried and kept in pending until it counts", async () => {
  let attempts = 0;
  const sql = {
    async query(text, params) {
      if (/insert into spend_events/i.test(text)) {
        attempts += 1;
        if (attempts <= 3) throw new Error("write failed");
        return [];
      }
      if (/from review_state/i.test(text)) return [{ review_id: "review_a" }];
      if (/sum\(cost_usd\)/i.test(text)) return [{ spent: 0.1 }];
      return [];
    },
  };
  await runWithLlmSpend(async () => {
    recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens: 1000, outputTokens: 10 });
    await endBillableRequest({
      sql,
      account: { accountId: "acc_a" },
      route: "generate",
      req: { body: { reviewId: "review_a" } },
      authOn: true,
    });
  });
  assert.equal(attempts, 3);
  assert.equal(pendingSpendSnapshot().length, 1);
  assert.equal(pendingSpendSnapshot()[0].route, "generate");
  const spent = await spentThisMonthUsd(sql, "acc_a");
  assert.ok(spent > 0.1);
  const text = await textCostUsd(sql, "acc_a", "review_a");
  assert.ok(text > 0);
});

test("a charged-then-failed call is counted from known usage or an estimate", () => {
  const known = usageFromProviderError({
    usage: { prompt_tokens: 2000, completion_tokens: 100 },
  });
  assert.equal(known.inputTokens, 2000);
  assert.equal(known.outputTokens, 100);
  const estimate = estimatedUsageFromMessages([{ role: "user", content: "abcd".repeat(100) }]);
  assert.ok(estimate.inputTokens >= 100);
  assert.ok(estimate.outputTokens > 0);
  runWithLlmSpend(() => {
    recordLlmSpend("openai", "gpt-4o-2024-08-06", known);
    assert.ok(getLlmSpend().costUsd > 0);
    assert.equal(getLlmSpend().calls, 1);
  });
});

test("this text so far sums every linked job on the text", async () => {
  const sql = {
    async query(text, params) {
      if (/sum\(cost_usd\)/i.test(text) && params[1] === "review_sum") {
        return [{ spent: 0.45 }];
      }
      return [{ spent: null }];
    },
  };
  assert.equal(await textCostUsd(sql, "acc_a", "review_sum"), 0.45);
  assert.equal(await textCostUsd(sql, "acc_a", "review_empty"), null);
});

test("at or over blocks; under the limit does not; the bar never goes beyond full", () => {
  assert.equal(allowanceBlocks({ spent: 50, allowance: 50, isAdmin: false, authOn: true }), true);
  assert.equal(allowanceBlocks({ spent: 49.99, allowance: 50, isAdmin: false, authOn: true }), false);
  assert.equal(allowanceBlocks({ spent: 100, allowance: 50, isAdmin: true, authOn: true }), false);
  assert.equal(usedFraction(80, 50), 1);
  assert.equal(usedFraction(25, 50), 0.5);
});

test("reset date is the first day of next month in the given zone", () => {
  assert.equal(resetsOnIso(new Date("2026-12-11T02:00:00.000Z"), "Asia/Singapore"), "2027-01-01");
  assert.equal(resetsOnIso(new Date("2026-12-11T02:00:00.000Z"), "America/Los_Angeles"), "2027-01-01");
});

test("Generate auto-fix never swaps manager, including inside portfolio manager", () => {
  const choices = {
    spelling: "US",
    managerTerm: "investment_partner",
    comparables: "listed",
    yearOnYear: "on",
    oxfordComma: "on",
    countryAbbrev: "plain",
  };
  const draft = "The portfolio manager and the general partner reviewed listed comparables.";
  const fixed = applyGuideAutoFix(draft, { styleChoices: choices });
  assert.match(fixed.text, /portfolio manager/);
  assert.match(fixed.text, /general partner/);
  assert.match(fixed.text, /public market comparables|listed comparables/);
  assert.equal(fixed.text.includes("investment partner"), false);

  const card = applyConventionNotesToCard(
    { statement: "The portfolio manager raised the fund.", houseStyleConcerns: [] },
    { houseStyle: choices },
  );
  const codes = (card.houseStyleConcerns || []).map((row) => row.concernCode || row.ruleId);
  assert.equal(codes.includes("general_partner"), true);
  const notes = findManagerTermNotes("The portfolio manager raised the fund.", choices);
  assert.ok(notes.some((row) => /manager/i.test(row.surface)));
});
