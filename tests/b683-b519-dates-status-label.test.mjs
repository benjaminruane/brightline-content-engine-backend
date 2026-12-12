/**
 * B683. B519 amber when the judge does not explain the evidence check.
 * A dated figure is not a conflict. A later deal stage is Needs a look.
 * A red Not in the source label follows the judge when the words are ordinary.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { applyExitGate, applyExitGateToResponse } from "../lib/qc/exit-gate.mjs";
import { readerEvidenceSentence } from "../lib/qc/reader-reason.mjs";
import { shownLabel, shownState, shownTrace } from "../lib/qc/shown-verdict.mjs";

const IN_LINE = "The memo is in line with the sentence.";
const EXPLAINS = "Allowances for excess and obsolete inventory does not change the claim.";
const SOURCE_13 = [
  "Date: 6 November 2025",
  'CloudPivot generates annual recurring revenue ("ARR") of EUR 84 million as of October 2025, up from EUR 52 million two years prior.',
  "ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold.",
].join("\n");

function partialCard(note, extra = {}) {
  return {
    statement: "The hold is reviewed within six months or on a refreshed thesis.",
    displayVerdict: "supported_partial",
    sentenceState: "nothing_raised",
    statementVerdict: { state: "nothing_raised" },
    readingNote: { bucket: "none", text: note, completion: "none" },
    shownReason: note,
    readingFacts: [{ kind: "name", status: "matched", surface: "hold" }],
    ...extra,
  };
}

test("an unexplained partial is Needs a look with the judge's note", () => {
  const card = partialCard(IN_LINE);
  assert.equal(shownLabel(card), "Needs a look");
  assert.equal(shownState(card), "note_withheld");
  assert.equal(shownTrace(card).setBy.branch, "b519Amber");
  assert.equal(readerEvidenceSentence(card), IN_LINE);
  const gated = applyExitGate(card);
  assert.equal(gated.sentenceLabel, "Needs a look");
  assert.equal(gated.sentenceState, "note_withheld");
  assert.equal(gated.setBy.branch, "b519Amber");
  assert.match(gated.shownReason, /in line with the sentence/);
});

test("a hidden explanation of the evidence check stays green", () => {
  const card = partialCard(EXPLAINS, {
    evidenceCheckReading: {
      stance: "mistaken",
      why: "The evidence check treated a wording difference as missing support.",
    },
  });
  assert.equal(shownLabel(card), "Nothing raised");
  assert.equal(applyExitGate(card).sentenceLabel, "Nothing raised");
  assert.equal(shownTrace(card).setBy.exception, "hiddenExplanation");
});

test("a conflict the hidden field calls mistaken stays green", () => {
  const note = "The source supports the sentence.";
  const traced = shownTrace({
    statement: "The company serves small businesses.",
    displayVerdict: "conflict",
    statementVerdict: { state: "nothing_raised" },
    readingNote: { bucket: "none", text: note },
    evidenceCheckReading: {
      stance: "mistaken",
      why: "The evidence check read the customer line as enterprises.",
    },
    matchExplanations: [{
      classification: "conflicting",
      writtenFor: "candidate",
      explanation: "The memo states the company serves enterprises.",
    }],
  });
  assert.equal(traced.state, "nothing_raised");
  assert.equal(traced.setBy.branch, "judgeOverEvidenceCheck");
});

test("a wording note stays green when the hidden field explains the check", () => {
  const card = partialCard("The difference is a synonym.", {
    readingNote: { bucket: "wording", text: "The difference is a synonym.", completion: "none" },
    evidenceCheckReading: {
      stance: "mistaken",
      why: "The evidence check treated a synonym as a different claim.",
    },
  });
  assert.equal(shownLabel(card), "Nothing raised");
  assert.equal(applyExitGate(card).sentenceLabel, "Nothing raised");
});

test("ordinary words follow the judge, and a missing figure or name stays Not in the source", () => {
  const ordinary = {
    statement: "We recommend approval.",
    displayVerdict: "not_supported",
    sentenceState: "nothing_raised",
    statementVerdict: { state: "nothing_raised" },
    readingNote: { bucket: "none", text: IN_LINE, completion: "none" },
    shownReason: IN_LINE,
    readingFacts: [{ kind: "name", status: "matched", surface: "We" }],
  };
  assert.equal(shownLabel(ordinary), "Nothing raised");
  assert.equal(applyExitGate(ordinary).sentenceLabel, "Nothing raised");

  const missingName = {
    ...ordinary,
    readingFacts: [{ kind: "name", status: "not_found", surface: "Brightwell" }],
  };
  assert.equal(shownLabel(missingName), "Not in the source");
  assert.equal(applyExitGate(missingName).sentenceLabel, "Not in the source");

  const missingFigure = {
    ...ordinary,
    statement: "Revenue was EUR 10 million.",
    readingFacts: [{ kind: "figure", status: "not_found", surface: "EUR 10 million" }],
  };
  assert.equal(shownLabel(missingFigure), "Not in the source");
  assert.equal(applyExitGate(missingFigure).sentenceLabel, "Not in the source");
});

test("two dated readings of one metric are not a conflict, and the later figure is said once", () => {
  const note = "The source states EUR 84 million as of October 2025 and EUR 81 million today.";
  function row(statement) {
    return {
      text: statement,
      qcCard: {
        statement,
        displayVerdict: "conflict",
        sentenceState: "conflicts",
        statementVerdict: { state: "conflicts" },
        readingNote: { bucket: "conflicts", text: note, completion: "none" },
        shownReason: note,
        primaryExcerptText: SOURCE_13,
        readingFacts: [{ kind: "figure", status: "matched_disputed", surface: "EUR 81 million" }],
      },
    };
  }
  const gated = applyExitGateToResponse({
    statements: [
      row("ARR is EUR 81 million today."),
      row("ARR is EUR 84 million as of October 2025."),
    ],
    sources: [{ text: SOURCE_13 }],
    draftText: "ARR is EUR 81 million today. ARR is EUR 84 million as of October 2025.",
  });
  const first = gated.statements[0].qcCard;
  const second = gated.statements[1].qcCard;
  assert.equal(first.sentenceLabel, "Nothing raised");
  assert.match(first.shownReason, /The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025/);
  assert.equal(readerEvidenceSentence(first), first.shownReason);
  assert.equal(second.sentenceLabel, "Needs a look");
  assert.notEqual(second.sentenceState, "conflicts");
  assert.match(second.shownReason, /The later figure in the source is EUR 81 million as of 6 November 2025/);
});

test("a same-metric pair with no dates, or only a projection, stays a conflict", () => {
  function conflict(statement, source) {
    return applyExitGate({
      statement,
      displayVerdict: "conflict",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      readingNote: { bucket: "conflicts", text: "The two figures differ.", completion: "none" },
      shownReason: "The two figures differ.",
      sourceCorpus: source,
      readingFacts: [{ kind: "figure", status: "matched_disputed", surface: "EUR 81 million" }],
    });
  }
  const undated = conflict(
    "ARR is EUR 81 million.",
    "ARR is EUR 81 million. ARR is EUR 84 million.",
  );
  assert.equal(undated.sentenceLabel, "Conflicts with the source");
  const projected = conflict(
    "ARR is EUR 81 million.",
    "Date: 6 November 2025\nARR of EUR 81 million as of October 2025 to approximately EUR 195 million by 2030.",
  );
  assert.equal(projected.sentenceLabel, "Conflicts with the source");
});

test("a later deal stage is Needs a look with the judge's reason and status buttons", () => {
  const note = "The 15 April memo recommends EUR 158 million. The 28 May memo recommends completion and does not state the deal has closed. The sentence says the money has been invested.";
  const gated = applyExitGate({
    statement: "We have invested EUR 158 million for a 60% controlling stake.",
    displayVerdict: "conflict",
    sentenceState: "conflicts",
    statementVerdict: { state: "conflicts" },
    eventType: "new_investment",
    readingNote: { bucket: "conflicts", completion: "pending", text: note },
    shownReason: note,
    sourceCorpus: "We recommend an investment of EUR 158 million. We continue to recommend completion of the transaction.",
    readingFacts: [{ kind: "figure", status: "matched", surface: "EUR 158 million" }],
  }, { eventType: "new_investment" });
  assert.equal(gated.sentenceLabel, "Needs a look");
  assert.notEqual(gated.sentenceState, "conflicts");
  assert.equal(gated.statusDependent, true);
  assert.equal(gated.statusNeedsConfirm, true);
  assert.match(gated.shownReason, /recommends/);
  assert.doesNotMatch(gated.shownReason, /Confirm its status below/);
  assert.match(readerEvidenceSentence(gated), /recommends/);
  assert.equal(shownLabel(gated), "Needs a look");
});

test("a special topic does not gain status buttons", () => {
  const note = "The memo recommends the investment. The sentence says the money has been invested.";
  const gated = applyExitGate({
    statement: "We have invested EUR 158 million.",
    displayVerdict: "conflict",
    sentenceState: "conflicts",
    statementVerdict: { state: "conflicts" },
    eventType: "special_topic",
    readingNote: { bucket: "conflicts", completion: "pending", text: note },
    shownReason: note,
    sourceCorpus: "We recommend an investment of EUR 158 million.",
  }, { eventType: "special_topic" });
  assert.equal(gated.statusNeedsConfirm, false);
  assert.notEqual(gated.sentenceLabel, "Conflicts with the source");
});
