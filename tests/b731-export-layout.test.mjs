/**
 * B731. Export draws screen cards from the B729 payload and adds no wording.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { exportBlocks, exportLines } from "../lib/export/export-blocks.mjs";
import { renderPdf } from "../lib/export/render-pdf.mjs";
import { EXPORT_STYLE } from "../lib/export/export-style.mjs";
import {
  ACCEPTED_SNAPSHOT_FILE,
  buildR8feaAcceptedPdfText,
  plainPdfDiff,
} from "./snapshots/pdfText.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPEN = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea.json"), "utf8"));
const ACCEPTED = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), "utf8"));
const SECTIONS = { reviewSummary: true, draft: true, cards: true, note: true, sources: true };

function inspectPdf(file) {
  const script = `
import json, sys, fitz
doc = fitz.open(sys.argv[1])
pages = []
for page in doc:
    pages.append({
        "text": page.get_text(),
        "words": [{"x0": w[0], "y0": w[1], "x1": w[2], "y1": w[3], "text": w[4]} for w in page.get_text("words")],
        "drawings": len(page.get_drawings()),
    })
json.dump({"pageCount": doc.page_count, "pages": pages}, sys.stdout)
`;
  const raw = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(raw);
}

function payloadRowTexts(card) {
  const rows = [];
  for (const row of card.consistencyRows || []) rows.push(row.screenText || row.text);
  for (const row of card.mixedRows || []) rows.push(row.screenText || row.text);
  for (const key of ["wordingRows", "editorialRows", "cautionRows"]) {
    for (const row of card[key] || []) {
      rows.push(row.statusCopy ? `${row.text} ${row.statusCopy}` : row.text);
    }
  }
  return rows.filter(Boolean);
}

test("R-8FEA fixtures render and card rows match the payload screen text", async () => {
  for (const doc of [OPEN, ACCEPTED]) {
    const blocks = exportBlocks(doc, { cards: true });
    const cards = blocks.filter((block) => block.kind === "card");
    assert.equal(cards.length, doc.cards.length);
    doc.cards.forEach((card, index) => {
      const painted = cards[index];
      const expected = payloadRowTexts(card);
      const got = [
        ...(painted.consistency?.rows || []).map((row) => row.text),
        ...(painted.mixed?.rows || []).map((row) => row.text),
        ...(painted.notes || []).map((row) => row.text),
      ];
      assert.deepEqual(got, expected, `${card.number} rows`);
      assert.equal(painted.reason, card.reason, `${card.number} reason`);
      assert.equal(painted.statement, card.sentence, `${card.number} statement`);
    });
    const lines = exportLines(doc, SECTIONS).join("\n");
    assert.equal(lines.includes("The source supports EUR 412 million"), false);
    assert.equal(lines.includes("Consistency: S1 says"), false);
    assert.equal(/[\u2013\u2014]/.test(lines), false);
    const pdf = await renderPdf(doc, SECTIONS);
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  }
  const acceptedLines = exportLines(ACCEPTED, SECTIONS).join("\n");
  assert.equal(acceptedLines.includes("Clash with S3 resolved. This said \"NAV up 12% in the third quarter\"; S3 says \"NAV rose 8.4% in the quarter\"."), true);
  assert.equal(acceptedLines.includes("Inconsistencies: Resolved"), true);
});

test("Description label, shared indent, how-to-read shade, and sample PDFs", async () => {
  const withDescription = {
    ...OPEN,
    sources: [{ ...OPEN.sources[0], description: "Quarterly report for the third quarter." }],
  };
  const lines = exportLines(withDescription, SECTIONS);
  assert.equal(lines.includes("Description: Quarterly report for the third quarter."), true);

  const dir = mkdtempSync(path.join(tmpdir(), "b731-"));
  const openFile = path.join(dir, "open.pdf");
  const acceptedFile = path.join(dir, "accepted.pdf");
  writeFileSync(openFile, await renderPdf(OPEN, SECTIONS));
  writeFileSync(acceptedFile, await renderPdf(ACCEPTED, SECTIONS));
  const open = inspectPdf(openFile);
  const accepted = inspectPdf(acceptedFile);
  const openText = open.pages.map((page) => page.text).join("\n");
  const acceptedText = accepted.pages.map((page) => page.text).join("\n");
  assert.equal(openText.includes('This says "NAV rose 8.4% in the quarter".'), true);
  assert.equal(openText.includes("The source supports EUR 412 million"), false);
  assert.equal(openText.includes("Inconsistencies: 2"), true);
  assert.equal(acceptedText.includes("Clash with S3 resolved."), true);
  assert.equal(openText.includes("How to read this review"), true);
  assert.equal(/[\u2013\u2014]/.test(openText + acceptedText), false);

  const page1 = open.pages[0];
  const count = page1.words.find((word) => word.text === "inconsistencies");
  const bullet = page1.words.find((word) => word.text === "•" && count && word.y0 > count.y0);
  assert.ok(count && bullet);
  const howPage = open.pages.find((page) => page.text.includes("How to read this review"));
  const howBullet = howPage.words.find((word) => word.text === "•");
  const howTitle = howPage.words.find((word) => word.text === "How");
  assert.ok(howBullet && howTitle);
  const countStart = page1.words.find((word) => word.text === "3" && Math.abs(word.y0 - count.y0) < 2);
  const pairText = page1.words.find((word) => word.y0 > count.y0 && word.x0 > bullet.x0);
  assert.ok(countStart && pairText);
  assert.ok(pairText.x0 > countStart.x0, "summary pair text indents past the count line");
  assert.ok(howBullet.x0 > howTitle.x0, "how-to-read bullets indent");
  assert.equal(EXPORT_STYLE.layout.indentPt, 14);
  assert.equal(EXPORT_STYLE.card.radiusPt, 4);
  assert.ok(howPage.drawings >= 2, "how-to-read divider and shade");
  assert.ok(open.pages.some((page) => page.drawings >= 4), "card boxes are drawn");

  if (!existsSync(ACCEPTED_SNAPSHOT_FILE)) {
    throw new Error(`B731: accepted PDF snapshot is missing at ${ACCEPTED_SNAPSHOT_FILE}`);
  }
  const current = await buildR8feaAcceptedPdfText();
  const approved = readFileSync(ACCEPTED_SNAPSHOT_FILE, "utf8");
  const diff = plainPdfDiff(approved, current);
  assert.equal(diff.length, 0, diff.join("\n"));
});

test("a card taller than one page splits and redraws its box on the next page", async () => {
  const tall = {
    ...OPEN,
    cards: [{
      ...OPEN.cards[0],
      reason: `${OPEN.cards[0].reason} ${"The source figure stays the same. ".repeat(220)}`.trim(),
    }],
  };
  const dir = mkdtempSync(path.join(tmpdir(), "b731-split-"));
  const file = path.join(dir, "split.pdf");
  writeFileSync(file, await renderPdf(tall, { cards: true }));
  const pdf = inspectPdf(file);
  assert.ok(pdf.pageCount >= 2, "tall card uses more than one page");
  assert.ok(pdf.pages[0].drawings >= 2, "first page draws the card box");
  assert.ok(pdf.pages[1].drawings >= 2, "next page redraws the card box");
  assert.equal(pdf.pages[1].text.includes("The source figure stays the same."), true);
});
