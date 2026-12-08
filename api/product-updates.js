import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import {
  currentConsent,
  optIn,
  optOut,
  presentConsent,
  PRODUCT_UPDATES_LABEL,
  PRODUCT_UPDATES_LINE,
  PRODUCT_UPDATES_WORDING_VERSION,
} from "../lib/product-updates.mjs";

function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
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
    if (req.method === "GET") {
      const row = await currentConsent(sql, account.accountId);
      return res.status(200).json({
        ...presentConsent(row),
        label: PRODUCT_UPDATES_LABEL,
        line: PRODUCT_UPDATES_LINE,
        wordingVersion: PRODUCT_UPDATES_WORDING_VERSION,
      });
    }

    const body = readJsonBody(req);
    if (body.optedIn !== true && body.optedIn !== false) {
      return res.status(400).json({ error: "opted_in_required" });
    }
    let row;
    if (body.optedIn === true) {
      const email = typeof account.email === "string" ? account.email.trim() : "";
      if (!email) {
        console.error("[product-updates] email is missing at opt-in", account.accountId);
        return res.status(400).json({ error: "email_required" });
      }
      row = await optIn(sql, { accountId: account.accountId, email });
    } else {
      row = await optOut(sql, account.accountId);
      if (!row) {
        return res.status(200).json({
          ...presentConsent(null),
          label: PRODUCT_UPDATES_LABEL,
          line: PRODUCT_UPDATES_LINE,
          wordingVersion: PRODUCT_UPDATES_WORDING_VERSION,
        });
      }
    }
    return res.status(200).json({
      ...presentConsent(row),
      label: PRODUCT_UPDATES_LABEL,
      line: PRODUCT_UPDATES_LINE,
      wordingVersion: PRODUCT_UPDATES_WORDING_VERSION,
    });
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    if (err?.code === "email_required" || err?.code === "account_id_required") {
      return res.status(400).json({ error: err.code });
    }
    console.error("[product-updates]", err?.message || err);
    return res.status(500).json({ error: "product_updates_failed" });
  }
}

export default withCors(handler, {});
