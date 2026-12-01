/**
 * The Review version a saved example is stamped with.
 * It changes when a review prompt or a pipeline file changes.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "qc");
const ROOTS = [
  path.join(ROOT, "pipeline-v4"),
  path.join(ROOT, "assemble-card.mjs"),
  path.join(ROOT, "model-config.mjs"),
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

export function reviewContentStamp() {
  const files = [];
  for (const target of ROOTS) filesUnder(target, files);
  files.sort();
  const hash = createHash("sha256");
  hash.update("pipeline:v4\n");
  for (const file of files) {
    hash.update(path.relative(ROOT, file));
    hash.update("\n");
    hash.update(readFileSync(file));
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 16);
}
