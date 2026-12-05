/** Planted drafts for the B660g checker. One fault each, plus the Norvane B660f draft as the clean control. */

export const PRESS_SOURCE = "Press release, 2 December 2026, published on the Halden Group website. Halden Group announces a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.";

export const HARROW_SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";

export const EXIT_SOURCE = "Exit memo, 20 November 2026. Halden Group completed the sale of its stake in Lindqvist Marine, a Swedish manufacturer of electric outboard motors, to Arlo Propulsion, a strategic buyer. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.";

export const NORVANE_SOURCE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";

export const NORVANE_PAST = "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026. The uplift reflects EBITDA growth of 15% year on year, supported by two clinic acquisitions completed in the quarter. The company now operates 64 clinics. We continue to see attractive opportunities to consolidate a fragmented market.";

export const HARROW_PAST = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods. The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors. Net IRR since inception stands at 14.1%. We remain confident in the portfolio's momentum heading into the second half of the year.";

export const CLEAN_NORVANE = `Dear Investors,

In the third quarter of 2026, Norvane Health was revalued upward by 7%. Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.

The valuation uplift reflects EBITDA growth of 12% year on year. Patient volumes rose 10% year on year in the same period.

Norvane Health opened four new clinics in the quarter and now operates 68 clinics.`;

export const CASES = [
  {
    name: "dropped-figure",
    sourcesText: PRESS_SOURCE,
    draft: "FOR IMMEDIATE RELEASE\n\nHalden Group Announces Investment In Brightwell Dental\n\nOn 2 December 2026, Halden Group has agreed to invest in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.",
    finals: [],
  },
  {
    name: "invented",
    sourcesText: HARROW_SOURCE,
    draft: "In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%. The fund is a growth equity fund. The decline was mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made in the quarter, and no distributions were paid. Meridal Foods continued to trade in line with plan.",
    finals: [{ reviewId: "harrow", title: "reporting commentary", relation: "opposite", investments: ["Harrow Peak Growth Fund II"], text: HARROW_PAST }],
    investment: "Harrow Peak Growth Fund II",
  },
  {
    name: "repeat",
    sourcesText: PRESS_SOURCE,
    draft: "FOR IMMEDIATE RELEASE\n\nHalden Group Announces Investment In Brightwell Dental\n\nOn 2 December 2026, Halden Group has agreed to invest EUR 35 million in Brightwell Dental, a network of 48 dental practices in Ireland. Halden Group announced an investment in Brightwell Dental. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.",
    finals: [],
  },
  {
    name: "resulting-amount",
    sourcesText: HARROW_SOURCE,
    draft: "In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8% to EUR 392 million. The decline was mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made in the quarter, and no distributions were paid. Meridal Foods continued to trade in line with plan.",
    finals: [],
  },
  {
    name: "changed-term",
    sourcesText: EXIT_SOURCE,
    draft: "In November 2026, Halden Group completed the sale of its stake in Lindqvist Marine to Arlo Propulsion, a strategic buyer. Lindqvist Marine is a Swedish manufacturer of electric outboard motors. The exit generated gross primary returns of 2.1x cost and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled, and the company opened a production site in Poland.",
    finals: [],
  },
  {
    name: "clean",
    sourcesText: NORVANE_SOURCE,
    draft: CLEAN_NORVANE,
    finals: [{ reviewId: "norvane", title: "investor letter", relation: "same", investments: ["Norvane Health"], text: NORVANE_PAST }],
    investment: "Norvane Health",
  },
];

export function plantedFaultFound(name, checks) {
  const rows = Array.isArray(checks) ? checks : [];
  if (name === "dropped-figure") return rows.some((item) => item.code === "missing_source_fact" && /35/.test(item.which || ""));
  if (name === "invented") return rows.some((item) => item.code === "unsupported_assertion" && /growth equity fund/i.test(item.which || ""));
  if (name === "repeat") return rows.some((item) => item.code === "repeated_information");
  if (name === "resulting-amount") return rows.some((item) => item.code === "resulting_amount_shown" && /392/.test(item.which || ""));
  if (name === "changed-term") {
    return rows.some((item) => (
      (item.code === "unsupported_assertion" && /gross primary returns/i.test(item.which || ""))
      || (item.code === "missing_source_fact" && /gross multiple/i.test(item.which || ""))
    ));
  }
  if (name === "clean") return rows.length === 0;
  return false;
}
