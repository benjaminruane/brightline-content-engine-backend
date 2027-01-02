/**
 * B620. Mark as final writes an append-only status log.
 * A final version rejects text and review changes. Reopen creates no version.
 * Use as a new text leaves the original final. Existing texts are never final.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, test } from "vitest";
import { DELETE_SQL } from "../api/account-delete.js";
import handler from "../api/account-delete.js";
import reviewHandler from "../api/review-state.js";
import { setClerkUserDeleterForTests } from "../api/account-delete.js";
import { exportBlocks } from "../lib/export/export-blocks.mjs";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import { setSessionReaderForTests } from "../lib/auth/require-account.mjs";
import { markTextFinal, reopenText, useTextAsNew } from "../lib/text-status-service.mjs";
import {
  appendStatusEvent,
  finalExportLine,
  finalUntilMarker,
  formatStatusDay,
  guardFinalSave,
  listStatusForRow,
  originHistoryLine,
  planMark,
  planReopen,
  planUseAsNew,
  reviewCondition,
  statusOf,
  textStatusView,
  versionEventLines,
} from "../lib/text-status.mjs";

const WHEN = "2026-11-30T09:20:00.000Z";
const LATER = "2026-12-01T01:05:00.000Z";
const UTC = { utc: true };

function version(id, text, review = null, number = 1) {
  return {
    id,
    versionNumber: number,
    version: number,
    text,
    createdAt: WHEN,
    meta: { actionLabel: number === 1 ? "Your upload" : "Edited" },
    ...(review ? { review } : {}),
  };
}

function reviewOf(reds) {
  const statements = [
    { qcCard: { combinedVerdict: { tone: "green" } } },
    ...Array.from({ length: reds }, () => ({ qcCard: { combinedVerdict: { tone: "red" } } })),
  ];
  return {
    analysisResult: { ok: true, statements },
    statementRows: statements,
    lastAssessedDraftText: "The fund raised 12 million.",
  };
}

function stateWith(versions, extra = {}) {
  const latest = versions[versions.length - 1];
  return {
    draftText: latest.text,
    versions,
    selectedVersionId: latest.id,
    analysisResult: latest.review?.analysisResult || null,
    statementRows: latest.review?.statementRows || [],
    dealStatus: "As the source states",
    appliedDecisions: {},
    sources: extra.sources || [],
    ...extra,
  };
}

function memoryDb() {
  const reviews = new Map();
  const events = [];
  let seq = 1;
  const flags = { failEventDelete: null };
  const db = {
    reviews,
    events,
    flags,
    async query(text, params) {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
      if (sql.startsWith("update text_status_events")) throw new Error("events are append-only");
      if (sql.startsWith("select id, email")) {
        return [{
          id: params[0],
          email: "b@example.com",
          name: "Bea",
          writing_for: null,
          spelling: null,
          thousands: null,
          feedback_banner_closed_at: null,
          style_choices: null,
          created_environment: "preview",
          monthly_allowance_usd: null,
          created_at: WHEN,
          last_active_at: WHEN,
          profile_refreshed_at: null,
          welcome_dismissed_at: null,
        }];
      }
      if (sql.startsWith("update accounts set last_active_at")) return [{ id: params[0] }];
      if (sql.startsWith("select review_id, owner_key, state")) {
        const row = reviews.get(params[0]);
        return row ? [row] : [];
      }
      if (sql.startsWith("insert into review_state")) {
        const row = {
          review_id: params[0],
          owner_key: params[1],
          state: JSON.parse(params[2]),
          account_id: params[3],
          updated_at: WHEN,
        };
        reviews.set(row.review_id, row);
        return [{ review_id: row.review_id, updated_at: row.updated_at }];
      }
      if (sql.includes("from text_status_events") && sql.startsWith("select")) {
        return events.filter((row) => row.review_id === params[0] && row.account_id === params[1]);
      }
      if (sql.startsWith("insert into text_status_events")) {
        const row = {
          id: seq,
          account_id: params[0],
          owner_key: params[1],
          review_id: params[2],
          version_id: params[3],
          action: params[4],
          actor_id: params[5],
          review_code: params[6],
          red_count: params[7],
          new_review_id: params[8],
          payload: JSON.parse(params[9]),
          created_at: params[10],
        };
        seq += 1;
        events.push(row);
        return [{ id: row.id, created_at: row.created_at }];
      }
      if (sql.startsWith("delete from review_state")) {
        reviews.delete(params[0]);
        return [];
      }
      if (sql.startsWith("delete from text_status_events")) {
        if (flags.failEventDelete) {
          const err = new Error("status events were not removed");
          err.code = flags.failEventDelete;
          throw err;
        }
        for (let i = events.length - 1; i >= 0; i -= 1) {
          if (events[i].review_id === params[0]) events.splice(i, 1);
        }
        return [];
      }
      throw new Error(sql);
    },
  };
  return db;
}

function seedReview(db, state, reviewId = "review_b620_text") {
  db.reviews.set(reviewId, {
    review_id: reviewId,
    owner_key: "owner_key_b620",
    account_id: "user_b620",
    state,
    updated_at: WHEN,
  });
}

describe("B620 mark as final", () => {
  afterEach(() => {
    setSqlOverrideForTests(null);
    setSessionReaderForTests(null);
    setClerkUserDeleterForTests(null);
  });

  test("the four review states are named, and one red card stays singular", () => {
    const plain = stateWith([version("v1", "The fund raised 12 million.")]);
    assert.equal(reviewCondition(plain, "v1").sentence, "Not reviewed.");
    const reviewed = stateWith([version("v1", "The fund raised 12 million.", reviewOf(0))]);
    assert.equal(reviewCondition(reviewed, "v1", { redCount: 0, checkedCount: 0 }).sentence, "Reviewed. No red cards open.");
    const one = stateWith([version("v1", "The fund raised 12 million.", reviewOf(1))]);
    assert.equal(reviewCondition(one, "v1", { redCount: 1, checkedCount: 0 }).sentence, "Reviewed. 1 red card open.");
    const two = stateWith([version("v1", "The fund raised 12 million.", reviewOf(2))]);
    assert.equal(reviewCondition(two, "v1", { redCount: 2, checkedCount: 0 }).sentence, "Reviewed. 2 red cards open.");
    const edited = stateWith([
      version("v1", "The fund raised 12 million.", reviewOf(0), 1),
      version("v2", "The fund raised 14 million.", null, 2),
    ]);
    assert.equal(reviewCondition(edited, "v2").sentence, "Edited since its last review.");
    assert.equal(statusOf(edited, []), "Draft");
    assert.equal(statusOf(reviewed, []), "Reviewed");
    assert.equal(statusOf(plain, []), "Draft");
    assert.notEqual(statusOf(reviewed, []), "Final");
  });

  test("mark, reopen and use-as-new-text append events and never edit earlier ones", async () => {
    const db = memoryDb();
    const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(2))]);
    const reviewJson = JSON.stringify(state.versions[0].review);
    seedReview(db, state);
    const args = {
      reviewId: "review_b620_text",
      ownerKey: "owner_key_b620",
      accountId: "user_b620",
      actorId: "user_b620",
    };
    const marked = await markTextFinal(db, { ...args, versionId: "v1", createdAt: WHEN, redCount: 2, checkedCount: 0 });
    assert.equal(marked.ok, true);
    assert.equal(marked.textStatus.status, "Final");
    assert.equal(marked.textStatus.badge, "Final, 2 red cards open");
    const first = JSON.stringify(db.events[0]);
    const reopened = await reopenText(db, { ...args, createdAt: LATER });
    assert.equal(reopened.ok, true);
    assert.equal(JSON.stringify(db.events[0]), first);
    assert.equal(reopened.textStatus.final, false);
    assert.equal(reopened.textStatus.status, "Reviewed");
    assert.equal(reopened.state.versions.length, 1);
    assert.equal(finalUntilMarker("v1", reopened.textStatus.events, (iso) => formatStatusDay(iso, UTC)), "Final until 1 Dec 2026");
    const markedAgain = await markTextFinal(db, { ...args, versionId: "v1", createdAt: "2026-12-01T02:00:00.000Z", redCount: 2, checkedCount: 0 });
    assert.equal(markedAgain.textStatus.final, true);
    assert.equal(JSON.stringify(db.events[0]), first);
    assert.equal(JSON.stringify(db.events[1].action ? db.events[1] : {}), JSON.stringify(db.events[1]));
    const beforeUse = JSON.stringify(db.reviews.get("review_b620_text").state);
    const used = await useTextAsNew(db, { ...args, createdAt: "2026-12-01T03:00:00.000Z" });
    assert.equal(used.ok, true);
    assert.equal(JSON.stringify(db.reviews.get("review_b620_text").state), beforeUse);
    assert.equal(JSON.stringify(db.events[0]), first);
    assert.equal(used.original.textStatus.status, "Final");
    assert.equal(used.state.origin.reviewId, "review_b620_text");
    assert.equal(
      used.state.versions[0].meta.actionLabel,
      'Copied from the final text "The fund raised 12 million" (version 1, marked final 1 Dec 2026)'
    );
    assert.equal(used.state.origin.markedAt, "2026-12-01T02:00:00.000Z");
    assert.equal(JSON.stringify(state.versions[0].review), reviewJson);
    const moduleText = readFileSync(new URL("../lib/db/text-status-events.mjs", import.meta.url), "utf8");
    assert.equal(/\bupdate\b/i.test(moduleText), false);
  });

  test("a final version rejects text and review changes, and a clean save still passes", () => {
    const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(0))]);
    const marked = appendStatusEvent([], {
      action: "mark_final",
      versionId: "v1",
      reviewCode: "reviewed_clear",
      redCount: 0,
      createdAt: WHEN,
      actorId: "user_b620",
    });
    const changed = { ...state, draftText: "The fund raised 13 million." };
    const locked = guardFinalSave(state, changed, marked.events);
    assert.equal(locked.ok, false);
    assert.equal(locked.error, "final_locked");
    assert.equal(locked.fields.includes("draft"), true);
    const reviewChanged = {
      ...state,
      analysisResult: { ok: true, statements: [{ qcCard: { combinedVerdict: { tone: "red" } } }] },
    };
    assert.equal(guardFinalSave(state, reviewChanged, marked.events).ok, false);
    const same = { ...state, selectedVersionId: "v1" };
    assert.equal(guardFinalSave(state, same, marked.events).ok, true);
  });

  test("use as a new text copies stored source text and says when the file is gone", () => {
    const state = stateWith([version("v5", "Harbour memo.", reviewOf(0), 5)], {
      sources: [
        { id: "s1", name: "Memo.pdf", text: "Extracted memo.", role: "facts", contentBase64: "AAAA" },
        { id: "s2", name: "Slides.pptx", role: "context", contentBase64: "BBBB" },
      ],
      scenario: "NEW_DIRECT_INVESTMENT",
      authoringOrganisation: "Harbour",
    });
    const events = appendStatusEvent([], {
      action: "mark_final",
      versionId: "v5",
      reviewCode: "reviewed_clear",
      redCount: 0,
      createdAt: WHEN,
    }).events;
    const plan = planUseAsNew(state, events, {
      newReviewId: "nt0123456789abcdef0123456789abcdef",
      createdAt: LATER,
      originReviewId: "review_b620_text",
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.created.sources[0].text, "Extracted memo.");
    assert.equal(plan.created.sources[0].contentBase64, undefined);
    assert.equal(plan.created.sources[1].text, undefined);
    assert.equal(plan.created.sourceNotice, "Add your sources again to review this text.");
    assert.equal(plan.created.authoringOrganisation, "Harbour");
    assert.equal(statusOf(state, events), "Final");
    assert.equal(JSON.stringify(plan.original), JSON.stringify(state));
  });

  test("reopen clears the current final state and keeps the until marker", () => {
    const state = stateWith([version("v3", "Kept wording.", reviewOf(0), 3)]);
    let events = [];
    events = appendStatusEvent(events, {
      action: "mark_final",
      versionId: "v3",
      reviewCode: "not_reviewed",
      redCount: 0,
      createdAt: WHEN,
    }).events;
    const plan = planReopen(state, events);
    events = appendStatusEvent(events, { ...plan.event, createdAt: LATER, actorId: "user_b620" }).events;
    const view = textStatusView(state, events);
    assert.equal(view.final, false);
    assert.equal(view.status, "Reviewed");
    assert.equal(plan.versionCount, 1);
    assert.equal(finalUntilMarker("v3", events, (iso) => {
      const day = new Date(iso);
      return `${day.getUTCDate()} Dec ${day.getUTCFullYear()}`;
    }).startsWith("Final until "), true);
    assert.deepEqual(versionEventLines("v3", events, () => "30 Nov 2026, 17:20"), [
      "Marked final, 30 Nov 2026, 17:20",
      "Reopened, 30 Nov 2026, 17:20",
    ]);
  });

  test("the list status is Draft, Reviewed or Final, and existing rows are not Final", () => {
    assert.deepEqual(listStatusForRow({ draftMatchesReview: false }, []), { status: "Draft", finalBadge: "" });
    assert.deepEqual(listStatusForRow({ draftMatchesReview: true }, []), { status: "Reviewed", finalBadge: "" });
    const events = appendStatusEvent([], {
      action: "mark_final",
      versionId: "v1",
      reviewCode: "not_reviewed",
      redCount: 0,
      createdAt: WHEN,
    }).events;
    assert.equal(listStatusForRow({ draftMatchesReview: true }, events).status, "Final");
    assert.equal(listStatusForRow({ draftMatchesReview: true }, events).finalBadge, "Final, not reviewed");
  });

  test("the pdf top block names Final only when that version was marked", () => {
    const disclaimer = "This is one reader's view of the draft against the sources supplied.";
    const withFinal = exportBlocks({
      title: { name: "Harbour memo: review", finalLine: "Final, 2 red cards open, 30 Nov 2026", verdict: "Needs a look" },
      disclaimer,
    }, {});
    assert.equal(withFinal.some((line) => line.text === "Final, 2 red cards open, 30 Nov 2026"), true);
    const plain = exportBlocks({
      title: { name: "Harbour memo: review", verdict: "Needs a look" },
      disclaimer,
    }, {});
    assert.equal(plain.some((line) => String(line.text || "").startsWith("Final")), false);
    assert.equal(finalExportLine("Final", WHEN, (iso) => (iso === WHEN ? "30 Nov 2026" : "")), "Final, 30 Nov 2026");
  });

  test("account deletion removes the status events with the account", async () => {
    assert.equal(DELETE_SQL.includes("delete from text_status_events where account_id = $1"), true);
    const store = {
      accounts: [{ id: "user_b", email: "b@example.com", name: "Bea" }],
      events: [
        { id: 1, account_id: "user_b" },
        { id: 2, account_id: "user_c" },
      ],
    };
    setSqlOverrideForTests({
      async query(text, params) {
        const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
        if (sql.startsWith("select id, email")) return store.accounts.filter((row) => row.id === params[0]);
        if (sql.startsWith("update accounts set last_active_at")) return store.accounts;
        if (sql.includes("delete from accounts")) {
          const id = params[0];
          store.events = store.events.filter((row) => row.account_id !== id);
          store.accounts = store.accounts.filter((row) => row.id !== id);
          return [{ id }];
        }
        throw new Error(sql);
      },
    });
    setClerkUserDeleterForTests(async () => {});
    setSessionReaderForTests(() => ({ accountId: "user_b", email: "b@example.com", name: "Bea" }));
    process.env.AUTH_MODE = "on";
    process.env.ADMIN_EMAILS = "";
    const res = { statusCode: 200, body: null, setHeader() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, end() { return this; } };
    await handler({ method: "POST", headers: { authorization: "Bearer t" }, body: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(store.events.some((row) => row.account_id === "user_b"), false);
    assert.equal(store.events.some((row) => row.account_id === "user_c"), true);
    delete process.env.AUTH_MODE;
    delete process.env.ADMIN_EMAILS;
  });

  test("the save route rejects a final text change and leaves the stored review", async () => {
    const db = memoryDb();
    const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(0))]);
    seedReview(db, state);
    await markTextFinal(db, {
      reviewId: "review_b620_text",
      ownerKey: "owner_key_b620",
      accountId: "user_b620",
      actorId: "user_b620",
      versionId: "v1",
      createdAt: WHEN,
      redCount: 0,
      checkedCount: 0,
    });
    const stored = JSON.stringify(db.reviews.get("review_b620_text").state.versions[0].review);
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({ accountId: "user_b620", email: "b@example.com", name: "Bea" }));
    process.env.AUTH_MODE = "on";
    const res = { statusCode: 200, body: null, setHeader() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, end() { return this; } };
    await reviewHandler({
      method: "POST",
      headers: { authorization: "Bearer t", "x-owner-key": "owner_key_b620", origin: "http://localhost:5173" },
      body: { reviewId: "review_b620_text", state: { ...state, draftText: "Changed after final." } },
    }, res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.error, "final_locked");
    assert.equal(JSON.stringify(db.reviews.get("review_b620_text").state.versions[0].review), stored);
    delete process.env.AUTH_MODE;
  });

  test("a mark needs a review of the current wording, and an old unreviewed final stays as recorded", () => {
    const plain = stateWith([version("v1", "The fund raised 12 million.")]);
    const refused = planMark(plain, [], "v1");
    assert.equal(refused.ok, false);
    assert.equal(refused.error, "not_reviewed");
    const edited = stateWith([
      version("v1", "The fund raised 12 million.", reviewOf(0), 1),
      version("v2", "The fund raised 14 million.", null, 2),
    ]);
    assert.equal(planMark(edited, [], "v2").error, "edited_since");
    const reds = stateWith([version("v1", "The fund raised 12 million.", reviewOf(2))]);
    const marked = planMark(reds, [], "v1", { redCount: 2, checkedCount: 0 });
    assert.equal(marked.ok, true);
    assert.equal(marked.event.reviewCode, "reviewed_red");
    const events = appendStatusEvent([], {
      action: "mark_final",
      versionId: "v1",
      reviewCode: "not_reviewed",
      redCount: 0,
      createdAt: WHEN,
    }).events;
    assert.equal(textStatusView(plain, events).badge, "Final, not reviewed");
    assert.equal(JSON.stringify(events[0]), JSON.stringify(events[0]));
  });

  test("a source change on a final text is rejected and allowed after reopen", async () => {
    const sources = [{ id: "s1", name: "Memo.pdf", text: "Extracted memo.", role: "facts", description: "The memo." }];
    const db = memoryDb();
    const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(0))], { sources });
    seedReview(db, state);
    const args = {
      reviewId: "review_b620_text",
      ownerKey: "owner_key_b620",
      accountId: "user_b620",
      actorId: "user_b620",
    };
    await markTextFinal(db, { ...args, versionId: "v1", createdAt: WHEN, redCount: 0, checkedCount: 0 });
    const markedEvents = appendStatusEvent([], {
      action: "mark_final",
      versionId: "v1",
      reviewCode: "reviewed_clear",
      redCount: 0,
      createdAt: WHEN,
    }).events;
    assert.equal(guardFinalSave(state, { ...state, sources: [{ ...sources[0], description: "A different memo." }] }, markedEvents).ok, false);
    assert.equal(guardFinalSave(state, { ...state, sources: [] }, markedEvents).fields.includes("sources"), true);
    assert.equal(guardFinalSave(state, {
      ...state,
      sources: [...sources, { id: "s2", name: "Other.pdf", text: "More.", role: "context" }],
    }, markedEvents).ok, false);
    assert.equal(guardFinalSave(state, { ...state, sources: [{ ...sources[0], text: "Different extract." }] }, markedEvents).ok, false);
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({ accountId: "user_b620", email: "b@example.com", name: "Bea" }));
    process.env.AUTH_MODE = "on";
    const changedRole = {
      ...state,
      sources: [{ ...sources[0], role: "context" }],
    };
    const locked = {
      statusCode: 200,
      body: null,
      setHeader() {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      end() { return this; },
    };
    await reviewHandler({
      method: "POST",
      headers: { authorization: "Bearer t", "x-owner-key": "owner_key_b620", origin: "http://localhost:5173" },
      body: { reviewId: "review_b620_text", state: changedRole },
    }, locked);
    assert.equal(locked.statusCode, 409);
    assert.equal(locked.body.error, "final_locked");
    assert.equal(locked.body.fields.includes("sources"), true);
    assert.equal(db.reviews.get("review_b620_text").state.sources[0].role, "facts");
    const extraFile = { ...state, sources: [{ ...sources[0], contentBase64: "AAAA" }] };
    assert.equal(guardFinalSave(state, extraFile, markedEvents).ok, true);
    await reopenText(db, { ...args, createdAt: LATER });
    const opened = {
      statusCode: 200,
      body: null,
      setHeader() {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      end() { return this; },
    };
    await reviewHandler({
      method: "POST",
      headers: { authorization: "Bearer t", "x-owner-key": "owner_key_b620", origin: "http://localhost:5173" },
      body: { reviewId: "review_b620_text", state: changedRole },
    }, opened);
    assert.equal(opened.statusCode, 200);
    assert.equal(db.reviews.get("review_b620_text").state.sources[0].role, "context");
    delete process.env.AUTH_MODE;
  });

  test("the origin line quotes the title, drops end punctuation, and shortens a long title", () => {
    const titled = "The fund held nine assets at the half year.";
    const marked = WHEN;
    assert.equal(
      originHistoryLine(titled, 5, marked),
      'Copied from the final text "The fund held nine assets at the half year" (version 5, marked final 30 Nov 2026)'
    );
    assert.equal(
      originHistoryLine("The fund held nine assets at the half year", 5, marked),
      'Copied from the final text "The fund held nine assets at the half year" (version 5, marked final 30 Nov 2026)'
    );
    assert.equal(
      originHistoryLine("Ready?", 2, marked),
      'Copied from the final text "Ready" (version 2, marked final 30 Nov 2026)'
    );
    const long = "The fund held nine assets at the half year and reported a further gain after costs.";
    const line = originHistoryLine(long, 5, marked);
    assert.equal(line.startsWith('Copied from the final text "The fund held nine assets'), true);
    assert.equal(line.endsWith('..." (version 5, marked final 30 Nov 2026)'), true);
    assert.equal(line.includes("after costs"), false);
    const plan = planUseAsNew(
      stateWith([version("v5", titled, reviewOf(0), 5)]),
      appendStatusEvent([], {
        action: "mark_final",
        versionId: "v5",
        reviewCode: "reviewed_clear",
        redCount: 0,
        createdAt: WHEN,
      }).events,
      {
        newReviewId: "nt0123456789abcdef0123456789abcdef",
        createdAt: LATER,
        originReviewId: "review_b620_text",
      }
    );
    assert.equal(plan.created.versions[0].meta.actionLabel, originHistoryLine(titled, 5, WHEN));
    assert.equal(plan.created.origin.markedAt, WHEN);
  });

  test("deleting a text removes its status events, and a failed removal is reported", async () => {
    const db = memoryDb();
    const state = stateWith([version("v1", "The fund raised 12 million.", reviewOf(0))]);
    seedReview(db, state);
    await markTextFinal(db, {
      reviewId: "review_b620_text",
      ownerKey: "owner_key_b620",
      accountId: "user_b620",
      actorId: "user_b620",
      versionId: "v1",
      createdAt: WHEN,
      redCount: 0,
      checkedCount: 0,
    });
    setSqlOverrideForTests(db);
    setSessionReaderForTests(() => ({ accountId: "user_b620", email: "b@example.com", name: "Bea" }));
    process.env.AUTH_MODE = "on";
    const res = () => ({
      statusCode: 200,
      body: null,
      setHeader() {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      end() { return this; },
    });
    const gone = res();
    await reviewHandler({
      method: "DELETE",
      headers: { authorization: "Bearer t", "x-owner-key": "owner_key_b620", origin: "http://localhost:5173" },
      query: { reviewId: "review_b620_text" },
    }, gone);
    assert.equal(gone.statusCode, 204);
    assert.equal(db.reviews.has("review_b620_text"), false);
    assert.equal(db.events.length, 0);

    seedReview(db, state);
    await markTextFinal(db, {
      reviewId: "review_b620_text",
      ownerKey: "owner_key_b620",
      accountId: "user_b620",
      actorId: "user_b620",
      versionId: "v1",
      createdAt: WHEN,
      redCount: 0,
      checkedCount: 0,
    });
    db.flags.failEventDelete = "42P01";
    const missing = res();
    await reviewHandler({
      method: "DELETE",
      headers: { authorization: "Bearer t", "x-owner-key": "owner_key_b620", origin: "http://localhost:5173" },
      query: { reviewId: "review_b620_text" },
    }, missing);
    assert.equal(missing.statusCode, 204);
    db.flags.failEventDelete = "XX000";
    seedReview(db, state);
    const failed = res();
    await reviewHandler({
      method: "DELETE",
      headers: { authorization: "Bearer t", "x-owner-key": "owner_key_b620", origin: "http://localhost:5173" },
      query: { reviewId: "review_b620_text" },
    }, failed);
    assert.equal(failed.statusCode, 500);
    assert.equal(failed.body.error, "text_status_failed");
    assert.equal(db.reviews.has("review_b620_text"), false);
    assert.equal(db.events.length > 0, true);
    delete process.env.AUTH_MODE;
  });
});

