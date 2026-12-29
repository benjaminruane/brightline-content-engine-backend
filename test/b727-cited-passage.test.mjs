/**
 * B727. excerptAbsent is true only when the card carries no cited passage.
 * Stored R-8FEA S1 keeps the NAV line the percentage check used.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { applyExitGateToResponse } from "../lib/qc/exit-gate.mjs";
import {
  attachReasonExcerpts,
  displayCitedPassage,
  keepCitedExcerptConsistent,
} from "../lib/qc/reason-excerpts.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b725/R-8FEA-review.json"), "utf8"));
const S1_QUOTE = "The Fund's net asset value was EUR 412 million at 30 September 2026, compared with EUR 380 million at 30 June 2026.";

function storedCard(index) {
  return FIXTURE.analysisResult.statements[index].qcCard;
}

test("stored R-8FEA S1 carries the percentage-check passage and is not left excerptAbsent", () => {
  const s1 = storedCard(0);
  assert.equal(s1.excerptAbsent, true);
  assert.equal(displayCitedPassage(s1), S1_QUOTE);
  const kept = keepCitedExcerptConsistent(s1);
  assert.equal(kept.excerptAbsent, false);
  assert.equal(kept.primaryExcerpt, S1_QUOTE);
  const attached = attachReasonExcerpts(s1, FIXTURE.sources);
  assert.equal(attached.excerptAbsent, false);
  assert.match(String(attached.primaryExcerpt || attached.reasonExcerpts?.[0]?.passage || ""), /EUR 412 million/);
});

test("stored R-8FEA S2 and S10 stay without a cited passage", () => {
  for (const index of [1, 9]) {
    const card = storedCard(index);
    assert.equal(displayCitedPassage(card), "");
    const kept = keepCitedExcerptConsistent(card);
    assert.equal(kept.excerptAbsent, true);
  }
});

test("exit gate on stored R-8FEA restores S1 Source and leaves S2, S9 and S10", () => {
  const body = {
    statements: FIXTURE.analysisResult.statements,
    sources: FIXTURE.sources,
    draftText: FIXTURE.draft,
    reading: FIXTURE.analysisResult.reading,
    meta: FIXTURE.analysisResult.meta,
    draftMarks: FIXTURE.analysisResult.draftMarks,
  };
  const out = applyExitGateToResponse(body);
  const s1 = out.statements[0].qcCard;
  const s2 = out.statements[1].qcCard;
  const s9 = out.statements[8].qcCard;
  const s10 = out.statements[9].qcCard;
  assert.equal(s1.sentenceState, "conflicts");
  assert.equal(s1.excerptAbsent === true, false);
  assert.match(String(s1.primaryExcerpt || s1.reasonExcerpts?.[0]?.passage || ""), /EUR 412 million/);
  assert.equal(s2.excerptAbsent, true);
  assert.equal(String(s2.primaryExcerpt || ""), "");
  assert.match(String(s9.primaryExcerpt || s9.reasonExcerpts?.[0]?.passage || ""), /EUR 412 million/);
  assert.equal(s10.excerptAbsent, true);
  assert.equal(String(s10.primaryExcerpt || ""), "");
});
