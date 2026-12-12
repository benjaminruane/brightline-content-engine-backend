/**
 * B657a. Fixed wording is checked by the figure. Vague wording is handed to
 * the reading with the source figure beside it. A public proposal does not
 * put an exact restricted figure back.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { elementFound, extractElements } from "../lib/qc/b394-elements.mjs";
import { statementVerdict } from "../lib/qc/statement-verdict.mjs";
import { readingUserPrompt } from "../lib/qc/reading-review.mjs";
import { guardCardProposals, mapVagueJudgement, settleApproximationNote, vaguePairs } from "../lib/qc/figure-approximation.mjs";
import { applyConfidentialFigures } from "../lib/style-guide/confidential-figures.mjs";
import { noteOnlyAboutDraft, plainPastFinalLine } from "../lib/past-finals.mjs";
import { deployableSmokeTarget } from "../scripts/smoke-preview-endpoints.mjs";

const SOURCE = "Investment committee note. Halden Group has agreed to invest USD 8 million in Shopify's Series B financing at a pre-money valuation of USD 40 million. Shopify now serves about 18,000 merchants and reached annualised revenue of USD 9.1 million in October 2026, up 65% year on year.";
const sources = [{ name: "Pasted source 1", publicationState: "restricted", text: SOURCE }];

function found(statement, surface) {
  const elements = extractElements(statement, statement, SOURCE);
  const element = elements.find((row) => row.surface === surface || String(row.surface).includes(surface));
  assert.ok(element, surface);
  return elementFound(element, SOURCE);
}

test("fixed-meaning wording is true or false without a cutoff", () => {
  assert.equal(found("Revenue was more than USD 9 million.", "USD 9 million"), true);
  assert.equal(found("Revenue was over USD 9 million.", "USD 9 million"), true);
  assert.equal(found("Revenue was above USD 9 million.", "USD 9 million"), true);
  assert.equal(found("Revenue was more than USD 10 million.", "USD 10 million"), false);
  assert.equal(found("Revenue was less than USD 10 million.", "USD 10 million"), true);
  assert.equal(found("Revenue was under USD 9 million.", "USD 9 million"), false);
  assert.equal(found("Revenue was at least USD 9 million.", "USD 9 million"), true);
  assert.equal(found("Revenue was at least USD 10 million.", "USD 10 million"), false);
  assert.equal(found("The company reported double-digit growth.", "double-digit"), true);
  assert.equal(found("Growth was single-digit.", "single-digit"), false);
  assert.equal(found("The gain more than doubled.", "more than doubled"), false);
  assert.equal(found("Revenue was USD 9 million.", "USD 9 million"), true);
  assert.equal(found("Revenue was USD 10 million.", "USD 10 million"), false);
});

test("a false fixed approximation is unsupported and a true one stays supported", () => {
  const falseNote = settleApproximationNote({
    statement: "Revenue was more than USD 10 million.",
    sourceText: SOURCE,
    note: { bucket: "none", text: "The source supports the sentence." },
    visibility: "public",
    sources,
  });
  assert.equal(falseNote.bucket, "none");
  assert.match(falseNote.addedLine, /USD 9\.1 million does not support more than USD 10 million/);
  assert.match(falseNote.text, /The source supports the sentence/);
  const verdict = statementVerdict({
    facts: [{ kind: "figure", surface: "USD 10 million", status: "not_found" }],
    note: falseNote,
    entries: [],
  });
  assert.equal(verdict.state, "not_in_source");
  const trueNote = settleApproximationNote({
    statement: "Revenue was more than USD 9 million, with double-digit growth.",
    sourceText: SOURCE,
    note: { bucket: "conflicts", text: "Double-digit is a vaguer restatement of 65%." },
    visibility: "complete",
    sources,
  });
  assert.equal(trueNote.bucket, "conflicts");
  assert.match(trueNote.text, /vaguer restatement/);
  assert.equal(trueNote.addedLine, undefined);
  const refused = settleApproximationNote({
    statement: "Revenue was more than USD 9 million, with double-digit growth.",
    sourceText: SOURCE,
    note: { refused: true, text: "The note was refused." },
    visibility: "complete",
    sources,
  });
  assert.equal(refused.bucket, undefined);
  assert.equal(refused.addedLine, undefined);
});

test("vague wording is routed to the judgement step", () => {
  const statement = "Shopify now serves nearly 20,000 merchants.";
  const pairs = vaguePairs(statement, SOURCE);
  assert.ok(pairs.some((row) => /nearly 20,000/.test(row.wording) && /18,000/.test(row.beside)));
  const prompt = readingUserPrompt(statement, [], null, { sourceText: SOURCE, visibility: "public" });
  assert.match(prompt, /nearly 20,000/);
  assert.match(prompt, /18,000/);
  assert.match(prompt, /This text is public/);
  assert.deepEqual(mapVagueJudgement("fair"), { bucket: "none", state: "nothing_raised" });
  assert.deepEqual(mapVagueJudgement("stretch"), { bucket: "beyond", state: "beyond" });
  assert.deepEqual(mapVagueJudgement("misleading"), { bucket: "conflicts", state: "conflicts" });
  const stretch = settleApproximationNote({
    statement,
    sourceText: SOURCE,
    note: { bucket: "beyond", text: "Nearly 20,000 stretches the source's 18,000; about 18,000 would be closer." },
    visibility: "public",
    sources,
  });
  assert.equal(stretch.bucket, "beyond");
  const fair = settleApproximationNote({
    statement: "Shopify now serves about 18,000 merchants.",
    sourceText: SOURCE,
    note: { bucket: "beyond", text: "About 18,000 is a vaguer restatement." },
    visibility: "public",
    sources,
  });
  assert.equal(fair.bucket, "beyond");
  assert.match(fair.text, /vaguer restatement/);
  const misleading = settleApproximationNote({
    statement: "Revenue was broadly stable.",
    sourceText: "Revenue fell 30% year on year.",
    note: { bucket: "conflicts", text: "Broadly stable is the wrong direction for a 30% fall." },
    visibility: "complete",
    sources,
  });
  assert.equal(misleading.bucket, "conflicts");
});

test("a public proposal does not put an exact restricted figure back", () => {
  const card = guardCardProposals({
    visibility: "public",
    proposalSources: sources,
    houseStyle: { confidentialFigures: "close" },
    conflictProposal: {
      proposedChange: "Replace 'more than USD 10 million' with 'USD 9.1 million'.",
      resultingSentence: "Revenue was USD 9.1 million.",
    },
    evidenceSuggestedDirection: "Replace 'more than USD 10 million' with 'USD 9.1 million'.",
  });
  const blob = JSON.stringify(card.conflictProposal);
  assert.equal(/9\.1/.test(blob), false);
  assert.match(card.conflictProposal.proposedChange, /more than USD 10 million/);
  assert.match(card.conflictProposal.proposedChange, /with more than USD 9 million/);
  assert.equal(/9\.1/.test(card.evidenceSuggestedDirection), false);
});

test("an omitted investment term is not requested, and an exact one in public is flagged", () => {
  const omitted = settleApproximationNote({
    statement: "We are leading Shopify's Series B financing.",
    sourceText: SOURCE,
    note: { bucket: "none", text: "The source supports the sentence." },
    visibility: "public",
    sources,
  });
  assert.equal(omitted.bucket, "none");
  const exact = settleApproximationNote({
    statement: "The pre-money valuation is USD 40 million.",
    sourceText: SOURCE,
    note: { bucket: "none", text: "The source supports the sentence." },
    visibility: "public",
    sources,
  });
  assert.equal(exact.bucket, "none");
  assert.doesNotMatch(exact.text, /restricted valuation/);
  const published = settleApproximationNote({
    statement: "The pre-money valuation is USD 40 million.",
    sourceText: SOURCE,
    note: { bucket: "none", text: "The source supports the sentence." },
    visibility: "public",
    sources: [{ publicationState: "published_external", text: SOURCE }],
  });
  assert.equal(published.bucket, "none");
});

test("drafting repeats a source approximation, repairs a stub, and the note stays truthful", () => {
  const close = applyConfidentialFigures(
    "We are leading the Series B financing of USD 8 million. Shopify now serves about 18,000 merchants and reached revenue of USD 9.1 million, up 65%.",
    sources,
    { confidentialFigures: "close" },
  );
  assert.match(close, /about 18,000 merchants/);
  assert.match(close, /more than USD 9 million/);
  assert.match(close, /double-digit growth/);
  assert.equal(/financing of\./.test(close), false);
  assert.match(close, /Shopify's Series B financing/);
  assert.equal(/\bUSD 8 million\b|\bUSD 9\.1\b|\b65%/.test(close), false);
  assert.equal(plainPastFinalLine("Both today's texts were used, and the past sources were the model."), "Both today's sources were used, and the past texts were the model.");
  const note = noteOnlyAboutDraft("Valuation figures are rounded. The opening follows the earlier letter.", "The opening follows the earlier letter.");
  assert.equal(/valuation/i.test(note), false);
  assert.match(note, /earlier letter/);
});

test("smoke fails when the pushed commit will not become preview", () => {
  const skipped = deployableSmokeTarget({
    head: "bed6f22",
    commits: [{ sha: "bed6f22", files: ["tests/b657-public-figures.test.mjs"] }],
  });
  assert.match(skipped.fail, /HEAD bed6f22/);
  assert.match(skipped.fail, /preview will not show it/);
});
