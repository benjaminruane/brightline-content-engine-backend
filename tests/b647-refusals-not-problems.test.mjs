/**
 * B647. A refusal that is the expected answer to the user's file is not a problem.
 * A 500 still is. No model call.
 */
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import * as XLSX from "xlsx";
import extractHandler from "../api/extract-draft-text.js";
import problemHandler from "../api/problem-event.js";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import { SUPPORTED_MIME_TYPES } from "../lib/extract-text-from-source.mjs";
import { isExpectedFileRefusal, reportRouteFailure } from "../lib/problem-events.mjs";
import { UNSUPPORTED_UPLOAD_MESSAGE, spreadsheetTooLargeMessage } from "../lib/spreadsheet-to-text.mjs";
import { NONE_READABLE, unreadableFileMessage } from "../lib/unreadable-source.mjs";

function problemSql() {
  const rows = [];
  return {
    rows,
    async query(text, params = []) {
      if (text.includes("insert into problem_events")) {
        const row = {
          id: rows.length + 1,
          account_id: params[0],
          route: params[1],
          message: params[2],
          status: params[4],
        };
        rows.push(row);
        return [row];
      }
      if (text.includes("emailed_at is not null")) return [];
      if (text.includes("from accounts")) {
        return [{
          id: "user_ada",
          email: "ada@example.com",
          name: "Ada",
          writing_for: null,
          spelling: "US",
          thousands: "comma",
          feedback_banner_closed_at: null,
          style_choices: { spelling: "US", thousands: "comma", dates: "dmy" },
          created_environment: null,
          monthly_allowance_usd: null,
          created_at: new Date().toISOString(),
          last_active_at: new Date().toISOString(),
          profile_refreshed_at: new Date().toISOString(),
        }];
      }
      return [];
    },
  };
}

function createRes() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    headersSent: false,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.headersSent = true;
      return this;
    },
    end() {
      this.headersSent = true;
      return this;
    },
  };
}

function authed(body) {
  return {
    method: "POST",
    headers: {
      authorization: "Bearer test",
      origin: "https://brightline-content-engine-frontend.vercel.app",
    },
    body,
  };
}

afterEach(() => {
  setSqlOverrideForTests(null);
  setSessionReaderForTests(null);
  vi.unstubAllEnvs();
});

test("unsupported type, a too-large spreadsheet, and a scanned-empty file are not problems", async () => {
  assert.equal(isExpectedFileRefusal(UNSUPPORTED_UPLOAD_MESSAGE, 200), true);
  assert.equal(isExpectedFileRefusal(spreadsheetTooLargeMessage(2001), 200), true);
  assert.equal(isExpectedFileRefusal(unreadableFileMessage("scan.pdf"), 200), true);
  assert.equal(isExpectedFileRefusal(NONE_READABLE, 200), true);
  assert.equal(isExpectedFileRefusal("notes.pdf is 4.2 MB. Sources must total under about 3 MB. Try a smaller export of the document, or split it into parts.", 200), true);
  assert.equal(isExpectedFileRefusal("Source 1 exceeds max size (26214400 bytes)", 200), true);
  assert.equal(isExpectedFileRefusal("PDF too large to process (limit: 10 MB).", 200), true);
  assert.equal(isExpectedFileRefusal("Could not extract draft text", 200), false);

  const sql = problemSql();
  setSqlOverrideForTests(sql);
  setSessionReaderForTests(() => ({ accountId: "user_ada", email: "ada@example.com", name: "Ada" }));
  vi.stubEnv("AUTH_MODE", "on");

  const unsupported = createRes();
  await extractHandler(authed({
    name: "photo.png",
    mimeType: "image/png",
    contentBase64: Buffer.from("not a png").toString("base64"),
  }), unsupported);
  assert.equal(unsupported.statusCode, 200);
  assert.equal(unsupported.body.ok, false);
  assert.equal(unsupported.body.message, UNSUPPORTED_UPLOAD_MESSAGE);

  const rows = [["Item", "Value"]];
  for (let i = 1; i <= 2001; i += 1) rows.push([`Row ${i}`, i]);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Big");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const tooLarge = createRes();
  await extractHandler(authed({
    name: "big.xlsx",
    mimeType: SUPPORTED_MIME_TYPES.XLSX,
    contentBase64: buffer.toString("base64"),
  }), tooLarge);
  assert.equal(tooLarge.statusCode, 200);
  assert.equal(tooLarge.body.ok, false);
  assert.equal(tooLarge.body.message, spreadsheetTooLargeMessage(2001));

  const scanned = createRes();
  await extractHandler(authed({
    name: "scan.pdf",
    mimeType: "text/plain",
    text: "   ",
  }), scanned);
  assert.equal(scanned.statusCode, 200);
  assert.equal(scanned.body.ok, false);
  assert.equal(scanned.body.unreadable, true);
  assert.equal(scanned.body.message, unreadableFileMessage("scan.pdf"));

  const posted = createRes();
  await problemHandler(authed({
    route: "upload",
    message: unreadableFileMessage("scan.pdf"),
    status: null,
  }), posted);
  assert.equal(posted.statusCode, 200);
  assert.equal(posted.body.ok, true);
  assert.equal(posted.body.id, null);

  let emailed = 0;
  const skipped = await reportRouteFailure({
    account: { accountId: "user_ada", name: "Ada" },
    route: "extract-draft-text",
    status: 200,
    error: UNSUPPORTED_UPLOAD_MESSAGE,
    sql,
    forceEmail: true,
    fetchImpl: async () => {
      emailed += 1;
      return { ok: true, status: 200 };
    },
  });
  assert.equal(skipped.recorded, false);
  assert.equal(skipped.reason, "expected_refusal");
  assert.equal(emailed, 0);
  assert.equal(sql.rows.length, 0);
});

test("a 500 still creates a problem", async () => {
  const sql = problemSql();
  const result = await reportRouteFailure({
    account: { accountId: "user_ada", name: "Ada" },
    route: "extract-draft-text",
    status: 500,
    error: "Could not extract draft text",
    sql,
  });
  assert.equal(result.recorded, true);
  assert.equal(sql.rows.length, 1);
  assert.equal(sql.rows[0].status, 500);
  assert.equal(sql.rows[0].message, "Could not extract draft text");
  assert.equal(isExpectedFileRefusal(UNSUPPORTED_UPLOAD_MESSAGE, 500), false);
  const still = await reportRouteFailure({
    account: { accountId: "user_ada", name: "Ada" },
    route: "extract-draft-text",
    status: 500,
    error: UNSUPPORTED_UPLOAD_MESSAGE,
    sql,
  });
  assert.equal(still.recorded, true);
  assert.equal(sql.rows.length, 2);
});
