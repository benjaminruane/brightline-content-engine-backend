/**
 * B744. C3 stays pinned. The 13:4 other-passage restore and the Caution
 * principles were measured, then reverted because correct cards flagged
 * rose from 9 to 14. 14:12 stays the known disagreement.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { readingUserPrompt } from "../lib/qc/reading-review.mjs";
import { STAGE_MODELS, SENSITIVE_STAGE_KEYS } from "../lib/qc/model-config.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { findSecondValue } from "../lib/qc/pipeline-v4/second-value.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_13 = readFileSync(
  path.join(ROOT, "../scripts/diagnostic/sources/13_synth_internal_inconsistency_memo.txt"),
  "utf8",
);
const STATEMENT_13_4 = "EBITDA margin is 11.1% on trailing twelve months revenue of EUR 76 million.";
const REVIEWER = readFileSync(path.join(ROOT, "../lib/qc/editorial-compliance-reviewer.mjs"), "utf8");
const FINDINGS = readFileSync(path.join(ROOT, "../scripts/diagnostic/b744/findings.md"), "utf8");

describe("B744 C3 pins stay", () => {
  test("the five sensitive steps stay on gpt-5.1-2025-11-13", () => {
    for (const key of SENSITIVE_STAGE_KEYS) {
      assert.equal(STAGE_MODELS[key].model, "gpt-5.1-2025-11-13", key);
    }
    assert.equal(STAGE_MODELS["stage1-splitting"].model, "gpt-6-luna");
    assert.equal(STAGE_MODELS["constructive-feedback"].model, "claude-opus-4-7");
  });

  test("the pipeline stamp stays at the B746 measured stamp", () => {
    assert.equal(reviewContentStamp(), "177dcc653071fe20");
  });
});

describe("B744 13:4 other figure", () => {
  test("the pipeline still finds the memo's other EBITDA margin", () => {
    const hit = findSecondValue(STATEMENT_13_4, SOURCE_13);
    assert.match(String(hit?.passage || ""), /approximately 13%/);
  });

  test("the shipped reading user prompt adds the other-passage block", () => {
    const prompt = readingUserPrompt(STATEMENT_13_4, [], null, {
      sourceText: SOURCE_13,
      visibility: "complete",
      otherPassage: "On a trailing basis the Company generates an EBITDA margin of approximately 13%, reflecting continued investment in product and go-to-market.",
    });
    assert.match(prompt, /Other source passage:/);
    assert.match(prompt, /approximately 13%/);
    assert.match(prompt, /11\.1%/);
  });
});

describe("B744 stop rule", () => {
  test("the measured Caution principles were not kept", () => {
    assert.doesNotMatch(REVIEWER, /Wording the source itself uses about the same subject is supported/);
    assert.doesNotMatch(REVIEWER, /already framed as an expectation, projection, estimate, or approximation is hedged/);
  });

  test("the findings record the revert and that the build is not release-ready", () => {
    assert.match(FINDINGS, /Release-ready: no/);
    assert.match(FINDINGS, /Stop rule: revert/);
    assert.match(FINDINGS, /Catch: 12 of 12, with 14:12 excluded/);
    assert.match(FINDINGS, /Raw catch: 12 of 13/);
    assert.match(FINDINGS, /correct cards flagged: 14/i);
  });
});
