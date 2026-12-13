/**
 * The Review version a saved example is stamped with.
 * It changes when a review prompt or a pipeline file changes.
 * Instruction files outside the pipeline are included so a change to what a
 * review shows moves the stamp. Saved examples are not regenerated here.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "qc");
const LIB = path.resolve(ROOT, "..");

/**
 * Pipeline files, plus every instruction set that shapes what a review shows.
 * reading-contract.mjs: per-sentence notes and the reviewer's note.
 * reading-review.mjs: the wrapper around that note.
 * note-style-block.mjs and style-guide.mjs: the house style composed into the note.
 * editorial-compliance-reviewer.mjs: Editorial and Caution prompts.
 * editorial-duplication-judge.mjs: which of those notes are dropped.
 * general-caution.mjs: the Caution rules.
 * editorialRules.js and complianceRules.js: the rule text those prompts include.
 * compose.mjs: the writing brief inserted into the note.
 * outputTypeGuidance.js: the output-type lines in the Editorial prompt.
 * consistency.mjs: the consistency instruction and the pairs it returns.
 */
export const STAMP_ROOTS = [
  path.join(ROOT, "pipeline-v4"),
  path.join(ROOT, "assemble-card.mjs"),
  path.join(ROOT, "model-config.mjs"),
  path.join(ROOT, "reading-contract.mjs"),
  path.join(ROOT, "reading-review.mjs"),
  path.join(ROOT, "note-style-block.mjs"),
  path.join(ROOT, "style-guide.mjs"),
  path.join(ROOT, "editorial-compliance-reviewer.mjs"),
  path.join(ROOT, "editorial-duplication-judge.mjs"),
  path.join(ROOT, "general-caution.mjs"),
  path.join(LIB, "rulebook", "editorialRules.js"),
  path.join(LIB, "rulebook", "complianceRules.js"),
  path.join(LIB, "prompt-library", "compose.mjs"),
  path.join(LIB, "prompt-library", "outputTypeGuidance.js"),
  path.join(ROOT, "consistency.mjs"),
];

function filesUnder(target, out) {
  const info = statSync(target);
  if (info.isFile()) {
    if (target.endsWith(".mjs") || target.endsWith(".js") || target.endsWith(".md")) out.push(target);
    return;
  }
  if (!info.isDirectory()) return;
  for (const name of readdirSync(target).sort()) {
    filesUnder(path.join(target, name), out);
  }
}

export function stampFileList() {
  const files = [];
  for (const target of STAMP_ROOTS) filesUnder(target, files);
  files.sort();
  return files;
}

/** Hash name/text pairs in the same order reviewContentStamp uses. */
export function reviewStampFromEntries(entries) {
  const hash = createHash("sha256");
  hash.update("pipeline:v4\n");
  for (const entry of entries) {
    hash.update(entry.name);
    hash.update("\n");
    hash.update(entry.text);
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 16);
}

export function reviewContentStamp() {
  const entries = stampFileList().map((file) => ({
    name: path.relative(ROOT, file),
    text: readFileSync(file),
  }));
  return reviewStampFromEntries(entries);
}
