/**
 * B655a. Propose an as-at date for each existing text from its sources.
 * Does not change updated_at. A date set by hand stays. A second run adds nothing.
 *
 *   node scripts/db/backfill-as-at.mjs            # preview (B670 default)
 *   node scripts/db/backfill-as-at.mjs preview
 *   node scripts/db/backfill-as-at.mjs production # or USE_PRODUCTION_DB=1
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { envValue } from "./migrate.mjs";
import { backfillAsAtDates } from "../../lib/text-tags.mjs";
import { printDatabaseTarget, wantsProductionDb } from "../../lib/db/local-target.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function urlFor(target) {
  const file = readFileSync(path.join(ROOT, ".env.local"), "utf8");
  if (target === "preview") return envValue(file, "PREVIEW_DATABASE_URL_UNPOOLED");
  if (target === "production") return envValue(file, "DATABASE_URL_UNPOOLED") || envValue(file, "DATABASE_URL");
  return "";
}

async function main() {
  const arg = process.argv[2];
  const target = arg === "production" || arg === "preview"
    ? arg
    : (wantsProductionDb() ? "production" : "preview");
  printDatabaseTarget(target);
  const url = urlFor(target);
  if (!url) {
    console.error(`as-at backfill: no database url for ${target}`);
    process.exit(1);
  }
  const sql = neon(url);
  const listed = await sql.query("select count(*)::int as n from text_list");
  const result = await backfillAsAtDates(sql);
  console.log(JSON.stringify({
    target,
    listed: listed[0]?.n ?? null,
    given: result.given,
    leftBlank: result.leftBlank,
    kept: result.kept,
    finalsFilled: result.finalsFilled,
    kpiDate: result.kpi?.date || "",
    kpiKept: result.kpi ? result.kpi.kept === true : null,
  }));
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
