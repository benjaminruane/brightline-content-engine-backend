/**
 * Find the stored review whose reference is R-0C58 and print its writer attempts.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { reviewReference } from "../../../lib/export/review-reference.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function loadEnv() {
  for (const name of [".env.local", ".env.development.local", ".env"]) {
    const filePath = path.join(ROOT, name);
    if (!existsSync(filePath)) continue;
    for (const line of readFileSync(filePath, "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const eq = trimmed.indexOf("=");
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

loadEnv();
const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
if (!url) throw new Error("preview database url is missing");
const sql = neon(url);
const rows = await sql.query(`
  select review_id, updated_at
  from review_state
  where updated_at >= '2026-12-16'
  order by updated_at desc
  limit 80
`);
const wanted = process.argv[2] || "R-0C58";
const hit = rows.find((row) => reviewReference(row.review_id) === wanted || row.review_id === wanted);
process.stdout.write(`scanned ${rows.length}\n`);
if (!hit) {
  for (const row of rows.slice(0, 15)) {
    process.stdout.write(`${reviewReference(row.review_id)} ${row.review_id} ${row.updated_at}\n`);
  }
  process.exit(1);
}
process.stdout.write(`found ${hit.review_id} ${hit.updated_at}\n`);
const [stateRow] = await sql.query(`select state from review_state where review_id = $1`, [hit.review_id]);
const analysis = stateRow?.state?.analysisResult || {};
process.stdout.write(`keys ${Object.keys(analysis).join(",")}\n`);
process.stdout.write(`meta ${Object.keys(analysis.meta || {}).slice(0, 30).join(",")}\n`);
process.stdout.write(`statements ${Array.isArray(analysis.statements) ? analysis.statements.length : 0}\n`);
const draftFields = ["draft", "draftText", "text", "originalDraft"];
for (const key of draftFields) {
  const value = analysis[key] ?? stateRow?.state?.[key];
  process.stdout.write(`${key} ${typeof value === "string" ? value.length : typeof value}\n`);
}
process.stdout.write(`stateKeys ${Object.keys(stateRow?.state || {}).join(",")}\n`);
const reading = analysis.reading || {};
const attempts = Array.isArray(reading.writerFeedbackAttempts) ? reading.writerFeedbackAttempts : [];
const storedRef = stateRow?.state?.analysisResult?.meta?.reviewReference || "";
process.stdout.write(`storedRef ${storedRef}\n`);
process.stdout.write(`computed ${reviewReference(hit.review_id)}\n`);
process.stdout.write(`refusal ${reading.writerFeedbackRefusal || ""}\n`);
process.stdout.write(`status ${reading.writerFeedbackStatus || ""}\n`);
process.stdout.write(`attempts ${attempts.length}\n`);
for (const attempt of attempts) {
  process.stdout.write(`--- reason ${attempt.reason || ""}\n`);
  process.stdout.write(`${attempt.text || ""}\n`);
}
