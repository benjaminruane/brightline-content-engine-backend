import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  appendPastFinalBlock,
  attachMethodologySection,
  candidatesFromRows,
  choiceFromBody,
  countNoteWords,
  detailKeysIn,
  fitMethodologySection,
  followingStyleLine,
  leakCheck,
  leaksStillInDraft,
  pastFinalGuidance,
  pastFinalsRequested,
  selectPastFinals,
  resolveSelection,
} from "../lib/past-finals.mjs";
import { completePastFinals } from "../lib/past-finals-draft.mjs";

function final(overrides) {
  return {
    reviewId: "q2",
    final: true,
    textType: "OTHER_UPDATE",
    investments: ["ABC Ltd"],
    asAt: "30 June 2026",
    markedAt: "2026-07-01T00:00:00.000Z",
    title: "Q2 investor letter",
    outputType: "investor_letter",
    outputLabel: "Investor letter",
    text: "Valuation rose and the outlook is bright.",
    redCount: 0,
    ...overrides,
  };
}

test("selection prefers the same investment and text type, then the same type, and keeps a red Final", () => {
  const self = final({ reviewId: "self", asAt: "30 September 2026" });
  const draft = final({ reviewId: "draft", final: false, asAt: "30 September 2026" });
  const otherType = final({ reviewId: "exit", textType: "DIRECT_INVESTMENT_EXIT", asAt: "30 September 2026" });
  const older = final({ reviewId: "q1", asAt: "31 March 2026" });
  const newest = final({ reviewId: "q3", asAt: "30 September 2026", redCount: 2 });
  const third = final({ reviewId: "q4", asAt: "31 December 2026" });
  const otherInvestment = final({ reviewId: "other", investments: ["Other Co"], asAt: "31 December 2026" });
  const picked = selectPastFinals({
    candidates: [self, draft, otherType, older, newest, third, otherInvestment],
    selfId: "self",
    textType: "OTHER_UPDATE",
    investments: ["ABC Ltd"],
  });
  assert.deepEqual(picked.map((row) => row.reviewId), ["q4", "q3"]);
  assert.equal(picked.some((row) => row.redCount === 2), true);

  const fallback = selectPastFinals({
    candidates: [otherInvestment, otherType, draft],
    selfId: "self",
    textType: "OTHER_UPDATE",
    investments: ["ABC Ltd"],
  });
  assert.deepEqual(fallback.map((row) => row.reviewId), ["other"]);
});

test("a marked final with an open red card is readable, and its marked text is kept", () => {
  const rows = candidatesFromRows([{
    review_id: "q2",
    text_name: "Q2 investor letter",
    output_type: "investor_letter",
    draft_text: "Edited after final.",
    text_type: "OTHER_UPDATE",
    output_type: "investor_letter",
    investments: ["ABC Ltd"],
    as_at: "30 June 2026",
    versions: [{ id: "v1", text: "Valuation rose across the portfolio." }],
    events: [{ id: 1, action: "mark_final", createdAt: "2026-07-01T00:00:00.000Z", versionId: "v1", redCount: 2 }],
  }], "day_month");
  assert.equal(rows[0].final, true);
  assert.equal(rows[0].redCount, 2);
  assert.equal(rows[0].text, "Valuation rose across the portfolio.");
  assert.match(rows[0].label, /ABC Ltd investor letter \(Final, 30 June 2026\)/);
});

test("None and a missing request leave the draft prompt unchanged", () => {
  assert.equal(pastFinalsRequested({}), false);
  assert.equal(pastFinalsRequested({ pastFinals: { mode: "none" } }), true);
  assert.deepEqual(choiceFromBody({ pastFinals: { mode: "none" } }), { mode: "none", reviewIds: [] });
  const base = "INSTRUCTIONS:\nMake the close shorter\n\nSOURCES:\nToday";
  assert.equal(appendPastFinalBlock(base, ""), base);
  assert.equal(appendPastFinalBlock(base, "   "), base);
  assert.deepEqual(resolveSelection([final()], { mode: "none" }, { selfId: "self", textType: "OTHER_UPDATE", investments: ["ABC Ltd"] }), []);
});

test("a chosen pair is kept, and a new text's default does not reuse None", () => {
  const rows = [final({ reviewId: "q2" }), final({ reviewId: "q3", asAt: "30 September 2026" })];
  const chosen = resolveSelection(rows, { mode: "chosen", reviewIds: ["q2"] }, {
    selfId: "self",
    textType: "OTHER_UPDATE",
    investments: ["ABC Ltd"],
  });
  assert.deepEqual(chosen.map((row) => row.reviewId), ["q2"]);
  const fresh = resolveSelection(rows, { mode: "default", reviewIds: [] }, {
    selfId: "self",
    textType: "OTHER_UPDATE",
    investments: ["ABC Ltd"],
  });
  assert.deepEqual(fresh.map((row) => row.reviewId), ["q3", "q2"]);
});

test("past finals sit below the writer's instructions and the writing rules", () => {
  const base = "INSTRUCTIONS:\nMake the close shorter\n\nFollow the writing rules in the system message.";
  const block = pastFinalGuidance([final({ relation: "opposite", label: "Q2 (Final)", because: "Q2 was a rise." })]);
  const next = appendPastFinalBlock(base, block);
  assert.ok(next.startsWith(base));
  assert.ok(next.indexOf("Make the close shorter") < next.indexOf("Past finals"));
  assert.match(next, /writer's instructions/);
  assert.match(next, /writing rules/);
  assert.match(next, /order of topics only/);
  assert.match(next, /must rest on today's sources/);
});

test("leak check flags a past-final detail that today's sources do not have", () => {
  const past = final({
    title: "Q2 investor letter",
    outputType: "investor_letter",
    outputLabel: "Investor letter",
    text: "The fund held 14 warehouses and returned 11.2 percent at 30 June 2026 under Ostara European.",
  });
  const sourcesText = "The fund returned 11.2% at 30 Jun 2026.";
  const draft = "The fund held fourteen warehouses and returned 11.2 percent at 30 June 2026 under Ostara European.";
  const leaks = leakCheck({ draft, finals: [past], sourcesText });
  const phrases = leaks.map((row) => row.phrase);
  assert.equal(phrases.includes("fourteen warehouses"), true);
  assert.equal(leaks.some((row) => row.key.startsWith("figure:11.2%")), false);
  assert.equal(leaks.some((row) => row.key.startsWith("date:")), false);
  assert.equal(phrases.includes("Ostara European"), true);
  assert.match(leaks[0].message, /comes from your ABC Ltd investor letter \(Final, 30 June 2026\) and isn't in today's sources/);
  const cleared = leaksStillInDraft("The fund returned 11.2 percent at 30 June 2026.", leaks);
  assert.equal(cleared.some((row) => row.key.includes("warehouses") || row.phrase.includes("warehouses")), false);
  assert.equal(detailKeysIn("30 June 2026")[0].key, detailKeysIn("30 Jun 2026")[0].key);
});

test("sense check redrafts once, and a second failure leaves one line", async () => {
  const section = "Past texts used: Q2 investor letter, Final, as at 30 June 2026. Borrowed the order of topics and the opening on strategy. Set aside its phrasing on valuation, because Q2 described a rise and this quarter shows a decline in the figures.";
  let senseCalls = 0;
  let redrafts = 0;
  const begun = {
    block: "Past finals",
    choice: { mode: "default" },
    selected: [final()],
    usable: [final({ relation: "opposite" })],
    dropped: [],
  };
  const callModel = async ({ traceName }) => {
    senseCalls += 1;
    if (senseCalls === 1) {
      return { text: JSON.stringify({ pass: false, lookAt: "The tone is still too bright.", reasons: ["too bright"], methodologySection: section, finals: [] }) };
    }
    return {
      text: JSON.stringify({
        pass: true,
        lookAt: "",
        reasons: [],
        methodologySection: section,
        finals: [{ reviewId: "q2", use: "layout", explanation: "Q2 described a rise; this quarter shows a decline, so only its layout was used." }],
      }),
    };
  };
  const passed = await completePastFinals({
    draft: "Valuation rose sharply.",
    methodologyNote: "The sources were the quarterly pack.",
    begun,
    sources: [{ text: "Valuation fell." }],
    callModel,
    redraft: async () => {
      redrafts += 1;
      return "Valuation fell in the quarter.";
    },
  });
  assert.equal(redrafts, 1);
  // B660b: one sense call; after redraft the first reading's panel lines are kept when present.
  assert.equal(senseCalls, 1);
  assert.equal(passed.pastFinals.senseLine, "");
  assert.equal(passed.draft, "Valuation fell in the quarter.");
  assert.ok(passed.methodologyNote.startsWith("The sources were the quarterly pack."));
  assert.ok(countNoteWords(section) >= 30 && countNoteWords(section) <= 55);

  senseCalls = 0;
  const failed = await completePastFinals({
    draft: "Valuation rose sharply.",
    methodologyNote: "The sources were the quarterly pack.",
    begun,
    sources: [{ text: "Valuation fell." }],
    callModel: async () => ({ text: JSON.stringify({ pass: false, lookAt: "Look at the valuation tone.", reasons: ["tone"], methodologySection: section, finals: [{ reviewId: "q2", use: "layout", explanation: "Q2 described a rise; this quarter shows a decline, so only its layout was used." }] }) }),
    redraft: async () => "Still too bright.",
  });
  // B660b: after redraft, named lookAt is cleared without a second sense call.
  assert.equal(failed.pastFinals.senseLine, "");
  assert.equal(failed.redrafted, true);
  assert.equal(failed.draft, "Valuation fell. Still too bright.");
});

test("the methodology section is absent when no past final was used, and a long one is cut to 40 words", () => {
  const note = "The sources were the quarterly pack.";
  assert.equal(attachMethodologySection(note, ""), note);
  const long = Array.from({ length: 80 }, (_, index) => `word${index}`).join(" ");
  const fitted = fitMethodologySection(long);
  assert.equal(countNoteWords(fitted), 40);
  const withSection = attachMethodologySection(note, "Borrowed the order. Set aside the rise.");
  assert.ok(withSection.startsWith(note));
  assert.match(withSection, /Borrowed the order/);
});

test("the following line names the finals and does not explain them", () => {
  const line = followingStyleLine([
    { label: "ABC Ltd investor letter (Final, 30 June 2026)" },
  ]);
  assert.equal(line, "Following the style of: ABC Ltd investor letter (Final, 30 June 2026).");
  assert.equal(line.includes("rise"), false);
});

test("generate and rewrite append past finals only when the request asks", () => {
  const generate = readFileSync(new URL("../api/generate.js", import.meta.url), "utf8");
  const rewrite = readFileSync(new URL("../api/rewrite.js", import.meta.url), "utf8");
  assert.match(generate, /if \(pastFinalsRequested\(body\)\)/);
  assert.match(generate, /appendPastFinalBlock\(userPrompt, pastBegun\?\.block\)/);
  assert.match(rewrite, /if \(pastFinalsRequested\(body\)\)/);
  assert.match(rewrite, /appendPastFinalBlock\(prompt, pastBegun\?\.block\)/);
  assert.equal(generate.includes("sessionMeta"), false);
  assert.equal(rewrite.includes("dealInfo"), false);
});
