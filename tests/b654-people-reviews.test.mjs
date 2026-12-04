/**
 * B654. The admin People list counts review runs.
 * A run is an analyse-statements spend row whose models column is set.
 * Reopening a saved review, loading an example, and a request that
 * failed before any check do not count. A non-admin cannot read the count.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import handler from "../api/admin-accounts.js";
import accountHandler from "../api/account.js";
import { listAccountsForAdmin } from "../lib/db/accounts.mjs";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import { reviewRunCount, reviewRunCountSql } from "../lib/spend/review-runs.mjs";

const MODEL = "openai/gpt-4o-2024-08-06";

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    setHeader() { return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
}

function person(id, email, extra) {
  return {
    id,
    name: extra.name,
    email,
    created_at: extra.createdAt,
    last_active_at: extra.lastActiveAt,
    monthly_allowance_usd: extra.allowance,
    created_environment: extra.environment || null,
    text_count: extra.textCount,
    spent_this_month: extra.spent,
  };
}

describe("B654 people review counts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    setSessionReaderForTests(null);
    setSqlOverrideForTests(null);
  });

  test("two real reviews count, and a reopen, an example load, and a failed start do not", () => {
    const rows = [
      { route: "analyse-statements", models: MODEL },
      { route: "analyse-statements", models: MODEL },
      { route: "review-state", models: null },
      { route: "example-review", models: null },
      { route: "analyse-statements", models: null },
      { route: "analyse-statements", models: "   " },
      { route: "rewrite", models: MODEL },
    ];
    assert.equal(reviewRunCount(rows), 2);
    assert.equal(reviewRunCount([]), 0);
    assert.match(reviewRunCountSql(), /rev\.route = 'analyse-statements'/);
    assert.match(reviewRunCountSql(), /nullif\(btrim\(rev\.models\), ''\) is not null/);
  });

  test("the people list shows 2, shows 0, and hides the count from a non-admin", async () => {
    vi.stubEnv("AUTH_MODE", "on");
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    const events = [
      { accountId: "acc_ada", route: "analyse-statements", models: MODEL },
      { accountId: "acc_ada", route: "analyse-statements", models: MODEL },
      { accountId: "acc_ada", route: "review-state", models: null },
      { accountId: "acc_ada", route: "example-review", models: null },
      { accountId: "acc_ada", route: "analyse-statements", models: null },
    ];
    const accounts = new Map([
      ["acc_admin", person("acc_admin", "admin@example.com", {
        name: "Ada Admin",
        createdAt: "2026-11-01T00:00:00.000Z",
        lastActiveAt: "2026-12-01T00:00:00.000Z",
        allowance: null,
        textCount: 1,
        spent: 0,
        environment: "preview",
      })],
      ["acc_ada", person("acc_ada", "ada@example.com", {
        name: "Ada Writer",
        createdAt: "2026-11-02T00:00:00.000Z",
        lastActiveAt: "2026-12-02T00:00:00.000Z",
        allowance: 25,
        textCount: 4,
        spent: 12.5,
        environment: "production",
      })],
      ["acc_bea", person("acc_bea", "bea@example.com", {
        name: "Bea Writer",
        createdAt: "2026-11-03T00:00:00.000Z",
        lastActiveAt: "2026-12-03T00:00:00.000Z",
        allowance: 50,
        textCount: 1,
        spent: 0,
        environment: null,
      })],
    ]);
    setSqlOverrideForTests({
      async query(text, params) {
        const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
        if (sql.startsWith("select id, email")) {
          const row = accounts.get(params[0]);
          return row ? [row] : [];
        }
        if (sql.startsWith("update accounts set last_active_at")) return [accounts.get(params[0])];
        if (sql.includes("from accounts a")) {
          if (!text.includes("rev.route = 'analyse-statements'")) throw new Error(text);
          if (!text.includes("nullif(btrim(rev.models), '') is not null")) throw new Error(text);
          return [...accounts.values()].map((row) => ({
            ...row,
            review_count: reviewRunCount(events.filter((event) => event.accountId === row.id)),
          }));
        }
        if (sql.includes("from spend_events")) return [{ spent: 0 }];
        throw new Error(sql);
      },
    });
    setSessionReaderForTests((token) => (
      token === "admin"
        ? { accountId: "acc_admin", email: "admin@example.com", name: "Ada Admin" }
        : { accountId: "acc_ada", email: "ada@example.com", name: "Ada Writer" }
    ));

    const denied = mockRes();
    await handler({ method: "GET", headers: { authorization: "Bearer writer" } }, denied);
    assert.equal(denied.statusCode, 404);
    assert.equal(denied.body.error, "not_found");
    assert.equal(JSON.stringify(denied.body).includes("reviewCount"), false);

    const account = mockRes();
    await accountHandler({ method: "GET", headers: { authorization: "Bearer writer" } }, account);
    assert.equal(account.statusCode, 200);
    assert.equal(account.body.reviewCount, undefined);
    assert.equal(account.body.isAdmin, false);

    const allowed = mockRes();
    await handler({ method: "GET", headers: { authorization: "Bearer admin" } }, allowed);
    assert.equal(allowed.statusCode, 200);
    const ada = allowed.body.accounts.find((row) => row.email === "ada@example.com");
    const bea = allowed.body.accounts.find((row) => row.email === "bea@example.com");
    assert.equal(ada.reviewCount, 2);
    assert.equal(ada.textCount, 4);
    assert.equal(ada.spentThisMonthUsd, 12.5);
    assert.equal(ada.allowanceUsd, 25);
    assert.equal(ada.createdAt, "2026-11-02T00:00:00.000Z");
    assert.equal(ada.lastActiveAt, "2026-12-02T00:00:00.000Z");
    assert.equal(bea.reviewCount, 0);
    assert.equal(bea.textCount, 1);
    assert.equal(bea.spentThisMonthUsd, 0);
    assert.equal(bea.allowanceUsd, 50);
    assert.equal(bea.createdAt, "2026-11-03T00:00:00.000Z");
    assert.equal(bea.lastActiveAt, "2026-12-03T00:00:00.000Z");
  });

  test("a missing review count is refused", async () => {
    await assert.rejects(
      () => listAccountsForAdmin({
        async query() {
          return [{
            id: "acc_ada",
            name: "Ada",
            email: "ada@example.com",
            created_at: "2026-11-02T00:00:00.000Z",
            last_active_at: "2026-12-02T00:00:00.000Z",
            monthly_allowance_usd: 25,
            created_environment: null,
            text_count: 4,
            spent_this_month: 1,
          }];
        },
      }, "2026-12-01T00:00:00.000Z"),
      (err) => err.code === "missing_count"
    );
  });
});
