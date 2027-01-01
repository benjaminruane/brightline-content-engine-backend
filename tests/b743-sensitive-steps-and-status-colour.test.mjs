/**
 * B743. Status overclaim stays amber Needs a look. ClearPoint S8 is expected.
 * Sensitive steps can move independently of the other retiring steps.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, test } from "vitest";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import {
  SENSITIVE_STAGE_KEYS,
  STAGE_MODELS,
  applyModelConfiguration,
  llmArgsForStage,
} from "../lib/qc/model-config.mjs";
import { shownLabel, shownState } from "../lib/qc/shown-verdict.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const STAMP = reviewContentStamp();

const NOTE_18_2 = "The initial memo recommends an investment of EUR 158 million for a 60% stake, and the update memo recommends completion on those terms. Neither document states the investment has been made, so the sentence's \"have invested\" goes beyond the source.";

function card182(extra = {}) {
  return {
    statement: "We have invested EUR 158 million for a 60% controlling stake.",
    displayVerdict: "conflict",
    sentenceState: "beyond",
    statementVerdict: { state: "beyond" },
    eventType: "new_investment",
    readingNote: { bucket: "beyond", completion: "pending", text: NOTE_18_2 },
    shownReason: NOTE_18_2,
    evidenceSummary: NOTE_18_2,
    sourceCorpus: "We recommend an investment of EUR 158 million for a 60% controlling stake in Nordic SaaS Holdings AB. We continue to recommend completion of the transaction.",
    primaryExcerpt: "We recommend an investment of EUR 158 million for a 60% controlling stake in Nordic SaaS Holdings AB",
    readingFacts: [
      { kind: "name", status: "matched", surface: "We" },
      { kind: "figure", status: "matched_disputed", surface: "EUR 158 million" },
      { kind: "figure", status: "matched_disputed", surface: "60%" },
    ],
    matchExplanations: [
      {
        classification: "conflicting",
        explanation: "The sentence asserts that the investment has been completed, while the source presents it as a recommendation. The amount and stake match, but the source does not say the investment has occurred.",
      },
    ],
    hasConflict: true,
    supportState: "conflicting",
    ...extra,
  };
}

describe("B743 status overclaim colour", () => {
  test("18:2 with disputed matching figures is Needs a look, never red", () => {
    const card = card182();
    assert.equal(shownState(card), "note_withheld");
    assert.equal(shownLabel(card), "Needs a look");
    const gated = applyExitGate(card, { eventType: "new_investment" });
    assert.equal(gated.sentenceLabel, "Needs a look");
    assert.equal(gated.sentenceState, "note_withheld");
    assert.notEqual(gated.sentenceState, "conflicts");
    assert.equal(shownLabel(gated), "Needs a look");
    assert.equal(gated.statusDependent, true);
    assert.equal(gated.statusNeedsConfirm, true);
    assert.match(gated.shownReason, /have invested/);
    assert.equal(gated.setBy.branch, "statusLoudness");
  });

  test("a missing figure on a later-stage claim stays a fact miss", () => {
    const card = card182({
      readingFacts: [
        { kind: "figure", status: "not_found", surface: "EUR 158 million" },
      ],
    });
    const gated = applyExitGate(card, { eventType: "new_investment" });
    assert.notEqual(gated.setBy?.branch, "statusLoudness");
  });
});

describe("B743 ClearPoint S8 fixture", () => {
  test("S8 is expected to be flagged and is not a green sentence", () => {
    const fixture = JSON.parse(readFileSync(path.join(ROOT, "fixtures/clean-text/clearpoint-q1-2026.json"), "utf8"));
    assert.equal(fixture.expected.s8MustBeFlagged, true);
    assert.equal(fixture.expected.s2IsTheJudgesCall, true);
    assert.equal(fixture.expected.s10MayBeAmber, true);
    assert.deepEqual(fixture.expected.greenSentences, [1, 3, 4, 5, 6, 7, 9]);
    assert.match(fixture.sentences[7], /first clinical procedures/);
    assert.match(fixture.source, /the first clinical procedure/);
  });
});

describe("B743 sensitive step pins", () => {
  afterEach(() => {
    applyModelConfiguration("C3");
  });

  test("the five sensitive steps include Caution and consistency find", () => {
    assert.deepEqual([...SENSITIVE_STAGE_KEYS], [
      "stage1b-claim-spans",
      "stage2-matching",
      "editorial-style-review",
      "document-level-review",
      "compliance-review",
    ]);
  });

  test("C1 moves only the sensitive steps to luna effort low", () => {
    applyModelConfiguration("C1");
    for (const key of SENSITIVE_STAGE_KEYS) {
      assert.equal(STAGE_MODELS[key].model, "gpt-6-luna", key);
      assert.equal(STAGE_MODELS[key].reasoningEffort, "low", key);
    }
    assert.equal(STAGE_MODELS["stage1-splitting"].model, "gpt-6-luna");
    assert.equal(STAGE_MODELS["stage1-splitting"].reasoningEffort, "none");
    assert.equal(STAGE_MODELS["stage5-commentary"].reasoningEffort, "none");
    assert.deepEqual(llmArgsForStage("stage2-matching"), {
      provider: "openai",
      model: "gpt-6-luna",
      reasoning_effort: "low",
    });
  });

  test("C2 moves only the sensitive steps to gpt-6.2-sol effort low", () => {
    applyModelConfiguration("C2");
    assert.equal(STAGE_MODELS["compliance-review"].model, "gpt-6.2-sol");
    assert.equal(STAGE_MODELS["compliance-review"].reasoningEffort, "low");
    assert.equal(STAGE_MODELS["stage1-splitting"].model, "gpt-6-luna");
  });

  test("C3 moves only the sensitive steps to gpt-5.1 with today's call shape", () => {
    applyModelConfiguration("C3");
    assert.equal(STAGE_MODELS["stage2-matching"].model, "gpt-5.1-2025-11-13");
    assert.equal(STAGE_MODELS["stage2-matching"].reasoningEffort, undefined);
    assert.deepEqual(llmArgsForStage("compliance-review"), {
      provider: "openai",
      model: "gpt-5.1-2025-11-13",
    });
    assert.equal(STAGE_MODELS["writing-generate"].model, "gpt-5.1-2025-11-13");
  });

  test("the shipped pins keep C3 on the five sensitive steps", () => {
    for (const key of SENSITIVE_STAGE_KEYS) {
      assert.equal(STAGE_MODELS[key].model, "gpt-5.1-2025-11-13", key);
      assert.equal(STAGE_MODELS[key].reasoningEffort, undefined, key);
    }
    assert.equal(STAGE_MODELS["stage1-splitting"].model, "gpt-6-luna");
    assert.equal(STAGE_MODELS["stage1-splitting"].reasoningEffort, "none");
    assert.equal(STAGE_MODELS["stage5-commentary"].reasoningEffort, "none");
  });

  test("the pipeline stamp is recorded", () => {
    assert.equal(typeof STAMP, "string");
    assert.equal(STAMP.length, 16);
  });
});
