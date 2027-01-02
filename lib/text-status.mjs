/**
 * B620. One status for a text, derived from an append-only event log
 * plus the version the review is attached to. The log is the record.
 * A new version is not created here.
 */

import { asAtFromState, frozenAsAt, tagsFromState } from "./text-tags.mjs";
import { checkedByYouFromState, checkedByYouSentence } from "./qc/checked-by-you.mjs";
import { expandSavedState } from "./saved-review-shape.mjs";

export const DERIVED_COUNTS_MISSING = "derived_counts_missing";
export const DERIVED_COUNTS_MISSING_MESSAGE = "Mark as final needs the derived red and checked counts.";

export const STATUS_DRAFT = "Draft";
export const STATUS_REVIEWED = "Reviewed";
export const STATUS_FINAL = "Final";

export const CODE_REVIEWED_CLEAR = "reviewed_clear";
export const CODE_REVIEWED_RED = "reviewed_red";
export const CODE_EDITED_SINCE = "edited_since";
export const CODE_NOT_REVIEWED = "not_reviewed";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const SOURCE_FIELDS = [
  "id",
  "name",
  "mimeType",
  "type",
  "text",
  "savedExtraction",
  "furnitureLineIndexes",
  "publicationState",
  "publicationStateSource",
  "role",
  "description",
  "spreadsheet",
];

export function textsEqual(a, b) {
  return String(a ?? "").trim() === String(b ?? "").trim();
}

function historyLabel(version) {
  return typeof version?.meta?.actionLabel === "string" ? version.meta.actionLabel.trim() : "";
}

function isHiddenHistoryEntry(version, previous) {
  const label = historyLabel(version);
  if (label.startsWith("Snapshot before loading")) return true;
  if (label === "Submitted for Review" && previous && textsEqual(previous.text, version.text)) return true;
  return false;
}

export function visibleVersions(versions) {
  const list = (Array.isArray(versions) ? versions : []).slice().sort((a, b) => {
    const na = a?.versionNumber ?? a?.version ?? 0;
    const nb = b?.versionNumber ?? b?.version ?? 0;
    return na - nb;
  });
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    if (isHiddenHistoryEntry(list[i], i > 0 ? list[i - 1] : null)) continue;
    out.push(list[i]);
  }
  return out;
}

function versionOf(state, versionId) {
  const rows = visibleVersions(state?.versions);
  if (versionId) return rows.find((row) => row?.id === versionId) || null;
  return rows.length ? rows[rows.length - 1] : null;
}

export function derivedCountsOf(derived) {
  if (!derived || typeof derived !== "object") {
    return { ok: false, error: DERIVED_COUNTS_MISSING, message: DERIVED_COUNTS_MISSING_MESSAGE };
  }
  if (!Number.isInteger(derived.redCount) || derived.redCount < 0) {
    return { ok: false, error: DERIVED_COUNTS_MISSING, message: DERIVED_COUNTS_MISSING_MESSAGE };
  }
  if (!Number.isInteger(derived.checkedCount) || derived.checkedCount < 0) {
    return { ok: false, error: DERIVED_COUNTS_MISSING, message: DERIVED_COUNTS_MISSING_MESSAGE };
  }
  return { ok: true, redCount: derived.redCount, checkedCount: derived.checkedCount };
}

function hasReview(version) {
  return Boolean(version?.review && typeof version.review === "object" && version.review.analysisResult);
}

function readableState(state) {
  if (!state || typeof state !== "object") return state;
  try {
    return expandSavedState(state);
  } catch (err) {
    console.error("[review-state] saved Review records were not expanded", err?.message || err);
    throw err;
  }
}

export function reviewCondition(state, versionId, derived = null) {
  state = readableState(state);
  const version = versionOf(state, versionId);
  if (!version) {
    const error = new Error("version is missing");
    error.code = "version_missing";
    throw error;
  }
  const rows = visibleVersions(state?.versions);
  const reviewed = hasReview(version);
  const earlierReviewed = rows.some((row) => row?.id !== version.id && hasReview(row));
  const draft = typeof state?.draftText === "string" ? state.draftText : version.text;
  const draftDiffers = !textsEqual(draft, version.text);
  let code = CODE_NOT_REVIEWED;
  let redCount = 0;
  let checkedCount = 0;
  if (!reviewed && !earlierReviewed) {
    code = CODE_NOT_REVIEWED;
  } else if (draftDiffers || !reviewed) {
    code = CODE_EDITED_SINCE;
  } else {
    const counts = derivedCountsOf(derived);
    if (!counts.ok) {
      const error = new Error(counts.message);
      error.code = counts.error;
      throw error;
    }
    redCount = counts.redCount;
    checkedCount = counts.checkedCount;
    code = redCount > 0 ? CODE_REVIEWED_RED : CODE_REVIEWED_CLEAR;
  }
  return {
    code,
    redCount,
    checkedByYou: checkedCount,
    versionId: version.id,
    versionNumber: version.versionNumber ?? version.version ?? null,
    sentence: conditionSentence({ code, redCount, checkedByYou: checkedCount }),
  };
}

export function conditionSentence(condition) {
  const code = condition?.code;
  const checked = checkedByYouSentence(condition?.checkedByYou);
  if (code === CODE_REVIEWED_CLEAR) {
    return checked ? `Reviewed. No red cards open. ${checked}` : "Reviewed. No red cards open.";
  }
  if (code === CODE_REVIEWED_RED) {
    const count = Number(condition.redCount) || 0;
    const noun = count === 1 ? "card" : "cards";
    const red = `Reviewed. ${count} red ${noun} open.`;
    return checked ? `${red} ${checked}` : red;
  }
  if (code === CODE_EDITED_SINCE) return "Edited since its last review.";
  if (code === CODE_NOT_REVIEWED) return "Not reviewed.";
  throw new Error("review condition is missing");
}

export function finalBadge(condition) {
  const code = condition?.code;
  if (code === CODE_REVIEWED_CLEAR) return "Final";
  if (code === CODE_REVIEWED_RED) {
    const count = Number(condition.redCount) || 0;
    const noun = count === 1 ? "card" : "cards";
    return `Final, ${count} red ${noun} open`;
  }
  if (code === CODE_EDITED_SINCE) return "Final, edited since its last review";
  if (code === CODE_NOT_REVIEWED) return "Final, not reviewed";
  throw new Error("review condition is missing");
}

function orderedEvents(events) {
  return (Array.isArray(events) ? events : []).slice().sort((a, b) => (a?.id || 0) - (b?.id || 0));
}

export function currentFinality(events) {
  let finality = null;
  for (const event of orderedEvents(events)) {
    if (event?.action === "mark_final") {
      finality = {
        versionId: event.versionId,
        reviewCode: event.reviewCode,
        redCount: event.redCount,
        markedAt: event.createdAt,
        eventId: event.id,
      };
    } else if (event?.action === "reopen") {
      finality = null;
    }
  }
  return finality;
}

export function statusOf(state, events) {
  state = readableState(state);
  if (currentFinality(events)) return STATUS_FINAL;
  const rows = visibleVersions(state?.versions);
  const latest = rows.length ? rows[rows.length - 1] : null;
  const draft = typeof state?.draftText === "string" ? state.draftText : (latest?.text || "");
  if (latest && hasReview(latest) && textsEqual(draft, latest.text)) return STATUS_REVIEWED;
  if (!latest && state?.analysisResult && textsEqual(draft, state?.lastAssessedDraftText)) return STATUS_REVIEWED;
  return STATUS_DRAFT;
}

export function textStatusView(state, events) {
  state = readableState(state);
  const finality = currentFinality(events);
  const status = statusOf(state, events);
  const badge = finality
    ? finalBadge({ code: finality.reviewCode, redCount: finality.redCount })
    : "";
  return {
    status,
    badge,
    final: status === STATUS_FINAL,
    versionId: finality?.versionId || null,
    markedAt: finality?.markedAt || null,
    events: orderedEvents(events).map(publicEvent),
  };
}

function publicEvent(event) {
  return {
    id: event.id,
    action: event.action,
    versionId: event.versionId,
    actorId: event.actorId,
    createdAt: event.createdAt,
    reviewCode: event.reviewCode,
    redCount: event.redCount ?? null,
    newReviewId: event.newReviewId || null,
    versionNumber: event.versionNumber ?? null,
    sentence: event.sentence || "",
  };
}

export function appendStatusEvent(events, event) {
  const prior = orderedEvents(events).map((row) => ({ ...row }));
  const id = prior.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
  const next = { id, ...event };
  return { prior, event: next, events: [...prior, next] };
}

export function planMark(state, events, versionId, derived = null) {
  if (currentFinality(events)) return { ok: false, error: "already_final" };
  const version = versionOf(state, versionId);
  if (!version) {
    const error = new Error("version is missing");
    error.code = "version_missing";
    throw error;
  }
  const rows = visibleVersions(state?.versions);
  const reviewed = hasReview(version);
  const earlierReviewed = rows.some((row) => row?.id !== version.id && hasReview(row));
  const draft = typeof state?.draftText === "string" ? state.draftText : version.text;
  if (!reviewed && !earlierReviewed) return { ok: false, error: CODE_NOT_REVIEWED };
  if (!textsEqual(draft, version.text) || !reviewed) return { ok: false, error: CODE_EDITED_SINCE };
  const counts = derivedCountsOf(derived);
  if (!counts.ok) return counts;
  const condition = reviewCondition(state, versionId, counts);
  if (condition.code !== CODE_REVIEWED_CLEAR && condition.code !== CODE_REVIEWED_RED) {
    return { ok: false, error: condition.code };
  }
  return {
    ok: true,
    event: {
      action: "mark_final",
      versionId: condition.versionId,
      versionNumber: condition.versionNumber,
      reviewCode: condition.code,
      redCount: condition.redCount,
      sentence: condition.sentence,
      newReviewId: null,
    },
  };
}

export function planReopen(state, events) {
  const finality = currentFinality(events);
  if (!finality) return { ok: false, error: "not_final" };
  const version = versionOf(state, finality.versionId);
  return {
    ok: true,
    event: {
      action: "reopen",
      versionId: finality.versionId,
      versionNumber: version?.versionNumber ?? version?.version ?? null,
      reviewCode: finality.reviewCode,
      redCount: finality.redCount,
      sentence: conditionSentence({ code: finality.reviewCode, redCount: finality.redCount }),
      newReviewId: null,
    },
    versionCount: Array.isArray(state?.versions) ? state.versions.length : 0,
  };
}

const ORIGIN_TITLE_MAX = 60;

function stripEndPunctuation(value) {
  return String(value || "").replace(/(?:\.{3}|[.!?…])+$/u, "").trim();
}

export function originTitle(text) {
  let value = stripEndPunctuation(typeof text === "string" ? text.trim() : "");
  if (!value) return "Untitled text";
  if (value.length <= ORIGIN_TITLE_MAX) return value;
  const head = value.slice(0, ORIGIN_TITLE_MAX);
  const next = value.charAt(ORIGIN_TITLE_MAX);
  let cut = /\s/.test(next) ? head.trimEnd() : head;
  if (!/\s/.test(next)) {
    const space = head.lastIndexOf(" ");
    if (space > 0) cut = head.slice(0, space);
  }
  cut = stripEndPunctuation(cut);
  if (!cut) return "Untitled text";
  return `${cut}...`;
}

export function originHistoryLine(text, versionNumber, markedAt) {
  const day = formatStatusDay(markedAt, { utc: true });
  if (!day) throw new Error("origin mark date is missing");
  if (versionNumber == null || versionNumber === "") throw new Error("origin version is missing");
  return `Copied from the final text "${originTitle(text)}" (version ${versionNumber}, marked final ${day})`;
}

export function copyStoredSources(sources) {
  const list = Array.isArray(sources) ? sources : [];
  const copied = list.map((source) => {
    const out = {};
    if (!source || typeof source !== "object") return out;
    for (const key of SOURCE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
    }
    return out;
  });
  const missingText = copied.length > 0 && copied.some((source) => !(typeof source.text === "string" && source.text.trim()));
  return {
    sources: copied,
    sourceNotice: missingText ? "Add your sources again to review this text." : "",
  };
}

export function buildNewText(state, finality, { newReviewId, createdAt, originReviewId }) {
  const version = versionOf(state, finality.versionId);
  if (!version) {
    const error = new Error("version is missing");
    error.code = "version_missing";
    throw error;
  }
  const text = typeof version.text === "string" ? version.text : "";
  const title = originTitle(text);
  const versionNumber = version.versionNumber ?? version.version ?? null;
  const markedAt = finality.markedAt;
  const { sources, sourceNotice } = copyStoredSources(state?.sources);
  const versionId = `v_${newReviewId}`;
  const origin = {
    reviewId: originReviewId,
    versionId: version.id,
    versionNumber,
    title,
    markedAt,
  };
  return {
    draftText: text,
    sources,
    sourceNotice,
    origin,
    scenario: state?.scenario ?? null,
    selectedTypes: Array.isArray(state?.selectedTypes) ? state.selectedTypes : [],
    versionType: state?.versionType ?? null,
    maxWords: state?.maxWords ?? null,
    authoringOrganisation: state?.authoringOrganisation ?? null,
    methodologyNote: typeof state?.methodologyNote === "string" ? state.methodologyNote : "",
    qcSessionMeta: state?.qcSessionMeta && typeof state.qcSessionMeta === "object" ? state.qcSessionMeta : null,
    dealStatus: typeof state?.dealStatus === "string" ? state.dealStatus : null,
    documentSubject: tagsFromState(state).investments[0] || "",
    textTags: tagsFromState(state),
    asAt: asAtFromState(state),
    settingsChosen: true,
    versions: [
      {
        id: versionId,
        versionNumber: 1,
        version: 1,
        text,
        createdAt,
        meta: {
          actionLabel: originHistoryLine(text, versionNumber, markedAt),
          origin,
        },
      },
    ],
    selectedVersionId: versionId,
    analysisResult: null,
    statementRows: [],
    lastAnalysedAt: null,
    lastAssessedDraftText: null,
    analysisStatus: null,
  };
}

export function planUseAsNew(state, events, { newReviewId, createdAt, originReviewId }) {
  const finality = currentFinality(events);
  if (!finality) return { ok: false, error: "not_final" };
  const before = JSON.stringify(state);
  const created = buildNewText(state, finality, { newReviewId, createdAt, originReviewId });
  if (JSON.stringify(state) !== before) {
    throw new Error("use as a new text changed the original");
  }
  const version = versionOf(state, finality.versionId);
  return {
    ok: true,
    event: {
      action: "use_as_new_text",
      versionId: finality.versionId,
      versionNumber: version?.versionNumber ?? version?.version ?? null,
      reviewCode: finality.reviewCode,
      redCount: finality.redCount,
      sentence: conditionSentence({ code: finality.reviewCode, redCount: finality.redCount }),
      newReviewId,
    },
    created,
    original: state,
  };
}

function sourceRecord(source) {
  if (!source || typeof source !== "object") return {};
  const out = {};
  for (const key of SOURCE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
  }
  return out;
}

function sourcesLockedEqual(stored, incoming) {
  const left = (Array.isArray(stored) ? stored : []).map(sourceRecord);
  const right = (Array.isArray(incoming) ? incoming : []).map(sourceRecord);
  return stable(left) === stable(right);
}

function stable(value) {
  if (value === undefined) return "null";
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys(value[key]);
    return out;
  }
  return value;
}

export function guardFinalSave(storedState, incomingState, events) {
  const finality = currentFinality(events);
  if (!finality) return { ok: true };
  const stored = storedState && typeof storedState === "object" ? readableState(storedState) : {};
  const incoming = incomingState && typeof incomingState === "object" ? readableState(incomingState) : {};
  const fields = [];
  if (!textsEqual(stored.draftText, incoming.draftText)) fields.push("draft");
  if (!sourcesLockedEqual(stored.sources, incoming.sources)) fields.push("sources");
  if (String(stored.dealStatus || "") !== String(incoming.dealStatus || "")) fields.push("transaction_status");
  if (stable(stored.appliedDecisions) !== stable(incoming.appliedDecisions)) fields.push("decisions");
  if (stable(stored.analysisResult) !== stable(incoming.analysisResult)) fields.push("review");
  if (stable(stored.statementRows) !== stable(incoming.statementRows)) fields.push("cards");
  if (stable(checkedByYouFromState(stored)) !== stable(checkedByYouFromState(incoming))) fields.push("checked_by_you");
  const storedVersions = Array.isArray(stored.versions) ? stored.versions : [];
  const incomingVersions = Array.isArray(incoming.versions) ? incoming.versions : [];
  if (storedVersions.length !== incomingVersions.length) {
    fields.push("versions");
  } else {
    for (let i = 0; i < storedVersions.length; i += 1) {
      if (storedVersions[i]?.id !== incomingVersions[i]?.id) fields.push("versions");
      if (!textsEqual(storedVersions[i]?.text, incomingVersions[i]?.text)) fields.push("version_text");
      if (stable(storedVersions[i]?.review) !== stable(incomingVersions[i]?.review)) fields.push("version_review");
    }
  }
  if (fields.length) return { ok: false, error: "final_locked", fields };
  return { ok: true };
}

/**
 * B674. A save that omits pastFinalReport.spans after spans were stored is refused.
 * An explicit empty array clears them.
 */
export function guardPastFinalSpansSave(storedState, incomingState) {
  const storedReport = storedState?.pastFinalReport;
  if (!storedReport || typeof storedReport !== "object") return { ok: true };
  if (!Object.prototype.hasOwnProperty.call(storedReport, "spans")) return { ok: true };
  const incomingReport = incomingState?.pastFinalReport;
  if (!incomingReport || typeof incomingReport !== "object"
    || !Object.prototype.hasOwnProperty.call(incomingReport, "spans")) {
    console.error("[past-finals] save omitted pastFinalReport.spans after spans were stored");
    return { ok: false, error: "spans_omitted" };
  }
  return { ok: true };
}

export function prepareIncomingSave(storedState, incomingState, events) {
  const stored = storedState && typeof storedState === "object" ? storedState : null;
  const incoming = incomingState && typeof incomingState === "object" ? { ...incomingState } : {};
  if (currentFinality(events)) incoming.asAt = frozenAsAt(stored, incoming);
  if (stored?.origin) {
    if (incoming.origin && stable(incoming.origin) !== stable(stored.origin)) {
      return { ok: false, error: "origin_mismatch" };
    }
    incoming.origin = stored.origin;
  }
  const spansGuard = guardPastFinalSpansSave(stored, incoming);
  if (!spansGuard.ok) return spansGuard;
  const guard = guardFinalSave(stored, incoming, events);
  if (!guard.ok) return guard;
  return { ok: true, state: incoming };
}

function clockParts(iso, utc) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    day: utc ? date.getUTCDate() : date.getDate(),
    month: utc ? date.getUTCMonth() : date.getMonth(),
    year: utc ? date.getUTCFullYear() : date.getFullYear(),
    hours: utc ? date.getUTCHours() : date.getHours(),
    minutes: utc ? date.getUTCMinutes() : date.getMinutes(),
  };
}

export function formatStatusWhen(iso, { utc = false } = {}) {
  const parts = clockParts(iso, utc);
  if (!parts) return "";
  const hh = String(parts.hours).padStart(2, "0");
  const mm = String(parts.minutes).padStart(2, "0");
  return `${parts.day} ${MONTHS[parts.month]} ${parts.year}, ${hh}:${mm}`;
}

export function formatStatusDay(iso, { utc = false } = {}) {
  const parts = clockParts(iso, utc);
  if (!parts) return "";
  return `${parts.day} ${MONTHS[parts.month]} ${parts.year}`;
}

export function versionEventLines(versionId, events, formatWhen = (iso) => formatStatusWhen(iso)) {
  const lines = [];
  for (const event of orderedEvents(events)) {
    if (event?.versionId !== versionId) continue;
    const when = formatWhen(event.createdAt);
    if (!when) continue;
    if (event.action === "mark_final") lines.push(`Marked final, ${when}`);
    else if (event.action === "reopen") lines.push(`Reopened, ${when}`);
    else if (event.action === "use_as_new_text") lines.push(`Used as a new text, ${when}`);
  }
  return lines;
}

export function finalUntilMarker(versionId, events, formatDay = (iso) => formatStatusDay(iso)) {
  const finality = currentFinality(events);
  if (finality && finality.versionId === versionId) return "";
  let mark = null;
  let until = "";
  for (const event of orderedEvents(events)) {
    if (event?.action === "mark_final" && event.versionId === versionId) mark = event;
    if (event?.action === "reopen" && mark && mark.versionId === versionId) {
      until = event.createdAt;
      mark = null;
    }
  }
  if (!until) return "";
  const day = formatDay(until);
  return day ? `Final until ${day}` : "";
}

export function finalExportLine(badge, markedAt, formatDay = (iso) => formatStatusDay(iso)) {
  const label = typeof badge === "string" ? badge.trim() : "";
  if (!label) return "";
  const day = formatDay(markedAt);
  return day ? `${label}, ${day}` : label;
}

export function listStatusForRow(row, events) {
  const finality = currentFinality(events);
  if (finality) {
    const badge = finalBadge({ code: finality.reviewCode, redCount: finality.redCount });
    return { status: STATUS_FINAL, finalBadge: badge };
  }
  if (row?.draftMatchesReview === true) return { status: STATUS_REVIEWED, finalBadge: "" };
  return { status: STATUS_DRAFT, finalBadge: "" };
}
