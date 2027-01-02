/**
 * B639. The fields the texts list shows, written when a text is saved.
 * The list then reads these columns and does not open the draft or the review.
 */
import { asNamedDbError } from "./db/client.mjs";
import { cardsFromAnalyseResult, reviewSummaryFromResult } from "./qc/review-summary.mjs";
import { expandSavedState } from "./saved-review-shape.mjs";
import { currentFinality, listStatusForRow, textsEqual, visibleVersions } from "./text-status.mjs";

export const TEXT_NAME_MAX = 80;

export const RENAME_TEXT_SQL = `
update review_state
   set text_name = $3
 where review_id = $1
   and account_id = $2
 returning review_id,
           text_name,
           left(btrim(coalesce(state->>'draftText', '')), 61) as draft_head,
           updated_at
`.trim();

export function normaliseTextName(name) {
  if (typeof name !== "string") return { ok: false, reason: "name_invalid" };
  const trimmed = name.trim();
  if (!trimmed) return { ok: true, name: null };
  if ([...trimmed].length > TEXT_NAME_MAX) return { ok: false, reason: "name_too_long" };
  return { ok: true, name: trimmed };
}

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

/**
 * The screen keeps a stamped B596 summary. Otherwise it grades the cards.
 * A text with no review has no label.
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

export function visibilityLabel(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const id = value.trim().toLowerCase();
  if (id === "complete") return "Complete";
  if (id === "public") return "Public";
  if (id === "both") return "Both";
  return value.trim();
}

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}

function versionNumber(version) {
  if (!version) return null;
  const number = version.versionNumber ?? version.version ?? null;
  if (number == null || number === "") return null;
  const parsed = Number(number);
  return Number.isFinite(parsed) ? parsed : null;
}

function versionLabel(number) {
  return number == null ? null : `v${number}`;
}

export function projectTextList(state, events = []) {
  if (state && typeof state === "object") {
    state = expandSavedState(state);
  }
  const draft = typeof state?.draftText === "string" ? state.draftText : "";
  const draftTrimmed = draft.trim();
  const words = draftTrimmed ? draftTrimmed.split(/\s+/).length : 0;
  const sources = Array.isArray(state?.sources) ? state.sources.length : 0;
  const outputType = trimmed(state?.selectedTypes?.[0]) || null;
  const textType = trimmed(state?.scenario) || null;
  const writingFor = trimmed(state?.authoringOrganisation) || null;
  const reviewedAt = trimmed(state?.lastAnalysedAt) || null;
  const statements = state?.analysisResult?.statements;
  const hasReview = Boolean(reviewedAt) || (Array.isArray(statements) && statements.length > 0);
  const versions = visibleVersions(state?.versions);
  const latestNumber = versionNumber(versions.length ? versions[versions.length - 1] : null);
  const assessed = typeof state?.lastAssessedDraftText === "string" ? state.lastAssessedDraftText : "";
  let reviewed = null;
  if (assessed.trim()) {
    const matches = versions.filter((version) => textsEqual(version?.text, assessed));
    reviewed = matches.length ? matches[matches.length - 1] : null;
  }
  if (!reviewed && hasReview) {
    const carrying = versions.filter((version) => version?.review?.analysisResult);
    reviewed = carrying.length ? carrying[carrying.length - 1] : null;
  }
  const reviewedNumber = versionNumber(reviewed);
  const all = Array.isArray(state?.versions) ? state.versions : [];
  const finality = currentFinality(events);
  const marked = finality?.versionId
    ? all.find((version) => version?.id === finality.versionId)
    : null;
  const assessment = hasReview ? assessmentLabelFromAnalysis(state?.analysisResult) : null;
  const draftMatches = Boolean(reviewedAt) && textsEqual(draft, assessed);
  const status = listStatusForRow({ draftMatchesReview: draftMatches }, events);
  const versionAhead = Boolean(
    assessment
    && latestNumber != null
    && reviewedNumber != null
    && latestNumber > reviewedNumber
  );
  const earlier = status.status === "Draft" && versionAhead;
  return {
    wordCount: words,
    sourceCount: sources,
    outputType,
    textType,
    writingFor,
    visibility: visibilityLabel(state?.versionType),
    draftHead: draftTrimmed.slice(0, 61),
    versionLabel: versionLabel(latestNumber),
    reviewedVersion: versionLabel(reviewedNumber),
    assessmentVersion: earlier ? versionLabel(reviewedNumber) : null,
    draftMatches,
    hasReview,
    lastReviewedAt: reviewedAt,
    finalEdited: Boolean(marked) && !textsEqual(draft, marked.text),
    assessmentLabel: assessment,
  };
}

async function exec(sql, text, params) {
  try {
    return await sql.query(text, params);
  } catch (err) {
    throw asNamedDbError(err);
  }
}

export async function recordTextList(sql, { reviewId, accountId, state, events = [] }) {
  if (typeof accountId !== "string" || !accountId.trim()) return { ok: false, reason: "account_missing" };
  if (typeof reviewId !== "string" || !reviewId.trim()) return { ok: false, reason: "review_missing" };
  const projected = projectTextList(state, events);
  await exec(
    sql,
    `insert into text_list (
       review_id, account_id, word_count, source_count, output_type, text_type,
       writing_for, visibility, draft_head, version_label, reviewed_version,
       draft_matches, has_review, last_reviewed_at, final_edited, assessment_label, filled_at
     ) values (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10, $11,
       $12, $13, $14, $15, $16, now()
     )
     on conflict (review_id) do update set
       account_id = excluded.account_id,
       word_count = excluded.word_count,
       source_count = excluded.source_count,
       output_type = excluded.output_type,
       text_type = excluded.text_type,
       writing_for = excluded.writing_for,
       visibility = excluded.visibility,
       draft_head = excluded.draft_head,
       version_label = excluded.version_label,
       reviewed_version = excluded.reviewed_version,
       draft_matches = excluded.draft_matches,
       has_review = excluded.has_review,
       last_reviewed_at = excluded.last_reviewed_at,
       final_edited = excluded.final_edited,
       assessment_label = excluded.assessment_label,
       filled_at = now()`,
    [
      reviewId,
      accountId.trim(),
      projected.wordCount,
      projected.sourceCount,
      projected.outputType,
      projected.textType,
      projected.writingFor,
      projected.visibility,
      projected.draftHead,
      projected.versionLabel,
      projected.reviewedVersion,
      projected.draftMatches,
      projected.hasReview,
      projected.lastReviewedAt,
      projected.finalEdited,
      projected.assessmentLabel,
    ]
  );
  return { ok: true };
}

export async function renameText(sql, { reviewId, accountId, name }) {
  if (typeof accountId !== "string" || !accountId.trim()) {
    return { ok: false, reason: "not_found" };
  }
  const rows = await exec(sql, RENAME_TEXT_SQL, [reviewId, accountId.trim(), name]);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    reviewId: row.review_id,
    name: typeof row.text_name === "string" && row.text_name.trim() ? row.text_name.trim() : null,
    draftHead: row.draft_head || "",
    updatedAt: row.updated_at ?? null,
  };
}
