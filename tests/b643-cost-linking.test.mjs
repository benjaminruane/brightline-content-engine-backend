/**
 * B643. A cost row stores the text id only when that text belongs to the
 * signed-in account. Admin reads see the sum. Everyone else does not.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, test, vi } from "vitest";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import { recordLlmSpend, runWithLlmSpend } from "../lib/observability.js";
import { textsListSql, listTextsForAccount } from "../lib/texts-list.mjs";
import { endBillableRequest, forwardedBillableCall } from "../lib/spend/ledger.mjs";
import { summariseSpend } from "../lib/spend/admin-costs.mjs";
import textsHandler from "../api/texts.js";
import reviewHandler from "../api/review-state.js";
import adminHandler from "../api/admin-accounts.js";

const LINKED_ROUTES = [
  "analyse-statements",
  "generate",
  "rewrite",
  "adapt",
  "suggest-revision",
  "suggest-roles",
  "summarize-source",
  "summarize-rewrite-label",
  "summarize-source-usage",
  "revise-actions",
];

const OWNED = "review_b643ok";
const OWNER_KEY = "owner_key_b643";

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
  const now = new Date().toISOString();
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

function handlerSql() {
  let caller = "acc_admin";
  return {
    async query(text, params) {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
      if (sql.includes("from accounts")) {
        caller = params[0];
        return [accountRow(params[0])];
      }
      if (sql.includes("text_status_events")) return [];
      if (sql.includes("from review_state") && sql.includes("text_list")) {
        return [{
          review_id: OWNED,
          updated_at: "2026-12-02T00:00:00.000Z",
          text_name: "Harbour note",
          word_count: 12,
          source_count: 0,
          draft_head: "Harbour note",
          has_review: false,
          filled_at: "2026-12-02T00:00:00.000Z",
          ...(sql.includes("spend.cost_usd") ? { cost_usd: "0.610000" } : {}),
        }];
      }
      if (sql.includes("from review_state")) {
        return [{
          review_id: params[0],
          owner_key: OWNER_KEY,
          state: { draftText: "A note." },
          updated_at: "2026-12-02T00:00:00.000Z",
          created_at: "2026-12-04T00:00:00.000Z",
          account_id: caller,
        }];
      }
      if (sql.includes("group by s.route")) {
        return [
          { route: "analyse-statements", email: "ada@example.com", usd: 2 },
          { route: "generate", email: "ada@example.com", usd: 1 },
          { route: "query", email: "bea@example.com", usd: 1 },
        ];
      }
      if (sql.includes("limit 10")) {
        return [{ review_id: OWNED, person: "ada@example.com", text_name: "Harbour note", draft_head: "", usd: 3 }];
      }
      if (sql.includes("from spend_events")) return [{ spent: 0.61 }];
      throw new Error(sql);
    },
  };
}

describe("B643 cost linking", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    setSessionReaderForTests(null);
    setSqlOverrideForTests(null);
  });

  test("each listed route stores an owned review id and drops another account's id", async () => {
    for (const route of LINKED_ROUTES) {
      const source = readFileSync(new URL(`../api/${route}.js`, import.meta.url), "utf8");
      assert.match(source, new RegExp(`endBillableRequest\\(\\{ account, route: "${route}"[^}]*req`));
    }
    const generate = readFileSync(new URL("../api/generate.js", import.meta.url), "utf8");
    const rewrite = readFileSync(new URL("../api/rewrite.js", import.meta.url), "utf8");
    assert.match(generate, /forwardedBillableCall\(req\)/);
    assert.match(rewrite, /forwardedBillableCall\(req\)/);
    assert.match(generate, /reviewId: forwarded\.reviewId/);
    assert.match(rewrite, /reviewId: forwarded\.reviewId/);

    const rows = [];
    const sql = {
      async query(text, params) {
        rows.push({ text, params });
        if (/from review_state/i.test(text)) {
          return params[0] === OWNED && params[1] === "acc_ada" ? [{ review_id: OWNED }] : [];
        }
        return [];
      },
    };
    await runWithLlmSpend(async () => {
      recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens: 1000, outputTokens: 10 });
      for (const route of LINKED_ROUTES) {
        await endBillableRequest({
          sql,
          account: { accountId: "acc_ada" },
          route,
          req: { body: { reviewId: OWNED } },
          authOn: true,
          spend: { calls: 1, costUsd: 0.1, byModel: {} },
        });
      }
      await endBillableRequest({
        sql,
        account: { accountId: "acc_bea" },
        route: "generate",
        req: { body: { reviewId: OWNED } },
        authOn: true,
        spend: { calls: 1, costUsd: 0.1, byModel: {} },
      });
      await endBillableRequest({
        sql,
        account: { accountId: "acc_ada" },
        route: "generate",
        req: { body: JSON.stringify({ reviewId: "bad id" }) },
        authOn: true,
        spend: { calls: 1, costUsd: 0.1, byModel: {} },
      });
    });
    const inserts = rows.filter((row) => /insert into spend_events/i.test(row.text));
    assert.equal(inserts.length, LINKED_ROUTES.length + 2);
    for (const route of LINKED_ROUTES) {
      const row = inserts.find((item) => item.params[1] === route && item.params[0] === "acc_ada" && item.params[2] === OWNED);
      assert.ok(row, route);
    }
    const other = inserts.find((item) => item.params[0] === "acc_bea");
    assert.equal(other.params[2], null);
    const malformed = inserts.find((item) => item.params[0] === "acc_ada" && item.params[2] == null);
    assert.ok(malformed);
  });

  test("an internal used-for call forwards the caller's auth and a valid text id", () => {
    const forwarded = forwardedBillableCall({
      headers: { authorization: "Bearer token", origin: "http://localhost:5173" },
      body: { reviewId: OWNED },
    });
    assert.equal(forwarded.headers.Authorization, "Bearer token");
    assert.equal(forwarded.headers.Origin, "http://localhost:5173");
    assert.equal(forwarded.reviewId, OWNED);
    assert.equal(forwardedBillableCall({ body: { reviewId: "no" } }).reviewId, null);
  });

  test("costUsd and adminCostUsd are admin only", async () => {
    vi.stubEnv("AUTH_MODE", "on");
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    setSqlOverrideForTests(handlerSql());
    setSessionReaderForTests((token) => (
      token === "admin"
        ? { accountId: "acc_admin", email: "admin@example.com", name: "Ada Admin" }
        : { accountId: "acc_writer", email: "writer@example.com", name: "Bea Writer" }
    ));

    const friendTexts = mockRes();
    await textsHandler({ method: "GET", headers: { authorization: "Bearer writer" } }, friendTexts);
    assert.equal(friendTexts.statusCode, 200);
    assert.equal(Object.hasOwn(friendTexts.body.texts[0], "costUsd"), false);

    const adminTexts = mockRes();
    await textsHandler({ method: "GET", headers: { authorization: "Bearer admin" } }, adminTexts);
    assert.equal(adminTexts.statusCode, 200);
    assert.equal(adminTexts.body.texts[0].costUsd, 0.61);

    const headers = { authorization: "Bearer writer", "x-owner-key": OWNER_KEY };
    const friendReview = mockRes();
    await reviewHandler({ method: "GET", headers, query: { reviewId: OWNED } }, friendReview);
    assert.equal(friendReview.statusCode, 200);
    assert.equal(Object.hasOwn(friendReview.body, "adminCostUsd"), false);

    const adminReview = mockRes();
    await reviewHandler({
      method: "GET",
      headers: { authorization: "Bearer admin", "x-owner-key": OWNER_KEY },
      query: { reviewId: OWNED },
    }, adminReview);
    assert.equal(adminReview.statusCode, 200);
    assert.equal(adminReview.body.adminCostUsd, 0.61);
  });

  test("view=costs is 404 for a non-admin and groups spend by area for an admin", async () => {
    const grouped = summariseSpend([
      { route: "analyse-statements", email: "ada@example.com", usd: 2 },
      { route: "revise-actions", email: "ada@example.com", usd: 0.5 },
      { route: "rewrite", email: "ada@example.com", usd: 1 },
      { route: "suggest-roles", email: "bea@example.com", usd: 0.25 },
      { route: "query", email: "bea@example.com", usd: 0.25 },
    ]);
    assert.equal(grouped.byArea.find((row) => row.area === "Reviews").usd, 2);
    assert.equal(grouped.byArea.find((row) => row.area === "Proposals").usd, 0.5);
    assert.equal(grouped.byArea.find((row) => row.area === "Drafting").usd, 1);
    assert.equal(grouped.byArea.find((row) => row.area === "Sources").usd, 0.25);
    assert.deepEqual(grouped.byArea.find((row) => row.area === "Other").routes, [{ route: "query", usd: 0.25 }]);

    vi.stubEnv("AUTH_MODE", "on");
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    setSqlOverrideForTests(handlerSql());
    setSessionReaderForTests((token) => (
      token === "admin"
        ? { accountId: "acc_admin", email: "admin@example.com", name: "Ada Admin" }
        : { accountId: "acc_writer", email: "writer@example.com", name: "Bea Writer" }
    ));

    const denied = mockRes();
    await adminHandler({ method: "GET", headers: { authorization: "Bearer writer" }, query: { view: "costs" } }, denied);
    assert.equal(denied.statusCode, 404);
    assert.equal(denied.body.error, "not_found");

    const allowed = mockRes();
    await adminHandler({ method: "GET", headers: { authorization: "Bearer admin" }, query: { view: "costs" } }, allowed);
    assert.equal(allowed.statusCode, 200);
    assert.equal(allowed.body.thisMonth.totalUsd, 4);
    assert.equal(allowed.body.thisMonth.byArea.find((row) => row.area === "Reviews").usd, 2);
    assert.equal(allowed.body.thisMonth.byArea.find((row) => row.area === "Other").routes[0].route, "query");
    assert.equal(allowed.body.thisMonth.topTexts[0].title, "Harbour note");
    assert.equal(allowed.body.lastMonth.topTexts, undefined);
    assert.equal(Object.hasOwn(allowed.body, "accounts"), false);
  });

  test("the texts query joins one grouped sum, and a friend row has no cost", async () => {
    const costSql = textsListSql(true);
    assert.match(costSql, /group by review_id/);
    assert.match(costSql, /spend\.cost_usd/);
    assert.equal(textsListSql(false).includes("spend_events"), false);
    const calls = [];
    const sql = {
      async query(text) {
        calls.push(text);
        if (String(text).includes("text_status_events")) return [];
        return [
          {
            review_id: OWNED,
            updated_at: "2026-12-02T00:00:00.000Z",
            text_name: "Harbour note",
            word_count: 12,
            draft_head: "Harbour note",
            filled_at: "2026-12-02T00:00:00.000Z",
            cost_usd: 1.5,
          },
          {
            review_id: "review_b643no",
            updated_at: "2026-12-01T00:00:00.000Z",
            text_name: "Quiet note",
            word_count: 4,
            draft_head: "Quiet note",
            filled_at: "2026-12-01T00:00:00.000Z",
            cost_usd: null,
          },
        ];
      },
    };
    const admin = await listTextsForAccount(sql, "acc_ada", { includeCost: true });
    assert.equal(calls.length, 2);
    assert.equal(admin.find((row) => row.reviewId === OWNED).costUsd, 1.5);
    assert.equal(admin.find((row) => row.reviewId === "review_b643no").costUsd, null);
    const friend = await listTextsForAccount(sql, "acc_ada");
    assert.equal(Object.hasOwn(friend[0], "costUsd"), false);
  });
});
