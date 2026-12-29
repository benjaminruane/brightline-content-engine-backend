/**
 * B713. Pairs are linked by quote. A quote that does not locate is dropped.
 * sourceSupports is dropped when it is not in a cited passage.
 * Evidence colour and label do not read the consistency output.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "vitest";
import { combinedVerdict } from "../../lib/qc/combined-verdict.mjs";
import {
  CONSISTENCY_INSTRUCTION,
  applyConsistencyToNote,
  bindConsistencyPairs,
  consistencyLines,
  runConsistencyReview,
  withConsistencySentence,
} from "../../lib/qc/consistency.mjs";
import { READING_NOTE_PROMPT, WRITER_FEEDBACK_PROMPT } from "../../lib/qc/reading-contract.mjs";
import { classifyCard } from "../../lib/qc/review-summary.mjs";
import { buildCacheKey } from "../../lib/qc/llm-cache.mjs";

const LINES = consistencyLines(
  [
    { index: 0, text: "NAV rose 8.4% in the quarter, from EUR 380 million at 30 June to EUR 412 million at 30 September.", charStart: 42, charEnd: 140 },
    { index: 1, text: "The fund completed two new investments, Haldor Wind and Brennmoor Fibre.", charStart: 141, charEnd: 210 },
    { index: 2, text: "With NAV of EUR 421 million at quarter end, the fund is on track.", charStart: 211, charEnd: 275 },
  ],
  [
    { text: "Calloway NAV up 12% in the third quarter", charStart: 0, charEnd: 41 },
  ],
);

const PASSAGES = {
  L1: "",
  L2: "The Fund's net asset value was EUR 412 million at 30 September 2026, compared with EUR 380 million at 30 June 2026.",
  L3: "",
  L4: "net asset value of EUR 421 million is not in this passage",
};

function colourOf(card) {
  const cls = classifyCard(card, {
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
  });
  const verdict = combinedVerdict({
    verdict: card.statementVerdict,
    editorialConcerns: card.editorialConcerns,
    complianceVerdict: card.complianceVerdict,
    complianceConcerns: card.complianceConcerns,
  });
  return { cardTone: cls.cardTone, evidence: cls.evidence, tone: verdict.tone, label: verdict.label };
}

describe("B713 consistency", () => {
  test("dropped lines get an id and claim indexes stay put", () => {
    assert.equal(LINES[0].id, "L1");
    assert.equal(LINES[0].dropped, true);
    assert.equal(LINES[0].statementIndex, null);
    assert.equal(LINES[0].name, "the headline");
    assert.equal(LINES[1].id, "L2");
    assert.equal(LINES[1].name, "S1");
    assert.equal(LINES[1].statementIndex, 0);
    assert.equal(LINES[3].statementIndex, 2);
    assert.equal(LINES[3].name, "S3");
  });

  test("a stubbed model response links the pairs whose quotes locate", async () => {
    const raw = JSON.stringify({
      pairs: [
        {
          id: "c1",
          leftId: "L1",
          rightId: "L2",
          leftQuote: "12%",
          rightQuote: "8.4%",
          note: "This says 12%; the next sentence says 8.4%.",
          kind: "fact",
          sourceSupports: "",
        },
        {
          id: "c2",
          leftId: "L2",
          rightId: "L4",
          leftQuote: "EUR 412 million",
          rightQuote: "EUR 421 million",
          note: "This says EUR 421 million; the first paragraph says EUR 412 million.",
          kind: "fact",
          sourceSupports: "EUR 412 million",
        },
      ],
    });
    const result = await runConsistencyReview({
      lines: LINES,
      passagesById: PASSAGES,
      complete: async (messages) => {
        const blob = (Array.isArray(messages) ? messages : []).map((row) => row?.content || "").join("\n");
        if (blob.includes("The last line of your answer must be only the word true")) {
          return "The two lines name the same figure.\nfalse";
        }
        return raw;
      },
    });
    assert.equal(result.status, "reviewed");
    assert.equal(result.pairs.length, 2);
    assert.equal(result.pairs[0].leftId, "L1");
    assert.equal(result.pairs[0].rightId, "L2");
    assert.equal(result.pairs[0].leftName, "the headline");
    assert.equal(result.pairs[0].rightName, "S1");
    assert.equal(result.pairs[1].sourceSupports, "EUR 412 million");
    assert.equal(result.count, 2);
  });

  test("a pair whose quote does not locate is dropped", () => {
    const bound = bindConsistencyPairs({
      pairs: [{
        leftId: "L2",
        rightId: "L4",
        leftQuote: "EUR 999 million",
        rightQuote: "EUR 421 million",
        note: "This says EUR 421 million; the other line says EUR 999 million.",
        kind: "fact",
      }],
    }, LINES, PASSAGES);
    assert.equal(bound.pairs.length, 0);
    assert.equal(bound.dropped[0].reason, "left quote is not in its line");
  });

  test("source supports is dropped when it is not in a cited passage", () => {
    const bound = bindConsistencyPairs({
      pairs: [{
        leftId: "L1",
        rightId: "L2",
        leftQuote: "12%",
        rightQuote: "8.4%",
        note: "This says 12%; the next sentence says 8.4%.",
        kind: "fact",
        sourceSupports: "EUR 999 million",
      }],
    }, LINES, PASSAGES);
    assert.equal(bound.pairs.length, 1);
    assert.equal(bound.pairs[0].sourceSupports, undefined);
    assert.equal(bound.dropped.some((row) => row.reason === "source_supports_not_in_cited_passage"), true);
  });

  test("evidence colour and label are identical with and without consistency output", () => {
    const card = {
      sentenceState: "conflicts",
      statementVerdict: { state: "conflicts" },
      editorialVerdict: "clean",
      editorialConcerns: [],
      complianceVerdict: "clean",
      complianceConcerns: [],
    };
    const withOutput = {
      ...card,
      consistencyMarkers: [{ id: "c1", note: "This says 12%; the next sentence says 8.4%." }],
    };
    assert.deepEqual(colourOf(card), colourOf(withOutput));
    assert.equal(colourOf(card).tone, "red");
    assert.equal(colourOf(card).label, colourOf(withOutput).label);
  });

  test("the instruction and the reason line are in the stamp, and the cache key is untouched", () => {
    assert.match(CONSISTENCY_INSTRUCTION, /An exact restatement is not a pair/);
    assert.match(CONSISTENCY_INSTRUCTION, /The same figure at two different dates is not a pair/);
    assert.equal(CONSISTENCY_INSTRUCTION.includes("\u2014"), false);
    assert.equal(CONSISTENCY_INSTRUCTION.includes("\u2013"), false);
    assert.equal(/\bwe\b/i.test(CONSISTENCY_INSTRUCTION), false);
    assert.equal(/\bdeal\b/i.test(CONSISTENCY_INSTRUCTION), false);
    assert.match(READING_NOTE_PROMPT, /The first words of the note are the claim the source does not support/);
    assert.match(WRITER_FEEDBACK_PROMPT, /When the findings include a consistency issue, mention it in one sentence/);
    assert.match(withConsistencySentence("The text needs a pass.", 2), /There are 2 inconsistencies in the draft/);
    const shown = applyConsistencyToNote({
      writerFeedback: null,
      writerFeedbackStatus: "withheld",
    }, [{ id: "c1" }, { id: "c2" }]);
    assert.equal(shown.writerFeedbackStatus, "shown");
    assert.equal(shown.writerFeedback, "");
    assert.equal(/consistency issue/.test(shown.writerFeedback || ""), false);
    const kept = applyConsistencyToNote({
      writerFeedback: "The text needs a pass.",
      writerFeedbackStatus: "shown",
    }, [{ id: "c1" }, { id: "c2" }]);
    assert.equal(kept.writerFeedback, "The text needs a pass.");
    const source = readFileSync(new URL("../../lib/qc/consistency.mjs", import.meta.url), "utf8");
    assert.equal(source.includes("getLlmCache"), false);
    assert.equal(source.includes("buildCacheKey"), false);
    const key = buildCacheKey({
      stage: "stage2",
      inputText: "NAV rose 8.4%.",
      parentSentence: null,
      sourceText: "EUR 412 million",
      promptHash: "abc",
      modelId: "gpt-4o-2024-08-06",
      temperature: 0,
      seed: 1,
    });
    assert.equal(typeof key, "string");
    assert.equal(key.length, 64);
  });
});
