/**
 * B703. Alert Ben when product updates is switched on or off.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "vitest";
import productUpdatesHandler, {
  setProductUpdatesAlertForTests,
} from "../api/product-updates.js";
import { DELETE_SQL } from "../api/account-delete.js";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import {
  formatSingaporeTime,
  maybeSendProductUpdatesAlert,
  productUpdatesAlertBody,
  productUpdatesAlertSubject,
} from "../lib/account-alerts.mjs";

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
      if (sql.includes("delete from product_updates_consent where account_id")) {
        for (let i = consent.length - 1; i >= 0; i -= 1) {
          if (consent[i].account_id === params[0]) consent.splice(i, 1);
        }
        return [];
      }
      throw new Error(sql);
    },
  };
}

describe("B703 product updates alert", () => {
  const previousAuth = process.env.AUTH_MODE;
  const saved = {};

  beforeEach(() => {
    saved.VERCEL_ENV = process.env.VERCEL_ENV;
    saved.RESEND_API_KEY = process.env.RESEND_API_KEY;
    saved.FEEDBACK_EMAIL_FROM = process.env.FEEDBACK_EMAIL_FROM;
    saved.FEEDBACK_EMAIL_TO = process.env.FEEDBACK_EMAIL_TO;
    process.env.VERCEL_ENV = "production";
    process.env.RESEND_API_KEY = "test-key";
    process.env.FEEDBACK_EMAIL_FROM = "from@example.com";
    process.env.FEEDBACK_EMAIL_TO = "ben@example.com";
    process.env.AUTH_MODE = "on";
  });

  afterEach(() => {
    setSqlOverrideForTests(null);
    setSessionReaderForTests(null);
    setProductUpdatesAlertForTests(null);
    if (previousAuth == null) delete process.env.AUTH_MODE;
    else process.env.AUTH_MODE = previousAuth;
    for (const [key, value] of Object.entries(saved)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test("subject and body cover on and off with Singapore time", () => {
    const account = { name: "Bea Writer", email: "writer@example.com" };
    const at = new Date("2026-12-08T04:00:00.000Z");
    assert.equal(
      productUpdatesAlertSubject(account, "on"),
      "Product updates: Bea Writer switched on"
    );
    assert.equal(
      productUpdatesAlertSubject(account, "off"),
      "Product updates: Bea Writer switched off"
    );
    const onBody = productUpdatesAlertBody(account, {
      direction: "on",
      subscriberCount: 3,
      at,
    });
    assert.match(onBody, /Name: Bea Writer/);
    assert.match(onBody, /Email: writer@example\.com/);
    assert.match(onBody, /Time: 8 December 2026, 12:00 pm SGT/);
    assert.match(onBody, /Subscribers now: 3/);
    assert.match(onBody, /Export the list from People, then import it into Buttondown\./);
    assert.equal(/\u2013|\u2014/.test(onBody), false);
    const offBody = productUpdatesAlertBody(account, {
      direction: "off",
      subscriberCount: 2,
      at,
    });
    assert.match(offBody, /Subscribers now: 2/);
    assert.match(offBody, /If they are in Buttondown, remove them there too\./);
    assert.equal(formatSingaporeTime(at), "8 December 2026, 12:00 pm SGT");
  });

  test("on, off, on again send three emails; repeat click sends none", async () => {
    const db = store();
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({
      accountId: "acc_user",
      email: "writer@example.com",
      name: "Bea Writer",
    }));
    const alerts = [];
    setProductUpdatesAlertForTests(async (_sql, input) => {
      alerts.push(input);
      return { sent: true };
    });

    const first = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      first
    );
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.optedIn, true);

    const againOn = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      againOn
    );
    assert.equal(againOn.statusCode, 200);
    assert.equal(againOn.body.optedIn, true);

    const off = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: false } },
      off
    );
    assert.equal(off.statusCode, 200);
    assert.equal(off.body.optedIn, false);

    const againOff = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: false } },
      againOff
    );
    assert.equal(againOff.statusCode, 200);
    assert.equal(againOff.body.optedIn, false);

    const backOn = mockRes();
    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      backOn
    );
    assert.equal(backOn.statusCode, 200);
    assert.equal(backOn.body.optedIn, true);

    assert.equal(alerts.length, 3);
    assert.equal(alerts[0].direction, "on");
    assert.equal(alerts[0].subscriberCount, 1);
    assert.equal(alerts[1].direction, "off");
    assert.equal(alerts[1].subscriberCount, 0);
    assert.equal(alerts[2].direction, "on");
    assert.equal(alerts[2].subscriberCount, 1);
    assert.equal(alerts[0].email, "writer@example.com");
    assert.equal(alerts[0].name, "Bea Writer");
    assert.equal(db.consent.length, 2);
  });

  test("send failure leaves the switch saved and logs the failure", async () => {
    const db = store();
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({
      accountId: "acc_user",
      email: "writer@example.com",
      name: "Bea Writer",
    }));
    const warnings = [];
    const original = console.warn;
    console.warn = (...args) => warnings.push(args.join(" "));
    setProductUpdatesAlertForTests(async () => {
      throw new Error("resend down");
    });
    try {
      const res = mockRes();
      await productUpdatesHandler(
        { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.optedIn, true);
      assert.equal(db.consent.length, 1);
      assert.equal(db.consent[0].opted_out_at, null);
      assert.equal(warnings.some((line) => /product-updates.*alert failed|resend down/i.test(line)), true);
    } finally {
      console.warn = original;
    }
  });

  test("helper: not production and no_change send nothing; force send can fail without throwing", async () => {
    const sent = [];
    const preview = await maybeSendProductUpdatesAlert(null, {
      env: "preview",
      changed: true,
      direction: "on",
      subscriberCount: 1,
      force: true,
      fetchImpl: async (_url, init) => {
        sent.push(JSON.parse(init.body));
        return { ok: true };
      },
    });
    assert.equal(preview.reason, "not_production");
    assert.equal(sent.length, 0);

    const noChange = await maybeSendProductUpdatesAlert(null, {
      env: "production",
      changed: false,
      direction: "on",
      subscriberCount: 1,
      force: true,
      fetchImpl: async (_url, init) => {
        sent.push(JSON.parse(init.body));
        return { ok: true };
      },
    });
    assert.equal(noChange.reason, "no_change");
    assert.equal(sent.length, 0);

    const ok = await maybeSendProductUpdatesAlert(null, {
      name: "Bea",
      email: "bea@example.com",
      env: "production",
      changed: true,
      direction: "on",
      subscriberCount: 4,
      at: new Date("2026-12-08T04:00:00.000Z"),
      force: true,
      fetchImpl: async (_url, init) => {
        sent.push(JSON.parse(init.body));
        return { ok: true };
      },
    });
    assert.equal(ok.sent, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to[0], "ben@example.com");
    assert.equal(sent[0].subject, "Product updates: Bea switched on");
    assert.match(sent[0].text, /Subscribers now: 4/);

    const failed = await maybeSendProductUpdatesAlert(null, {
      name: "Bea",
      email: "bea@example.com",
      env: "production",
      changed: true,
      direction: "off",
      subscriberCount: 3,
      force: true,
      fetchImpl: async () => ({ ok: false, status: 500 }),
    });
    assert.equal(failed.sent, false);
    assert.equal(failed.reason, "send_failed");
  });

  test("account deletion removes consent and does not go through the opt-out alert path", async () => {
    assert.match(DELETE_SQL, /delete from product_updates_consent where account_id = \$1/);
    assert.doesNotMatch(DELETE_SQL, /opted_out_at = now\(\)/);

    const db = store();
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({
      accountId: "acc_user",
      email: "writer@example.com",
      name: "Bea Writer",
    }));
    const alerts = [];
    setProductUpdatesAlertForTests(async (_sql, input) => {
      alerts.push(input);
      return { sent: true };
    });

    await productUpdatesHandler(
      { method: "PUT", headers: { authorization: "Bearer t" }, body: { optedIn: true } },
      mockRes()
    );
    assert.equal(alerts.length, 1);

    await db.query(DELETE_SQL, ["acc_user"]);
    assert.equal(db.consent.length, 0);
    assert.equal(alerts.length, 1);
  });
});
