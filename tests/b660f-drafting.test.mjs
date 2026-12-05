/**
 * B660f. Past texts are chosen only for the same investment.
 * After the draft, one check and at most one redraft. No sentence is rewritten in code.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { DRAFT_FACTS_LINE } from "../lib/style-guide/principles.mjs";
import { pastFinalGuidance, resolveSelection, selectPastFinals } from "../lib/past-finals.mjs";
import { completePastFinals, redraftMessages } from "../lib/past-finals-draft.mjs";

function final(overrides) {
  return {
    reviewId: "q2",
    final: true,
    textType: "FUND_REVALUATION",
    investments: ["Harrow Peak Growth Fund II"],
    asAt: "30 June 2026",
    markedAt: "2026-07-01T00:00:00.000Z",
    title: "reporting commentary",
    outputType: "reporting_commentary",
    outputLabel: "Reporting commentary",
    text: "Net asset value rose 6.2%.",
    ...overrides,
  };
}

describe("B660f same investment and one check", () => {
  it("selects only the same investment, same text type first, then the same output type", () => {
    const sameType = final({ reviewId: "same-type", asAt: "30 September 2026" });
    const otherType = final({ reviewId: "letter", textType: "OTHER_UPDATE", outputType: "investor_letter", asAt: "31 December 2026" });
    const otherCompany = final({ reviewId: "shopify", investments: ["Shopify"], asAt: "31 December 2026" });
    const commentary = final({ reviewId: "commentary", outputType: "reporting_commentary", asAt: "30 June 2026" });
    const post = final({ reviewId: "post", outputType: "linkedin_post", asAt: "30 September 2026", textType: "FUND_REVALUATION" });
    const picked = selectPastFinals({
      candidates: [otherCompany, otherType, sameType],
      textType: "FUND_REVALUATION",
      investments: ["Harrow Peak Growth Fund II"],
      outputType: "reporting_commentary",
    });
    assert.deepEqual(picked.map((row) => row.reviewId), ["same-type", "letter"]);
    const tied = selectPastFinals({
      candidates: [commentary, post],
      textType: "FUND_REVALUATION",
      investments: ["Harrow Peak Growth Fund II"],
      outputType: "linkedin_post",
    });
    assert.equal(tied[0].reviewId, "post");
    const none = selectPastFinals({
      candidates: [otherCompany],
      textType: "NEW_DIRECT_INVESTMENT",
      investments: ["Brightwell Dental"],
      sourcesText: "Halden Group announces an investment in Brightwell Dental.",
    });
    assert.deepEqual(none, []);
    const chosen = resolveSelection([otherCompany], { mode: "chosen", reviewIds: ["shopify"] }, {
      investments: ["Brightwell Dental"],
      textType: "NEW_DIRECT_INVESTMENT",
    });
    assert.equal(chosen[0].reviewId, "shopify");
  });

  it("states the principles in the drafting line and passes a same-investment description to the model", () => {
    assert.match(DRAFT_FACTS_LINE, /first sentence after any greeting or press-release headline states the news/);
    assert.match(DRAFT_FACTS_LINE, /In November 2026/);
    assert.match(DRAFT_FACTS_LINE, /Say each fact once/);
    assert.match(DRAFT_FACTS_LINE, /resulting value/);
    assert.match(DRAFT_FACTS_LINE, /instruction does not ask to remove/);
    const past = final({
      textType: "DIRECT_INVESTMENT_REVALUATION",
      investments: ["Norvane Health"],
      relation: "same",
      text: "Norvane Health, a provider of outpatient physiotherapy clinics in the Netherlands and Belgium, was revalued upward by 9%.",
    });
    const guidance = pastFinalGuidance([past], "The investment was revalued upward by 7%.", { investment: "Norvane Health" });
    assert.match(guidance, /Place this once, in its own sentence after the news/);
    assert.match(guidance, /physiotherapy clinics/);
    const cross = pastFinalGuidance([{ ...past, investments: ["Shopify"], relation: "same" }], "Brightwell Dental.", { investment: "Brightwell Dental" });
    assert.match(cross, /different company/);
    assert.doesNotMatch(cross, /Place this once/);
  });

  it("does not edit the draft, and redrafts once when the check names a failure", async () => {
    const past = final({ relation: "same" });
    const begun = { block: "Past finals", choice: { mode: "default" }, selected: [past], usable: [past], dropped: [] };
    const draft = "Harrow Peak Growth Fund II is a growth-focused private equity fund. Net asset value fell 4.8% to EUR 392 million.";
    let calls = 0;
    const quiet = await completePastFinals({
      draft,
      methodologyNote: "From the report.",
      begun,
      sources: [{ text: "Net asset value fell 4.8% to EUR 392 million." }],
      investment: "Harrow Peak Growth Fund II",
      houseStyle: { spelling: "US", quotes: "single", resultingValues: "movement" },
      callModel: async () => {
        calls += 1;
        return { text: JSON.stringify({ pass: true, lookAt: "", reasons: [], failures: [], carried: [], methodologySection: "Followed the commentary.", finals: [{ reviewId: "q2", explanation: "Your reporting commentary was followed." }] }) };
      },
      redraft: async () => "Should not run.",
    });
    assert.equal(calls, 1);
    assert.equal(quiet.redrafted, false);
    assert.deepEqual(quiet.pastFinals.checks, []);
    assert.equal(quiet.draft, draft);

    let redrafts = 0;
    let seen = "";
    const fixed = await completePastFinals({
      draft,
      methodologyNote: "From the report.",
      begun,
      sources: [{ text: "Net asset value fell 4.8% to EUR 392 million." }],
      investment: "Harrow Peak Growth Fund II",
      callModel: async () => ({
        text: JSON.stringify({
          pass: false,
          lookAt: "",
          reasons: [],
          failures: [{ code: "news_not_first" }, { code: "resulting_amount_shown", which: "EUR 392 million" }],
          carried: [],
          methodologySection: "Followed the commentary.",
          finals: [{ reviewId: "q2", explanation: "Your reporting commentary was followed." }],
        }),
      }),
      redraft: async ({ failures }) => {
        redrafts += 1;
        seen = failures.map((item) => item.code).join(",");
        return "In the third quarter of 2026, net asset value fell 4.8%.";
      },
    });
    assert.equal(calls, 1);
    assert.equal(redrafts, 1);
    assert.equal(seen, "news_not_first,resulting_amount_shown");
    assert.equal(fixed.pastFinals.redrafted, true);
    assert.equal(fixed.draft, "In the third quarter of 2026, net asset value fell 4.8%.");
    assert.equal(fixed.pastFinals.checks.length, 2);
    const messages = redraftMessages({ draft, failures: fixed.pastFinals.checks, sourcesText: "Net asset value fell 4.8%." });
    assert.match(messages[1].content, /news_not_first/);
    assert.match(messages[0].content, /Fix only the named failures/);
  });
});
