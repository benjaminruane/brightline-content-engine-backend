/**
 * B657. Public texts approximate restricted figures. Complete texts do not.
 * The methodology note does not claim the draft used only the source when a
 * description was carried. Draft spelling follows the account setting.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { applyAccountSpelling } from "../lib/qc/account-spelling.mjs";
import { assertsSourceOnly, withoutFalseSourceClaim } from "../lib/past-finals.mjs";
import { renderHouseStylePage, renderReviewStyleRules, resolveStyleChoices } from "../lib/style-guide/render.mjs";
import { applyHouseStyleUpdate } from "../lib/style-guide/house-style-update.mjs";
import {
  approximateNumber,
  applyConfidentialFigures,
  growthPhrase,
} from "../lib/style-guide/confidential-figures.mjs";
import { settlePublicDraft } from "../lib/style-guide/public-figures.mjs";

const SHOPIFY = "Investment committee note, 28 November 2026. Halden Group has agreed to invest USD 8 million in Shopify's Series B financing, led by Halden Group, at a pre-money valuation of USD 40 million. Shopify now serves about 18,000 merchants and reached annualised revenue of USD 9.1 million in October 2026, up 65% year on year. The company remains profitable.";

const sources = [{ name: "Pasted source 1", publicationState: "restricted", text: SHOPIFY }];

function phrase(value, closeness) {
  const row = approximateNumber(value, closeness);
  assert.ok(row, `${value} ${closeness}`);
  assert.equal(row.anchor === value, false);
  return row;
}

test("Close and Broad match the acceptance examples and stay true", () => {
  const nine = phrase(9.1e6, "close");
  assert.equal(nine.word, "more than");
  assert.equal(nine.anchor, 9e6);
  const hundred = phrase(112e6, "close");
  assert.equal(hundred.word, "more than");
  assert.equal(hundred.anchor, 110e6);
  const merchants = phrase(18000, "close");
  assert.equal(merchants.word, "nearly");
  assert.equal(merchants.anchor, 20000);
  const nineBroad = phrase(9.1e6, "broad");
  assert.equal(nineBroad.word, "close to");
  assert.equal(nineBroad.anchor, 10e6);
  const hundredBroad = phrase(112e6, "broad");
  assert.equal(hundredBroad.word, "more than");
  assert.equal(hundredBroad.anchor, 100e6);
  const rounding = phrase(10.02e6, "close");
  assert.equal(rounding.word, "about");
  assert.notEqual(rounding.anchor, 10.02e6);
  assert.equal(phrase(9.1e6, "close").word === "about", false);
  assert.equal(phrase(18000, "close").word === "about", false);
  assert.equal(phrase(18000, "close").word === "more than", false);
});

test("growth bands contain the rate, including flat and declines", () => {
  assert.equal(growthPhrase(0), "broadly stable");
  assert.equal(growthPhrase(1), "broadly stable");
  assert.equal(growthPhrase(-1), "broadly stable");
  assert.equal(growthPhrase(-2), "broadly stable");
  assert.equal(growthPhrase(2), "broadly stable");
  assert.equal(growthPhrase(3), "low single-digit growth");
  assert.equal(growthPhrase(6), "mid single-digit growth");
  assert.equal(growthPhrase(9), "high single-digit growth");
  assert.equal(growthPhrase(65), "double-digit growth");
  assert.equal(growthPhrase(100), "more than doubled");
  assert.equal(growthPhrase(-3), "edged down");
  assert.equal(growthPhrase(-5), "a low single-digit decline");
  assert.equal(growthPhrase(-7), "a mid single-digit decline");
  assert.equal(growthPhrase(-9), "a high single-digit decline");
  assert.equal(growthPhrase(-15), "a double-digit decline");
  assert.equal(growthPhrase(-60), "fell by more than half");
  for (const rate of [0, 1, -1, 3, 6, 9, 65, 100, -3, -5, -7, -9, -15, -60]) {
    assert.ok(growthPhrase(rate), String(rate));
  }
});

test("a model's own rounding is brought back to the House style approximation", () => {
  const closeDrafts = [
    "The company now serves nearly 20,000 merchants and generated annualised revenue of just under USD 10 million in the twelve months to October 2026, representing growth of more than 60% year on year, while remaining profitable.",
    "The company now serves nearly 20,000 merchants and reached annualised revenue of just over USD 9 million in October 2026, up by roughly two-thirds year on year, while remaining profitable.",
    "Shopify now serves nearly 20,000 merchants and reached annualised revenue of just over USD 9 million in the twelve months to October 2026, growing by more than 60% year on year, while remaining profitable.",
    "The company now serves close to 20,000 merchants and reached annualised revenue of just over USD 9 million in October 2026, up by roughly two-thirds over the preceding twelve months.",
  ];
  for (const draft of closeDrafts) {
    const next = applyConfidentialFigures(draft, sources, { confidentialFigures: "close" });
    assert.match(next, /more than USD 9 million/);
    assert.match(next, /about 18,000/);
    assert.match(next, /double-digit growth/);
    assert.equal(/60%|two-thirds|USD 10 million|just over|just under/.test(next), false);
    if (/profitable/.test(draft)) assert.match(next, /profitable/);
  }
  const broad = applyConfidentialFigures(
    "The company now serves nearly twenty thousand merchants and reached annualised revenue of around USD 10 million in October 2026, growing by more than sixty percent year on year, while remaining profitable.",
    sources,
    { confidentialFigures: "broad" },
  );
  assert.match(broad, /close to USD 10 million/);
  assert.match(broad, /more than 10,000/);
  assert.match(broad, /double-digit growth/);
  assert.equal(/sixty percent|twenty thousand|around USD 10 million/.test(broad), false);
  const spaced = applyConfidentialFigures(
    "We are leading Shopify's Series B financing.\n\nClosing is expected in December 2026.",
    sources,
    { confidentialFigures: "close" },
  );
  assert.match(spaced, /financing\.\n\nClosing/);
});

test("a public Shopify sentence approximates, omits investment terms, and does not stub", () => {
  const draft = "Halden Group has agreed to invest USD 8 million in Shopify's Series B financing, led by Halden Group, at a pre-money valuation of USD 40 million. Shopify now serves about 18,000 merchants and reached annualised revenue of USD 9.1 million in October 2026, up 65% year on year. The company remains profitable.";
  const close = applyConfidentialFigures(draft, sources, { confidentialFigures: "close" });
  assert.equal(/USD 8 million|USD 40 million|pre-money|9\.1|65%/.test(close), false);
  assert.match(close, /more than USD 9 million/);
  assert.match(close, /about 18,000 merchants/);
  assert.equal(/nearly 20,000/.test(close), false);
  assert.match(close, /double-digit growth/);
  assert.match(close, /invest in Shopify's Series B financing/);
  assert.equal(/up significantly|at a pre-money valuation\.?$/.test(close), false);
  assert.match(close, /remains profitable/);
  const broad = applyConfidentialFigures(draft, sources, { confidentialFigures: "broad" });
  assert.match(broad, /close to USD 10 million/);
  assert.match(broad, /more than 10,000 merchants/);
  assert.equal(/9\.1|18,000|USD 8 million|USD 40 million/.test(broad), false);
});

test("a stub and a vague stand-in are repaired, and a surviving exact figure is named", async () => {
  const stub = applyConfidentialFigures(
    "We are leading Shopify's Series B financing at a pre-money valuation. Shopify reached annualised revenue in October 2026, up significantly year on year.",
    sources,
    { confidentialFigures: "close" },
  );
  assert.equal(/pre-money valuation/.test(stub), false);
  assert.equal(/up significantly/.test(stub), false);
  assert.match(stub, /We are leading Shopify's Series B financing/);
  assert.match(stub, /double-digit growth/);
  const kept = await settlePublicDraft({
    draft: "The sale generated a gross multiple of 2.8x.",
    sources: [{ name: "Notice", publicationState: "restricted", text: "a gross multiple of 2.8x" }],
    visibility: "PUBLIC",
    regenerate: async () => "The sale generated a gross multiple of 2.8x.",
  });
  assert.match(kept.note, /2\.8x/);
  assert.match(kept.note, /still in this draft/);
  assert.match(kept.text, /2\.8x/);
});

test("a complete draft is unchanged, and a published source keeps the exact figure", async () => {
  const draft = "Revenue was USD 9.1 million, up 65%.";
  const complete = await settlePublicDraft({
    draft,
    sources,
    visibility: "COMPLETE",
    regenerate: async () => {
      throw new Error("a complete draft must not be regenerated");
    },
  });
  assert.equal(complete.text, draft);
  assert.equal(complete.note, "");
  const published = await settlePublicDraft({
    draft: "Shopify reached revenue of USD 9.1 million, up 65%, and serves about 18,000 merchants.",
    sources: [{ name: "Press release", publicationState: "published_external", text: SHOPIFY }],
    visibility: "public",
    regenerate: async () => {
      throw new Error("a published figure must not be regenerated");
    },
  });
  assert.match(published.text, /USD 9\.1 million/);
  assert.match(published.text, /65%/);
  assert.match(published.text, /18,000/);
  assert.equal(published.note, "");
});

test("the house style choice defaults to Close and persists", () => {
  const fresh = resolveStyleChoices(null);
  assert.equal(fresh.confidentialFigures, "close");
  const page = renderHouseStylePage(null);
  const row = page.settingsChoices.find((item) => item.id === "confidentialFigures");
  assert.equal(row.label, "Confidential figures in public texts");
  assert.equal(row.selected, "close");
  assert.match(row.example, /How closely public texts may approximate figures from restricted sources/);
  assert.deepEqual(row.options.map((item) => item.id), ["close", "broad"]);
  const saved = applyHouseStyleUpdate({ spelling: "US", thousands: "comma", style_choices: {} }, {
    choices: { confidentialFigures: "broad" },
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.choices.confidentialFigures, "broad");
  const again = renderHouseStylePage(saved.choices);
  assert.equal(again.settingsChoices.find((item) => item.id === "confidentialFigures").selected, "broad");
  const review = renderReviewStyleRules(fresh, { all: true });
  assert.equal(review.some((item) => item.id === "confidential_figures"), false);
});

test("a carried description strips a source-only claim by meaning, including the preview sentence", () => {
  const preview = "No figures or claims beyond those in the source were introduced. Its description of Shopify was reused and is marked for you to check.";
  assert.equal(assertsSourceOnly("No figures or claims beyond those in the source were introduced."), true);
  assert.equal(assertsSourceOnly("The draft uses only today's sources."), true);
  assert.equal(assertsSourceOnly("This draft is based solely on the source."), true);
  assert.equal(assertsSourceOnly("It presents only figures and facts supported by the source."), true);
  assert.equal(assertsSourceOnly("The figures come from today's sources."), false);
  assert.equal(assertsSourceOnly("The round is the Series B."), false);
  const note = withoutFalseSourceClaim(preview, true);
  assert.equal(/beyond those in the source/.test(note), false);
  assert.match(note, /was reused and is marked/);
  assert.match(withoutFalseSourceClaim(preview, false), /beyond those in the source/);
});

test("draft spelling follows the account setting and leaves a quotation alone", () => {
  const line = "Revenue was annualised. The source said 'annualised revenue'.";
  assert.match(applyAccountSpelling(line, "US"), /^Revenue was annualized\./);
  assert.match(applyAccountSpelling(line, "US"), /'annualised revenue'/);
  const two = "Shopify's revenue was annualised. Shopify's plan continues.";
  assert.match(applyAccountSpelling(two, "US"), /annualized/);
  assert.equal(/annualised/.test(applyAccountSpelling(two, "US")), false);
  assert.match(applyAccountSpelling("Revenue was annualized.", "UK"), /annualised/);
  assert.equal(/annualized/.test(applyAccountSpelling("Revenue was annualized.", "UK")), false);
  const generate = readFileSync(new URL("../api/generate.js", import.meta.url), "utf8");
  const rewrite = readFileSync(new URL("../api/rewrite.js", import.meta.url), "utf8");
  assert.match(generate, /settlePublicDraft/);
  assert.match(rewrite, /settlePublicDraft/);
});
