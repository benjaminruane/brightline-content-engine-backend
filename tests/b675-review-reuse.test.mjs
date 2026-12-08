/**
 * B675. Borrowed Final wording is labelled carried over. No model call.
 * No spans: labels on fixtures and the labelled corpus do not move.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { assessmentCountLines, combinedVerdict } from "../lib/qc/combined-verdict.mjs";
import {
  applyExitGate,
  carriedOverLabel,
  verifyReuseSpans,
} from "../lib/qc/exit-gate.mjs";
import { CARRIED_HOW_TO_READ, HOW_TO_READ_LABELS, howToReadLabels } from "../lib/export/export-blocks.mjs";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";
import { carriedOverCountLine, summariseReview } from "../lib/qc/review-summary.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAMP = "c8d9f6d5f1e1d2d8";
const DATE = "30 November 2026";
const SENTENCE = "Alpha kept the twelve percent stake.";
const FINAL_TEXT = "Alpha kept the twelve percent stake. The fund opened in 2019.";

function silentBeyond(extra = {}) {
  return {
    statement: SENTENCE,
    sentenceState: "beyond",
    statementVerdict: { state: "beyond", tier: "light", setBy: { branch: "reasonAgrees" } },
    shownReason: "The source does not mention this wording.",
    evidenceSummary: "The source does not mention this wording.",
    readingNote: {
      bucket: "beyond",
      sourceStance: "silent",
      text: "The source does not mention this wording.",
    },
    editorialConcerns: [],
    complianceConcerns: [],
    stampAuthority: "b596",
    ...extra,
  };
}

function finalsFor(text = FINAL_TEXT, extra = {}) {
  return [{
    reviewId: "shop",
    versionId: "ver-shop",
    text,
    asAt: DATE,
    ...extra,
  }];
}

function verified(draft, spans, finals = finalsFor()) {
  return verifyReuseSpans(draft, spans, finals);
}

function face(card) {
  return {
    sentenceLabel: card?.sentenceLabel ?? null,
    evidenceLabel: card?.evidenceLabel ?? null,
    sentenceState: card?.sentenceState || card?.statementVerdict?.state || null,
    tier: card?.statementVerdict?.tier ?? null,
  };
}

function withErrors(run) {
  const notes = [];
  const orig = console.error;
  console.error = (...args) => notes.push(args.map((part) => String(part)).join(" "));
  try {
    return { result: run(), notes };
  } finally {
    console.error = orig;
  }
}

describe("B675 reuse spans", () => {
  it("keeps a span whose slice is in the draft and in that final", () => {
    const spans = verified(SENTENCE, [{
      start: 0,
      end: SENTENCE.length,
      reviewId: "shop",
      versionId: "ver-shop",
    }]);
    assert.equal(spans.length, 1);
    assert.equal(spans[0].date, DATE);
  });

  it("ignores a span that is not in the draft or not in the final", () => {
    const { result, notes } = withErrors(() => verifyReuseSpans(SENTENCE, [
      { start: 0, end: SENTENCE.length + 4, reviewId: "shop", versionId: "ver-shop" },
      { start: 0, end: 5, reviewId: "shop", versionId: "missing" },
      { start: 0, end: 5, reviewId: "other", versionId: "ver-other" },
    ], [
      ...finalsFor(),
      { reviewId: "other", versionId: "ver-other", text: "Nothing like the draft.", asAt: DATE },
    ]));
    assert.equal(result.length, 0);
    assert.match(notes.join("\n"), /slice_not_in_draft/);
    assert.match(notes.join("\n"), /version_text_missing/);
    assert.match(notes.join("\n"), /slice_not_in_final/);
  });
});

describe("B675 carried-over label", () => {
  const spans = [{ start: 0, end: SENTENCE.length, reviewId: "shop", versionId: "ver-shop" }];

  it("labels a silent sentence that is wholly inside one final", () => {
    const out = applyExitGate(silentBeyond(), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans),
    });
    const expected = carriedOverLabel(DATE);
    assert.equal(out.sentenceLabel, expected);
    assert.equal(out.evidenceLabel, expected);
    assert.equal(out.sentenceState, "beyond");
    assert.equal(out.statementVerdict.tier, "light");
    assert.deepEqual(out.carriedFromFinal, { reviewId: "shop", versionId: "ver-shop", date: DATE });
  });

  it("leaves a contradicted figure as Conflicts with the source", () => {
    const card = silentBeyond({
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts", tier: "demands", setBy: { branch: "figureDiff" } },
      setBy: { branch: "figureDiff" },
      shownReason: "The source says 10 percent, not twelve percent.",
      evidenceSummary: "The source says 10 percent, not twelve percent.",
      readingNote: {
        bucket: "conflicts",
        sourceStance: "different",
        text: "The source says 10 percent.",
      },
    });
    const out = applyExitGate(card, {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans),
    });
    assert.equal(out.sentenceState, "conflicts");
    assert.equal(out.sentenceLabel, "Conflicts with the source");
    assert.equal(out.carriedFromFinal, undefined);
  });

  it("returns the ordinary label when one word was edited", () => {
    const at = SENTENCE.indexOf("twelve");
    const partial = [
      { start: 0, end: at, reviewId: "shop", versionId: "ver-shop" },
      { start: at + "twelve".length, end: SENTENCE.length, reviewId: "shop", versionId: "ver-shop" },
    ];
    const out = applyExitGate(silentBeyond(), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, partial),
    });
    assert.equal(out.sentenceLabel, "Goes beyond the source");
    assert.equal(out.carriedFromFinal, undefined);
  });

  it("leaves a mixed-source sentence and a partly covered sentence untouched", () => {
    const at = SENTENCE.indexOf("twelve");
    const mixed = verified(SENTENCE, [
      { start: 0, end: at, reviewId: "shop", versionId: "ver-shop" },
      { start: at, end: SENTENCE.length, reviewId: "other", versionId: "ver-other" },
    ], [
      ...finalsFor(),
      { reviewId: "other", versionId: "ver-other", text: FINAL_TEXT, asAt: "1 June 2026" },
    ]);
    const mixedOut = applyExitGate(silentBeyond(), { draftText: SENTENCE, reuseSpans: mixed });
    assert.equal(mixedOut.sentenceLabel, "Goes beyond the source");
    const part = verified(SENTENCE, [{ start: 0, end: at, reviewId: "shop", versionId: "ver-shop" }]);
    const partOut = applyExitGate(silentBeyond(), { draftText: SENTENCE, reuseSpans: part });
    assert.equal(partOut.sentenceLabel, "Goes beyond the source");
  });

  it("keeps a partial card partial when the judge did not call it an absence, and joins a caution note", () => {
    const partial = applyExitGate(silentBeyond({
      sentenceState: "partial",
      statementVerdict: { state: "partial", tier: "light" },
      readingNote: { sourceStance: "silent" },
    }), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans),
    });
    assert.equal(partial.sentenceState, "partial");
    assert.equal(partial.sentenceLabel, carriedOverLabel(DATE));
    const joined = applyExitGate(silentBeyond({
      complianceVerdict: "hard_concern",
      complianceConcerns: [{ ruleId: "caution_promise", note: "Do not promise a result." }],
    }), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans),
    });
    assert.match(joined.sentenceLabel, new RegExp(`^${carriedOverLabel(DATE).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    assert.match(joined.sentenceLabel, /;/);
    assert.equal(joined.evidenceLabel, carriedOverLabel(DATE));
    assert.equal(joined.sentenceState, "beyond");
  });

  it("leaves Goes beyond the source and logs when neither date exists", () => {
    const { result, notes } = withErrors(() => applyExitGate(silentBeyond(), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans, finalsFor(FINAL_TEXT, { asAt: "", markedAt: null })),
    }));
    assert.equal(result.sentenceLabel, "Goes beyond the source");
    assert.match(notes.join("\n"), /no reference date or marked date/);
  });

  it("uses the day marked Final when there is no Reference Date", () => {
    const out = applyExitGate(silentBeyond(), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans, finalsFor(FINAL_TEXT, { asAt: "", markedAt: "2026-11-30T00:00:00.000Z" })),
    });
    assert.equal(out.sentenceLabel, carriedOverLabel("30 November 2026"));
  });

  it("keeps the label when the card is restamped without spans", () => {
    const first = applyExitGate(silentBeyond(), {
      draftText: SENTENCE,
      reuseSpans: verified(SENTENCE, spans),
    });
    const again = applyExitGate(first);
    assert.equal(again.sentenceLabel, carriedOverLabel(DATE));
    assert.equal(again.evidenceLabel, carriedOverLabel(DATE));
    assert.equal(again.sentenceState, "beyond");
  });
});

describe("B675 no spans leaves labels where they were", () => {
  it("does not move a constructed beyond card", () => {
    const plain = applyExitGate(silentBeyond());
    const empty = applyExitGate(silentBeyond(), { draftText: SENTENCE, reuseSpans: [] });
    assert.deepEqual(face(empty), face(plain));
    assert.equal(plain.sentenceLabel, "Goes beyond the source");
  });

  it("does not move stored fixtures or the labelled corpus", () => {
    const moves = [];
    const labelled = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/labelled-after.json"), "utf8"));
    for (const card of labelled.cards || []) {
      const before = face(applyExitGate(card));
      const after = face(applyExitGate(card, { draftText: card.statement || "", reuseSpans: [] }));
      if (before.sentenceLabel !== after.sentenceLabel || before.sentenceState !== after.sentenceState || before.evidenceLabel !== after.evidenceLabel) {
        moves.push({ fixtureId: card.fixtureId, index: card.index, before, after });
      }
    }
    for (const name of ["ostara.json", "harbourline.json", "lumio.json", "northwharf.json"]) {
      const file = path.join(ROOT, "test/fixtures/b602", name);
      let body;
      try {
        body = JSON.parse(readFileSync(file, "utf8"));
      } catch {
        continue;
      }
      for (const row of body.statements || []) {
        const card = { ...(row.qcCard || {}), statement: row.text };
        const before = face(applyExitGate(card));
        const after = face(applyExitGate(card, { draftText: row.text || "", reuseSpans: [] }));
        if (before.sentenceLabel !== after.sentenceLabel || before.sentenceState !== after.sentenceState) {
          moves.push({ file: name, id: row.id, before, after });
        }
      }
    }
    assert.deepEqual(moves, []);
  });
});

describe("B675 summary and export", () => {
  function resolve(card) {
    return combinedVerdict({
      verdict: card.statementVerdict,
      editorialConcerns: card.editorialConcerns || [],
      complianceVerdict: card.complianceVerdict,
      complianceConcerns: card.complianceConcerns || [],
    });
  }

  it("counts a carried card on its own line and not under goes beyond", () => {
    const carried = {
      statementVerdict: { state: "beyond" },
      sentenceState: "beyond",
      carriedFromFinal: { reviewId: "shop", versionId: "ver-shop", date: DATE },
      editorialConcerns: [],
      complianceConcerns: [],
    };
    const beyond = {
      statementVerdict: { state: "beyond" },
      sentenceState: "beyond",
      editorialConcerns: [],
      complianceConcerns: [],
    };
    const lines = assessmentCountLines([carried, beyond], resolve).map((line) => line.text);
    assert.equal(lines.filter((line) => /beyond the source/.test(line)).length, 1);
    assert.match(lines.find((line) => /beyond the source/.test(line)), /^1 /);
    assert.ok(lines.includes(carriedOverCountLine(1)));
    const summary = summariseReview([carried, beyond], {
      evidenceEnabled: true,
      editorialEnabled: true,
      complianceEnabled: true,
    });
    assert.equal(summary.evidence.beyond, 2);
    assert.equal(summary.evidence.carriedOver, 1);
    assert.equal(summary.readiness === "Ready", false);
  });

  it("adds the how-to-read line only when a carried card is present", () => {
    const plain = howToReadLabels(HOW_TO_READ_LABELS, [{ sentenceLabel: "Goes beyond the source" }]);
    assert.equal(plain.includes(CARRIED_HOW_TO_READ), false);
    assert.deepEqual(plain, HOW_TO_READ_LABELS);
    const withCard = howToReadLabels(HOW_TO_READ_LABELS, [{
      sentenceLabel: carriedOverLabel(DATE),
      carriedFromFinal: { reviewId: "shop", versionId: "ver-shop", date: DATE },
    }]);
    assert.equal(withCard.includes(CARRIED_HOW_TO_READ), true);
    assert.equal(withCard.filter((line) => line === CARRIED_HOW_TO_READ).length, 1);
  });
});

describe("B675 past-text explanation lines", () => {
  it("states the principle in the judgement prompt and does not list phrases", () => {
    const prompt = senseMessages({
      draft: "Shopify is a commerce platform.",
      sourcesText: "Harbourline held its value.",
      finals: [{ reviewId: "shop", label: "Shopify LinkedIn post", text: "Shopify is a commerce platform." }],
      candidates: [],
    }).map((row) => row.content).join("\n");
    assert.match(prompt, /Start with that text's short form/);
    assert.match(prompt, /Your Shopify LinkedIn post \(Final, 30 November 2026\)/);
    assert.match(prompt, /structure and tone/);
    assert.match(prompt, /carried span or note/);
    assert.doesNotMatch(prompt, /investment, performance, and positioning/);
  });

  it("names each text and claims a carry-over only for the text that was marked", async () => {
    const shopSentence = "Shopify is a commerce platform for independent brands.";
    const otherSentence = "Harbourline held its value.";
    const draft = `${shopSentence} ${otherSentence}`;
    const bad = "This text provided the structure and specific investment, performance, and positioning sentences that were carried into the draft and are marked for the writer to check.";
    const finished = await completePastFinals({
      draft,
      methodologyNote: "The draft follows the past texts.",
      begun: {
        block: "Past finals",
        choice: { mode: "chosen" },
        selected: [],
        usable: [
          {
            reviewId: "shop",
            relation: "same",
            title: "LinkedIn post",
            outputType: "linkedin_post",
            outputLabel: "LinkedIn post",
            investments: ["Shopify"],
            asAt: "30 November 2026",
            text: shopSentence,
          },
          {
            reviewId: "harbour",
            relation: "same",
            title: "investor letter",
            outputType: "investor_letter",
            outputLabel: "Investor letter",
            investments: ["Harbourline"],
            asAt: "30 June 2026",
            text: otherSentence,
          },
        ],
        dropped: [],
      },
      sources: [{ text: "Harbourline held its value in the quarter." }],
      investment: "Shopify",
      houseStyle: { spelling: "US" },
      callModel: async () => ({
        text: JSON.stringify({
          carried: [{ sentence: shopSentence, reviewId: "shop" }],
          methodologySection: "The draft followed both texts and kept one description from the LinkedIn post.",
          finals: [
            { reviewId: "shop", explanation: bad },
            { reviewId: "harbour", explanation: bad },
          ],
        }),
      }),
    });
    const lines = finished.pastFinals.usage.map((row) => row.explanation);
    const shop = lines.find((line) => line.startsWith("Your Shopify LinkedIn post (Final, 30 November 2026)"));
    const harbour = lines.find((line) => line.startsWith("Your Harbourline investor letter (Final, 30 June 2026)"));
    assert.ok(shop, lines.join(" | "));
    assert.ok(harbour, lines.join(" | "));
    assert.match(shop, /carried over/);
    assert.doesNotMatch(harbour, /carried/i);
    assert.equal(lines.some((line) => /^This text\b/.test(line)), false);
  });
});

describe("B675 pipeline stamp", () => {
  it("records the current pipeline stamp", () => {
    assert.equal(reviewContentStamp(), STAMP);
  });
});
