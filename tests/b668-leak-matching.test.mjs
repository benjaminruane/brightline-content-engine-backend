/**
 * B668. Past-text leak check uses Review's figure, date and name matching.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { elementFound, extractElements } from "../lib/qc/b394-elements.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { leakCheck } from "../lib/past-finals.mjs";

const STAMP = "81fb402ada31691b";

const PAST = {
  reviewId: "shopify-past",
  title: "Shopify reporting commentary",
  investments: ["Shopify"],
  outputType: "other_update",
  outputLabel: "reporting commentary",
  markedAt: "2010-10-12T00:00:00.000Z",
  asAt: "",
  text: [
    "We invested 5 million at a 25 million pre-money for 20% fully diluted",
    "with nearly 10,000 customers after twelve months,",
    "generating 5.5 million ARR and a 132 million valuation.",
    "The Ostara European desk led the round.",
  ].join(" "),
};

const SOURCES = [
  "BVP investment memo, 12 October 2010.",
  "We invested $5mm at a $25mm pre-money for 20% on a fully-diluted basis",
  "with nearly 10,000 customers a year ago, generating ~$5.5mm ARR and a $132mm valuation.",
].join(" ");

const DRAFT = [
  "We invested $5 million at a $25 million pre-money for 20% fully diluted",
  "with nearly 10,000 customers after twelve months,",
  "generating $5.5 million ARR and a $132 million valuation.",
].join(" ");

describe("B668 past-text leak matching", () => {
  it("keeps the pipeline stamp", () => {
    assert.equal(reviewContentStamp(), STAMP);
  });

  it("does not note Shopify figures and names that Review already matches", () => {
    const leaks = leakCheck({ draft: DRAFT, finals: [PAST], sourcesText: SOURCES });
    const phrases = leaks.map((row) => row.phrase);
    assert.equal(phrases.some((phrase) => /5 million|25 million|20%|10,000|5\.5 million|132 million/i.test(phrase)), false);
    for (const element of extractElements(DRAFT, DRAFT, SOURCES)) {
      if (element.kind !== "figure" && element.kind !== "name") continue;
      if (/twelve/i.test(element.surface)) continue;
      assert.equal(elementFound(element, SOURCES), true, element.surface);
    }
  });

  it("still notes twelve months when Review does not equate it to a year ago", () => {
    const leaks = leakCheck({ draft: DRAFT, finals: [PAST], sourcesText: SOURCES });
    assert.equal(leaks.some((row) => /twelve months/i.test(row.phrase)), true);
    const twelve = extractElements(DRAFT, DRAFT, SOURCES).find((element) => /twelve/i.test(element.surface));
    assert.ok(twelve);
    assert.equal(elementFound(twelve, SOURCES), false);
  });

  it("notes a figure that is in the past final and the draft but absent from today's sources", () => {
    const leaks = leakCheck({
      draft: `${DRAFT} Ostara European joined as lead.`,
      finals: [PAST],
      sourcesText: SOURCES,
    });
    assert.equal(leaks.some((row) => /Ostara European/i.test(row.phrase)), true);
    assert.equal(leaks.some((row) => /5 million|25 million|132 million/i.test(row.phrase)), false);
  });

  it("notes a date from a past final that today's sources do not cover", () => {
    const leaks = leakCheck({
      draft: "The round closed on 28 November 2026.",
      finals: [{ ...PAST, text: "The round closed on 28 November 2026 under Ostara European." }],
      sourcesText: "The note is dated November 2026.",
    });
    assert.equal(leaks.some((row) => /28 November 2026/i.test(row.phrase)), true);
  });

  it("treats a covering source date and an embedded name as present", () => {
    const sources = "Press release, 2 December 2026. Halden Group announces a EUR 35 million investment in Brightwell Dental.";
    const leaks = leakCheck({
      draft: "During Halden Group completed the sale on 2 December 2026.",
      finals: [{
        ...PAST,
        investments: ["Lindqvist Marine"],
        text: "During Halden Group the holding was described on 2 December 2026.",
      }],
      sourcesText: sources,
    });
    assert.equal(leaks.some((row) => /halden group/i.test(row.phrase)), false);
    assert.equal(leaks.some((row) => /2 December 2026/i.test(row.phrase)), false);
  });
});
