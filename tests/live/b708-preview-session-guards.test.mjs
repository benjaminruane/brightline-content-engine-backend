/**
 * B708. The preview helper refuses any other user id, and any host that is
 * not the deployed preview backend, before fetch.
 */
import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import {
  PREVIEW_BACKEND,
  PREVIEW_TEST_USER_ID,
  assertPreviewBackend,
  assertPreviewSecret,
  assertPreviewTestUser,
  getPreviewAuthHeaders,
  previewJson,
} from "../../scripts/live/preview-session.mjs";

const BEN_USER_ID = "user_3MEXd29Q5DiKgX1ExsWZy0HcYtW";
const PRODUCTION_BACKEND = "https://brightline-content-engine-backend.vercel.app";

let restoreFetch = null;

afterEach(() => {
  if (restoreFetch) {
    globalThis.fetch = restoreFetch;
    restoreFetch = null;
  }
});

function armFetch() {
  const calls = [];
  restoreFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    throw new Error("network was called");
  };
  return calls;
}

test("another user id is refused before any network request", async () => {
  const calls = armFetch();
  await assert.rejects(
    () => getPreviewAuthHeaders({ userId: BEN_USER_ID }),
    (err) => err?.code === "PREVIEW_USER_REFUSED",
  );
  await assert.rejects(
    () => getPreviewAuthHeaders({ userId: "user_other" }),
    (err) => err?.code === "PREVIEW_USER_REFUSED",
  );
  await assert.rejects(
    () => getPreviewAuthHeaders({ userId: "" }),
    (err) => err?.code === "PREVIEW_USER_REFUSED",
  );
  assert.equal(calls.length, 0);
  assert.equal(PREVIEW_TEST_USER_ID, "user_3NNKfbKM5XNd6JicZRhJE0H0BIq");
  assert.doesNotThrow(() => assertPreviewTestUser(PREVIEW_TEST_USER_ID));
});

test("a production host is refused before any network request", async () => {
  const calls = armFetch();
  await assert.rejects(
    () => previewJson(`${PRODUCTION_BACKEND}/api/account`),
    (err) => err?.code === "PREVIEW_HOST_REFUSED",
  );
  await assert.rejects(
    () => previewJson("https://brightline-content-engine-backend.vercel.app/api/analyse-statements"),
    (err) => err?.code === "PREVIEW_HOST_REFUSED",
  );
  assert.throws(
    () => assertPreviewBackend("http://brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app/api/account"),
    (err) => err?.code === "PREVIEW_HOST_REFUSED",
  );
  assert.doesNotThrow(() => assertPreviewBackend(`${PREVIEW_BACKEND}/api/account`));
  assert.equal(calls.length, 0);
});

test("a live Clerk secret is refused", () => {
  assert.throws(() => assertPreviewSecret("sk_live_example"), (err) => err?.code === "PREVIEW_SECRET_REFUSED");
  assert.throws(() => assertPreviewSecret(""), (err) => err?.code === "PREVIEW_SECRET_REFUSED");
  assert.throws(() => assertPreviewSecret("pk_test_example"), (err) => err?.code === "PREVIEW_SECRET_REFUSED");
  assert.doesNotThrow(() => assertPreviewSecret("sk_test_example"));
});
