/**
 * B752. Review cost is admin only. The browser payload keeps llmSpend for an
 * admin account. Any other signed-in account does not receive it.
 * AUTH_MODE off has no signed-in account, so the local operator still receives it.
 */
import { authMode, emailIsAdmin } from "../auth/require-account.mjs";

export function accountMayReceiveSpend(account) {
  if (authMode() !== "on") return true;
  return emailIsAdmin(account?.email);
}

function stripSpendValue(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(stripSpendValue);
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "llmSpend") continue;
    out[key] = stripSpendValue(child);
  }
  return out;
}

export function reviewPayloadForAccount(account, body) {
  if (accountMayReceiveSpend(account)) return body;
  return stripSpendValue(body);
}

export function reviewStateForAccount(account, state) {
  if (accountMayReceiveSpend(account)) return state;
  return stripSpendValue(state);
}
