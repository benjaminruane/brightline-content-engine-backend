/**
 * B726. Export layout on stored R-8FEA, checked by rendering the PDF.
 * B769. Paint once. Shade is measured on page 1 only. The 5 s default timeout
 * is not the limit: isolated render is under 1 s, and suite load stretched
 * two vite-node paints plus a full-page pixmap scan toward that default.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, test } from "vitest";
import { exportBlocks } from "../lib/export/export-blocks.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FE = path.resolve(ROOT, "../brightline-content-engine-frontend");
const VITE_NODE = path.join(FE, "node_modules/.bin/vite-node");
const RENDER = path.join(ROOT, "scripts/diagnostic/b726/render-r8fea.mjs");

function paint(out, json = false) {
  execFileSync(VITE_NODE, json ? [RENDER, out, "--json"] : [RENDER, out], {
    cwd: FE,
    encoding: "utf8",
  });
}

function inspectPdf(file) {
  const script = `
import json, sys, fitz
SHADE = (248, 250, 252)
doc = fitz.open(sys.argv[1])
pages = []
for index, page in enumerate(doc):
    shade = None
    if index == 0:
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
        w, h = pix.width, pix.height
        s = pix.samples
        top = bottom = None
        for y in range(h):
            hit = False
            for x in range(0, w, 4):
                i = (y * w + x) * 3
                if s[i] == SHADE[0] and s[i+1] == SHADE[1] and s[i+2] == SHADE[2]:
                    hit = True
                    break
            if hit:
                if top is None:
                    top = y
                bottom = y
        shade = None if top is None else {"topPt": top / 2, "bottomPt": (bottom + 1) / 2}
    pages.append({
        "text": page.get_text(),
        "words": [{"x0": w[0], "y0": w[1], "x1": w[2], "y1": w[3], "text": w[4]} for w in page.get_text("words")],
        "shade": shade,
    })
json.dump({"pageCount": doc.page_count, "pages": pages}, sys.stdout)
`;
  const raw = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(raw);
}

let paintedDoc = null;
let paintedPdf = null;

beforeAll(() => {
  const dir = mkdtempSync(path.join(tmpdir(), "b726-"));
  const jsonFile = path.join(dir, "doc.json");
  const pdfFile = path.join(dir, "R-8FEA-export.pdf");
  paint(jsonFile, true);
  paint(pdfFile);
  paintedDoc = JSON.parse(readFileSync(jsonFile, "utf8"));
  paintedPdf = inspectPdf(pdfFile);
});

test("R-8FEA export card lines match the stored screen findings", () => {
  const doc = paintedDoc;
  assert.equal(doc.cards[0].passages.length, 1);
  assert.match(doc.cards[0].passages[0].text, /EUR 412 million/);
  assert.equal(doc.cards[1].passages.length, 0);
  assert.equal(doc.cards[9].passages.length, 0);
  assert.equal((doc.cards[1].concerns || []).some((row) => /evaluative statement/.test(row.text)), false);
  assert.equal(JSON.stringify(doc.cards).includes("(line"), false);
  assert.equal(JSON.stringify(doc.cards).includes("Also in the source"), false);
  const blocks = exportBlocks(doc, { cards: true });
  const painted = JSON.stringify(blocks);
  assert.equal(/\(line \d+\)/.test(painted), false);
});

test("rendered R-8FEA PDF keeps shade, spacing, pair lines, summary bullets, and how-to-read together", () => {
  const rendered = paintedPdf;
  const page1 = rendered.pages[0];
  assert.ok(page1.shade, "draft shade is painted");
  const sources = page1.words.filter((word) => word.text === "Sources" && word.y0 > 200);
  assert.ok(sources.length, "Sources heading after the draft");
  const lastDraft = page1.words.filter((word) => word.y0 > 190 && word.y0 < sources[0].y0);
  const lastBottom = Math.max(...lastDraft.map((word) => word.y1));
  assert.ok(page1.shade.bottomPt >= lastBottom - 1, `shade ${page1.shade.bottomPt} covers last draft ${lastBottom}`);
  assert.ok(page1.shade.bottomPt < sources[0].y0, `shade ${page1.shade.bottomPt} ends before Sources ${sources[0].y0}`);

  const draftWords = page1.words.filter((word) => word.y0 > 190 && word.y0 < sources[0].y0);
  const tops = [...new Set(draftWords.map((word) => Math.round(word.y0 * 10) / 10))].sort((a, b) => a - b);
  const s3 = draftWords.find((word) => String(word.text).includes("September"));
  const s4 = draftWords.find((word) => word.text === "The" && word.y0 > s3.y0);
  assert.ok(s3 && s4);
  assert.ok(s4.y0 - s3.y0 < 22, `S3 to S4 gap ${s4.y0 - s3.y0}`);
  for (let i = 1; i < tops.length; i += 1) {
    if (tops[i] < sources[0].y0 - 1) {
      assert.ok(tops[i] - tops[i - 1] < 22, `draft lines ${tops[i - 1]} and ${tops[i]}`);
    }
  }

  const cardPage = rendered.pages.find((page) => page.text.includes("Inconsistencies: 2"));
  assert.ok(cardPage, "S3 inconsistencies label");
  const evidence = cardPage.words.find((word) => word.text === "Evidence");
  const inconsistencies = cardPage.words.find((word) => word.text === "Inconsistencies:");
  const quote = cardPage.words.find((word) => word.text === "[A]");
  assert.ok(evidence && inconsistencies && quote);
  assert.ok(inconsistencies.y0 > quote.y0, "Inconsistencies sits after the Source quote");
  assert.ok(Math.abs(inconsistencies.x0 - evidence.x0) < 2, `Inconsistencies x ${inconsistencies.x0} Evidence x ${evidence.x0}`);

  const count = page1.words.find((word) => word.text === "inconsistencies");
  assert.ok(count, "summary inconsistencies count");
  const bullet = page1.words.find((word) => word.text === "•" && word.y0 > count.y0);
  assert.ok(bullet, "summary pair bullet");
  const countStart = page1.words.find((word) => word.text === "3" && Math.abs(word.y0 - count.y0) < 2);
  const pairText = page1.words.find((word) => word.y0 > count.y0 && word.x0 > bullet.x0);
  assert.ok(countStart && pairText);
  assert.ok(pairText.x0 > countStart.x0, `pair text ${pairText.x0} indents past count ${countStart.x0}`);

  const howPage = rendered.pages.find((page) => page.text.includes("How to read this review"));
  assert.ok(howPage);
  assert.equal(howPage.text.includes("Conflicts with the source"), true);
  assert.equal(howPage.text.includes("Goes beyond the source"), true);
  assert.equal(howPage.text.includes("Needs a look"), true);
});
