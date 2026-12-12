/**
 * B692. Quotes that do not bear are dropped. The note writer hears settled choices.
 * The scored reading prompt is unchanged.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { READING_NOTE_PROMPT } from "../lib/qc/reading-contract.mjs";
import { sourcesSilent, withoutUncoveredGap } from "../lib/qc/quote-bears.mjs";
import { attachReasonExcerpts } from "../lib/qc/reason-excerpts.mjs";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import { settledChoiceBlock } from "../lib/qc/writer-choices.mjs";
import { writerFeedbackInstructions, writerNote } from "../lib/qc/reading-review.mjs";
import { EVENT_TYPE } from "../lib/event-type.js";
import { OUTPUT_TYPE } from "../lib/output-intent.js";

const FIRM =
  "When the source attaches an alternative, a condition, or a deadline to a plan or a commitment, and the sentence drops that alternative, condition, or deadline, the sentence makes the plan firmer than the source does.";

describe("B692 silent quotes", () => {
  test("no_support is silence, a bearing class is not, and a missing list is not", () => {
    assert.equal(sourcesSilent({
      matchExplanations: [{ classification: "no_support", explanation: "The source does not address this." }],
      displayVerdict: "not_supported",
    }), true);
    assert.equal(sourcesSilent({
      matchExplanations: [
        { classification: "no_support" },
        { classification: "partially_confirmed", passage: "Net IRR 11.2%" },
      ],
    }), false);
    assert.equal(sourcesSilent({
      matchExplanations: [{ classification: "no_support", writtenFor: "confirmed", passage: "11.2%" }],
    }), false);
    assert.equal(sourcesSilent({
      displayVerdict: "not_supported",
      primaryExcerpt: "Fact sheet header",
    }), false);
    assert.equal(sourcesSilent({
      displayVerdict: "not_supported",
      matchExplanations: [],
      primaryExcerpt: "Ostara European Mid-Market Fund II",
    }), true);
    assert.equal(withoutUncoveredGap("The sources do not cover Shopify.\nNot found in the source: Shopify."), "The sources do not cover Shopify.");
  });

  test("a silent card says the subject is not covered and drops the quote and the gap line", () => {
    const card = {
      statement: "Shopify revenue grew.",
      sentenceState: "beyond",
      sentenceLabel: "Goes beyond the source",
      stampAuthority: "b596",
      displayVerdict: "not_supported",
      matchExplanations: [{ classification: "no_support", explanation: "The source does not address Shopify." }],
      shownReason: "The sources do not cover Shopify.\nNot found in the source: Shopify.",
      evidenceSummary: "The sources do not cover Shopify.\nNot found in the source: Shopify.",
      primaryExcerpt: "Ostara European Mid-Market Fund II",
      primaryExcerptText: "Ostara European Mid-Market Fund II",
      readingNote: { bucket: "beyond", text: "The sources do not cover Shopify." },
      readingFacts: [{ kind: "name", status: "not_found", surface: "Shopify" }],
      sourceCorpus: "Ostara European Mid-Market Fund II fact sheet.",
    };
    const gated = applyExitGate(card, { sourceTexts: ["Ostara European Mid-Market Fund II fact sheet."] });
    assert.equal(gated.sentenceState, "beyond");
    assert.equal(String(gated.shownReason || "").includes("Not found in the source"), false);
    assert.equal(gated.shownReason, "This sentence is about a subject the sources do not cover.");
    const attached = attachReasonExcerpts(gated, [{ text: "Ostara European Mid-Market Fund II fact sheet.", label: "Fact sheet" }]);
    assert.equal(attached.excerptAbsent, true);
    assert.deepEqual(attached.reasonExcerpts, []);
    assert.equal(attached.primaryExcerpt, "");
  });
});

describe("B692 note writer choices", () => {
  test("the scored prompt is unchanged and the note writer hears settled choices", async () => {
    assert.match(READING_NOTE_PROMPT, new RegExp(FIRM.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(READING_NOTE_PROMPT.includes("already settled"), false);
    assert.equal(READING_NOTE_PROMPT.includes("\u2014"), false);
    assert.equal(READING_NOTE_PROMPT.includes("\u2013"), false);

    const plain = writerFeedbackInstructions({
      eventType: EVENT_TYPE.SPECIAL_TOPIC,
      outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
      visibility: "complete",
    });
    assert.equal(plain.includes("already settled"), false);

    const choices = {
      dealStatus: "Completed",
      statusChoices: { "The Shopify investment has completed.": "Completed" },
      rulings: [{ sources: ["Fact sheet", "Quarterly report"], governs: "Fact sheet" }],
    };
    const block = settledChoiceBlock(choices);
    assert.match(block, /Transaction status is already set to Completed/);
    assert.match(block, /confirmed the status of "The Shopify investment has completed\." as Completed/);
    assert.match(block, /governing source where Fact sheet and Quarterly report disagree/);
    assert.equal(block.includes("\u2014"), false);
    assert.equal(block.includes("\u2013"), false);
    assert.equal(/\bwe\b/i.test(block), false);
    assert.equal(/\bdeal\b/i.test(block), false);
    assert.equal(settledChoiceBlock({ dealStatus: "As the source states" }), "");

    const told = writerFeedbackInstructions({
      eventType: EVENT_TYPE.SPECIAL_TOPIC,
      outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
      visibility: "complete",
      writerChoices: choices,
    });
    assert.match(told, /Do not ask the writer to confirm a figure or a status that is already settled/);

    const calls = [];
    await writerNote("The Shopify investment has completed.", async (messages) => {
      calls.push(messages);
      return JSON.stringify({ note: "The text is ready to go out." });
    }, {
      eventType: EVENT_TYPE.SPECIAL_TOPIC,
      outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
      visibility: "complete",
      assessmentLabel: "Ready",
      cards: [],
      writerChoices: choices,
    });
    assert.match(String(calls[0][0].content), /already settled/);
    assert.match(String(calls[0][0].content), /Fact sheet/);
  });
});
