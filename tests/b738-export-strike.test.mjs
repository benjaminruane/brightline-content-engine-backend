/**
 * B738. Export marks a gone pair fragment as struck and the PDF draws Was:.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { exportLines } from "../lib/export/export-blocks.mjs";
import { renderPdf } from "../lib/export/render-pdf.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ACCEPTED = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), "utf8"));
const SECTIONS = { reviewSummary: true, draft: true, cards: true, note: true, sources: true };
const S1_CARD = "Clash with S3 resolved. Was: ~~\"NAV up 12% in the third quarter\"~~. S3 says \"NAV rose 8.4% in the quarter\".";

test("accepted export marks the struck fragment after Was:", async () => {
  const row = ACCEPTED.cards[0].consistencyRows[0];
  assert.equal(row.screenText, S1_CARD);
  assert.equal(Array.isArray(row.spans), true);
  const struck = row.spans.filter((span) => span.struck === true);
  assert.equal(struck.length, 1);
  assert.equal(struck[0].text, "\"NAV up 12% in the third quarter\"");
  const lines = exportLines(ACCEPTED, SECTIONS).join("\n");
  assert.equal(lines.includes("Was:"), true);
  assert.equal(lines.includes("said"), false);
  assert.equal(lines.includes(S1_CARD), true);

  const pdf = await renderPdf(ACCEPTED, SECTIONS);
  const dir = mkdtempSync(path.join(tmpdir(), "b738-"));
  const file = path.join(dir, "accepted.pdf");
  writeFileSync(file, pdf);
  const script = `
import sys, fitz
doc = fitz.open(sys.argv[1])
print("\\n".join(page.get_text() for page in doc), end="")
`;
  const text = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  assert.equal(text.includes("Was:"), true);
  assert.equal(text.includes("NAV up 12% in the third quarter"), true);
  assert.equal(text.includes("said"), false);
  assert.equal(/[\u2013\u2014]/.test(text), false);
  const sameLine = text.split("\n").some((line) => (
    line.includes("Was:") && line.includes("NAV up 12% in the third quarter")
  ));
  assert.equal(sameLine, true);
});
