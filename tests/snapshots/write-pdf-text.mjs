/**
 * B728. Build the normalised R-8FEA PDF text. Run with frontend vite-node.
 */
import { writeFileSync } from "node:fs";
import { buildR8feaPdfText } from "./pdfText.mjs";

const out = process.argv[2];
if (!out) throw new Error("B728: output path is missing");
const text = await buildR8feaPdfText();
writeFileSync(out, text);
