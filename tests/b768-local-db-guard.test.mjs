/**
 * B768. A local run cannot open the production database unless
 * USE_PRODUCTION_DB=1. Deployed Vercel still keeps DATABASE_URL.
 */
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  isProductionConnectionString,
  printDatabaseTarget,
  refuseLocalProductionDatabase,
  resolveRouteDatabaseUrl,
} from "../lib/db/local-target.mjs";

const productionUrl =
  "postgresql://neondb_owner:x@ep-patient-butterfly-b2ux6fp3-pooler.c-6.eu-central-1.aws.neon.tech/neondb";
const previewUrl =
  "postgresql://neondb_owner:x@ep-withered-frost-b2nddfjl.c-6.eu-central-1.aws.neon.tech/neondb";
const developmentUrl =
  "postgresql://neondb_owner:x@ep-long-violet-b2j4nlwv-pooler.c-6.eu-central-1.aws.neon.tech/neondb";

describe("B768 local production database guard", () => {
  test("production host is recognised; preview and development hosts are not", () => {
    assert.equal(isProductionConnectionString(productionUrl), true);
    assert.equal(isProductionConnectionString(previewUrl), false);
    assert.equal(isProductionConnectionString(developmentUrl), false);
  });

  test("a local run refuses a production connection string unless USE_PRODUCTION_DB=1", () => {
    const env = {
      DATABASE_URL: productionUrl,
      PREVIEW_DATABASE_URL_UNPOOLED: previewUrl,
    };
    const fallback = resolveRouteDatabaseUrl({ DATABASE_URL: productionUrl });
    assert.equal(fallback.label, "production");
    assert.throws(
      () => refuseLocalProductionDatabase(fallback, env),
      /USE_PRODUCTION_DB=1/,
    );
    refuseLocalProductionDatabase(
      { url: productionUrl, label: "production" },
      { ...env, USE_PRODUCTION_DB: "1" },
    );
    refuseLocalProductionDatabase({ url: previewUrl, label: "preview" }, env);
    refuseLocalProductionDatabase({ url: developmentUrl, label: "production" }, env);
  });

  test("deployed Vercel production still keeps DATABASE_URL without the local flag", () => {
    refuseLocalProductionDatabase(
      { url: productionUrl, label: "production" },
      {
        VERCEL_ENV: "production",
        VERCEL_REGION: "fra1",
        DATABASE_URL: productionUrl,
      },
    );
  });

  test("print names PRODUCTION; a custom log stays plain for tests", () => {
    const lines = [];
    printDatabaseTarget("production", { log: (line) => lines.push(line) });
    assert.deepEqual(lines, ["Database: PRODUCTION"]);
  });
});
