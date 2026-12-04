/**
 * B643a. The assessment line and the Texts column read one sum.
 * No linked rows is null, not zero. A friend does not receive it.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import { textCostUsd } from "../lib/spend/admin-costs.mjs";
import reviewHandler from "../api/review-state.js";

const OWNED = "review_b643aok";
const EMPTY = "review_b643anone";
const OWNER_KEY = "owner_key_b643a";

function mockRes() {
  return {
    statusCode: 200,
    headersSent: false,
    body: null,
    setHeader() { return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
}

function accountRow(id) {
  const now = "2026-12-04T00:00:00.000Z";
  return {
    id,
    email: id === "acc_admin" ? "admin@example.com" : "writer@example.com",
    name: id === "acc_admin" ? "Ada Admin" : "Bea Writer",
    writing_for: null,
    spelling: "US",
    thousands: "comma",
    feedback_banner_closed_at: null,
    style_choices: null,
    created_environment: "preview",
    monthly_allowance_usd: null,
    created_at: now,
    last_active_at: now,
    profile_refreshed_at: now,
    welcome_dismissed_at: null,
  };
}

function sqlFor({ spent, createdAt }) {
  let caller = "acc_admin";
  return {
    async query(text, params) {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
      if (sql.includes("accounts")) {
        caller = params[0] || caller;
        return [accountRow(params[0] || caller)];
      }
      if (sql.includes("text_status_events")) return [];
      if (sql.includes("from spend_events")) {
        return [{ spent: params[1] === EMPTY ? null : spent }];
      }
      if (sql.includes("created_at") && sql.includes("from review_state")) {
        return [{ created_at: createdAt }];
      }
      if (sql.includes("from review_state")) {
        return [{
          review_id: params[0],
          owner_key: OWNER_KEY,
          state: { draftText: "A note." },
          updated_at: "2026-12-04T01:00:00.000Z",
          created_at: createdAt,
          account_id: caller,
        }];
      }
      throw new Error(sql);
    },
  };
}

describe("B643a admin text cost", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    setSessionReaderForTests(null);
    setSqlOverrideForTests(null);
  });

  test("no linked rows is null, a sum is the sum, and a friend does not receive either", async () => {
    const sql = {
      async query() {
        return [{ spent: null }];
      },
    };
    assert.equal(await textCostUsd(sql, "acc_admin", EMPTY), null);
    sql.query = async () => [{ spent: "0.010000" }];
    assert.equal(await textCostUsd(sql, "acc_admin", OWNED), 0.01);
    assert.equal(await textCostUsd(sql, "", OWNED), undefined);

    vi.stubEnv("AUTH_MODE", "on");
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    setSessionReaderForTests((token) => (
      token === "admin"
        ? { accountId: "acc_admin", email: "admin@example.com", name: "Ada Admin" }
        : { accountId: "acc_writer", email: "writer@example.com", name: "Bea Writer" }
    ));
    setSqlOverrideForTests(sqlFor({ spent: 0.01, createdAt: "2026-11-02T00:00:00.000Z" }));

    const friend = mockRes();
    await reviewHandler({
      method: "GET",
      headers: { authorization: "Bearer writer", "x-owner-key": OWNER_KEY },
      query: { reviewId: OWNED },
    }, friend);
    assert.equal(friend.statusCode, 200);
    assert.equal(Object.hasOwn(friend.body, "adminCostUsd"), false);
    assert.equal(Object.hasOwn(friend.body, "adminTextCreatedAt"), false);

    const linked = mockRes();
    await reviewHandler({
      method: "GET",
      headers: { authorization: "Bearer admin", "x-owner-key": OWNER_KEY },
      query: { reviewId: OWNED },
    }, linked);
    assert.equal(linked.body.adminCostUsd, 0.01);
    assert.equal(linked.body.adminTextCreatedAt, "2026-11-02T00:00:00.000Z");

    const none = mockRes();
    await reviewHandler({
      method: "GET",
      headers: { authorization: "Bearer admin", "x-owner-key": OWNER_KEY },
      query: { reviewId: EMPTY },
    }, none);
    assert.equal(none.body.adminCostUsd, null);
    assert.equal(none.body.adminTextCreatedAt, "2026-11-02T00:00:00.000Z");
  });
});
