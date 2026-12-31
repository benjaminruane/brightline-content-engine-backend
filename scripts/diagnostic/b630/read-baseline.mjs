/**
 * B630. Read review costs already stored. No model calls.
 * Returns counts, token totals, word counts, types, and dates.
 * Does not print draft text, source text, or account ids.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function envValue(name) {
  const raw = readFileSync(path.join(root, ".env.local"), "utf8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith(`${name}=`)) continue;
    let value = trimmed.slice(name.length + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return "";
}

const SHAPE = `
select
  count(*)::int as rows,
  count(*) filter (where state ? 'analysisResult')::int as with_analysis,
  count(*) filter (where state->'analysisResult'->'meta' ? 'llmSpend')::int as with_spend_key,
  count(*) filter (where jsonb_typeof(state->'analysisResult'->'meta'->'llmSpend') = 'object')::int as spend_object,
  count(*) filter (where (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is not null)::int as cost_present,
  count(*) filter (where coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'calls')::numeric, 0) > 0)::int as calls_positive,
  min(updated_at) filter (where (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is not null) as first_cost,
  max(updated_at) filter (where (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is not null) as last_cost,
  min(updated_at) as first_row,
  max(updated_at) as last_row
from review_state
`;

const ROWS = `
select
  created_at,
  updated_at,
  coalesce(state->>'lastAnalysedAt', '') as analysed_at,
  coalesce(state->'analysisResult'->'meta'->>'outputType', state->'selectedTypes'->>0, '') as output_type,
  coalesce(state->>'scenario', '') as text_type,
  coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'costUsd')::numeric, null) as cost_usd,
  coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'calls')::int, 0) as calls,
  coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'inputTokens')::int, 0) as input_tokens,
  coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'cachedInputTokens')::int, 0) as cached_tokens,
  coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'outputTokens')::int, 0) as output_tokens,
  coalesce((state->'analysisResult'->'meta'->'llmSpend'->>'unpricedCalls')::int, 0) as unpriced_calls,
  state->'analysisResult'->'meta'->'llmSpend'->'byModel' as by_model,
  coalesce(jsonb_array_length(state->'analysisResult'->'statements'), 0)::int as statements,
  case
    when btrim(coalesce(state->>'draftText', '')) = '' then 0
    else cardinality(regexp_split_to_array(btrim(state->>'draftText'), '\\s+'))
  end::int as draft_words,
  coalesce(jsonb_array_length(state->'sources'), 0)::int as source_count,
  (
    select coalesce(sum(
      case
        when btrim(coalesce(s->>'text', '')) = '' then 0
        else cardinality(regexp_split_to_array(btrim(s->>'text'), '\\s+'))
      end
    ), 0)::int
    from jsonb_array_elements(coalesce(state->'sources', '[]'::jsonb)) s
  ) as source_words
from review_state
where (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is not null
order by updated_at
`;

const WHY = `
select
  count(*)::int as rows,
  count(*) filter (where updated_at < '2026-09-27T09:31:08.295Z')::int as before_first_cost,
  count(*) filter (where updated_at >= '2026-09-27T09:31:08.295Z')::int as on_or_after_first_cost,
  count(*) filter (where state->'analysisResult'->'meta' is null)::int as no_meta,
  count(*) filter (where coalesce(jsonb_array_length(state->'analysisResult'->'statements'), 0) = 0)::int as no_statements,
  count(*) filter (where coalesce(jsonb_array_length(state->'analysisResult'->'statements'), 0) > 0)::int as statements_without_cost,
  min(created_at) filter (where coalesce(jsonb_array_length(state->'analysisResult'->'statements'), 0) > 0) as first_statements_without_cost,
  max(created_at) filter (where coalesce(jsonb_array_length(state->'analysisResult'->'statements'), 0) > 0) as last_statements_without_cost,
  count(*) filter (where coalesce(state->>'analysisStatus','') = '')::int as blank_status,
  min(updated_at) as first_missing,
  max(updated_at) as last_missing
from review_state
where (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is null
`;

const MISSING = `
select
  count(*) filter (where state->'analysisResult' is null)::int as no_analysis,
  count(*) filter (
    where state->'analysisResult' is not null
      and (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is null
  )::int as analysis_without_cost,
  count(*) filter (where coalesce(state->>'analysisStatus', '') = 'done' and (state->'analysisResult'->'meta'->'llmSpend'->>'costUsd') is null)::int as done_without_cost,
  count(*) filter (where state->'analysisResult'->'meta'->>'replayed' = 'true')::int as replayed
from review_state
`;

const arg = process.argv[2];
const which = arg === "production"
  ? "production"
  : arg === "preview"
    ? "preview"
    : (process.env.USE_PRODUCTION_DB === "1" ? "production" : "preview");
console.log(which === "production" ? "Database: PRODUCTION" : "Database: preview");
const url = which === "preview" ? envValue("PREVIEW_DATABASE_URL_UNPOOLED") : envValue("DATABASE_URL_UNPOOLED");
if (!url) throw new Error(`${which} database url is missing`);
const sql = neon(url);
const shape = await sql.query(SHAPE);
const missing = await sql.query(MISSING);
const why = await sql.query(WHY);
const rows = await sql.query(ROWS);
if (!Array.isArray(shape)) throw new Error("shape query did not return rows");
const slim = rows.map((row) => ({
  createdAt: row.created_at,
  at: row.updated_at,
  analysedAt: row.analysed_at || "",
  outputType: row.output_type,
  textType: row.text_type,
  costUsd: row.cost_usd == null ? null : Number(row.cost_usd),
  calls: Number(row.calls) || 0,
  inputTokens: Number(row.input_tokens) || 0,
  cachedTokens: Number(row.cached_tokens) || 0,
  outputTokens: Number(row.output_tokens) || 0,
  unpricedCalls: Number(row.unpriced_calls) || 0,
  byModel: row.by_model && typeof row.by_model === "object" ? row.by_model : null,
  statements: Number(row.statements) || 0,
  draftWords: Number(row.draft_words) || 0,
  sourceCount: Number(row.source_count) || 0,
  sourceWords: Number(row.source_words) || 0,
}));
process.stdout.write(JSON.stringify({ which, shape: shape[0], missing: missing[0], why: why[0], rows: slim }));
