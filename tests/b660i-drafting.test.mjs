/**
 * B660i. One draft. No automatic check-and-redraft.
 * Judgement call only when a same-investment past text is used.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { DRAFT_FACTS_LINE } from "../lib/style-guide/principles.mjs";
import { completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";
import { scoreDraft, firstSentence } from "../scripts/diagnostic/b660h/score.mjs";

function past(overrides = {}) {
  return {
    reviewId: "norvane-q2",
    final: true,
    textType: "DIRECT_INVESTMENT_REVALUATION",
    investments: ["Norvane Health"],
    asAt: "30 June 2026",
    markedAt: "2026-07-01T00:00:00.000Z",
    title: "investor letter",
    outputType: "investor_letter",
    relation: "same",
    text: "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9%.",
    ...overrides,
  };
}

describe("B660i one draft, judgement only for past texts", () => {
  it("keeps the drafting principles and lays out nothing through a redraft path", () => {
    assert.match(DRAFT_FACTS_LINE, /first sentence after any greeting or press-release headline states the news/);
    assert.match(DRAFT_FACTS_LINE, /resulting value/);
    assert.equal(typeof completePastFinals, "function");
  });

  it("the judgement prompt asks only for carried, panel lines, and the methodology sentence", () => {
    const prompt = senseMessages({
      draft: "In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.",
      sourcesText: "The investment was revalued upward by 7% to EUR 62 million.",
      finals: [past()],
      candidates: [],
      investment: "Norvane Health",
    });
    assert.match(prompt[0].content, /carried lists each assertion/);
    assert.match(prompt[0].content, /methodologySection is about 40 words/);
    assert.match(prompt[0].content, /does not ask for a redraft/);
    assert.doesNotMatch(prompt[0].content, /facts lists each distinct fact/);
    assert.doesNotMatch(prompt[0].content, /failures lists/);
    assert.doesNotMatch(prompt[0].content, /dateRuleBroken is/);
    assert.doesNotMatch(prompt[0].content, /instructionMisses lists/);
    assert.match(prompt[0].content, /Return only carried, methodologySection, and finals/);
    assert.match(prompt[1].content, /Allowed carry-over: Norvane Health is a provider of outpatient physiotherapy clinics/);
  });

  it("skips the judgement call when no past text is usable, and never redrafts", async () => {
    let calls = 0;
    let redrafts = 0;
    const draft = "Halden Group has agreed to invest EUR 35 million in Brightwell Dental.";
    const finished = await completePastFinals({
      draft,
      methodologyNote: "From the source.",
      begun: { block: "", choice: { mode: "default" }, selected: [], usable: [], dropped: [] },
      sources: [{ text: "Halden Group announces a EUR 35 million investment in Brightwell Dental." }],
      houseStyle: { spelling: "US", quotes: "single" },
      callModel: async () => {
        calls += 1;
        return { text: "{}" };
      },
      redraft: async () => {
        redrafts += 1;
        return "Should not run.";
      },
    });
    assert.equal(calls, 0);
    assert.equal(redrafts, 0);
    assert.equal(finished.redrafted, false);
    assert.deepEqual(finished.pastFinals.checks, []);
    assert.equal(finished.draft, draft);
  });

  it("runs the judgement call for a same-investment past text, keeps the draft, and marks a carry-over", async () => {
    const row = past();
    const draft = "In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.";
    let calls = 0;
    const finished = await completePastFinals({
      draft,
      methodologyNote: "From the memo.",
      begun: { block: "Past finals", choice: { mode: "default" }, selected: [row], usable: [row], dropped: [] },
      sources: [{ text: "The investment was revalued upward by 7% to EUR 62 million." }],
      investment: "Norvane Health",
      houseStyle: { spelling: "US", quotes: "single", resultingValues: "movement" },
      callModel: async () => {
        calls += 1;
        return {
          text: JSON.stringify({
            carried: [{
              sentence: "Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.",
              reviewId: "norvane-q2",
            }],
            methodologySection: "Followed the investor letter and carried the standing description.",
            finals: [{
              reviewId: "norvane-q2",
              explanation: "Your investor letter was followed, and a sentence from it was carried over and is marked for you to check.",
            }],
          }),
        };
      },
    });
    assert.equal(calls, 1);
    assert.equal(finished.redrafted, false);
    assert.deepEqual(finished.pastFinals.checks, []);
    assert.match(finished.draft, /revalued upward by 7%/);
    assert.match(finished.draft, /physiotherapy clinics/);
    assert.equal(finished.pastFinals.leaks.some((item) => /physiotherapy clinics/i.test(item.phrase || "")), true);
    assert.match(finished.methodologyNote, /carried|followed|investor letter/i);
    assert.equal(finished.pastFinals.usage.length >= 1, true);
  });

  it("R1 passes when the news is first and a description follows in the second sentence", () => {
    const draft = `Dear Investors,

In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.

The valuation uplift reflects EBITDA growth of 12% year on year.`;
    assert.match(firstSentence(draft), /7%/);
    assert.equal(scoreDraft("norvane", draft, []).rules.R1.pass, true);
  });
});
