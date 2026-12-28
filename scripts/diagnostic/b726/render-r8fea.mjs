/**
 * B726. Paint stored R-8FEA to a PDF path. No model call.
 * Run via vite-node so frontend imports resolve.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPdf } from "../../../lib/export/render-pdf.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FE = path.resolve(HERE, "../../../../brightline-content-engine-frontend");
const { buildExportDocument } = await import(path.join(FE, "src/export/buildExportDocument.js"));
const { REVIEW_DISCLAIMER_TEXT } = await import(path.join(FE, "src/constants/copy.js"));

const out = process.argv[2];
if (!out) throw new Error("render-r8fea: output path is missing");

const fixture = JSON.parse(readFileSync(path.join(HERE, "../b725/R-8FEA-review.json"), "utf8"));
const result = fixture.analysisResult;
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
  exportedAt: "2026-12-28T12:00:00.000Z",
  accountName: "Benjamin",
  appVersion: "0.9.17",
});

if (process.argv[3] === "--json") {
  writeFileSync(out, JSON.stringify(document));
} else {
  const pdf = await renderPdf(document, {
    reviewSummary: true,
    draft: true,
    cards: true,
    note: true,
    sources: true,
  });
  writeFileSync(out, pdf);
}
