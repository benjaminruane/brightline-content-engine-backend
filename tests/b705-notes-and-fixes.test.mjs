/**
 * B705. A fix follows the source. A note stays only when the text has that
 * problem. A silent card says the subject is not in the sources.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import {
  OFF_TOPIC_REASON,
  definedTermIsConsistent,
  groundNotesAndFixes,
  sourceSettledSwap,
} from "../lib/qc/note-grounding.mjs";

const STAMP = "81fb402ada31691b";
const SOURCE = [
  "The Fund completed two new investments during the quarter.",
  "In July it acquired Haldor Wind. In September it acquired Brennmoor Fibre.",
].join(" ");
const STATEMENT = "The fund completed three new investments in the quarter, in Haldor Wind and Brennmoor Fibre.";

function internalCard(direction) {
  return {
    statement: STATEMENT,
    sentenceState: "conflicts",
    editorialVerdict: "concern",
    editorialConcerns: [{
      concernCode: "internal_plausibility",
      note: "The statement lists three new investments but only names two.",
      suggestedDirection: direction,
    }],
    editorialSuggestedDirection: direction,
    houseStyleConcerns: [],
    complianceConcerns: [],
    primaryExcerptText: SOURCE,
    matchExplanations: [{ classification: "conflicting" }],
  };
}

describe("B705 proposals follow the source", () => {
  test("three becomes two when the source names two investments", () => {
    const swap = sourceSettledSwap(STATEMENT, SOURCE);
    assert.equal(swap.instruction, "Change 'three' to 'two'.");
    assert.match(swap.resulting, /completed two new investments/);
    const out = groundNotesAndFixes(internalCard("Add the name of the third investment to complete the list."), {
      draftText: STATEMENT,
      sourceText: SOURCE,
    });
    assert.equal(out.card.editorialSuggestedDirection, "Change 'three' to 'two'.");
    assert.equal(out.card.evidenceProposal.resultingSentence, swap.resulting);
    assert.equal(out.card.editorialConcerns[0].suggestedDirection, "Change 'three' to 'two'.");
    assert.doesNotMatch(out.card.editorialSuggestedDirection, /third|Add the name/i);
  });

  test("a self-consistency figure the source does not state is not offered", () => {
    const statement = "The addition of Haldor Wind's 160 staff brings the portfolio workforce to more than 2,000.";
    const card = {
      statement,
      sentenceState: "beyond",
      editorialVerdict: "concern",
      editorialConcerns: [{
        concernCode: "internal_plausibility",
        note: "The statement says 160 staff and an earlier sentence says 140.",
        suggestedDirection: "Change '160 staff' to '140 staff'.",
      }],
      editorialSuggestedDirection: "Change '160 staff' to '140 staff'.",
      houseStyleConcerns: [],
      complianceConcerns: [],
    };
    const out = groundNotesAndFixes(card, {
      draftText: statement,
      sourceText: "Haldor Wind is an onshore wind operator with sites in Denmark.",
    });
    assert.equal(out.card.editorialSuggestedDirection, null);
    assert.equal(out.card.editorialConcerns.length, 1);
    assert.equal(out.card.evidenceProposal, undefined);
  });

  test("a house style direction is left in place", () => {
    const statement = "Kestrel will retain a 40 percent stake.";
    const direction = "Write '40 percent' with %.";
    const card = {
      statement,
      sentenceState: "nothing_raised",
      editorialConcerns: [],
      editorialSuggestedDirection: direction,
      houseStyleConcerns: [{
        rule: "percentage_notation",
        note: "The percentage is written '40 percent'.",
        suggestedDirection: direction,
      }],
      complianceConcerns: [],
    };
    const out = groundNotesAndFixes(card, {
      draftText: statement,
      sourceText: "Kestrel will retain a 40 percent stake.",
    });
    assert.equal(out.card.editorialSuggestedDirection, direction);
    assert.equal(out.card.houseStyleConcerns.length, 1);
  });
});

describe("B705 notes are grounded", () => {
  test("a defined term used in its defined form is not flagged", () => {
    const draft = "Shopify (the \"Company\") is a Canadian platform. Shopify's staff are in Ottawa, where the Company has recruited.";
    const concern = {
      rule: "defined_term_capitalisation",
      note: "The term 'the Company' is capitalised inconsistently.",
      suggestedDirection: "Ensure 'the Company' is consistently capitalised as defined.",
    };
    assert.equal(definedTermIsConsistent(draft, concern), true);
    const card = {
      statement: "Shopify (the \"Company\") is a Canadian platform.",
      sentenceState: "beyond",
      editorialConcerns: [],
      editorialSuggestedDirection: concern.suggestedDirection,
      houseStyleConcerns: [concern],
      complianceConcerns: [],
      matchExplanations: [{ classification: "conflicting", explanation: "A passage bears." }],
    };
    const out = groundNotesAndFixes(card, { draftText: draft, sourceText: "Ostara fund facts." });
    assert.equal(out.card.houseStyleConcerns.length, 0);
    assert.equal(out.card.editorialSuggestedDirection, null);
  });

  test("a defined term that really changes case is kept", () => {
    const draft = "Shopify (the \"Company\") is a platform. the company has recruited.";
    const concern = {
      rule: "defined_term_capitalisation",
      note: "The term 'the Company' is capitalised inconsistently.",
      suggestedDirection: "Change 'the company' to 'the Company'.",
    };
    assert.equal(definedTermIsConsistent(draft, concern), false);
    const card = {
      statement: "the company has recruited.",
      sentenceState: "nothing_raised",
      houseStyleConcerns: [concern],
      editorialConcerns: [],
      complianceConcerns: [],
    };
    const out = groundNotesAndFixes(card, { draftText: draft, sourceText: "A source." });
    assert.equal(out.card.houseStyleConcerns.length, 1);
  });

  test("a repeat note with nothing earlier is dropped, and a real repeat stays", () => {
    const sentence = "Lumio is one of several new companies selling compact kitchen appliances.";
    const falseNote = {
      concernCode: "repeated_information",
      note: `The statement '${sentence}' repeats information already implied.`,
      suggestedDirection: `Remove the statement '${sentence}' as it repeats information already implied.`,
    };
    const dropped = groundNotesAndFixes({
      statement: sentence,
      sentenceState: "nothing_raised",
      editorialVerdict: "concern",
      editorialConcerns: [falseNote],
      editorialSuggestedDirection: falseNote.suggestedDirection,
      houseStyleConcerns: [],
      complianceConcerns: [],
    }, {
      draftText: `Lumio today launches the Lumio Kettle.\n${sentence}`,
      sourceText: "Lumio launches a kettle.",
    });
    assert.equal(dropped.card.editorialConcerns.length, 0);
    assert.equal(dropped.card.editorialVerdict, "clean");

    const earlier = "Lumio sells compact kitchen appliances through retail partners.";
    const kept = groundNotesAndFixes({
      statement: sentence,
      sentenceState: "nothing_raised",
      editorialVerdict: "concern",
      editorialConcerns: [{
        concernCode: "repeated_information",
        note: "The sentence repeats 'compact kitchen appliances' from the line above.",
        suggestedDirection: "Delete the repeated 'compact kitchen appliances'.",
      }],
      houseStyleConcerns: [],
      complianceConcerns: [],
    }, {
      draftText: `${earlier}\n${sentence}`,
      sourceText: "Lumio sells compact kitchen appliances.",
    });
    assert.equal(kept.card.editorialConcerns.length, 1);
  });

  test("a passive-voice preference is not raised", () => {
    const note = {
      concernCode: "active_voice_preference",
      note: "The phrase 'Its valuation was marked up by 22 percent' uses passive voice.",
      suggestedDirection: "Change 'Its valuation was marked up by 22 percent' to 'We marked up its valuation by 22 percent'.",
    };
    const out = groundNotesAndFixes({
      statement: "Its valuation was marked up by 22 percent to the agreed transaction value.",
      sentenceState: "nothing_raised",
      editorialVerdict: "concern",
      editorialConcerns: [note],
      editorialSuggestedDirection: note.suggestedDirection,
      houseStyleConcerns: [],
      complianceConcerns: [],
    }, { draftText: "Its valuation was marked up by 22 percent to the agreed transaction value.", sourceText: "The valuation increased." });
    assert.equal(out.card.editorialConcerns.length, 0);
    assert.equal(out.card.editorialSuggestedDirection, null);
  });

  test("a chief executive already in the source is not a consent note", () => {
    const sentence = "Founder Aoife Brennan will remain as chief executive of Brightwell Dental following the investment.";
    const dropped = groundNotesAndFixes({
      statement: sentence,
      sentenceState: "nothing_raised",
      complianceVerdict: "soft_concern",
      complianceConcerns: [{
        concernCode: "named_individual_attribution_in_public_content",
        note: "Aoife Brennan is attributed in this external press release. Confirm consent has been obtained.",
        suggestedDirection: "Confirm consent has been obtained for attributing 'Aoife Brennan'.",
      }],
      complianceSuggestedDirection: "Confirm consent has been obtained for attributing 'Aoife Brennan'.",
      editorialConcerns: [],
      houseStyleConcerns: [],
      primaryExcerpt: "Founder Aoife Brennan remains chief executive.",
    }, { draftText: sentence, sourceText: "Founder Aoife Brennan remains chief executive." });
    assert.equal(dropped.card.complianceConcerns.length, 0);
    assert.equal(dropped.card.complianceSuggestedDirection, null);

    const kept = groundNotesAndFixes({
      statement: "Analyst Priya Shah will comment on the investment.",
      sentenceState: "nothing_raised",
      complianceVerdict: "soft_concern",
      complianceConcerns: [{
        concernCode: "named_individual_attribution_in_public_content",
        note: "Priya Shah is attributed in this external press release. Confirm consent has been obtained.",
        suggestedDirection: "Confirm consent has been obtained for attributing 'Priya Shah'.",
      }],
      editorialConcerns: [],
      houseStyleConcerns: [],
    }, { draftText: "Analyst Priya Shah will comment on the investment.", sourceText: "The investment has not closed." });
    assert.equal(kept.card.complianceConcerns.length, 1);
  });
});

describe("B705 off-topic cards", () => {
  test("a silent card says the subject is not covered and offers no suggestions", () => {
    const out = groundNotesAndFixes({
      statement: "Shopify (the \"Company\") is a Canadian e-commerce platform.",
      sentenceState: "beyond",
      editorialSuggestedDirection: "Ensure 'the Company' is consistently capitalised as defined.",
      houseStyleConcerns: [{
        rule: "defined_term_capitalisation",
        note: "The term 'the Company' is capitalised inconsistently.",
        suggestedDirection: "Ensure 'the Company' is consistently capitalised as defined.",
      }],
      editorialConcerns: [],
      complianceConcerns: [],
      matchExplanations: [
        { classification: "no_support" },
        { classification: "no_support" },
      ],
    }, {
      draftText: "Shopify (the \"Company\") is a Canadian e-commerce platform. The Company has recruited.",
      sourceText: "Ostara European Mid-Market Fund II is a 2019 vintage fund.",
    });
    assert.equal(out.reason, OFF_TOPIC_REASON);
    assert.equal(out.card.houseStyleConcerns.length, 0);
    assert.equal(out.card.editorialConcerns.length, 0);
    assert.equal(out.card.editorialSuggestedDirection, null);
    assert.equal(out.card.evidenceProposal, null);

    const gated = applyExitGate({
      statement: "Shopify (the \"Company\") is a Canadian e-commerce platform.",
      sentenceState: "beyond",
      shownReason: "The sources say nothing about Shopify.",
      evidenceSummary: "The sources say nothing about Shopify.",
      readingNote: { bucket: "beyond", text: "The sources say nothing about Shopify." },
      houseStyleConcerns: [{
        rule: "defined_term_capitalisation",
        note: "The term 'the Company' is capitalised inconsistently.",
        suggestedDirection: "Change 'the Company' to 'the company'.",
      }],
      editorialConcerns: [],
      editorialSuggestedDirection: "Change 'the Company' to 'the company'.",
      complianceConcerns: [],
      matchExplanations: [{ classification: "no_support" }],
      sourceCorpus: "Ostara European Mid-Market Fund II continued.",
    }, {
      draftText: "Shopify (the \"Company\") is a Canadian e-commerce platform.",
      sourceTexts: ["Ostara European Mid-Market Fund II continued."],
    });
    assert.equal(gated.shownReason, OFF_TOPIC_REASON);
    assert.equal(gated.evidenceSummary, OFF_TOPIC_REASON);
    assert.equal(gated.sentenceState, "beyond");
    assert.equal(gated.houseStyleConcerns.length, 0);
    assert.equal(gated.editorialSuggestedDirection, null);
  });
});

test("the pipeline stamp is unchanged", () => {
  assert.equal(reviewContentStamp(), STAMP);
});
