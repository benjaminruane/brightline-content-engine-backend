/**
 * B734. Every Assessment count line gets its mark, and each mark sits
 * the same gap before its text. The beyond line is amber.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { renderPdf } from "../lib/export/render-pdf.mjs";
import { summaryCountMark } from "../lib/export/render-pdf.mjs";
import { EXPORT_STYLE } from "../lib/export/export-style.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPEN = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea.json"), "utf8"));
const SECTIONS = { reviewSummary: true, draft: true, cards: true, note: true, sources: true };

function inspectPdf(file) {
  const script = `
import json, sys, fitz
doc = fitz.open(sys.argv[1])
page = doc[0]
drawings = []
for item in page.get_drawings():
    rect = item.get("rect")
    drawings.append({
        "x0": rect.x0,
        "y0": rect.y0,
        "x1": rect.x1,
        "y1": rect.y1,
        "fill": item.get("fill"),
        "color": item.get("color"),
        "type": item.get("type"),
    })
json.dump({
    "text": page.get_text(),
    "words": [{"x0": w[0], "y0": w[1], "x1": w[2], "y1": w[3], "text": w[4]} for w in page.get_text("words")],
    "drawings": drawings,
}, sys.stdout)
`;
  const raw = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(raw);
}

function hexOf(value) {
  if (!value) return "";
  if (typeof value === "string") return value.toLowerCase();
  if (Array.isArray(value) && value.length >= 3) {
    return `#${value.slice(0, 3).map((n) => Math.round(Number(n) * 255).toString(16).padStart(2, "0")).join("")}`;
  }
  return "";
}

describe("B734 export summary marks", () => {
  test("count lines keep tick, red, amber and grey marks", () => {
    const summary = OPEN.summary;
    assert.equal(summaryCountMark(summary.facts, summary), "tick");
    assert.equal(summaryCountMark("3 sentences conflict with the source", summary), "red");
    assert.equal(summaryCountMark("3 sentences go beyond the source", summary), "amber");
    assert.equal(summaryCountMark("1 sentence goes beyond the source", summary), "amber");
    assert.equal(summaryCountMark("3 inconsistencies", summary), "grey");
    assert.equal(summaryCountMark("1 mixed message", summary), "grey");
  });

  test("the beyond line draws an amber dot and every mark keeps the same gap", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "b734-"));
    const file = path.join(dir, "open.pdf");
    writeFileSync(file, await renderPdf(OPEN, SECTIONS));
    const page = inspectPdf(file);
    assert.equal(page.text.includes("3 sentences go beyond the source"), true);
    const assessment = page.words.find((item) => item.text === "Assessment");
    assert.ok(assessment, "Assessment heading");
    const lines = [
      { key: "match", word: "figures,", mark: "tick" },
      { key: "conflict", word: "conflict", mark: "red" },
      { key: "beyond", word: "beyond", mark: "amber" },
      { key: "inconsistencies", word: "inconsistencies", mark: "grey" },
      { key: "mixed", word: "mixed", mark: "grey" },
    ];
    const gaps = [];
    for (const line of lines) {
      const word = page.words.find((item) => item.text === line.word && item.y0 > assessment.y0);
      assert.ok(word, `${line.key} word`);
      const start = page.words
        .filter((item) => Math.abs(item.y0 - word.y0) < 2)
        .sort((a, b) => a.x0 - b.x0)[0];
      assert.ok(start, `${line.key} start`);
      const marks = page.drawings.filter((item) => item.y0 < word.y1 && item.y1 > word.y0 && item.x1 <= start.x0 + 0.5);
      assert.ok(marks.length > 0, `${line.key} mark`);
      const mark = marks.sort((a, b) => b.x1 - a.x1)[0];
      const gap = start.x0 - mark.x1;
      gaps.push(gap);
      if (line.mark === "amber") {
        const fill = hexOf(mark.fill) || hexOf(mark.color);
        assert.equal(fill, EXPORT_STYLE.verdict.amber);
      }
      if (line.mark === "red") {
        const fill = hexOf(mark.fill) || hexOf(mark.color);
        assert.equal(fill, EXPORT_STYLE.verdict.red);
      }
      if (line.mark === "grey") {
        const fill = hexOf(mark.fill) || hexOf(mark.color);
        assert.equal(fill, EXPORT_STYLE.verdict.grey);
      }
    }
    const first = gaps[0];
    for (const gap of gaps) {
      assert.ok(Math.abs(gap - first) < 0.6, `gap ${gap} differs from ${first}`);
      assert.ok(gap >= EXPORT_STYLE.layout.markGapPt - 0.6, `gap ${gap} is too small`);
    }
    assert.equal(/[\u2013\u2014]/.test(page.text), false);
  });
});
