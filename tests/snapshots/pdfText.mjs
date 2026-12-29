/**
 * B728. PDF text of stored R-8FEA, as painted by the backend renderer.
 * The export document is still assembled by the frontend builder.
 * buildR8feaPdfText must run under frontend vite-node so JSX imports resolve.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPdf } from "../../lib/export/render-pdf.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "../..");
const FE = path.resolve(ROOT, "../brightline-content-engine-frontend");

export const SNAPSHOT_FILE = path.join(HERE, "export-r8fea.txt");
export const DIFF_FILE = path.join(HERE, "diff-export-r8fea.txt");
export const ACCEPTED_SNAPSHOT_FILE = path.join(HERE, "export-r8fea-accepted.txt");

function isVolatileLine(line) {
  const text = String(line || "").trim();
  if (!text) return false;
  if (/^Exported\b/.test(text)) return true;
  if (/Brightline Content Engine/.test(text)) return true;
  if (/\bcost\b/i.test(text) && /USD|\$/.test(text)) return true;
  return false;
}

export function normalisePdfText(raw) {
  const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
  const kept = [];
  for (const line of lines) {
    if (isVolatileLine(line)) continue;
    kept.push(line.replace(/[ \t]+$/g, ""));
  }
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  return `${kept.join("\n")}\n`;
}

async function pdfTextFromDocument(document) {
  const pdf = await renderPdf(document, {
    reviewSummary: true,
    draft: true,
    cards: true,
    note: true,
    sources: true,
  });
  const dir = mkdtempSync(path.join(tmpdir(), "b728-"));
  const file = path.join(dir, "R-8FEA-export.pdf");
  writeFileSync(file, pdf);
  const script = `
import sys, fitz
doc = fitz.open(sys.argv[1])
print("\\n".join(page.get_text() for page in doc), end="")
`;
  const raw = execFileSync("python3", ["-c", script, file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return normalisePdfText(raw);
}

export async function buildR8feaPdfText() {
  const { buildExportDocument } = await import(path.join(FE, "src/export/buildExportDocument.js"));
  const { REVIEW_DISCLAIMER_TEXT } = await import(path.join(FE, "src/constants/copy.js"));
  const fixture = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b725/R-8FEA-review.json"), "utf8"));
  const result = fixture.analysisResult;
  if (!result || typeof fixture.draft !== "string") {
    throw new Error("B728: R-8FEA review is missing analysisResult or draft");
  }
  const document = buildExportDocument({
    statements: result.statements,
    draft: fixture.draft,
    result,
    sources: fixture.sources,
    disclaimer: REVIEW_DISCLAIMER_TEXT,
    textName: "Reporting commentary",
    textType: "Reporting commentary",
    requiredVersion: "Complete",
    versionNumber: 1,
    reviewedAt: "17/12/2026, 11:26 GMT+8",
    reviewId: fixture.reviewId,
    reviewerNote: result.reading?.writerFeedback || "",
    exportedAt: "2026-12-29T00:00:00.000Z",
    accountName: "Snapshot",
    appVersion: "snapshot",
  });
  return pdfTextFromDocument(document);
}

export async function buildR8feaAcceptedPdfText() {
  const document = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), "utf8"));
  return pdfTextFromDocument(document);
}

export function readR8feaPdfText() {
  const vite = path.join(FE, "node_modules/.bin/vite-node");
  const writer = path.join(HERE, "write-pdf-text.mjs");
  const dir = mkdtempSync(path.join(tmpdir(), "b728-text-"));
  const out = path.join(dir, "export-r8fea.txt");
  execFileSync(vite, [writer, out], {
    cwd: FE,
    encoding: "utf8",
  });
  return readFileSync(out, "utf8");
}

export function plainPdfDiff(approved, current) {
  const was = String(approved || "").replace(/\n$/, "").split("\n");
  const now = String(current || "").replace(/\n$/, "").split("\n");
  const lines = [];
  const count = Math.max(was.length, now.length);
  for (let i = 0; i < count; i += 1) {
    const left = i < was.length ? was[i] : "";
    const right = i < now.length ? now[i] : "";
    if (left === right) continue;
    lines.push(`PDF line ${i + 1}: was ${left || "none"}, now ${right || "none"}`);
  }
  return lines;
}
