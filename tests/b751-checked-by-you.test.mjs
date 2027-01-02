/**
 * B751. Checked by you is a writer mark on an amber card. Review verdicts stay.
 * The PDF prints the mark. Mark as final names the checked count. A Final text
 * cannot change the mark. No model call.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { exportBlocks, exportLines } from "../lib/export/export-blocks.mjs";
import {
  applyCheckedByYou,
  cardOffersCheckedByYou,
  checkedByYouCountFromState,
  checkedByYouKey,
} from "../lib/qc/checked-by-you.mjs";
import { summariseReview } from "../lib/qc/review-summary.mjs";
import { guardFinalSave, reviewCondition } from "../lib/text-status.mjs";

const OPTIONS = { evidenceEnabled: true, editorialEnabled: true, complianceEnabled: true };
const LOOK = "The sale is expected to complete in the third quarter.";
const LOOK_REASON = "A later source reports the transaction completed on 30 September 2026. Update the sentence or confirm the status.";
const RED = "The enterprise value is GBP 400 million.";

function card(statement, extra = {}) {
  return {
    stampAuthority: "b596",
    statement,
    sentenceState: "note_withheld",
    sentenceLabel: "Needs a look",
    shownReason: LOOK_REASON,
    statementVerdict: { state: "note_withheld", label: "Needs a look" },
    combinedVerdict: { state: "note_withheld", tone: "amber", label: "Needs a look" },
    editorialConcerns: [],
    complianceConcerns: [],
    editorialVerdict: "clean",
    complianceVerdict: "clean",
    summaryClass: { counted: true, cardTone: "amber", evidence: "needsLook", editorial: "clean", compliance: "clean", needsAttention: true },
    ...extra,
  };
}

function row(statement, extra = {}) {
  const qcCard = card(statement, extra);
  return { id: "0", text: statement, qcCard };
}

test("amber offers the mark and red does not; the finding stays", () => {
  assert.equal(cardOffersCheckedByYou(card(LOOK)), true);
  assert.equal(cardOffersCheckedByYou(card(RED, {
    sentenceState: "conflicts",
    statementVerdict: { state: "conflicts", label: "Conflicts with the source" },
    combinedVerdict: { state: "conflicts", tone: "red", label: "Conflicts with the source" },
  })), false);
  const marked = applyCheckedByYou([row(LOOK)], { [checkedByYouKey(LOOK)]: true });
  assert.equal(marked[0].qcCard.checkedByYou, true);
  assert.equal(marked[0].qcCard.sentenceState, "note_withheld");
  assert.equal(marked[0].qcCard.shownReason, LOOK_REASON);
  const before = summariseReview([card(LOOK)], OPTIONS);
  const after = summariseReview([marked[0].qcCard], OPTIONS);
  assert.equal(before.evidence.needsLook, 1);
  assert.equal(after.evidence.needsLook || 0, 0);
  assert.equal(after.readiness, "Ready");
});

test("the PDF prints Checked by you and the original reason", () => {
  const document = {
    title: { name: "Checked note", verdict: "Ready" },
    summary: { readiness: "Ready", facts: "", counts: ["1 sentence checked by the writer"] },
    draft: [{ text: LOOK }],
    cards: [{
      number: "S1",
      label: "Checked by you",
      tone: "amber",
      heading: "S1 · Checked by you",
      sentence: LOOK,
      reason: LOOK_REASON,
      passages: [],
      concerns: [],
      attention: true,
    }],
    needsAttention: [],
    nothingRaised: [],
    sources: [],
    howToRead: [],
    disclaimer: "This is one reader's view of the draft against the sources supplied.",
  };
  document.needsAttention = document.cards;
  const lines = exportLines(document, { reviewSummary: true, draft: true, cards: true });
  assert.equal(lines.includes("Checked by you"), true);
  assert.equal(lines.includes(LOOK_REASON), true);
  const blocks = exportBlocks(document, { cards: true });
  const cardBlock = blocks.find((block) => block.kind === "card");
  assert.equal(cardBlock.evidenceStatus, "Checked by you");
  assert.equal(cardBlock.reason, LOOK_REASON);
  assert.equal(cardBlock.tone, "amber");
});

test("Mark as final names the checked count, and a Final save cannot change the mark", () => {
  const statements = [
    row(LOOK),
    row(RED, {
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      combinedVerdict: { state: "conflicts", tone: "red", label: "Conflicts with the source" },
    }),
  ];
  const text = `${LOOK} ${RED}`;
  const state = {
    draftText: text,
    versions: [{
      id: "v1",
      versionNumber: 1,
      text,
      review: { analysisResult: { ok: true, statements }, statementRows: statements },
    }],
    checkedByYou: { [checkedByYouKey(LOOK)]: true },
  };
  assert.equal(checkedByYouCountFromState(state, state.versions[0]), 1);
  assert.equal(reviewCondition(state, "v1", { redCount: 1, checkedCount: 1 }).sentence, "Reviewed. 1 red card open. 1 sentence checked by the writer.");
  const locked = guardFinalSave(state, { ...state, checkedByYou: {} }, [{ action: "mark_final", versionId: "v1" }]);
  assert.equal(locked.ok, false);
  assert.equal(locked.error, "final_locked");
  assert.equal(locked.fields.includes("checked_by_you"), true);
});
