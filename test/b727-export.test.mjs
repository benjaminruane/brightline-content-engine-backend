/**
 * B727. Export paints the proposed change after Source, drops the line-number
 * bullet, and does not leave GMT+8 alone on the title meta line.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { exportBlocks } from "../lib/export/export-blocks.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FE = path.resolve(ROOT, "../brightline-content-engine-frontend");
const VITE_NODE = path.join(FE, "node_modules/.bin/vite-node");
const RENDER = path.join(ROOT, "scripts/diagnostic/b727/render-r8fea.mjs");

function paint(out, json = false) {
  execFileSync(VITE_NODE, json ? [RENDER, out, "--json"] : [RENDER, out], {
    cwd: FE,
    encoding: "utf8",
  });
}

function inspectPdf(file) {
  const script = `
import json, sys, fitz
doc = fitz.open(sys.argv[1])
pages = []
for page in doc:
    pages.append({
        "text": page.get_text(),
        "words": [{"x0": w[0], "y0": w[1], "x1": w[2], "y1": w[3], "text": w[4]} for w in page.get_text("words")],
    })
json.dump({"pageCount": doc.page_count, "pages": pages}, sys.stdout)
`;
  const raw = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(raw);
}

test("R-8FEA export document restores S1 Source and proposed change", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "b727-"));
  const jsonFile = path.join(dir, "doc.json");
  paint(jsonFile, true);
  const doc = JSON.parse(readFileSync(jsonFile, "utf8"));
  assert.equal(doc.cards[0].passages.length, 1);
  assert.match(doc.cards[0].passages[0].text, /EUR 412 million at 30 September 2026/);
  assert.equal(doc.cards[0].proposedChange, "Calloway NAV up 8.4% in the third quarter");
  assert.equal(doc.cards[1].passages.length, 0);
  assert.equal(doc.cards[9].passages.length, 0);
  assert.equal(doc.cards[8].passages.length, 1);
  assert.equal(doc.howToRead.lineNote, undefined);
  const blocks = exportBlocks(doc, { cards: true });
  const s1 = blocks.find((block) => block.kind === "card" && block.number === "S1");
  assert.equal(s1?.proposedChange, "Calloway NAV up 8.4% in the third quarter");
  assert.equal(blocks.some((block) => String(block.lineNote || "").includes("Line numbers refer")), false);
});

test("rendered R-8FEA PDF shows S1 Source, proposed change, tidy how-to-read and meta line", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "b727-"));
  const file = path.join(dir, "R-8FEA-export.pdf");
  paint(file);
  const rendered = inspectPdf(file);
  const all = rendered.pages.map((page) => page.text).join("\n");
  assert.equal(all.includes("The Fund's net asset value was EUR 412 million at 30 September 2026"), true);
  assert.equal(all.includes("Proposed change"), true);
  assert.equal(all.includes("Calloway NAV up 8.4% in the third quarter"), true);
  assert.equal(all.includes("With NAV of EUR 412 million at quarter end, the fund is on track."), true);
  assert.equal(all.includes("Line numbers refer to the source text as Content Engine read it."), false);

  const page1 = rendered.pages[0];
  const gmt = page1.words.filter((word) => word.text === "GMT+8" || word.text.includes("GMT+8"));
  assert.ok(gmt.length, "GMT+8 is on page 1");
  const metaWords = page1.words.filter((word) => word.y0 < 80);
  const orphan = gmt.find((word) => {
    const sameLine = metaWords.filter((other) => Math.abs(other.y0 - word.y0) < 1.5);
    return sameLine.length === 1;
  });
  assert.equal(orphan, undefined, "GMT+8 is not alone on its own line");

  const s1Page = rendered.pages.find((page) => page.text.includes("Conflicts with the source") && page.text.includes("S1"));
  assert.ok(s1Page);
  const s1 = s1Page.text;
  const sourceAt = s1.indexOf("Source");
  const quoteAt = s1.indexOf("EUR 412 million at 30 September 2026");
  const changeAt = s1.indexOf("Proposed change");
  assert.ok(sourceAt >= 0 && quoteAt > sourceAt && changeAt > quoteAt);

  const s2At = s1.indexOf("\nS2\n");
  const s1Block = s2At > 0 ? s1.slice(0, s2At) : s1;
  assert.equal(s1Block.includes("Source"), true);

  const s2Page = rendered.pages.find((page) => /\nS2\n/.test(page.text));
  const s2Text = s2Page.text;
  const s2Start = s2Text.indexOf("\nS2\n");
  const s3Start = s2Text.indexOf("\nS3\n");
  const s2Block = s2Text.slice(s2Start, s3Start > s2Start ? s3Start : undefined);
  assert.equal(s2Block.includes("\nSource\n"), false);

  const howPage = rendered.pages.find((page) => page.text.includes("How to read this review"));
  assert.ok(howPage);
  assert.equal(howPage.text.includes("Line numbers refer"), false);
  assert.equal(howPage.text.includes("Conflicts with the source"), true);
});
