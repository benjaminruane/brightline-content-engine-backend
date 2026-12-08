/**
 * B673. sources_disagree needs two source documents. The card keeps the reader's full note.
 * Replay only. No model call.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { applyMultiSourceFigures, disagreeingDocuments } from "../lib/qc/b602-card-rules.mjs";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAMP_BEFORE = "da58b00b54ee34ff";

const MERIDIAN = "The fund is targeting EUR 1.2 billion of commitments, with a hard cap of EUR 1.5 billion, and a 3% GP commitment funded in cash.";
const MERIDIAN_SOURCE = "Meridian Fund V is targeting EUR 1.2 billion of commitments, with a hard cap of EUR 1.5 billion, and a 3% GP commitment funded in cash.";

function labelOf(card) {
  return {
    displayVerdict: card?.displayVerdict ?? null,
    sentenceLabel: card?.sentenceLabel ?? null,
    sentenceState: card?.sentenceState || card?.statementVerdict?.state || null,
    setBy: card?.statementVerdict?.setBy?.source || card?.setBy?.source || null,
  };
}

function replayFigures(card) {
  return applyMultiSourceFigures(card);
}

describe("B673 sources disagree needs two documents", () => {
  it("does not stamp conflicts when one document states two billion figures", () => {
    const card = {
      statement: MERIDIAN,
      sentenceState: "nothing_raised",
      displayVerdict: "supported_full",
      sentenceLabel: "Nothing raised",
      statementVerdict: { state: "nothing_raised" },
      shownReason: "The source is in line with the sentence.",
      sourceCorpus: MERIDIAN_SOURCE,
      proposalSources: [{ name: "Meridian_Fund_V_Summary.txt", text: MERIDIAN_SOURCE }],
      readingNote: {
        bucket: "none",
        text: "The source is in line with the sentence.",
        documentValues: [{ document: "Meridian_Fund_V_Summary.txt", value: "EUR 1.2 billion" }],
      },
    };
    assert.equal(disagreeingDocuments(card).length, 0);
    const out = replayFigures(card);
    assert.notEqual(out.statementVerdict?.setBy?.source, "sources_disagree");
    assert.equal(out.sentenceState, "nothing_raised");
    assert.equal(out.displayVerdict, "supported_full");
    assert.equal(out.askGoverningSource, undefined);
  });

  it("still stamps conflicts when two documents state different billion figures", () => {
    const card = {
      statement: "Total commitments were EUR 1.3 billion.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The fact sheet gives EUR 1.2 billion.",
      proposalSources: [
        { name: "Fact sheet", text: "Total commitments EUR 1.2 billion." },
        { name: "Quarterly report", text: "Total commitments stood at EUR 1.25 billion." },
      ],
    };
    const docs = disagreeingDocuments(card);
    assert.equal(docs.length, 2);
    const out = replayFigures(card);
    assert.equal(out.sentenceState, "conflicts");
    assert.equal(out.statementVerdict?.setBy?.source, "sources_disagree");
    assert.equal(out.askGoverningSource, true);
    assert.match(out.shownReason, /1\.25 billion/);
    assert.match(out.shownReason, /1\.2 billion/);
  });

  it("replays stored results and the labelled corpus and lists label changes", () => {
    const labelled = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/labelled-after.json"), "utf8"));
    const cards = Array.isArray(labelled.cards) ? labelled.cards : [];
    assert.equal(cards.length > 0, true);
    const labelledMoves = [];
    for (const card of cards) {
      const before = labelOf(card);
      const after = labelOf(replayFigures(card));
      if (
        after.displayVerdict !== before.displayVerdict
        || after.sentenceLabel !== before.sentenceLabel
        || after.sentenceState !== before.sentenceState
      ) {
        labelledMoves.push({
          fixtureId: card.fixtureId,
          index: card.index,
          statement: String(card.statement || "").slice(0, 80),
          before,
          after,
        });
      }
    }

    const storedMoves = [];
    const live = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/live.json"), "utf8"));
    for (const run of live.runs || []) {
      const face = run.face || {};
      const card = {
        statement: face.text,
        sentenceState: face.state,
        statementVerdict: { state: face.state },
        shownReason: face.reason,
        sentenceLabel: face.label,
      };
      const after = labelOf(replayFigures(card));
      if (after.sentenceState !== face.state || after.sentenceLabel !== face.label) {
        storedMoves.push({ id: run.id, name: run.name, before: face.label, state: face.state, after });
      }
    }

    for (const name of ["ostara.json", "harbourline.json"]) {
      const body = JSON.parse(readFileSync(path.join(ROOT, "test/fixtures/b602", name), "utf8"));
      const sources = Array.isArray(body.sources) ? body.sources : [];
      for (const row of body.statements || []) {
        const card = {
          ...(row.qcCard || {}),
          statement: row.text,
          proposalSources: sources,
          sourceCorpus: sources.map((source) => source.text || "").join("\n\n"),
        };
        const before = labelOf(card);
        const after = labelOf(replayFigures(card));
        if (after.sentenceState !== before.sentenceState || after.sentenceLabel !== before.sentenceLabel || after.displayVerdict !== before.displayVerdict) {
          storedMoves.push({
            file: name,
            id: row.id,
            statement: String(row.text || "").slice(0, 80),
            before,
            after,
          });
        }
      }
    }

    assert.deepEqual(labelledMoves, [], `labelled corpus labels moved: ${JSON.stringify(labelledMoves)}`);
    assert.deepEqual(storedMoves, [], `stored labels moved: ${JSON.stringify(storedMoves)}`);
  });
});

describe("B673 the card shows the whole reader note", () => {
  it("keeps the sentence that explains the concern", () => {
    const note = "The source says Fund V's first close is expected Q3 2026 with final close within 12 months. It does not describe activity in Q4 2026 or say preparations continued then, as the evidence check notes.";
    const out = applyExitGate({
      statement: "In the fourth quarter of 2026, Meridian Capital Partners V continued preparations for its planned launch.",
      sentenceState: "note_withheld",
      statementVerdict: { state: "note_withheld" },
      shownReason: "The source says Fund V's first close is expected Q3 2026 with final close within 12 months.",
      evidenceSummary: "The source says Fund V's first close is expected Q3 2026 with final close within 12 months.",
      readingNote: { bucket: "beyond", text: note },
    });
    assert.match(out.shownReason, /first close is expected Q3 2026/);
    assert.match(out.shownReason, /The source does not describe activity in Q4 2026/);
    assert.equal(out.shownReason.includes("It does not describe"), false);
    assert.doesNotMatch(out.shownReason, /evidence check/);
  });
});

describe("B673 pipeline stamp", () => {
  it("records the current pipeline stamp", () => {
    assert.equal(reviewContentStamp(), STAMP_BEFORE);
  });
});
