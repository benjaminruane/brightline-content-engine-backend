/**
 * B642: preview build config may drop test files from the function bundle
 * and may skip a tests-only push. It may not drop a check.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(path.join(ROOT, rel), "utf8");
}

describe("B642 build config", () => {
  test("functions trace imports and name the dynamic loads, and do not force-include node_modules or tests", () => {
    const vercel = JSON.parse(read("vercel.json"));
    const base = "{lib/**,VERSION,node_modules/@clerk/backend/**}";
    const blanket = /(^|[{,])node_modules\/\*\*/;
    for (const [key, fn] of Object.entries(vercel.functions)) {
      assert.equal(fn.maxDuration, 300, key);
      assert.equal(fn.excludeFiles, "node_modules/{tesseract.js,tesseract.js-core}/**", key);
      assert.equal(blanket.test(fn.includeFiles), false, key);
      assert.equal(fn.includeFiles.includes("tests"), false, key);
      assert.equal(fn.includeFiles.includes("lib/**"), true, key);
      assert.equal(fn.includeFiles.length <= 256, true, key);
    }
    assert.equal(vercel.functions["api/*.js"].includeFiles, base);
    assert.equal(vercel.functions["api/cron/langfuse-retention.js"].includeFiles, base);
    assert.equal(vercel.functions["api/adapt.js"].includeFiles.includes("officeparser"), true);
    assert.equal(vercel.functions["api/adapt.js"].includeFiles.includes("openai"), true);
    assert.equal(vercel.functions["api/export.js"].includeFiles.includes("pdfkit"), true);
    assert.equal(vercel.functions["api/export.js"].includeFiles.includes("officeparser"), false);
    assert.equal(vercel.functions["api/health.js"].includeFiles.includes("db/migrations/**"), true);
    assert.equal(vercel.functions["api/fetch-url.js"].includeFiles.includes("jsdom"), true);
    assert.equal(vercel.functions["api/account-claim.js"], undefined);
  });

  test("ignoreCommand skips docs, diagnostic scripts, test, and tests, and still builds release", () => {
    const vercel = JSON.parse(read("vercel.json"));
    const command = vercel.ignoreCommand;
    assert.equal(command.startsWith('[ "$VERCEL_GIT_COMMIT_REF" = "release" ] && exit 1;'), true);
    for (const exclusion of [":!docs", ":!scripts/diagnostic", ":!test", ":!tests"]) {
      assert.equal(command.includes(exclusion), true, exclusion);
    }
    assert.equal(vercel.installCommand, "npm ci");
  });

  test("ship checks are still present", () => {
    const pkg = JSON.parse(read("package.json"));
    assert.equal(pkg.scripts.test, "vitest run");
    assert.equal(pkg.scripts["verify:ship"], "node scripts/verify-ship.mjs");
    const ship = read("scripts/verify-ship.mjs");
    assert.equal(ship.includes('run("npm", ["test"])'), true);
    assert.equal(ship.includes('["--check", file]'), true);
    assert.equal(ship.includes("scripts/db/check-migration-coverage.mjs"), true);
  });
});
