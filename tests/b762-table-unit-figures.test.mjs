/**
 * B762. A figure stated in a table with its unit or scale in a row or column
 * label counts as found. A judge none is not overruled when the confirmed
 * passage holds that figure. A table passage that holds the cited row is not
 * blanked for starting with a header.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { extractElements, elementFound, passageHoldsFact } from "../lib/qc/b394-elements.mjs";
import { buildFacts } from "../lib/qc/reading-contract.mjs";
import { statementVerdict } from "../lib/qc/statement-verdict.mjs";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import { clearUnaddressedExcerpt } from "../lib/qc/b603-card-rules.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const Q2 = readFileSync(
  path.join(ROOT, "../scripts/diagnostic/sources/drafting/35_kestrel_q2_2026_report.txt"),
  "utf8",
);
const TABLE = [
  "KEY FIGURES                       30 Jun 2026     31 Mar 2026",
  "Net asset value (EUR m)                   678             652",
  "Net IRR                                  15.9%           15.4%",
].join("\n");
const S12 = "At 30 June 2026 the fund's net asset value stood at EUR 678 million.";
const S12_PLANTED = "At 30 June 2026 the fund's net asset value stood at EUR 652 million.";
const S13 = "The fund reports a net IRR of 15.9 percent.";
const MISSING = "At 30 June 2026 the fund's net asset value stood at EUR 999 million.";

function figureOf(statement) {
  return extractElements(statement, statement, Q2).find((element) => element.kind === "figure");
}

describe("B762 table unit figures", () => {
  test("bare 678 under (EUR m) counts as EUR 678 million", () => {
    assert.equal(elementFound(figureOf(S12), Q2), true);
    const facts = buildFacts({ statement: S12, draft: S12, sourceText: Q2 });
    const figure = facts.find((fact) => fact.kind === "figure");
    assert.equal(figure.status, "matched");
    assert.match(figure.extract, /Net asset value \(EUR m\)/);
  });

  test("the planted 652 figure is in the table, and a truly absent figure stays missing", () => {
    assert.equal(elementFound(figureOf(S12_PLANTED), Q2), true);
    assert.equal(elementFound(figureOf(MISSING), Q2), false);
    assert.equal(elementFound(figureOf(S13), Q2), true);
  });

  test("a prose percent is not inherited from a nearby percent figure", () => {
    const source = "HPC has grown revenue from EUR 312 million in 2020 to EUR 587 million in 2024, a compound annual growth rate of 17.1%.";
    const figure = extractElements("a compound annual rate of 17%.", "a compound annual rate of 17%.", source)
      .find((element) => element.kind === "figure");
    assert.equal(elementFound(figure, source), false);
  });

  test("a column label carrying the unit also counts", () => {
    const source = "Item          EUR m\nHoldings        678\n";
    assert.equal(elementFound(figureOf(S12), source), true);
  });

  test("a judge none is not overruled when the confirmed passage holds the figure", () => {
    const facts = [{ kind: "figure", surface: "EUR 678 million", status: "not_found" }];
    const note = { bucket: "none", text: "The Q2 2026 report gives net asset value of EUR 678 million at 30 June 2026, in line with the sentence." };
    const overruled = statementVerdict({ facts, note, entries: [], statement: S12 });
    assert.equal(overruled.state, "not_in_source");
    const held = statementVerdict({ facts, note, entries: [], statement: S12, passage: TABLE });
    assert.equal(held.state, "nothing_raised");
    assert.equal(passageHoldsFact(facts[0], TABLE), true);
  });

  test("a truly missing figure still stays not in the source", () => {
    const facts = [{ kind: "figure", surface: "EUR 999 million", status: "not_found" }];
    const note = { bucket: "none", text: "The source supports the sentence." };
    const verdict = statementVerdict({ facts, note, entries: [], statement: MISSING, passage: TABLE });
    assert.equal(verdict.state, "not_in_source");
  });

  test("a KEY FIGURES excerpt that holds the NAV row is not blanked", () => {
    const card = {
      statement: S12,
      sentenceState: "not_in_source",
      statementVerdict: { state: "not_in_source" },
      readingNote: { bucket: "none", text: "The Q2 2026 report gives net asset value of EUR 678 million at 30 June 2026." },
      shownReason: "The Q2 2026 report gives net asset value of EUR 678 million at 30 June 2026.",
      primaryExcerpt: TABLE,
      sourceQuote: TABLE,
    };
    const next = clearUnaddressedExcerpt(card);
    assert.equal(next.excerptAbsent === true, false);
    assert.match(String(next.primaryExcerpt || next.primaryExcerptText || ""), /678/);
  });

  test("exit gate keeps judge none when the passage holds the table figure", () => {
    const card = {
      statement: S12,
      sentenceState: "not_in_source",
      displayVerdict: "supported_full",
      supportState: "supported",
      readingNote: {
        bucket: "none",
        text: "The Q2 2026 report gives net asset value of EUR 678 million at 30 June 2026, in line with the sentence.",
      },
      readingFacts: [
        { kind: "date", surface: "30 June 2026", status: "matched" },
        { kind: "figure", surface: "EUR 678 million", status: "not_found" },
      ],
      primaryExcerpt: TABLE,
      sourceQuote: TABLE,
      shownReason: "The Q2 2026 report gives net asset value of EUR 678 million at 30 June 2026, in line with the sentence.",
    };
    const next = applyExitGate(card);
    assert.equal(next.sentenceState, "nothing_raised");
    assert.match(String(next.primaryExcerpt || next.sourceQuote || ""), /678/);
  });
});
