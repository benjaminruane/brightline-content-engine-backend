/**
 * B695. Every custom request header the frontend sends is allowed by CORS
 * on every route (via CORS_ALWAYS_HEADERS). A new frontend header that is
 * missing here must fail this test before it can break the deployed app.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, test, vi } from "vitest";
import healthHandler from "../api/health.js";
import pastFinalsHandler from "../api/past-finals.js";
import reviewHandler from "../api/review-state.js";
import {
  CORS_ALWAYS_HEADERS,
  DEFAULT_FRONTEND_ORIGIN,
  applyCors,
} from "../lib/http/frontend-origins.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_API = path.resolve(ROOT, "../../brightline-content-engine-frontend/src/utils/api.js");
const PREVIEW_ORIGIN = "https://brightline-content-engine-frontend-git-main-brightline-5c69b471.vercel.app";

/** Headers that are not CORS-safelisted and thus must appear in Allow-Headers. */
const SIMPLE_REQUEST_HEADERS = new Set([
  "accept",
  "accept-language",
  "content-language",
  "content-type",
]);

function mockRes() {
  return {
    statusCode: 200,
    ended: false,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
    json() {
      return this;
    },
  };
}

function allowHeaderSet(value) {
  return new Set(
    String(value || "")
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Collect custom request header names the frontend assigns on outbound calls.
 * Matches quoted header names and Authorization / Content-Type property writes.
 */
function frontendCustomRequestHeaders(source) {
  const found = new Set();
  for (const match of source.matchAll(/["']([Xx]-[A-Za-z0-9-]+)["']/g)) {
    found.add(match[1].toLowerCase());
  }
  if (/\bheaders\.Authorization\s*=/.test(source) || /["']Authorization["']/.test(source)) {
    found.add("authorization");
  }
  if (/["']Content-Type["']/.test(source)) {
    found.add("content-type");
  }
  // Response header reads (x-request-id, x-vercel-id) are not request headers.
  found.delete("x-request-id");
  found.delete("x-vercel-id");
  return [...found].sort();
}

describe("B695 CORS allows every frontend request header", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("CORS_ALWAYS_HEADERS includes x-timezone and the other shared custom headers", () => {
    const lower = CORS_ALWAYS_HEADERS.map((name) => name.toLowerCase());
    assert.equal(lower.includes("x-timezone"), true);
    assert.equal(lower.includes("authorization"), true);
    assert.equal(lower.includes("content-type"), true);
    assert.equal(lower.includes("x-owner-key"), true);
  });

  test("every custom request header the frontend sends is in CORS_ALWAYS_HEADERS", () => {
    assert.equal(existsSync(FRONTEND_API), true, `missing sibling frontend file: ${FRONTEND_API}`);
    const source = readFileSync(FRONTEND_API, "utf8");
    const frontendHeaders = frontendCustomRequestHeaders(source);
    assert.equal(frontendHeaders.includes("x-timezone"), true, "frontend must still send x-timezone");
    const allowed = new Set(CORS_ALWAYS_HEADERS.map((name) => name.toLowerCase()));
    for (const name of frontendHeaders) {
      if (SIMPLE_REQUEST_HEADERS.has(name) && name !== "content-type") continue;
      assert.equal(
        allowed.has(name),
        true,
        `frontend sends "${name}" but CORS_ALWAYS_HEADERS does not allow it (${CORS_ALWAYS_HEADERS.join(", ")})`
      );
    }
  });

  test("applyCors with no route extras allows x-timezone on preflight and real responses", () => {
    vi.stubEnv("FRONTEND_ORIGINS", DEFAULT_FRONTEND_ORIGIN);
    const preflight = mockRes();
    const handled = applyCors(
      { method: "OPTIONS", headers: { origin: DEFAULT_FRONTEND_ORIGIN } },
      preflight,
      { methods: "GET,POST,OPTIONS" }
    );
    assert.equal(handled, true);
    assert.equal(preflight.statusCode, 204);
    assert.equal(allowHeaderSet(preflight.headers["Access-Control-Allow-Headers"]).has("x-timezone"), true);

    const get = mockRes();
    applyCors(
      { method: "GET", headers: { origin: DEFAULT_FRONTEND_ORIGIN } },
      get,
      { methods: "GET,OPTIONS" }
    );
    assert.equal(allowHeaderSet(get.headers["Access-Control-Allow-Headers"]).has("x-timezone"), true);
  });

  test("health, review-state and past-finals OPTIONS allow x-timezone for a preview origin", async () => {
    const routes = [
      ["health", healthHandler],
      ["review-state", reviewHandler],
      ["past-finals", pastFinalsHandler],
    ];
    for (const [label, handler] of routes) {
      const res = mockRes();
      await handler(
        {
          method: "OPTIONS",
          headers: {
            origin: PREVIEW_ORIGIN,
            "access-control-request-method": "GET",
            "access-control-request-headers": "x-timezone,authorization,content-type",
          },
        },
        res
      );
      assert.equal(res.statusCode, 204, label);
      assert.equal(res.headers["Access-Control-Allow-Origin"], PREVIEW_ORIGIN, label);
      assert.equal(
        allowHeaderSet(res.headers["Access-Control-Allow-Headers"]).has("x-timezone"),
        true,
        `${label} Allow-Headers=${res.headers["Access-Control-Allow-Headers"]}`
      );
    }
  });
});
