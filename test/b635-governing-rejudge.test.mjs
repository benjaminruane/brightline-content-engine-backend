/**
 * B635. A possessive apostrophe is not a quotation mark, and a house-style
 * form of a figure (11.2%) names the sentence's "11.2 percent".
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { finaliseShownReason, matcherNamedGaps } from "../lib/qc/b595-card-rules.mjs";
import { acceptNote, settleFacts } from "../lib/qc/reading-contract.mjs";

test("a possessive apostrophe does not cut a reason down to a stranded letter", () => {
  const explanation = "The source confirms that the remaining value is in companies compounding earnings, but it does not specifically address the manager's long-term underwriting or the entire fund's performance in the first quarter.";
  const card = {
    statement: "The manager's long-term underwriting is visible in the first quarter.",
    matchExplanations: [{ classification: "partially_confirmed", explanation }],
    sentenceState: "partially_confirmed",
  };
  const gaps = matcherNamedGaps(card);
  assert.equal(gaps.some((gap) => /^s\s/.test(gap)), false);
  const face = finaliseShownReason(card, "partially_confirmed", "");
  assert.doesNotMatch(face.shownReason, /differ on s /i);
  assert.match(face.shownReason, /compounding earnings/);
});

test("11.2% in the reading note names the sentence figure 11.2 percent", () => {
  const elements = [{ surface: "11.2 percent", kind: "figure" }];
  const note = {
    bucket: "conflicts",
    text: "The fact sheet gives 11.2% and the quarterly report gives 12.4%.",
    disputedIndices: [0],
    completion: "none",
  };
  const accepted = acceptNote(note, elements, "");
  assert.equal(accepted.ok, true);
  assert.equal(accepted.rejections.some((row) => row.reason === "not_named"), false);
  const settled = settleFacts(
    [{ surface: "11.2 percent", status: "matched" }],
    { ...note, disputedElements: ["11.2 percent"] },
  );
  assert.equal(settled[0].status, "matched_disputed");
});
