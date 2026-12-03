/**
 * B638. One list of the signed-in account's texts.
 * Titles, counts and dates only. No draft body and no source text.
 * Two queries: the rows, then the status events. No per-row round trip.
 */
import { asNamedDbError } from "./db/client.mjs";
import { draftTitle } from "./db/accounts.mjs";
import { listTextStatusEventsForAccount } from "./db/text-status-events.mjs";
import { cardsFromAnalyseResult, reviewSummaryFromResult } from "./qc/review-summary.mjs";
import { currentFinality, finalBadge, listStatusForRow, visibleVersions } from "./text-status.mjs";

export const TEXTS_LIST_SQL = `
select review_id,
       left(btrim(coalesce(state->>'draftText', '')), 61) as draft_head,
       case
         when length(btrim(coalesce(state->>'draftText', ''))) = 0 then 0
         else cardinality(regexp_split_to_array(btrim(state->>'draftText'), '[[:space:]]+'))
       end as word_count,
       nullif(btrim(coalesce(state->'selectedTypes'->>0, '')), '') as output_type,
       nullif(btrim(coalesce(state->>'scenario', '')), '') as text_type,
       nullif(btrim(coalesce(state->>'authoringOrganisation', '')), '') as writing_for,
       nullif(btrim(coalesce(state->>'lastAnalysedAt', '')), '') as last_reviewed_at,
       (
         btrim(coalesce(state->>'draftText', '')) = btrim(coalesce(state->>'lastAssessedDraftText', ''))
         and nullif(btrim(coalesce(state->>'lastAnalysedAt', '')), '') is not null
       ) as draft_matches_review,
       md5(btrim(coalesce(state->>'draftText', ''))) as draft_hash,
       coalesce((
         select jsonb_agg(item order by ord)
           from (
             select jsonb_build_object(
                      'id', v->>'id',
                      'versionNumber', v->'versionNumber',
                      'version', v->'version',
                      'text', md5(btrim(coalesce(v->>'text', ''))),
                      'meta', jsonb_build_object('actionLabel', coalesce(v#>>'{meta,actionLabel}', '')),
                      'review', case
                        when jsonb_typeof(v->'review') = 'object'
                         and v#>'{review,analysisResult}' is not null
                        then jsonb_build_object('analysisResult', jsonb_build_object())
                        else null
                      end
                    ) as item,
                    ord
               from jsonb_array_elements(
                 case
                   when jsonb_typeof(state->'versions') = 'array' then state->'versions'
                   else '[]'::jsonb
                 end
               ) with ordinality as t(v, ord)
           ) built
       ), '[]'::jsonb) as versions,
       case
         when jsonb_typeof(state->'analysisResult') <> 'object' then null
         when coalesce(state#>>'{analysisResult,meta,reviewSummary,version}', '') = '1'
          and exists (
            select 1
              from jsonb_array_elements(
                case
                  when jsonb_typeof(state#>'{analysisResult,statements}') = 'array'
                  then state#>'{analysisResult,statements}'
                  else '[]'::jsonb
                end
              ) stamped
             where stamped#>>'{qcCard,stampAuthority}' = 'b596'
          )
         then jsonb_build_object(
           'meta', state#>'{analysisResult,meta}',
           'statements', jsonb_build_array(jsonb_build_object(
             'qcCard', jsonb_build_object('stampAuthority', 'b596')
           ))
         )
         else jsonb_build_object(
           'meta', state#>'{analysisResult,meta}',
           'statements', coalesce((
             select jsonb_agg(jsonb_build_object('qcCard', s->'qcCard'))
               from jsonb_array_elements(
                 case
                   when jsonb_typeof(state#>'{analysisResult,statements}') = 'array'
                   then state#>'{analysisResult,statements}'
                   else '[]'::jsonb
                 end
               ) s
              where jsonb_typeof(s->'qcCard') = 'object'
           ), '[]'::jsonb)
         )
       end as analysis,
       updated_at
  from review_state
 where account_id = $1
 order by updated_at desc
`.trim();

function asObject(value) {
  if (value && typeof value === "object") return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function asArray(value) {
  const parsed = asObject(value);
  if (Array.isArray(value)) return value;
  if (Array.isArray(parsed)) return parsed;
  return [];
}

function iso(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim()) return value;
  return null;
}

function versionNumberOf(versions) {
  const visible = visibleVersions(asArray(versions));
  const latest = visible.length ? visible[visible.length - 1] : null;
  const number = latest?.versionNumber ?? latest?.version ?? null;
  if (number == null || number === "") return null;
  const parsed = Number(number);
  if (!Number.isFinite(parsed)) return null;
  return `v${parsed}`;
}

/**
 * The screen keeps a stamped B596 summary. Otherwise it grades the cards.
 * Export grades the same cards. A text with no review has no label.
 */
export function assessmentLabelFromAnalysis(analysis) {
  const result = asObject(analysis);
  if (!result) return null;
  const stamped = result?.meta?.reviewSummary;
  const cards = cardsFromAnalyseResult(result);
  const stampedRun = cards.some((card) => card?.stampAuthority === "b596");
  if (stampedRun && stamped && stamped.version === 1) {
    return typeof stamped.readiness === "string" && stamped.readiness.trim() ? stamped.readiness.trim() : null;
  }
  const summary = cards.length === 0 && stamped && stamped.version === 1
    ? stamped
    : reviewSummaryFromResult(result);
  const label = summary?.readiness;
  return typeof label === "string" && label.trim() ? label.trim() : null;
}

function statusFields(row, events) {
  const base = listStatusForRow({ draftMatchesReview: row?.draft_matches_review === true }, events);
  if (base.status !== "Final") return { status: base.status, statusLabel: base.status };
  const finality = currentFinality(events);
  const versions = asArray(row?.versions);
  const version = versions.find((item) => item?.id && item.id === finality?.versionId);
  const edited = Boolean(version && row?.draft_hash && version.text && row.draft_hash !== version.text);
  return {
    status: "Final",
    statusLabel: edited ? finalBadge({ code: "edited_since", redCount: 0 }) : (base.finalBadge || "Final"),
  };
}

export function textListRow(row, events) {
  const status = statusFields(row, events);
  const reviewed = iso(row?.last_reviewed_at);
  return {
    reviewId: row.review_id,
    title: draftTitle(row.draft_head),
    type: row.output_type || row.text_type || null,
    writingFor: row.writing_for || null,
    status: status.status,
    statusLabel: status.statusLabel,
    version: versionNumberOf(row.versions),
    words: Number(row.word_count) || 0,
    assessment: reviewed ? assessmentLabelFromAnalysis(row.analysis) : null,
    lastEdited: iso(row.updated_at),
    lastReviewed: reviewed,
  };
}

async function exec(sql, text, params) {
  try {
    return await sql.query(text, params);
  } catch (err) {
    throw asNamedDbError(err);
  }
}

export async function listTextsForAccount(sql, accountId) {
  if (typeof accountId !== "string" || !accountId.trim()) {
    throw new Error("texts list: account is missing");
  }
  const id = accountId.trim();
  const rows = await exec(sql, TEXTS_LIST_SQL, [id]);
  let events = [];
  try {
    events = await listTextStatusEventsForAccount(sql, id);
  } catch (err) {
    console.error("[texts] the status log was not read", err?.message || err);
  }
  const byReview = new Map();
  for (const event of events) {
    const list = byReview.get(event.reviewId) || [];
    list.push(event);
    byReview.set(event.reviewId, list);
  }
  return (Array.isArray(rows) ? rows : []).map((row) => textListRow(row, byReview.get(row.review_id) || []));
}
