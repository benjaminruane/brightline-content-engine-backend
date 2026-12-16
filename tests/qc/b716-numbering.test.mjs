/**
 * B716. Claim cards stay S1 to Sn. Consistency links use a separate line id.
 * A line with no card is the headline or a short quote, never an S number.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "vitest";
import {
  CONSISTENCY_INSTRUCTION,
  bindConsistencyPairs,
  consistencyLines,
} from "../../lib/qc/consistency.mjs";

const NORVANE = consistencyLines(
  [
    {
      index: 0,
      text: "In September 2026, we revalued our investment in Norvane Health, a portfolio company that operates outpatient physiotherapy clinics in the Netherlands and Belgium, upward by 7% to EUR 62 million.",
      charStart: 18,
      charEnd: 220,
    },
    {
      index: 1,
      text: "The higher valuation reflects EBITDA growth of 12% year on year, supported by continued expansion of the clinic network and rising patient demand.",
      charStart: 221,
      charEnd: 370,
    },
  ],
  [{ text: "Dear Investors,", charStart: 0, charEnd: 16 }],
);

const CALLOWAY = consistencyLines(
  [
    {
      index: 0,
      text: "NAV rose 8.4% in the quarter, from EUR 380 million at 30 June to EUR 412 million at 30 September.",
      charStart: 42,
      charEnd: 140,
    },
  ],
  [{ text: "Calloway NAV up 12% in the third quarter", charStart: 0, charEnd: 41 }],
);

describe("B716 numbering", () => {
  test("Norvane cards start at S1 when a salutation was dropped", () => {
    const dropped = NORVANE.find((row) => row.dropped);
    const cards = NORVANE.filter((row) => row.statementIndex != null);
    assert.equal(dropped.name, "Dear Investors,");
    assert.equal(/^S\d+$/.test(dropped.name), false);
    assert.equal(dropped.id, "L1");
    assert.equal(cards[0].name, "S1");
    assert.equal(cards[0].id, "L2");
    assert.equal(cards[1].name, "S2");
    assert.deepEqual(cards.map((row) => row.name), ["S1", "S2"]);
  });

  test("the Calloway headline pair is named the headline, not an S number", () => {
    const headline = CALLOWAY.find((row) => row.dropped);
    const body = CALLOWAY.find((row) => row.statementIndex === 0);
    assert.equal(headline.name, "the headline");
    assert.equal(/^S\d+$/.test(headline.name), false);
    assert.equal(body.name, "S1");
    const bound = bindConsistencyPairs({
      pairs: [{
        leftId: "L1",
        rightId: "L2",
        leftQuote: "12%",
        rightQuote: "8.4%",
        note: "This says 12%; the other line says 8.4%.",
        kind: "fact",
      }],
    }, CALLOWAY, {});
    assert.equal(bound.pairs[0].leftName, "the headline");
    assert.equal(bound.pairs[0].rightName, "S1");
    assert.match(CONSISTENCY_INSTRUCTION, /The same entity named two different ways is a pair, for example Haldor Wind in one line and Haldor Energy in another, when they are plainly the same company\./);
  });

  test("an old stored review keeps S1 and S2 from the claim index", () => {
    const statements = [
      {
        text: "Northwharf Pantry served 200 neighbours in October and raised GBP 8,000 at the autumn supper on 4 October 2026.",
        qcCard: { index: 0, draftSpan: { startChar: 0, endChar: 111 } },
      },
      {
        text: "The pantry guarantees a meal for every child in the city.",
        qcCard: { index: 1, draftSpan: { startChar: 112, endChar: 169 } },
      },
    ];
    assert.equal(statements.some((row) => row.lineId), false);
    const lines = consistencyLines(statements.map((row) => ({
      index: row.qcCard.index,
      text: row.text,
      charStart: row.qcCard.draftSpan.startChar,
      charEnd: row.qcCard.draftSpan.endChar,
    })), []);
    assert.deepEqual(lines.map((row) => row.name), ["S1", "S2"]);
    assert.deepEqual(statements.map((row) => `S${row.qcCard.index + 1}`), ["S1", "S2"]);
  });

  test("the regenerated Northwharf review numbers its two cards S1 and S2", () => {
    const saved = JSON.parse(readFileSync(new URL("../../lib/examples/saved/northwharf-update.json", import.meta.url), "utf8"));
    const statements = saved.review.statements;
    assert.equal(statements.length, 2);
    assert.equal(statements.some((row) => row.lineId), false);
    assert.deepEqual((saved.review.consistency?.lines || []).map((row) => row.name), ["S1", "S2"]);
    assert.deepEqual(statements.map((row) => `S${row.qcCard.index + 1}`), ["S1", "S2"]);
  });
});
