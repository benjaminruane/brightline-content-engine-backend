/**
 * B670. Neon transfer cuts: past-finals SQL shape, autosave one read, local DB default.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "vitest";
import {
  PAST_FINAL_READ_SQL,
  candidatesFromRows,
  libraryFromCandidates,
  publicFinal,
  selectPastFinals,
} from "../lib/past-finals.mjs";
import { saveReviewState } from "../lib/db/review-state.mjs";
import {
  isDeployedVercel,
  resolveRouteDatabaseUrl,
  resolveScriptDatabaseUrl,
  wantsProductionDb,
} from "../lib/db/local-target.mjs";
import { runMigrations } from "../scripts/db/migrate.mjs";

function finalRow(overrides = {}) {
  const marked = typeof overrides.markedText === "string"
    ? overrides.markedText
    : "Valuation rose across the portfolio.";
  const versionId = overrides.versionId || "v1";
  return {
    review_id: overrides.reviewId || "q2",
    text_name: overrides.title || "Q2 investor letter",
    draft_text: overrides.draftText || "Draft fallback that must not replace an empty mark.",
    text_type: overrides.textType || "OTHER_UPDATE",
    output_type: overrides.outputType || "investor_letter",
    investments: overrides.investments || ["ABC Ltd"],
    portfolio_companies: overrides.portfolioCompanies || ["Port Co"],
    as_at: overrides.asAt || "30 June 2026",
    versions: [{ id: versionId, text: marked }],
    events: [{
      id: 1,
      action: "mark_final",
      createdAt: overrides.markedAt || "2026-07-01T00:00:00.000Z",
      versionId,
      redCount: 0,
    }],
    ...overrides.row,
  };
}

describe("B670 past-finals SQL", () => {
  test("SQL selects only marked version id and text, never review or analysis fields", () => {
    assert.match(PAST_FINAL_READ_SQL, /jsonb_build_object\(\s*'id',\s*v->>'id',\s*'text',\s*v->>'text'\s*\)/s);
    assert.match(PAST_FINAL_READ_SQL, /action = 'mark_final'/);
    assert.doesNotMatch(PAST_FINAL_READ_SQL, /state->'versions',\s*'\[\]'::jsonb\) as versions/);
    assert.doesNotMatch(PAST_FINAL_READ_SQL, /versions\[\]\.review|analysisResult|statementRows/);
    assert.equal(/->>'review'|analysisResult|statementRows/.test(PAST_FINAL_READ_SQL), false);
  });

  test("slim marked rows still feed selection, library and drafting outputs", () => {
    const rows = candidatesFromRows([
      finalRow({
        reviewId: "keep",
        markedText: "Norvane closed the round.",
        investments: ["Norvane"],
        asAt: "30 June 2026",
      }),
      finalRow({
        reviewId: "other",
        markedText: "Other closed.",
        investments: ["Other Co"],
        asAt: "31 March 2026",
      }),
    ], "day_month");
    const selected = selectPastFinals({
      candidates: rows,
      selfId: "",
      textType: "OTHER_UPDATE",
      investments: ["Norvane"],
      outputType: "investor_letter",
    });
    assert.equal(selected.length, 1);
    assert.equal(selected[0].reviewId, "keep");
    assert.deepEqual(publicFinal(selected[0]).investments, ["Norvane"]);
    const library = libraryFromCandidates(rows);
    assert.equal(library.length, 2);
    assert.equal(library.find((row) => row.reviewId === "keep").text, "Norvane closed the round.");
    assert.equal(rows[0].text.includes("Norvane"), true);
  });

  test("Generate and Rewrite still call loadPastFinalCandidates with PAST_FINAL_READ_SQL", () => {
    const draft = readFileSync(new URL("../lib/past-finals-draft.mjs", import.meta.url), "utf8");
    assert.match(draft, /PAST_FINAL_READ_SQL/);
    assert.match(draft, /loadPastFinalCandidates/);
    const generate = readFileSync(new URL("../api/generate.js", import.meta.url), "utf8");
    const rewrite = readFileSync(new URL("../api/rewrite.js", import.meta.url), "utf8");
    assert.match(generate, /beginPastFinals/);
    assert.match(rewrite, /beginPastFinals/);
  });
});

describe("B670 autosave one state read", () => {
  test("saveReviewState skips fetch when existingRow is passed", async () => {
    const calls = [];
    const store = new Map([
      [
        "review_ab12",
        {
          review_id: "review_ab12",
          owner_key: "owner_key_aaa",
          state: { draftText: "kept", sources: [{ text: "span one" }] },
          updated_at: new Date("2026-08-20T00:00:00.000Z"),
          account_id: "acc_1",
        },
      ],
    ]);
    const sql = {
      async query(text, params) {
        calls.push({ text, params });
        const normalised = String(text).toLowerCase().replace(/\s+/g, " ").trim();
        if (normalised.startsWith("select")) {
          throw new Error("save must not select when existingRow is passed");
        }
        if (normalised.startsWith("insert")) {
          return [{ review_id: params[0], updated_at: new Date("2026-08-21T08:00:00.000Z") }];
        }
        throw new Error(`unexpected query: ${text}`);
      },
    };
    const existing = store.get("review_ab12");
    const result = await saveReviewState(sql, {
      reviewId: "review_ab12",
      ownerKey: "owner_key_aaa",
      state: { draftText: "next", sources: [{ text: "span one" }] },
      accountId: "acc_1",
      existingRow: existing,
    });
    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    assert.match(String(calls[0].text), /insert into review_state/i);
  });

  test("POST /api/review-state passes existingRow into saveReviewState", () => {
    const source = readFileSync(new URL("../api/review-state.js", import.meta.url), "utf8");
    assert.match(source, /existingRow:\s*row/);
    assert.match(source, /fetchRow/);
  });
});

describe("B670 local database default", () => {
  test("local routes prefer preview unless USE_PRODUCTION_DB=1", () => {
    assert.equal(isDeployedVercel({ VERCEL_ENV: "production" }), false);
    assert.equal(isDeployedVercel({ VERCEL_ENV: "production", VERCEL: "1" }), false);
    assert.equal(isDeployedVercel({ VERCEL_ENV: "production", VERCEL_REGION: "fra1" }), true);
    assert.equal(isDeployedVercel({ VERCEL_ENV: "development", VERCEL: "1" }), false);
    assert.equal(wantsProductionDb({ USE_PRODUCTION_DB: "1" }), true);
    const preview = resolveRouteDatabaseUrl({
      PREVIEW_DATABASE_URL_UNPOOLED: "postgres://preview",
      DATABASE_URL: "postgres://production",
    });
    assert.equal(preview.label, "preview");
    assert.equal(preview.url, "postgres://preview");
    const forced = resolveRouteDatabaseUrl({
      USE_PRODUCTION_DB: "1",
      PREVIEW_DATABASE_URL_UNPOOLED: "postgres://preview",
      DATABASE_URL: "postgres://production",
    });
    assert.equal(forced.label, "production");
    assert.equal(forced.url, "postgres://production");
    const vercel = resolveRouteDatabaseUrl({
      VERCEL_ENV: "preview",
      VERCEL_REGION: "fra1",
      DATABASE_URL: "postgres://vercel-preview",
      PREVIEW_DATABASE_URL_UNPOOLED: "postgres://other",
    });
    assert.equal(vercel.url, "postgres://vercel-preview");
  });

  test("scripts print and default to preview; migrate needs USE_PRODUCTION_DB for production", async () => {
    const script = resolveScriptDatabaseUrl({
      PREVIEW_DATABASE_URL_UNPOOLED: "postgres://preview",
      DATABASE_URL_UNPOOLED: "postgres://production",
    });
    assert.equal(script.label, "preview");
    const order = [];
    const previewOnly = await runMigrations({
      productionUrl: "postgres://production",
      previewUrl: "postgres://preview",
      includeProduction: false,
      connect: (url) => ({ url }),
      log() {},
      warn() {},
      async apply(sql, { label }) {
        order.push(`${label}:${sql.url}`);
      },
    });
    assert.equal(previewOnly.exitCode, 0);
    assert.deepEqual(order, ["preview:postgres://preview"]);
    order.length = 0;
    const both = await runMigrations({
      productionUrl: "postgres://production",
      previewUrl: "postgres://preview",
      includeProduction: true,
      connect: (url) => ({ url }),
      log() {},
      warn() {},
      async apply(sql, { label }) {
        order.push(label);
      },
    });
    assert.equal(both.exitCode, 0);
    assert.deepEqual(order, ["production", "preview"]);
  });
});
