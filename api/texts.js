import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { emailIsAdmin, rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { validateReviewId } from "../lib/db/review-state.mjs";
import { draftTitle } from "../lib/db/accounts.mjs";
import { listTextsForAccount } from "../lib/texts-list.mjs";
import { backfillAccountTags } from "../lib/text-tags.mjs";
import { normaliseTextName, renameText } from "../lib/text-list-meta.mjs";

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
  if (applyCors(req, res, { methods: "GET,PATCH,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET" && req.method !== "PATCH") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }

  if (req.method === "PATCH") {
    if (!account.accountId) return res.status(401).json({ error: "sign_in_required" });
    const body = readJsonBody(req);
    if (!validateReviewId(body.reviewId)) return res.status(400).json({ error: "invalid_review_id" });
    const name = normaliseTextName(body.name);
    if (!name.ok) return res.status(400).json({ error: name.reason });
    try {
      const renamed = await renameText(sql, {
        reviewId: body.reviewId,
        accountId: account.accountId,
        name: name.name,
      });
      if (!renamed.ok) return res.status(404).json({ error: "not_found" });
      const fallback = draftTitle(renamed.draftHead);
      return res.status(200).json({
        reviewId: renamed.reviewId,
        name: renamed.name,
        title: renamed.name || fallback,
        defaultTitle: fallback,
      });
    } catch (err) {
      if (respondIfDbFailure(res, err)) return;
      throw err;
    }
  }

  if (!account.accountId) return res.status(200).json({ texts: [] });

  try {
    try {
      await backfillAccountTags(sql, account.accountId);
    } catch (err) {
      console.error("[tags] existing investment names were not read", err?.message || err);
    }
    const texts = await listTextsForAccount(sql, account.accountId, {
      includeCost: emailIsAdmin(account.email),
    });
    return res.status(200).json({ texts });
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
}

export default withCors(handler, {});
