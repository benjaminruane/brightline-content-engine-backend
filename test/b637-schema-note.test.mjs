/**
 * B637. The non-additive schema note prints only when a database is missing
 * that migration's columns. No database call.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { schemaNotesForNonAdditive } from "../scripts/db/check-migration-coverage.mjs";

const FILE = { id: "014", name: "014_account_alerts.sql", additive: false };
const NOTE = "SCHEMA NOTE  014_account_alerts.sql is not additive, so health will report it and will not apply it";

test("the 014 note is silent when both databases have the columns", () => {
  const present = { state: "present", missing: [] };
  assert.deepEqual(schemaNotesForNonAdditive([FILE], [present, present]), []);
  assert.deepEqual(schemaNotesForNonAdditive([FILE], [{ state: "unread" }, { state: "unchecked" }]), []);
});

test("the 014 note prints when a database is missing its columns", () => {
  const missing = { state: "missing", missing: ["014 accounts.signup_alert_sent_at"] };
  const present = { state: "present", missing: [] };
  assert.deepEqual(schemaNotesForNonAdditive([FILE], [missing, present]), [NOTE]);
  const other = { state: "missing", missing: ["015 text_status_events.id"] };
  assert.deepEqual(schemaNotesForNonAdditive([FILE], [other]), []);
});
