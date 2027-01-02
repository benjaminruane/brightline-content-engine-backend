/**
 * B762. A line that only repeats a name already in the other line is never
 * an inconsistency. Two different names for the same entity still pair.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { pairRepeatsSameName } from "../lib/qc/consistency.mjs";

const HARBOUR_LINES = [
  { id: "L2", text: "Halden Group is a limited partner in Kestrel Partners Fund IV." },
  { id: "L17", text: "Halden Group" },
];

const CALLOWAY_LINES = [
  { id: "L3", text: "In July the Fund acquired Haldor Wind, an onshore wind operator with sites in Denmark, from its founders." },
  { id: "L4", text: "Haldor Energy, acquired from its founders in July, operates in Denmark." },
];

describe("B762 signature pairs", () => {
  test("S1 paired with the signature Halden Group is dropped", () => {
    assert.equal(pairRepeatsSameName({
      leftId: "L2",
      rightId: "L17",
      leftQuote: "Halden Group is a limited partner in Kestrel Partners Fund IV.",
      rightQuote: "Halden Group",
      subject: "name",
    }, HARBOUR_LINES), true);
  });

  test("a salutation that only repeats the name already in the claim is dropped", () => {
    const lines = [
      { id: "L1", text: "Dear Halden Group," },
      { id: "L2", text: "Halden Group is a limited partner in Kestrel Partners Fund IV." },
    ];
    assert.equal(pairRepeatsSameName({ leftId: "L1", rightId: "L2" }, lines), true);
  });

  test("two different names for the same entity still pair", () => {
    assert.equal(pairRepeatsSameName({
      leftId: "L3",
      rightId: "L4",
      leftQuote: "Haldor Wind",
      rightQuote: "Haldor Energy, acquired from its founders in July, operates in Denmark.",
      subject: "name",
    }, CALLOWAY_LINES), false);
  });

  test("Calloway figure pairs are not treated as repeated names", () => {
    const lines = [
      { id: "L1", text: "NAV up 12% in the third quarter." },
      { id: "L2", text: "NAV rose 8.4% in the quarter, from EUR 380 million at 30 June to EUR 412 million at 30 September." },
    ];
    assert.equal(pairRepeatsSameName({
      leftId: "L1",
      rightId: "L2",
      leftQuote: "NAV up 12% in the third quarter",
      rightQuote: "NAV rose 8.4% in the quarter",
    }, lines), false);
  });
});
