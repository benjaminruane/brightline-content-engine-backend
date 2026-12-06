import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { getSql, respondIfDbFailure } from "../lib/db/client.mjs";
import { styleForRequest } from "../lib/style-guide/request-style.mjs";
import { loadPastFinalCandidates } from "../lib/past-finals-draft.mjs";
import { libraryFromCandidates, publicFinal, selectPastFinals } from "../lib/past-finals.mjs";

function queryValue(req, key) {
  const raw = req?.query?.[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim() : "";
}

async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,OPTIONS" })) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!account.accountId) return res.status(200).json({ selected: [], available: [], library: [] });

  let sql;
  try {
    sql = getSql();
  } catch (err) {
    if (respondIfDbFailure(res, err)) return;
    throw err;
  }

  try {
    const houseStyle = await styleForRequest(account, {});
    const candidates = await loadPastFinalCandidates(sql, account.accountId, houseStyle?.dates);
    const selfId = queryValue(req, "reviewId");
    const textType = queryValue(req, "textType");
    const outputType = queryValue(req, "outputType");
    const investments = queryValue(req, "investment").split(",").map((name) => name.trim()).filter(Boolean);
    const finals = candidates.filter((row) => row.final === true && row.reviewId !== selfId);
    const selected = selectPastFinals({ candidates: finals, selfId, textType, investments, outputType });
    return res.status(200).json({
      selected: selected.map(publicFinal),
      available: finals.map(publicFinal),
      library: libraryFromCandidates(finals),
    });
  } catch (err) {
    console.error("[past-finals] the list was not read", err?.message || err);
    if (respondIfDbFailure(res, err)) return;
    return res.status(500).json({ error: "Past finals could not be read." });
  }
}

export default withCors(handler, {});
