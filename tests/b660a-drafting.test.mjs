/**
 * B660a. Principle instead of a phrase list, marks by meaning,
 * Review silence versus a real difference, period wording, and copy.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { agreeVerdictWithReason } from "../lib/qc/exit-gate.mjs";
import { omitResultingAmounts } from "../lib/style-guide/render.mjs";
import { speakUpdatePeriod } from "../lib/style-guide/principles.mjs";
import {
  applyStandingDescriptions,
  plainPastFinalLine,
  sayTodaysSources,
  styleFeatureCopy,
} from "../lib/past-finals.mjs";
import { completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NORVANE = "Norvane Health valuation memo, as at 30 September 2026. The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year. The company opened four new clinics in the quarter and now operates 68 clinics. Patient volumes rose 10% year on year.";
const INVENTED = "The board is confident the company will outperform peers.";

describe("B660a principle, not a phrase list", () => {
  it("does not drop an unseen sentence by a phrase list, and still drops a landing amount", () => {
    const render = readFileSync(path.join(ROOT, "lib/style-guide/render.mjs"), "utf8");
    assert.equal(render.includes("INVENTED_CLOSE"), false);
    assert.equal(/working with management\|/.test(render), false);
    const movement = omitResultingAmounts(
      `The valuation rose 7% to EUR 62 million. ${INVENTED} Net IRR since inception was 12.3%.`,
      { resultingValues: "movement" },
    );
    assert.equal(movement.includes("EUR 62 million"), false);
    assert.match(movement, /rose 7%/);
    assert.match(movement, /board is confident the company will outperform peers/);
    assert.match(movement, /12\.3%/);
    const agreed = omitResultingAmounts("Halden Group agreed to EUR 35 million.", { resultingValues: "movement" });
    assert.match(agreed, /to EUR 35 million/);
    const shown = omitResultingAmounts("The valuation rose 7% to EUR 62 million.", { resultingValues: "amounts" });
    assert.match(shown, /to EUR 62 million/);
  });

  it("removes an unseen opinion the sense check names, and keeps a supported fact", async () => {
    const news = "Norvane Health was revalued upward by 7% in the third quarter of 2026.";
    const past = {
      reviewId: "q2",
      relation: "same",
      title: "investor letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.",
    };
    const finished = await completePastFinals({
      draft: `${news} ${INVENTED}`,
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
          pass: false,
          lookAt: `The draft adds an opinion the sources do not state: "${INVENTED}"`,
          reasons: ["Remove the opinion the sources do not state."],
          carried: [],
          methodologySection: "This draft followed the structure of the investor letter and left out an opinion the sources do not state.",
          finals: [{ reviewId: "q2", explanation: "Your investor letter told the same kind of story, so its structure was followed." }],
        }),
      }),
      redraft: async ({ failures }) => {
        assert.equal(failures.some((item) => item.code === "unsupported_assertion"), true);
        return news;
      },
    });
    assert.equal(finished.draft.includes(INVENTED), false);
    assert.match(finished.draft, /revalued upward by 7%/);
    const prompt = senseMessages({ draft: INVENTED, sourcesText: NORVANE, finals: [past], candidates: [] });
    assert.match(prompt[0].content, /opinion, a characterisation, or a causal link/);
    assert.match(prompt[0].content, /even if the words differ/);
    assert.equal(/working with management\|near-term priorities/.test(prompt[0].content), false);
  });
});

describe("B660a marks by meaning", () => {
  it("does not mark a paraphrase today's sources already support", () => {
    const source = "The investment was revalued upward by 7% to EUR 62 million, reflecting EBITDA growth of 12% year on year.";
    const paraphrase = "The uplift reflects EBITDA growth of 12% year on year.";
    const description = "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.";
    const past = {
      reviewId: "q2",
      relation: "same",
      title: "investor letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: `The uplift reflects EBITDA growth of 8% year on year. ${description}`,
    };
    const marked = applyStandingDescriptions({
      draft: `${paraphrase} ${description}`,
      finals: [past],
      sourcesText: source,
      judged: [
        { sentence: paraphrase, reviewId: "q2" },
        { sentence: description, reviewId: "q2" },
      ],
    });
    assert.equal(marked.marks.some((item) => /uplift reflects/i.test(item.phrase)), false);
    assert.equal(marked.marks.some((item) => /physiotherapy/i.test(item.phrase)), true);
    const fund = "Harrow Peak Growth Fund II is a European growth equity fund.";
    const fundMark = applyStandingDescriptions({
      draft: fund,
      finals: [{
        reviewId: "harrow",
        relation: "same",
        title: "investor letter",
        investments: ["Harrow Peak Growth Fund II"],
        text: fund,
      }],
      sourcesText: "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter.",
      judged: [{ sentence: fund, reviewId: "harrow" }],
    });
    assert.equal(fundMark.marks.length, 1);
  });

  it("removes a past clinic count today's sources do not state, and still marks the description", async () => {
    const description = "Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.";
    const past = {
      reviewId: "q2",
      relation: "same",
      title: "investor letter",
      investments: ["Norvane Health"],
      asAt: "30 June 2026",
      text: `${description} At 30 June 2026 the company operated 64 clinics.`,
    };
    const finished = await completePastFinals({
      draft: `Norvane Health's valuation rose 7%. ${description} At 30 June 2026 the company operated 64 clinics.`,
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
          failures: [{ code: "unsupported_assertion", which: "At 30 June 2026 the company operated 64 clinics." }],
          carried: [{ sentence: description, reviewId: "q2" }],
          methodologySection: "This draft followed the structure of the investor letter and kept the description the memo does not state.",
          finals: [{ reviewId: "q2", explanation: "Your investor letter told the same kind of story, so its structure was followed." }],
        }),
      }),
      redraft: async () => "Norvane Health's valuation rose 7%. Norvane Health runs outpatient physiotherapy clinics in the Netherlands and Belgium.",
    });
    assert.equal(finished.draft.includes("64"), false);
    assert.equal(/30 June 2026/.test(finished.draft), false);
    assert.match(finished.draft, /rose 7%/);
    assert.match(finished.draft, /physiotherapy clinics/);
    const phrases = finished.pastFinals.leaks.map((item) => item.phrase).join(" ");
    assert.match(phrases, /physiotherapy/);
    assert.equal(phrases.includes("64"), false);
  });
});

describe("B660a period wording and copy", () => {
  it("speaks of the period on an update", () => {
    const spoken = speakUpdatePeriod(
      "Norvane Health was revalued upward by 7% as at 30 September 2026.",
      { eventType: "DIRECT_INVESTMENT_REVALUATION", referenceDate: "30 September 2026", periods: "spelled" },
    );
    assert.equal(spoken, "Norvane Health was revalued upward by 7% in the third quarter of 2026.");
    const opening = speakUpdatePeriod(
      "As at 30 September 2026, the valuation rose 7%.",
      { eventType: "FUND_REVALUATION", referenceDate: "30 September 2026", periods: "abbreviated" },
    );
    assert.equal(opening, "In Q3 2026, the valuation rose 7%.");
    const transaction = speakUpdatePeriod(
      "On 2 December 2026 the firm agreed, as at 2 December 2026.",
      { eventType: "NEW_DIRECT_INVESTMENT", referenceDate: "2 December 2026", periods: "spelled" },
    );
    assert.match(transaction, /as at 2 December 2026/);
  });

  it("says today's sources, including a curly apostrophe", () => {
    const line = "The draft relied on today\u2019s texts for all specific figures.";
    assert.equal(plainPastFinalLine(line), "The draft relied on today's sources for all specific figures.");
    assert.equal(sayTodaysSources(line).includes("texts"), false);
    const styled = styleFeatureCopy(line, { quotes: "single", spelling: "US" });
    assert.match(styled, /today's sources/);
    assert.equal(styled.includes("texts"), false);
  });
});

describe("B660a Review label agrees with the reason", () => {
  it("uses Goes beyond when the structured stance says the source is silent", () => {
    // B660b: label follows readingNote.sourceStance / bucket, not reason wording.
    const silent = agreeVerdictWithReason({
      statement: "Norvane Health is a provider of outpatient physiotherapy clinics in the Netherlands and Belgium.",
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The source says nothing about the type of clinics or the countries of operation.",
      sentenceLabel: "Conflicts with the source",
      readingNote: { bucket: "beyond", sourceStance: "silent" },
    });
    assert.equal(silent.sentenceState, "beyond");
    assert.equal(silent.sentenceLabel, "Goes beyond the source");
    assert.match(silent.shownReason, /says nothing about the type of clinics/);

    const different = agreeVerdictWithReason({
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      shownReason: "The source gives 12% and the sentence gives 7%. The figures differ.",
      sentenceLabel: "Conflicts with the source",
      readingNote: { bucket: "conflicts", sourceStance: "different" },
    });
    assert.equal(different.sentenceState, "conflicts");
    assert.equal(different.sentenceLabel, "Conflicts with the source");
  });

  it("replays the stored B659 sample and does not move a labelled-corpus label", () => {
    const sample = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/live.json"), "utf8"));
    const changed = [];
    for (const run of sample.runs) {
      const face = run.face || {};
      // B660b decision: without a structured stance, reason wording alone does not rewrite the label.
      const card = agreeVerdictWithReason({
        statement: face.text,
        sentenceState: face.state,
        statementVerdict: { state: face.state },
        shownReason: face.reason,
        evidenceSummary: face.reason,
        sentenceLabel: face.label,
        statusNeedsConfirm: face.statusNeedsConfirm === true,
        statusDependent: face.statusDependent === true,
      });
      if (card.sentenceLabel !== face.label) {
        changed.push({ id: run.id, name: run.name, before: face.label, after: card.sentenceLabel });
      }
    }
    assert.deepEqual(changed, []);

    const withStance = agreeVerdictWithReason({
      sentenceState: "not_in_source",
      statementVerdict: { state: "not_in_source" },
      shownReason: "The source says nothing about management strategies.",
      sentenceLabel: "Not in the source",
      readingNote: { bucket: "beyond", sourceStance: "silent" },
    });
    assert.equal(withStance.sentenceLabel, "Goes beyond the source");

    const labelled = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/labelled-after.json"), "utf8"));
    const cards = Array.isArray(labelled.cards) ? labelled.cards : [];
    assert.equal(cards.length > 0, true);
    const moved = cards.filter((card) => {
      const next = agreeVerdictWithReason(card);
      return next.displayVerdict !== card.displayVerdict || next.sentenceLabel !== card.sentenceLabel;
    });
    assert.equal(moved.length, 0);
  });
});
