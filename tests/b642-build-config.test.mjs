/**
 * B642 / B645b: preview build config names the files each function loads.
 * It does not force-include node_modules or tests, and it does not drop a check.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "vitest";
import { firstIncludeFiles, includeCovers } from "../scripts/check-function-bundles.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LINUX_CANVAS = "node_modules/@napi-rs/canvas-linux-x64-gnu/package.json";
const PDFJS = "node_modules/pdfjs-dist/legacy/build/pdf.mjs";

const PDFJS_ROUTES = [
  "api/adapt.js",
  "api/analyse-statements.js",
  "api/generate.js",
  "api/rewrite.js",
  "api/summarize-source.js",
  "api/revise-actions.js",
  "api/revise-actions-apply.js",
  "api/extract-draft-text.js",
  "api/source-relevance.js",
  "api/review-state.js",
  "api/health.js",
];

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
      assert.equal(fn.includeFiles.length <= 256, true, `${key} ${fn.includeFiles.length}`);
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
    assert.equal(vercel.installCommand, "npm ci");
    for (const route of PDFJS_ROUTES) {
      const include = firstIncludeFiles(vercel.functions, route);
      assert.equal(includeCovers(include, PDFJS), true, route);
      assert.equal(includeCovers(include, LINUX_CANVAS), true, route);
      assert.equal(includeCovers(include, "node_modules/@napi-rs/canvas/index.js"), true, route);
      assert.equal(includeCovers(include, "node_modules/xlsx/xlsx.mjs"), true, route);
    }
    assert.equal(includeCovers(firstIncludeFiles(vercel.functions, "api/export.js"), LINUX_CANVAS), false);
    assert.equal(includeCovers(firstIncludeFiles(vercel.functions, "api/account.js"), PDFJS), false);
    assert.equal(includeCovers(firstIncludeFiles(vercel.functions, "api/fetch-url.js"), PDFJS), false);
    assert.equal(includeCovers(vercel.functions["api/adapt.js"].includeFiles, "node_modules/pdfkit/js/data/Helvetica.afm"), false);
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
    assert.equal(pkg.scripts["check:bundles"], "node scripts/check-function-bundles.mjs");
    assert.equal(pkg.scripts["smoke:preview"], "node scripts/smoke-preview-endpoints.mjs");
    const ship = read("scripts/verify-ship.mjs");
    assert.equal(ship.includes('run("npm", ["test"])'), true);
    assert.equal(ship.includes('["--check", file]'), true);
    assert.equal(ship.includes("scripts/db/check-migration-coverage.mjs"), true);
  });
});
