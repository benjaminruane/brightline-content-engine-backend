/**
 * B691. Five house-style conventions become choices; deal moves to Banned words.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { applyGuideAutoFix } from "../lib/style-guide/auto-fix.mjs";
import {
  STYLE_CHOICE_DEFAULTS,
  STYLE_CHOICE_EXISTING_DEFAULTS,
  renderDraftingInstructions,
  renderHouseStylePage,
  resolveStyleChoices,
} from "../lib/style-guide/render.mjs";
import { applyConventionNotesToCard } from "../lib/qc/convention-scan.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { STYLE_GUIDE } from "../lib/style-guide/guide.mjs";

const EXISTING = resolveStyleChoices({
  spelling: "US",
  ...STYLE_CHOICE_EXISTING_DEFAULTS,
});

function fixed(text, choices) {
  return applyGuideAutoFix(text, {
    outputType: "reporting_commentary",
    authoringOrganisation: "Halden Group",
    styleChoices: choices,
  }).text;
}

test("pipeline stamp is unchanged", () => {
  assert.equal(reviewContentStamp(), "81fb402ada31691b");
});

test("migration 021 exists and pins today's behaviour for existing accounts", () => {
  const dir = path.join(process.cwd(), "db/migrations");
  const files = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  assert.equal(files.includes("021_house_style_conventions.sql"), true);
  const sql = readFileSync(path.join(dir, "021_house_style_conventions.sql"), "utf8");
  assert.match(sql, /managerTerm/);
  assert.match(sql, /'manager'/);
  assert.match(sql, /public_market/);
  assert.match(sql, /yearOnYear/);
  assert.match(sql, /oxfordComma/);
  assert.match(sql, /countryAbbrev/);
  assert.match(sql, /deal/);
});

test("new-account defaults match item 4", () => {
  const us = resolveStyleChoices(null);
  assert.equal(us.managerTerm, "general_partner");
  assert.equal(us.comparables, "listed");
  assert.equal(us.yearOnYear, "over");
  assert.equal(us.oxfordComma, "on");
  assert.equal(us.countryAbbrev, "plain");
  assert.deepEqual(us.bannedWords, []);
  const uk = resolveStyleChoices({ spelling: "UK" });
  assert.equal(uk.yearOnYear, "on");
  assert.equal(STYLE_CHOICE_DEFAULTS.managerTerm, "general_partner");
});

test("existing-account defaults keep today's behaviour and include deal", () => {
  assert.equal(EXISTING.managerTerm, "manager");
  assert.equal(EXISTING.comparables, "public_market");
  assert.equal(EXISTING.yearOnYear, "on");
  assert.equal(EXISTING.oxfordComma, "on");
  assert.equal(EXISTING.countryAbbrev, "plain");
  assert.deepEqual(EXISTING.bannedWords, ["deal"]);
});

test("each choice drives drafting instructions", () => {
  const manager = renderDraftingInstructions({ styleChoices: { ...EXISTING, managerTerm: "manager" } });
  assert.match(manager, /Write manager for the firm running a fund/);
  const gp = renderDraftingInstructions({ styleChoices: { ...EXISTING, managerTerm: "general_partner" } });
  assert.match(gp, /Write general partner for the firm running a fund/);
  const listed = renderDraftingInstructions({ styleChoices: { ...EXISTING, comparables: "listed" } });
  assert.match(listed, /listed comparables/);
  const yoy = renderDraftingInstructions({ styleChoices: { ...EXISTING, yearOnYear: "over" } });
  assert.match(yoy, /year over year/);
  const oxfordOff = renderDraftingInstructions({ styleChoices: { ...EXISTING, oxfordComma: "off" } });
  assert.match(oxfordOff, /Do not use the Oxford comma/);
  const dotted = renderDraftingInstructions({ styleChoices: { ...EXISTING, countryAbbrev: "dotted" } });
  assert.match(dotted, /U\.S\. and U\.K\./);
});

test("auto-fix and house style notes follow each choice", () => {
  // B693. Manager / investment partner / general partner is never auto-swapped.
  assert.equal(
    fixed("The general partner used listed comparables year over year in the U.S. market.", EXISTING),
    "The general partner used public market comparables year on year in the US market.",
  );
  const nonDefault = resolveStyleChoices({
    spelling: "US",
    managerTerm: "investment_partner",
    comparables: "listed",
    yearOnYear: "over",
    oxfordComma: "on",
    countryAbbrev: "dotted",
  });
  assert.equal(
    fixed("The general partner used public market comparables year on year in the US market.", nonDefault),
    "The general partner used listed comparables year over year in the U.S. market.",
  );
  assert.equal(
    fixed("The portfolio manager used listed comparables.", nonDefault),
    "The portfolio manager used listed comparables.",
  );

  const card = applyConventionNotesToCard(
    {
      statement: "The general partner used listed comparables year over year in the U.S. Legal, tax and operations advisers attended.",
      houseStyleConcerns: [{
        concernCode: "oxford_comma",
        note: "Oxford comma: add a comma before \"and\" in this list (Legal, tax, and operations advisers).",
        quote: "Legal, tax and operations advisers",
      }],
    },
    { houseStyle: EXISTING },
  );
  const codes = (card.houseStyleConcerns || []).map((row) => row.concernCode || row.ruleId);
  assert.equal(codes.includes("general_partner"), true);
  assert.equal(codes.includes("public_market_comparables"), true);
  assert.equal(codes.includes("year_on_year"), true);
  assert.equal(codes.includes("country_abbreviation"), true);
  assert.equal(codes.includes("oxford_comma"), true);
  const oxford = card.houseStyleConcerns.find((row) => (row.concernCode || row.ruleId) === "oxford_comma");
  assert.match(oxford.message || oxford.note, /needs judgement/);

  const off = applyConventionNotesToCard(
    {
      statement: "Legal, tax and operations advisers attended.",
      houseStyleConcerns: [{ concernCode: "oxford_comma", note: "Oxford comma: add a comma." }],
    },
    { houseStyle: { ...EXISTING, oxfordComma: "off" } },
  );
  assert.equal((off.houseStyleConcerns || []).some((row) => (row.concernCode || row.ruleId) === "oxford_comma"), false);
});

test("deal is not a drafting or page rule; banned words cover it", () => {
  const deal = STYLE_GUIDE.find((entry) => entry.id === "deal_word");
  assert.equal(deal?.draftingHidden, true);
  assert.equal(deal?.pageHidden, true);
  const draft = renderDraftingInstructions({ styleChoices: EXISTING });
  assert.equal(draft.includes("Do not write deal"), false);
  assert.match(draft, /Do not use any of these words: deal/);
  const page = renderHouseStylePage(EXISTING);
  assert.equal(page.groups.some((group) => group.rules.some((rule) => rule.id === "deal_word")), false);
  assert.deepEqual(page.bannedWords, ["deal"]);
  const removed = resolveStyleChoices({ ...EXISTING, bannedWords: [] });
  assert.deepEqual(removed.bannedWords, []);
  assert.equal(renderDraftingInstructions({ styleChoices: removed }).includes("Do not use any of these words: deal"), false);
  assert.equal(renderDraftingInstructions({ styleChoices: removed }).includes("This account has no banned words."), true);
});

test("house style page exposes the five new choices", () => {
  const page = renderHouseStylePage(EXISTING);
  const ids = page.settingsChoices.map((row) => row.id);
  for (const id of ["managerTerm", "comparables", "yearOnYear", "oxfordComma", "countryAbbrev"]) {
    assert.equal(ids.includes(id), true, id);
  }
  const manager = page.settingsChoices.find((row) => row.id === "managerTerm");
  assert.deepEqual(manager.options.map((row) => row.label), [
    "Manager",
    "Investment partner",
    "General partner",
  ]);
});
