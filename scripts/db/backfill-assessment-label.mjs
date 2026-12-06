/**
 * B639. Fill text_list from the snapshots that are already saved.
 * One read of each row, then a write of the list columns. No model call.
 * Does not delete a row and does not change review_state.updated_at.
 *
 *   node scripts/db/backfill-assessment-label.mjs            # preview (B670 default)
 *   node scripts/db/backfill-assessment-label.mjs preview
 *   node scripts/db/backfill-assessment-label.mjs production # or USE_PRODUCTION_DB=1
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { envValue } from "./migrate.mjs";
import { listTextStatusEventsForAccount } from "../../lib/db/text-status-events.mjs";
import { projectTextList, recordTextList } from "../../lib/text-list-meta.mjs";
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
  const rows = await sql.query(
    "select review_id, account_id, state from review_state where account_id is not null"
  );
  const eventsByAccount = new Map();
  let filled = 0;
  let empty = 0;
  const textTypes = new Map();
  const visibility = new Map();
  for (const row of rows) {
    if (!eventsByAccount.has(row.account_id)) {
      try {
        eventsByAccount.set(row.account_id, await listTextStatusEventsForAccount(sql, row.account_id));
      } catch (err) {
        console.error("[backfill] status events were not read", err?.message || err);
        eventsByAccount.set(row.account_id, []);
      }
    }
    const events = (eventsByAccount.get(row.account_id) || []).filter((event) => event.reviewId === row.review_id);
    const state = row.state && typeof row.state === "object" ? row.state : {};
    const projected = projectTextList(state, events);
    if (projected.wordCount === 0 && projected.sourceCount === 0 && !projected.hasReview) empty += 1;
    textTypes.set(projected.textType || "(blank)", (textTypes.get(projected.textType || "(blank)") || 0) + 1);
    visibility.set(projected.visibility || "(blank)", (visibility.get(projected.visibility || "(blank)") || 0) + 1);
    await recordTextList(sql, {
      reviewId: row.review_id,
      accountId: row.account_id,
      state,
      events,
    });
    filled += 1;
  }
  console.log(JSON.stringify({
    target,
    rows: rows.length,
    filled,
    emptyHidden: empty,
    textTypes: [...textTypes.entries()].map(([textType, n]) => ({ textType, n })),
    visibility: [...visibility.entries()].map(([label, n]) => ({ label, n })),
  }));
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
