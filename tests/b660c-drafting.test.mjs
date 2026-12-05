/**
 * B660c. Standing description from real saved Final shapes;
 * since-inception figures are not tied to the period.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { CACHE_VERSION } from "../lib/qc/llm-cache.mjs";
import { DRAFT_FACTS_LINE } from "../lib/style-guide/principles.mjs";
import {
  applyStandingDescriptions,
  ensureStandingDescription,
  pastFinalGuidance,
  standingDescriptionFromPastSentence,
} from "../lib/past-finals.mjs";
import { completePastFinals } from "../lib/past-finals-draft.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Stored shape of the Norvane Health investor letter (Final, 30 June 2026) on preview. */
const NORVANE_FINAL_TEXT = "Dear investor, Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9% to EUR 58 million as at 30 June 2026. The uplift reflects EBITDA growth of 15% year on year, supported by two clinic acquisitions completed in the quarter. The company now operates 64 clinics. We continue to see attractive opportunities to consolidate a fragmented market.";
/** Stored shape of the Harrow Peak Growth Fund II reporting commentary (Final, 30 June 2026) on preview. */
const HARROW_FINAL_TEXT = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods. The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors. Net IRR since inception stands at 14.1%. We remain confident in the portfolio's momentum heading into the second half of the year.";

const NORVANE_SRC = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
const HARROW_SRC = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";

describe("B660c standing description from real Final shapes", () => {
  it("extracts an embedded Norvane description and marks it after the news", async () => {
    const extracted = standingDescriptionFromPastSentence(
      NORVANE_FINAL_TEXT.split(/(?<=[.!?])\s+/)[0],
      "Norvane Health",
      NORVANE_SRC,
      new Set(),
    );
    assert.match(extracted, /provider of outpatient physiotherapy clinics in the Netherlands and Belgium/);

    const draft = "Dear Investors.\n\nIn the third quarter of 2026, Norvane Health was revalued upward by 7%. The higher valuation reflects EBITDA growth of 12% year on year. Norvane Health opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
    const past = {
      reviewId: "6a979129-9c56-429e-95cc-6b90ba14821a",
      relation: "same",
      title: "investor letter",
      outputType: "investor_letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: NORVANE_FINAL_TEXT,
    };
    const ensured = ensureStandingDescription({ draft, finals: [past], sourcesText: NORVANE_SRC });
    assert.match(ensured.sentence, /physiotherapy clinics/);
    assert.match(ensured.draft, /revalued upward by 7%\.\s+Norvane Health is a provider/);

    const finished = await completePastFinals({
      draft,
      methodologyNote: "The draft uses the memo.",
      begun: {
        block: "Past finals",
        choice: { mode: "chosen" },
        selected: [past],
        usable: [past],
        dropped: [],
      },
      sources: [{ text: NORVANE_SRC }],
      houseStyle: { spelling: "US", quotes: "single" },
      callModel: async () => ({
        text: JSON.stringify({
          pass: true,
          lookAt: "",
          reasons: [],
          carried: [],
          methodologySection: "Followed the letter.",
          finals: [{ reviewId: past.reviewId, explanation: "Your investor letter was followed." }],
        }),
      }),
      redraft: async () => "Should not run.",
    });
    assert.doesNotMatch(finished.draft, /physiotherapy clinics/);
    assert.equal(finished.pastFinals.redrafted, false);
    const guidance = pastFinalGuidance([past], NORVANE_SRC, { investment: "Norvane Health" });
    assert.match(guidance, /Place this once/);
    assert.match(guidance, /physiotherapy clinics/);
  });

  it("does not invent a Harrow description the stored Final never stated", () => {
    const past = {
      reviewId: "b9910825-dd68-4244-9114-9fd4236906b7",
      relation: "same",
      outputType: "reporting_commentary",
      investments: ["Harrow Peak Growth Fund II"],
      asAt: "30 June 2026",
      text: HARROW_FINAL_TEXT,
    };
    const ensured = ensureStandingDescription({
      draft: "In the third quarter of 2026, Harrow Peak Growth Fund II's valuation fell 4.8%. Net IRR since inception was 12.3%.",
      finals: [past],
      sourcesText: HARROW_SRC,
    });
    assert.equal(ensured.sentence, "");
    assert.equal(/European growth equity fund/i.test(ensured.draft), false);
  });
});

describe("B660c since-inception period wording and cache version", () => {
  it("instructs that since-inception figures are not tied to the period", () => {
    assert.match(DRAFT_FACTS_LINE, /since-inception or cumulative figure is not tied/);
    const principles = readFileSync(path.join(ROOT, "lib/style-guide/principles.mjs"), "utf8");
    assert.match(principles, /since-inception or cumulative figure is not tied to that period/);
  });

  it("bumps the LLM cache version so prompt-era results are not reused", () => {
    assert.equal(CACHE_VERSION >= 2, true);
  });
});
