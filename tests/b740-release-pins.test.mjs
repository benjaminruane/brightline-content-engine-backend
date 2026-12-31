/**
 * B740. The release command rewrites version pins in tests.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { BACKEND_VERSION_PIN_FILES, rewriteVersionPins } from "../lib/release-pins.mjs";

test("rewriteVersionPins updates the health version pin and leaves other files alone", () => {
  const root = mkdtempSync(path.join(tmpdir(), "b740-pins-"));
  mkdirSync(path.join(root, "test"), { recursive: true });
  const pin = path.join(root, "test/b567-health-version.test.mjs");
  writeFileSync(pin, 'assert.equal(res.body.version, "0.9.18");\nassert.equal(other, "0.9.17");\n');
  const changed = rewriteVersionPins({
    root,
    fromVersion: "0.9.18",
    toVersion: "0.9.19",
  });
  assert.deepEqual(changed, ["test/b567-health-version.test.mjs"]);
  const text = readFileSync(pin, "utf8");
  assert.match(text, /0\.9\.19/);
  assert.match(text, /0\.9\.17/);
  assert.equal(text.includes("0.9.18"), false);
});

test("the live health pin names the current VERSION", () => {
  const version = readFileSync(new URL("../VERSION", import.meta.url), "utf8").trim();
  const pin = readFileSync(new URL("../test/b567-health-version.test.mjs", import.meta.url), "utf8");
  assert.equal(BACKEND_VERSION_PIN_FILES.includes("test/b567-health-version.test.mjs"), true);
  assert.match(pin, new RegExp(version.replaceAll(".", "\\.")));
});

test("the release script updates VERSION, pins, and snapshots before verify:ship", () => {
  const script = readFileSync(new URL("../scripts/release.mjs", import.meta.url), "utf8");
  assert.match(script, /rewriteVersionPins/);
  assert.match(script, /snapshots:update/);
  assert.match(script, /writeFileSync\(versionPath/);
  const shipAt = script.indexOf("verify:ship");
  const pinsAt = script.indexOf("rewriteVersionPins");
  const snapsAt = script.indexOf("snapshots:update");
  assert.equal(pinsAt > 0 && pinsAt < shipAt, true);
  assert.equal(snapsAt > 0 && snapsAt < shipAt, true);
});
