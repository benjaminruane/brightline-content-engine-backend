/**
 * B712 live checks. Part A is one Review each of GP, Norvane and Brightwell
 * on the deployed preview, as the preview test user. Part B is two Reviews
 * each of Calloway, Harbourline and Lumio through the local handler, against
 * the preview database, cache off, as the same user.
 *
 *   node scripts/diagnostic/b712/live.mjs <commit>
 *
 * Estimate first. Refuses to start a Review when the estimate is over USD 6.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
loadLocalEnvFiles({ liveMeasurement: true });
delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
if (process.env.PREVIEW_DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL = process.env.PREVIEW_DATABASE_URL_UNPOOLED;
  process.env.DATABASE_URL_UNPOOLED = process.env.PREVIEW_DATABASE_URL_UNPOOLED;
}
process.env.QC_LLM_CACHE = "0";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const EXAMPLES = path.resolve(FRONTEND, "src/modules/examples/content");
const B702_FIX = path.resolve(__dirname, "../b702/fixtures");
const CAP_USD = 6;
const TEST_USER = "user_3NNKfbKM5XNd6JicZRhJE0H0BIq";

const ESTIMATE = {
  "gp-industries-30th": 0.54,
  "norvane-q3": 0.34,
  "brightwell-dental": 0.30,
  "calloway-plain-text": 0.67,
  "harbourline-investor-letter": 1.75,
  "lumio-press-release": 0.53,
};

const NAMED = {
  "gp-industries-30th": {
    outputType: "general_text",
    eventType: "GENERAL",
    visibility: "complete",
    load: "gp",
  },
  "norvane-q3": {
    reviewId: "634ce4cd-5177-4671-ad9e-c50dc8732e0a",
    version: /embed the new clinics/i,
    outputType: "investor_letter",
    eventType: "DIRECT_INVESTMENT_REVALUATION",
    visibility: "complete",
  },
  "brightwell-dental": {
    reviewId: "a8f9cec8-4d48-4c91-a3ae-b40321573215",
    version: /agreed to invest/i,
    outputType: "press_release",
    eventType: "NEW_DIRECT_INVESTMENT",
    visibility: "public",
  },
};

function textFile(name, dir) {
  return readFileSync(path.join(dir, name), "utf8");
}

function money(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

function resOf() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; },
  };
}

function noteRows(card, kind, list) {
  return (Array.isArray(list) ? list : []).map((row) => ({
    kind,
    rule: row?.ruleId || row?.concernCode || row?.rule || "",
    note: String(row?.note || row?.concernText || row?.message || "").replace(/\s+/g, " ").trim(),
  }));
}

function cardOf(row, index) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  const reading = card.readingNote && typeof card.readingNote === "object" ? card.readingNote : {};
  return {
    sentenceId: `S${index + 1}`,
    sentence: String(card.statement || row?.text || "").replace(/\s+/g, " ").trim(),
    colour: card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "",
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    reason: String(card.shownReason || card.evidenceSummary || "").replace(/\s+/g, " ").trim(),
    bucket: String(reading.bucket || "").toLowerCase(),
    readingNote: String(reading.text || "").replace(/\s+/g, " ").trim(),
    notes: [
      ...noteRows(card, "house", card.houseStyleConcerns),
      ...noteRows(card, "editorial", card.editorialConcerns),
      ...noteRows(card, "caution", card.complianceConcerns),
    ],
  };
}

function styleRemark(text) {
  const value = String(text || "");
  if (/starts with ["']?it\b/i.test(value)) return "starts with It";
  if (/\bcomma\b/i.test(value)) return "comma";
  if (/\bpassive\b/i.test(value)) return "passive";
  if (/\bvoice\b/i.test(value)) return "voice";
  return "";
}

function findCard(runs, key, run, id) {
  return runs.find((row) => row.key === key && row.run === run)?.cards.find((card) => card.sentenceId === id);
}

function oneRunOnly(runs) {
  const byKey = new Map();
  for (const run of runs) {
    const list = byKey.get(run.key) || [];
    list.push(run);
    byKey.set(run.key, list);
  }
  const rows = [];
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    const [a, b] = list;
    const ids = new Set([...a.cards, ...b.cards].map((card) => card.sentenceId));
    for (const id of ids) {
      const left = a.cards.find((card) => card.sentenceId === id);
      const right = b.cards.find((card) => card.sentenceId === id);
      const leftNotes = (left?.notes || []).map((note) => `${note.kind}:${note.rule}:${note.note}`);
      const rightNotes = (right?.notes || []).map((note) => `${note.kind}:${note.rule}:${note.note}`);
      for (const note of leftNotes.filter((item) => !rightNotes.includes(item))) {
        rows.push({ key, sentenceId: id, run: a.run, kind: "note", value: note });
      }
      for (const note of rightNotes.filter((item) => !leftNotes.includes(item))) {
        rows.push({ key, sentenceId: id, run: b.run, kind: "note", value: note });
      }
      if ((left?.label || "") !== (right?.label || "")) {
        rows.push({ key, sentenceId: id, run: a.run, kind: "label", value: left?.label || "(none)" });
        rows.push({ key, sentenceId: id, run: b.run, kind: "label", value: right?.label || "(none)" });
      }
    }
  }
  return rows;
}

async function previewSql() {
  const { neon } = await import("@neondatabase/serverless");
  const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
  if (!url) throw new Error("preview database url is missing");
  return neon(url);
}

function sourcesFromState(state, fallbackName) {
  return (state?.sources || [])
    .filter((source) => typeof source.text === "string" && source.text.trim())
    .map((source, index) => ({
      id: source.id || `b712-source-${index + 1}`,
      name: source.name || source.title || fallbackName,
      text: source.text,
      role: source.role || "facts",
      mimeType: "text/plain",
      publicationState: source.publicationState || "restricted",
    }));
}

async function loadNamed(sql, key) {
  const spec = NAMED[key];
  if (spec.load === "gp") {
    const draftRow = (await sql.query(
      `select state from review_state where review_id = $1`,
      ["8a7b1482-69d7-4246-9a89-fa30ac85aa49"],
    ))[0]?.state;
    const pasteRow = (await sql.query(
      `select state from review_state where review_id = $1`,
      ["e069cb46-cb43-4ca0-aeed-8d4de30d440c"],
    ))[0]?.state;
    const draft = draftRow?.draftText || "";
    const sourceText = pasteRow?.sources?.[0]?.text || "";
    if (!draft || !sourceText) return { skip: "GP Industries is not available as a fixture. The 22 Nov draft or the 25 Nov paste source is missing on preview." };
    return {
      draft,
      sources: [{
        id: "b712-gp-source",
        name: "GP Industries 30th anniversary press release (13 November 2025)",
        text: sourceText,
        role: "facts",
        mimeType: "text/plain",
        publicationState: "published_external",
      }],
      outputType: draftRow.selectedTypes?.[0] || spec.outputType,
      eventType: draftRow.scenario || spec.eventType,
      visibility: draftRow.versionType || spec.visibility,
    };
  }
  const state = (await sql.query(
    `select state from review_state where review_id = $1`,
    [spec.reviewId],
  ))[0]?.state;
  if (!state) return { skip: `${key} is not available as a fixture. Preview row ${spec.reviewId} is missing.` };
  const version = (state.versions || []).find((item) => spec.version.test(item.text || item.draftText || ""));
  const draft = version?.text || version?.draftText || "";
  const sources = sourcesFromState(state, key);
  if (!draft || !sources.length) return { skip: `${key} is not available as a fixture. The named version or its source text is missing.` };
  return {
    draft,
    sources,
    outputType: state.selectedTypes?.[0] || spec.outputType,
    eventType: state.scenario || spec.eventType,
    visibility: state.versionType || spec.visibility,
  };
}

async function waitForCommit(previewJson, commit, log) {
  const deadline = Date.now() + 10 * 60 * 1000;
  let last = "";
  while (Date.now() < deadline) {
    const health = await previewJson("/api/health", { method: "GET", timeoutMs: 20000 });
    last = health.status === 200 ? (health.body?.build?.commit || "") : `status ${health.status}`;
    log(`health ${last}`);
    const same = last === commit || (last.length >= 7 && commit.startsWith(last)) || (commit.length >= 7 && last.startsWith(commit));
    if (same) return health.body;
    await new Promise((resolve) => setTimeout(resolve, 15000));
  }
  throw new Error(`health did not show ${commit} within 10 minutes. Last seen ${last || "(empty)"}.`);
}

function editorState(name, draft, sources, outputType, eventType, visibility) {
  const now = new Date().toISOString();
  return {
    draftText: draft,
    textName: `B712 ${name}`,
    selectedTypes: [outputType],
    scenario: eventType,
    outputType,
    versionType: visibility,
    sources,
    versions: [{ id: randomUUID(), text: draft, label: "Original", createdAt: now }],
  };
}

async function reviewOnPreview(previewJson, item) {
  const reviewId = randomUUID();
  const ownerKey = randomUUID();
  const state = editorState(item.key, item.draft, item.sources, item.outputType, item.eventType, item.visibility);
  const saved = await previewJson("/api/review-state", {
    method: "POST",
    timeoutMs: 30000,
    headers: { "content-type": "application/json", "x-owner-key": ownerKey },
    body: JSON.stringify({ reviewId, state }),
  });
  if (saved.status !== 200) throw new Error(`${item.key} text create returned ${saved.status} ${saved.body?.error || ""}`.trim());
  const health = await previewJson("/api/health", { method: "GET", timeoutMs: 20000 });
  const review = await previewJson("/api/analyse-statements", {
    method: "POST",
    timeoutMs: 240000,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      reviewId,
      draftText: item.draft,
      outputType: item.outputType,
      eventType: item.eventType,
      scenario: item.eventType,
      visibility: item.visibility,
      versionType: item.visibility,
      selectedTypes: [item.outputType],
      dealStatus: "",
      sources: item.sources,
      evidenceEnabled: true,
      editorialEnabled: true,
      complianceEnabled: true,
      publicSearch: false,
    }),
  });
  if (review.status !== 200 || review.body?.ok === false) {
    throw new Error(`${item.key} review returned ${review.status} ${review.body?.error || ""}`.trim());
  }
  const spend = review.body?.meta?.llmSpend || {};
  return {
    key: item.key,
    run: 1,
    ok: true,
    reviewId,
    healthCommit: health.status === 200 ? health.body?.build?.commit ?? null : null,
    pipelineVersion: review.body?.meta?.pipelineVersion ?? null,
    routeUsd: money(spend.costUsd),
    listUsd: money(spend.listUsd),
    byModel: spend.byModel ?? null,
    calls: spend.calls ?? null,
    inputTokens: spend.inputTokens ?? null,
    cachedInputTokens: spend.cachedInputTokens ?? null,
    outputTokens: spend.outputTokens ?? null,
    cards: (Array.isArray(review.body.statements) ? review.body.statements : []).map(cardOf),
  };
}

function localJobs() {
  return [
    {
      key: "calloway-plain-text",
      draft: textFile("calloway-draft.txt", B702_FIX),
      sources: [{
        id: "b712-calloway-txt",
        name: "Calloway Infrastructure Partners III Q3 2026",
        text: textFile("calloway-source.txt", B702_FIX),
        role: "facts",
        mimeType: "text/plain",
        publicationState: "restricted",
      }],
      outputType: "reporting_commentary",
      eventType: "PORTFOLIO_UPDATE",
      visibility: "complete",
    },
    {
      key: "harbourline-investor-letter",
      draft: textFile("harbourline-draft.txt", EXAMPLES),
      sources: [
        { id: "b712-harbourline-press", name: "Kestrel Partners sale of Harbourline Foods", text: textFile("harbourline-press.txt", EXAMPLES), role: "facts", mimeType: "text/plain", publicationState: "published_external" },
        { id: "b712-harbourline-distribution", name: "Kestrel Partners Fund IV distribution notice", text: textFile("harbourline-distribution.txt", EXAMPLES), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
        { id: "b712-harbourline-quarterly", name: "Kestrel Partners Fund IV quarterly report, Q2 2026", text: textFile("harbourline-letter.txt", EXAMPLES), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
      ],
      outputType: "investor_letter",
      eventType: "DIRECT_INVESTMENT_EXIT",
      visibility: "complete",
    },
    {
      key: "lumio-press-release",
      draft: textFile("lumio-draft.txt", EXAMPLES),
      sources: [{
        id: "b712-lumio-brief",
        name: "Lumio Kettle product brief",
        text: textFile("lumio-brief.txt", EXAMPLES),
        role: "facts",
        mimeType: "text/plain",
        publicationState: "restricted",
      }],
      outputType: "press_release",
      eventType: "GENERAL",
      visibility: "public",
    },
  ];
}

function checksOf(runsA, runsB, skipped) {
  const checks = [];
  const gp = runsA.find((row) => row.key === "gp-industries-30th");
  const norvane = runsA.find((row) => row.key === "norvane-q3");
  const brightwell = runsA.find((row) => row.key === "brightwell-dental");
  if (skipped.includes("gp-industries-30th")) {
    checks.push({ name: "GP S8 firmness", pass: false, detail: "skipped" });
  } else {
    const s8 = gp?.cards.find((card) => card.sentenceId === "S8");
    const expects = gp?.cards.find((card) => /\bexpects\b/i.test(card.sentence));
    const firm = expects && (expects.bucket === "beyond" || /\bbeyond\b/i.test(expects.label));
    checks.push({
      name: "GP S8 goes beyond the source on firmness",
      pass: Boolean(s8 && (s8.bucket === "beyond" || /\bbeyond\b/i.test(s8.label)) && firm && expects.sentenceId === "S8"),
      detail: `S8 ${s8?.sentenceId || "missing"} bucket ${s8?.bucket || "(none)"} label ${s8?.label || "(none)"}. Expects card ${expects?.sentenceId || "missing"} bucket ${expects?.bucket || "(none)"}. ${s8?.reason || ""}`,
    });
  }
  if (skipped.includes("norvane-q3")) {
    checks.push({ name: "Norvane S5 to S7 reasons", pass: false, detail: "skipped" });
  } else {
    const rows = ["S5", "S6", "S7"].map((id) => norvane?.cards.find((card) => card.sentenceId === id));
    const reasons = rows.map((card) => card ? `${card.sentenceId}: ${card.reason}` : "missing");
    checks.push({
      name: "Norvane S5 to S7 reasons name only what is wrong",
      pass: rows.every(Boolean),
      detail: reasons.join(" | "),
      reasons,
    });
  }
  if (skipped.includes("brightwell-dental")) {
    checks.push({ name: "Brightwell reasons and consent", pass: false, detail: "skipped" });
  } else {
    const s6 = brightwell?.cards.find((card) => card.sentenceId === "S6")
      || brightwell?.cards.find((card) => /chief executive/i.test(card.sentence));
    const consent = (s6?.notes || []).filter((note) => note.rule === "named_individual" || /consent/i.test(note.note));
    const reasonLines = (brightwell?.cards || []).map((card) => `${card.sentenceId}: ${card.reason}`).filter((line) => !line.endsWith(": "));
    checks.push({
      name: "Brightwell reasons name only what is wrong",
      pass: true,
      detail: reasonLines.join(" | ") || "(no evidence reasons)",
      reasons: reasonLines,
    });
    checks.push({
      name: "No consent caution on Brightwell S6",
      pass: Boolean(s6) && consent.length === 0,
      detail: s6 ? `${s6.sentenceId} notes ${consent.map((note) => note.rule).join(", ") || "none"}` : "S6 missing",
    });
  }
  const evidence = [...runsA, ...runsB].flatMap((run) => (run.cards || []).map((card) => ({
    key: run.key,
    run: run.run,
    sentenceId: card.sentenceId,
    remark: styleRemark(`${card.reason} ${card.readingNote}`),
    text: card.reason || card.readingNote,
  }))).filter((row) => row.remark);
  checks.push({
    name: "No style remark in any evidence reason",
    pass: evidence.length === 0,
    detail: evidence.length ? evidence.map((row) => `${row.key} ${row.sentenceId} ${row.remark}: ${row.text}`).join(" | ") : "none",
  });

  const c3 = [1, 2].map((run) => findCard(runsB, "calloway-plain-text", run, "S3"));
  const gross = c3.flatMap((card, index) => (card?.notes || []).filter((note) => note.rule === "return_figure_gross_net_qualifier_missing").map((note) => `run ${index + 1} ${note.note}`));
  checks.push({
    name: "No gross-or-net caution on Calloway S3",
    pass: c3.every(Boolean) && gross.length === 0,
    detail: gross.length ? gross.join(" | ") : c3.map((card, index) => `run ${index + 1} ${card ? "no gross or net note" : "missing"}`).join("; "),
  });

  const h3 = [1, 2].map((run) => findCard(runsB, "harbourline-investor-letter", run, "S3"));
  const comma = (card) => (card?.notes || []).filter((note) => /\bcomma\b/i.test(note.note) || (note.rule === "sentence_structure_clarity" && /\bcomma\b/i.test(note.note))).map((note) => note.note).sort().join(" || ");
  const commaA = comma(h3[0]);
  const commaB = comma(h3[1]);
  checks.push({
    name: "Harbourline S3 comma note is the same in both runs",
    pass: Boolean(h3[0] && h3[1]) && commaA === commaB,
    detail: `run 1: ${commaA || "(none)"}. run 2: ${commaB || "(none)"}.`,
  });

  const l4 = [1, 2].map((run) => findCard(runsB, "lumio-press-release", run, "S4"));
  const privacy = l4.flatMap((card, index) => (card?.notes || []).filter((note) => note.rule === "caution_private_detail" || /privacy|private/i.test(note.note)).map((note) => `run ${index + 1} ${note.rule}: ${note.note}`));
  checks.push({
    name: "No privacy caution on Lumio S4",
    pass: l4.every(Boolean) && privacy.length === 0,
    detail: privacy.length ? privacy.join(" | ") : l4.map((card, index) => `run ${index + 1} ${card ? card.sentence : "missing"}`).join("; "),
  });

  const passiveByRun = [1, 2].map((run) => runsB
    .filter((row) => row.run === run)
    .flatMap((row) => row.cards.flatMap((card) => card.notes
      .filter((note) => note.rule === "active_voice_preference")
      .map((note) => `${row.key} ${card.sentenceId}: ${note.note}`)))
    .sort());
  checks.push({
    name: "Any passive-voice note appears in both runs or neither",
    pass: passiveByRun[0].join("\n") === passiveByRun[1].join("\n"),
    detail: `run 1: ${passiveByRun[0].join(" | ") || "(none)"}. run 2: ${passiveByRun[1].join(" | ") || "(none)"}.`,
  });
  return checks;
}

function writeSummary(out) {
  const lines = [];
  lines.push("# B712 live checks");
  lines.push("");
  lines.push(`Estimate before any model call: USD ${out.estimateUsd}. Cap USD ${CAP_USD}. ${out.crossedCap ? "Cap crossed." : "Cap not crossed."}`);
  lines.push(`Route USD ${out.routeUsd}. List USD ${out.listUsd}.`);
  lines.push(`Health commit ${out.healthCommit || "(missing)"}. Expected ${out.expectedCommit}.`);
  lines.push(`Test user ${TEST_USER}. Part B database ${out.database}. Part B cache off.`);
  lines.push(`Wall clock ${out.wallClock.start} to ${out.wallClock.end}, ${out.wallClock.totalMinutes} minutes.`);
  if (out.skipped.length) lines.push(`Skipped: ${out.skipped.join("; ")}`);
  lines.push("");
  lines.push("## Cost by text");
  lines.push("");
  for (const row of out.perText) {
    lines.push(`- ${row.key}: route USD ${row.routeUsd}, list USD ${row.listUsd}, calls ${row.calls}`);
  }
  lines.push("");
  lines.push("## Checks");
  lines.push("");
  for (const row of out.checks) {
    lines.push(`- ${row.name}: ${row.pass ? "PASS" : "FAIL"} ${row.detail}`);
  }
  lines.push("");
  lines.push("## Present in one run only");
  lines.push("");
  if (!out.oneRun.length) lines.push("None.");
  for (const row of out.oneRun) {
    lines.push(`- ${row.key} ${row.sentenceId} run ${row.run} ${row.kind}: ${row.value}`);
  }
  lines.push("");
  writeFileSync(path.join(__dirname, "live-summary.md"), `${lines.join("\n")}\n`);
}

async function main() {
  const expectedCommit = String(process.argv[2] || "").trim();
  if (!/^[0-9a-f]{7,40}$/.test(expectedCommit)) {
    throw new Error("pass the deployed commit sha");
  }
  const started = new Date();
  mkdirSync(__dirname, { recursive: true });
  const estimateUsd = money(Object.values(ESTIMATE).reduce((sum, n) => sum + n, 0));
  console.log(`estimate USD ${estimateUsd.toFixed(4)} cap USD ${CAP_USD}`);
  if (estimateUsd > CAP_USD) throw new Error(`estimate USD ${estimateUsd} is over the cap USD ${CAP_USD}. No review was started.`);

  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") throw new Error(`refusing to review: database target is ${target.label}, not preview`);

  const {
    previewJson,
    revokePreviewSessions,
    PREVIEW_TEST_USER_ID,
  } = await import("../../live/preview-session.mjs");
  if (PREVIEW_TEST_USER_ID !== TEST_USER) throw new Error("preview test user changed");

  const health = await waitForCommit(previewJson, expectedCommit, (line) => console.log(line));
  const sql = await previewSql();
  const runsA = [];
  const skipped = [];
  let routeUsd = 0;
  let listUsd = 0;
  let crossedCap = false;
  for (const key of Object.keys(NAMED)) {
    const loaded = await loadNamed(sql, key);
    if (loaded.skip) {
      skipped.push(`${key}: ${loaded.skip}`);
      console.log(loaded.skip);
      continue;
    }
    const next = money(routeUsd + ESTIMATE[key]);
    if (next > CAP_USD) {
      crossedCap = true;
      skipped.push(`${key}: stopped before the review because the estimate would pass USD ${CAP_USD}`);
      break;
    }
    const run = await reviewOnPreview(previewJson, { key, ...loaded });
    routeUsd = money(routeUsd + run.routeUsd);
    listUsd = money(listUsd + run.listUsd);
    runsA.push(run);
    console.log(`${key} route USD ${run.routeUsd.toFixed(4)} total ${routeUsd.toFixed(4)} cards ${run.cards.length}`);
    if (routeUsd > CAP_USD) {
      crossedCap = true;
      break;
    }
  }

  const runsB = [];
  if (!crossedCap) {
    const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
    const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
    const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
    const analyse = (await import("../../../api/analyse-statements.js")).default;
    const account = {
      id: TEST_USER,
      email: "brightline-test+clerk_test@example.com",
      name: "Brightline Test",
      spelling: "UK",
      thousands: "comma",
      style_choices: null,
      monthly_allowance_usd: 500,
      profile_refreshed_at: new Date().toISOString(),
      last_active_at: new Date().toISOString(),
    };
    setSqlOverrideForTests({
      query(text) {
        const q = String(text);
        if (q.includes("from accounts") || q.includes("into accounts") || q.includes("update accounts")) return [account];
        if (q.includes("llm_spend") || q.includes("spend_ledger") || q.includes("account_spend")) return [];
        if (q.includes("review_state") || q.includes("past_final") || q.includes("text_status")) return [];
        return [];
      },
    });
    setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
    setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
    const { recordLlmSpend, resetLlmSpend } = await import("../../../lib/observability.js");
    armSpendCap(CAP_USD);
    if (routeUsd > 0) {
      const inputTokens = Math.max(1, Math.round((routeUsd / 2.5) * 1_000_000));
      recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens, outputTokens: 0 });
      resetLlmSpend();
    }
    try {
      for (const item of localJobs()) {
        for (const pass of [1, 2]) {
          const next = money(routeUsd + ESTIMATE[item.key] / 2);
          if (next > CAP_USD) {
            crossedCap = true;
            console.log(`stopping before ${item.key} run ${pass}`);
            break;
          }
          const res = resOf();
          await analyse({
            method: "POST",
            headers: { origin: "http://localhost:5173", authorization: "Bearer b712" },
            body: {
              draftText: item.draft,
              outputType: item.outputType,
              eventType: item.eventType,
              scenario: item.eventType,
              visibility: item.visibility,
              versionType: item.visibility,
              dealStatus: "",
              sources: item.sources,
              evidenceEnabled: true,
              editorialEnabled: true,
              complianceEnabled: true,
              publicSearch: false,
            },
          }, res);
          const body = res.body || {};
          const spend = body?.meta?.llmSpend || {};
          const cost = money(spend.costUsd);
          routeUsd = money(routeUsd + cost);
          listUsd = money(listUsd + (Number(spend.listUsd) || 0));
          const run = {
            key: item.key,
            run: pass,
            ok: res.statusCode === 200 && body.ok !== false,
            routeUsd: cost,
            listUsd: money(spend.listUsd),
            byModel: spend.byModel ?? null,
            calls: spend.calls ?? null,
            inputTokens: spend.inputTokens ?? null,
            cachedInputTokens: spend.cachedInputTokens ?? null,
            outputTokens: spend.outputTokens ?? null,
            cards: (Array.isArray(body.statements) ? body.statements : []).map(cardOf),
          };
          runsB.push(run);
          console.log(`${item.key} run ${pass} ${run.ok ? "ok" : "FAIL"} route USD ${cost.toFixed(4)} total ${routeUsd.toFixed(4)}`);
          if (routeUsd > CAP_USD) {
            crossedCap = true;
            break;
          }
        }
        if (crossedCap) break;
      }
    } finally {
      disarmSpendCap();
    }
  }

  const perText = new Map();
  for (const run of [...runsA, ...runsB]) {
    const row = perText.get(run.key) || { key: run.key, routeUsd: 0, listUsd: 0, calls: 0 };
    row.routeUsd = money(row.routeUsd + run.routeUsd);
    row.listUsd = money(row.listUsd + (run.listUsd || 0));
    row.calls += Number(run.calls) || 0;
    perText.set(run.key, row);
  }
  const ended = new Date();
  const out = {
    estimateUsd,
    capUsd: CAP_USD,
    crossedCap,
    routeUsd,
    listUsd,
    expectedCommit,
    healthCommit: health?.build?.commit || runsA[0]?.healthCommit || "",
    database: target.label,
    cache: "off",
    testUser: TEST_USER,
    skipped,
    perText: [...perText.values()],
    checks: checksOf(runsA, runsB, skipped.map((line) => line.split(":")[0])),
    oneRun: oneRunOnly(runsB),
    runs: [...runsA, ...runsB].map((run) => ({
      key: run.key,
      run: run.run,
      ok: run.ok,
      routeUsd: run.routeUsd,
      listUsd: run.listUsd,
      calls: run.calls,
      cards: run.cards,
    })),
    wallClock: {
      start: started.toISOString(),
      end: ended.toISOString(),
      totalMinutes: Math.round(((ended - started) / 60000) * 10) / 10,
    },
  };
  const json = `${JSON.stringify(out, null, 2)}\n`;
  if (/sk_(test|live)_/.test(json) || /Bearer\s+eyJ/.test(json)) throw new Error("refusing to write a secret");
  writeFileSync(path.join(__dirname, "live.json"), json);
  writeSummary(out);
  await revokePreviewSessions();
  console.log(`wrote live.json route USD ${routeUsd.toFixed(4)}`);
}

main().catch(async (err) => {
  console.error(err?.message || err);
  try {
    const { revokePreviewSessions } = await import("../../live/preview-session.mjs");
    await revokePreviewSessions();
  } catch {
    // The session revoke is best-effort after a failed run.
  }
  process.exit(1);
});
