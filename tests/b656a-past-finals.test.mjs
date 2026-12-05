import assert from "node:assert/strict";
import { test } from "vitest";
import {
  applySuitability,
  borrowedDescriptions,
  dateCovers,
  detailKeysIn,
  finalLabel,
  leakCheck,
  methodologySectionFrom,
  plainPastFinalLine,
  restoreDraftQuotes,
  selectPastFinals,
  withoutFalseSourceClaim,
} from "../lib/past-finals.mjs";
import { completePastFinals } from "../lib/past-finals-draft.mjs";

function final(overrides) {
  return {
    reviewId: "post",
    final: true,
    textType: "NEW_DIRECT_INVESTMENT",
    outputType: "LINKEDIN_POST",
    investments: ["Shopify"],
    asAt: "",
    markedAt: "2026-12-04T00:00:00.000Z",
    title: "LinkedIn post",
    text: "Shopify is a SaaS platform that enables small and mid-sized businesses to set up and run online stores.",
    ...overrides,
  };
}

test("a date is present at the same or a finer precision, including the transaction date", () => {
  const past = final({
    title: "Reporting commentary",
    text: "The round closed in November. Shopify had about 10,000 customers in November 2025.",
  });
  const sourcesText = "Note dated 28 November 2026. About 18,000 merchants.";
  const draft = "In November Shopify announced the round. November 2026 was the closing month. The note is dated 28 November 2026.";
  const leaks = leakCheck({ draft, finals: [past], sourcesText, transactionDate: "November 2026" });
  const messages = leaks.map((row) => row.message).join(" ");
  assert.equal(messages.includes("In November"), false);
  assert.equal(messages.includes("November 2026"), false);
  assert.equal(messages.includes("28 November 2026"), false);
  assert.equal(detailKeysIn("In November").some((row) => row.key.startsWith("name:")), false);
  assert.equal(detailKeysIn("November 2026")[0].key, "date:2026-11");
  assert.equal(detailKeysIn("28 November 2026")[0].key, detailKeysIn("28 Nov 2026")[0].key);

  const finer = leakCheck({
    draft: "The round closed on 28 November 2026.",
    finals: [final({ text: "The round closed on 28 November 2026." })],
    sourcesText: "The note is dated November 2026.",
  });
  assert.equal(finer.some((row) => row.phrase.includes("28 November 2026")), true);

  const fromTransaction = leakCheck({
    draft: "In November the firm invested.",
    finals: [final({ text: "In November the firm invested before." })],
    sourcesText: "Halden Group invests USD 8 million.",
    transactionDate: "November 2026",
  });
  assert.equal(fromTransaction.some((row) => /November/i.test(row.phrase)), false);
  assert.equal(dateCovers({ year: 2026, month: 11, day: 28 }, { year: 2026, month: 11, day: 0 }), true);
  assert.equal(dateCovers({ year: 2026, month: 11, day: 0 }, { year: 2026, month: 11, day: 28 }), false);
});

test("a borrowed description is named, and a shared description is not", () => {
  const past = final();
  const draft = "Shopify is a SaaS platform that enables merchants to set up and run online stores.";
  const hit = borrowedDescriptions({
    draft,
    finals: [past],
    sourcesText: "Halden Group invests USD 8 million in Shopify.",
  });
  assert.equal(hit.length, 1);
  assert.match(hit[0].phrase, /saas platform that enables/);
  const clean = borrowedDescriptions({
    draft: "Shopify is a SaaS platform that enables merchants to set up and run online stores.",
    finals: [past],
    sourcesText: "Shopify is a SaaS platform that enables merchants to set up and run online stores. Halden Group invests USD 8 million.",
  });
  assert.equal(clean.length, 0);
});

test("the judge's relation is kept, including ahead of plan against behind plan", () => {
  const size = applySuitability(
    [final({ reviewId: "commentary" })],
    { finals: [{ reviewId: "commentary", relation: "opposite", explanation: "Today's investment is larger and at a higher valuation compared to the past investment." }] },
  );
  assert.equal(size.usable[0].relation, "opposite");
  const plan = applySuitability(
    [final({ reviewId: "q3", title: "Q3 letter" })],
    { finals: [{ reviewId: "q3", relation: "opposite", explanation: "The earlier letter said the project was ahead of plan, and this quarter it is behind plan, so only the order of topics was used." }] },
  );
  assert.equal(plan.usable[0].relation, "opposite");
  assert.match(plan.usable[0].explanation, /ahead of plan/);
});

test("the panel line does not call a past final a source, and the date label follows the stated as-at", () => {
  assert.equal(
    plainPastFinalLine("Both sources are about investments in Shopify, so the structure was used."),
    "Both texts are about investments in Shopify, so the structure was used.",
  );
  assert.match(plainPastFinalLine("The figures come from today's sources."), /today's sources/);
  const stated = finalLabel(final({ asAt: "30 November 2026", title: "LinkedIn post", investments: ["Shopify"] }), "day_month");
  assert.equal(stated, "Shopify LinkedIn post (Final, 30 November 2026)");
  const marked = finalLabel(final({
    asAt: "",
    markedAt: "2026-12-04T00:00:00.000Z",
    title: "Reporting commentary",
    outputType: "REPORTING_COMMENTARY",
    outputLabel: "Reporting commentary",
    investments: ["Shopify"],
  }), "day_month");
  assert.equal(marked, "Shopify reporting commentary (Final, 4 December 2026)");
  assert.equal(marked.includes("as at"), false);
});

test("when more finals qualify than can be used, the same output type comes first", () => {
  const commentary = final({
    reviewId: "commentary",
    outputType: "REPORTING_COMMENTARY",
    asAt: "4 December 2026",
    title: "Reporting commentary",
  });
  const olderPost = final({ reviewId: "older", asAt: "1 November 2026" });
  const newerPost = final({ reviewId: "newer", asAt: "30 November 2026" });
  const picked = selectPastFinals({
    candidates: [commentary, olderPost, newerPost],
    textType: "NEW_DIRECT_INVESTMENT",
    investments: ["Shopify"],
    outputType: "linkedin_post",
  });
  assert.deepEqual(picked.map((row) => row.reviewId), ["newer", "older"]);
});

test("a vague sense failure on the same situation passes, and a borrowed description is named", async () => {
  const past = final({ relation: "same" });
  const begun = {
    block: "Past finals",
    choice: { mode: "default" },
    selected: [past],
    usable: [past],
    dropped: [],
  };
  let redrafts = 0;
  const clean = await completePastFinals({
    draft: "Halden Group invests USD 8 million in Shopify.",
    methodologyNote: "The draft uses only the figures, dates, and names from today's sources.",
    begun,
    sources: [{ text: "Halden Group invests USD 8 million in Shopify." }],
    callModel: async () => ({ text: JSON.stringify({ pass: false, lookAt: "the tone", reasons: ["tone"], methodologySection: "" }) }),
    redraft: async () => {
      redrafts += 1;
      return "Should not run.";
    },
  });
  assert.equal(redrafts, 0);
  assert.equal(clean.pastFinals.senseLine, "");
  assert.equal(clean.pastFinals.senseLine.includes("Read this draft against today's sources"), false);
  assert.deepEqual(clean.pastFinals.senseRecorded, ["tone"]);
  assert.match(clean.methodologyNote, /The draft follows your Shopify LinkedIn post \(Final, 4 December 2026\)/);
  assert.equal(clean.pastFinals.methodologyFallback, false);
  assert.equal(/accurac/i.test(clean.methodologyNote), false);
  // B660b: a standing description today's sources lack is carried and marked, so a source-only claim is removed.
  assert.equal(/only the figures/.test(clean.methodologyNote), false);
  assert.match(clean.draft, /SaaS platform|Halden Group invests/);

  const borrowedDraft = "Shopify is a SaaS platform that enables merchants to set up and run online stores. Halden Group invests USD 8 million.";
  const overlap = await completePastFinals({
    draft: borrowedDraft,
    methodologyNote: "The draft uses only the figures, dates, and names from today's sources. The round is the Series B.",
    begun,
    sources: [{ text: "Halden Group invests USD 8 million in Shopify." }],
    callModel: async () => ({ text: JSON.stringify({ pass: true, lookAt: "", reasons: [], methodologySection: "This draft followed the structure and tone of the LinkedIn post and set aside the earlier round's figures, because those figures are not in today's sources. The opening phrasing was kept." }) }),
    redraft: async () => borrowedDraft,
  });
  assert.equal(overlap.pastFinals.senseLine, "");
  assert.equal(borrowedDescriptions({ draft: borrowedDraft, finals: [past], sourcesText: "Halden Group invests USD 8 million in Shopify." }).length > 0, true);

  const quoted = "Shopify is a SaaS platform that enables";
  const named = await completePastFinals({
    draft: borrowedDraft,
    methodologyNote: "The draft uses only the figures, dates, and names from today's sources. The round is the Series B.",
    begun,
    sources: [{ text: "Halden Group invests USD 8 million in Shopify." }],
    callModel: async () => ({
      text: JSON.stringify({
        pass: false,
        lookAt: `The description "a saas platform that enables merchants to set up and run online stores" comes from your LinkedIn post, not today's sources.`,
        reasons: ["description"],
        methodologySection: "This draft followed the structure and tone of the LinkedIn post and set aside a description of the business, because today's sources do not describe what Shopify does. The figures come from today's sources.",
      }),
    }),
    redraft: async () => borrowedDraft,
  });
  const namedMessage = named.pastFinals.leaks.map((row) => row.message).join(" ");
  assert.equal(named.pastFinals.senseLine, "");
  assert.equal(namedMessage.includes(quoted), true);
  assert.equal(namedMessage.includes("merchants"), false);
  assert.equal(named.pastFinals.senseLine.includes("Read this draft against today's sources"), false);
  assert.equal(/only the figures/.test(named.methodologyNote), false);
  assert.match(named.methodologyNote, /The round is the Series B/);
  assert.equal(/accurac/i.test(named.methodologyNote), false);
  assert.equal(restoreDraftQuotes(`See "${quoted.toLowerCase()}" here.`, borrowedDraft).includes(quoted), true);
});

test("a methodology section that claims inaccuracies is not used", () => {
  const section = methodologySectionFrom({
    prose: "The past text contained inaccuracies about the valuation and the draft corrected them for accuracy.",
    usable: [final({ relation: "same", title: "LinkedIn post" })],
  });
  assert.equal(/accurac|inaccurac/i.test(section), false);
  assert.match(section, /The draft follows your Shopify LinkedIn post \(Final, 4 December 2026\)/);
  const named = methodologySectionFrom({
    prose: "",
    usable: [final({ relation: "same", title: "LinkedIn post", because: "Halden Group invested in Shopify's Series B." })],
  });
  assert.match(named, /LinkedIn post/i);
  assert.equal(named.includes("halden"), false);
  assert.match(methodologySectionFrom({ prose: "", usable: [] }), /your past texts/);
});

test("a false only-facts sentence is removed when a leak remains", () => {
  const note = withoutFalseSourceClaim(
    "The draft uses only the figures, dates, and names from today's sources. The round is the Series B.",
    true,
  );
  assert.equal(/only the figures/.test(note), false);
  assert.match(note, /Series B/);
  assert.match(withoutFalseSourceClaim("The round is the Series B.", false), /Series B/);
});
