/**
 * B711. A gross-or-net caution clears when the cited passage has no qualifier
 * beside the figure. Keeps the concern when net or gross sits beside it.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { applyExitGate } from "../../lib/qc/exit-gate.mjs";

const GROSS_NET = { ruleId: "return_figure_gross_net_qualifier_missing", severity: "note" };
const NONE = {
  bucket: "none",
  text: "The source states distributions to investors totalled EUR 22 million in the quarter, in line with the sentence.",
};

describe("B711 gross-or-net caution clears without a qualifier beside the figure", () => {
  test("Calloway S3 shape: no net or gross in the cited passage → green, no gross-or-net line", () => {
    const gated = applyExitGate({
      statement: "Distributions to investors totalled EUR 22 million.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: NONE,
      shownReason: NONE.text,
      primaryExcerptText: "Distributions to investors totalled EUR 22 million",
      sourceCorpus: "Distributions to investors totalled EUR 22 million in the quarter.",
      complianceConcerns: [GROSS_NET],
      complianceVerdict: "soft_concern",
    });
    assert.equal(gated.combinedVerdict.tone, "none");
    assert.equal(gated.sentenceLabel, "Nothing raised");
    assert.equal(
      (gated.complianceConcerns || []).some(
        (row) => (row?.ruleId || row?.concernCode) === "return_figure_gross_net_qualifier_missing",
      ),
      false,
    );
    assert.doesNotMatch(gated.shownReason || "", /gross or net/i);
  });

  test("true case kept: net IRR in the cited passage still names net and stays amber", () => {
    const gated = applyExitGate({
      statement: "IRR was 18%.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: {
        bucket: "none",
        text: "The report lists a net IRR of 18%, in line with the sentence.",
      },
      shownReason: "The report lists a net IRR of 18%, in line with the sentence.",
      primaryExcerptText: "net IRR of 18%",
      sourceCorpus: "The fund reports a net IRR of 18%.",
      complianceConcerns: [GROSS_NET],
      complianceVerdict: "soft_concern",
    });
    assert.equal(gated.combinedVerdict.tone, "amber");
    assert.match(gated.shownReason, /net IRR of 18%/);
    assert.match(gated.shownReason, /drops 'net'/);
    assert.equal(
      (gated.complianceConcerns || []).some(
        (row) => (row?.ruleId || row?.concernCode) === "return_figure_gross_net_qualifier_missing",
      ),
      true,
    );
  });

  test("gross beside the figure keeps the concern", () => {
    const gated = applyExitGate({
      statement: "IRR was 18%.",
      sentenceState: "nothing_raised",
      statementVerdict: { state: "nothing_raised" },
      readingNote: {
        bucket: "none",
        text: "The report lists a gross IRR of 18%, in line with the sentence.",
      },
      shownReason: "The report lists a gross IRR of 18%, in line with the sentence.",
      primaryExcerptText: "gross IRR of 18%",
      sourceCorpus: "The fund reports a gross IRR of 18%.",
      complianceConcerns: [GROSS_NET],
      complianceVerdict: "soft_concern",
    });
    assert.equal(gated.combinedVerdict.tone, "amber");
    assert.match(gated.shownReason, /gross IRR of 18%/);
    assert.match(gated.shownReason, /drops 'gross'/);
    assert.equal(
      (gated.complianceConcerns || []).some(
        (row) => (row?.ruleId || row?.concernCode) === "return_figure_gross_net_qualifier_missing",
      ),
      true,
    );
  });
});
