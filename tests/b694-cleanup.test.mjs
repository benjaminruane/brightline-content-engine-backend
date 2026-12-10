/**
 * B694. Honest reason after a status choice. No stock sentence on a silent card.
 * The judge prompt and the note writer prompt are not in this change.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { exportBlocks } from "../lib/export/export-blocks.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { alignEvidenceWithReason } from "../lib/qc/b602-card-rules.mjs";
import { withoutUncoveredGap } from "../lib/qc/quote-bears.mjs";
import { applyWriterStatusChoice } from "../lib/qc/status-choice.mjs";

const SENTENCE = "The transaction has completed.";
const STATUS_REASON = "The source does not say the transaction has completed.";
const HONEST = "You confirmed the transaction has completed. The sources describe an earlier stage.";

function card(extra = {}) {
  return {
    stampAuthority: "b596",
    statement: SENTENCE,
    statusDependent: true,
    claimedStatus: "Completed",
    sentenceState: "conflicts",
    sentenceLabel: "Conflicts with the source",
    evidenceLabel: "Conflicts with the source",
    shownReason: STATUS_REASON,
    statementVerdict: { state: "conflicts", label: "Conflicts with the source" },
    combinedVerdict: { state: "conflicts", tone: "red", label: "Conflicts with the source" },
    editorialConcerns: [],
    complianceConcerns: [],
    summaryClass: { counted: true, cardTone: "red", evidence: "conflicting", needsAttention: true },
    readingNote: { completion: "pending" },
    ...extra,
  };
}

test("pipeline stamp is unchanged", () => {
  assert.equal(reviewContentStamp(), "81fb402ada31691b");
});

test("a covering choice names the confirmation and the earlier stage", () => {
  const next = applyWriterStatusChoice(card(), "Completed");
  assert.equal(next.statementVerdict.state, "nothing_raised");
  assert.equal(next.shownReason, HONEST);
  assert.equal(next.shownReason.includes("The source supports the sentence"), false);
  assert.equal(next.statusConfirmedLine, "Status confirmed: Completed (your choice)");
  assert.equal(next.shownReason.includes("\u2014"), false);
  assert.equal(next.shownReason.includes("\u2013"), false);
  assert.equal(/\bwe\b/i.test(next.shownReason), false);
  assert.equal(/\bdeal\b/i.test(next.shownReason), false);
});

test("when the judge says the sources already support the stage, that reason stands", () => {
  const next = applyWriterStatusChoice(card({
    readingNote: { completion: "none" },
  }), "Completed");
  assert.equal(next.statementVerdict.state, "nothing_raised");
  assert.equal(next.shownReason, "The source supports the sentence.");
});

test("a source that predates the transaction is said that way", () => {
  const next = applyWriterStatusChoice(card({
    readingNote: { completion: "predates" },
  }), "Completed");
  assert.equal(
    next.shownReason,
    "You confirmed the transaction has completed. The sources predate the transaction and say nothing about it.",
  );
  assert.equal(next.statementVerdict.state, "nothing_raised");
});

test("a missing completion word does not claim the source supports the sentence", () => {
  const notes = [];
  const original = console.warn;
  console.warn = (...args) => notes.push(args.join(" "));
  try {
    const next = applyWriterStatusChoice(card({ readingNote: {} }), "Completed");
    assert.equal(next.statementVerdict.state, "conflicts");
    assert.equal(next.shownReason, STATUS_REASON);
    assert.match(notes.join("\n"), /completion word is missing/);
  } finally {
    console.warn = original;
  }
});

test("the export prints the confirmation and the honest reason", () => {
  const next = applyWriterStatusChoice(card(), "Completed");
  const blocks = exportBlocks({
    title: { name: "Review" },
    disclaimer: "This is one reader's view of the draft against the sources supplied.",
    cards: [{
      heading: "S1 · Nothing raised",
      sentence: SENTENCE,
      reason: next.shownReason,
      tone: "green",
      attention: false,
      statusConfirmedLine: next.statusConfirmedLine,
      passages: [],
    }],
  }, { cards: true });
  const bodies = blocks.filter((block) => block.kind === "body").map((block) => block.text);
  assert.equal(bodies.includes(HONEST), true);
  assert.equal(bodies.includes("Status confirmed: Completed (your choice)"), true);
});

test("a silent card does not gain the stock sentence, and another subject still does", () => {
  const statement = "Brightwell Dental opened four clinics.";
  const reason = "The sources say nothing about Brightwell Dental.";
  const passage = "Harbourline Foods reported revenue of EUR 10 million.";
  const base = {
    statement,
    sentenceState: "beyond",
    statementVerdict: { state: "beyond" },
    shownReason: reason,
    primaryExcerpt: passage,
    primaryExcerptText: passage,
    displayVerdict: "not_supported",
  };
  const silent = alignEvidenceWithReason({
    ...base,
    matchExplanations: [{ classification: "no_support" }],
  });
  assert.match(silent.shownReason, /Brightwell Dental/);
  assert.equal(silent.shownReason.includes("Nothing in the source addresses this"), false);

  const bearing = alignEvidenceWithReason({
    ...base,
    matchExplanations: [{ classification: "conflicting" }],
  });
  assert.match(bearing.shownReason, /Nothing in the source addresses this/);

  const noList = alignEvidenceWithReason(base);
  assert.match(noList.shownReason, /Nothing in the source addresses this/);
});

test("a stored stock sentence is dropped only when it was added after the judge", () => {
  assert.equal(
    withoutUncoveredGap("The sources say nothing about the subject. Nothing in the source addresses this."),
    "The sources say nothing about the subject.",
  );
  assert.equal(
    withoutUncoveredGap("The sources say nothing about the subject.\nNothing in the source addresses this."),
    "The sources say nothing about the subject.",
  );
  assert.equal(
    withoutUncoveredGap("Nothing in the source addresses this."),
    "Nothing in the source addresses this.",
  );
  assert.equal(
    withoutUncoveredGap("The sources do not cover Shopify.\nNot found in the source: Shopify."),
    "The sources do not cover Shopify.",
  );
});
