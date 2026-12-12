/**
 * B708. One Clerk session for the preview test user, then Authorization
 * headers for the deployed preview backend. The user id is fixed. Any other
 * id is refused before a network call. A host other than the preview backend
 * is refused before a network call. The session JWT stays in memory.
 *
 * A session created only through the Backend API has no azp claim. The
 * preview rejects that token, because verifyToken requires azp when the
 * request sends an Origin. A sign-in token, exchanged at the development
 * Frontend API with the preview Origin, carries that claim.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PREVIEW_TEST_USER_ID = "user_3NNKfbKM5XNd6JicZRhJE0H0BIq";
export const PREVIEW_TEST_EMAIL = "brightline-test+clerk_test@example.com";
export const PREVIEW_BACKEND = "https://brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app";
export const PREVIEW_ORIGIN = "https://brightline-content-engine-frontend-git-main-brightline-5c69b471.vercel.app";

const PREVIEW_HOST = "brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app";
const DEVELOPMENT_FRONTEND_API = "https://living-katydid-1068.clerk.accounts.dev";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const mintedSessionIds = [];
let envLoaded = false;

export function assertPreviewTestUser(userId) {
  if (userId !== PREVIEW_TEST_USER_ID) {
    const err = new Error(`refusing user id ${userId || "(empty)"}`);
    err.code = "PREVIEW_USER_REFUSED";
    throw err;
  }
}

export function assertPreviewSecret(secret) {
  if (typeof secret !== "string" || !secret.startsWith("sk_test_")) {
    const err = new Error("PREVIEW_CLERK_SECRET_KEY must start with sk_test_");
    err.code = "PREVIEW_SECRET_REFUSED";
    throw err;
  }
}

export function assertPreviewBackend(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    const err = new Error("refusing url");
    err.code = "PREVIEW_HOST_REFUSED";
    throw err;
  }
  if (parsed.protocol !== "https:" || parsed.host !== PREVIEW_HOST || parsed.username || parsed.password) {
    const err = new Error(`refusing host ${parsed.host || "(unparsed)"}`);
    err.code = "PREVIEW_HOST_REFUSED";
    throw err;
  }
}

export function redactPreviewError(err) {
  return String(err?.message || err)
    .replace(/sk_(test|live)_[A-Za-z0-9]+/g, "[secret]")
    .replace(/__clerk_db_jwt=[^&\s]+/g, "__clerk_db_jwt=[redacted]")
    .replace(/https:\/\/[^\s/]*clerk\.accounts\.dev\S*/g, "[clerk-url]")
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[jwt]");
}

function loadEnvFile(name) {
  const filePath = path.join(ROOT, name);
  if (!existsSync(filePath)) return;
  const raw = readFileSync(filePath, "utf8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key !== "PREVIEW_CLERK_SECRET_KEY") continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env.PREVIEW_CLERK_SECRET_KEY === undefined) {
      process.env.PREVIEW_CLERK_SECRET_KEY = value;
    }
  }
}

function ensureEnvLoaded() {
  if (envLoaded) return;
  envLoaded = true;
  loadEnvFile(".env.local");
  loadEnvFile(".env");
}

function readPreviewClerkSecret() {
  ensureEnvLoaded();
  const value = typeof process.env.PREVIEW_CLERK_SECRET_KEY === "string"
    ? process.env.PREVIEW_CLERK_SECRET_KEY.trim()
    : "";
  if (!value) {
    const err = new Error("PREVIEW_CLERK_SECRET_KEY is missing");
    err.code = "PREVIEW_SECRET_MISSING";
    throw err;
  }
  return value;
}

function refuseUser(message) {
  const err = new Error(message);
  err.code = "PREVIEW_USER_REFUSED";
  throw err;
}

async function clerkFrontendJson(url, init) {
  const res = await fetch(url, { ...init, redirect: "manual" });
  if (res.status >= 300 && res.status < 400) {
    const err = new Error("Clerk frontend API redirected");
    err.code = "PREVIEW_TOKEN_MISSING";
    throw err;
  }
  const text = await res.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = {};
  }
  if (res.status !== 200) {
    const codes = Array.isArray(body?.errors)
      ? body.errors.map((item) => item?.code || "clerk_error").join(", ")
      : `status ${res.status}`;
    const err = new Error(`Clerk frontend API refused the sign-in (${codes})`);
    err.code = "PREVIEW_TOKEN_MISSING";
    throw err;
  }
  return body;
}

async function mintSessionJwt(secret, userId) {
  const { createClerkClient, verifyToken } = await import("@clerk/backend");
  const client = createClerkClient({ secretKey: secret });
  const dev = await clerkFrontendJson(`${DEVELOPMENT_FRONTEND_API}/v1/dev_browser`, {
    method: "POST",
    headers: { origin: PREVIEW_ORIGIN },
  });
  const devToken = typeof dev?.token === "string" ? dev.token : "";
  if (!devToken) {
    const err = new Error("Clerk dev browser token was not returned");
    err.code = "PREVIEW_TOKEN_MISSING";
    throw err;
  }
  const ticket = await client.signInTokens.createSignInToken({
    userId,
    expiresInSeconds: 300,
  });
  if (ticket?.userId !== PREVIEW_TEST_USER_ID) refuseUser("sign-in token user is not the preview test user");
  const query = `__clerk_db_jwt=${encodeURIComponent(devToken)}`;
  const signed = await clerkFrontendJson(`${DEVELOPMENT_FRONTEND_API}/v1/client/sign_ins?${query}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: PREVIEW_ORIGIN,
    },
    body: new URLSearchParams({ strategy: "ticket", ticket: ticket.token }),
  });
  const sessionId = signed?.response?.created_session_id;
  const sessionUser = signed?.client?.sessions?.[0]?.user?.id || "";
  if (sessionUser !== PREVIEW_TEST_USER_ID || typeof sessionId !== "string" || !sessionId) {
    refuseUser("Clerk sign-in session is not the preview test user");
  }
  mintedSessionIds.push(sessionId);
  const tokenBody = await clerkFrontendJson(
    `${DEVELOPMENT_FRONTEND_API}/v1/client/sessions/${sessionId}/tokens?${query}`,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: PREVIEW_ORIGIN,
      },
    },
  );
  const jwt = typeof tokenBody?.jwt === "string" ? tokenBody.jwt : "";
  if (!jwt) {
    const err = new Error("Clerk session token was not returned");
    err.code = "PREVIEW_TOKEN_MISSING";
    throw err;
  }
  const payload = await verifyToken(jwt, {
    secretKey: secret,
    authorizedParties: [PREVIEW_ORIGIN],
  });
  const sub = typeof payload?.sub === "string" ? payload.sub : "";
  if (sub !== PREVIEW_TEST_USER_ID) refuseUser("session token subject is not the preview test user");
  if (payload?.azp !== PREVIEW_ORIGIN) {
    const err = new Error("session token authorized party is not the preview frontend");
    err.code = "PREVIEW_TOKEN_MISSING";
    throw err;
  }
  if (payload?.iss !== DEVELOPMENT_FRONTEND_API) {
    const err = new Error("session token issuer is not the development Clerk instance");
    err.code = "PREVIEW_TOKEN_MISSING";
    throw err;
  }
  return jwt;
}

/** Fresh Authorization and Origin headers. Refuses any other user id first. */
export async function getPreviewAuthHeaders(options = {}) {
  const userId = Object.prototype.hasOwnProperty.call(options, "userId")
    ? options.userId
    : PREVIEW_TEST_USER_ID;
  assertPreviewTestUser(userId);
  const secret = readPreviewClerkSecret();
  assertPreviewSecret(secret);
  const jwt = await mintSessionJwt(secret, userId);
  return {
    Authorization: `Bearer ${jwt}`,
    Origin: PREVIEW_ORIGIN,
  };
}

export async function revokePreviewSessions() {
  if (mintedSessionIds.length === 0) return;
  let secret = "";
  try {
    secret = readPreviewClerkSecret();
    assertPreviewSecret(secret);
  } catch (err) {
    console.error(`[preview-session] sessions were not revoked: ${redactPreviewError(err)}`);
    return;
  }
  const { createClerkClient } = await import("@clerk/backend");
  const client = createClerkClient({ secretKey: secret });
  const ids = new Set(mintedSessionIds.splice(0, mintedSessionIds.length));
  try {
    const listed = await client.sessions.getSessionList({
      userId: PREVIEW_TEST_USER_ID,
      status: "active",
    });
    const rows = Array.isArray(listed?.data) ? listed.data : [];
    for (const row of rows) {
      if (row?.userId === PREVIEW_TEST_USER_ID && typeof row.id === "string") ids.add(row.id);
    }
  } catch (err) {
    console.error(`[preview-session] active sessions were not listed: ${redactPreviewError(err)}`);
  }
  for (const sessionId of ids) {
    try {
      await client.sessions.revokeSession(sessionId);
    } catch (err) {
      console.error(`[preview-session] session revoke failed: ${redactPreviewError(err)}`);
    }
  }
}

/**
 * One request to the preview backend. The host is checked before any session
 * is minted and before fetch. Redirects are not followed.
 */
export async function previewJson(pathOrUrl, init = {}) {
  const url = typeof pathOrUrl === "string" && pathOrUrl.startsWith("https://")
    ? pathOrUrl
    : `${PREVIEW_BACKEND}${pathOrUrl}`;
  assertPreviewBackend(url);
  const auth = await getPreviewAuthHeaders();
  const headers = {
    accept: "application/json",
    ...(init.headers || {}),
    Authorization: auth.Authorization,
    Origin: PREVIEW_ORIGIN,
  };
  const res = await fetch(url, {
    method: init.method || "GET",
    headers,
    body: init.body,
    redirect: "manual",
    signal: AbortSignal.timeout(init.timeoutMs || 30000),
  });
  if (res.status >= 300 && res.status < 400) {
    const err = new Error(`refusing redirect from preview (${res.status})`);
    err.code = "PREVIEW_HOST_REFUSED";
    throw err;
  }
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: redactPreviewError(text).slice(0, 400) };
  }
  return { status: res.status, body };
}
