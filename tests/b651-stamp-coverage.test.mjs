/**
 * B651. The pipeline stamp covers the note instructions.
 * Changing those instructions changes the stamp. Saved examples are not regenerated.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { reviewContentStamp, reviewStampFromEntries, stampFileList } from "../lib/examples/review-stamp.mjs";

const INSTRUCTION_FILES = [
  "reading-contract.mjs",
  "reading-review.mjs",
  "note-style-block.mjs",
  "style-guide.mjs",
  "editorial-compliance-reviewer.mjs",
  "editorial-duplication-judge.mjs",
  "general-caution.mjs",
  "editorialRules.js",
  "complianceRules.js",
  "compose.mjs",
  "outputTypeGuidance.js",
];

test("changing the note instructions changes the stamp", () => {
  const files = stampFileList();
  const names = files.map((file) => path.basename(file));
  for (const name of INSTRUCTION_FILES) {
    assert.equal(names.includes(name), true, name);
  }
  const root = path.resolve("lib/qc");
  const entries = files.map((file) => ({
    name: path.relative(root, file),
    text: readFileSync(file),
  }));
  const stamp = reviewStampFromEntries(entries);
  assert.equal(reviewContentStamp(), stamp);
  assert.match(stamp, /^[0-9a-f]{16}$/);
  const idx = entries.findIndex((entry) => entry.name === "reading-contract.mjs");
  assert.ok(idx >= 0);
  const mutated = entries.map((entry, index) => (
    index === idx
      ? { ...entry, text: Buffer.concat([entry.text, Buffer.from("\nA note instruction change.\n")]) }
      : entry
  ));
  assert.notEqual(reviewStampFromEntries(mutated), stamp);
});
