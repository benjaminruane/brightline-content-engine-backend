import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { maybeSendProductUpdatesAlert } from "../lib/account-alerts.mjs";
import {
  currentConsent,
  listSubscribers,
  optIn,
  optOut,
  presentConsent,
  PRODUCT_UPDATES_LABEL,
  PRODUCT_UPDATES_LINE,
  PRODUCT_UPDATES_WORDING_VERSION,
} from "../lib/product-updates.mjs";

let sendProductUpdatesAlert = maybeSendProductUpdatesAlert;

/** Test seam. Pass null to restore the real sender. */
export function setProductUpdatesAlertForTests(fn) {
  sendProductUpdatesAlert = typeof fn === "function" ? fn : maybeSendProductUpdatesAlert;
}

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
    let changed = false;
    let direction = null;
    if (body.optedIn === true) {
      const email = typeof account.email === "string" ? account.email.trim() : "";
      if (!email) {
        console.error("[product-updates] email is missing at opt-in", account.accountId);
        return res.status(400).json({ error: "email_required" });
      }
      const openBefore = await currentConsent(sql, account.accountId);
      row = await optIn(sql, { accountId: account.accountId, email });
      if (!openBefore) {
        changed = true;
        direction = "on";
      }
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
      changed = true;
      direction = "off";
    }
    // B703. Alert Ben after a real consent change. Failures never block the switch.
    if (changed) {
      try {
        const subscribers = await listSubscribers(sql);
        await sendProductUpdatesAlert(sql, {
          name: account.name ?? null,
          email: (typeof account.email === "string" && account.email.trim())
            || (typeof row?.email === "string" ? row.email : null),
          direction,
          changed: true,
          subscriberCount: subscribers.length,
          at: direction === "on" ? row?.opted_in_at : row?.opted_out_at,
        });
      } catch (err) {
        console.warn("[product-updates] alert failed", err?.message || err);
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
