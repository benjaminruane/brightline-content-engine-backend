/**
 * B660k. Automatic past-text selections are re-chosen; writer picks need writerPicked.
 * Press layout on every path. Outlines do not mark source facts optional.
 * No example fund/business descriptions. returns_form removed. Scorer reads House style.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { choiceFromBody, resolveSelection, selectPastFinals } from "../lib/past-finals.mjs";
import { completePastFinals } from "../lib/past-finals-draft.mjs";
import { buildBasePrompt } from "../lib/prompt-library/index.js";
import { ensurePressLayout, layOutPressRelease, separatePressReleaseHeadline } from "../lib/press-dateline.mjs";
import { STYLE_GUIDE } from "../lib/style-guide/guide.mjs";
import { WRITING_PRINCIPLES, renderPrinciples } from "../lib/style-guide/principles.mjs";
import { renderDraftStyleSection, resolveStyleChoices } from "../lib/style-guide/render.mjs";
import { READER_COPY } from "../lib/style-guide/reader-copy.mjs";
import { draftingHouseStyleText, scoreDraft } from "../scripts/diagnostic/b660h/score.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function final(overrides) {
  return {
    reviewId: "q2",
    final: true,
    textType: "DIRECT_INVESTMENT_EXIT",
    investments: ["Ostrava Pet Care"],
    asAt: "",
    markedAt: "2026-12-04T00:00:00.000Z",
    title: "reporting commentary",
    outputType: "reporting_commentary",
    outputLabel: "Reporting commentary",
    text: "In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care.",
    ...overrides,
  };
}

describe("B660k past-text writerPicked and press layout", () => {
  it("treats chosen without writerPicked as automatic same-investment selection", () => {
    const ostrava = final({ reviewId: "ostrava" });
    const lindqvist = final({
      reviewId: "lindqvist-past",
      investments: ["Lindqvist Marine"],
      text: "Lindqvist Marine exit commentary.",
    });
    const legacy = choiceFromBody({
      pastFinals: { mode: "chosen", reviewIds: ["ostrava"], writerPicked: false },
    });
    assert.equal(legacy.mode, "default");
    assert.equal(legacy.writerPicked, false);
    const picked = resolveSelection([ostrava, lindqvist], legacy, {
      investments: ["Lindqvist Marine"],
      textType: "DIRECT_INVESTMENT_EXIT",
      sourcesText: "sale of its stake in Lindqvist Marine",
    });
    assert.deepEqual(picked.map((row) => row.reviewId), ["lindqvist-past"]);
    const none = selectPastFinals({
      candidates: [ostrava],
      investments: ["Lindqvist Marine"],
      textType: "DIRECT_INVESTMENT_EXIT",
      sourcesText: "Lindqvist Marine",
    });
    assert.deepEqual(none, []);
    const writer = choiceFromBody({
      pastFinals: { mode: "chosen", reviewIds: ["ostrava"], writerPicked: true },
    });
    assert.equal(writer.mode, "chosen");
    assert.equal(writer.writerPicked, true);
    const kept = resolveSelection([ostrava], writer, {
      investments: ["Lindqvist Marine"],
      textType: "DIRECT_INVESTMENT_EXIT",
    });
    assert.equal(kept[0].reviewId, "ostrava");
  });

  it("completePastFinals reports default, not chosen, for an automatic selection", async () => {
    const past = final({
      reviewId: "same",
      investments: ["Lindqvist Marine"],
      relation: "same",
    });
    const begun = {
      block: "Past finals",
      choice: { mode: "default", reviewIds: [], writerPicked: false },
      selected: [past],
      usable: [past],
      dropped: [],
    };
    const out = await completePastFinals({
      draft: "In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion.",
      methodologyNote: "From the memo.",
      begun,
      sources: [{ text: "Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion, a strategic buyer." }],
      investment: "Lindqvist Marine",
      houseStyle: { spelling: "US", quotes: "single", resultingValues: "movement" },
      callModel: async () => ({
        text: JSON.stringify({
          carried: [],
          methodologySection: "Followed the commentary.",
          finals: [{ reviewId: "same", explanation: "Your reporting commentary was followed." }],
        }),
      }),
    });
    assert.equal(out.pastFinals.mode, "default");
    assert.equal(out.pastFinals.writerPicked, false);
    assert.deepEqual(out.pastFinals.reviewIds, []);
  });

  it("lays out a press release from fields or from a flat draft", () => {
    const fromFields = ensurePressLayout({
      headline: "Halden Group Announces Investment In Brightwell Dental",
      body: "In December 2026, Halden Group announced a EUR 35 million investment in Brightwell Dental.",
    });
    assert.match(fromFields, /^FOR IMMEDIATE RELEASE\n\nHalden Group Announces/);
    assert.match(fromFields, /\n\nIn December 2026,/);
    const flat = "FOR IMMEDIATE RELEASE Halden Group Announces Investment In Brightwell Dental In December 2026, Halden Group announced a EUR 35 million investment.";
    const laid = ensurePressLayout({}, flat);
    assert.match(laid, /^FOR IMMEDIATE RELEASE\n\n/);
    assert.match(laid, /Announces Investment In Brightwell Dental/);
    assert.equal(laid.includes("\n"), true);
    const already = layOutPressRelease({
      headline: "Halden Group Announces Investment In Brightwell Dental",
      body: "In December 2026, Halden Group announced a EUR 35 million investment.",
    });
    assert.equal(ensurePressLayout({
      headline: "Halden Group Announces Investment In Brightwell Dental",
      body: "In December 2026, Halden Group announced a EUR 35 million investment.",
    }, already), already);
    assert.equal(typeof separatePressReleaseHeadline, "function");
  });
});

describe("B660k outlines, examples, returns_form, scorer", () => {
  it("orders exit topics without marking buyer or returns as optional", () => {
    const exit = buildBasePrompt({
      eventType: "DIRECT_INVESTMENT_EXIT",
      outputType: "investor_letter",
      visibility: "complete",
    });
    assert.equal(exit.basePromptText.includes("Where space allows"), false);
    assert.equal(exit.basePromptText.includes("These points are optional"), false);
    assert.match(exit.basePromptText, /Cover, in this order:/);
    assert.match(exit.basePromptText, /the buyer, with every description today's sources give for that buyer/);
    assert.match(exit.basePromptText, /returns achieved, in the source's own terms/);
    assert.match(exit.basePromptText, /Keep each source fact unless the word limit forces a cut/);
  });

  it("does not model a fund or business description in principle examples", () => {
    const outsider = WRITING_PRINCIPLES.find((row) => row.id === "intelligent_outsider");
    assert.match(outsider.example, /today's sources or a same-investment past text/);
    assert.doesNotMatch(outsider.example, /European mid-market buyout fund/);
    const lead = WRITING_PRINCIPLES.find((row) => row.id === "lead_with_what_happened");
    assert.doesNotMatch(lead.example, /physiotherapy clinics/);
    const rendered = renderPrinciples({});
    assert.doesNotMatch(rendered, /The fund is a European mid-market buyout fund/);
  });

  it("removes returns_form from the style guide, reader copy, and drafting style section", () => {
    assert.equal(STYLE_GUIDE.some((row) => row.id === "returns_form"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(READER_COPY, "returns_form"), false);
    const section = renderDraftStyleSection(resolveStyleChoices({}));
    assert.doesNotMatch(section, /gross primary returns of 2\.5x cost/);
    assert.doesNotMatch(section, /returns_form/);
    const note = readFileSync(path.join(ROOT, "lib/qc/note-style-block.mjs"), "utf8");
    assert.doesNotMatch(note, /id: "returns_form"/);
  });

  it("scores House-style-required wording as supported and leaves portfolio company alone", () => {
    const house = resolveStyleChoices({});
    const houseText = draftingHouseStyleText(house);
    assert.doesNotMatch(houseText, /gross primary returns of 2\.5x cost/);
    const exitWithForm = scoreDraft(
      "exit",
      "In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion, a strategic buyer. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated gross primary returns of 2.1x cost and 17% IRR over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.",
      [],
      house,
    );
    assert.equal(exitWithForm.rules.R4.pass, false);
    assert.ok(exitWithForm.rules.R4.quotes.includes("gross primary returns"));
    const exitSourceTerms = scoreDraft(
      "exit",
      "In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion, a strategic buyer. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.",
      [],
      house,
    );
    assert.equal(exitSourceTerms.rules.R3.pass, true);
    assert.equal(exitSourceTerms.rules.R4.pass, true);
    const harrow = scoreDraft(
      "harrow",
      "In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%, mainly due to a markdown at portfolio company Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.",
      [],
      house,
    );
    assert.equal(harrow.rules.R4.quotes.includes("portfolio company"), false);
  });
});
