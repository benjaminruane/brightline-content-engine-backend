/**
 * B684. The judge's explanation of the evidence check is a hidden field.
 * A Caution finding stops at amber. A refused note does not say the check
 * did not finish. Dated figures are ordered by date.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { acceptNote, noteForReader, READING_NOTE_PROMPT } from "../lib/qc/reading-contract.mjs";
import { READING_REFUSED_SENTENCE } from "../lib/qc/reader-lines.mjs";
import { combinedVerdict } from "../lib/qc/combined-verdict.mjs";
import { applyExitGate, applyExitGateToResponse } from "../lib/qc/exit-gate.mjs";
import { readerEvidenceSentence } from "../lib/qc/reader-reason.mjs";
import { shownLabel, shownState, shownTrace } from "../lib/qc/shown-verdict.mjs";

const WHY = "The evidence check treated a restatement as missing support.";
const VISIBLE = "The memo is in line with the sentence.";

function partial(extra = {}) {
  return {
    statement: "The hold is reviewed within six months or on a refreshed thesis.",
    displayVerdict: "supported_partial",
    sentenceState: "nothing_raised",
    statementVerdict: { state: "nothing_raised" },
    readingNote: { bucket: "none", text: VISIBLE, completion: "none" },
    shownReason: VISIBLE,
    readingFacts: [{ kind: "name", status: "matched", surface: "hold" }],
    ...extra,
  };
}

test("the hidden field is asked for, stored, and kept out of the visible note", () => {
  assert.match(READING_NOTE_PROMPT, /evidenceCheckWhy/);
  assert.match(READING_NOTE_PROMPT, /Do not copy evidenceCheckWhy into the note/);
  const accepted = acceptNote({
    bucket: "none",
    text: VISIBLE,
    completion: "none",
    disputedIndices: [],
    evidenceCheck: "mistaken",
    evidenceCheckWhy: WHY,
  }, []);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.note.text, VISIBLE);
  assert.equal(accepted.note.text.includes(WHY), false);
  assert.deepEqual(accepted.note.evidenceCheckReading, { stance: "mistaken", why: WHY });
  const shown = noteForReader(accepted.note);
  assert.equal(shown.text, VISIBLE);
  assert.equal(Object.prototype.hasOwnProperty.call(shown, "evidenceCheckReading"), false);
});

test("a supporting judge stays green only when the hidden field explains the check", () => {
  const explained = partial({
    evidenceCheckReading: { stance: "mistaken", why: WHY },
  });
  assert.equal(shownLabel(explained), "Nothing raised");
  assert.equal(shownTrace(explained).setBy.exception, "hiddenExplanation");
  assert.equal(shownTrace(explained).setBy.branch, "judgeOverEvidenceCheck");
  const gated = applyExitGate(explained);
  assert.equal(gated.sentenceLabel, "Nothing raised");
  assert.equal(gated.setBy?.exception, "hiddenExplanation");
  assert.equal(gated.setBy?.branch, "judgeOverEvidenceCheck");
  assert.equal(gated.shownReason.includes(WHY), false);
  assert.equal(gated.readingNote.evidenceCheckReading, undefined);

  const agrees = partial({
    evidenceCheckReading: { stance: "agrees", why: "The evidence check is right." },
  });
  assert.equal(shownLabel(agrees), "Needs a look");
  assert.equal(shownState(agrees), "note_withheld");

  const phraseOnly = partial({
    readingNote: {
      bucket: "none",
      text: "Allowances for excess and obsolete inventory does not change the claim.",
      completion: "none",
    },
  });
  assert.equal(shownLabel(phraseOnly), "Needs a look");

  const emptyWhy = partial({
    evidenceCheckReading: { stance: "mistaken", why: "" },
  });
  assert.equal(shownLabel(emptyWhy), "Needs a look");
});

test("a note is refused only for a structural defect, and the card says so", () => {
  const kept = acceptNote({
    bucket: "none",
    text: "The source says the position is supported.",
    completion: "none",
    disputedIndices: [],
    evidenceCheck: "none",
    evidenceCheckWhy: "",
  }, []);
  assert.equal(kept.ok, true);

  assert.equal(acceptNote({ bucket: "beyond", text: "", disputedIndices: [] }, []).reason, "empty_note");
  assert.equal(acceptNote({ bucket: "maybe", text: "The source differs.", disputedIndices: [] }, []).reason, "bucket");
  assert.equal(acceptNote(null, []).reason, "missing");
  assert.equal(acceptNote({
    bucket: "none",
    text: VISIBLE,
    evidenceCheck: "wrong",
    evidenceCheckWhy: "",
  }, []).reason, "evidence_check");

  const refused = applyExitGate({
    statement: "We recommend approval.",
    displayVerdict: "supported_full",
    sentenceState: "note_withheld",
    statementVerdict: { state: "note_withheld" },
    readingNote: { refused: true, reason: "empty_note" },
    shownReason: "The check that reads the whole claim did not finish, so read this sentence against the source yourself.",
    readingFacts: [{ kind: "figure", status: "matched", surface: "EUR 10 million" }],
  });
  assert.equal(refused.shownReason, READING_REFUSED_SENTENCE);
  assert.equal(readerEvidenceSentence(refused), READING_REFUSED_SENTENCE);
  assert.equal(/did not finish/i.test(refused.shownReason), false);
});

test("a hard Caution is amber, and an evidence conflict stays red", () => {
  const caution = combinedVerdict({
    verdict: { state: "nothing_raised" },
    editorialConcerns: [],
    complianceVerdict: "hard_concern",
    complianceConcerns: [{ rule: "comparative_claim_without_basis" }],
  });
  assert.equal(caution.label, "Caution");
  assert.equal(caution.tone, "amber");
  assert.notEqual(caution.tone, "red");

  const conflict = combinedVerdict({
    verdict: { state: "conflicts" },
    editorialConcerns: [],
    complianceVerdict: "hard_concern",
    complianceConcerns: [{ rule: "comparative_claim_without_basis" }],
  });
  assert.equal(conflict.state, "conflicts");
  assert.equal(conflict.tone, "red");
});

test("dated figures follow the date, and the latest figure the draft uses is green", () => {
  const source = [
    "Date: 6 November 2025",
    "ARR of EUR 81 million today.",
    "ARR of EUR 84 million as of October 2025.",
  ].join("\n");
  const note = "The source states both figures.";
  function row(statement) {
    return {
      text: statement,
      qcCard: {
        statement,
        displayVerdict: "conflict",
        sentenceState: "conflicts",
        statementVerdict: { state: "conflicts" },
        readingNote: { bucket: "conflicts", text: note, completion: "none" },
        shownReason: note,
        primaryExcerptText: source,
        readingFacts: [{ kind: "figure", status: "matched_disputed", surface: "EUR 84 million" }],
      },
    };
  }
  const gated = applyExitGateToResponse({
    statements: [
      row("ARR is EUR 84 million as of October 2025."),
      row("ARR is EUR 81 million today."),
      row("ARR is EUR 84 million as of October 2025."),
    ],
    sources: [{ text: source }],
    draftText: "ARR is EUR 84 million as of October 2025. ARR is EUR 81 million today.",
  });
  const older = gated.statements[0].qcCard;
  const latest = gated.statements[1].qcCard;
  const repeat = gated.statements[2].qcCard;
  assert.equal(older.sentenceLabel, "Needs a look");
  assert.match(older.shownReason, /The later figure in the source is EUR 81 million as of 6 November 2025/);
  assert.equal(older.setBy.earlierSurface, "EUR 84 million");
  assert.equal(older.setBy.earlierDate, "October 2025");
  assert.equal(older.setBy.laterDate, "6 November 2025");
  assert.equal(latest.sentenceLabel, "Nothing raised");
  assert.match(latest.shownReason, /EUR 81 million as of 6 November 2025/);
  assert.equal(latest.setBy.draftUsesLatest, true);
  assert.equal(repeat.sentenceLabel, "Nothing raised");
  assert.doesNotMatch(repeat.shownReason, /The later figure in the source is/);
});
