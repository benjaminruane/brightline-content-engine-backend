/** Shared campaign inputs for B660h. Same sources and past finals as B660d/B660g. */

export const HARROW_SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
export const NORVANE_SOURCE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
export const PRESS_SOURCE = "Press release, 2 December 2026, published on the Halden Group website. Halden Group announces a EUR 35 million investment in Brightwell Dental, a network of 48 dental practices in Ireland. Brightwell Dental will use the capital to acquire further practices and invest in digital imaging. Founder Aoife Brennan remains chief executive.";
export const EXIT_SOURCE = "Exit memo, 20 November 2026. Halden Group completed the sale of its stake in Lindqvist Marine, a Swedish manufacturer of electric outboard motors, to Arlo Propulsion, a strategic buyer. The exit generated a gross multiple of 2.1x and a gross IRR of 17% over a four-year holding period. During the holding period revenue tripled and the company opened a production site in Poland.";
export const REWRITE_INSTRUCTION = "Keep it factual: no outlook, no opinions and nothing about future value creation or market consolidation. End with the clinic count.";

export const NORVANE_FINAL_TEXT = "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026. The uplift reflects EBITDA growth of 15% year on year, supported by two clinic acquisitions completed in the quarter. The company now operates 64 clinics. We continue to see attractive opportunities to consolidate a fragmented market.";
export const HARROW_FINAL_TEXT = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods. The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors. Net IRR since inception stands at 14.1%. We remain confident in the portfolio's momentum heading into the second half of the year.";
export const SHOPIFY_COMMENTARY = "In November 2026, the firm agreed to invest USD 5 million in the Series A financing of Shopify, a SaaS platform that enables small and mid-sized businesses to set up and run online stores. Shopify serves roughly 10,000 customers paying an average of USD 45 per month, with annualized revenue of about USD 5.5 million and annualized gross merchandise value of USD 132 million. The business is profitable and has grown monthly recurring revenue 151% year on year with limited marketing. The investment values Shopify at USD 25 million pre-money and is expected to deliver a 20% fully diluted ownership stake. The thesis centers on Shopify's simple, self-service product, strong unit economics, and its app store and open API, which allow third-party developers to extend functionality and support customers as they scale.";
export const SHOPIFY_LINKEDIN = "In November 2026, we agreed to invest in Shopify, a SaaS platform that enables small and mid-sized businesses to set up and run online stores in a few hours.\n\nOur investment thesis centers on: (i) strong organic growth, with monthly recurring revenue up 151% in the twelve months to October 2010, (ii) attractive customer acquisition economics, with payback in 7-9 months, and (iii) exposure to two long-term themes: the consumerization of enterprise software and the continued growth of e-commerce among SMBs.";
export const OSTRAVA_FINAL_TEXT = "In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a Czech chain of 120 pet supply stores, to Kestrel Retail Partners. The exit generated a gross multiple of 2.8x and a gross IRR of 24% over a five-year holding period. During Halden Group's ownership, Ostrava Pet Care doubled its store count and expanded into Slovakia. We thank the management team for their partnership.";

export const HARROW_FINAL = {
  reviewId: "b9910825-dd68-4244-9114-9fd4236906b7",
  title: "reporting commentary",
  text: HARROW_FINAL_TEXT,
  textType: "FUND_REVALUATION",
  outputType: "reporting_commentary",
  investments: ["Harrow Peak Growth Fund II"],
  asAt: "30 June 2026",
  markedAt: "2026-12-05T08:31:18.745Z",
};

export const NORVANE_FINAL = {
  reviewId: "6a979129-9c56-429e-95cc-6b90ba14821a",
  title: "investor letter",
  text: NORVANE_FINAL_TEXT,
  textType: "DIRECT_INVESTMENT_REVALUATION",
  outputType: "investor_letter",
  investments: ["Norvane Health"],
  asAt: "30 June 2026",
  markedAt: "2026-12-05T08:33:10.344Z",
};

export const SHOPIFY_REPORT = {
  reviewId: "6d9d18a0-6674-48f4-9bf4-2915540aec3a",
  title: "reporting commentary",
  text: SHOPIFY_COMMENTARY,
  textType: "NEW_DIRECT_INVESTMENT",
  outputType: "reporting_commentary",
  investments: ["Shopify"],
  asAt: "",
  markedAt: "2026-12-04T00:00:00.000Z",
};

export const SHOPIFY_POST = {
  reviewId: "e9e8b655-7840-459a-b81d-f1309ba1e396",
  title: "LinkedIn post",
  text: SHOPIFY_LINKEDIN,
  textType: "NEW_DIRECT_INVESTMENT",
  outputType: "linkedin_post",
  investments: ["Shopify"],
  asAt: "",
  markedAt: "2026-12-04T00:00:00.000Z",
};

export const OSTRAVA_FINAL = {
  reviewId: "d015fd53-a874-42d4-ab0a-d345936acb18",
  title: "reporting commentary",
  text: OSTRAVA_FINAL_TEXT,
  textType: "DIRECT_INVESTMENT_EXIT",
  outputType: "reporting_commentary",
  investments: ["Ostrava Pet Care"],
  asAt: "",
  markedAt: "2026-12-04T00:00:00.000Z",
};

/** Same-investment Brightwell press final for B660k press-same case. */
export const BRIGHTWELL_PRESS_FINAL_TEXT = `FOR IMMEDIATE RELEASE

Halden Group Announces Prior Investment In Brightwell Dental

In November 2026, Halden Group announced a EUR 30 million investment in Brightwell Dental, a network of dental practices in Ireland. Founder Aoife Brennan remains chief executive.`;

export const BRIGHTWELL_PRESS_FINAL = {
  reviewId: "b660k-brightwell-press-final",
  title: "press release",
  text: BRIGHTWELL_PRESS_FINAL_TEXT,
  textType: "NEW_DIRECT_INVESTMENT",
  outputType: "press_release",
  outputLabel: "Press release",
  investments: ["Brightwell Dental"],
  asAt: "",
  markedAt: "2026-12-05T12:00:00.000Z",
};

export function source(text, publicationState) {
  return [{
    id: "src-1",
    kind: "paste",
    name: "Pasted source 1",
    title: "Pasted source 1",
    role: "facts",
    publicationState,
    text,
  }];
}

export function sqlFinal(item) {
  return {
    review_id: item.reviewId,
    text_name: item.title,
    draft_text: item.text,
    text_type: item.textType,
    output_type: item.outputType,
    investments: item.investments,
    as_at: item.asAt,
    versions: [{ id: "v1", text: item.text }],
    events: [{
      id: 1,
      action: "mark_final",
      createdAt: item.markedAt,
      versionId: "v1",
      reviewCode: "",
      redCount: 0,
    }],
  };
}
