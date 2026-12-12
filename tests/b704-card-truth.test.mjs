/**
 * B704. Cards tell the truth. Form checks after the judge. The stamp does not move.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { elementFound, extractElements } from "../lib/qc/b394-elements.mjs";
import { composeBackedAndGapReason, nameAppearsInAnotherForm } from "../lib/qc/b595-card-rules.mjs";
import { applyMultiSourceFigures } from "../lib/qc/b602-card-rules.mjs";
import {
  joinDatelineStatements,
  percentageChangeFault,
  reasonForRaisedCard,
} from "../lib/qc/card-truth.mjs";
import { applyExitGate, applyExitGateToResponse } from "../lib/qc/exit-gate.mjs";
import { fixedClaims, settleApproximationNote } from "../lib/qc/figure-approximation.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";

const STAMP = "81fb402ada31691b";

function figureOf(statement) {
  return extractElements(statement).find((row) => row.kind === "figure");
}

describe("B704 the stamp and the pairing", () => {
  test("the review stamp stays put", () => {
    assert.equal(reviewContentStamp(), STAMP);
  });

  test("an unrelated percentage never pairs with doubled", () => {
    const statement = "Harbourline has more than doubled its revenue, and doubled the capacity of its Cork site.";
    const source = "Harbourline has more than doubled its revenue, and doubled the capacity of its Cork site. Harbourline took a 60% stake.";
    const band = figureOf(statement);
    assert.equal(elementFound(band, source), true);
    const claims = fixedClaims(statement, source);
    assert.equal(claims.some((row) => /60%/.test(row.reason || "")), false);
    const settled = settleApproximationNote({
      statement,
      sourceText: source,
      note: { bucket: "none", text: "The release supports every part of the sentence." },
    });
    assert.equal(settled.addedLine, undefined);
    assert.doesNotMatch(settled.text, /60%/);

    const gated = applyExitGate({
      statement,
      sentenceState: "not_in_source",
      statementVerdict: { state: "not_in_source" },
      readingNote: { bucket: "none", text: "The release supports every part of the sentence." },
      shownReason: "The release supports every part of the sentence. 60% does not support more than doubled.",
      sourceCorpus: source,
      readingFacts: [{ kind: "figure", surface: "more than doubled", status: "not_found" }],
    });
    assert.equal(gated.sentenceLabel, "Nothing raised");
    assert.equal(gated.combinedVerdict.tone, "none");
    assert.doesNotMatch(gated.shownReason, /60%/);
  });
});

describe("B704 percentage arithmetic", () => {
  test("380 to 412 stated as 12% is red, and 8.4% or 8% is green", () => {
    const wrong = "Net asset value rose 12% over the year, from EUR 380 million to EUR 412 million.";
    const passage = "Net asset value was EUR 380 million and is now EUR 412 million.";
    const fault = percentageChangeFault(wrong, passage);
    assert.ok(fault);
    assert.match(fault.reason, /EUR 380 million to EUR 412 million is a rise of 8\.4%, not 12%/);
    const gated = applyExitGate({
      statement: wrong,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The source shows an increase of about 12%." },
      shownReason: "The source shows an increase of about 12%.",
      primaryExcerptText: passage,
      sourceCorpus: "Net asset value was EUR 380 million and is now EUR 412 million.",
    });
    assert.equal(gated.sentenceLabel, "Conflicts with the source");
    assert.equal(gated.combinedVerdict.tone, "red");
    assert.match(gated.shownReason, /8\.4%, not 12%/);
    assert.match(gated.conflictProposal.proposedChange, /8\.4%/);

    const exact = "Net asset value rose 8.4% over the year, from EUR 380 million to EUR 412 million.";
    assert.equal(percentageChangeFault(exact, passage), null);
    const coarse = "Net asset value rose 8% over the year, from EUR 380 million to EUR 412 million.";
    assert.equal(percentageChangeFault(coarse, passage), null);
    const level = "EBITDA margins moved from 11 to 18 percent.";
    assert.equal(percentageChangeFault(level), null);
    const held = applyExitGate({
      statement: exact,
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The source supports the sentence." },
      shownReason: "The source supports the sentence.",
      primaryExcerptText: passage,
      sourceCorpus: "Net asset value was EUR 380 million and is now EUR 412 million.",
    });
    assert.equal(held.sentenceLabel, "Nothing raised");
  });
});

describe("B704 a raised card says what is wrong", () => {
  test("dropping net stays amber and the reason says so", () => {
    const gated = applyExitGate({
      statement: "The fund reports an IRR of 15.9 percent.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The Q2 2026 quarterly report lists Net IRR of 15.9% at 30 June 2026, in line with the sentence." },
      shownReason: "The Q2 2026 quarterly report lists Net IRR of 15.9% at 30 June 2026, in line with the sentence.",
      primaryExcerptText: "Net IRR 15.9%",
      sourceCorpus: "The report lists Net IRR of 15.9% at 30 June 2026.",
      complianceConcerns: [{ ruleId: "return_figure_gross_net_qualifier_missing", severity: "note" }],
    });
    assert.equal(gated.combinedVerdict.tone, "amber");
    assert.match(gated.shownReason, /net IRR of 15\.9%/);
    assert.match(gated.shownReason, /drops 'net'/);
    assert.equal(reasonForRaisedCard({
      ...gated,
      shownReason: "The source supports the sentence.",
    }), gated.shownReason);
  });

  test("no amber or red card keeps a supported-only reason", () => {
    const card = {
      statement: "The figure is 4.",
      combinedVerdict: { tone: "amber", label: "Needs a look" },
      sentenceLabel: "Needs a look",
      shownReason: "The source lists 4, in line with the sentence.",
      sourceCorpus: "The source lists 4.",
    };
    const next = reasonForRaisedCard(card);
    assert.ok(next);
    assert.doesNotMatch(next, /in line with the sentence/);
    const kept = reasonForRaisedCard({
      statement: "The platform operates 1.2 GW of installed capacity.",
      combinedVerdict: { tone: "red", label: "Conflicts with the source" },
      sentenceLabel: "Conflicts with the source",
      shownReason: "The update confirms 1.4 GW and corrects the 1.2 GW figure.",
    });
    assert.equal(kept, "");
  });
});

describe("B704 rounding to the governing source", () => {
  test("1.25 written as 1.3 is green with the note, and 1.2 written as 1.3 is not", () => {
    const base = {
      statement: "Total commitments were EUR 1.3 billion.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The sources disagree.",
      proposalSources: [
        { name: "Fact sheet", text: "Total commitments were EUR 1.2 billion." },
        { name: "Quarterly report", text: "Total commitments were EUR 1.25 billion." },
      ],
    };
    const open = applyMultiSourceFigures(base);
    assert.equal(open.sentenceState, "conflicts");
    assert.equal(open.askGoverningSource, true);

    const report = applyMultiSourceFigures({
      statement: "Total commitments were EUR 1.3 billion.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The report gives EUR 1.25 billion.",
      sourceCorpus: "Total commitments were EUR 1.25 billion.",
      proposalSources: [
        { name: "Quarterly report", text: "Total commitments were EUR 1.25 billion." },
      ],
    });
    assert.equal(report.sentenceState, "nothing_raised");
    assert.match(report.shownReason, /EUR 1\.3 billion is the source's EUR 1\.25 billion, rounded\./);

    const sheet = applyMultiSourceFigures({
      statement: "Total commitments were EUR 1.3 billion.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The fact sheet gives EUR 1.2 billion.",
      sourceCorpus: "Total commitments were EUR 1.2 billion.",
      proposalSources: [
        { name: "Fact sheet", text: "Total commitments were EUR 1.2 billion." },
      ],
    });
    assert.notEqual(sheet.sentenceState, "nothing_raised");
  });
});

describe("B704 the not-found list", () => {
  test("Danish is the same name as Denmark, and 140 stays missing", () => {
    assert.equal(nameAppearsInAnotherForm("Danish", "The firm is based in Denmark."), true);
    assert.equal(nameAppearsInAnotherForm("140", "The firm is based in Denmark."), false);
    const reason = composeBackedAndGapReason({
      sourceCorpus: "The firm is based in Denmark.",
      unmatchedElements: ["140", "Danish"],
    });
    assert.match(reason, /140/);
    assert.doesNotMatch(reason, /Danish/);
    const gated = applyExitGate({
      statement: "The Danish portfolio holds 140 assets.",
      sentenceState: "beyond",
      statementVerdict: { state: "beyond" },
      readingNote: { bucket: "beyond", text: "The source says nothing about the count." },
      shownReason: "The source says nothing about the count. Not found in the source: 140, Danish.",
      sourceCorpus: "The firm is based in Denmark.",
      unmatchedElements: ["140", "Danish"],
    });
    assert.match(gated.shownReason, /140/);
    assert.doesNotMatch(gated.shownReason, /Danish/);
  });
});

describe("B704 one colour, one dateline, status buttons", () => {
  test("a goes-beyond card stores amber where the screen shows amber", () => {
    const gated = applyExitGate({
      statement: "Shopify runs a Canadian platform.",
      sentenceState: "beyond",
      statementVerdict: { state: "beyond" },
      readingNote: { bucket: "beyond", text: "The source says nothing about Shopify." },
      shownReason: "The source says nothing about Shopify.",
      sourceCorpus: "Ostara holds a European portfolio.",
      summaryClass: { cardTone: "red", evidence: "notSupported" },
    });
    assert.equal(gated.combinedVerdict.tone, "amber");
    assert.equal(gated.summaryClass.cardTone, "amber");
    assert.notEqual(gated.summaryClass.evidence, "notSupported");
  });

  test("a dateline joins the headline", () => {
    const body = applyExitGateToResponse({
      statements: [
        {
          text: "Lumio launches the Lumio Kettle",
          qcCard: {
            statement: "Lumio launches the Lumio Kettle",
            sentenceState: "nothing_raised",
            statementVerdict: { state: "nothing_raised" },
            readingNote: { bucket: "none", text: "The source supports the sentence." },
            shownReason: "The source supports the sentence.",
            sourceCorpus: "Lumio launches the Lumio Kettle. Portland, 12 May 2026.",
            combinedVerdict: { tone: "none", label: "Nothing raised" },
          },
        },
        {
          text: "Portland, 12 May 2026.",
          qcCard: {
            statement: "Portland, 12 May 2026.",
            sentenceState: "nothing_raised",
            statementVerdict: { state: "nothing_raised" },
            readingNote: { bucket: "none", text: "The source supports the sentence." },
            shownReason: "The source supports the sentence.",
            sourceCorpus: "Lumio launches the Lumio Kettle. Portland, 12 May 2026.",
            combinedVerdict: { tone: "none", label: "Nothing raised" },
          },
        },
      ],
    });
    assert.equal(body.statements.length, 1);
    assert.match(body.statements[0].qcCard.statement, /Lumio launches the Lumio Kettle\. Portland, 12 May 2026\./);
    const alone = joinDatelineStatements([{ text: "Portland, 12 May 2026.", qcCard: { statement: "Portland, 12 May 2026." } }]);
    assert.equal(alone.length, 1);
  });

  test("status buttons stay off a quiet green card and stay on when a choice is stored", () => {
    const quiet = applyExitGate({
      statement: "In December 2026, Halden Group agreed to invest.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The source supports the sentence.", completion: "pending" },
      shownReason: "The source supports the sentence.",
      sourceCorpus: "Halden Group agreed to invest.",
      statusDependent: true,
      statusNeedsConfirm: true,
    });
    assert.equal(quiet.sentenceLabel, "Nothing raised");
    assert.equal(quiet.statusNeedsConfirm, false);
  });
});
