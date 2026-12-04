/**
 * B652. A conflict card shows every source figure the reason names.
 * Verdicts, colours, counts, and reasons stay as they were.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "vitest";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import { attachReasonExcerpts, excerptsForReason, sourceFiguresMissingFromPassages } from "../lib/qc/reason-excerpts.mjs";

const SAVED = path.resolve("lib/examples/saved");

const SHEET = [
  "Net IRR since inception",
  "Net IRR since inception, 31 Dec 2024: 10.8%",
  "Net IRR since inception, 31 Mar 2025: 11.2%",
].join("\n");

function s3Card() {
  return {
    index: 2,
    statement: "Net IRR since inception was 11.2 percent at 31 December 2024.",
    shownReason: "The Ostara fund KPIs sheet gives Net IRR since inception of 10.8% at 31 Dec 2024 and 11.2% at 31 Mar 2025. The sentence pairs the 11.2% figure with 31 December 2024, which the source assigns to 31 March 2025.",
    supportSpans: [{
      sourceRefId: 0,
      classification: "conflicting",
      passage: "Net IRR since inception, 31 Dec 2024: 10.8%",
    }],
    primaryRefTitle: "Ostara fund KPIs",
    primaryExcerpt: "Net IRR since inception, 31 Dec 2024: 10.8%",
  };
}

function s3Sources() {
  return [{ index: 0, displayName: "Ostara fund KPIs", label: "Ostara fund KPIs", text: SHEET }];
}

function identity(card) {
  return {
    shownReason: card?.shownReason || "",
    displayVerdict: card?.displayVerdict || null,
    supportState: card?.supportState || null,
    sentenceState: card?.sentenceState || null,
    sentenceLabel: card?.sentenceLabel || null,
    combinedVerdict: card?.combinedVerdict || null,
    editorialVerdict: card?.editorialVerdict || null,
    complianceVerdict: card?.complianceVerdict || null,
  };
}

describe("B652 both sides of a conflict", () => {
  test("the spreadsheet card shows the December line, then the March line", () => {
    const rows = excerptsForReason(s3Card(), s3Sources());
    assert.deepEqual(rows.map((row) => row.passage), [
      "Net IRR since inception, 31 Dec 2024: 10.8%",
      "Net IRR since inception, 31 Mar 2025: 11.2%",
    ]);
    assert.deepEqual(rows.map((row) => row.letter), ["A", "A"]);
    assert.equal(sourceFiguresMissingFromPassages(s3Card().shownReason, s3Sources(), rows).length, 0);
  });

  test("saved reviews show every source figure the reason names, and the verdicts stay put", () => {
    const files = readdirSync(SAVED).filter((name) => name.endsWith(".json")).sort();
    let compared = 0;
    const missing = [];
    for (const name of files) {
      const review = JSON.parse(readFileSync(path.join(SAVED, name), "utf8")).review;
      const sourceTexts = review.sources.map((source) => source.text || "");
      for (const stmt of review.statements) {
        const card = stmt.qcCard;
        const rows = excerptsForReason(card, review.sources);
        const gaps = sourceFiguresMissingFromPassages(card.shownReason || "", review.sources, rows);
        if (gaps.length) missing.push(`${name} ${card.index}: ${gaps.join(", ")}`);
        for (const row of rows) {
          const source = review.sources.find((item) => Number(item.index) === row.sourceRefId);
          assert.equal(String(source?.text || "").replace(/\s+/g, " ").includes(row.passage), true);
        }
        const attached = attachReasonExcerpts(card, review.sources);
        assert.deepEqual(identity(attached), identity(card));
        const gated = applyExitGate(card, { sourceTexts });
        const after = attachReasonExcerpts(gated, review.sources);
        assert.deepEqual(identity(after), identity(gated));
        compared += 1;
      }
    }
    console.log(`audit missing ${missing.length}`);
    console.log(`compared ${compared}`);
    assert.deepEqual(missing, []);
    assert.equal(compared, 27);
  });
});
