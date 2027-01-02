/**
 * B619. Email Ben when a friend signs up and when they run their first review.
 * B703. Email Ben when product updates is switched on or off.
 * Production only. Missing Resend settings skip. Failures never fail the user request.
 */
import { claimFirstReviewAlert, claimSignupAlert } from "./db/accounts.mjs";
import { appHomeUrl } from "./feedback-email.mjs";
import { expandSavedState } from "./saved-review-shape.mjs";

export const ACCOUNT_ALERT_EMAIL_SKIPPED_LINE =
  "Account alert email skipped: Resend settings missing in this environment";

const SINGAPORE_TIME_ZONE = "Asia/Singapore";

function resendConfig() {
  const key = typeof process.env.RESEND_API_KEY === "string" ? process.env.RESEND_API_KEY.trim() : "";
  const from = typeof process.env.FEEDBACK_EMAIL_FROM === "string" ? process.env.FEEDBACK_EMAIL_FROM.trim() : "";
  const to = typeof process.env.FEEDBACK_EMAIL_TO === "string" ? process.env.FEEDBACK_EMAIL_TO.trim() : "";
  return { key, from, to };
}

export function alertsEnabledInEnv(env = process.env.VERCEL_ENV) {
  return env === "production";
}

function displayWho({ name, email }) {
  const whoName = typeof name === "string" ? name.trim() : "";
  const whoEmail = typeof email === "string" ? email.trim() : "";
  return whoName || whoEmail || "Someone";
}

function whoLine({ name, email }) {
  const whoName = typeof name === "string" ? name.trim() : "";
  const whoEmail = typeof email === "string" ? email.trim() : "";
  if (whoName && whoEmail) return `${whoName} (${whoEmail})`;
  if (whoName) return whoName;
  if (whoEmail) return whoEmail;
  return "Someone";
}

/** Singapore wall time for Ben alert bodies. ASCII only. */
export function formatSingaporeTime(at = new Date()) {
  const date = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(date.getTime())) {
    console.warn("[account-alerts] product updates alert time is unreadable");
    return "";
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SINGAPORE_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || "";
  const day = get("day");
  const month = get("month");
  const year = get("year");
  const hour = get("hour");
  const minute = get("minute");
  const dayPeriod = get("dayPeriod").toLowerCase();
  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod} SGT`;
}

export function signupAlertSubject(account) {
  return `New sign-up: ${displayWho(account)}`;
}

export function signupAlertBody(account) {
  return [
    `${whoLine(account)} signed up to Brightline Content Engine.`,
    "",
    appHomeUrl(),
  ].join("\n");
}

function wordCountFromDraft(draft) {
  const text = typeof draft === "string" ? draft.trim() : "";
  if (!text) return null;
  return text.split(/\s+/).filter(Boolean).length;
}

function textTypeFromState(state) {
  const scenario = typeof state?.scenario === "string" ? state.scenario.trim() : "";
  if (scenario) return scenario;
  const selected = Array.isArray(state?.selectedTypes) ? state.selectedTypes[0] : null;
  return typeof selected === "string" && selected.trim() ? selected.trim() : "";
}

function readableAlertState(state) {
  if (!state || typeof state !== "object") return state;
  return expandSavedState(state);
}

function overallLabelFromState(state) {
  state = readableAlertState(state);
  const stamped = state?.analysisResult?.meta?.reviewSummary?.readiness;
  if (typeof stamped === "string" && stamped.trim()) return stamped.trim();
  const nested = state?.analysisResult?.reviewSummary?.readiness;
  if (typeof nested === "string" && nested.trim()) return nested.trim();
  return "";
}

function reviewRefFromState(state, reviewId) {
  state = readableAlertState(state);
  const stamped = typeof state?.reviewReference === "string" ? state.reviewReference.trim() : "";
  if (stamped) return stamped;
  const fromMeta = typeof state?.analysisResult?.meta?.reviewReference === "string"
    ? state.analysisResult.meta.reviewReference.trim()
    : "";
  if (fromMeta) return fromMeta;
  const id = typeof reviewId === "string" ? reviewId.trim() : "";
  return id || "";
}

/** One detail line from present fields only. No draft or source text. */
export function firstReviewDetailLine(state, reviewId) {
  const parts = [];
  const textType = textTypeFromState(state);
  if (textType) parts.push(textType);
  const words = wordCountFromDraft(state?.draftText);
  if (words != null) parts.push(`${words} words`);
  const label = overallLabelFromState(state);
  if (label) parts.push(label);
  const ref = reviewRefFromState(state, reviewId);
  if (ref) parts.push(`Ref ${ref}`);
  return parts.join(" · ");
}

export function firstReviewAlertSubject(account) {
  return `First review: ${displayWho(account)}`;
}

export function firstReviewAlertBody(account, state, reviewId) {
  const lines = [
    `${whoLine(account)} ran their first review.`,
  ];
  const detail = firstReviewDetailLine(state, reviewId);
  if (detail) lines.push(detail);
  lines.push(appHomeUrl());
  return lines.join("\n");
}

export function isCompletedReviewState(state) {
  if (!state || typeof state !== "object") return false;
  const stamped = typeof state.lastAnalysedAt === "string" ? state.lastAnalysedAt.trim() : "";
  return Boolean(stamped);
}

async function sendResendEmail({ subject, text, fetchImpl, force }) {
  if (!force && process.env.VITEST) return { sent: false, reason: "not_sent_in_test" };
  const { key, from, to } = resendConfig();
  if (!key || !from || !to) {
    console.log(ACCOUNT_ALERT_EMAIL_SKIPPED_LINE);
    return { sent: false, reason: "not_configured" };
  }
  const fetchFn = fetchImpl || fetch;
  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!res.ok) {
      console.warn("[account-alerts] email not sent:", res.status);
      return { sent: false, reason: "send_failed" };
    }
    return { sent: true };
  } catch (err) {
    console.warn("[account-alerts] email not sent:", err?.message || err);
    return { sent: false, reason: "send_failed" };
  }
}

/**
 * @param {object} sql
 * @param {{ id: string, email?: string|null, name?: string|null, fetchImpl?: typeof fetch, force?: boolean, env?: string }} input
 */
export async function maybeSendSignupAlert(sql, input = {}) {
  try {
    if (!alertsEnabledInEnv(input.env ?? process.env.VERCEL_ENV)) {
      return { sent: false, reason: "not_production", claimed: false };
    }
    const claimed = await claimSignupAlert(sql, input.id);
    if (!claimed) return { sent: false, reason: "not_claimed", claimed: false };
    const account = {
      name: claimed.name ?? input.name ?? null,
      email: claimed.email ?? input.email ?? null,
    };
    const result = await sendResendEmail({
      subject: signupAlertSubject(account),
      text: signupAlertBody(account),
      fetchImpl: input.fetchImpl,
      force: input.force === true,
    });
    return { ...result, claimed: true };
  } catch (err) {
    console.warn("[account-alerts] signup alert failed", err?.message || err);
    return { sent: false, reason: "error", claimed: false };
  }
}

/**
 * @param {object} sql
 * @param {{
 *   id: string,
 *   email?: string|null,
 *   name?: string|null,
 *   state?: object,
 *   reviewId?: string,
 *   fetchImpl?: typeof fetch,
 *   force?: boolean,
 *   env?: string,
 * }} input
 */
export async function maybeSendFirstReviewAlert(sql, input = {}) {
  try {
    if (!alertsEnabledInEnv(input.env ?? process.env.VERCEL_ENV)) {
      return { sent: false, reason: "not_production", claimed: false };
    }
    if (!isCompletedReviewState(input.state)) {
      return { sent: false, reason: "not_completed", claimed: false };
    }
    const claimed = await claimFirstReviewAlert(sql, input.id);
    if (!claimed) return { sent: false, reason: "not_claimed", claimed: false };
    const account = {
      name: claimed.name ?? input.name ?? null,
      email: claimed.email ?? input.email ?? null,
    };
    const result = await sendResendEmail({
      subject: firstReviewAlertSubject(account),
      text: firstReviewAlertBody(account, input.state, input.reviewId),
      fetchImpl: input.fetchImpl,
      force: input.force === true,
    });
    return { ...result, claimed: true };
  } catch (err) {
    console.warn("[account-alerts] first review alert failed", err?.message || err);
    return { sent: false, reason: "error", claimed: false };
  }
}

export function productUpdatesAlertSubject(account, direction) {
  const verb = direction === "off" ? "switched off" : "switched on";
  return `Product updates: ${displayWho(account)} ${verb}`;
}

export function productUpdatesAlertBody(account, { direction, subscriberCount, at } = {}) {
  const whoName = typeof account?.name === "string" ? account.name.trim() : "";
  const whoEmail = typeof account?.email === "string" ? account.email.trim() : "";
  const timeLine = formatSingaporeTime(at ?? new Date());
  const count = Number(subscriberCount);
  const action = direction === "off"
    ? "If they are in Buttondown, remove them there too."
    : "Export the list from People, then import it into Buttondown.";
  return [
    `Name: ${whoName || "(none)"}`,
    `Email: ${whoEmail || "(none)"}`,
    `Time: ${timeLine}`,
    "",
    `Subscribers now: ${Number.isFinite(count) ? count : "?"}`,
    "",
    action,
  ].join("\n");
}

/**
 * B703. After a real product-updates consent change, email Ben.
 * @param {object} _sql unused; kept for call-site parity with other alerts
 * @param {{
 *   name?: string|null,
 *   email?: string|null,
 *   direction?: "on"|"off",
 *   changed?: boolean,
 *   subscriberCount?: number,
 *   at?: Date|string,
 *   fetchImpl?: typeof fetch,
 *   force?: boolean,
 *   env?: string,
 * }} input
 */
export async function maybeSendProductUpdatesAlert(_sql, input = {}) {
  try {
    if (!alertsEnabledInEnv(input.env ?? process.env.VERCEL_ENV)) {
      return { sent: false, reason: "not_production" };
    }
    if (input.changed !== true) {
      return { sent: false, reason: "no_change" };
    }
    const direction = input.direction;
    if (direction !== "on" && direction !== "off") {
      console.warn("[account-alerts] product updates alert missing direction");
      return { sent: false, reason: "direction_required" };
    }
    if (typeof input.subscriberCount !== "number" || !Number.isFinite(input.subscriberCount)) {
      console.warn("[account-alerts] product updates alert missing subscriberCount");
      return { sent: false, reason: "subscriber_count_required" };
    }
    const account = {
      name: input.name ?? null,
      email: input.email ?? null,
    };
    return await sendResendEmail({
      subject: productUpdatesAlertSubject(account, direction),
      text: productUpdatesAlertBody(account, {
        direction,
        subscriberCount: input.subscriberCount,
        at: input.at,
      }),
      fetchImpl: input.fetchImpl,
      force: input.force === true,
    });
  } catch (err) {
    console.warn("[account-alerts] product updates alert failed", err?.message || err);
    return { sent: false, reason: "error" };
  }
}
