/**
 * B707. A post-judge check compares a sentence figure only with figures
 * inside the passage the judge cited. A supported sentence is not turned red.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { applyMultiSourceFigures } from "../../lib/qc/b602-card-rules.mjs";
import { percentageChangeFault, reasonForRaisedCard } from "../../lib/qc/card-truth.mjs";
import { laterDatedFigure } from "../../lib/qc/dated-figure.mjs";
import { decisionLooksStatedAsMade, decisionStatedAsMade } from "../../lib/qc/decision-as-made.mjs";
import { applyExitGate } from "../../lib/qc/exit-gate.mjs";
import { settleApproximationNote } from "../../lib/qc/figure-approximation.mjs";
import { findGrowthPeriodNotes } from "../../lib/qc/growth-period-check.mjs";
import { groundNotesAndFixes, sourceSettledSwap } from "../../lib/qc/note-grounding.mjs";
import { findRangeStyleNotes } from "../../lib/qc/range-style-check.mjs";
import { applyReadingContract } from "../../lib/qc/reading-contract.mjs";
import { sameSourceDisagreement } from "../../lib/qc/same-source-figures.mjs";
import { tableFigureVerdict } from "../../lib/qc/table-figure-note.mjs";

const CALLOWAY = "Calloway Infrastructure Partners III's net asset value rose 12% over the third quarter of 2026, from EUR 380 million to EUR 412 million.";
const CALLOWAY_PASSAGE = "The Fund's net asset value was EUR 412 million at 30 September 2026, compared with EUR 380 million at 30 June 2026.";
const NONE = { bucket: "none", text: "The source supports the sentence." };

describe("B707 percentage arithmetic", () => {
  test("a margin percent is not paired with a revenue from and to outside the cited passage", () => {
    const sentence = "Margins rose 4% and revenue grew from USD 10 million to USD 11 million.";
    assert.equal(percentageChangeFault(sentence, "Margins were 4%."), null);
    assert.equal(percentageChangeFault(sentence), null);
  });

  test("12% from 380 to 412 stays a rise of 8.4% when both figures are in the cited passage", () => {
    const fault = percentageChangeFault(CALLOWAY, CALLOWAY_PASSAGE);
    assert.ok(fault);
    assert.match(fault.reason, /EUR 380 million to EUR 412 million is a rise of 8\.4%, not 12%/);
    assert.match(fault.proposedChange, /8\.4%/);
    const gated = applyExitGate({
      statement: CALLOWAY,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: NONE,
      shownReason: NONE.text,
      primaryExcerptText: CALLOWAY_PASSAGE,
    });
    assert.equal(gated.combinedVerdict.tone, "red");
    assert.match(gated.shownReason, /8\.4%, not 12%/);
  });

  test("a real 8.4% from 100 to 108.4 does not fire, and a wrong 4% on the same pair does", () => {
    const passage = "Revenue was USD 100 million and is now USD 108.4 million.";
    const right = "Revenue rose from USD 100 million to USD 108.4 million, a rise of 8.4%.";
    assert.equal(percentageChangeFault(right, passage), null);
    const wrong = "Revenue rose 4% from USD 100 million to USD 108.4 million.";
    const fault = percentageChangeFault(wrong, passage);
    assert.ok(fault);
    assert.match(fault.reason, /8\.4%, not 4%/);
  });
});

describe("B707 same-source money", () => {
  const statement = "USD 10 million year-end revenue was recorded.";
  const source = "USD 10 million year-end revenue was recorded.\nUSD 2 million year-end bonus was paid.";

  test("year-end does not pair a bonus that the cited passage does not contain", () => {
    assert.equal(sameSourceDisagreement(statement, source, "USD 10 million year-end revenue was recorded."), null);
  });

  test("two year-end revenue figures inside the cited passage still fire", () => {
    const passage = "USD 10 million year-end revenue was recorded. USD 12 million year-end revenue was recorded.";
    const hit = sameSourceDisagreement(
      statement,
      passage.replace(". ", ".\n"),
      passage,
    );
    assert.ok(hit);
    assert.match(hit.prose, /year-end/);
  });
});

describe("B707 billion figures", () => {
  const sources = [
    { name: "Quarterly report", text: "Commitments are EUR 1.25 billion." },
    { name: "Canteen memo", text: "The canteen budget is EUR 0.4 billion." },
  ];

  test("a supported sentence is not turned into a conflict", () => {
    const card = applyMultiSourceFigures({
      statement: "The fund is EUR 1.3 billion.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: NONE,
      shownReason: NONE.text,
      proposalSources: sources,
    });
    assert.notEqual(card.sentenceState, "conflicts");
    assert.equal(card.askGoverningSource, true);
  });

  test("with no judge bucket, disagreeing documents still ask and conflict", () => {
    const card = applyMultiSourceFigures({
      statement: "The fund is EUR 1.3 billion.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The sources disagree.",
      proposalSources: sources,
    });
    assert.equal(card.sentenceState, "conflicts");
    assert.equal(card.askGoverningSource, true);
  });
});

describe("B707 table rows", () => {
  const source = "Headcount | 12% | 2024";

  test("a headcount row that the judge did not cite does not amber the sentence", () => {
    assert.equal(tableFigureVerdict(
      "Revenue rose 12% in 2024.",
      source,
      NONE,
      "Revenue rose in the year.",
    ), null);
  });

  test("a table row the judge cited still asks for a look", () => {
    const hit = tableFigureVerdict(
      "Headcount was 12% in 2024.",
      source,
      NONE,
      source,
    );
    assert.equal(hit?.state, "note_withheld");
    assert.match(hit?.prose || "", /table/);
  });
});

describe("B707 figure promotion", () => {
  test("20 and 2019 are not promoted when they are not both in the cited passage", () => {
    const gated = applyExitGate({
      statement: "The fund holds more than 20 stores.",
      sentenceState: "note_withheld",
      statementVerdict: { state: "note_withheld" },
      shownReason: "The source gives more than 20 stores and the sentence says 2019.",
    });
    assert.notEqual(gated.sentenceState, "conflicts");
  });

  test("two figures in the cited passage on an amber card with no judge bucket still go red", () => {
    const gated = applyExitGate({
      statement: "The fund holds 20 stores.",
      sentenceState: "note_withheld",
      statementVerdict: { state: "note_withheld" },
      shownReason: "The source gives 12 stores vs 20.",
      primaryExcerptText: "The fund holds 12 stores, not 20.",
    });
    assert.equal(gated.sentenceState, "conflicts");
  });

  test("a judge who found no problem is not promoted to red", () => {
    const gated = applyExitGate({
      statement: "The fund holds 20 stores.",
      sentenceState: "note_withheld",
      statementVerdict: { state: "note_withheld" },
      readingNote: NONE,
      shownReason: "The source gives 12 stores vs 20.",
      primaryExcerptText: "The fund holds 12 stores, not 20.",
    });
    assert.notEqual(gated.setBy?.branch, "figureDiff");
  });
});

describe("B707 bands and hedges", () => {
  test("60% of target outside the cited passage does not support a line", () => {
    const settled = settleApproximationNote({
      statement: "The company more than doubled revenue this year.",
      sourceText: "The company reported revenue of 60% of target.",
      citedPassage: "The company discussed the year.",
      note: NONE,
    });
    assert.equal(settled.addedLine, undefined);
    assert.equal(settled.bucket, "none");
  });

  test("a percent inside the cited passage can still fail a band", () => {
    const settled = settleApproximationNote({
      statement: "The company more than doubled revenue this year.",
      sourceText: "Revenue grew 40% this year.",
      citedPassage: "Revenue grew 40% this year.",
      note: NONE,
    });
    assert.match(settled.addedLine || "", /40%/);
    assert.equal(settled.bucket, "none");
  });

  test("100 contractors outside the cited passage do not support a line", () => {
    const settled = settleApproximationNote({
      statement: "The firm employs more than 175 people.",
      sourceText: "The firm employs 100 contractors in the warehouse.",
      citedPassage: "The board met on Tuesday.",
      note: NONE,
    });
    assert.equal(settled.addedLine, undefined);
  });

  test("100 people inside the cited passage can still fail the hedge", () => {
    const settled = settleApproximationNote({
      statement: "The firm employs more than 175 people.",
      sourceText: "The firm employs 100 people.",
      citedPassage: "The firm employs 100 people.",
      note: NONE,
    });
    assert.match(settled.addedLine || "", /100/);
  });
});

describe("B707 dated figures", () => {
  const source = "Store revenue was EUR 10 million as of January 2024. Product revenue was EUR 40 million as of June 2026.";

  test("product revenue outside the cited passage is not paired with store revenue", () => {
    assert.equal(laterDatedFigure(
      "Store revenue was EUR 10 million.",
      source,
      "Store revenue was EUR 10 million as of January 2024.",
    ), null);
  });

  test("two dated readings of store revenue inside the cited passage still fire", () => {
    const passage = "Store revenue was EUR 10 million as of January 2024. Store revenue was EUR 40 million as of June 2026.";
    const hit = laterDatedFigure("Store revenue was EUR 10 million.", passage, passage);
    assert.ok(hit);
    assert.match(hit.laterSurface, /40 million/);
  });

  test("a figure the judge named can clear the card even when the cited passage lacks it", () => {
    const statement = "We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.";
    const passage = "ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold. This represents 19% CAGR, reflecting a measured deceleration from the recent 27% pace as the Company scales.";
    const reason = "The memo gives two different starting ARR figures: Section 2 states ARR of EUR 84 million as of October 2025, while Section 4 states ARR growth from EUR 81 million today. The sentence uses the EUR 81 million figure; check which is final.";
    const source = [
      "Date: 6 November 2025",
      "CloudPivot generates annual recurring revenue (ARR) of EUR 84 million as of October 2025, up from EUR 52 million two years prior.",
      "ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold.",
    ].join("\n");
    const gated = applyExitGate({
      statement,
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      readingNote: { bucket: "conflicts", text: reason, completion: "none" },
      shownReason: reason,
      primaryExcerptText: passage,
      sourceCorpus: source,
      readingFacts: [{ kind: "figure", status: "matched_disputed", surface: "EUR 81 million" }],
    });
    assert.equal(gated.sentenceState, "nothing_raised");
    assert.match(gated.shownReason, /The sentence uses the later figure in the source, EUR 81 million as of 6 November 2025/);
  });

  test("an earlier figure that is only elsewhere in the source does not clear the card", () => {
    const statement = "We project ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold, representing 19% CAGR.";
    const passage = "ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold. This represents 19% CAGR.";
    const reason = "The sentence and the source disagree on the starting ARR.";
    const source = [
      "Date: 6 November 2025",
      "ARR of EUR 84 million as of October 2025.",
      "ARR growth from EUR 81 million today to approximately EUR 195 million over a five-year hold.",
    ].join("\n");
    const gated = applyExitGate({
      statement,
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      readingNote: { bucket: "conflicts", text: reason, completion: "none" },
      shownReason: reason,
      primaryExcerptText: passage,
      sourceCorpus: source,
      readingFacts: [{ kind: "figure", status: "matched_disputed", surface: "EUR 81 million" }],
    });
    assert.equal(gated.sentenceState, "conflicts");
    assert.doesNotMatch(gated.shownReason, /later figure/);
  });

  test("a check that adds a problem cannot use a figure named only in the judge reason", () => {
    const sentence = "Margins rose 4% and revenue grew from USD 10 million to USD 11 million.";
    assert.equal(percentageChangeFault(sentence, "Margins were 4%."), null);
    const gated = applyExitGate({
      statement: sentence,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "Revenue grew from USD 10 million to USD 11 million, which is not 4%." },
      shownReason: "The source supports the sentence.",
      primaryExcerptText: "Margins were 4%.",
      sourceCorpus: "Revenue grew from USD 10 million to USD 11 million.",
    });
    assert.notEqual(gated.sentenceState, "conflicts");
    assert.notEqual(gated.combinedVerdict?.tone, "red");
  });
});

describe("B707 figure correction", () => {
  test("a canteen figure in the reason is not proposed when it is absent from the cited passage", () => {
    const gated = applyExitGate({
      statement: "Revenue was EUR 10 million.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      readingNote: { bucket: "conflicts", text: "The source says EUR 4 million for the canteen, while revenue was EUR 10 million." },
      shownReason: "The source says EUR 4 million for the canteen, while revenue was EUR 10 million.",
      primaryExcerptText: "Revenue was EUR 10 million.",
      readingFacts: [{ kind: "figure", surface: "EUR 10 million", status: "matched_disputed" }],
    });
    const proposed = gated.conflictProposal?.proposedChange || "";
    assert.doesNotMatch(proposed, /EUR 4 million/);
  });

  test("a figure in the cited passage can still be proposed", () => {
    const gated = applyExitGate({
      statement: "Revenue was EUR 10 million.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      readingNote: { bucket: "conflicts", text: "The source says EUR 12 million." },
      shownReason: "The source says EUR 12 million.",
      primaryExcerptText: "Revenue was EUR 12 million.",
      readingFacts: [{ kind: "figure", surface: "EUR 10 million", status: "matched_disputed" }],
    });
    const proposed = `${gated.conflictProposal?.proposedChange || ""} ${gated.suggestedImprovement || ""}`;
    assert.match(proposed, /12 million/);
    assert.doesNotMatch(proposed, /4 million/);
  });
});

describe("B707 dropped net or gross", () => {
  test("net on another fund is not used when the cited passage does not say it of this figure", () => {
    const reason = reasonForRaisedCard({
      statement: "The IRR was 18%.",
      combinedVerdict: { tone: "amber", label: "Needs a look" },
      sentenceLabel: "Needs a look",
      shownReason: "The source supports the sentence.",
      primaryExcerptText: "Gross IRR was 12% here.",
      sourceCorpus: "Net IRR was 18% in the other fund. Gross IRR was 12% here.",
    });
    assert.doesNotMatch(reason, /net IRR of 18%/);
  });

  test("net beside the same figure in the cited passage is still named", () => {
    const reason = reasonForRaisedCard({
      statement: "The IRR was 18%.",
      combinedVerdict: { tone: "amber", label: "Needs a look" },
      sentenceLabel: "Needs a look",
      shownReason: "The source supports the sentence.",
      primaryExcerptText: "Net IRR was 18%.",
    });
    assert.match(reason, /net IRR of 18%/);
  });
});

describe("B707 notes removed or left", () => {
  test("the growth-period note does not fire", () => {
    assert.equal(findGrowthPeriodNotes("The fund's revenue share is 12%.").length, 0);
  });

  test("the range note does not fire", () => {
    assert.equal(findRangeStyleNotes("Revenue advanced 12 to 15 percent.").length, 0);
    assert.equal(findRangeStyleNotes("Revenue rose from 12 to 15 percent.").length, 0);
  });
});

describe("B707 number swap", () => {
  const statement = "The firm opened three shops in Leeds after the review.";
  const shops = "The firm opened two shops in Leeds before the review.";

  test("two outside the cited passage is not offered", () => {
    assert.equal(sourceSettledSwap(statement, "The board met on Tuesday."), null);
    assert.equal(sourceSettledSwap("Three directors joined the board.", shops), null);
  });

  test("two inside the cited passage is still offered", () => {
    const swap = sourceSettledSwap(statement, shops);
    assert.equal(swap?.instruction, "Change 'three' to 'two'.");
  });
});

describe("B707 removed meaning checks", () => {
  test("a public sentence that contains IRR does not replace the judge", () => {
    const settled = settleApproximationNote({
      statement: "The IRR committee met on Tuesday.",
      sourceText: "Net IRR was 18%.",
      citedPassage: "The sale completed.",
      note: NONE,
      visibility: "public",
      sources: [
        { publicationState: "restricted", text: "Net IRR was 18%." },
        { publicationState: "published_external", text: "The sale completed." },
      ],
    });
    assert.equal(settled.bucket, "none");
    assert.doesNotMatch(settled.text, /restricted/);
  });

  test("a lease the source does not recommend as this step does not become Needs a look", () => {
    const card = applyReadingContract({
      statement: "The firm committed to the lease.",
      primaryExcerpt: "The committee recommends the sale of the warehouse.",
    }, {
      facts: [],
      note: NONE,
      sourceText: "The committee recommends the sale of the warehouse.",
    });
    assert.notEqual(card.displayedEvidenceProse, "The source recommends this transaction; confirm the decision was taken.");
    assert.equal(decisionStatedAsMade(
      "The firm committed to the lease.",
      "The committee recommends the sale of the warehouse.",
    ), false);
    assert.equal(decisionLooksStatedAsMade(
      "The firm committed to the lease.",
      "The committee recommends the sale of the warehouse.",
    ), true);
    assert.notEqual(card.statementVerdict.state, "note_withheld");
  });
});

describe("B712 consent stopgap removed", () => {
  test("a chief executive phrase no longer drops a consent note", () => {
    const sentence = "Ann Lee, the chief executive, approved the plan.";
    const out = groundNotesAndFixes({
      statement: sentence,
      sentenceState: "nothing_raised",
      complianceVerdict: "soft_concern",
      complianceConcerns: [{
        concernCode: "named_individual_attribution_in_public_content",
        note: "Confirm consent has been obtained before naming Ann Lee.",
      }],
      editorialConcerns: [],
      houseStyleConcerns: [],
    }, { draftText: sentence, sourceText: "Ann Lee met the chief executive." });
    assert.equal(out.card.complianceConcerns.length, 1);
  });
});
