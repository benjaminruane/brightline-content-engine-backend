/**
 * B732. Newly stored reviewer notes carry no code-built count sentence.
 * Count labels say inconsistency. Export cards keep a payload Clean line,
 * and summary count lines can carry a mark.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import {
  applyConsistencyToNote,
  consistencyCountCopy,
  consistencyFallbackNote,
} from "../lib/qc/consistency.mjs";
import { exportBlocks, exportLines } from "../lib/export/export-blocks.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPEN = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea.json"), "utf8"));
const ACCEPTED = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), "utf8"));
const SECTIONS = { reviewSummary: true, draft: true, cards: true, note: true, sources: true };

const PAIRS = [
  { kind: "fact", leftName: "the headline", rightName: "S3", leftQuote: "12%", rightQuote: "8.4%", id: "c1", note: "12% against 8.4%." },
  { kind: "fact", leftName: "S4", rightName: "S5", leftQuote: "Haldor Wind", rightQuote: "Haldor Energy", id: "c2", note: "Two names." },
  { kind: "fact", leftName: "S3", rightName: "S9", leftQuote: "EUR 412 million", rightQuote: "EUR 421 million", id: "c3", note: "Two NAV figures." },
  { kind: "judgement", leftName: "S2", rightName: "S10", leftQuote: "a strong quarter", rightQuote: "a difficult quarter", id: "c4", note: "Two characterisations." },
];

describe("B732 stored note and count labels", () => {
  test("count labels say inconsistency", () => {
    assert.equal(consistencyCountCopy(1), "1 inconsistency");
    assert.equal(consistencyCountCopy(3), "3 inconsistencies");
  });

  test("a newly stored shown note has no appended count sentence", () => {
    const stored = applyConsistencyToNote({
      writerFeedback: "The draft needs a pass on the figures.",
      writerFeedbackStatus: "shown",
    }, PAIRS);
    assert.equal(stored.writerFeedback, "The draft needs a pass on the figures.");
    assert.equal(/consistency issue/.test(stored.writerFeedback), false);
    assert.equal(/inconsistenc/.test(stored.writerFeedback), false);
    assert.equal(/mixed message in the draft/.test(stored.writerFeedback), false);
  });

  test("a withheld note lists each pair and stores no count sentence", () => {
    const stored = applyConsistencyToNote({
      writerFeedback: null,
      writerFeedbackStatus: "withheld",
    }, PAIRS);
    assert.equal(stored.writerFeedbackStatus, "shown");
    assert.match(stored.writerFeedback, /Consistency: the headline and S3/);
    assert.match(stored.writerFeedback, /Mixed message: S2 and S10/);
    assert.equal(/consistency issue/.test(stored.writerFeedback), false);
    assert.equal(/in the draft/.test(stored.writerFeedback), false);
    assert.equal(consistencyFallbackNote(PAIRS), stored.writerFeedback);
  });
});

describe("B732 export Clean line and live note", () => {
  test("open and accepted payloads carry the live count sentences and a Clean line on every card", () => {
    assert.match(OPEN.reviewerNote, /There are 3 inconsistencies in the draft\. There is 1 mixed message in the draft\.$/);
    assert.equal(OPEN.reviewerNote.includes("consistency issue"), false);
    assert.match(ACCEPTED.reviewerNote, /There is 1 inconsistency in the draft\. There is 1 mixed message in the draft\.$/);
    assert.equal(ACCEPTED.reviewerNote.includes("consistency issue"), false);
    for (const doc of [OPEN, ACCEPTED]) {
      assert.equal(doc.cards.length > 0, true);
      for (const card of doc.cards) {
        assert.equal(typeof card.cleanLine, "string");
        assert.match(card.cleanLine, /^Clean: /);
      }
      const blocks = exportBlocks(doc, SECTIONS);
      const cards = blocks.filter((block) => block.kind === "card");
      assert.equal(cards.length, doc.cards.length);
      cards.forEach((block, index) => {
        assert.equal(block.cleanLine, doc.cards[index].cleanLine);
      });
      const lines = exportLines(doc, SECTIONS).join("\n");
      assert.equal(lines.includes("Clean:"), true);
      assert.equal(lines.includes("consistency issue"), false);
    }
  });
});
