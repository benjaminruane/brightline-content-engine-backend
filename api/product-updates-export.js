import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { emailIsAdmin, rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { listSubscribers, subscribersCsv } from "../lib/product-updates.mjs";

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (!emailIsAdmin(account.email)) return res.status(404).json({ error: "not_found" });

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }

  try {
    const rows = await listSubscribers(sql);
    const csv = subscribersCsv(rows);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="product-updates-subscribers.csv"');
    return res.status(200).send(csv);
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    console.error("[product-updates-export]", err?.message || err);
    return res.status(500).json({ error: "product_updates_export_failed" });
  }
}

export default withCors(handler, {});
