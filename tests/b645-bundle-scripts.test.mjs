/**
 * B645: the bundle check and the preview smoke agree on what "ok" means,
 * and the smoke list is every API route.
 */
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { formatBundlesOk, parseBundlesLine } from "../scripts/check-function-bundles.mjs";
import { classifyStatus, listSmokeRoutes, methodFor } from "../scripts/smoke-preview-endpoints.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function apiFiles() {
  const out = [];
  const apiDir = path.join(ROOT, "api");
  for (const name of readdirSync(apiDir)) {
    if (name.startsWith("_")) continue;
    if (name.endsWith(".js")) out.push(`api/${name}`);
    if (name === "cron") {
      for (const sub of readdirSync(path.join(apiDir, "cron"))) {
        if (sub.endsWith(".js") && !sub.startsWith("_")) out.push(`api/cron/${sub}`);
      }
    }
  }
  return out.sort();
}

describe("B645 bundle scripts", () => {
  test("smoke route list is every api js file and not _lib", () => {
    const routes = listSmokeRoutes(ROOT);
    const files = routes.map((route) => route.file).sort();
    assert.deepEqual(files, apiFiles());
    assert.equal(files.some((file) => file.includes("_lib")), false);
    assert.equal(methodFor("health.js"), "GET");
    assert.equal(methodFor("cron/langfuse-retention.js"), "GET");
    assert.equal(methodFor("analyse-statements.js"), "OPTIONS");
    const health = routes.find((route) => route.file === "api/health.js");
    assert.equal(health.method, "GET");
    assert.equal(health.path, "/api/health");
    const cron = routes.find((route) => route.file === "api/cron/langfuse-retention.js");
    assert.equal(cron.path, "/api/cron/langfuse-retention");
  });

  test("status classification passes the refusal set and fails 5xx and invocation failures", () => {
    for (const status of [200, 204, 400, 401, 403, 404, 405, 413]) {
      assert.equal(classifyStatus(status, ""), "pass", String(status));
    }
    assert.equal(classifyStatus(500, "nope"), "fail");
    assert.equal(classifyStatus(502, ""), "fail");
    assert.equal(classifyStatus(200, "FUNCTION_INVOCATION_FAILED"), "fail");
    assert.equal(classifyStatus(401, "{\"error\":\"FUNCTION_INVOCATION_FAILED\"}"), "fail");
  });

  test("check:bundles line parses", () => {
    const line = formatBundlesOk(42, 512.4 * 1024 * 1024);
    const parsed = parseBundlesLine(line);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.functions, 42);
    assert.match(line, /^BUNDLES OK 42 functions \d+\.\d MB$/);
    const literal = parseBundlesLine("BUNDLES OK 42 functions 512.4 MB");
    assert.equal(literal.totalMb, 512.4);
    const bad = parseBundlesLine("BUNDLES NOT OK api/adapt.func officeparser");
    assert.equal(bad.ok, false);
    assert.equal(bad.func, "api/adapt.func");
    assert.equal(bad.missing, "officeparser");
    assert.equal(parseBundlesLine("nothing"), null);
  });
});
