/**
 * B677. A stated-period mismatch in the reader output is not a conflict colour.
 * An unedited span from one final takes the carried-over label.
 * No model call.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { floorState } from "../lib/qc/contradiction-floor.mjs";
import {
  applyExitGate,
  carriedOverLabel,
  verifyReuseSpans,
} from "../lib/qc/exit-gate.mjs";
import { READING_NOTE_PROMPT } from "../lib/qc/reading-contract.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { statementVerdict } from "../lib/qc/statement-verdict.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATE = "30 June 2026";
const SENTENCE = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods.";
const FINAL_TEXT = `${SENTENCE} Net IRR since inception stands at 14.1%.`;

function readerCard(periods, extra = {}) {
  return {
    statement: SENTENCE,
    sentenceState: "conflicts",
    statementVerdict: { state: "conflicts", tier: "demands", setBy: { source: "note", bucket: "conflicts" } },
    shownReason: "The source gives a later quarter. It does not describe the second quarter of 2026.",
    evidenceSummary: "The source gives a later quarter. It does not describe the second quarter of 2026.",
    readingNote: {
      bucket: "conflicts",
      text: "The source gives a later quarter. It does not describe the second quarter of 2026.",
      statementPeriod: periods.statementPeriod,
      sourcePeriod: periods.sourcePeriod,
    },
    editorialConcerns: [],
    complianceConcerns: [],
    stampAuthority: "b596",
    matchExplanations: [{
      classification: "conflicting",
      explanation: "The quarters differ.",
    }],
    ...extra,
  };
}

function face(card) {
  return {
    sentenceLabel: card?.sentenceLabel ?? null,
    sentenceState: card?.sentenceState || card?.statementVerdict?.state || null,
  };
}

describe("B677 a different period is not a conflict", () => {
  it("keeps the principle in the reader prompt, not a phrase list", () => {
    assert.match(READING_NOTE_PROMPT, /contradicted only by a source that speaks to that same period/);
    assert.match(READING_NOTE_PROMPT, /A sentence about the source starts with The source/);
    const stage2 = readFileSync(path.join(ROOT, "lib/qc/pipeline-v4/prompts/stage2_v4.md"), "utf8");
    assert.match(stage2, /different period is not a contradiction/);
    assert.equal(stage2.includes("both periods stated and different → conflicting"), false);
  });

  it("does not give a stated-period mismatch a conflict colour", () => {
    const card = readerCard({ statementPeriod: "Q2 2026", sourcePeriod: "Q3 2026" });
    const verdict = statementVerdict({
      facts: [],
      note: card.readingNote,
      entries: [],
      statement: SENTENCE,
    });
    assert.equal(verdict.state, "beyond");
    assert.equal(floorState(card), "");
    const out = applyExitGate(card, { draftText: SENTENCE, reuseSpans: [] });
    assert.notEqual(out.sentenceState, "conflicts");
    assert.notEqual(out.sentenceState, "not_in_source");
    assert.equal(out.sentenceLabel.includes("Conflicts"), false);
    assert.match(out.shownReason, /The source does not describe the second quarter of 2026/);
    assert.equal(out.shownReason.includes("It does not describe"), false);
  });

  it("reads an ordinal quarter the same way", () => {
    const out = applyExitGate(readerCard({
      statementPeriod: "second quarter of 2026",
      sourcePeriod: "Q3 2026",
    }), { draftText: SENTENCE, reuseSpans: [] });
    assert.equal(out.sentenceLabel.includes("Conflicts"), false);
    assert.equal(out.sentenceState, "beyond");
  });

  it("labels an unedited single-final span as carried over", () => {
    const spans = verifyReuseSpans(SENTENCE, [{
      start: 0,
      end: SENTENCE.length,
      reviewId: "harrow-q2",
      versionId: "ver-q2",
    }], [{
      reviewId: "harrow-q2",
      versionId: "ver-q2",
      text: FINAL_TEXT,
      asAt: DATE,
    }]);
    const out = applyExitGate(readerCard({ statementPeriod: "Q2 2026", sourcePeriod: null }), {
      draftText: SENTENCE,
      reuseSpans: spans,
    });
    assert.equal(out.sentenceLabel, carriedOverLabel(DATE));
    assert.equal(out.evidenceLabel, carriedOverLabel(DATE));
    assert.equal(out.sentenceState, "beyond");
    assert.equal(out.sentenceLabel.includes("Conflicts"), false);
  });

  it("keeps a same-period disagreement red", () => {
    const out = applyExitGate(readerCard({ statementPeriod: "Q3 2026", sourcePeriod: "Q3 2026" }, {
      shownReason: "The source says net asset value fell 4.8% to EUR 392 million.",
      readingNote: {
        bucket: "conflicts",
        text: "The source says net asset value fell 4.8% to EUR 392 million.",
        statementPeriod: "Q3 2026",
        sourcePeriod: "Q3 2026",
      },
    }), { draftText: SENTENCE, reuseSpans: [] });
    assert.equal(out.sentenceState, "conflicts");
    assert.equal(out.sentenceLabel, "Conflicts with the source");
  });

  it("leaves a note with no period fields where it was", () => {
    const card = readerCard({ statementPeriod: "Q2 2026", sourcePeriod: "Q3 2026" });
    delete card.readingNote.statementPeriod;
    delete card.readingNote.sourcePeriod;
    const out = applyExitGate(card, { draftText: SENTENCE, reuseSpans: [] });
    assert.equal(out.sentenceState, "conflicts");
    assert.equal(out.sentenceLabel, "Conflicts with the source");
  });

  it("does not move a labelled-corpus label", () => {
    const labelled = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/labelled-after.json"), "utf8"));
    const moves = [];
    for (const card of labelled.cards || []) {
      const stored = face(card);
      const out = applyExitGate(card, { draftText: card.statement || "", reuseSpans: [] });
      const branch = out?.statementVerdict?.setBy?.branch || out?.setBy?.branch || "";
      if (branch === "periodMismatch") {
        moves.push({ fixtureId: card.fixtureId, index: card.index, stored, after: face(out) });
      }
    }
    assert.deepEqual(moves, []);
  });

  it("moves the pipeline stamp because the reader prompt changed", () => {
    assert.equal(reviewContentStamp(), "da58b00b54ee34ff");
  });
});
