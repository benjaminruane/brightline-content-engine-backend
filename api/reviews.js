import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { listAccountReviews } from "../lib/db/accounts.mjs";
import { listTextStatusEventsForAccount } from "../lib/db/text-status-events.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { listStatusForRow } from "../lib/text-status.mjs";


async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!account.accountId) return res.status(200).json({ reviews: [] });

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
  try {
    const reviews = await listAccountReviews(sql, account.accountId);
    let events = [];
    try {
      events = await listTextStatusEventsForAccount(sql, account.accountId);
    } catch (err) {
      console.error("[text-status] the status log was not read", err?.message || err);
    }
    const byReview = new Map();
    for (const event of events) {
      const list = byReview.get(event.reviewId) || [];
      list.push(event);
      byReview.set(event.reviewId, list);
    }
    const withStatus = reviews.map((row) => ({
      ...row,
      ...listStatusForRow(row, byReview.get(row.reviewId) || []),
    }));
    return res.status(200).json({ reviews: withStatus });
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
}

export default withCors(handler, {});
