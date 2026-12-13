/**
 * B712. Reading instructions live in the stamped judge and reviewer prompts.
 * The chief-executive stopgap and the blanket passive-voice drop are gone.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { CAUTION_RULES } from "../../lib/qc/general-caution.mjs";
import { groundNotesAndFixes } from "../../lib/qc/note-grounding.mjs";
import { OUTPUT_TYPE, getOutputTypeLabel } from "../../lib/output-intent.js";
import { buildEditorialStyleSystemPrompt } from "../../lib/qc/editorial-compliance-reviewer.mjs";
import { reviewContentStamp } from "../../lib/examples/review-stamp.mjs";
import { READING_NOTE_PROMPT } from "../../lib/qc/reading-contract.mjs";
import { resolveStyleGuide } from "../../lib/qc/style-guide.mjs";
import complianceRules from "../../lib/rulebook/complianceRules.js";
import editorialRules from "../../lib/rulebook/editorialRules.js";

const PRIOR_STAMP = "81fb402ada31691b";

function reviewerPrompt() {
  return buildEditorialStyleSystemPrompt({
    outputTypeLabel: getOutputTypeLabel(OUTPUT_TYPE.REPORTING_COMMENTARY),
    editorialRules,
    structuredStyleRules: resolveStyleGuide({ outputType: OUTPUT_TYPE.REPORTING_COMMENTARY }),
    outputSlug: "reporting_commentary",
    outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
    houseName: "Halden Group",
  });
}

function ruleText(rules, id) {
  const row = rules.find((rule) => rule.id === id);
  assert.ok(row, id);
  return row.description;
}

describe("B712 reading instructions", () => {
  test("the judge states firmness, focused reasons, dated figures, and the moved checks", () => {
    assert.match(READING_NOTE_PROMPT, /states as expected, planned, or certain what the source states as possible, potential, or still under consideration/);
    assert.match(READING_NOTE_PROMPT, /says only what is wrong or missing/);
    assert.match(READING_NOTE_PROMPT, /Do not recite a source fact that is not part of that problem/);
    assert.match(READING_NOTE_PROMPT, /does not remark on how the sentence is written/);
    assert.match(READING_NOTE_PROMPT, /That rule is about this note/);
    assert.match(READING_NOTE_PROMPT, /not a conflict with a different figure the source states at another date/);
    assert.match(READING_NOTE_PROMPT, /not a figure claim/);
    assert.match(READING_NOTE_PROMPT, /which the sentence states as decided, is that higher rung/);
    assert.equal(READING_NOTE_PROMPT.includes("\u2014"), false);
    assert.equal(READING_NOTE_PROMPT.includes("\u2013"), false);
  });

  test("the reviewer states consent, passive voice, commas, ranges, growth, returns, and privacy", () => {
    const prompt = reviewerPrompt();
    assert.match(prompt, /Raise a passive-voice note only when the passive hides who did something the reader needs to know/);
    assert.match(prompt, /Do not raise a note whose only point is a comma, including a comma after a date/);
    assert.match(prompt, /raise a style note under growth_period/);
    assert.match(prompt, /A change from one figure to another is not a static range/);
    assert.match(ruleText(complianceRules, "return_figure_gross_net_qualifier_missing"), /A distribution or other money amount is not a return figure/);
    assert.match(ruleText(complianceRules, "named_individual_attribution_in_public_content"), /Do not raise this when the source itself names that person in that role/);
    assert.match(ruleText(CAUTION_RULES, "caution_private_detail"), /the source itself states is not private/);
  });

  test("changing these instructions moves the stamp", () => {
    const stamp = reviewContentStamp();
    assert.equal(stamp.length, 16);
    assert.notEqual(stamp, PRIOR_STAMP);
  });

  test("the chief executive stopgap and the passive-voice drop are gone", () => {
    const passive = groundNotesAndFixes({
      statement: "The stake was sold.",
      editorialVerdict: "concern",
      editorialConcerns: [{
        concernCode: "active_voice_preference",
        note: "The phrase 'the stake was sold' does not say who sold it.",
        suggestedDirection: "Name the seller.",
      }],
      editorialSuggestedDirection: "Name the seller.",
      houseStyleConcerns: [],
      complianceConcerns: [],
    }, { draftText: "The stake was sold.", sourceText: "Northshore sold the stake." });
    assert.equal(passive.card.editorialConcerns.length, 1);

    const consent = groundNotesAndFixes({
      statement: "Ann Lee, the chief executive, approved the plan.",
      complianceVerdict: "soft_concern",
      complianceConcerns: [{
        concernCode: "named_individual_attribution_in_public_content",
        note: "Confirm consent has been obtained before naming Ann Lee.",
      }],
      editorialConcerns: [],
      houseStyleConcerns: [],
    }, {
      draftText: "Ann Lee, the chief executive, approved the plan.",
      sourceText: "Ann Lee met the chief executive.",
    });
    assert.equal(consent.card.complianceConcerns.length, 1);
  });
});
