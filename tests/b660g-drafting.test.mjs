import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { outputTypeGuidance } from "../lib/prompt-library/outputTypeGuidance.js";
import { OUTPUT_TYPE } from "../lib/output-intent.js";
import { combineCheckFailures, excuseMovementOmissions } from "../lib/past-finals.mjs";
import { completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";
import { draftingTextWithoutPlaceholders, layOutPressRelease } from "../lib/press-dateline.mjs";

describe("B660g evidence check", () => {
  it("evidence lists become the failure codes, and a clean list stays empty", () => {
  const dropped = combineCheckFailures({
    facts: [{ fact: "EUR 35 million", present: false }],
    sentences: [{ sentence: "Halden Group has agreed to invest.", support: "sources", words: "" }],
  }, { movementOnly: true });
  assert.deepEqual(dropped, [{ code: "missing_source_fact", which: "EUR 35 million" }]);

  const invented = combineCheckFailures({
    facts: [{ fact: "fell 4.8%", present: true }],
    sentences: [{ sentence: "The fund is a growth equity fund.", support: "unsupported", words: "The fund is a growth equity fund." }],
  }, { movementOnly: true });
  assert.equal(invented.some((item) => item.code === "unsupported_assertion" && /growth equity fund/.test(item.which)), true);

  const repeat = combineCheckFailures({
    facts: [{ fact: "EUR 35 million", present: true }],
    sentences: [],
    repeats: ["the investment"],
  }, { movementOnly: true });
  assert.deepEqual(repeat, [{ code: "repeated_information", which: "the investment" }]);

  const landed = combineCheckFailures({
    facts: [{ fact: "fell 4.8%", present: true }],
    sentences: [],
    resultingAmounts: ["EUR 392 million"],
  }, { movementOnly: true });
  assert.deepEqual(landed, [{ code: "resulting_amount_shown", which: "EUR 392 million" }]);
  const shown = combineCheckFailures({
    facts: [{ fact: "fell 4.8%", present: true }],
    resultingAmounts: ["EUR 392 million"],
  }, { movementOnly: false });
  assert.deepEqual(shown, []);

  const changed = combineCheckFailures({
    facts: [{ fact: "gross multiple of 2.1x", present: false }],
    sentences: [{ sentence: "The exit generated gross primary returns of 2.1x.", support: "unsupported", words: "gross primary returns" }],
  }, { movementOnly: true });
  assert.equal(changed.some((item) => item.code === "missing_source_fact" && /gross multiple/.test(item.which)), true);
  assert.equal(changed.some((item) => item.code === "unsupported_assertion" && /gross primary returns/.test(item.which)), true);

  const clean = combineCheckFailures({
    facts: [{ fact: "revalued upward by 7%", present: true }],
    sentences: [{ sentence: "Norvane Health was revalued upward by 7%.", support: "sources", words: "" }],
    repeats: [],
    resultingAmounts: [],
    newsNotFirst: false,
    dateRuleBroken: false,
    instructionMisses: [],
    failures: [],
  }, { movementOnly: true, draft: "Norvane Health was revalued upward by 7%." });
  assert.deepEqual(clean, []);

  const brackets = combineCheckFailures({
    facts: [{ fact: "EUR 35 million", present: true }],
    sentences: [{ sentence: "The release follows.", support: "sources", words: "" }],
  }, { movementOnly: true, draft: "The release follows. [QUOTE: Insert quote from [Speaker Name], [Title]]" });
  assert.equal(brackets.some((item) => item.code === "unsupported_assertion" && /QUOTE/.test(item.which)), true);

  const excused = excuseMovementOmissions([
    { code: "missing_source_fact", which: "EUR 62 million valuation as at 30 September 2026" },
    { code: "unsupported_assertion", which: "The fund is a growth equity fund." },
  ], {
    movementOnly: true,
    sourcesText: "The investment was revalued upward by 7% to EUR 62 million.",
    draft: "Norvane Health was revalued upward by 7%.",
  });
  assert.deepEqual(excused, [{ code: "unsupported_assertion", which: "The fund is a growth equity fund." }]);
  const kept = excuseMovementOmissions([
    { code: "missing_source_fact", which: "EUR 35 million" },
  ], {
    movementOnly: true,
    sourcesText: "Halden Group announces a EUR 35 million investment in Brightwell Dental.",
    draft: "Halden Group has agreed to invest in Brightwell Dental.",
  });
  assert.deepEqual(kept, [{ code: "missing_source_fact", which: "EUR 35 million" }]);
});

  it("the check prompt asks for the evidence, and a press release is laid out from fields", () => {
  const prompt = senseMessages({
    draft: "In November 2026, Halden Group completed the sale.",
    sourcesText: "gross multiple of 2.1x",
    finals: [],
    candidates: [],
    movementOnly: true,
    wordLimit: 0,
  });
  assert.match(prompt[0].content, /facts lists each distinct fact/);
  assert.match(prompt[0].content, /gross primary returns for gross multiple/);
  assert.match(prompt[0].content, /repeats lists information/);
  assert.match(prompt[1].content, /movement only/);
  const norvane = senseMessages({
    draft: "Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.",
    sourcesText: "The investment was revalued upward by 7%.",
    finals: [{ reviewId: "norvane", investments: ["Norvane Health"], relation: "same", text: "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9%." }],
    candidates: [],
    movementOnly: true,
    investment: "Norvane Health",
  });
  assert.match(norvane[1].content, /Allowed carry-over: Norvane Health is a provider of outpatient physiotherapy clinics/);
  const brief = outputTypeGuidance[OUTPUT_TYPE.PRESS_RELEASE].structure.join("\n");
  assert.match(brief, /\[QUOTE:/);
  assert.match(brief, /\[BOILERPLATE:/);
  const sent = draftingTextWithoutPlaceholders(brief);
  assert.doesNotMatch(sent, /\[QUOTE:/);
  assert.doesNotMatch(sent, /\[BOILERPLATE:/);
  assert.doesNotMatch(sent, /\[City\], \[Date\]/);
  const laid = layOutPressRelease({
    headline: "Halden Group Announces Investment In Brightwell Dental,",
    body: "Halden Group has agreed to invest EUR 35 million in Brightwell Dental.",
  });
  assert.equal(laid.split("\n")[0], "FOR IMMEDIATE RELEASE");
  assert.equal(laid.split("\n")[2], "Halden Group Announces Investment In Brightwell Dental");
  assert.match(laid, /EUR 35 million/);
});

  it("a missing fact in the evidence redrafts once, with no past text", async () => {
  let calls = 0;
  const finished = await completePastFinals({
    draft: "Halden Group has agreed to invest in Brightwell Dental.",
    methodologyNote: "From the source.",
    begun: { block: "", choice: { mode: "default" }, selected: [], usable: [], dropped: [] },
    sources: [{ text: "Halden Group announces a EUR 35 million investment in Brightwell Dental." }],
    houseStyle: { spelling: "US", quotes: "single" },
    callModel: async () => {
      calls += 1;
      return {
        text: JSON.stringify({
          pass: true,
          lookAt: "",
          reasons: [],
          facts: [{ fact: "EUR 35 million", present: false }],
          sentences: [{ sentence: "Halden Group has agreed to invest in Brightwell Dental.", support: "sources", words: "" }],
          repeats: [],
          resultingAmounts: [],
          failures: [],
          carried: [],
          finals: [],
        }),
      };
    },
    redraft: async () => "Halden Group has agreed to invest EUR 35 million in Brightwell Dental.",
  });
  assert.equal(calls, 1);
  assert.equal(finished.pastFinals.redrafted, true);
  assert.equal(finished.pastFinals.checks.some((item) => item.code === "missing_source_fact" && /35/.test(item.which)), true);
  assert.equal(finished.draft, "Halden Group has agreed to invest EUR 35 million in Brightwell Dental.");
  assert.equal(finished.pastFinals.usage.length, 0);
  });
});
