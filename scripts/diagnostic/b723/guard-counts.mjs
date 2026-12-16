/**
 * B723. Counts only. Phrase-guard markers on stored reviews, last 30 days.
 * Prints counts and short refusal labels. Does not print review text.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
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

const targets = [
  ["preview", process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL],
  ["production", process.env.PRODUCTION_DATABASE_URL_UNPOOLED || process.env.PRODUCTION_DATABASE_URL || process.env.DATABASE_URL],
];

const SINCE = "now() - interval '30 days'";

async function counts(label, url) {
  if (!url) {
    process.stdout.write(`${label}: database url missing\n`);
    return;
  }
  const sql = neon(url);
  const [{ n }] = await sql.query(`select count(*)::int as n from review_state where updated_at >= ${SINCE}`);
  const reading = "state->'analysisResult'->'reading'";
  const refusals = await sql.query(`
    select coalesce(${reading}->>'writerFeedbackRefusal', '(none)') as reason, count(*)::int as n
    from review_state
    where updated_at >= ${SINCE}
      and coalesce(${reading}->>'writerFeedbackRefusal', '') <> ''
    group by 1
    order by n desc
  `);
  const withheld = await sql.query(`
    select coalesce(${reading}->>'writerFeedbackStatus', '(none)') as status, count(*)::int as n
    from review_state
    where updated_at >= ${SINCE}
      and ${reading} is not null
    group by 1
    order by n desc
  `);
  const attemptReasons = await sql.query(`
    select coalesce(attempt->>'reason', '(none)') as reason, count(*)::int as n
    from review_state,
         jsonb_array_elements(case when jsonb_typeof(${reading}->'writerFeedbackAttempts') = 'array' then ${reading}->'writerFeedbackAttempts' else '[]'::jsonb end) as attempt
    where updated_at >= ${SINCE}
    group by 1
    order by n desc
  `);
  const silences = await sql.query(`
    select silence->>'id' as id, left(coalesce(silence->>'reason', silence->>'phrase', ''), 80) as reason, count(*)::int as n
    from review_state,
         jsonb_array_elements(case when jsonb_typeof(state->'analysisResult'->'statements') = 'array' then state->'analysisResult'->'statements' else '[]'::jsonb end) as statement,
         jsonb_array_elements(case when jsonb_typeof(statement->'qcCard'->'silences') = 'array' then statement->'qcCard'->'silences' else '[]'::jsonb end) as silence
    where updated_at >= ${SINCE}
    group by 1, 2
    order by n desc
    limit 40
  `);
  const bannedHits = await sql.query(`
    select count(*)::int as reviews, coalesce(sum(jsonb_array_length(state->'analysisResult'->'bannedWordHits')), 0)::int as hits
    from review_state
    where updated_at >= ${SINCE}
      and jsonb_typeof(state->'analysisResult'->'bannedWordHits') = 'array'
      and jsonb_array_length(state->'analysisResult'->'bannedWordHits') > 0
  `);
  const analysisKeys = await sql.query(`
    select k, count(*)::int as n
    from review_state, lateral jsonb_object_keys(state->'analysisResult') as k
    where updated_at >= ${SINCE} and jsonb_typeof(state->'analysisResult') = 'object'
    group by 1
    order by n desc
  `);
  const rowKeys = await sql.query(`
    select k, count(*)::int as n
    from review_state,
         lateral jsonb_array_elements(case when jsonb_typeof(state->'statementRows') = 'array' then state->'statementRows' else '[]'::jsonb end) as row,
         lateral jsonb_object_keys(row) as k
    where updated_at >= ${SINCE}
    group by 1
    order by n desc
    limit 40
  `);
  process.stdout.write(`\n${label} reviews ${n}\n`);
  process.stdout.write(`analysis ${JSON.stringify(analysisKeys)}\n`);
  process.stdout.write(`row ${JSON.stringify(rowKeys)}\n`);
  process.stdout.write(`status ${JSON.stringify(withheld)}\n`);
  process.stdout.write(`refusal ${JSON.stringify(refusals)}\n`);
  process.stdout.write(`attempts ${JSON.stringify(attemptReasons)}\n`);
  process.stdout.write(`silence ${JSON.stringify(silences)}\n`);
  process.stdout.write(`banned ${JSON.stringify(bannedHits)}\n`);
}

for (const [label, url] of targets) {
  try {
    await counts(label, url);
  } catch (err) {
    process.stdout.write(`${label} failed: ${err?.message || err}\n`);
  }
}
