/**
 * B727. Build the R-8FEA findings PDF from the stored review. No model call.
 * The document is assembled by the frontend builder; this repo paints the PDF.
 * Run via vite-node so JSX and extensionless frontend imports resolve:
 *   cd ../brightline-content-engine-frontend && ./node_modules/.bin/vite-node ../brightline-content-engine-backend/scripts/diagnostic/b727/write-export.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPdf } from "../../../lib/export/render-pdf.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FE = path.resolve(HERE, "../../../../brightline-content-engine-frontend");
const { buildExportDocument } = await import(path.join(FE, "src/export/buildExportDocument.js"));
const { REVIEW_DISCLAIMER_TEXT } = await import(path.join(FE, "src/constants/copy.js"));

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

const pdf = await renderPdf(document, {
  reviewSummary: true,
  draft: true,
  cards: true,
  note: true,
  sources: true,
});
const out = path.join(HERE, "R-8FEA-export.pdf");
writeFileSync(out, pdf);
process.stdout.write(`${out} ${pdf.length} bytes\n`);
