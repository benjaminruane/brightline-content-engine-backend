import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { maybeSendFirstReviewAlert } from "../lib/account-alerts.mjs";
import { authMode, emailIsAdmin, rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import {
  MAX_STATE_BYTES,
  deleteReviewState,
  fetchRow,
  loadReviewState,
  saveReviewState,
  validateOwnerKey,
  validateReviewId,
} from "../lib/db/review-state.mjs";
import { stateWithStoredSourceText } from "../lib/persist-source-text.mjs";
import { listTextStatusEvents, deleteTextStatusEventsForReview } from "../lib/db/text-status-events.mjs";
import { prepareIncomingSave, textStatusView } from "../lib/text-status.mjs";
import { recordTextList } from "../lib/text-list-meta.mjs";
import { syncTextTags, tagsFromState } from "../lib/text-tags.mjs";
import { textCostUsd, textCreatedAt } from "../lib/spend/admin-costs.mjs";
import { reviewStateForAccount } from "../lib/spend/browser-spend.mjs";

function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

function readQueryValue(value) {
  if (Array.isArray(value)) return value[0];
  return value;
}

function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return null;
}

function missingStatusTable(err) {
  const code = err?.code || err?.cause?.code;
  const message = String(err?.message || "");
  return code === "42P01" || (/text_status_events/i.test(message) && /does not exist/i.test(message));
}

function headerOwnerKey(req) {
  const raw = req.headers?.["x-owner-key"];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : "";
}

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,POST,DELETE,OPTIONS", headers: ["x-brightline-diag"] })) return;
  res.setHeader("Cache-Control", "private, no-store");
  console.log(
    `[review-state] ${req.method} db=${process.env.DATABASE_URL ? "configured" : "UNSET"}`
  );

  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET" && req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const scopedAccountId = authMode() === "on" ? account.accountId : null;

  const ownerKey = headerOwnerKey(req);
  if (!validateOwnerKey(ownerKey)) {
    return res.status(400).json({ error: "invalid_owner_key" });
  }

  const body = req.method === "POST" ? readJsonBody(req) : {};
  const reviewId =
    req.method === "POST"
      ? body.reviewId
      : readQueryValue(req.query?.reviewId);

  if (!validateReviewId(reviewId)) {
    return res.status(400).json({ error: "invalid_review_id" });
  }

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }

  try {
    if (req.method === "GET") {
      const result = await loadReviewState(sql, { reviewId, ownerKey, accountId: scopedAccountId });
      if (!result) {
        return res.status(200).json({ reviewId, state: null, updatedAt: null });
      }
      if (result.ok === false && result.reason === "not_found") {
        return res.status(404).json({ error: "not_found" });
      }
      if (result.ok === false && result.reason === "owner_mismatch") {
        return res.status(403).json({ error: "owner_mismatch" });
      }
      let events = [];
      try {
        events = await listTextStatusEvents(sql, { reviewId, ownerKey, accountId: scopedAccountId });
      } catch (err) {
        console.error("[text-status] the status log was not read", err?.message || err);
      }
      const payload = {
        reviewId: result.reviewId,
        state: reviewStateForAccount(account, result.state),
        updatedAt: toIso(result.updatedAt),
        textStatus: textStatusView(result.state, events),
      };
      if (emailIsAdmin(account.email)) {
        try {
          const spent = await textCostUsd(sql, scopedAccountId, result.reviewId);
          if (spent !== undefined) payload.adminCostUsd = spent;
        } catch (err) {
          console.error("[spend] the text cost was not read", err?.message || err);
        }
        if (Object.prototype.hasOwnProperty.call(payload, "adminCostUsd")) {
          try {
            const createdAt = await textCreatedAt(sql, result.reviewId);
            if (createdAt) payload.adminTextCreatedAt = createdAt;
          } catch (err) {
            console.error("[spend] the text cost was not read", err?.message || err);
          }
        }
      }
      return res.status(200).json(payload);
    }

    if (req.method === "POST") {
      // B670. One full-state read for the save guard; pass the row into saveReviewState.
      const row = await fetchRow(sql, reviewId);
      if (row) {
        if (scopedAccountId) {
          const storedAccount = row.account_id ?? row.accountId ?? null;
          if (storedAccount && storedAccount !== scopedAccountId) {
            return res.status(404).json({ error: "not_found" });
          }
          if (!storedAccount && (row.owner_key ?? row.ownerKey) !== ownerKey) {
            return res.status(404).json({ error: "not_found" });
          }
        } else if ((row.owner_key ?? row.ownerKey) !== ownerKey) {
          return res.status(403).json({ error: "owner_mismatch" });
        }
      }
      const storedState = row?.state ?? null;
      let events = [];
      if (storedState) {
        try {
          events = await listTextStatusEvents(sql, { reviewId, ownerKey, accountId: scopedAccountId });
        } catch (err) {
          console.error("[text-status] the status log was not read", err?.message || err);
          if (!missingStatusTable(err)) return res.status(500).json({ error: "text_status_unreadable" });
        }
      }
      const prepared = prepareIncomingSave(storedState, await stateWithStoredSourceText(body.state), events);
      if (!prepared.ok) {
        return res.status(409).json({ error: prepared.error, fields: prepared.fields || [] });
      }
      const state = prepared.state;
      const result = await saveReviewState(sql, {
        reviewId,
        ownerKey,
        state,
        accountId: scopedAccountId,
        preserveUpdatedAt: body.preserveUpdatedAt === true,
        existingRow: row,
      });
      if (result.ok === false && result.reason === "too_large") {
        return res.status(413).json({
          error: "state_too_large",
          bytes: result.bytes,
          limit: MAX_STATE_BYTES,
        });
      }
      if (result.ok === false && result.reason === "not_found") {
        return res.status(404).json({ error: "not_found" });
      }
      if (result.ok === false && result.reason === "owner_mismatch") {
        return res.status(403).json({ error: "owner_mismatch" });
      }
      if (result.skipped === true) {
        return res.status(200).json({ reviewId: result.reviewId, skipped: true });
      }
      if (scopedAccountId) {
        try {
          await recordTextList(sql, { reviewId, accountId: scopedAccountId, state, events });
        } catch (err) {
          console.error("[texts] the list row was not stored", err?.message || err);
        }
        try {
          await syncTextTags(sql, {
            reviewId,
            accountId: scopedAccountId,
            tags: tagsFromState(state),
          });
        } catch (err) {
          console.error("[tags] the tags were not stored", err?.message || err);
        }
      }
      // B619. First completed review for this account emails Ben once.
      if (scopedAccountId && result.ok !== false) {
        try {
          await maybeSendFirstReviewAlert(sql, {
            id: scopedAccountId,
            email: account.email ?? null,
            name: account.name ?? null,
            state,
            reviewId,
          });
        } catch (err) {
          console.warn("[review-state] first review alert failed", err?.message || err);
        }
      }
      return res.status(200).json({
        reviewId: result.reviewId,
        updatedAt: toIso(result.updatedAt),
      });
    }

    const result = await deleteReviewState(sql, { reviewId, ownerKey, accountId: scopedAccountId });
    if (result.ok !== false) {
      try {
        await deleteTextStatusEventsForReview(sql, reviewId);
      } catch (err) {
        console.error("[text-status] events for the deleted text were not removed", err?.message || err);
        if (!missingStatusTable(err)) return res.status(500).json({ error: "text_status_failed" });
      }
    }
    if (result.ok === false && result.reason === "not_found") {
      return res.status(404).json({ error: "not_found" });
    }
    if (result.ok === false && result.reason === "owner_mismatch") {
      return res.status(403).json({ error: "owner_mismatch" });
    }
    return res.status(204).end();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
}

export default withCors(handler, {});
