/**
 * B687. Product updates opt-in, consent history, admin CSV export,
 * and account deletion removes consent rows.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import productUpdatesHandler from "../api/product-updates.js";
import exportHandler from "../api/product-updates-export.js";
import { DELETE_SQL } from "../api/account-delete.js";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import {
  PRODUCT_UPDATES_LABEL,
  PRODUCT_UPDATES_LINE,
  PRODUCT_UPDATES_WORDING_SHOWN,
  PRODUCT_UPDATES_WORDING_VERSION,
  presentConsent,
  subscribersCsv,
} from "../lib/product-updates.mjs";
import { EXPECTED_COLUMNS } from "../lib/db/expected-schema.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(key, value) { this.headers[key] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
    end() { return this; },
  };
}

function store() {
  let nextId = 1;
  const consent = [];
  const accounts = new Map([
    ["acc_user", { id: "acc_user", email: "writer@example.com", name: "Bea Writer" }],
    ["acc_admin", { id: "acc_admin", email: "admin@example.com", name: "Ada Admin" }],
  ]);
  return {
    consent,
    accounts,
    async query(text, params) {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
      if (sql.startsWith("select id, email")) {
        const row = accounts.get(params[0]);
        return row ? [row] : [];
      }
      if (sql.startsWith("update accounts set last_active_at")) {
        const row = accounts.get(params[0]);
        return row ? [row] : [];
      }
      if (sql.includes("from product_updates_consent") && sql.includes("opted_out_at is null") && sql.includes("account_id = $1")) {
        const open = consent
          .filter((row) => row.account_id === params[0] && row.opted_out_at == null)
          .sort((a, b) => String(b.opted_in_at).localeCompare(String(a.opted_in_at)));
        return open.slice(0, 1);
      }
      if (sql.startsWith("insert into product_updates_consent")) {
        const row = {
          id: nextId++,
          account_id: params[0],
          email: params[1],
          wording_shown: params[2],
          wording_version: params[3],
          opted_in_at: new Date(`2026-12-08T10:0${nextId}:00.000Z`).toISOString(),
          opted_out_at: null,
        };
        consent.push(row);
        return [row];
      }
      if (sql.startsWith("update product_updates_consent") && sql.includes("opted_out_at = now()")) {
        const open = consent.find((row) => row.account_id === params[0] && row.opted_out_at == null);
        if (!open) return [];
        open.opted_out_at = "2026-12-08T12:00:00.000Z";
        return [open];
      }
      if (sql.includes("from product_updates_consent c") && sql.includes("left join accounts")) {
        return consent
          .filter((row) => row.opted_out_at == null)
          .map((row) => ({
            email: row.email,
            name: accounts.get(row.account_id)?.name || null,
            opted_in_at: row.opted_in_at,
          }));
      }
      throw new Error(sql);
    },
  };
}

describe("B687 product updates", () => {
  const previousAuth = process.env.AUTH_MODE;
  const previousAdmins = process.env.ADMIN_EMAILS;

  afterEach(() => {
    setSqlOverrideForTests(null);
    setSessionReaderForTests(null);
    if (previousAuth == null) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = previousAuth;
    if (previousAdmins == null) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previousAdmins;
  });

  test("wording constants match the decided copy", () => {
    assert.equal(PRODUCT_UPDATES_LABEL, "Get product updates");
    assert.equal(
      PRODUCT_UPDATES_LINE,
      "Occasional emails from Ben about new features. Unsubscribe any time."
    );
    assert.equal(PRODUCT_UPDATES_WORDING_VERSION, "1");
    assert.equal(
      PRODUCT_UPDATES_WORDING_SHOWN,
      "Get product updates. Occasional emails from Ben about new features. Unsubscribe any time."
    );
  });

  test("opt in, opt out, opt in again keeps history and records wording", async () => {
    process.env.AUTH_MODE = "on";
    process.env.ADMIN_EMAILS = "admin@example.com";
    const db = store();
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({
      accountId: "acc_user",
      email: "writer@example.com",
      name: "Bea Writer",
    }));

    const first = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      first
    );
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.optedIn, true);
    assert.equal(db.consent.length, 1);
    assert.equal(db.consent[0].wording_shown, PRODUCT_UPDATES_WORDING_SHOWN);
    assert.equal(db.consent[0].wording_version, "1");
    assert.equal(db.consent[0].opted_out_at, null);

    const out = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: false } },
      out
    );
    assert.equal(out.statusCode, 200);
    assert.equal(out.body.optedIn, false);
    assert.ok(db.consent[0].opted_out_at);

    const again = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      again
    );
    assert.equal(again.statusCode, 200);
    assert.equal(again.body.optedIn, true);
    assert.equal(db.consent.length, 2);
    assert.equal(db.consent[0].opted_out_at != null, true);
    assert.equal(db.consent[1].opted_out_at, null);

    const status = mockRes();
    await productUpdatesHandler(
      { method: "GET", headers: { authorization: "Bearer t" } },
      status
    );
    assert.equal(status.statusCode, 200);
    assert.equal(status.body.optedIn, true);
    assert.equal(status.body.label, PRODUCT_UPDATES_LABEL);
    assert.equal(status.body.line, PRODUCT_UPDATES_LINE);
  });

  test("a non-admin gets 404 on export; an admin gets CSV of current subscribers only", async () => {
    process.env.AUTH_MODE = "on";
    process.env.ADMIN_EMAILS = "admin@example.com";
    const db = store();
    setSqlOverrideForTests(db);

    setSessionReaderForTests(() => ({
      accountId: "acc_user",
      email: "writer@example.com",
      name: "Bea Writer",
    }));
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      mockRes()
    );
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: false } },
      mockRes()
    );
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      mockRes()
    );

    const denied = mockRes();
    await exportHandler({ method: "GET", headers: { authorization: "Bearer writer" } }, denied);
    assert.equal(denied.statusCode, 404);
    assert.equal(denied.body.error, "not_found");

    setSessionReaderForTests(() => ({
      accountId: "acc_admin",
      email: "admin@example.com",
      name: "Ada Admin",
    }));
    const allowed = mockRes();
    await exportHandler({ method: "GET", headers: { authorization: "Bearer admin" } }, allowed);
    assert.equal(allowed.statusCode, 200);
    assert.match(String(allowed.headers["Content-Type"] || ""), /text\/csv/);
    assert.match(String(allowed.body), /^email,name,opted_in_at\n/);
    assert.match(String(allowed.body), /writer@example\.com,Bea Writer,/);
    const dataLines = String(allowed.body).trim().split("\n").slice(1);
    assert.equal(dataLines.length, 1);
  });

  test("subscribersCsv escapes commas and quotes", () => {
    const csv = subscribersCsv([
      { email: "a@example.com", name: 'Ada "Admin", Jr', opted_in_at: "2026-12-08T10:00:00.000Z" },
    ]);
    assert.equal(
      csv,
      'email,name,opted_in_at\na@example.com,"Ada ""Admin"", Jr",2026-12-08T10:00:00.000Z\n'
    );
  });

  test("presentConsent treats an open row as opted in", () => {
    assert.deepEqual(presentConsent(null), {
      optedIn: false,
      optedInAt: null,
      optedOutAt: null,
      wordingVersion: null,
    });
    assert.equal(presentConsent({
      opted_in_at: "2026-12-08T10:00:00.000Z",
      opted_out_at: null,
      wording_version: "1",
    }).optedIn, true);
  });

  test("account deletion SQL removes product_updates_consent rows", () => {
    assert.match(DELETE_SQL, /delete from product_updates_consent where account_id = \$1/);
  });

  test("migration 020 and expected-schema name the consent table", () => {
    const sql = readFileSync(path.join(ROOT, "db/migrations/020_product_updates_consent.sql"), "utf8");
    assert.match(sql, /create table if not exists product_updates_consent/);
    assert.match(sql, /wording_shown/);
    assert.match(sql, /wording_version/);
    assert.match(sql, /opted_out_at/);
    const cols = EXPECTED_COLUMNS.filter((item) => item.migration === "020");
    assert.equal(cols.length, 1);
    assert.equal(cols[0].table, "product_updates_consent");
    assert.ok(cols[0].columns.includes("wording_shown"));
  });
});
