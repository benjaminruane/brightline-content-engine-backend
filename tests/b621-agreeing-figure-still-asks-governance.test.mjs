/**
 * B621: when the draft matches one of two disagreeing sources, still ask
 * which governs. B336 agreement suppression must not drop the question.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { applyConflictProposal } from "../lib/revise-actions/conflict-engagement.mjs";
import { fillAction } from "../lib/revise-actions/run.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(readFileSync(join(ROOT, "fixtures/b621/r-39f7-s1.json"), "utf8"));

const SUPPRESS = "conflict_suppressed_figure_agrees";

function throwingModel() {
  return async () => {
    throw new Error("rewrite model must not be called on contradicted evidence");
  };
}

describe("B621 agreeing figure still asks governance", () => {
  test("R-39F7 S1: governancePair and sources_disagree; no B336 suppress", async () => {
    const entry = FIXTURE.actionListEntry;
    const outcome = applyConflictProposal(entry, null, {});
    assert.notEqual(outcome.explain?.code, SUPPRESS);
    assert.equal(outcome.explain?.code, "sources_disagree");
    assert.ok(outcome.governancePair && typeof outcome.governancePair === "object");
    assert.equal(outcome.governancePair.a, 0);
    assert.equal(outcome.governancePair.b, 1);
    assert.match(String(outcome.governancePair.labelA || ""), /fact sheet/i);
    assert.match(String(outcome.governancePair.labelB || ""), /quarterly/i);
    assert.equal(outcome.proposal, null);

    const result = await fillAction(entry, { callModel: throwingModel() });
    assert.equal(result.disposition, "ACKNOWLEDGE");
    assert.equal(result.explainCode, "sources_disagree");
    assert.ok(result.governancePair);
    assert.equal(result.governancePair.a, 0);
    assert.equal(result.governancePair.b, 1);
    assert.equal(result.resultingSentence, undefined);
  });

  test("R-39F7 S1 ruling for 11.2% source: sources_agreed_kept, no proposal", async () => {
    const entry = FIXTURE.actionListEntry;
    const result = await fillAction(entry, {
      callModel: throwingModel(),
      sourceRulings: [{ a: 0, b: 1, governs: 0 }],
    });
    assert.equal(result.disposition, "ACKNOWLEDGE");
    assert.equal(result.explainCode, "sources_agreed_kept");
    assert.equal(result.resultingSentence, undefined);
    assert.equal(result.proposedChange, undefined);
    assert.ok(result.governancePair);
    assert.equal(result.governancePair.governs, 0);
  });

  test("R-39F7 S1 ruling for 12.4% source: propose change to 12.4%", async () => {
    const entry = FIXTURE.actionListEntry;
    const result = await fillAction(entry, {
      callModel: throwingModel(),
      sourceRulings: [{ a: 0, b: 1, governs: 1 }],
    });
    assert.equal(result.disposition, "ACTION");
    assert.match(String(result.resultingSentence || ""), /12\.4%/);
    assert.equal(String(result.resultingSentence || "").includes("11.2%"), false);
    assert.ok(result.governancePair);
    assert.equal(result.governancePair.governs, 1);
  });

  test("single-source card where draft agrees: B336 still suppresses", async () => {
    const entry = FIXTURE.singleSourceAgreeing;
    const outcome = applyConflictProposal(entry, null, {});
    assert.equal(outcome.explain?.code, SUPPRESS);
    assert.equal(outcome.governancePair, undefined);
    assert.equal(outcome.proposal, null);

    const result = await fillAction(entry, { callModel: throwingModel() });
    assert.equal(result.disposition, "ACKNOWLEDGE");
    assert.equal(result.explainCode, SUPPRESS);
    assert.equal(result.governancePair, undefined);
  });
});
