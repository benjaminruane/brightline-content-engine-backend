/**
 * B647. Caution notes that only restate an Evidence conflict are dropped.
 * The duplication judge is stubbed. No model call.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import * as observability from "../lib/observability.js";
import * as judgeMod from "../lib/qc/editorial-duplication-judge.mjs";
import { judgeEditorialDuplication } from "../lib/qc/editorial-duplication-judge.mjs";
import { assembleCard } from "../lib/qc/assemble-card.mjs";
import { classifyCard, cleanLineFromNames } from "../lib/qc/review-summary.mjs";

const REVIEWS_ON = {
  evidenceEnabled: true,
  editorialEnabled: true,
  complianceEnabled: true,
};

const WRONG_DATE = "The statement 'Net IRR since inception was 11.2 percent at 31 December 2024' uses the wrong date.";
const PERFORMANCE = "Past performance is not a guide to future results.";
const VOICE = "The voice shifts from the firm to the author.";

function concern(code, note, category) {
  return { concernCode: code, note, category, suggestedDirection: "Revise the sentence." };
}

function entry({
  verdict = "conflicting",
  editorialConcerns = [],
  complianceConcerns = [],
  editorialVerdict = editorialConcerns.length ? "concern" : "clean",
  complianceVerdict = complianceConcerns.length ? "soft_concern" : "clean",
} = {}) {
  return {
    statementText: "Net IRR since inception was 11.2 percent at 31 December 2024.",
    startChar: 0,
    endChar: 68,
    sourceMatches: [{ sourceIndex: 0, classification: verdict, sourceLabel: "Report" }],
    verdictResult: {
      verdict,
      hasConflict: verdict === "conflicting",
      confirmingMatches: [],
      contributingSourceIndices: [0],
    },
    excerptResult: { primaryExcerpt: null, conflictExcerpt: null },
    commentaryResult: {
      commentary: "Conflicts with the source (10.8% at 31 Dec 2024; 11.2% at 31 Mar 2025).",
    },
    editorialResult: {
      editorialVerdict,
      editorialConcerns,
      editorialNote: editorialConcerns.length
        ? null
        : "No editorial or style concerns identified under the listed rules.",
      complianceVerdict,
      complianceConcerns,
      complianceNote: complianceConcerns.length
        ? null
        : "No caution concerns identified under the listed rules.",
    },
  };
}

function notesOf(card, field) {
  const list = Array.isArray(card?.[field]) ? card[field] : [];
  return list.map((row) => row?.note).filter(Boolean);
}

describe("B647 caution duplication", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("a Caution note that restates the conflict is dropped and Caution renders Clean", async () => {
    const canaries = [];
    vi.spyOn(observability, "logCanaryScore").mockImplementation((row) => {
      canaries.push(row);
    });
    vi.spyOn(judgeMod, "judgeEditorialDuplication").mockImplementation(async (args) => {
      return (args.editorialConcerns || [])
        .filter((row) => /wrong date/i.test(row.concernText))
        .map((row) => row.index);
    });
    const card = await assembleCard(entry({
      complianceConcerns: [concern("caution_absolute", WRONG_DATE, "compliance")],
    }), 3, { pipelineRoute: "v4", traceId: "trace-b647", reviewOptions: REVIEWS_ON });
    assert.deepEqual(notesOf(card, "complianceConcerns"), []);
    assert.equal(card.complianceVerdict, "clean");
    assert.equal(card.complianceNote, "No caution concerns identified under the listed rules.");
    assert.equal(card.editorialVerdict, "clean");
    assert.deepEqual(notesOf(card, "editorialConcerns"), []);
    const cls = classifyCard(card, REVIEWS_ON);
    assert.equal(cls.compliance, "clean");
    assert.equal(cls.editorial, "clean");
    assert.equal(
      cleanLineFromNames(["Editorial", "Caution", "Framing"]),
      "Clean: Editorial, Caution and Framing."
    );
    const cautionCanary = canaries.find((row) => row.name === "caution_concern_suppressed_by_judgment");
    assert.ok(cautionCanary);
    assert.equal(cautionCanary.value, 1);
    assert.equal(cautionCanary.metadata.statementIndex, 3);
    assert.equal(cautionCanary.metadata.suppressedRuleId, "caution_absolute");
    assert.match(cautionCanary.metadata.concernText, /wrong date/);
    assert.equal(canaries.some((row) => row.name === "editorial_concern_suppressed_by_judgment"), false);
  });

  test("an independent Caution survives", async () => {
    vi.spyOn(judgeMod, "judgeEditorialDuplication").mockImplementation(async (args) => {
      return (args.editorialConcerns || [])
        .filter((row) => /wrong date/i.test(row.concernText))
        .map((row) => row.index);
    });
    const card = await assembleCard(entry({
      complianceConcerns: [concern("caution_prediction", PERFORMANCE, "compliance")],
    }), 0, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    assert.deepEqual(notesOf(card, "complianceConcerns"), [PERFORMANCE]);
    assert.equal(card.complianceVerdict, "soft_concern");
  });

  test("Editorial behaviour is unchanged", async () => {
    vi.spyOn(judgeMod, "judgeEditorialDuplication").mockImplementation(async (args) => {
      return (args.editorialConcerns || [])
        .filter((row) => /wrong date/i.test(row.concernText))
        .map((row) => row.index);
    });
    const dropped = await assembleCard(entry({
      editorialConcerns: [concern("voice_consistency", WRONG_DATE, "editorial")],
      complianceConcerns: [concern("caution_prediction", PERFORMANCE, "compliance")],
    }), 0, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    assert.deepEqual(notesOf(dropped, "editorialConcerns"), []);
    assert.equal(dropped.editorialVerdict, "clean");
    assert.deepEqual(notesOf(dropped, "complianceConcerns"), [PERFORMANCE]);

    const kept = await assembleCard(entry({
      editorialConcerns: [
        concern("voice_consistency", WRONG_DATE, "editorial"),
        concern("voice_consistency", VOICE, "editorial"),
      ],
    }), 1, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    assert.deepEqual(notesOf(kept, "editorialConcerns"), [VOICE]);
    assert.equal(kept.editorialVerdict, "concern");
  });

  test("one judge call per statement covers Editorial and Caution", async () => {
    const calls = [];
    vi.spyOn(judgeMod, "judgeEditorialDuplication").mockImplementation(async (args) => {
      calls.push(args);
      return [];
    });
    const both = {
      editorialConcerns: [concern("voice_consistency", VOICE, "editorial")],
      complianceConcerns: [concern("caution_prediction", PERFORMANCE, "compliance")],
    };
    await assembleCard(entry(both), 0, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    await assembleCard(entry(both), 1, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    assert.equal(calls.length, 2);
    for (const args of calls) {
      const lenses = (args.editorialConcerns || []).map((row) => row.lens);
      assert.deepEqual(lenses, ["editorial", "caution"]);
    }
  });

  test("a schema failure suppresses nothing and emits the existing canary", async () => {
    vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
    vi.spyOn(observability, "callLLM").mockResolvedValue({ text: "not json" });
    const canaries = [];
    vi.spyOn(observability, "logCanaryScore").mockImplementation((row) => {
      canaries.push(row);
    });
    const indices = await judgeEditorialDuplication({
      statementText: "Net IRR since inception was 11.2 percent at 31 December 2024.",
      evidenceExplanation: "The source says 10.8 percent at 31 Dec 2024.",
      editorialConcerns: [
        { index: 0, lens: "editorial", ruleId: "voice_consistency", concernText: VOICE },
        { index: 1, lens: "caution", ruleId: "caution_absolute", concernText: WRONG_DATE },
      ],
      traceId: "trace-b647-schema",
      statementIndex: 4,
    });
    assert.deepEqual(indices, []);
    assert.equal(observability.callLLM.mock.calls.length, 2);
    const failed = canaries.find((row) => row.name === "editorial_duplication_judge_failed");
    assert.ok(failed);
    assert.equal(failed.metadata.retried, true);
    assert.equal(failed.metadata.statementIndex, 4);

    vi.spyOn(judgeMod, "judgeEditorialDuplication").mockResolvedValue([]);
    const card = await assembleCard(entry({
      editorialConcerns: [concern("voice_consistency", VOICE, "editorial")],
      complianceConcerns: [concern("caution_absolute", WRONG_DATE, "compliance")],
    }), 4, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    assert.deepEqual(notesOf(card, "editorialConcerns"), [VOICE]);
    assert.deepEqual(notesOf(card, "complianceConcerns"), [WRONG_DATE]);
  });

  test("the judge is not called when Evidence is not conflicting", async () => {
    const spy = vi.spyOn(judgeMod, "judgeEditorialDuplication").mockResolvedValue([0]);
    const card = await assembleCard(entry({
      verdict: "confirmed",
      complianceConcerns: [concern("caution_absolute", WRONG_DATE, "compliance")],
      editorialConcerns: [concern("voice_consistency", VOICE, "editorial")],
    }), 0, { pipelineRoute: "v4", reviewOptions: REVIEWS_ON });
    assert.equal(spy.mock.calls.length, 0);
    assert.deepEqual(notesOf(card, "complianceConcerns"), [WRONG_DATE]);
    assert.deepEqual(notesOf(card, "editorialConcerns"), [VOICE]);
  });
});
