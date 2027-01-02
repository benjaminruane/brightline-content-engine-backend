import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { authMode, rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { validateOwnerKey, validateReviewId } from "../lib/db/review-state.mjs";
import { markTextFinal, reopenText, useTextAsNew } from "../lib/text-status-service.mjs";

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

function headerOwnerKey(req) {
  const raw = req.headers?.["x-owner-key"];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : "";
}

const ACTIONS = new Set(["mark_final", "reopen", "use_as_new_text"]);

async function handler(req, res) {
  if (applyCors(req, res, { methods: "POST,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  const ownerKey = headerOwnerKey(req);
  if (!validateOwnerKey(ownerKey)) return res.status(400).json({ error: "invalid_owner_key" });

  const body = readJsonBody(req);
  if (!validateReviewId(body.reviewId)) return res.status(400).json({ error: "invalid_review_id" });
  if (!ACTIONS.has(body.action)) return res.status(400).json({ error: "invalid_action" });
  const scopedAccountId = authMode() === "on" ? account.accountId : null;
  const actorId = account.accountId || ownerKey;
  const createdAt = new Date().toISOString();

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }

  try {
    const args = {
      reviewId: body.reviewId,
      ownerKey,
      accountId: scopedAccountId,
      actorId,
      createdAt,
      versionId: typeof body.versionId === "string" ? body.versionId : "",
      redCount: body.redCount,
      checkedCount: body.checkedCount,
    };
    let result;
    if (body.action === "mark_final") result = await markTextFinal(sql, args);
    else if (body.action === "reopen") result = await reopenText(sql, args);
    else result = await useTextAsNew(sql, args);

    if (!result.ok) {
      const status = result.error === "not_found" || result.error === "owner_mismatch" ? 404 : 409;
      return res.status(status).json({
        error: result.error || "text_status_failed",
        ...(result.message ? { message: result.message } : {}),
      });
    }
    return res.status(200).json(result);
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    console.error("[text-status] the status change was not recorded", err?.message || err);
    return res.status(500).json({ error: "text_status_failed" });
  }
}

export default withCors(handler, {});
