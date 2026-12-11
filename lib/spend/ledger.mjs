import { authMode, emailIsAdmin } from "../auth/require-account.mjs";
import { getSql } from "../db/client.mjs";
import { findAccount } from "../db/accounts.mjs";
import { validateReviewId } from "../db/review-state.mjs";
import { enterRequestSpend, getLlmSpend, hasRequestSpend } from "../observability.js";

export { enterRequestSpend };
import {
  ALLOWANCE_UNREADABLE,
  ALLOWANCE_UNREADABLE_MESSAGE,
  allowanceBlocks,
  money,
  monthStart,
  resetsOnIso,
  resolveAllowanceUsd,
  DEFAULT_RESET_TIME_ZONE,
} from "./allowance.mjs";

/** Local runs with sign-in off. This id is never a real account and never counts against an allowance. */
export const LOCAL_DEVELOPMENT_ACCOUNT_ID = "local-development";

export const MODEL_ROUTES = [
  "adapt",
  "analyse-statements",
  "constructive-feedback",
  "generate",
  "query",
  "query-sources",
  "recheck-statements",
  "revise-actions",
  "rewrite",
  "suggest-revision",
  "suggest-roles",
  "summarize-rewrite-label",
  "summarize-source",
  "summarize-source-usage",
  "synthesize-review",
];

const WRITE_ATTEMPTS = 3;
const WRITE_RETRY_MS = 40;

/** Rows that failed to insert. Counted in the month sum and retried on the next billable call. */
const pendingSpendRows = [];

function headerOf(req, name) {
  const headers = req?.headers || {};
  const raw = headers[name] ?? headers[name.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function requestTimeZone(req) {
  const zone = headerOf(req, "x-timezone") || headerOf(req, "x-time-zone");
  return zone || DEFAULT_RESET_TIME_ZONE;
}

function requestBody(req) {
  const body = req?.body;
  if (body && typeof body === "object") return body;
  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function readReviewId(req) {
  const body = requestBody(req);
  const raw = body.reviewId || req?.query?.reviewId;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return validateReviewId(trimmed) ? trimmed : null;
}

/**
 * Headers and text id for an internal billable call made while a request is
 * still running. The caller's session is forwarded so sign-in still reaches
 * the model. A missing or malformed text id is left off the body.
 */
export function forwardedBillableCall(req) {
  const headers = { "Content-Type": "application/json" };
  const authorization = headerOf(req, "authorization");
  if (authorization) headers.Authorization = authorization;
  const origin = headerOf(req, "origin");
  if (origin) headers.Origin = origin;
  const timeZone = headerOf(req, "x-timezone") || headerOf(req, "x-time-zone");
  if (timeZone) headers["x-timezone"] = timeZone;
  return { headers, reviewId: readReviewId(req) };
}

async function ownedReviewId(db, accountId, reviewId) {
  try {
    const rows = await db.query(
      `select review_id from review_state where review_id = $1 and account_id = $2 limit 1`,
      [reviewId, accountId]
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    return row?.review_id ? reviewId : null;
  } catch (err) {
    console.error("[spend] the text was not confirmed", err?.message || err);
    return null;
  }
}

function pendingForAccount(accountId, sinceIso) {
  const since = Date.parse(sinceIso);
  let total = 0;
  for (const row of pendingSpendRows) {
    if (row.accountId !== accountId) continue;
    if (Number.isFinite(since) && Date.parse(row.createdAt) < since) continue;
    total = money(total + row.costUsd);
  }
  return total;
}

function pendingForReview(accountId, reviewId) {
  let total = 0;
  for (const row of pendingSpendRows) {
    if (row.accountId !== accountId) continue;
    if (row.reviewId !== reviewId) continue;
    total = money(total + row.costUsd);
  }
  return total;
}

export function pendingSpendSnapshot() {
  return pendingSpendRows.map((row) => ({ ...row }));
}

export function clearPendingSpendForTests() {
  pendingSpendRows.length = 0;
}

async function insertSpendRow(db, row) {
  if (row.accountId === LOCAL_DEVELOPMENT_ACCOUNT_ID) {
    await db.query(
      `insert into accounts (id, email, name)
       values ($1, $2, $3)
       on conflict (id) do nothing`,
      [LOCAL_DEVELOPMENT_ACCOUNT_ID, "local-development@localhost", "Local development"]
    );
  }
  await db.query(
    `insert into spend_events (account_id, route, review_id, cost_usd, models)
     values ($1, $2, $3, $4, $5)`,
    [row.accountId, row.route, row.reviewId, money(row.costUsd), row.models || null]
  );
}

async function writeSpendRow(db, row) {
  let lastErr = null;
  for (let attempt = 1; attempt <= WRITE_ATTEMPTS; attempt += 1) {
    try {
      await insertSpendRow(db, row);
      return true;
    } catch (err) {
      lastErr = err;
      if (attempt < WRITE_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, WRITE_RETRY_MS * attempt));
      }
    }
  }
  console.error("[spend] the row was not written", row.route, lastErr?.message || lastErr);
  pendingSpendRows.push({
    accountId: row.accountId,
    route: row.route,
    reviewId: row.reviewId,
    costUsd: money(row.costUsd),
    models: row.models || null,
    createdAt: new Date().toISOString(),
  });
  return false;
}

async function flushPendingSpend(db) {
  if (!pendingSpendRows.length) return;
  const waiting = pendingSpendRows.splice(0, pendingSpendRows.length);
  for (const row of waiting) {
    const ok = await writeSpendRow(db, row);
    if (!ok) {
      // writeSpendRow already re-queued the row on failure
    }
  }
}

export async function spentThisMonthUsd(sql, accountId, now = new Date()) {
  if (!accountId) return 0;
  const start = monthStart(now);
  const rows = await sql.query(
    `select coalesce(sum(cost_usd), 0) as spent
       from spend_events
      where account_id = $1 and created_at >= $2`,
    [accountId, start]
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  return money(money(row?.spent) + pendingForAccount(accountId, start));
}

/**
 * Check the month before any model call.
 * Returns false after writing the refusal. A check that cannot be read blocks
 * a person with an allowance; admins and auth-off still proceed.
 */
export async function beginBillableRequest(res, account, req = null) {
  if (account?.accountId === LOCAL_DEVELOPMENT_ACCOUNT_ID) return true;
  const on = authMode() === "on";
  const admin = emailIsAdmin(account?.email);
  if (on && !admin && account?.accountId) {
    try {
      const sql = getSql();
      await flushPendingSpend(sql);
      const row = await findAccount(sql, account.accountId);
      const allowance = resolveAllowanceUsd(row?.monthly_allowance_usd, process.env.ALLOWANCE_USD_PER_MONTH);
      const spent = await spentThisMonthUsd(sql, account.accountId);
      if (allowanceBlocks({ spent, allowance, isAdmin: false, authOn: true })) {
        res.status(429).json({
          error: "allowance_reached",
          resetsOn: resetsOnIso(new Date(), requestTimeZone(req)),
        });
        return false;
      }
    } catch (err) {
      console.error("[spend] allowance was not checked", err?.message || err);
      res.status(503).json({
        error: ALLOWANCE_UNREADABLE,
        message: ALLOWANCE_UNREADABLE_MESSAGE,
      });
      return false;
    }
  } else if (on && account?.accountId) {
    try {
      await flushPendingSpend(getSql());
    } catch (err) {
      console.error("[spend] pending rows were not flushed", err?.message || err);
    }
  }
  return true;
}

/** One row for this request. Retries, then keeps a pending row that still counts. */
export async function endBillableRequest({ sql, account, route, req, authOn, spend } = {}) {
  const recorded = spend && typeof spend === "object"
    ? spend
    : hasRequestSpend()
      ? getLlmSpend()
      : null;
  if (!recorded) return;
  if (!(Number(recorded.calls) > 0) && !hasRequestSpend()) return;
  const on = typeof authOn === "boolean" ? authOn : authMode() === "on";
  const accountId = on && account?.accountId ? account.accountId : !on ? LOCAL_DEVELOPMENT_ACCOUNT_ID : null;
  const reviewId = readReviewId(req);
  const models = Object.keys(recorded.byModel || {}).sort().join(",");
  try {
    const db = sql || getSql();
    await flushPendingSpend(db);
    let storedReviewId = null;
    if (reviewId && on && accountId && accountId !== LOCAL_DEVELOPMENT_ACCOUNT_ID) {
      storedReviewId = await ownedReviewId(db, accountId, reviewId);
    }
    await writeSpendRow(db, {
      accountId,
      route,
      reviewId: storedReviewId,
      costUsd: money(recorded.costUsd),
      models: models || null,
    });
  } catch (err) {
    console.error("[spend] the row was not written", route, err?.message || err);
    pendingSpendRows.push({
      accountId,
      route,
      reviewId: reviewId && on && accountId && accountId !== LOCAL_DEVELOPMENT_ACCOUNT_ID ? reviewId : null,
      costUsd: money(recorded.costUsd),
      models: models || null,
      createdAt: new Date().toISOString(),
    });
  }
}

/** Pending rows for one text, used when the live sum is still catching up. */
export function pendingTextCostUsd(accountId, reviewId) {
  if (!accountId || !reviewId) return 0;
  return pendingForReview(accountId, reviewId);
}
