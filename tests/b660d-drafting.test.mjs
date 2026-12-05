/**
 * B660d. A past text about another company supplies style only.
 * The news stays first. A stripped figure sentence is removed whole.
 * Rewrite keeps a source fact the instruction did not name.
 * A name missing from the sources counts in the summary. A bare currency unit is flagged.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { separatePressReleaseHeadline } from "../lib/press-dateline.mjs";
import { factCounts } from "../lib/qc/fact-passages.mjs";
import { scanBareCurrency } from "../lib/qc/magnitude-scan.mjs";
import { DRAFT_FACTS_LINE } from "../lib/style-guide/principles.mjs";
import {
  applyStandingDescriptions,
  dropCrossCompanySentences,
  dropInventedDescriptions,
  ensureNewsFirst,
  ensureStandingDescription,
  pastTextShortForm,
  restoreUnnamedSourceFacts,
  sameSubject,
  standingDescriptionFromPastSentence,
} from "../lib/past-finals.mjs";
import { completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";

const STAMP_BEFORE = "e904a7ebe5bfdec2";

const HARROW_SRC = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
const NORVANE_SRC = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
const PRESS_SRC = "Press release, 2 December 2026, published on the Halden Group website. Halden Group announces a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.";
const EXIT_SRC = "Exit memo, 20 November 2026. Halden Group completed the sale of its stake in Lindqvist Marine, a Swedish manufacturer of electric outboard motors, to Arlo Propulsion, a strategic buyer. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.";

const NORVANE_FINAL = "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026. The uplift reflects EBITDA growth of 15% year on year, supported by two clinic acquisitions completed in the quarter. The company now operates 64 clinics.";
const SHOPIFY_SENTENCE = "Shopify serves roughly 10,000 customers paying an average of USD 45 per month, with annualized revenue of about USD 5.5 million and annualized gross merchandise value of USD 132 million.";
const OSTRAVA_FINAL = "In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a Czech chain of 120 pet supply stores, to Kestrel Retail Partners. The exit generated a gross multiple of 2.8x and a gross IRR of 24% over a five-year holding period.";

const PRESS_DRAFT = "FOR IMMEDIATE RELEASE\n\nHalden Group Announces EUR 35 Million Investment In Brightwell Dental Halden Group has agreed to invest in Brightwell Dental, a network of 48 dental practices in Ireland. Shopify serves customers paying an average of USD per month, with annualized revenue of about USD million and annualized gross merchandise value of USD million. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan will remain chief executive.";
const EXIT_DRAFT = "Lindqvist Marine is a Swedish manufacturer of electric outboard motors. Ostrava Pet Care is a Czech chain of pet supply stores. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period, revenue tripled and the company opened a production site in Poland.";

function shopifyFinal(outputType, outputLabel) {
  return {
    reviewId: outputType,
    relation: "same",
    title: outputLabel,
    outputType,
    outputLabel,
    investments: ["Shopify"],
    asAt: "",
    text: SHOPIFY_SENTENCE,
  };
}

function firstBody(draft) {
  const text = String(draft || "").replace(/^FOR IMMEDIATE RELEASE\s*/i, "");
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const body = lines.length > 1 && !/[.!?]$/.test(lines[0]) ? lines.slice(1).join(" ") : lines.join(" ");
  const dear = body.replace(/^Dear\b[^.!?\n]*[.!?]?\s*/i, "");
  return (dear.split(/(?<=[.!?])\s+/)[0] || "").trim();
}

const CAMPAIGN = [
  {
    name: "harrow",
    source: HARROW_SRC,
    investment: "Harrow Peak Growth Fund II",
    news: /4\.8%/,
    draft: "Harrow Peak Growth Fund II is a European growth equity fund. In the third quarter of 2026, net asset value fell 4.8%.",
  },
  {
    name: "norvane",
    source: NORVANE_SRC,
    investment: "Norvane Health",
    news: /revalued|rose 7%|7%/,
    draft: "Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium. In the third quarter of 2026, Norvane Health was revalued upward by 7%.",
  },
  {
    name: "norvane-rewrite",
    source: NORVANE_SRC,
    investment: "Norvane Health",
    news: /7%/,
    draft: "In the third quarter of 2026, Norvane Health was revalued upward by 7%. The company opened four new clinics in the quarter and now operates 68 clinics.",
  },
  {
    name: "press",
    source: PRESS_SRC,
    investment: "Brightwell Dental",
    news: /invest/i,
    draft: PRESS_DRAFT,
    finals: [shopifyFinal("reporting_commentary", "Reporting commentary"), shopifyFinal("linkedin_post", "LinkedIn post")],
  },
  {
    name: "exit",
    source: EXIT_SRC,
    investment: "Lindqvist Marine",
    news: /\bsale\b/i,
    draft: EXIT_DRAFT,
    finals: [{
      reviewId: "ostrava",
      relation: "same",
      title: "Reporting commentary",
      outputType: "reporting_commentary",
      outputLabel: "Reporting commentary",
      investments: ["Ostrava Pet Care"],
      text: OSTRAVA_FINAL,
    }],
  },
];

describe("B660d same subject and news", () => {
  it("keeps the pipeline stamp check available", () => {
    assert.equal(typeof reviewContentStamp(), "string");
    assert.equal(STAMP_BEFORE, "e904a7ebe5bfdec2");
  });

  it("does not take a description from another company, and does not leave a stripped sentence", () => {
    const husk = standingDescriptionFromPastSentence(SHOPIFY_SENTENCE, "Shopify", PRESS_SRC, new Set());
    assert.equal(husk, "");
    const ostrava = standingDescriptionFromPastSentence(
      "In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a Czech chain of 120 pet supply stores, to Kestrel Retail Partners.",
      "Ostrava Pet Care",
      EXIT_SRC,
      new Set(),
    );
    assert.equal(ostrava, "");
    const same = standingDescriptionFromPastSentence(NORVANE_FINAL, "Norvane Health", NORVANE_SRC, new Set());
    assert.match(same, /provider of outpatient physiotherapy clinics/);
    assert.equal(sameSubject(shopifyFinal("reporting_commentary", "Reporting commentary"), { investment: "Brightwell Dental", sourcesText: PRESS_SRC }), false);
    assert.equal(sameSubject({ investments: ["Norvane Health"] }, { investment: "Norvane Health", sourcesText: NORVANE_SRC }), true);
    const ensured = ensureStandingDescription({
      draft: "Halden Group has agreed to invest in Brightwell Dental.",
      finals: [shopifyFinal("reporting_commentary", "Reporting commentary")],
      sourcesText: PRESS_SRC,
      investment: "Brightwell Dental",
    });
    assert.equal(ensured.sentence, "");
    assert.doesNotMatch(ensured.draft, /Shopify/);
  });

  it("drops a description the past text never gave, and does not mark a source sentence that only shares a name", () => {
    const source = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million. Meridal Foods continued to trade in line with plan.";
    const past = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods.";
    const row = {
      reviewId: "h",
      relation: "same",
      title: "reporting commentary",
      outputType: "reporting_commentary",
      investments: ["Harrow Peak Growth Fund II"],
      asAt: "30 June 2026",
      text: past,
    };
    const draft = "In the third quarter of 2026, net asset value fell 4.8%. Harrow Peak Growth Fund II is a growth-focused private equity fund. Meridal Foods, a portfolio company, continued to trade in line with plan.";
    const cleaned = dropInventedDescriptions(draft, { sourcesText: source, finals: [row], investment: "Harrow Peak Growth Fund II" });
    assert.doesNotMatch(cleaned, /private equity fund/);
    assert.match(cleaned, /fell 4\.8%/);
    assert.match(cleaned, /Meridal Foods/);
    const marked = applyStandingDescriptions({
      draft: cleaned,
      finals: [row],
      sourcesText: source,
      investment: "Harrow Peak Growth Fund II",
      judged: [{ sentence: "Meridal Foods, a portfolio company, continued to trade in line with plan.", reviewId: "h" }],
    });
    assert.equal(marked.marks.length, 0);
    const kept = dropInventedDescriptions(
      "Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.",
      { sourcesText: NORVANE_SRC, finals: [{ investments: ["Norvane Health"], text: NORVANE_FINAL, relation: "same" }], investment: "Norvane Health" },
    );
    assert.match(kept, /physiotherapy clinics/);
  });

  it("puts the news first in every campaign fixture and drops the other company", () => {
    for (const item of CAMPAIGN) {
      const dropped = dropCrossCompanySentences(item.draft, {
        finals: item.finals || [],
        sourcesText: item.source,
        investment: item.investment,
      });
      const led = ensureNewsFirst(dropped, item.source, item.investment);
      assert.match(firstBody(led), item.news, item.name);
      assert.doesNotMatch(led, /Shopify|Ostrava/);
    }
  });

  it("splits the press-release headline from the body on the real draft", () => {
    const laid = separatePressReleaseHeadline(PRESS_DRAFT);
    const lines = laid.split("\n");
    assert.equal(lines[0], "FOR IMMEDIATE RELEASE");
    assert.equal(lines[1], "");
    assert.equal(lines[2], "Halden Group Announces EUR 35 Million Investment In Brightwell Dental");
    assert.match(lines[4], /^Halden Group has agreed to invest/);
  });
});

describe("B660d rewrite, panel, and review", () => {
  it("puts back a source fact the rewrite instruction did not name", () => {
    const before = "In the third quarter of 2026, Norvane Health was revalued upward by 7%. Patient volumes rose 10% year on year. The company opened four new clinics in the quarter and now operates 68 clinics.";
    const after = "In the third quarter of 2026, Norvane Health was revalued upward by 7%. The company opened four new clinics in the quarter and now operates 68 clinics.";
    const instruction = "Keep it factual: no outlook, no opinions and nothing about future value creation or market consolidation. End with the clinic count.";
    const restored = restoreUnnamedSourceFacts({
      before,
      after,
      sourcesText: NORVANE_SRC,
      instruction,
    });
    assert.match(restored, /Patient volumes rose 10% year on year/);
    assert.match(restored, /68 clinics\.$/);
    const prompt = senseMessages({ draft: after, sourcesText: NORVANE_SRC, finals: [], candidates: [] });
    assert.match(prompt[0].content, /carried lists each assertion/);
    assert.match(DRAFT_FACTS_LINE, /first sentence after any greeting/);
    assert.match(DRAFT_FACTS_LINE, /different company supplies structure and tone only/);
  });

  it("names LinkedIn with its capital, and does not call the description a greeting", async () => {
    const row = {
      reviewId: "post",
      title: "LinkedIn post",
      outputType: "linkedin_post",
      outputLabel: "LinkedIn post",
      investments: ["Shopify"],
      asAt: "30 November 2026",
    };
    assert.equal(pastTextShortForm(row), "Shopify LinkedIn post (Final, 30 November 2026)");
    const past = {
      reviewId: "q2",
      relation: "same",
      title: "investor letter",
      outputType: "investor_letter",
      outputLabel: "Investor letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: NORVANE_FINAL,
    };
    const draft = "Dear Investors. In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium. Patient volumes rose 10% year on year.";
    const finished = await completePastFinals({
      draft,
      methodologyNote: "The draft uses the memo.",
      begun: { block: "Past finals", choice: { mode: "chosen" }, selected: [past], usable: [past], dropped: [] },
      sources: [{ text: NORVANE_SRC }],
      investment: "Norvane Health",
      houseStyle: { spelling: "US", quotes: "single" },
      callModel: async () => ({
        text: JSON.stringify({
          pass: true,
          lookAt: "",
          reasons: [],
          carried: [{ sentence: "Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.", reviewId: "q2" }],
          methodologySection: "This draft followed the structure of the investor letter.",
          finals: [{ reviewId: "q2", explanation: "Your Norvane Health investor letter was followed, and its greeting sentence was carried over and is marked for you to check." }],
        }),
      }),
      redraft: async () => "Should not run.",
    });
    const line = finished.pastFinals.usage.find((item) => item.reviewId === "q2").explanation;
    assert.match(line, /a sentence from it was carried over and is marked/);
    assert.doesNotMatch(line, /greeting/);
    assert.match(finished.draft, /revalued upward by 7%/);
    assert.equal((finished.draft.match(/revalued upward by 7%/g) || []).length, 1);
    assert.doesNotMatch(finished.draft, /EUR 62/);
    assert.match(firstBody(finished.draft), /revalued upward by 7%/);
  });

  it("counts a name the sources do not contain, and flags a currency with no figure", () => {
    const counts = factCounts([{
      statement: "Shopify serves customers paying an average of USD per month.",
      sourceCorpus: PRESS_SRC,
      readingFacts: [
        { kind: "figure", surface: "35", status: "matched" },
        { kind: "name", surface: "Halden Group", status: "matched" },
      ],
    }]);
    assert.equal(counts.matched, 2);
    assert.equal(counts.total, 3);
    const flagged = scanBareCurrency({ statement: "Shopify serves customers paying an average of USD per month." });
    assert.equal(flagged.length, 1);
    assert.match(flagged[0].note, /names a currency and gives no figure/);
    assert.equal(scanBareCurrency({ statement: "Halden Group has agreed to invest EUR 35 million." }).length, 0);
  });
});
