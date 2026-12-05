/**
 * B660b. Standing description kept and marked, source facts kept,
 * panel says sources, labels from structured fields, past-text type names.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { agreeVerdictWithReason, sourceStanceOf } from "../lib/qc/exit-gate.mjs";
import {
  applyStandingDescriptions,
  ensureStandingDescription,
  pastFinalGuidance,
  pastTextShortForm,
} from "../lib/past-finals.mjs";
import { completePastFinals, senseMessages, suitabilityMessages } from "../lib/past-finals-draft.mjs";

const NORVANE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
const HARROW = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";

describe("B660b standing description kept and marked", () => {
  it("puts a missing standing description after the news and marks it", async () => {
    const description = "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.";
    const past = {
      reviewId: "q2",
      relation: "same",
      title: "investor letter",
      outputType: "investor_letter",
      outputLabel: "Investor letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: description,
    };
    const news = "In the third quarter of 2026, Norvane Health's valuation rose 7%.";
    const ensured = ensureStandingDescription({
      draft: `${news} Patient volumes rose 10% year on year.`,
      finals: [past],
      sourcesText: NORVANE,
    });
    assert.match(ensured.draft, /physiotherapy clinics/);
    assert.equal(ensured.sentence.includes("physiotherapy"), true);
    const finished = await completePastFinals({
      draft: `${news} Patient volumes rose 10% year on year.`,
      methodologyNote: "The draft uses the memo.",
      begun: {
        block: "Past finals",
        choice: { mode: "chosen" },
        selected: [past],
        usable: [past],
        dropped: [],
      },
      sources: [{ text: NORVANE }],
      houseStyle: { spelling: "US", quotes: "single" },
      callModel: async () => ({
        text: JSON.stringify({
          pass: true,
          lookAt: "",
          reasons: [],
          carried: [],
          methodologySection: "This draft followed the structure of the investor letter.",
          finals: [{ reviewId: "q2", explanation: "Your investor letter told the same kind of story, so its structure was followed." }],
        }),
      }),
      redraft: async () => "Should not run.",
    });
    assert.doesNotMatch(finished.draft, /physiotherapy clinics/);
    assert.match(finished.draft, /rose 7%/);
    const guidance = pastFinalGuidance([past], NORVANE, { investment: "Norvane Health" });
    assert.match(guidance, /Place this once, in its own sentence after the news/);
    assert.match(guidance, /physiotherapy clinics/);
  });

  it("does not remove a marked standing description via the support check path", () => {
    const fund = "Harrow Peak Growth Fund II is a European growth equity fund.";
    const marked = applyStandingDescriptions({
      draft: `In Q3 2026 the fund fell 4.8%. ${fund}`,
      finals: [{
        reviewId: "harrow",
        relation: "same",
        title: "investor letter",
        outputType: "reporting_commentary",
        outputLabel: "Reporting commentary",
        investments: ["Harrow Peak Growth Fund II"],
        asAt: "30 June 2026",
        text: fund,
      }],
      sourcesText: HARROW,
      judged: [{ sentence: fund, reviewId: "harrow" }],
    });
    assert.equal(marked.marks.length, 1);
    assert.match(marked.draft, /European growth equity fund/);
  });
});

describe("B660b source facts and past-text names", () => {
  it("instructs the sense check to keep every source fact and not invent fillers", () => {
    const prompt = senseMessages({
      draft: "In Q3 2026 the fund fell 4.8%.",
      sourcesText: HARROW,
      finals: [{ reviewId: "h", title: "reporting commentary", text: "Harrow Peak Growth Fund II is a European growth equity fund." }],
      candidates: [],
    });
    assert.match(prompt[0].content, /Keep each fact today's sources state/);
    assert.match(prompt[0].content, /Do not invent a filler/);
    assert.match(prompt[0].content, /standing description of what the company or fund is/);
  });

  it("names the past text from its output type, not the freeform title", () => {
    const harrow = pastTextShortForm({
      title: "investor letter",
      outputType: "reporting_commentary",
      outputLabel: "Reporting commentary",
      investments: ["Harrow Peak Growth Fund II"],
      asAt: "30 June 2026",
    });
    assert.equal(harrow, "Harrow Peak Growth Fund II reporting commentary (Final, 30 June 2026)");
    const norvane = pastTextShortForm({
      title: "Q2 update",
      outputType: "investor_letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
    });
    assert.equal(norvane, "Norvane Health investor letter (Final, 30 June 2026)");
  });
});

describe("B660b panel instruction and structured verdict labels", () => {
  it("instructs panel writers that today's sources are sources, not texts", () => {
    const suit = suitabilityMessages({
      sourcesText: NORVANE,
      finals: [{ reviewId: "q2", title: "investor letter", text: "Norvane Health runs clinics." }],
    });
    assert.match(suit[0].content, /Never call today's sources texts/);
    assert.match(suit[0].content, /Call them today's sources/);
    const sense = senseMessages({
      draft: "x",
      sourcesText: NORVANE,
      finals: [{ reviewId: "q2", title: "investor letter", text: "Norvane Health runs clinics." }],
      candidates: [],
    });
    assert.match(sense[0].content, /Never call today's sources texts/);
  });

  it("sets the Review label from sourceStance or readingNote.bucket, not reason wording", () => {
    assert.equal(sourceStanceOf({ readingNote: { sourceStance: "silent" } }), "silent");
    assert.equal(sourceStanceOf({ readingNote: { bucket: "beyond" } }), "silent");
    assert.equal(sourceStanceOf({ readingNote: { bucket: "conflicts" } }), "different");

    const silent = agreeVerdictWithReason({
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The source says nothing about the type of clinics.",
      sentenceLabel: "Conflicts with the source",
      readingNote: { bucket: "beyond", sourceStance: "silent" },
    });
    assert.equal(silent.sentenceState, "beyond");
    assert.equal(silent.sentenceLabel, "Goes beyond the source");

    const different = agreeVerdictWithReason({
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The source says nothing about the type of clinics.",
      sentenceLabel: "Conflicts with the source",
      readingNote: { bucket: "conflicts", sourceStance: "different" },
    });
    assert.equal(different.sentenceState, "conflicts");

    const wordingOnly = agreeVerdictWithReason({
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The source says nothing about the type of clinics or the countries of operation.",
      sentenceLabel: "Conflicts with the source",
    });
    assert.equal(wordingOnly.sentenceState, "conflicts");
    assert.equal(wordingOnly.sentenceLabel, "Conflicts with the source");
  });

  it("skips a second sense call after redraft", async () => {
    let senseCalls = 0;
    const past = {
      reviewId: "q2",
      relation: "same",
      title: "investor letter",
      outputType: "investor_letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.",
    };
    const invented = "The board is confident the company will outperform peers.";
    const finished = await completePastFinals({
      draft: `In the third quarter of 2026, Norvane Health's valuation rose 7%. ${invented}`,
      methodologyNote: "The draft uses the memo.",
      begun: {
        block: "Past finals",
        choice: { mode: "chosen" },
        selected: [past],
        usable: [past],
        dropped: [],
      },
      sources: [{ text: NORVANE }],
      houseStyle: { spelling: "US", quotes: "single" },
      callModel: async () => {
        senseCalls += 1;
        return {
          text: JSON.stringify({
            pass: false,
            lookAt: `The draft adds an opinion the sources do not state: "${invented}"`,
            reasons: ["Remove the opinion."],
            carried: [{ sentence: past.text, reviewId: "q2" }],
            methodologySection: "Followed the letter.",
            finals: [{ reviewId: "q2", explanation: "Your investor letter was followed." }],
          }),
        };
      },
      redraft: async ({ draft }) => draft.replace(invented, "").replace(/[ ]{2,}/g, " ").trim(),
    });
    assert.equal(senseCalls, 1);
    assert.equal(finished.redrafted, true);
    assert.equal(finished.draft.includes(invented), false);
    assert.match(finished.draft, /physiotherapy|rose 7%/);
  });
});
