/**
 * B637. The long-source warning uses the measured cost, about USD 0.10 per
 * statement, or one statement per 21 draft words. A stubbed model records
 * USD 0. No model call.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, test } from "vitest";
import {
  DRAFT_WORDS_PER_STATEMENT,
  USD_PER_STATEMENT,
  estimateReviewCostUsd,
  statementsFromDraftWords,
} from "../lib/qc/review-cost-warning.mjs";
import { callLLM, getLlmSpend, resetGuardSpend, resetLlmSpend } from "../lib/observability.js";

const root = path.dirname(fileURLToPath(import.meta.url));

function saved(name) {
  return JSON.parse(readFileSync(path.join(root, "../lib/examples/saved", name), "utf8"));
}

function sourceChars(review) {
  return (review.sources || []).map((source) => (typeof source?.text === "string" ? source.text : "")).join("\n").length;
}

function oldTokenUsd(chars, statements) {
  const tokensPerCall = Math.ceil(chars / 4);
  const tokensSent = tokensPerCall * statements * 2;
  return Math.round(((tokensSent / 1_000_000) * 2.5 + statements * 0.03) * 100) / 100;
}

test("the warning estimate is USD 0.10 per statement, or one statement per 21 draft words", () => {
  assert.equal(USD_PER_STATEMENT, 0.1);
  assert.equal(DRAFT_WORDS_PER_STATEMENT, 21);
  assert.equal(statementsFromDraftWords(21), 1);
  assert.equal(statementsFromDraftWords(42), 2);
  assert.equal(estimateReviewCostUsd({ sourceChars: 80004, statementCount: 10 }), 1);
  assert.equal(estimateReviewCostUsd({ draftWords: 210 }), 1);
  const examples = ["ostara-quarterly-check.json", "harbourline-investor-letter.json"];
  for (const name of examples) {
    const review = saved(name).review;
    const statements = review.statements.length;
    const chars = sourceChars(review);
    const next = estimateReviewCostUsd({ sourceChars: chars, statementCount: statements });
    assert.equal(next, Math.round(statements * 0.1 * 100) / 100);
    assert.notEqual(next, oldTokenUsd(chars, statements));
  }
});

afterEach(() => {
  delete process.env.STUB_LLM_USD;
  resetLlmSpend();
  resetGuardSpend();
});

test("a stubbed model records USD 0", async () => {
  process.env.STUB_LLM_USD = "40";
  resetLlmSpend();
  resetGuardSpend();
  const first = await callLLM({
    provider: "openai",
    model: "gpt-4o-2024-08-06",
    messages: [{ role: "user", content: "Stub this." }],
  });
  const second = await callLLM({
    provider: "openai",
    model: "gpt-4o-2024-08-06",
    messages: [{ role: "user", content: "Stub this again." }],
  });
  assert.equal(first.usage.outputTokens, 0);
  assert.equal(second.usage.outputTokens, 0);
  const spend = getLlmSpend();
  assert.equal(spend.calls, 2);
  assert.equal(spend.costUsd, 0);
  assert.equal(spend.outputTokens, 0);
});
