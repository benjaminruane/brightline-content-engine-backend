/**
 * B733. Export first page: one left edge, Assessment section, draft shade
 * inside the margin, source status on the name line, changes since the review.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { exportBlocks, exportLines } from "../lib/export/export-blocks.mjs";
import { renderPdf } from "../lib/export/render-pdf.mjs";
import { EXPORT_STYLE, mmToPt } from "../lib/export/export-style.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPEN = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea.json"), "utf8"));
const ACCEPTED = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), "utf8"));
const SECTIONS = { reviewSummary: true, draft: true, cards: true, note: true, sources: true };

function inspectPdf(file) {
  const script = `
import json, sys, fitz
SHADE = (248, 250, 252)
doc = fitz.open(sys.argv[1])
pages = []
for page in doc:
    pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
    w, h = pix.width, pix.height
    s = pix.samples
    left = right = None
    for y in range(h):
        for x in range(w):
            i = (y * w + x) * 3
            if s[i] == SHADE[0] and s[i+1] == SHADE[1] and s[i+2] == SHADE[2]:
                if left is None or x < left:
                    left = x
                if right is None or x > right:
                    right = x
    pages.append({
        "text": page.get_text(),
        "words": [{"x0": w[0], "y0": w[1], "x1": w[2], "y1": w[3], "text": w[4]} for w in page.get_text("words")],
        "shade": None if left is None else {"leftPt": left / 2, "rightPt": (right + 1) / 2},
        "width": page.rect.width,
    })
json.dump({"pageCount": doc.page_count, "pages": pages}, sys.stdout)
`;
  const raw = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(raw);
}

function near(a, b) {
  return Math.abs(a - b) < 2;
}

test("page 1 shares one left edge and the Assessment section drops the duplicate verdict", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "b733-"));
  const openFile = path.join(dir, "open.pdf");
  const acceptedFile = path.join(dir, "accepted.pdf");
  writeFileSync(openFile, await renderPdf(OPEN, SECTIONS));
  writeFileSync(acceptedFile, await renderPdf(ACCEPTED, SECTIONS));
  const open = inspectPdf(openFile);
  const accepted = inspectPdf(acceptedFile);
  const page1 = open.pages[0];
  const title = page1.words.find((word) => word.text === "Reporting");
  const draftHeading = page1.words.find((word) => word.text === "Draft");
  const draftText = page1.words.find((word) => word.text === "Calloway");
  const assessment = page1.words.find((word) => word.text === "Assessment" && word.y0 > (draftHeading?.y0 || 0));
  const summary = page1.words.find((word) => word.text === "14");
  assert.ok(title && draftHeading && draftText && assessment && summary);
  assert.equal(near(title.x0, draftHeading.x0), true, `title ${title.x0} Draft ${draftHeading.x0}`);
  assert.equal(near(title.x0, draftText.x0), true, `title ${title.x0} draft ${draftText.x0}`);
  assert.equal(near(title.x0, assessment.x0), true, `title ${title.x0} Assessment ${assessment.x0}`);
  assert.equal(near(title.x0, summary.x0), true, `title ${title.x0} summary ${summary.x0}`);

  const openText = open.pages.map((page) => page.text).join("\n");
  const acceptedText = accepted.pages.map((page) => page.text).join("\n");
  assert.equal(openText.includes("Review summary"), false);
  assert.equal(openText.includes("Assessment"), true);
  const summaryBlock = exportBlocks(OPEN, SECTIONS).find((block) => block.kind === "summary");
  assert.equal((summaryBlock.rows || []).includes("Needs significant work"), false);
  assert.equal(exportLines(OPEN, SECTIONS).includes("Needs significant work"), false);

  assert.equal(openText.includes("quarter S1") || openText.includes("quarter S1".replace(" ", "")), true);
  assert.match(openText, /quarter\s+S1/);
  assert.equal(/quarterS1/.test(openText), false);

  const margin = mmToPt(EXPORT_STYLE.page.marginMm);
  assert.ok(page1.shade, "draft shade is painted");
  assert.ok(page1.shade.leftPt >= margin - 1, `shade left ${page1.shade.leftPt} margin ${margin}`);
  assert.ok(page1.shade.rightPt <= page1.width - margin + 1, `shade right ${page1.shade.rightPt}`);

  assert.equal(openText.includes("Pasted source 1 · Restricted") || /Pasted source 1\s+·\s+Restricted/.test(openText), true);
  assert.equal(openText.includes("Restricted."), false);
  assert.equal(openText.includes("2 changes since the review"), false);
  assert.equal(acceptedText.includes("2 changes since the review"), true);
  assert.equal(acceptedText.includes("Description: Calloway Partners quarterly report for the third quarter."), true);
  assert.equal(/[\u2013\u2014]/.test(openText + acceptedText), false);
}, 20000);
