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
  test("functions include runtime trees and do not force-include tests", () => {
    const vercel = JSON.parse(read("vercel.json"));
    const expected = "{node_modules/**,lib/**}";
    for (const key of ["api/*.js", "api/cron/langfuse-retention.js"]) {
      const fn = vercel.functions[key];
      assert.equal(fn.includeFiles, expected);
      assert.equal(fn.includeFiles.includes("tests"), false);
      assert.equal(fn.maxDuration, 300);
      assert.equal(fn.excludeFiles, "node_modules/{tesseract.js,tesseract.js-core}/**");
    }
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
