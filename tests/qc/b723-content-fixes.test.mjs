/**
 * B723. Headline percent, day-month dates, parallel comma lists,
 * the reviewer's note fallback, and a second consistency find.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { buildFacts } from "../../lib/qc/reading-contract.mjs";
import { elementFound, extractElements } from "../../lib/qc/b394-elements.mjs";
import { acceptedPercentSurface, percentageChangeFault } from "../../lib/qc/card-truth.mjs";
import {
  applyConsistencyToNote,
  consistencyFallbackNote,
  consistencyFindingsText,
  runConsistencyReview,
  consistencyLines,
} from "../../lib/qc/consistency.mjs";
import { applyConventionNotesToCard } from "../../lib/qc/convention-scan.mjs";
import { applyExitGate } from "../../lib/qc/exit-gate.mjs";
import { applyListCommas, scanListCommas } from "../../lib/qc/list-comma-scan.mjs";
import { statementVerdict } from "../../lib/qc/statement-verdict.mjs";

const PASSAGE = "The Fund's net asset value was EUR 412 million at 30 September 2026, compared with EUR 380 million at 30 June 2026.";
const SOURCE = `${PASSAGE} Net IRR since inception was 11.6% at 30 September 2026.`;
const HEADLINE = "Calloway NAV up 12% in the third quarter";
const BODY_WRONG = "NAV rose 12% in the quarter, from EUR 380 million at 30 June to EUR 412 million at 30 September.";
const BODY_RIGHT = "NAV rose 8.4% in the quarter, from EUR 380 million at 30 June to EUR 412 million at 30 September.";
const NONE = { bucket: "none", text: "The source gives the two NAV figures, in line with the sentence." };

function percentOf(statement) {
  return extractElements(statement).find((row) => row.kind === "figure" && row.unit === "percent");
}

describe("B723 headline percent", () => {
  test("a bare 12% uses the dated pair in the cited passage", () => {
    const fault = percentageChangeFault(HEADLINE, PASSAGE);
    assert.ok(fault);
    assert.match(fault.reason, /a rise of 8\.4%, not 12%/);
    assert.match(fault.proposedChange, /8\.4%/);
    const gated = applyExitGate({
      statement: HEADLINE,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "wording", text: "The source gives about 8.4%, not 12%." },
      shownReason: "The source gives about 8.4%, not 12%.",
      primaryExcerptText: PASSAGE,
      sourceCorpus: SOURCE,
      readingFacts: [{ kind: "figure", surface: "12%", status: "matched" }],
    });
    assert.equal(gated.sentenceState, "conflicts");
    assert.equal(gated.combinedVerdict.tone, "red");
    assert.match(gated.shownReason, /a rise of 8\.4%, not 12%/);
  });

  test("the body sentence that states 12% from 380 to 412 stays red", () => {
    const fault = percentageChangeFault(BODY_WRONG, PASSAGE);
    assert.ok(fault);
    assert.match(fault.reason, /a rise of 8\.4%, not 12%/);
    const gated = applyExitGate({
      statement: BODY_WRONG,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: NONE,
      shownReason: NONE.text,
      primaryExcerptText: PASSAGE,
    });
    assert.equal(gated.combinedVerdict.tone, "red");
    assert.match(gated.shownReason, /8\.4%, not 12%/);
  });

  test("12% is not found against 11.6%", () => {
    const figure = percentOf("Net IRR stood at 12%.");
    assert.equal(elementFound(figure, "Net IRR since inception was 11.6% at 30 September 2026."), false);
    assert.equal(elementFound(figure, "Net IRR stood at 12%."), true);
    assert.equal(elementFound(percentOf("Margins were 8.4%."), "Margins were 8.4%."), true);
  });
});

describe("B723 dates and an accepted percent", () => {
  test("30 June without a year is one date and matches the source year", () => {
    const facts = buildFacts({ statement: BODY_RIGHT, sourceText: SOURCE });
    const dates = facts.filter((fact) => fact.kind === "date").map((fact) => fact.surface);
    assert.deepEqual(dates, ["30 June", "30 September"]);
    assert.equal(facts.some((fact) => fact.surface === "30"), false);
    assert.equal(facts.find((fact) => fact.surface === "30 June").status, "matched");
    assert.equal(facts.find((fact) => fact.surface === "30 September").status, "matched");
  });

  test("a percent the arithmetic check accepts is not 'not in the source'", () => {
    assert.equal(acceptedPercentSurface(BODY_RIGHT, PASSAGE), "8.4%");
    assert.equal(percentageChangeFault(BODY_RIGHT, PASSAGE), null);
    const facts = buildFacts({ statement: BODY_RIGHT, sourceText: SOURCE });
    assert.equal(facts.find((fact) => fact.surface === "8.4%").status, "not_found");
    const verdict = statementVerdict({
      facts,
      note: NONE,
      entries: [],
      statement: BODY_RIGHT,
      acceptedSurfaces: ["8.4%"],
    });
    assert.equal(verdict.state, "nothing_raised");
    const gated = applyExitGate({
      statement: BODY_RIGHT,
      sentenceState: "not_in_source",
      statementVerdict: { state: "not_in_source" },
      readingNote: NONE,
      shownReason: `${NONE.text} Not found in the source: 8.4%.`,
      primaryExcerptText: PASSAGE,
      sourceCorpus: SOURCE,
      displayVerdict: "supported_full",
      readingFacts: facts,
      unmatchedElements: [{ kind: "figure", surface: "8.4%" }, { kind: "name", surface: "Ostlund Grid" }],
    });
    assert.equal((gated.unmatchedElements || []).some((el) => el.surface === "8.4%"), false);
    assert.match(gated.shownReason || "", /Ostlund Grid/);
    assert.notEqual(gated.sentenceState, "not_in_source");
    assert.notEqual(gated.combinedVerdict.tone, "red");
    assert.doesNotMatch(gated.shownReason || "", /not in the source/i);
    assert.equal(gated.readingFacts.find((fact) => fact.surface === "8.4%").status, "matched");
  });
});

describe("B723 comma scan", () => {
  test("a two-name apposition is quiet and a real three-item list still notes", () => {
    assert.equal(scanListCommas({
      statement: "The fund completed two new investments, Haldor Wind and Brennmoor Fibre.",
    }).length, 0);
    const real = scanListCommas({ statement: "The fund owns ships, trains and planes." });
    assert.equal(real.length, 1);
    assert.equal(real[0].concernCode, "oxford_comma");
    assert.match(real[0].note, /ships, trains, and planes/);
    assert.equal(real[0].proposedReplacement, "ships, trains, and planes");
    assert.equal(applyListCommas("The fund owns ships, trains and planes."), "The fund owns ships, trains, and planes.");
    const advisers = scanListCommas({
      statement: "The deal team included legal, tax and operations advisers.",
    });
    assert.equal(advisers.length, 1);
    const card = applyConventionNotesToCard({
      statement: "The fund owns ships, trains and planes.",
      houseStyleConcerns: real,
    }, {});
    const note = card.houseStyleConcerns.find((row) => row.concernCode === "oxford_comma");
    assert.equal(/needs judgement/i.test(note.note || note.message || ""), false);
  });
});

describe("B723 reviewer's note fallback", () => {
  test("a withheld note lists each pair and the counts, and the findings drop the banned phrase", () => {
    const pairs = [
      { kind: "fact", leftName: "the headline", rightName: "S3", leftQuote: "12%", rightQuote: "8.4%", id: "c1", note: "12% against 8.4%." },
      { kind: "fact", leftName: "S4", rightName: "S5", leftQuote: "Haldor Wind", rightQuote: "Haldor Energy", id: "c2", note: "Two names." },
      { kind: "fact", leftName: "S3", rightName: "S9", leftQuote: "EUR 412 million", rightQuote: "EUR 421 million", id: "c3", note: "Two NAV figures.", sourceSupports: "EUR 412 million" },
      { kind: "judgement", leftName: "S2", rightName: "S10", leftQuote: "a strong quarter", rightQuote: "a difficult quarter", id: "c4", note: "Two characterisations." },
    ];
    const shown = applyConsistencyToNote({
      writerFeedback: null,
      writerFeedbackStatus: "withheld",
    }, pairs);
    assert.equal(shown.writerFeedbackStatus, "shown");
    assert.match(shown.writerFeedback, /Consistency: the headline and S3 \('12%' and '8\.4%'\)/);
    assert.match(shown.writerFeedback, /Consistency: S4 and S5 \('Haldor Wind' and 'Haldor Energy'\)/);
    assert.match(shown.writerFeedback, /Consistency: S3 and S9 \('EUR 412 million' and 'EUR 421 million'\)/);
    assert.match(shown.writerFeedback, /Mixed message: S2 and S10 \('a strong quarter' and 'a difficult quarter'\)/);
    assert.equal(/consistency issue/.test(shown.writerFeedback), false);
    assert.equal(/There are 3 inconsistencies in the draft/.test(shown.writerFeedback), false);
    assert.equal(/There is 1 mixed message in the draft/.test(shown.writerFeedback), false);
    assert.equal(/the source supports/i.test(shown.writerFeedback), false);
    assert.equal(/the source supports/i.test(consistencyFindingsText(pairs)), false);
    assert.equal(consistencyFallbackNote([]), "");
  });
});

describe("B723 consistency recall", () => {
  const lines = consistencyLines(
    [
      { index: 0, text: "NAV rose 8.4% in the quarter.", charStart: 40, charEnd: 70 },
      { index: 1, text: "Haldor Energy operates in Denmark.", charStart: 71, charEnd: 104 },
    ],
    [{ text: "Calloway NAV up 12%", charStart: 0, charEnd: 20 }],
  );

  test("two find calls are unioned by line pair and each unique pair is verified once", async () => {
    const first = {
      leftId: "L1",
      rightId: "L2",
      leftQuote: "12%",
      rightQuote: "8.4%",
      note: "This says 12%; the other line says 8.4%.",
      kind: "fact",
    };
    const secondOnly = {
      leftId: "L2",
      rightId: "L3",
      leftQuote: "8.4%",
      rightQuote: "Haldor Energy",
      note: "This says 8.4%; the other line says Haldor Energy.",
      kind: "fact",
    };
    let finds = 0;
    let verifies = 0;
    const result = await runConsistencyReview({
      lines,
      complete: async (messages) => {
        const blob = (Array.isArray(messages) ? messages : []).map((row) => row?.content || "").join("\n");
        if (blob.includes("The last line of your answer must be only the word true")) {
          verifies += 1;
          return "The two lines cannot both be true.\nfalse";
        }
        finds += 1;
        const pairs = finds === 1 ? [first] : [first, secondOnly];
        return JSON.stringify({ pairs });
      },
    });
    assert.equal(finds, 2);
    assert.equal(result.findCalls, 2);
    assert.equal(result.addedCostUsd, 0);
    assert.equal(result.status, "reviewed");
    assert.equal(result.pairs.length, 2);
    assert.equal(verifies, 2);
    assert.equal(result.pairs[0].leftId, "L1");
    assert.equal(result.pairs[1].leftId, "L2");
    assert.equal(result.dropped.some((row) => row.reason === "same_line_pair"), false);
    assert.equal(result.dropped.some((row) => row.leftId === "L1" && row.rightId === "L2"), false);
  });
});
