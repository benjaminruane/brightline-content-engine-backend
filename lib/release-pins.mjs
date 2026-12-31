/**
 * B740. Version strings that tests pin to the current release.
 * The release command rewrites these. Historical changelog headings stay.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const BACKEND_VERSION_PIN_FILES = ["test/b567-health-version.test.mjs"];

const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function rewriteVersionPins({
  root,
  fromVersion,
  toVersion,
  files = BACKEND_VERSION_PIN_FILES,
  readFile = (file) => readFileSync(file, "utf8"),
  writeFile = (file, text) => writeFileSync(file, text),
} = {}) {
  if (!VERSION_RE.test(String(fromVersion || "")) || !VERSION_RE.test(String(toVersion || ""))) {
    throw new Error("release pins: version must look like 0.9.0");
  }
  if (fromVersion === toVersion) return [];
  const changed = [];
  for (const relative of files) {
    const file = path.join(root, relative);
    const before = readFile(file);
    const after = before.split(fromVersion).join(toVersion);
    if (after === before) continue;
    writeFile(file, after);
    changed.push(relative);
  }
  return changed;
}
