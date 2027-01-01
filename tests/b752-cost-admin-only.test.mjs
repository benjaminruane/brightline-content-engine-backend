/**
 * B752. Review cost is sent to an admin account only.
 */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import { accountMayReceiveSpend, reviewPayloadForAccount, reviewStateForAccount } from "../lib/spend/browser-spend.mjs";
import reviewHandler from "../api/review-state.js";

const OWNER_KEY = "owner_key_b752a";
const REVIEW_ID = "review_b752cost";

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

afterEach(() => {
  vi.unstubAllEnvs();
  setSessionReaderForTests(null);
  setSqlOverrideForTests(null);
});

test("an admin receives llmSpend and a non-admin does not", () => {
  vi.stubEnv("AUTH_MODE", "on");
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
  const body = {
    ok: true,
    meta: { llmSpend: { costUsd: 0.42, calls: 3 } },
    statements: [],
  };
  assert.equal(accountMayReceiveSpend({ email: "admin@example.com" }), true);
  assert.equal(accountMayReceiveSpend({ email: "writer@example.com" }), false);
  assert.equal(reviewPayloadForAccount({ email: "admin@example.com" }, body).meta.llmSpend.costUsd, 0.42);
  const friend = reviewPayloadForAccount({ email: "writer@example.com" }, body);
  assert.equal(Object.hasOwn(friend.meta, "llmSpend"), false);
  const stored = reviewStateForAccount(
    { email: "writer@example.com" },
    { analysisResult: { meta: { llmSpend: { costUsd: 0.42 } } }, draftText: "A note." },
  );
  assert.equal(stored.analysisResult.meta.llmSpend, undefined);
  assert.equal(stored.draftText, "A note.");
});

test("review-state GET strips stored review cost for a non-admin and keeps it for an admin", async () => {
  vi.stubEnv("AUTH_MODE", "on");
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
  setSessionReaderForTests((token) => (
    token === "admin"
      ? { accountId: "acc_admin", email: "admin@example.com", name: "Ada Admin" }
      : { accountId: "acc_writer", email: "writer@example.com", name: "Bea Writer" }
  ));
  let caller = "acc_admin";
  setSqlOverrideForTests({
    async query(text, params) {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
      if (sql.includes("accounts")) {
        caller = params[0] || caller;
        return [accountRow(params[0] || caller)];
      }
      if (sql.includes("text_status_events")) return [];
      if (sql.includes("from spend_events")) return [{ spent: 0.42 }];
      if (sql.includes("created_at") && sql.includes("from review_state")) {
        return [{ created_at: "2026-11-02T00:00:00.000Z" }];
      }
      if (sql.includes("from review_state")) {
        return [{
          review_id: params[0],
          owner_key: OWNER_KEY,
          account_id: caller,
          state: {
            draftText: "A note.",
            analysisResult: { meta: { llmSpend: { costUsd: 0.42, calls: 2 } } },
          },
          updated_at: "2026-12-04T01:00:00.000Z",
          created_at: "2026-11-02T00:00:00.000Z",
        }];
      }
      return [];
    },
  });

  const friend = mockRes();
  await reviewHandler({
    method: "GET",
    headers: { authorization: "Bearer writer", "x-owner-key": OWNER_KEY },
    query: { reviewId: REVIEW_ID },
  }, friend);
  assert.equal(friend.statusCode, 200);
  assert.equal(friend.body.state.analysisResult.meta.llmSpend, undefined);
  assert.equal(Object.hasOwn(friend.body, "adminCostUsd"), false);

  const admin = mockRes();
  await reviewHandler({
    method: "GET",
    headers: { authorization: "Bearer admin", "x-owner-key": OWNER_KEY },
    query: { reviewId: REVIEW_ID },
  }, admin);
  assert.equal(admin.statusCode, 200);
  assert.equal(admin.body.state.analysisResult.meta.llmSpend.costUsd, 0.42);
});
