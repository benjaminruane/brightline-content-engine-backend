import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  PAST_FINAL_WORD_CAP,
  candidatesFromRows,
  libraryFromCandidates,
  publicFinal,
  publicLibraryFinal,
} from "../lib/past-finals.mjs";

function longMarkedText(words) {
  return Array.from({ length: words }, (_, i) => `word${i + 1}`).join(" ");
}

function finalRow(overrides = {}) {
  const marked = typeof overrides.markedText === "string"
    ? overrides.markedText
    : "Valuation rose across the portfolio.";
  const versionId = overrides.versionId || "v1";
  return {
    review_id: overrides.reviewId || "q2",
    text_name: overrides.title || "Q2 investor letter",
    draft_text: overrides.draftText || "Draft fallback that must not replace an empty mark.",
    text_type: overrides.textType || "OTHER_UPDATE",
    output_type: overrides.outputType || "investor_letter",
    investments: overrides.investments || ["ABC Ltd"],
    portfolio_companies: overrides.portfolioCompanies || ["Port Co"],
    as_at: overrides.asAt || "30 June 2026",
    versions: [{ id: versionId, text: marked }],
    events: [{
      id: 1,
      action: "mark_final",
      createdAt: overrides.markedAt || "2026-07-01T00:00:00.000Z",
      versionId,
      redCount: 0,
    }],
    ...overrides.row,
  };
}

test("library returns the full marked text and portfolio companies", () => {
  const body = longMarkedText(PAST_FINAL_WORD_CAP + 40);
  const rows = candidatesFromRows([finalRow({
    reviewId: "long",
    markedText: body,
    portfolioCompanies: ["Clinic One", "Clinic Two"],
  })], "day_month");
  assert.equal(rows[0].text.split(/\s+/).length, PAST_FINAL_WORD_CAP);
  assert.equal(rows[0].fullText.split(/\s+/).length, PAST_FINAL_WORD_CAP + 40);
  assert.deepEqual(rows[0].portfolioCompanies, ["Clinic One", "Clinic Two"]);

  const library = libraryFromCandidates(rows);
  assert.equal(library.length, 1);
  assert.equal(library[0].text, body);
  assert.equal(library[0].wordCount, PAST_FINAL_WORD_CAP + 40);
  assert.equal(library[0].versionId, "v1");
  assert.deepEqual(library[0].portfolioCompanies, ["Clinic One", "Clinic Two"]);
  assert.equal(library[0].textTypeLabel, rows[0].textTypeLabel);
  assert.equal(library[0].outputLabel, rows[0].outputLabel);
  assert.equal(library[0].asAt, "30 June 2026");
  assert.equal(library[0].markedAt, "2026-07-01T00:00:00.000Z");
});

test("Generate selection payload stays on publicFinal fields only", () => {
  const rows = candidatesFromRows([finalRow({
    markedText: longMarkedText(PAST_FINAL_WORD_CAP + 10),
    portfolioCompanies: ["Port Co"],
  })], "day_month");
  const selected = publicFinal(rows[0]);
  assert.deepEqual(Object.keys(selected).sort(), [
    "asAt",
    "investments",
    "label",
    "markedAt",
    "outputLabel",
    "reviewId",
    "textType",
    "textTypeLabel",
    "title",
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(selected, "text"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(selected, "portfolioCompanies"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(selected, "versionId"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(selected, "wordCount"), false);

  const library = publicLibraryFinal(rows[0]);
  assert.ok(library.text.split(/\s+/).length > PAST_FINAL_WORD_CAP);
  assert.deepEqual(library.portfolioCompanies, ["Port Co"]);
});

test("a final with no marked version text is omitted from the library", () => {
  const emptyMark = candidatesFromRows([finalRow({
    reviewId: "empty",
    markedText: "   ",
    draftText: "Draft body that must not enter the library.",
  })], "day_month");
  assert.equal(emptyMark[0].final, true);
  assert.equal(emptyMark[0].fullText, "");
  assert.deepEqual(libraryFromCandidates(emptyMark), []);
});

test("the open text is excluded before the library is built", () => {
  const rows = candidatesFromRows([
    finalRow({ reviewId: "self", markedText: "Self marked body." }),
    finalRow({ reviewId: "other", markedText: "Other marked body.", asAt: "30 September 2026" }),
  ], "day_month");
  const finals = rows.filter((row) => row.final === true && row.reviewId !== "self");
  const library = libraryFromCandidates(finals);
  assert.deepEqual(library.map((row) => row.reviewId), ["other"]);
});

test("past-finals route returns library beside selected and available", () => {
  const source = readFileSync(new URL("../api/past-finals.js", import.meta.url), "utf8");
  assert.match(source, /libraryFromCandidates/);
  assert.match(source, /library:\s*libraryFromCandidates\(finals\)/);
  assert.match(source, /selected:\s*selected\.map\(publicFinal\)/);
  assert.match(source, /available:\s*finals\.map\(publicFinal\)/);
});

test("SQL reads portfolio companies for the library", () => {
  const source = readFileSync(new URL("../lib/past-finals.mjs", import.meta.url), "utf8");
  assert.match(source, /textTags'->'portfolioCompanies'/);
});
