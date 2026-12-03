/**
 * B639. Empty texts stay out of the list. A name is stored for the owner only
 * and does not move version, status, review, or last edited. The list reads
 * columns, not bodies. An earlier review is named by its version.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import { saveReviewState } from "../lib/db/review-state.mjs";
import { shouldInsertText } from "../lib/text-substance.mjs";
import {
  RENAME_TEXT_SQL,
  normaliseTextName,
  projectTextList,
  renameText,
  visibilityLabel,
} from "../lib/text-list-meta.mjs";
import { TEXTS_LIST_SQL, listTextsForAccount } from "../lib/texts-list.mjs";

const SECRET_SOURCE = "SECRET_SOURCE_BODY the full quarterly report";

function memoryDb(store) {
  let calls = 0;
  const writes = [];
  return {
    calls: () => calls,
    writes: () => writes,
    async query(sql, params) {
      calls += 1;
      const text = String(sql);
      if (text.includes("text_status_events")) {
        return store.events.filter((row) => row.account_id === params[0]);
      }
      if (text.includes("any($2")) {
        const ids = new Set(params[1]);
        return store.states.filter((row) => ids.has(row.review_id));
      }
      if (text.startsWith("update review_state")) {
        writes.push(text);
        const [reviewId, accountId, name] = params;
        const row = store.rows.find((item) => item.review_id === reviewId && item.account_id === accountId);
        if (!row) return [];
        row.text_name = name;
        return [{
          review_id: row.review_id,
          text_name: row.text_name,
          draft_head: row.draft_head,
          updated_at: row.updated_at,
        }];
      }
      if (text.includes("from review_state")) {
        return store.texts
          .filter((row) => row.account_id === params[0])
          .slice()
          .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      }
      throw new Error(`unexpected query: ${text}`);
    },
  };
}

function filled(fields) {
  return {
    account_id: "acct-a",
    review_id: "rev-1",
    text_name: null,
    updated_at: "2026-12-02T08:00:00.000Z",
    filled_at: "2026-12-02T08:00:00.000Z",
    word_count: 40,
    source_count: 1,
    output_type: "reporting_commentary",
    text_type: "DIRECT_INVESTMENT_EXIT",
    writing_for: "Ostara Capital",
    visibility: "Complete",
    draft_head: "Ostara European Mid-Market Fund II continued to compound in",
    version_label: "v2",
    reviewed_version: "v1",
    draft_matches: false,
    has_review: true,
    last_reviewed_at: "2026-12-01T02:00:00.000Z",
    final_edited: false,
    assessment_label: "Needs significant work",
    ...fields,
  };
}

test("the list query selects no draft body and no source contents", () => {
  assert.match(TEXTS_LIST_SQL, /from review_state r/);
  assert.match(TEXTS_LIST_SQL, /left join text_list/);
  assert.equal(TEXTS_LIST_SQL.includes("draftText"), false);
  assert.equal(TEXTS_LIST_SQL.includes("state->"), false);
  assert.equal(TEXTS_LIST_SQL.includes("analysisResult"), false);
  assert.equal(TEXTS_LIST_SQL.includes("sources"), false);
});

test("an empty text is hidden, and a text with any of words, sources or a review stays", async () => {
  const sql = memoryDb({
    texts: [
      filled({ review_id: "kept", word_count: 12, source_count: 0, has_review: false, last_reviewed_at: null, assessment_label: null, version_label: null, reviewed_version: null }),
      filled({ review_id: "empty", word_count: 0, source_count: 0, has_review: false, last_reviewed_at: null, assessment_label: null, draft_head: "", version_label: null, reviewed_version: null }),
      filled({ review_id: "sourced", word_count: 0, source_count: 2, has_review: false, last_reviewed_at: null, assessment_label: null }),
    ],
    events: [],
    states: [],
  });
  const list = await listTextsForAccount(sql, "acct-a");
  assert.deepEqual(list.map((row) => row.reviewId).sort(), ["kept", "sourced"]);
});

test("stored fields, source counts, visibility, text type, and no source text", () => {
  assert.equal(visibilityLabel(""), null);
  assert.equal(visibilityLabel("complete"), "Complete");
  assert.equal(visibilityLabel("public"), "Public");
  assert.equal(visibilityLabel("both"), "Both");
  assert.equal(visibilityLabel("internal"), "internal");
  const none = projectTextList({ draftText: "", sources: [], versionType: "" });
  const one = projectTextList({
    draftText: "Hello there",
    sources: [{ name: "Brief", text: SECRET_SOURCE }],
    scenario: "DIRECT_INVESTMENT_EXIT",
    selectedTypes: ["investor_letter"],
    versionType: "public",
  });
  const three = projectTextList({
    draftText: "Hello",
    sources: [{ text: SECRET_SOURCE }, { text: "b" }, { text: "c" }],
    versionType: "both",
  });
  assert.equal(none.sourceCount, 0);
  assert.equal(none.visibility, null);
  assert.equal(none.textType, null);
  assert.equal(one.sourceCount, 1);
  assert.equal(one.textType, "DIRECT_INVESTMENT_EXIT");
  assert.equal(one.outputType, "investor_letter");
  assert.equal(one.visibility, "Public");
  assert.equal(three.sourceCount, 3);
  assert.equal(three.visibility, "Both");
  assert.equal(JSON.stringify(three).includes(SECRET_SOURCE), false);
});

test("the list returns the name and the earlier-version marker, in two queries", async () => {
  const texts = [filled({ review_id: "named", text_name: "Harbour note" })];
  for (let i = 0; i < 199; i += 1) {
    texts.push(filled({
      review_id: `rev-${i}`,
      text_name: null,
      updated_at: `2026-11-01T00:${String(i % 60).padStart(2, "0")}:00.000Z`,
      version_label: "v1",
      reviewed_version: "v1",
      draft_matches: true,
      assessment_label: "Ready",
    }));
  }
  const sql = memoryDb({ texts, events: [], states: [] });
  const list = await listTextsForAccount(sql, "acct-a");
  assert.equal(sql.calls(), 2);
  assert.equal(list.length, 200);
  const named = list.find((row) => row.reviewId === "named");
  assert.equal(named.title, "Harbour note");
  assert.equal(named.name, "Harbour note");
  assert.equal(named.textType, "DIRECT_INVESTMENT_EXIT");
  assert.equal(named.outputType, "reporting_commentary");
  assert.equal(named.visibility, "Complete");
  assert.equal(named.sourceCount, 1);
  assert.equal(named.assessment, "Needs significant work");
  assert.equal(named.assessmentVersion, "v1");
  assert.equal(named.version, "v2");
  assert.equal(named.status, "Draft");
  assert.equal(JSON.stringify(list).includes(SECRET_SOURCE), false);
});

test("a row that is not filled yet is computed on its own, and the others are not", async () => {
  const sql = memoryDb({
    texts: [
      filled({ review_id: "ready" }),
      { account_id: "acct-a", review_id: "old", updated_at: "2026-10-01T00:00:00.000Z", text_name: null, filled_at: null },
    ],
    events: [],
    states: [{
      review_id: "old",
      state: {
        draftText: "A saved paragraph",
        sources: [{ text: SECRET_SOURCE }],
        scenario: "GENERAL",
        selectedTypes: ["press_release"],
        versionType: "public",
        versions: [{ id: "v1", versionNumber: 1, text: "A saved paragraph", meta: { actionLabel: "" } }],
      },
    }],
  });
  const list = await listTextsForAccount(sql, "acct-a");
  assert.equal(sql.calls(), 3);
  const old = list.find((row) => row.reviewId === "old");
  assert.equal(old.title, "A saved paragraph");
  assert.equal(old.sourceCount, 1);
  assert.equal(old.textType, "GENERAL");
  assert.equal(old.outputType, "press_release");
  assert.equal(old.visibility, "Public");
  assert.equal(JSON.stringify(old).includes(SECRET_SOURCE), false);
});

test("a name saves, validates, reverts when empty, and stays on this account", async () => {
  assert.deepEqual(normaliseTextName("  Harbour note  "), { ok: true, name: "Harbour note" });
  assert.deepEqual(normaliseTextName("   "), { ok: true, name: null });
  assert.deepEqual(normaliseTextName("x".repeat(80)), { ok: true, name: "x".repeat(80) });
  assert.equal(normaliseTextName("x".repeat(81)).ok, false);
  assert.equal(normaliseTextName(null).reason, "name_invalid");
  assert.equal(RENAME_TEXT_SQL.includes("updated_at ="), false);
  assert.equal(RENAME_TEXT_SQL.includes("set state"), false);

  const updatedAt = "2026-12-01T00:00:00.000Z";
  const state = { draftText: "Ostara European Mid-Market Fund II continued to compound in", versions: [{ id: "v3", versionNumber: 3 }] };
  const store = {
    rows: [{
      account_id: "acct-a",
      review_id: "rev-final",
      text_name: null,
      draft_head: "Ostara European Mid-Market Fund II continued to compound in",
      updated_at: updatedAt,
      state,
    }],
    texts: [],
    events: [{ id: 1, account_id: "acct-a", review_id: "rev-final", action: "mark_final" }],
    states: [],
  };
  const sql = memoryDb(store);
  const other = await renameText(sql, { reviewId: "rev-final", accountId: "acct-b", name: "Stolen" });
  assert.equal(other.ok, false);
  assert.equal(store.rows[0].text_name, null);
  assert.equal(store.rows[0].state, state);
  const renamed = await renameText(sql, { reviewId: "rev-final", accountId: "acct-a", name: "Harbour note" });
  assert.equal(renamed.ok, true);
  assert.equal(renamed.name, "Harbour note");
  assert.equal(store.rows[0].updated_at, updatedAt);
  assert.equal(store.rows[0].state, state);
  assert.equal(store.events.length, 1);
  assert.equal(store.events[0].action, "mark_final");
  const reverted = await renameText(sql, { reviewId: "rev-final", accountId: "acct-a", name: null });
  assert.equal(reverted.name, null);
  assert.equal(store.rows[0].text_name, null);
  assert.equal(store.rows[0].updated_at, updatedAt);
});

test("a new empty text is not inserted, and an existing empty text still saves", async () => {
  assert.equal(shouldInsertText({ draftText: "", sources: [] }), false);
  assert.equal(shouldInsertText({ draftText: "One word", sources: [] }), true);
  assert.equal(shouldInsertText({ draftText: "", sources: [{ name: "Brief" }] }), true);
  assert.equal(shouldInsertText({ draftText: "", sources: [], lastAnalysedAt: "2026-12-01T00:00:00.000Z" }), true);
  assert.equal(shouldInsertText({ draft: "hello" }), true);

  const writes = [];
  const sql = {
    async query(text, params) {
      const normalised = String(text).toLowerCase();
      if (normalised.includes("select")) {
        return params[0] === "review_existing" ? [{ review_id: "review_existing", account_id: "acct-a", owner_key: "owner_key_aaa", state: { draftText: "kept" } }] : [];
      }
      writes.push(params[0]);
      return [{ review_id: params[0], updated_at: "2026-12-03T00:00:00.000Z" }];
    },
  };
  const skipped = await saveReviewState(sql, {
    reviewId: "review_new_empty",
    ownerKey: "owner_key_aaa",
    accountId: "acct-a",
    state: { draftText: "", sources: [] },
  });
  assert.equal(skipped.skipped, true);
  assert.equal(writes.includes("review_new_empty"), false);
  const updated = await saveReviewState(sql, {
    reviewId: "review_existing",
    ownerKey: "owner_key_aaa",
    accountId: "acct-a",
    state: { draftText: "", sources: [] },
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.skipped, undefined);
  assert.equal(writes.includes("review_existing"), true);
});
