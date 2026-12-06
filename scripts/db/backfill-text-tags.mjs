/**
 * B655. Apply migration 018, then turn each existing investment name
 * into that text's first Investment tag. Safe to run more than once.
 * Does not run the other migrations. Does not change updated_at.
 *
 *   node scripts/db/backfill-text-tags.mjs            # preview (B670 default)
 *   node scripts/db/backfill-text-tags.mjs preview
 *   node scripts/db/backfill-text-tags.mjs production # or USE_PRODUCTION_DB=1
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { applyMigrations, envValue } from "./migrate.mjs";
import { backfillAccountTags } from "../../lib/text-tags.mjs";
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
    console.error(`backfill: no database url for ${target}`);
    process.exit(1);
  }
  const sql = neon(url);
  await applyMigrations(sql, {
    label: target,
    files: async () => ["018_text_tags.sql"],
    dir: path.join(ROOT, "db/migrations"),
  });
  const result = await backfillAccountTags(sql);
  console.log(JSON.stringify({
    target,
    backfilled: result.backfilled,
    skippedEmpty: result.skippedEmpty,
  }));
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
