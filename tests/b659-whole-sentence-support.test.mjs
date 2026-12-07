/**
 * B659. Whole-sentence support, named gaps, status only when draft claims more.
 * P3/P4 deterministic. P1/P2/P5 mocked-reading. B657a approximations still pass separately.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";

import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import {
  checksDisagreeGoesGreen,
  composeBackedAndGapReason,
  everyReadingFactMatched,
} from "../lib/qc/b595-card-rules.mjs";
import { completionEffect, shownState } from "../lib/qc/shown-verdict.mjs";
import {
  claimedTransactionStatus,
  decideTransactionStatus,
  inferredSourceStatus,
} from "../lib/qc/transaction-status.mjs";
import { sourceStatesDone } from "../lib/qc/transaction-state.mjs";
import { unsupportedClaimSpans } from "../lib/qc/claim-coverage.mjs";
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SEEN = JSON.parse(
  readFileSync(path.join(ROOT, "fixtures/b659/seen-cases.json"), "utf8"),
).cases;

function caseById(id) {
  return SEEN.find((row) => row.id === id);
}

describe("B659 P3 status only when draft claims more", () => {
  test("SEEN 3: source completed + draft completed → no status question", () => {
    const row = caseById(3);
    assert.equal(claimedTransactionStatus(row.sentence), "Completed");
    assert.equal(inferredSourceStatus(row.source), "Completed");
    const ruling = decideTransactionStatus({
      statement: row.sentence,
      sourceText: row.source,
      subject: "Lindqvist Marine",
      eventType: "EXIT",
    });
    assert.equal(ruling.needsConfirm, false);
    assert.equal(ruling.statusDependent, false);
  });

  test("SEEN 4: source announces investment + draft agreed → no status question", () => {
    const row = caseById(4);
    assert.equal(claimedTransactionStatus(row.sentence), "Signed or agreed");
    assert.equal(inferredSourceStatus(row.source), "Signed or agreed");
    const ruling = decideTransactionStatus({
      statement: row.sentence,
      sourceText: row.source,
      subject: "Brightwell Dental",
      eventType: "NEW_DIRECT",
    });
    assert.equal(ruling.needsConfirm, false);
    assert.equal(ruling.statusDependent, false);
  });

  test("draft completed against recommend-only source still asks", () => {
    const ruling = decideTransactionStatus({
      statement: "We completed the investment in Brightwell Dental.",
      sourceText: "The committee recommends an investment in Brightwell Dental.",
      subject: "Brightwell Dental",
      eventType: "NEW_DIRECT_INVESTMENT",
      judgeLaterStage: true,
    });
    assert.equal(ruling.statusDependent, true);
    assert.equal(ruling.needsConfirm, true);
    assert.match(ruling.reason, /recommend|complet/i);
  });

  test("completionEffect stays quiet when the source already states done", () => {
    const row = caseById(3);
    const card = {
      statement: row.sentence,
      sourceCorpus: row.source,
      primaryExcerpt: "Halden Group completed the sale of its stake in Lindqvist Marine",
      readingNote: { bucket: "none", text: "The source supports the sentence.", completion: "pending" },
      statementVerdict: { state: "nothing_raised" },
    };
    assert.equal(sourceStatesDone(card), true);
    assert.equal(completionEffect(card), "");
  });
});

describe("B659 P4 status never replaces other findings", () => {
  test("SEEN 5: beyond description survives completionEffect and exit gate keeps both", () => {
    const row = caseById(5);
    const card = {
      statement: row.sentence,
      sourceCorpus: row.source,
      displayVerdict: "supported_partial",
      sentenceState: "beyond",
      statementVerdict: { state: "beyond", setBy: { branch: "statementVerdict" } },
      shownReason: 'The source does not support "a leading cloud-based SaaS platform for merchants".',
      evidenceSummary: 'The source does not support "a leading cloud-based SaaS platform for merchants".',
      readingNote: {
        bucket: "beyond",
        text: 'The source does not support "cloud-based SaaS platform".',
        completion: "pending",
      },
      unmatchedElements: [{ surface: "cloud-based SaaS platform" }],
      matchExplanations: [{
        classification: "partially_confirmed",
        explanation: 'Confirms Shopify but does not state "cloud-based SaaS platform".',
      }],
    };
    assert.equal(completionEffect(card), "");
    assert.equal(shownState(card), "beyond");

    const gated = applyExitGate(card, {
      subject: "Shopify",
      eventType: "NEW_DIRECT_INVESTMENT",
    });
    const reason = String(gated.shownReason || "");
    assert.match(reason, /cloud-based SaaS|SaaS platform/i);
    assert.notEqual(gated.sentenceState, "nothing_raised");
    if (gated.statusNeedsConfirm) {
      assert.match(reason, /cloud-based SaaS|SaaS platform/i);
      assert.doesNotMatch(reason, /Confirm its status below/i);
    }
  });
});

describe("B659 P1 / P2 / P5 mocked reading", () => {
  test("SEEN 1: furniture title is not support; exit gate demotes quiet card", () => {
    const row = caseById(1);
    const title = "Norvane Health valuation memo, as at 30 September 2026.";
    const card = {
      statement: row.sentence,
      sourceCorpus: row.source,
      primaryExcerpt: title,
      primaryExcerptText: title,
      displayVerdict: "supported_full",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      shownReason: "The source supports the sentence.",
      readingNote: { bucket: "none", text: "The source supports the sentence.", completion: "none" },
      readingFacts: [],
      matchExplanations: [{ classification: "confirmed", explanation: "Confirms the memo title." }],
    };
    const gated = applyExitGate(card, {});
    assert.notEqual(gated.sentenceState, "nothing_raised");
    assert.match(String(gated.shownReason || ""), /does not support|title line|embed the new clinics/i);
  });

  test("SEEN 2: beyond reading with named gap does not green via Rule B", () => {
    const row = caseById(2);
    const card = {
      statement: row.sentence,
      displayVerdict: "supported_full",
      readingNote: {
        bucket: "beyond",
        text: `The source does not support "${row.unbacked}".`,
      },
      readingFacts: [],
      unmatchedElements: [{ surface: row.unbacked }],
      matchExplanations: [{
        classification: "confirmed",
        explanation: "Confirms Meridal Foods traded in line with plan.",
      }],
    };
    assert.equal(checksDisagreeGoesGreen(card), false);
    assert.equal(everyReadingFactMatched(card), false);
  });

  test("SEEN 2: claim coverage demotes a quiet half-backed sentence", () => {
    const row = caseById(2);
    const gaps = unsupportedClaimSpans(row.sentence, row.source);
    assert.ok(gaps.length > 0);
    assert.match(gaps.join(" "), /stable performance|elsewhere|portfolio/i);
    const gated = applyExitGate({
      statement: row.sentence,
      sourceCorpus: row.source,
      displayVerdict: "supported_full",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      shownReason: "The source supports the sentence.",
      readingNote: { bucket: "none", text: "which supports the sentence.", completion: "none" },
      matchExplanations: [{ classification: "confirmed", explanation: "Confirms Meridal Foods." }],
      primaryExcerpt: "Meridal Foods continued to trade in line with plan.",
    }, {});
    assert.equal(gated.sentenceState, "nothing_raised");
    assert.match(String(gated.shownReason || ""), /supports the sentence/i);
  });

  test("SEEN 6: reason names backed figures and the unbacked description", () => {
    const row = caseById(6);
    const card = {
      statement: row.sentence,
      displayVerdict: "supported_partial",
      sentenceState: "beyond",
      statementVerdict: { state: "beyond" },
      readingFacts: [
        { kind: "figure", surface: "7%", status: "matched" },
        { kind: "figure", surface: "EUR 62 million", status: "matched" },
        { kind: "name", surface: "Norvane Health", status: "matched" },
      ],
      unmatchedElements: [{ surface: row.unbacked }],
      readingNote: {
        bucket: "beyond",
        text: `The source supports the 7% revaluation to EUR 62 million, but not "${row.unbacked}".`,
      },
      matchExplanations: [{
        classification: "partially_confirmed",
        explanation: `Confirms 7% and EUR 62 million but does not state "${row.unbacked}".`,
      }],
      shownReason: "Nothing in the source addresses this.",
      primaryExcerpt: "The investment was revalued upward by 7% to EUR 62 million.",
      primaryExcerptText: "The investment was revalued upward by 7% to EUR 62 million.",
    };
    const composed = composeBackedAndGapReason(card, row.sentence);
    assert.match(composed, /^Not found in the source:/);
    assert.match(composed, /outpatient physiotherapy|Netherlands and Belgium/i);
    assert.doesNotMatch(composed, /7%/);
    assert.doesNotMatch(composed, /^Nothing in the source addresses this/i);

    const gated = applyExitGate({
      ...card,
      shownReason: composed,
      evidenceSummary: composed,
    }, {});
    const reason = String(gated.shownReason || "");
    assert.doesNotMatch(reason, /^Nothing in the source addresses this\.?$/i);
    assert.match(reason, /7%|EUR 62 million|supports/i);
    assert.match(reason, /outpatient physiotherapy|Netherlands and Belgium|does not support/i);
    assert.notEqual(gated.sentenceState, "nothing_raised");
  });

  test("good catches stay beyond with mocked beyond reading", () => {
    for (const id of [7, 8]) {
      const row = caseById(id);
      const card = {
        statement: row.sentence,
        sourceCorpus: row.source,
        displayVerdict: "not_supported",
        sentenceState: "beyond",
        statementVerdict: { state: "beyond" },
        shownReason: "The sentence goes beyond the source.",
        readingNote: { bucket: "beyond", text: "The sentence goes beyond the source.", completion: "none" },
        matchExplanations: [{
          classification: "no_support",
          explanation: "Nothing in the source supports this characterisation.",
        }],
      };
      const gated = applyExitGate(card, {});
      assert.notEqual(gated.sentenceState, "nothing_raised", row.name);
      assert.match(String(gated.sentenceLabel || gated.shownReason || ""), /beyond|not in the source|Goes beyond/i);
    }
  });
});
