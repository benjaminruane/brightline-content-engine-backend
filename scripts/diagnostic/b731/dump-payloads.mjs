/**
 * B731. Write the R-8FEA export payloads the frontend builder produces.
 * Run with frontend vite-node. No model call.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "../../..");
const FE = path.resolve(ROOT, "../brightline-content-engine-frontend");
const { buildExportDocument } = await import(path.join(FE, "src/export/buildExportDocument.js"));
const { REVIEW_DISCLAIMER_TEXT } = await import(path.join(FE, "src/constants/copy.js"));
const { applyEditRestampToResponse } = await import(path.join(ROOT, "lib/qc/edit-restamp.mjs"));

const fixture = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b725/R-8FEA-review.json"), "utf8"));

function packOf(result, draft) {
  return {
    statements: result.statements,
    draft,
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
  };
}

const open = buildExportDocument(packOf(fixture.analysisResult, fixture.draft));
writeFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea.json"), `${JSON.stringify(open, null, 2)}\n`);

const s1 = "Calloway NAV up 8.4% in the third quarter";
const s9 = "With NAV of EUR 412 million at quarter end, the fund is on track.";
let result = applyEditRestampToResponse(fixture.analysisResult, {
  statementIndex: 0,
  mode: "accept",
  newStatement: s1,
});
result = applyEditRestampToResponse(result, {
  statementIndex: 8,
  mode: "accept",
  newStatement: s9,
});
const draft = fixture.draft
  .replace("Calloway NAV up 12% in the third quarter", s1)
  .replace("With NAV of EUR 421 million at quarter end, the fund is on track.", s9);
const accepted = buildExportDocument(packOf(result, draft));
if (!Array.isArray(accepted.sources) || !accepted.sources[0]) {
  throw new Error("B733: the accepted payload is missing its source");
}
accepted.sources[0].description = "Calloway Partners quarterly report for the third quarter.";
writeFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), `${JSON.stringify(accepted, null, 2)}\n`);

process.stdout.write(`open cards ${open.cards.length}\n`);
process.stdout.write(`accepted S1 ${accepted.cards[0].sentence}\n`);
process.stdout.write(`accepted S1 rows ${JSON.stringify(accepted.cards[0].consistencyRows)}\n`);
process.stdout.write(`accepted S3 rows ${JSON.stringify(accepted.cards[2].consistencyRows)}\n`);
process.stdout.write(`accepted counts ${JSON.stringify(accepted.summary.counts)}\n`);
