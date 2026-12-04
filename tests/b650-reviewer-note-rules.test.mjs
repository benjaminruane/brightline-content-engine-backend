/**
 * B650. The reviewer's note says what is wrong and what to do, in ordinary sentences.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { EVENT_TYPE } from "../lib/event-type.js";
import { OUTPUT_TYPE } from "../lib/output-intent.js";
import { WRITER_FEEDBACK_PROMPT } from "../lib/qc/reading-contract.mjs";
import { assessmentLabelForCards, reviewerNoteFormReason, writerFeedbackInstructions, writerNote } from "../lib/qc/reading-review.mjs";

const TARGET =
  "The text covers the essentials, but its last sentence gives the wrong figure for 31 December 2024, so it needs correcting before it goes out. The source has 10.8% for that date; 11.2% is the March 2025 figure. Change it to 10.8%, or remove the sentence. This type of text usually also says what drove the change, and your source doesn't cover that, so add a source that explains the quarter if you want to include it.";

const BAD =
  "The text covers the essentials but closes on a figure that does not match the source. To fix: the last sentence pairs the wrong date. The commentary also omits the why the brief calls for.";

describe("B650 reviewer note rules", () => {
  test("the instructions state N1 to N5 and do not order a To fix label", () => {
    assert.match(WRITER_FEEDBACK_PROMPT, /Do not write a label such as "To fix:", "Action:", or "Note:"/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Do not quote a whole draft sentence back/);
    assert.match(WRITER_FEEDBACK_PROMPT, /the last sentence/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Do not write "the brief", "prompt", "spec", or "rubric"/);
    assert.match(WRITER_FEEDBACK_PROMPT, /this type of text/);
    assert.match(WRITER_FEEDBACK_PROMPT, /suggest adding a source that does/);
    assert.match(WRITER_FEEDBACK_PROMPT, /describe the kind of information a source could add/);
    assert.match(WRITER_FEEDBACK_PROMPT, /such as a manager update/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Never name a specific document as if it exists/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Most notes will not need it/);
    assert.match(WRITER_FEEDBACK_PROMPT, /kind of writing in general/);
    assert.match(WRITER_FEEDBACK_PROMPT, /For the draft itself say "the text" or "your draft"/);
    assert.match(WRITER_FEEDBACK_PROMPT, /That sentence matches the assessment label/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Ready means the draft is ready to go out, with any small points/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Needs work means the draft is usable once specific fixes are made/);
    assert.match(WRITER_FEEDBACK_PROMPT, /Needs significant work means the draft needs substantial rework before it can go out/);
    assert.equal(WRITER_FEEDBACK_PROMPT.includes("when you need to name what the draft is"), false);
    assert.match(WRITER_FEEDBACK_PROMPT, /sources already to hand/);
    assert.match(WRITER_FEEDBACK_PROMPT, /already one of the sources/);
    assert.match(WRITER_FEEDBACK_PROMPT, /drop a comparison the draft does not make/);
    assert.match(WRITER_FEEDBACK_PROMPT, /findings of this review/);
    assert.equal(WRITER_FEEDBACK_PROMPT.includes("Under 'To fix'"), false);
    assert.equal(WRITER_FEEDBACK_PROMPT.includes("\u2014"), false);
    assert.equal(WRITER_FEEDBACK_PROMPT.includes("\u2013"), false);

    const instructions = writerFeedbackInstructions({
      eventType: EVENT_TYPE.SPECIAL_TOPIC,
      outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
      visibility: "complete",
    });
    assert.equal(instructions.includes("Judge the draft against the brief"), false);
    assert.equal(instructions.includes("This draft is a"), false);
    assert.equal(instructions.includes("The text type is"), false);
    assert.match(instructions, /this type of text/);
    assert.match(instructions, /For the draft itself say the text or your draft/);
    assert.equal(instructions.includes("Refer to it as this type of text"), false);

    const labelled = writerFeedbackInstructions({
      eventType: EVENT_TYPE.SPECIAL_TOPIC,
      outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
      visibility: "complete",
      assessmentLabel: "Needs work",
    });
    assert.match(labelled, /The assessment label is Needs work/);
    assert.match(labelled, /The opening sentence matches that level/);
  });

  test("the note writer receives the assessment label", async () => {
    const calls = [];
    await writerNote("The draft is one sentence.", async (messages) => {
      calls.push(messages);
      return JSON.stringify({ note: TARGET });
    }, {
      eventType: "SPECIAL_TOPIC",
      outputType: "reporting_commentary",
      visibility: "complete",
      assessmentLabel: "Needs work",
      cards: [],
    });
    assert.match(String(calls[0][0].content), /The assessment label is Needs work/);
    const label = assessmentLabelForCards([{
      statement: "The price is USD 49.",
      shownReason: "The source gives USD 49, which supports the sentence.",
      sentenceState: "nothing_raised",
      sentenceLabel: "Nothing raised",
      displayVerdict: "confirmed",
      supportState: "confirmed",
    }], [{ index: 0, text: "The recommended price is USD 49." }]);
    assert.equal(typeof label, "string");
    assert.equal(label.length > 0, true);
  });

  test("the guard rejects To fix and the brief, and the target note passes", () => {
    assert.equal(reviewerNoteFormReason(BAD), "To fix:");
    assert.equal(reviewerNoteFormReason("Read the brief before you send it."), "the brief");
    assert.equal(reviewerNoteFormReason(TARGET), null);
    assert.throws(() => reviewerNoteFormReason(null), /text is missing/);
  });

  test("a refused note is written again once, and a second refusal is withheld", async () => {
    const calls = [];
    const retried = await writerNote("Net IRR since inception was 11.2 percent at 31 December 2024.", async (messages) => {
      calls.push(messages);
      if (calls.length === 1) return JSON.stringify({ note: BAD });
      return JSON.stringify({ note: TARGET });
    }, {
      eventType: "SPECIAL_TOPIC",
      outputType: "reporting_commentary",
      visibility: "complete",
      cards: [],
    });
    assert.equal(calls.length, 2);
    assert.match(String(calls[1][1].content), /The previous note was refused/);
    assert.equal(retried.writerFeedbackStatus, "shown");
    assert.equal(retried.writerFeedback, TARGET);

    const again = [];
    const withheld = await writerNote("The draft.", async () => {
      again.push(1);
      return JSON.stringify({ note: "To fix: see the brief." });
    }, {
      eventType: "SPECIAL_TOPIC",
      outputType: "reporting_commentary",
      visibility: "complete",
      cards: [],
    });
    assert.equal(again.length, 2);
    assert.equal(withheld.writerFeedbackStatus, "withheld");
    assert.equal(withheld.writerFeedback, null);
  });
});
