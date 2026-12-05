/**
 * B645b: the bundle check and the preview smoke agree on what "ok" means.
 * A module that resolves outside the isolated copy is missing.
 * A health 5xx fails at once.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { formatBundlesOk, outsideCopyMissing, parseBundlesLine } from "../scripts/check-function-bundles.mjs";
import {
  classifyStatus,
  decideHealthPoll,
  deployableSmokeTarget,
  listSmokeRoutes,
  methodFor,
} from "../scripts/smoke-preview-endpoints.mjs";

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

  test("health 5xx fails fast and a healthy older commit keeps waiting", () => {
    const crash = decideHealthPoll({ status: 500, text: "X".repeat(400), commit: "", want: "abc1234" });
    assert.equal(crash.action, "fail");
    assert.equal(crash.line, "SMOKE NOT OK /api/health 500");
    assert.equal(crash.body.length, 300);
    const invoked = decideHealthPoll({
      status: 200,
      text: `FUNCTION_INVOCATION_FAILED ${"y".repeat(400)}`,
      commit: "oldold1",
      want: "abc1234",
    });
    assert.equal(invoked.action, "fail");
    assert.equal(invoked.line, "SMOKE NOT OK /api/health 200");
    assert.equal(invoked.body.length, 300);
    assert.equal(invoked.body.startsWith("FUNCTION_INVOCATION_FAILED"), true);
    const older = decideHealthPoll({ status: 200, text: "{\"ok\":true}", commit: "oldold1", want: "abc1234" });
    assert.equal(older.action, "wait");
    const ready = decideHealthPoll({ status: 200, text: "{\"ok\":true}", commit: "abc1234", want: "abc1234" });
    assert.equal(ready.action, "ready");
  });

  test("smoke requires the pushed HEAD and fails when that commit will not deploy", () => {
    const skipped = deployableSmokeTarget({
      head: "ccccccc",
      commits: [
        { sha: "ccccccc", files: ["docs/BACKLOG.md", "scripts/diagnostic/b650/caution-repro.json", "tests/b650-reviewer-note-rules.test.mjs"] },
        { sha: "bbbbbbb", files: ["test/b543-general-text-type.test.mjs"] },
        { sha: "aaaaaaa", files: ["lib/qc/reading-contract.mjs"] },
      ],
    });
    assert.equal(skipped.sha, "ccccccc");
    assert.equal(skipped.head, "ccccccc");
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.fail, "SMOKE NOT OK /api/health HEAD ccccccc has no deployable changes, so preview will not show it");

    const headDeploys = deployableSmokeTarget({
      head: "ddddddd",
      commits: [
        { sha: "ddddddd", files: ["scripts/smoke-preview-endpoints.mjs"] },
        { sha: "aaaaaaa", files: ["lib/qc/reading-contract.mjs"] },
      ],
    });
    assert.equal(headDeploys.sha, "ddddddd");
    assert.equal(headDeploys.line, "");
    assert.equal(headDeploys.fail, "");
    assert.equal(headDeploys.skipped, false);
  });

  test("resolution outside the copy counts as missing", () => {
    const copy = mkdtempSync(path.join(os.tmpdir(), "b645b-"));
    try {
      const inside = path.join(copy, "inside.txt");
      writeFileSync(inside, "ok");
      assert.equal(outsideCopyMissing(inside, copy), null);
      const reason = outsideCopyMissing(path.join(ROOT, "package.json"), copy);
      assert.match(reason, /resolves outside the function copy/);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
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
