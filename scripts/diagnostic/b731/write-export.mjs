/**
 * B731. Paint stored R-8FEA open and accepted payloads. No model call.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderPdf } from "../../../lib/export/render-pdf.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "../../..");
const SECTIONS = { reviewSummary: true, draft: true, cards: true, note: true, sources: true };

const open = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea.json"), "utf8"));
const accepted = JSON.parse(readFileSync(path.join(ROOT, "tests/fixtures/export-payload-r8fea-accepted.json"), "utf8"));

const openPdf = await renderPdf(open, SECTIONS);
const acceptedPdf = await renderPdf(accepted, SECTIONS);
writeFileSync(path.join(HERE, "R-8FEA-export.pdf"), openPdf);
writeFileSync(path.join(HERE, "R-8FEA-accepted-export.pdf"), acceptedPdf);
process.stdout.write(`open ${openPdf.length} accepted ${acceptedPdf.length}\n`);
