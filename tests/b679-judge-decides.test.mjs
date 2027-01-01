/**
 * B679. The judge's bucket and note decide the label, colour and reason.
 * A post-judge step may add one note line, or apply a form check.
 * It does not replace the judge on meaning.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { elementFound, extractElements } from "../lib/qc/b394-elements.mjs";
import { composeBackedAndGapReason, passageAboutSubject } from "../lib/qc/b595-card-rules.mjs";
import { alignEvidenceWithReason } from "../lib/qc/b602-card-rules.mjs";
import { applyExitGate, carriedOverLabel, stripInternalVoice, verifyReuseSpans } from "../lib/qc/exit-gate.mjs";
import { draftHeader } from "../lib/qc/reading-contract.mjs";
import { factCounts } from "../lib/qc/fact-passages.mjs";
import { settleApproximationNote } from "../lib/qc/figure-approximation.mjs";
import { shownTrace } from "../lib/qc/shown-verdict.mjs";
import { decideTransactionStatus } from "../lib/qc/transaction-status.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

function figureOf(statement) {
  const found = extractElements(statement).find((row) => row.kind === "figure");
  assert.ok(found, statement);
  return found;
}

describe("B679 the approximation check adds a line and does not replace the judge", () => {
  test("over 175 supports more than 175, and a count does not cite the first percent", () => {
    const supported = "The centre performed more than 175 procedures.";
    const source = "The centre performed over 175 procedures. Organic devices growth was 25%.";
    assert.equal(elementFound(figureOf(supported), source), true);
    const held = settleApproximationNote({
      statement: supported,
      sourceText: source,
      note: { bucket: "none", text: "The source supports the sentence." },
    });
    assert.equal(held.bucket, "none");
    assert.equal(held.addedLine, undefined);
    assert.match(held.text, /supports the sentence/);

    const missed = settleApproximationNote({
      statement: "The centre performed more than 100 procedures.",
      sourceText: "The centre performed 90 procedures. Organic devices growth was 25%.",
      note: { bucket: "none", text: "The source supports the sentence." },
    });
    assert.equal(missed.bucket, "none");
    assert.match(missed.addedLine, /90/);
    assert.doesNotMatch(missed.addedLine, /25%/);
    assert.match(missed.text, /supports the sentence/);
  });
});

describe("B679 status asks only when the judge says a later stage", () => {
  test("subject to anywhere in the source does not open the question", () => {
    const ruling = decideTransactionStatus({
      statement: "The firm completed the sale of Harbourline.",
      sourceText: "The filing is subject to customary approvals. The firm agreed to sell a different asset.",
      subject: "Harbourline",
    });
    assert.equal(ruling.statusDependent, false);
    assert.equal(ruling.needsConfirm, false);
  });

  test("a clearance the judge calls supported stays green with no buttons", () => {
    const out = applyExitGate({
      statement: "The FDA completed its review of the device.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The source supports the sentence.", completion: "none" },
      shownReason: "The source supports the sentence.",
      sourceCorpus: "The filing is subject to FDA review.",
    });
    assert.equal(out.sentenceLabel, "Nothing raised");
    assert.equal(out.statusDependent, false);
    assert.equal(out.statusNeedsConfirm, false);
  });

  test("an absence stays the finding, and a later stage keeps the judge's reason", () => {
    const absent = applyExitGate({
      statement: "The firm completed the sale of Harbourline.",
      sentenceState: "beyond",
      statementVerdict: { state: "beyond" },
      readingNote: {
        bucket: "beyond",
        text: "The source does not mention this sale.",
        completion: "none",
        sourceStance: "silent",
      },
      shownReason: "The source does not mention this sale.",
      sourceCorpus: "Other matters are subject to approval. The firm agreed to sell a warehouse.",
    });
    assert.equal(absent.sentenceLabel, "Goes beyond the source");
    assert.equal(absent.statusDependent, false);
    assert.match(absent.shownReason, /does not mention this sale/);
    assert.doesNotMatch(absent.shownReason, /agreed to sell/);

    const later = applyExitGate({
      statement: "Halden completed the investment in Brightwell Dental.",
      sentenceState: "beyond",
      statementVerdict: { state: "beyond" },
      readingNote: {
        bucket: "beyond",
        text: "The source recommends the investment. The sentence says it has completed.",
        completion: "pending",
      },
      shownReason: "The source recommends the investment. The sentence says it has completed.",
      sourceCorpus: "The committee recommends an investment in Brightwell Dental.",
    });
    assert.equal(later.statusDependent, true);
    assert.equal(later.statusNeedsConfirm, true);
    assert.match(later.shownReason, /recommends the investment/);
    assert.doesNotMatch(later.shownReason, /Confirm its status below/);
  });
});

describe("B679 a cause is the judge's call", () => {
  test("an attribution clause does not change a supported card", () => {
    const out = applyExitGate({
      statement: "Revenue rose, driven by new clinics.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The source supports the sentence.", completion: "none" },
      shownReason: "The source supports the sentence.",
      sourceCorpus: "Revenue rose 4 percent.",
      primaryExcerpt: "Revenue rose 4 percent.",
      primaryExcerptText: "Revenue rose 4 percent.",
    });
    assert.equal(out.sentenceState, "nothing_raised");
    assert.equal(out.sentenceLabel, "Nothing raised");
    assert.match(out.shownReason, /supports the sentence/);
  });
});

describe("B679 the gap line sits under the judge and does not invent a match", () => {
  test("August 2026 is not the same fact as August 3, 2026", () => {
    const line = composeBackedAndGapReason({
      sourceCorpus: "The notice is dated August 3, 2026.",
      readingFacts: [{ kind: "date", surface: "August 2026", status: "not_found" }],
    }, "The close is expected in August 2026.");
    assert.match(line, /^Not found in the source: August 2026\./);
    assert.doesNotMatch(line, /is in the source/);
    assert.doesNotMatch(line, /evidence check|matcher/i);
  });

  test("a passage about a different subject is not the closest passage", () => {
    const statement = "Brightwell Dental opened four clinics.";
    const passage = "Harbourline Foods reported revenue of EUR 10 million.";
    assert.equal(passageAboutSubject(statement, passage), false);
    const card = alignEvidenceWithReason({
      statement,
      sentenceState: "beyond",
      statementVerdict: { state: "beyond" },
      readingNote: { bucket: "beyond", text: "The source does not mention Brightwell Dental." },
      shownReason: "The source does not mention Brightwell Dental.",
      primaryExcerpt: passage,
      primaryExcerptText: passage,
    });
    assert.equal(card.primaryExcerpt, "");
    assert.match(card.shownReason, /does not mention Brightwell Dental/);
    assert.match(card.shownReason, /Nothing in the source addresses this/);
  });
});

describe("B679 reader-facing text does not name the machinery", () => {
  test("a process sentence is dropped and the source sentence stays", () => {
    const notes = [];
    const original = console.error;
    console.error = (...args) => notes.push(args.join(" "));
    try {
      const out = stripInternalVoice("The source supports the sentence. The evidence check is mistaken about the date.");
      assert.match(out, /supports the sentence/);
      assert.doesNotMatch(out, /evidence check/);
      assert.match(notes.join("\n"), /dropped a process sentence/);
    } finally {
      console.error = original;
    }
  });

  test("a supporting judge stays green when the evidence check disagrees", () => {
    const traced = shownTrace({
      statement: "The company serves small businesses.",
      displayVerdict: "conflict",
      statementVerdict: { state: "nothing_raised" },
      readingNote: { bucket: "none", text: "The source says the company serves small businesses.", refused: false },
      evidenceCheckReading: { stance: "mistaken", why: "The evidence check read the customer line as enterprises." },
      matchExplanations: [{
        sourceLabel: "memo.txt",
        role: "facts",
        classification: "conflicting",
        writtenFor: "candidate",
        explanation: "The memo states the company serves enterprises.",
      }],
    });
    assert.equal(traced.state, "nothing_raised");
    assert.equal(traced.setBy.branch, "judgeOverEvidenceCheck");
  });
});

describe("B679 the carried-over label uses the date on the final's short form", () => {
  test("Final, 5 December 2026 is the label date when asAt and markedAt are empty", () => {
    const sentence = "The shop sold twelve loaves.";
    const finals = [{
      reviewId: "shop",
      versionId: "ver-shop",
      text: sentence,
      shortForm: "Ostrava Pet Care reporting commentary (Final, 5 December 2026)",
    }];
    const spans = verifyReuseSpans(sentence, [
      { start: 0, end: sentence.length, reviewId: "shop", versionId: "ver-shop" },
    ], finals);
    assert.equal(spans[0].date, "5 December 2026");
    const out = applyExitGate({
      statement: sentence,
      sentenceState: "beyond",
      statementVerdict: { state: "beyond", tier: "light" },
      readingNote: { bucket: "beyond", sourceStance: "silent", text: "The source does not mention this wording." },
      shownReason: "The source does not mention this wording.",
    }, {
      draftText: sentence,
      reuseSpans: spans,
    });
    assert.equal(out.sentenceLabel, carriedOverLabel("5 December 2026"));
  });
});

describe("B679 one fact count", () => {
  test("IRR is not a name, and During Halden Group is not a second name", () => {
    const statement = "During Halden Group the IRR was 12 percent.";
    const source = "Halden Group reported results. The IRR was 12 percent.";
    const facts = [
      { kind: "name", surface: "Halden Group", status: "matched" },
      { kind: "name", surface: "IRR", status: "matched" },
      { kind: "figure", surface: "12 percent", status: "matched" },
    ];
    const card = { statement, sourceCorpus: source, readingFacts: facts, sentenceState: "nothing_raised" };
    const counts = factCounts([card]);
    assert.equal(counts.matched, 2);
    assert.equal(counts.total, 2);
    const header = draftHeader([{
      facts,
      statement,
      sourceCorpus: source,
      sentenceState: "nothing_raised",
      note: { bucket: "none", text: "The source supports the sentence." },
    }]);
    assert.match(header.numbers, /^2 of 2 facts matched/);
  });
});

describe("B679 clean-text fixture", () => {
  test("ClearPoint Q1 2026 is stored with its expected outcomes", () => {
    const file = path.join(ROOT, "fixtures/clean-text/clearpoint-q1-2026.json");
    const fixture = JSON.parse(readFileSync(file, "utf8"));
    assert.ok(String(fixture.draft || "").length > 200);
    assert.ok(String(fixture.source || "").length > 200);
    assert.equal(fixture.expected.noRed, false);
    assert.equal(fixture.expected.s10MayBeAmber, true);
    assert.equal(fixture.expected.s2IsTheJudgesCall, true);
    assert.equal(fixture.expected.s8MustBeFlagged, true);
    assert.ok(Array.isArray(fixture.expected.greenSentences));
    assert.equal(fixture.expected.greenSentences.includes(8), false);
  });
});
