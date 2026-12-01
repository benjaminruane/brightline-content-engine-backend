/**
 * B628. A full transaction date stays in the drafting instructions.
 * A month, and an empty field, keep today's lines.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { buildBasePrompt } from "../lib/prompt-library/index.js";
import { renderPrinciples } from "../lib/style-guide/principles.mjs";

function dated(transactionDate, eventType = "NEW_PRIMARY_COMMITMENT") {
  return renderPrinciples({
    eventType,
    outputType: "reporting_commentary",
    transactionDate,
  });
}

test("a full date reaches the drafting request with the day", () => {
  const text = dated("12 November 2026");
  assert.match(text, /The transaction date is 12 November 2026\. Open with that day where it reads naturally, as in On 12 November 2026, we agreed\. Do not open with the month and year alone\./);
  assert.match(text, /Example: On 12 November 2026, we agreed the investment\./);
  const prompt = buildBasePrompt({
    eventType: "NEW_PRIMARY_COMMITMENT",
    outputType: "reporting_commentary",
    visibility: "complete",
    transactionDate: "12 November 2026",
  }).basePromptText;
  assert.match(prompt, /On 12 November 2026, we agreed/);
});

test("a month and an empty date keep today's lines", () => {
  const month = dated("Nov 2026");
  assert.match(month, /The transaction date for this draft is November 2026\. Open with In November 2026\./);
  assert.match(month, /Open with the month and year from the transaction date field/);
  assert.equal(month.includes("Do not open with the month and year alone"), false);
  assert.equal(month.includes("Use the day"), false);
  const empty = dated("");
  assert.match(empty, /The transaction date field is empty\. Open with In, then the month and year the source itself gives\./);
  assert.equal(empty.includes("Use the day"), false);
  const commentary = dated("Nov 2026", "SPECIAL_TOPIC");
  assert.match(commentary, /The transaction date field is November 2026\./);
  assert.equal(commentary.includes("12 November"), false);
});
