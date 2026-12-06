import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { loadTextExcerpt } from "../lib/text-excerpt.mjs";

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!account.accountId) return res.status(401).json({ error: "sign_in_required" });

  const reviewId = typeof req.query?.reviewId === "string" ? req.query.reviewId : "";
  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
  try {
    const result = await loadTextExcerpt(sql, { reviewId, accountId: account.accountId });
    if (!result.ok) {
      if (result.reason === "invalid_review_id") return res.status(400).json({ error: "invalid_review_id" });
      if (result.reason === "sign_in_required") return res.status(401).json({ error: "sign_in_required" });
      return res.status(404).json({ error: "not_found" });
    }
    return res.status(200).json({ reviewId: result.reviewId, excerpt: result.excerpt });
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }
}

export default withCors(handler, {});
