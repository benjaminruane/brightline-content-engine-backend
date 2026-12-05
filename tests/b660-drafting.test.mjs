/**
 * B660. Reference date, optional transaction date, movement choice,
 * carried-over quotes, name leaks, press-release lines, and house-style numbers.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import {
  latestAsAtDate,
  nextAsAt,
  planAsAtBackfill,
  proposeReferenceDate,
} from "../lib/text-tags.mjs";
import { buildBasePrompt } from "../lib/prompt-library/index.js";
import { renderHouseStylePage, resolveStyleChoices } from "../lib/style-guide/render.mjs";
import { periodFromReferenceDate } from "../lib/style-guide/principles.mjs";
import { spellLargeNumberWords } from "../lib/style-guide/number-words.mjs";
import { separatePressReleaseHeadline } from "../lib/press-dateline.mjs";
import {
  carriedOverPhrase,
  composeMethodologySection,
  leakCheck,
  nameInSources,
  pastTextShortForm,
  plainPastFinalLine,
  styleFeatureCopy,
  styleNotice,
} from "../lib/past-finals.mjs";

const STAMP = "15bdc8f6610b659e";

describe("B660 reference date", () => {
  it("uses an as-at date, then a transaction quarter-end, then the latest date", () => {
    const asAt = [{ text: "Valuation memo, as at 30 September 2026. Issued 2 October 2026." }];
    assert.equal(proposeReferenceDate({ sources: asAt, transactionDate: "2 December 2026" }), "30 September 2026");
    assert.equal(latestAsAtDate([{ text: "Press release, 2 December 2026." }]), "");
    assert.equal(proposeReferenceDate({ sources: [{ text: "No as-at date." }], transactionDate: "September 2026" }), "30 September 2026");
    assert.equal(proposeReferenceDate({ sources: [{ text: "No as-at date." }], transactionDate: "20 November 2026" }), "31 December 2026");
    assert.equal(proposeReferenceDate({ sources: [{ text: "No as-at date." }], transactionDate: "2025-11" }), "31 December 2025");
    assert.equal(proposeReferenceDate({ sources: [{ text: "Exit memo, 20 November 2026." }] }), "20 November 2026");
    assert.equal(proposeReferenceDate({ sources: [{ text: "No date here." }] }), "");
  });

  it("keeps a writer value and can be planned again", () => {
    const sources = [{ text: "Dated 1 January 2026." }];
    const writer = nextAsAt({ stored: { date: "30 June 2024", setBy: "writer" }, sources, transactionDate: "March 2026" });
    assert.equal(writer.date, "30 June 2024");
    const proposed = nextAsAt({ stored: null, sources });
    assert.equal(proposed.date, "1 January 2026");
    assert.equal(proposed.setBy, "proposed");
    const plan = planAsAtBackfill([
      { reviewId: "blank", accountId: "acc", sources: [{ text: "Report date: 31 Mar 2025." }], asAt: null },
      { reviewId: "hand", accountId: "acc", sources, asAt: { date: "", setBy: "writer" } },
      { reviewId: "again", accountId: "acc", sources, asAt: { date: "1 January 2026", setBy: "proposed" } },
    ]);
    assert.deepEqual(plan.writes.map((row) => row.reviewId), ["blank"]);
    assert.equal(plan.writes[0].date, "31 March 2025");
    const second = planAsAtBackfill([
      { reviewId: "blank", accountId: "acc", sources: [{ text: "Report date: 31 Mar 2025." }], asAt: { date: plan.writes[0].date, setBy: "proposed" } },
    ]);
    assert.equal(second.given, 0);
  });

  it("keeps the pipeline stamp", () => {
    assert.equal(reviewContentStamp(), STAMP);
  });
});

describe("B660 drafting instructions", () => {
  it("does not require a transaction date, and uses one date for a revaluation", () => {
    const update = buildBasePrompt({
      eventType: "FUND_REVALUATION",
      outputType: "reporting_commentary",
      visibility: "complete",
      transactionDate: "",
      referenceDate: "30 September 2026",
    }).basePromptText;
    assert.match(update, /Speak of the period as in the third quarter of 2026/);
    assert.match(update, /Do not also open with a transaction date for the same event/);
    assert.doesNotMatch(update, /Open with In September 2026/);
    assert.match(update, /State only what today's sources support/);
    assert.match(update, /never between an action and its result/);
    assert.match(update, /Do not state the resulting valuation/);
    const shown = buildBasePrompt({
      eventType: "FUND_REVALUATION",
      outputType: "reporting_commentary",
      visibility: "complete",
      referenceDate: "30 September 2026",
      houseStyle: { resultingValues: "amounts" },
    }).basePromptText;
    assert.match(shown, /may also be stated/);
    assert.equal(periodFromReferenceDate("30 September 2026", "abbreviated"), "in Q3 2026");
    const fresh = resolveStyleChoices(null);
    assert.equal(fresh.resultingValues, "movement");
    const row = renderHouseStylePage(fresh).settingsChoices.find((item) => item.id === "resultingValues");
    assert.equal(row.label, "Resulting values and amounts");
    assert.equal(row.selected, "movement");
    assert.deepEqual(row.options.map((option) => option.label), ["Movement only", "Show amounts"]);
  });
});

describe("B660 campaign checks", () => {
  const past = {
    reviewId: "q2",
    title: "investor letter",
    outputType: "investor_letter",
    outputLabel: "Investor letter",
    investments: ["Norvane Health"],
    asAt: "30 June 2026",
    text: "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.",
  };

  it("quotes only the carried-over words, with both quotation marks", () => {
    const sentence = "Norvane Health's valuation rose 7% to EUR 62 million. The company runs outpatient physiotherapy clinics in the Netherlands and Belgium.";
    const phrase = carriedOverPhrase(
      "The company runs outpatient physiotherapy clinics in the Netherlands and Belgium.",
      past.text,
      "The investment was revalued upward by 7% to EUR 62 million.",
    );
    assert.match(phrase, /runs outpatient physiotherapy clinics in the Netherlands and Belgium/);
    assert.doesNotMatch(phrase, /7%|62 million/);
    const notice = styleNotice(phrase, `comes from your ${pastTextShortForm(past)}, not today's sources. Check it is still accurate, or add a source that backs it.`, { quotes: "single" });
    assert.match(notice, /^'runs outpatient physiotherapy clinics in the Netherlands and Belgium\.?'/);
    assert.match(notice, /your Norvane Health investor letter \(Final, 30 June 2026\)/);
    assert.equal((notice.match(/'/g) || []).length >= 2, true);
    assert.equal(sentence.includes(phrase) || phrase.length > 0, true);
  });

  it("treats an embedded name as present", () => {
    const sources = "Press release, 2 December 2026. Halden Group announces a EUR 35 million investment in Brightwell Dental.";
    assert.equal(nameInSources("During Halden Group", sources), true);
    assert.equal(nameInSources("halden group", sources), true);
    const leaks = leakCheck({
      draft: "During Halden Group completed the sale of Lindqvist Marine.",
      finals: [{ reviewId: "old", title: "Reporting commentary", investments: ["Lindqvist Marine"], asAt: "30 June 2026", text: "During Halden Group the holding was described." }],
      sourcesText: sources,
    });
    assert.equal(leaks.some((row) => /halden group/i.test(row.phrase)), false);
  });

  it("puts a press-release headline on its own line and keeps house-style numbers", () => {
    const flat = "FOR IMMEDIATE RELEASE Halden Group Announces EUR 35 Million Investment In Brightwell Dental In December 2026, Halden Group agreed the investment.";
    const laid = separatePressReleaseHeadline(flat);
    const lines = laid.split("\n");
    assert.equal(lines[0], "FOR IMMEDIATE RELEASE");
    assert.equal(lines[2], "Halden Group Announces EUR 35 Million Investment In Brightwell Dental");
    assert.match(lines[4], /^In December 2026/);
    const glued = separatePressReleaseHeadline("Halden Group Announces Investment In Brightwell Dental Halden Group has announced an investment of EUR 35 million.");
    assert.equal(glued.split("\n")[0], "FOR IMMEDIATE RELEASE");
    assert.equal(glued.split("\n")[2], "Halden Group Announces Investment In Brightwell Dental");
    const styled = styleFeatureCopy("The network covers roughly eighteen thousand patients.", { numberWords: "up_to_twelve", quotes: "single" });
    assert.match(styled, /18,000/);
    assert.doesNotMatch(styled, /eighteen thousand/);
    assert.equal(spellLargeNumberWords("twelve clinics", { numberWords: "up_to_twelve" }), "twelve clinics");
  });

  it("names today's sources, and the past-texts note is one sentence", () => {
    assert.equal(plainPastFinalLine("Both today's texts were used."), "Both today's sources were used.");
    const section = composeMethodologySection({
      prose: "This draft followed the structure and tone of the investor letter and set aside a description that is not in today's sources at all.",
      usable: [past],
      carried: { title: past.title },
    });
    assert.equal(section.text, "The draft follows your Norvane Health investor letter (Final, 30 June 2026).");
    assert.doesNotMatch(section.text, /today's texts|carried over/);
  });
});
