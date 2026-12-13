/**
 * B715. The reading instructions name the live misses, and a percentage
 * notation note is not dropped because a caution quotes the same figure.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "vitest";
import { CAUTION_RULES, deterministicCautionConcerns } from "../../lib/qc/general-caution.mjs";
import { dropSharedPhrase } from "../../lib/qc/same-phrase.mjs";
import { judgeGapReason, OFF_TOPIC_REASON, groundNotesAndFixes } from "../../lib/qc/note-grounding.mjs";
import { OUTPUT_TYPE, getOutputTypeLabel } from "../../lib/output-intent.js";
import { buildEditorialStyleSystemPrompt } from "../../lib/qc/editorial-compliance-reviewer.mjs";
import { reviewContentStamp } from "../../lib/examples/review-stamp.mjs";
import { READING_NOTE_PROMPT } from "../../lib/qc/reading-contract.mjs";
import { resolveStyleGuide } from "../../lib/qc/style-guide.mjs";
import { scanMechanics } from "../../lib/qc/mechanics-scan.mjs";
import editorialRules from "../../lib/rulebook/editorialRules.js";

const PRIOR_STAMP = "55409a797234566f";

function reviewerPrompt() {
  return buildEditorialStyleSystemPrompt({
    outputTypeLabel: getOutputTypeLabel(OUTPUT_TYPE.REPORTING_COMMENTARY),
    editorialRules,
    structuredStyleRules: resolveStyleGuide({ outputType: OUTPUT_TYPE.REPORTING_COMMENTARY }),
    outputSlug: "reporting_commentary",
    outputType: OUTPUT_TYPE.REPORTING_COMMENTARY,
    houseName: "Halden Group",
  });
}

describe("B715 reading instructions", () => {
  test("firmness and focused reasons cover every bucket", () => {
    assert.match(READING_NOTE_PROMPT, /names expects against potential/);
    assert.match(READING_NOTE_PROMPT, /including when something is not found or unsupported/);
    assert.match(READING_NOTE_PROMPT, /does not also say what the capital will fund/);
    assert.match(READING_NOTE_PROMPT, /does not say the source supports the sentence/);
    assert.equal(READING_NOTE_PROMPT.includes("\u2014"), false);
    assert.equal(READING_NOTE_PROMPT.includes("\u2013"), false);
  });

  test("the reviewer limits commas, levels, ranges, and restricted figures", () => {
    const prompt = reviewerPrompt();
    assert.match(prompt, /On 17 June 2026 Kestrel agreed/);
    assert.match(prompt, /A comma after a date is not a job title/);
    assert.match(prompt, /net asset value of EUR 421 million at quarter end is not a growth_period note/);
    assert.match(prompt, /from EUR 380 million to EUR 412 million is a change, not a range/);
    const privacy = CAUTION_RULES.find((rule) => rule.id === "caution_private_detail");
    assert.match(privacy.description, /USD 59/);
    assert.match(privacy.description, /not a reason to caution/);
    const reviewerSource = readFileSync(new URL("../../lib/qc/editorial-compliance-reviewer.mjs", import.meta.url), "utf8");
    assert.match(reviewerSource, /writer's normal material/);
    const added = [
      "On 17 June 2026 Kestrel agreed",
      "net asset value of EUR 421 million at quarter end is not a growth_period note",
      "from EUR 380 million to EUR 412 million is a change, not a range",
    ];
    for (const line of added) {
      assert.equal(line.includes("\u2014"), false);
      assert.equal(line.includes("\u2013"), false);
    }
  });

  test("a restricted source's business figure is not a privacy caution", () => {
    const rows = deterministicCautionConcerns(
      "The recommended price is USD 59.",
      [{ text: "The recommended price is USD 59.", publicationState: "restricted" }],
      { visibility: "public" },
    );
    assert.equal(rows.some((row) => row.concernCode === "caution_private_detail"), false);
  });

  test("the stamp moved", () => {
    const stamp = reviewContentStamp();
    assert.equal(stamp.length, 16);
    assert.notEqual(stamp, PRIOR_STAMP);
  });
});

describe("B715 percentage note stays", () => {
  test("the scan finds 15.9 percent and a caution quoting it does not drop the note", () => {
    const found = scanMechanics({
      statement: "The fund reports an IRR of 15.9 percent.",
      outputType: "investor_letter",
    });
    const note = found.find((row) => row.concernCode === "percentage_notation");
    assert.ok(note);
    assert.match(note.note, /15\.9 percent/);
    const kept = dropSharedPhrase(
      [note],
      [{
        concernCode: "return_figure_gross_net_qualifier_missing",
        note: "The statement '15.9 percent' presents a return figure without a qualifier.",
      }],
    );
    assert.equal(kept.editorial.length, 1);
    assert.equal(kept.silences.length, 0);
  });
});

describe("B715 a silent card keeps a reason that names the gap", () => {
  test("a stock line stays the off-topic sentence, and a named gap stays", () => {
    assert.equal(judgeGapReason({
      readingNote: { text: "The source supports the sentence." },
    }), "");
    const named = "The source says nothing about working with management to embed the new clinics.";
    assert.equal(judgeGapReason({ readingNote: { text: named } }), named);
    const out = groundNotesAndFixes({
      statement: "Near-term priorities include ramping patient volumes.",
      sentenceState: "beyond",
      shownReason: named,
      readingNote: { text: named },
      editorialConcerns: [],
      houseStyleConcerns: [],
      complianceConcerns: [],
      matchExplanations: [{ classification: "no_support" }],
    }, { draftText: "Near-term priorities include ramping patient volumes.", sourceText: "EBITDA grew 12%." });
    assert.equal(out.reason, named);
    assert.notEqual(out.reason, OFF_TOPIC_REASON);
  });
});
