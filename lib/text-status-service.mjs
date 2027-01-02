import { randomBytes } from "node:crypto";
import { loadReviewState, saveReviewState } from "./db/review-state.mjs";
import { insertTextStatusEvent, listTextStatusEvents } from "./db/text-status-events.mjs";
import {
  appendStatusEvent,
  planMark,
  planReopen,
  planUseAsNew,
  textStatusView,
} from "./text-status.mjs";
import { syncTextTags, tagsFromState } from "./text-tags.mjs";

export function newTextReviewId() {
  return `nt${randomBytes(16).toString("hex")}`;
}

async function readOwned(sql, { reviewId, ownerKey, accountId }) {
  const loaded = await loadReviewState(sql, { reviewId, ownerKey, accountId });
  if (!loaded) return { ok: false, error: "not_found" };
  if (loaded.ok === false) return { ok: false, error: loaded.reason || "not_found" };
  const events = await listTextStatusEvents(sql, { reviewId, accountId, ownerKey });
  return { ok: true, state: loaded.state, events };
}

async function writeEvent(sql, { reviewId, ownerKey, accountId, actorId, event, createdAt, prior }) {
  const saved = await insertTextStatusEvent(sql, {
    ...event,
    reviewId,
    ownerKey,
    accountId: accountId || ownerKey,
    actorId,
    createdAt,
  });
  const appended = appendStatusEvent(prior, saved);
  for (let i = 0; i < prior.length; i += 1) {
    if (JSON.stringify(appended.prior[i]) !== JSON.stringify(prior[i])) {
      throw new Error("a status event was edited");
    }
  }
  return appended.events;
}

export async function readTextStatus(sql, { reviewId, ownerKey, accountId }) {
  const owned = await readOwned(sql, { reviewId, ownerKey, accountId });
  if (!owned.ok) return owned;
  return { ok: true, textStatus: textStatusView(owned.state, owned.events), state: owned.state };
}

export async function markTextFinal(sql, { reviewId, ownerKey, accountId, actorId, versionId, createdAt, redCount, checkedCount }) {
  const owned = await readOwned(sql, { reviewId, ownerKey, accountId });
  if (!owned.ok) return owned;
  let plan;
  try {
    plan = planMark(owned.state, owned.events, versionId, { redCount, checkedCount });
  } catch (err) {
    return { ok: false, error: err?.code || "version_missing", message: err?.message };
  }
  if (!plan.ok) return plan;
  const events = await writeEvent(sql, {
    reviewId,
    ownerKey,
    accountId,
    actorId,
    event: plan.event,
    createdAt,
    prior: owned.events,
  });
  return { ok: true, textStatus: textStatusView(owned.state, events), state: owned.state };
}

export async function reopenText(sql, { reviewId, ownerKey, accountId, actorId, createdAt }) {
  const owned = await readOwned(sql, { reviewId, ownerKey, accountId });
  if (!owned.ok) return owned;
  const plan = planReopen(owned.state, owned.events);
  if (!plan.ok) return plan;
  const beforeCount = Array.isArray(owned.state?.versions) ? owned.state.versions.length : 0;
  const events = await writeEvent(sql, {
    reviewId,
    ownerKey,
    accountId,
    actorId,
    event: plan.event,
    createdAt,
    prior: owned.events,
  });
  const afterCount = Array.isArray(owned.state?.versions) ? owned.state.versions.length : 0;
  if (afterCount !== beforeCount) throw new Error("reopen created a version");
  return { ok: true, textStatus: textStatusView(owned.state, events), state: owned.state };
}

export async function useTextAsNew(sql, { reviewId, ownerKey, accountId, actorId, createdAt }) {
  const owned = await readOwned(sql, { reviewId, ownerKey, accountId });
  if (!owned.ok) return owned;
  const newReviewId = newTextReviewId();
  const originalJson = JSON.stringify(owned.state);
  let plan;
  try {
    plan = planUseAsNew(owned.state, owned.events, {
      newReviewId,
      createdAt,
      originReviewId: reviewId,
    });
  } catch (err) {
    return { ok: false, error: err?.code || "version_missing" };
  }
  if (!plan.ok) return plan;
  if (JSON.stringify(owned.state) !== originalJson) {
    return { ok: false, error: "original_changed" };
  }
  const saved = await saveReviewState(sql, {
    reviewId: newReviewId,
    ownerKey,
    state: plan.created,
    accountId,
  });
  if (saved?.ok === false) return { ok: false, error: saved.reason || "not_saved" };
  if (accountId) {
    try {
      await syncTextTags(sql, {
        reviewId: newReviewId,
        accountId,
        tags: tagsFromState(plan.created),
      });
    } catch (err) {
      console.error("[tags] the copied tags were not stored", err?.message || err);
    }
  }
  const events = await writeEvent(sql, {
    reviewId,
    ownerKey,
    accountId,
    actorId,
    event: plan.event,
    createdAt,
    prior: owned.events,
  });
  return {
    ok: true,
    reviewId: newReviewId,
    state: plan.created,
    textStatus: textStatusView(plan.created, []),
    original: {
      textStatus: textStatusView(owned.state, events),
      state: owned.state,
    },
  };
}
