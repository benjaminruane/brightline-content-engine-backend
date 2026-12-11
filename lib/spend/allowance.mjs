/** Monthly allowance. Month spend window is the calendar month in UTC. */

export const DEFAULT_ALLOWANCE_USD = 50;
export const DEFAULT_RESET_TIME_ZONE = "Asia/Singapore";

export const ALLOWANCE_UNREADABLE = "allowance_unreadable";
export const ALLOWANCE_UNREADABLE_MESSAGE =
  "The allowance couldn't be checked just now. Please try again in a minute.";

export function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1_000_000) / 1_000_000;
}

export function monthStart(now = new Date()) {
  const date = new Date(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

function zoneParts(now, timeZone) {
  const zone = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : DEFAULT_RESET_TIME_ZONE;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now instanceof Date ? now : new Date(now));
    const bag = {};
    for (const part of parts) {
      if (part.type !== "literal") bag[part.type] = part.value;
    }
    const year = Number(bag.year);
    const month = Number(bag.month);
    if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
      throw new Error("bad zone parts");
    }
    return { year, month };
  } catch {
    const date = new Date(now);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_RESET_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
    }).formatToParts(date);
    const bag = {};
    for (const part of parts) {
      if (part.type !== "literal") bag[part.type] = part.value;
    }
    return { year: Number(bag.year), month: Number(bag.month) };
  }
}

/**
 * First day of next calendar month in the given time zone (ISO date).
 * Unknown or invalid zones fall back to Asia/Singapore.
 */
export function resetsOnIso(now = new Date(), timeZone = DEFAULT_RESET_TIME_ZONE) {
  const { year, month } = zoneParts(now, timeZone);
  let nextYear = year;
  let nextMonth = month + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
}

/**
 * A stored number wins, including zero.
 * Otherwise the env value, otherwise 50.
 */
export function resolveAllowanceUsd(stored, envValue) {
  if (stored != null && stored !== "") {
    const n = Number(stored);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  if (typeof envValue === "number" && Number.isFinite(envValue) && envValue >= 0) return envValue;
  if (typeof envValue === "string" && envValue.trim()) {
    const n = Number(envValue);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return DEFAULT_ALLOWANCE_USD;
}

export function usedFraction(spent, allowance) {
  const used = money(spent);
  const limit = money(allowance);
  if (!(limit > 0)) return used > 0 ? 1 : 0;
  return Math.min(1, used / limit);
}

export function allowanceBlocks({ spent, allowance, isAdmin, authOn }) {
  if (!authOn || isAdmin) return false;
  return money(spent) >= money(allowance);
}
