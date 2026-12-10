/**
 * B689. A writer's transaction status choice updates that card, the counts, and the export.
 * No model call. B692 moved the stamp to 81fb402ada31691b for the note writer. The scored prompt is unchanged.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { exportBlocks } from "../lib/export/export-blocks.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import {
  applyStatusChoices,
  applyWriterStatusChoice,
  statusChoiceKey,
  statusConfirmedLine,
} from "../lib/qc/status-choice.mjs";

const SENTENCE = "The transaction has completed.";
const STATUS_REASON = "The source does not say the transaction has completed.";
const DATE_REASON = "The sentence says March 2024, but the source says June 2024.";

function card(extra = {}) {
  return {
    stampAuthority: "b596",
    statement: SENTENCE,
    statusDependent: true,
    claimedStatus: "Completed",
    sentenceState: "note_withheld",
    sentenceLabel: "Needs a look",
    evidenceLabel: "Needs a look",
    shownReason: STATUS_REASON,
    statementVerdict: { state: "note_withheld", label: "Needs a look" },
    combinedVerdict: { state: "note_withheld", tone: "amber", label: "Needs a look" },
    editorialConcerns: [],
    complianceConcerns: [],
    summaryClass: { counted: true, cardTone: "amber", evidence: "needsLook", needsAttention: true },
    readingNote: { completion: "pending" },
    ...extra,
  };
}

function row(extra) {
  const qcCard = card(extra);
  return { id: "1", text: qcCard.statement, qcCard };
}

test("pipeline stamp is unchanged", () => {
  assert.equal(reviewContentStamp(), "81fb402ada31691b");
});

test("a matching choice clears a status-only card to green", () => {
  const next = applyWriterStatusChoice(card(), "Completed");
  assert.equal(next.statementVerdict.state, "nothing_raised");
  assert.equal(next.sentenceLabel, "Nothing raised");
  assert.equal(next.shownReason, "You confirmed the transaction has completed. The sources describe an earlier stage.");
  assert.equal(next.statusConfirmedLine, "Status confirmed: Completed (your choice)");
  assert.equal(next.statusDependent, true);
  assert.equal(next.summaryClass.needsAttention, false);
  assert.equal(next.summaryClass.cardTone, "green");
});

test("a matching choice keeps a remaining date conflict", () => {
  const next = applyWriterStatusChoice(card({
    sentenceState: "conflicts",
    sentenceLabel: "Conflicts with the source",
    evidenceLabel: "Conflicts with the source",
    statementVerdict: { state: "conflicts", label: "Conflicts with the source" },
    combinedVerdict: { state: "conflicts", tone: "red", label: "Conflicts with the source" },
    shownReason: `${STATUS_REASON} ${DATE_REASON}`,
    summaryClass: { counted: true, cardTone: "red", evidence: "conflicting", needsAttention: true },
  }), "Completed");
  assert.equal(next.statementVerdict.state, "conflicts");
  assert.equal(next.sentenceLabel, "Conflicts with the source");
  assert.equal(next.shownReason, DATE_REASON);
  assert.equal(next.shownReason.includes("completed"), false);
  assert.equal(next.statusConfirmedLine, statusConfirmedLine("Completed"));
});

test("a lower choice stays amber and says so in plain words", () => {
  const next = applyWriterStatusChoice(card(), "Signed or agreed");
  assert.equal(next.statementVerdict.state, "note_withheld");
  assert.equal(next.sentenceLabel, "Needs a look");
  assert.equal(
    next.shownReason,
    "The sentence says the transaction has completed, while the confirmed status is signed.",
  );
  assert.equal(next.statusConfirmedLine, "Status confirmed: Signed or agreed (your choice)");
});

test("As the source states does not clear an overclaim", () => {
  const original = card();
  const next = applyWriterStatusChoice(original, "As the source states");
  assert.equal(next.statementVerdict.state, "note_withheld");
  assert.equal(next.shownReason, STATUS_REASON);
  assert.equal(next.statusConfirmedLine, "Status confirmed: As the source states (your choice)");
});

test("a missing claimed stage does not clear", () => {
  const next = applyWriterStatusChoice(card({ claimedStatus: null }), "Completed");
  assert.equal(next.statementVerdict.state, "note_withheld");
  assert.equal(next.shownReason, STATUS_REASON);
  assert.equal(next.statusConfirmedLine, "Status confirmed: Completed (your choice)");
});

test("clearing restores the original finding", () => {
  const original = row();
  const chosen = applyStatusChoices([original], { [statusChoiceKey(SENTENCE)]: "Completed" });
  assert.equal(chosen[0].qcCard.statementVerdict.state, "nothing_raised");
  const cleared = applyStatusChoices([original], {});
  assert.equal(cleared[0], original);
  assert.equal(cleared[0].qcCard.shownReason, STATUS_REASON);
  assert.equal(cleared[0].qcCard.statusConfirmedLine, undefined);
});

test("counts follow the card state", () => {
  const quiet = row({
    statement: "The fund is based in London.",
    statusDependent: false,
    claimedStatus: null,
    sentenceState: "nothing_raised",
    sentenceLabel: "Nothing raised",
    evidenceLabel: "Nothing raised",
    shownReason: "The source supports the sentence.",
    statementVerdict: { state: "nothing_raised", label: "Nothing raised" },
    combinedVerdict: { state: "nothing_raised", tone: "none", label: "Nothing raised" },
    summaryClass: { counted: true, cardTone: "green", evidence: "nothingRaised", needsAttention: false },
  });
  quiet.text = quiet.qcCard.statement;
  const tally = (rows) => rows.map((item) => item.qcCard.statementVerdict.state);
  assert.deepEqual(tally([row(), quiet]), ["note_withheld", "nothing_raised"]);
  const afterRows = applyStatusChoices([row(), quiet], { [statusChoiceKey(SENTENCE)]: "Completed" });
  assert.deepEqual(tally(afterRows), ["nothing_raised", "nothing_raised"]);
  assert.equal(afterRows[1], quiet);
});

test("the export prints the confirmation line", () => {
  const blocks = exportBlocks({
    title: { name: "Review" },
    disclaimer: "This is one reader's view of the draft against the sources supplied.",
    cards: [{
      heading: "S1 · Nothing raised",
      sentence: SENTENCE,
      reason: "The source supports the sentence.",
      tone: "green",
      attention: false,
      statusConfirmedLine: "Status confirmed: Completed (your choice)",
      passages: [],
    }],
  }, { cards: true });
  const bodies = blocks.filter((block) => block.kind === "body").map((block) => block.text);
  assert.equal(bodies.includes("Status confirmed: Completed (your choice)"), true);
});

test("the choice follows an unchanged sentence and drops when the sentence changes", () => {
  const choices = { [statusChoiceKey(SENTENCE)]: "Completed" };
  const again = applyStatusChoices([row()], choices);
  assert.equal(again[0].qcCard.statementVerdict.state, "nothing_raised");
  assert.equal(again[0].qcCard.statusConfirmedLine, "Status confirmed: Completed (your choice)");
  const edited = "The transaction has now completed.";
  const fresh = applyStatusChoices([row({ statement: edited })], choices);
  fresh[0].text = edited;
  assert.equal(fresh[0].qcCard.statementVerdict.state, "note_withheld");
  assert.equal(fresh[0].qcCard.statusConfirmedLine, undefined);
  assert.equal(fresh[0].qcCard.shownReason, STATUS_REASON);
});
