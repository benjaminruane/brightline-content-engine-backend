/**
 * B638. One list of the signed-in account's texts.
 * B639. The list reads stored columns. A row that has not been filled yet
 * is computed from its own snapshot, and no other row is.
 * Titles, counts and dates only. No draft body and no source text.
 */
import { asNamedDbError } from "./db/client.mjs";
import { draftTitle } from "./db/accounts.mjs";
import { listTextStatusEventsForAccount } from "./db/text-status-events.mjs";
import { TEXT_COST_JOIN } from "./spend/admin-costs.mjs";
import { assessmentLabelFromAnalysis, projectTextList } from "./text-list-meta.mjs";
import { currentFinality, finalBadge, listStatusForRow, visibleVersions } from "./text-status.mjs";
import { emptyTags, tagsFromState, tagsFromTableRows } from "./text-tags.mjs";

export { assessmentLabelFromAnalysis };

export const TEXTS_LIST_SQL = `
select r.review_id,
       r.updated_at,
       r.text_name,
       l.word_count,
       l.source_count,
       l.output_type,
       l.text_type,
       l.writing_for,
       l.visibility,
       l.draft_head,
       l.version_label,
       l.reviewed_version,
       l.draft_matches,
       l.has_review,
       l.last_reviewed_at,
       l.final_edited,
       l.assessment_label,
       l.filled_at,
       coalesce((
         select json_agg(
           json_build_object('kind', t.kind, 'position', t.position, 'name', t.name)
           order by t.kind, t.position
         )
           from text_tags t
          where t.review_id = r.review_id
            and t.account_id = r.account_id
       ), '[]'::json) as tag_rows
  from review_state r
  left join text_list l on l.review_id = r.review_id
 where r.account_id = $1
 order by r.updated_at desc
`.trim();

export function textsListSql(includeCost = false) {
  if (includeCost !== true) return TEXTS_LIST_SQL;
  return TEXTS_LIST_SQL
    .replace("l.filled_at", "l.filled_at,\n       spend.cost_usd")
    .replace("where r.account_id = $1", `${TEXT_COST_JOIN}\n where r.account_id = $1`);
}

export const TEXTS_LIST_FALLBACK_SQL = `
select review_id, state
  from review_state
 where account_id = $1
   and review_id = any($2::text[])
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

function earlierVersion(latest, reviewed) {
  const left = Number(String(latest || "").replace(/^v/, ""));
  const right = Number(String(reviewed || "").replace(/^v/, ""));
  if (!Number.isFinite(left) || !Number.isFinite(right) || left <= right) return null;
  return `v${right}`;
}

function customName(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function hasLegacyShape(row) {
  return Boolean(row) && (
    Object.prototype.hasOwnProperty.call(row, "analysis")
    || Object.prototype.hasOwnProperty.call(row, "draft_hash")
  );
}

function needsFallback(row) {
  if (row?.filled_at) return false;
  if (hasLegacyShape(row)) return false;
  return true;
}

function statusFields(row, events) {
  const matches = row?.draft_matches_review === true || row?.draftMatches === true;
  const base = listStatusForRow({ draftMatchesReview: matches }, events);
  if (base.status !== "Final") return { status: base.status, statusLabel: base.status };
  const finality = currentFinality(events);
  const versions = asArray(row?.versions);
  const version = versions.find((item) => item?.id && item.id === finality?.versionId);
  const hashEdited = Boolean(version && row?.draft_hash && version.text && row.draft_hash !== version.text);
  const edited = row?.finalEdited === true || hashEdited;
  return {
    status: "Final",
    statusLabel: edited ? finalBadge({ code: "edited_since", redCount: 0 }) : (base.finalBadge || "Final"),
  };
}

function withCost(item, row, includeCost) {
  if (!item || includeCost !== true) return item;
  const raw = row?.cost_usd;
  if (raw == null || raw === "") {
    item.costUsd = null;
    return item;
  }
  const n = Number(raw);
  item.costUsd = Number.isFinite(n) ? n : null;
  return item;
}

function listed(row) {
  if ((Number(row?.words) || 0) > 0) return true;
  if ((Number(row?.sourceCount) || 0) > 0) return true;
  if (row?.lastReviewed) return true;
  if (row?.assessment) return true;
  return false;
}

function tagsFor(row, state) {
  const fromTable = tagsFromTableRows(row?.tag_rows);
  if (fromTable.investments.length || fromTable.portfolioCompanies.length) return fromTable;
  if (state) return tagsFromState(state);
  return emptyTags();
}

function publicRow({ reviewId, updatedAt, textName, draftHead, projected, events, tags }) {
  const status = statusFields({
    draftMatches: projected.draftMatches === true,
    draft_matches_review: projected.draftMatches === true,
    finalEdited: projected.finalEdited === true,
    versions: projected.versions,
    draft_hash: projected.draftHash,
  }, events);
  const name = customName(textName);
  const fallbackTitle = draftTitle(draftHead);
  const reviewed = projected.hasReview ? iso(projected.lastReviewedAt) : null;
  const assessment = reviewed || projected.hasReview ? (projected.assessmentLabel || null) : null;
  const item = {
    reviewId,
    title: name || fallbackTitle,
    name,
    defaultTitle: fallbackTitle,
    type: projected.outputType || null,
    outputType: projected.outputType || null,
    textType: projected.textType || null,
    writingFor: projected.writingFor || null,
    status: status.status,
    statusLabel: status.statusLabel,
    version: projected.versionLabel || null,
    sourceCount: Number(projected.sourceCount) || 0,
    visibility: projected.visibility || null,
    words: Number(projected.wordCount) || 0,
    assessment,
    assessmentVersion: status.status === "Draft" && assessment && projected.assessmentVersion
      ? projected.assessmentVersion
      : null,
    lastEdited: iso(updatedAt),
    lastReviewed: reviewed,
    tags: tags && typeof tags === "object" ? tags : emptyTags(),
  };
  return listed(item) ? item : null;
}

function fromStored(row, events) {
  return publicRow({
    reviewId: row.review_id,
    updatedAt: row.updated_at,
    textName: row.text_name,
    draftHead: row.draft_head,
    projected: {
      outputType: row.output_type || null,
      textType: row.text_type || null,
      writingFor: row.writing_for || null,
      visibility: row.visibility || null,
      versionLabel: row.version_label || null,
      sourceCount: row.source_count,
      wordCount: row.word_count,
      hasReview: row.has_review === true,
      lastReviewedAt: row.last_reviewed_at,
      assessmentLabel: row.assessment_label || null,
      assessmentVersion: row.has_review === true ? earlierVersion(row.version_label, row.reviewed_version) : null,
      draftMatches: row.draft_matches === true,
      finalEdited: row.final_edited === true,
    },
    events,
    tags: tagsFor(row, null),
  });
}

function fromLegacy(row, events) {
  const reviewed = iso(row.last_reviewed_at);
  return publicRow({
    reviewId: row.review_id,
    updatedAt: row.updated_at,
    textName: row.text_name,
    draftHead: row.draft_head,
    projected: {
      outputType: row.output_type || null,
      textType: row.text_type || null,
      writingFor: row.writing_for || null,
      visibility: row.visibility || null,
      versionLabel: versionNumberOf(row.versions),
      sourceCount: row.source_count,
      wordCount: row.word_count,
      hasReview: Boolean(reviewed),
      lastReviewedAt: reviewed,
      assessmentLabel: reviewed ? assessmentLabelFromAnalysis(row.analysis) : null,
      assessmentVersion: null,
      draftMatches: row.draft_matches_review === true,
      finalEdited: false,
      versions: row.versions,
      draftHash: row.draft_hash,
    },
    events,
    tags: tagsFor(row, null),
  });
}

function fromState(row, state, events) {
  const projected = projectTextList(state, events);
  return publicRow({
    reviewId: row.review_id,
    updatedAt: row.updated_at,
    textName: row.text_name,
    draftHead: projected.draftHead,
    projected,
    events,
    tags: tagsFor(row, state),
  });
}

async function exec(sql, text, params) {
  try {
    return await sql.query(text, params);
  } catch (err) {
    throw asNamedDbError(err);
  }
}

export async function listTextsForAccount(sql, accountId, { includeCost = false } = {}) {
  if (typeof accountId !== "string" || !accountId.trim()) {
    throw new Error("texts list: account is missing");
  }
  const id = accountId.trim();
  const rows = await exec(sql, textsListSql(includeCost), [id]);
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
  const list = Array.isArray(rows) ? rows : [];
  const pending = list.filter(needsFallback);
  const states = new Map();
  if (pending.length) {
    const loaded = await exec(sql, TEXTS_LIST_FALLBACK_SQL, [id, pending.map((row) => row.review_id)]);
    for (const item of Array.isArray(loaded) ? loaded : []) {
      states.set(item.review_id, asObject(item.state));
    }
  }
  return list.map((row) => {
    const rowEvents = byReview.get(row.review_id) || [];
    let item = null;
    if (row.filled_at) item = fromStored(row, rowEvents);
    else if (states.has(row.review_id)) item = fromState(row, states.get(row.review_id), rowEvents);
    else if (hasLegacyShape(row)) item = fromLegacy(row, rowEvents);
    return withCost(item, row, includeCost);
  }).filter(Boolean);
}
