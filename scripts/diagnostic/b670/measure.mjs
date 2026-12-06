/**
 * B670. Measure PAST_FINAL_READ_SQL bytes before/after shape, and one autosave read,
 * on the largest production and preview accounts. One call each. No model calls.
 *
 *   node --env-file-if-exists=.env.local scripts/diagnostic/b670/measure.mjs
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { envValue, readEnvFile } from "../../db/migrate.mjs";
import { PAST_FINAL_READ_SQL } from "../../../lib/past-finals.mjs";
import { printDatabaseTarget } from "../../../lib/db/local-target.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "measure.json");

const OLD_PAST_FINAL_READ_SQL = `
select r.review_id,
       r.text_name,
       left(coalesce(r.state->>'draftText', ''), 20000) as draft_text,
       coalesce(r.state->>'scenario', '') as text_type,
       coalesce(r.state->'selectedTypes'->>0, '') as output_type,
       coalesce(r.state->'textTags'->'investments', '[]'::jsonb) as investments,
       coalesce(r.state->'textTags'->'portfolioCompanies', '[]'::jsonb) as portfolio_companies,
       coalesce(r.state->'asAt'->>'date', '') as as_at,
       coalesce(r.state->'versions', '[]'::jsonb) as versions,
       coalesce((
         select jsonb_agg(jsonb_build_object(
           'id', e.id,
           'action', e.action,
           'createdAt', e.created_at,
           'versionId', e.version_id,
           'reviewCode', e.review_code,
           'redCount', e.red_count
         ) order by e.id)
           from text_status_events e
          where e.review_id = r.review_id
            and e.account_id = r.account_id
       ), '[]'::jsonb) as events
  from review_state r
 where r.account_id = $1
`.trim();

function payloadBytes(rows) {
  return Buffer.byteLength(JSON.stringify(rows), "utf8");
}

async function largestAccount(sql) {
  const rows = await sql.query(
    `select account_id, count(*)::int as n,
            coalesce(sum(octet_length(state::text)), 0)::bigint as state_bytes
       from review_state
      where account_id is not null
      group by account_id
      order by state_bytes desc
      limit 1`,
    []
  );
  return rows[0] || null;
}

async function measurePastFinals(sql, accountId) {
  const beforeRows = await sql.query(OLD_PAST_FINAL_READ_SQL, [accountId]);
  const afterRows = await sql.query(PAST_FINAL_READ_SQL, [accountId]);
  return {
    accountId,
    rowCountBefore: beforeRows.length,
    rowCountAfter: afterRows.length,
    bytesBefore: payloadBytes(beforeRows),
    bytesAfter: payloadBytes(afterRows),
  };
}

async function measureAutosave(sql, accountId) {
  const rows = await sql.query(
    `select review_id, octet_length(state::text)::int as state_bytes
       from review_state
      where account_id = $1
      order by octet_length(state::text) desc
      limit 1`,
    [accountId]
  );
  const row = rows[0];
  if (!row) return null;
  const full = await sql.query(
    "select review_id, owner_key, state, updated_at, account_id from review_state where review_id = $1",
    [row.review_id]
  );
  const once = payloadBytes(full);
  return {
    reviewId: row.review_id,
    stateBytes: Number(row.state_bytes) || 0,
    bytesReadBefore: once * 2,
    bytesReadAfter: once,
  };
}

async function measureLane(label, url) {
  printDatabaseTarget(label);
  const sql = neon(url);
  const largest = await largestAccount(sql);
  if (!largest) {
    return { label, error: "no account rows" };
  }
  const pastFinals = await measurePastFinals(sql, largest.account_id);
  const autosave = await measureAutosave(sql, largest.account_id);
  return {
    label,
    largestAccountId: largest.account_id,
    accountRows: largest.n,
    accountStateBytes: Number(largest.state_bytes) || 0,
    pastFinals,
    autosave,
  };
}

async function main() {
  const file = readEnvFile(path.join(ROOT, ".env.local"));
  const production = envValue(file, "DATABASE_URL_UNPOOLED") || envValue(file, "DATABASE_URL");
  const preview = envValue(file, "PREVIEW_DATABASE_URL_UNPOOLED");
  if (!production || !preview) {
    throw new Error("both production and preview database urls are required for the measure");
  }
  const report = {
    measuredAt: new Date().toISOString(),
    production: await measureLane("production", production),
    preview: await measureLane("preview", preview),
  };
  writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  console.log(`wrote ${OUT}`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
