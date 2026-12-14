/**
 * B721. Kind is required on a new pair. The verifier keeps a pair only when
 * its last line is false, drops it when that line is true, and marks the
 * check not reviewed when the last line is anything else.
 * A judgement pair has no source line. Evidence colour does not read the pairs.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { combinedVerdict } from "../../lib/qc/combined-verdict.mjs";
import {
  CONSISTENCY_NAME_VERIFY_QUESTION,
  CONSISTENCY_VERIFY_QUESTION,
  bindConsistencyPairs,
  consistencyLines,
  runConsistencyReview,
  verifierVerdict,
  verifyUserPayload,
} from "../../lib/qc/consistency.mjs";
import { classifyCard } from "../../lib/qc/review-summary.mjs";

const LINES = consistencyLines(
  [
    { index: 0, text: "It was a strong quarter for the fund.", charStart: 42, charEnd: 78 },
    { index: 1, text: "NAV rose 8.4% in the quarter.", charStart: 79, charEnd: 108 },
    { index: 2, text: "It was a difficult quarter for the fund.", charStart: 109, charEnd: 148 },
  ],
  [{ text: "Calloway NAV up 12% in the third quarter", charStart: 0, charEnd: 41 }],
);

function colourOf(card) {
  const cls = classifyCard(card, {
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
  });
  const verdict = combinedVerdict({
    verdict: card.statementVerdict,
    editorialConcerns: card.editorialConcerns,
    complianceVerdict: card.complianceVerdict,
    complianceConcerns: card.complianceConcerns,
  });
  return { cardTone: cls.cardTone, evidence: cls.evidence, tone: verdict.tone, label: verdict.label };
}

function completeWith(findPairs, verdicts) {
  let verify = 0;
  return async (messages) => {
    const blob = (Array.isArray(messages) ? messages : []).map((row) => row?.content || "").join("\n");
    if (blob.includes("The last line of your answer must be only the word true")) {
      const answer = verdicts[verify] ?? verdicts[verdicts.length - 1];
      verify += 1;
      return answer;
    }
    return JSON.stringify({ pairs: findPairs });
  };
}

describe("B721 consistency verify", () => {
  test("the verifier question is the design D wording", () => {
    assert.match(CONSISTENCY_VERIFY_QUESTION, /The last line of your answer must be only the word true or only the word false/);
    assert.equal(CONSISTENCY_VERIFY_QUESTION.includes("\u2014"), false);
    assert.equal(CONSISTENCY_VERIFY_QUESTION.includes("\u2013"), false);
    assert.match(CONSISTENCY_NAME_VERIFY_QUESTION, /would a reader take these two names to refer to the same entity/);
    assert.equal(CONSISTENCY_NAME_VERIFY_QUESTION.includes("\u2014"), false);
    assert.equal(CONSISTENCY_NAME_VERIFY_QUESTION.includes("\u2013"), false);
    assert.equal(verifierVerdict("The lines name the same quarter.\nfalse"), "false");
    assert.equal(verifierVerdict("true"), "true");
    assert.equal(verifierVerdict("The lines differ.\nperhaps"), "");
  });

  test("a name pair asks the name question and is kept when the last line is true", async () => {
    const namePair = {
      leftId: "L1",
      rightId: "L3",
      leftQuote: "12%",
      rightQuote: "8.4%",
      note: "This says 12%; the other line says 8.4%.",
      kind: "fact",
      subject: "name",
    };
    const asked = verifyUserPayload(LINES, { ...namePair, subject: "name", leftId: "L1", rightId: "L3" });
    assert.match(asked, /same entity/);
    assert.equal(asked.includes("Can both lines be true"), false);
    const result = await runConsistencyReview({
      lines: LINES,
      complete: completeWith([namePair], ["A reader would take the two names as one company.\ntrue"]),
    });
    assert.equal(result.status, "reviewed");
    assert.equal(result.pairs.length, 1);
    assert.equal(result.pairs[0].subject, "name");
    assert.equal(result.verify.rows[0].question, "name");
    assert.equal(result.verify.rows[0].verdict, "true");
    assert.match(result.verify.rows[0].reason, /one company/);
    const dropped = await runConsistencyReview({
      lines: LINES,
      complete: completeWith([namePair], ["The two names are different companies.\nfalse"]),
    });
    assert.equal(dropped.pairs.length, 0);
    assert.equal(dropped.clean, true);
    assert.equal(dropped.dropped.some((row) => row.reason === "verifier_different_entities"), true);
    assert.match(dropped.verify.rows[0].reason, /different companies/);
  });

  test("a pair with no kind is dropped and logged", () => {
    const bound = bindConsistencyPairs({
      pairs: [{
        leftId: "L1",
        rightId: "L2",
        leftQuote: "12%",
        rightQuote: "a strong quarter",
        note: "This says 12%; the other line says a strong quarter.",
      }],
    }, LINES, {});
    assert.equal(bound.pairs.length, 0);
    assert.equal(bound.dropped[0].reason, "kind is missing");
    assert.equal(bound.status, "reviewed");
  });

  test("the verifier keeps a false pair and drops a true pair", async () => {
    const result = await runConsistencyReview({
      lines: LINES,
      complete: completeWith([
        {
          leftId: "L1",
          rightId: "L3",
          leftQuote: "12%",
          rightQuote: "8.4%",
          note: "This says 12%; the other line says 8.4%.",
          kind: "fact",
          sourceSupports: "",
        },
        {
          leftId: "L2",
          rightId: "L4",
          leftQuote: "a strong quarter",
          rightQuote: "a difficult quarter",
          note: "This says a strong quarter; the other line says a difficult quarter.",
          kind: "judgement",
          sourceSupports: "a strong quarter",
        },
      ], [
        "Same figure, two versions.\nfalse",
        "The lines name different aspects.\ntrue",
      ]),
    });
    assert.equal(result.status, "reviewed");
    assert.equal(result.clean, false);
    assert.equal(result.pairs.length, 1);
    assert.equal(result.pairs[0].kind, "fact");
    assert.equal(result.count, 1);
    assert.equal(result.judgementCount, 0);
    assert.equal(result.dropped.some((row) => row.reason === "verifier_both_true"), true);
  });

  test("a kept judgement pair has no source line", async () => {
    const result = await runConsistencyReview({
      lines: LINES,
      complete: completeWith([
        {
          leftId: "L2",
          rightId: "L4",
          leftQuote: "a strong quarter",
          rightQuote: "a difficult quarter",
          note: "This says a strong quarter; the other line says a difficult quarter.",
          kind: "judgement",
          sourceSupports: "a strong quarter",
        },
      ], ["Same subject and period.\nfalse"]),
    });
    assert.equal(result.status, "reviewed");
    assert.equal(result.pairs.length, 1);
    assert.equal(result.pairs[0].kind, "judgement");
    assert.equal(result.pairs[0].sourceSupports, undefined);
    assert.equal(result.judgementCount, 1);
    assert.equal(result.count, 0);
  });

  test("a malformed last line is not reviewed, shows nothing, and is not clean", async () => {
    const result = await runConsistencyReview({
      lines: LINES,
      complete: completeWith([
        {
          leftId: "L2",
          rightId: "L4",
          leftQuote: "a strong quarter",
          rightQuote: "a difficult quarter",
          note: "This says a strong quarter; the other line says a difficult quarter.",
          kind: "judgement",
        },
      ], ["I cannot tell.\nmaybe"]),
    });
    assert.equal(result.status, "not_reviewed");
    assert.equal(result.reason, "verifier_malformed");
    assert.deepEqual(result.pairs, []);
    assert.equal(result.count, null);
    assert.equal(result.clean, false);
  });

  test("evidence colour and label are identical with and without consistency output", () => {
    const card = {
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      editorialVerdict: "clean",
      editorialConcerns: [],
      complianceVerdict: "clean",
      complianceConcerns: [],
    };
    const withOutput = {
      ...card,
      consistencyMarkers: [{ id: "c1", kind: "judgement", note: "This says a strong quarter; the other line says a difficult quarter." }],
    };
    assert.deepEqual(colourOf(card), colourOf(withOutput));
    assert.equal(colourOf(card).tone, "red");
  });
});
