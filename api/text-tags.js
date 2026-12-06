import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { saveReviewState, validateReviewId } from "../lib/db/review-state.mjs";
import {
  backfillAccountTags,
  checkTagLists,
  firstInvestmentName,
  listAccountNames,
  syncTextTags,
  withFirstInvestment,
} from "../lib/text-tags.mjs";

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

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,PUT,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET" && req.method !== "PUT") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!account.accountId) return res.status(401).json({ error: "sign_in_required" });

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }

  try {
    await backfillAccountTags(sql, account.accountId);
  } catch (err) {
    console.error("[tags] existing investment names were not read", err?.message || err);
    if (req.method === "GET") {
      if (respondIfDbFailure(res, err)) return;
      return res.status(500).json({ error: "tags_unreadable" });
    }
  }

  if (req.method === "GET") {
    try {
      const names = await listAccountNames(sql, account.accountId);
      return res.status(200).json({ names });
    } catch (err) {
      if (respondIfDbFailure(res, err)) return;
      console.error("[tags] the name list was not read", err?.message || err);
      return res.status(500).json({ error: "tags_unreadable" });
    }
  }

  const body = readJsonBody(req);
  if (!validateReviewId(body.reviewId)) return res.status(400).json({ error: "invalid_review_id" });
  const checked = checkTagLists(body);
  if (!checked.ok) return res.status(400).json({ error: checked.reason });

  let loaded;
  try {
    loaded = await sql.query(
      `select owner_key, state from review_state where review_id = $1 and account_id = $2`,
      [body.reviewId, account.accountId]
    );
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
  const row = Array.isArray(loaded) ? loaded[0] : null;
  if (!row) return res.status(404).json({ error: "not_found" });
  const stored = row.state && typeof row.state === "object" ? row.state : {};
  const state = withFirstInvestment({ ...stored, textTags: checked.tags });
  if (firstInvestmentName(state.textTags) !== state.documentSubject) {
    console.error("[tags] the first investment was not stored as the subject");
    return res.status(500).json({ error: "tags_not_stored" });
  }

  try {
    const saved = await saveReviewState(sql, {
      reviewId: body.reviewId,
      ownerKey: row.owner_key,
      state,
      accountId: account.accountId,
      preserveUpdatedAt: true,
      existingRow: row,
    });
    if (saved?.ok === false) return res.status(404).json({ error: saved.reason || "not_found" });
    const synced = await syncTextTags(sql, {
      reviewId: body.reviewId,
      accountId: account.accountId,
      tags: checked.tags,
    });
    if (!synced.ok) return res.status(400).json({ error: synced.reason });
    const names = await listAccountNames(sql, account.accountId);
    return res.status(200).json({
      reviewId: body.reviewId,
      tags: synced.tags,
      names,
    });
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    console.error("[tags] the tags were not stored", err?.message || err);
    return res.status(500).json({ error: "tags_not_stored" });
  }
}

export default withCors(handler, {});
