/**
 * B740. A local run with VERCEL_ENV=production and no USE_PRODUCTION_DB
 * targets preview. `.env.local` may also set VERCEL=1 from env pull.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "vitest";
import {
  isDeployedVercel,
  printDatabaseTarget,
  resolveRouteDatabaseUrl,
  resolveScriptDatabaseUrl,
} from "../lib/db/local-target.mjs";

const localPulled = {
  VERCEL: "1",
  VERCEL_ENV: "production",
  DATABASE_URL: "postgres://production",
  DATABASE_URL_UNPOOLED: "postgres://production-unpooled",
  PREVIEW_DATABASE_URL: "postgres://preview",
  PREVIEW_DATABASE_URL_UNPOOLED: "postgres://preview-unpooled",
};

describe("B740 local database target", () => {
  test("VERCEL_ENV=production without USE_PRODUCTION_DB targets preview", () => {
    assert.equal(isDeployedVercel(localPulled), false);
    const route = resolveRouteDatabaseUrl(localPulled);
    assert.equal(route.label, "preview");
    assert.equal(route.url, "postgres://preview");
    const script = resolveScriptDatabaseUrl(localPulled);
    assert.equal(script.label, "preview");
    assert.equal(script.url, "postgres://preview-unpooled");
  });

  test("USE_PRODUCTION_DB=1 selects production on a local run", () => {
    const env = { ...localPulled, USE_PRODUCTION_DB: "1" };
    const route = resolveRouteDatabaseUrl(env);
    assert.equal(route.label, "production");
    assert.equal(route.url, "postgres://production");
    const script = resolveScriptDatabaseUrl(env);
    assert.equal(script.label, "production");
    assert.equal(script.url, "postgres://production-unpooled");
  });

  test("a deployed Vercel function still keeps DATABASE_URL", () => {
    const production = resolveRouteDatabaseUrl({
      ...localPulled,
      VERCEL_REGION: "fra1",
    });
    assert.equal(production.url, "postgres://production");
    assert.equal(production.label, "production");
    const preview = resolveRouteDatabaseUrl({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      VERCEL_REGION: "fra1",
      DATABASE_URL: "postgres://vercel-preview",
      PREVIEW_DATABASE_URL_UNPOOLED: "postgres://other",
    });
    assert.equal(preview.url, "postgres://vercel-preview");
    assert.equal(preview.label, "preview");
  });

  test("print names preview and PRODUCTION", () => {
    const lines = [];
    printDatabaseTarget("preview", { log: (line) => lines.push(line) });
    printDatabaseTarget("production", { log: (line) => lines.push(line) });
    assert.deepEqual(lines, ["Database: preview", "Database: PRODUCTION"]);
  });

  test("a child local process with VERCEL_ENV=production targets preview", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
          import { resolveRouteDatabaseUrl } from "./lib/db/local-target.mjs";
          const resolved = resolveRouteDatabaseUrl({
            VERCEL: "1",
            VERCEL_ENV: "production",
            DATABASE_URL: "postgres://production",
            PREVIEW_DATABASE_URL_UNPOOLED: "postgres://preview",
          });
          if (resolved.label !== "preview" || resolved.url !== "postgres://preview") {
            console.error(JSON.stringify(resolved));
            process.exit(1);
          }
          process.stdout.write(resolved.label);
        `,
      ],
      { cwd: new URL("..", import.meta.url), encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(result.stdout, "preview");
  });
});
