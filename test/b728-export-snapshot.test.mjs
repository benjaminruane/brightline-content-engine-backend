/**
 * B728. Approved PDF text of stored R-8FEA. A change fails with a plain diff.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { test } from "vitest";
import {
  DIFF_FILE,
  SNAPSHOT_FILE,
  plainPdfDiff,
  readR8feaPdfText,
} from "../tests/snapshots/pdfText.mjs";

const UPDATE = process.env.B728_UPDATE === "1";

test("R-8FEA PDF text matches the approved snapshot", () => {
  const current = readR8feaPdfText();
  if (UPDATE) {
    let previous = "";
    if (existsSync(SNAPSHOT_FILE)) previous = readFileSync(SNAPSHOT_FILE, "utf8");
    const lines = previous ? plainPdfDiff(previous, current) : ["(no previous snapshot)"];
    writeFileSync(SNAPSHOT_FILE, current);
    process.stdout.write(lines.length ? `${lines.join("\n")}\n` : "export-r8fea: no change\n");
    if (existsSync(DIFF_FILE)) unlinkSync(DIFF_FILE);
    return;
  }
  if (!existsSync(SNAPSHOT_FILE)) {
    throw new Error(`B728: approved PDF snapshot is missing at ${SNAPSHOT_FILE}`);
  }
  const approved = readFileSync(SNAPSHOT_FILE, "utf8");
  const lines = plainPdfDiff(approved, current);
  if (lines.length) {
    writeFileSync(DIFF_FILE, `${lines.join("\n")}\n`);
    process.stdout.write(`${lines.join("\n")}\n`);
    assert.fail(`R-8FEA PDF snapshot changed. Diff written to ${DIFF_FILE}`);
  }
  if (existsSync(DIFF_FILE)) unlinkSync(DIFF_FILE);
  assert.equal(current, approved);
});
