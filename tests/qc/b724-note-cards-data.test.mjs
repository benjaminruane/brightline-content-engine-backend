/**
 * B724. The note may state what the cards state. Reading labels follow the
 * card. Dropped pairs are only pairs that were dropped. Pair notes use
 * S numbers. A named period is not a growth_period word list.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "vitest";
import { unsupportedNoteClaim } from "../../lib/qc/craft-note-ban.mjs";
import { bindConsistencyPairs, noteWithPublicNames } from "../../lib/qc/consistency.mjs";
import { alignReadingSentences, applyExitGate } from "../../lib/qc/exit-gate.mjs";
import { readinessReasonLine } from "../../lib/qc/review-summary.mjs";

const PASSAGE = "The Fund's net asset value was EUR 412 million at 30 September 2026, compared with EUR 380 million at 30 June 2026.";
const HEADLINE = "Calloway NAV up 12% in the third quarter";

const conflictCard = {
  statement: HEADLINE,
  combinedVerdict: { state: "conflicts", label: "Conflicts with the source", tier: "demands" },
  shownReason: "380 million to 412 million is a rise of 8.4%, not 12%.",
};

describe("B724 reviewer's note principle", () => {
  test("a support phrase the cards already state is kept", () => {
    const text = "The source supports 8.4% and Haldor Wind.";
    const reason = unsupportedNoteClaim(text, {
      cards: [conflictCard],
      pairs: [{ leftQuote: "Haldor Wind", rightQuote: "Haldor Energy", sourceSupports: "Haldor Wind", note: "The source supports Haldor Wind." }],
    });
    assert.equal(reason, null);
  });

  test("a support phrase is kept when the figure is stated, even if other words are not", () => {
    const reason = unsupportedNoteClaim("The source supports 8.4%, so the headline should follow.", {
      cards: [conflictCard],
      pairs: [],
    });
    assert.equal(reason, null);
  });

  test("a support phrase the cards do not state is refused", () => {
    const reason = unsupportedNoteClaim("The evidence check passed.", {
      cards: [conflictCard],
      pairs: [],
    });
    assert.equal(reason, "the evidence check passed");
  });
});

describe("B724 reading labels", () => {
  test("the reading sentence copies the card label and tier", () => {
    const reading = alignReadingSentences(
      { sentences: [{ sentenceLabel: "Nothing raised", tier: "quiet" }] },
      [{ qcCard: conflictCard }],
    );
    assert.equal(reading.sentences[0].sentenceLabel, "Conflicts with the source");
    assert.equal(reading.sentences[0].tier, "demands");
  });
});

describe("B724 consistency data", () => {
  const lines = [
    { id: "L1", name: "Headline", text: "Calloway NAV up 12% in the third quarter", statementIndex: null, dropped: true },
    { id: "L2", text: "NAV rose 8.4% in the quarter.", statementIndex: 0, dropped: false },
  ];

  test("a duplicate of a kept pair is not listed as dropped", () => {
    const pair = {
      leftId: "L1",
      rightId: "L2",
      leftQuote: "12%",
      rightQuote: "8.4%",
      note: "L1 says 12% and L2 says 8.4%.",
      kind: "fact",
      subject: "",
    };
    const bound = bindConsistencyPairs({ pairs: [pair, pair] }, lines);
    assert.equal(bound.pairs.length, 1);
    assert.equal(bound.dropped.some((row) => row.reason === "same_line_pair"), false);
    assert.equal(bound.dropped.length, 0);
  });

  test("pair notes name the headline and S numbers", () => {
    const note = noteWithPublicNames("L1 says 12% and L2 says 8.4%.", lines);
    assert.match(note, /the headline/);
    assert.match(note, /S1/);
    assert.equal(/\bL\d+\b/.test(note), false);
  });
});

describe("B724 percent change on the card", () => {
  test("a wrong percent proposes the change and keeps the cited line", () => {
    const gated = applyExitGate({
      statement: HEADLINE,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      shownReason: "Nothing raised",
      primaryExcerptText: PASSAGE,
      sourceCorpus: PASSAGE,
    });
    assert.equal(gated.conflictProposal.proposedChange, "Change '12%' to '8.4%'.");
    assert.equal(gated.evidenceProposal.proposedChange, "Change '12%' to '8.4%'.");
    assert.equal(gated.conflictProposal.quotedPassage, PASSAGE);
  });
});

describe("B724 growth period", () => {
  test("the reviewer is told a named period is not a note, with no word list", () => {
    const prompt = readFileSync(new URL("../../lib/qc/editorial-compliance-reviewer.mjs", import.meta.url), "utf8");
    assert.match(prompt, /Calloway NAV up 12% in the third quarter/);
    assert.match(prompt, /You decide whether the sentence names its period/);
    assert.equal(prompt.includes("PERIOD_WORDS"), false);
    assert.equal(prompt.includes("quarter|year|month"), false);
  });
});

describe("B724 assessment wording", () => {
  test("names and dates are counted with figures as facts", () => {
    assert.equal(readinessReasonLine({ quickFigure: 3, quickNamed: 0 }), "3 figures to correct.");
    assert.equal(readinessReasonLine({ quickFigure: 3, quickNamed: 1 }), "3 facts to correct.");
  });
});
