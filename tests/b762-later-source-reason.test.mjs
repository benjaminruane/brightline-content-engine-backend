/**
 * B762. When the judge is given an evidence check, the note must address it.
 * Post-judge code does not rewrite the reason.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { READING_NOTE_PROMPT } from "../lib/qc/reading-contract.mjs";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";

describe("B762 later-source reason", () => {
  test("the judge guidance requires a note to address an evidence check it was given", () => {
    assert.match(READING_NOTE_PROMPT, /When an evidence check is included, the note addresses that check/);
    assert.match(READING_NOTE_PROMPT, /what that later source records/);
    assert.match(READING_NOTE_PROMPT, /what the writer may need to change/);
    assert.match(READING_NOTE_PROMPT, /does not keep the earlier expectation current/);
    assert.doesNotMatch(READING_NOTE_PROMPT, /evidence check is wrong/);
  });

  test("a support-only judge note is not rewritten by post-judge code", () => {
    const note = "The press release states completion is expected in the third quarter of 2026, in line with the sentence.";
    const card = {
      statement: "The sale is expected to complete in the third quarter.",
      sentenceState: "note_withheld",
      displayVerdict: "supported_partial",
      supportState: "partial",
      hasConflict: true,
      readingNote: { bucket: "none", text: note, evidenceCheck: "agrees" },
      evidenceCheckReading: { stance: "agrees", why: "The check agrees." },
      shownReason: note,
      partialGround: {
        text: "The source says the transaction is expected to complete in the third quarter of 2026. It also states that the Fund completed the sale on 30 September 2026.",
      },
    };
    const next = applyExitGate(card);
    assert.equal(next.readingNote.text, note);
    assert.match(String(next.shownReason || next.readingNote.text), /press release/);
  });
});
