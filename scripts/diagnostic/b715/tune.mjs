/**
 * B715. Two local Reviews of each named text, preview database, cache off.
 * Stops before a text whose two-run estimate would pass USD 4 across every round.
 *
 *   node scripts/diagnostic/b715/tune.mjs --round 1
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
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
process.env.BRIGHTLINE_EDITORIAL_REVIEW = "1";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const EXAMPLES = path.resolve(FRONTEND, "src/modules/examples/content");
const B702_FIX = path.resolve(__dirname, "../b702/fixtures");
const CAP_USD = 4;
const TEST_USER = "user_3NNKfbKM5XNd6JicZRhJE0H0BIq";
const OFF_TOPIC = "This sentence is about a subject the sources do not cover.";

const ESTIMATE = {
  "gp-industries-30th": 0.72,
  "norvane-q3": 0.40,
  "brightwell-dental": 0.34,
  "lumio-press-release": 0.36,
  "calloway-plain-text": 0.42,
  "harbourline-investor-letter": 1.00,
};

const ORDER = [
  "gp-industries-30th",
  "norvane-q3",
  "brightwell-dental",
  "lumio-press-release",
  "calloway-plain-text",
  "harbourline-investor-letter",
];

const NAMED = {
  "gp-industries-30th": { outputType: "general_text", eventType: "GENERAL", visibility: "complete", load: "gp" },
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

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : "";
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

function findRun(runs, key, n) {
  return runs.find((row) => row.key === key && row.run === n);
}

function pair(runs, key) {
  return [1, 2].map((n) => findRun(runs, key, n));
}

function at(run, id) {
  return run?.cards?.find((card) => card.sentenceId === id);
}

function recital(text) {
  return /\bEBITDA\b|patient volume|clinic count|\brevalu/i.test(String(text || ""));
}

function priorSpend() {
  const file = path.join(__dirname, "rounds.json");
  if (!existsSync(file)) return 0;
  const body = JSON.parse(readFileSync(file, "utf8"));
  const rows = Array.isArray(body) ? body : body.rounds || [];
  return money(rows.reduce((sum, row) => sum + (Number(row.routeUsd) || 0), 0));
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
      id: source.id || `b715-source-${index + 1}`,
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
    if (!draft || !sourceText) return { skip: "GP Industries draft or source is missing on preview." };
    return {
      draft,
      sources: [{
        id: "b715-gp-source",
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
  if (!state) return { skip: `${key} preview row ${spec.reviewId} is missing.` };
  const version = (state.versions || []).find((item) => spec.version.test(item.text || item.draftText || ""));
  const draft = version?.text || version?.draftText || "";
  const sources = sourcesFromState(state, key);
  if (!draft || !sources.length) return { skip: `${key} version or source text is missing.` };
  return {
    draft,
    sources,
    outputType: state.selectedTypes?.[0] || spec.outputType,
    eventType: state.scenario || spec.eventType,
    visibility: state.versionType || spec.visibility,
  };
}

function fixtureJobs() {
  return {
    "calloway-plain-text": {
      draft: textFile("calloway-draft.txt", B702_FIX),
      sources: [{
        id: "b715-calloway-txt",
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
    "harbourline-investor-letter": {
      draft: textFile("harbourline-draft.txt", EXAMPLES),
      sources: [
        { id: "b715-harbourline-press", name: "Kestrel Partners sale of Harbourline Foods", text: textFile("harbourline-press.txt", EXAMPLES), role: "facts", mimeType: "text/plain", publicationState: "published_external" },
        { id: "b715-harbourline-distribution", name: "Kestrel Partners Fund IV distribution notice", text: textFile("harbourline-distribution.txt", EXAMPLES), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
        { id: "b715-harbourline-quarterly", name: "Kestrel Partners Fund IV quarterly report, Q2 2026", text: textFile("harbourline-letter.txt", EXAMPLES), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
      ],
      outputType: "investor_letter",
      eventType: "DIRECT_INVESTMENT_EXIT",
      visibility: "complete",
    },
    "lumio-press-release": {
      draft: textFile("lumio-draft.txt", EXAMPLES),
      sources: [{
        id: "b715-lumio-brief",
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
  };
}

function targetSentence(runs, key, id, pattern) {
  for (const run of pair(runs, key)) {
    if (!run) continue;
    const hit = at(run, id) || run.cards.find((card) => pattern.test(card.sentence));
    if (hit) return hit.sentenceId;
  }
  return id;
}

function checksOf(runs, skipped) {
  const skippedKeys = new Set(skipped.map((row) => row.key));
  const checks = [];
  const notRun = (id, key) => checks.push({ id, pass: false, detail: skippedKeys.has(key) ? `not started: ${skipped.find((row) => row.key === key).reason}` : "not run twice" });

  const gp = pair(runs, "gp-industries-30th");
  if (gp.some((row) => !row)) notRun("T1", "gp-industries-30th");
  else {
    const rows = gp.map((run) => {
      const id = targetSentence(runs, "gp-industries-30th", "S8", /expects both companies/i);
      const card = at(run, id);
      const beyond = Boolean(card && (card.bucket === "beyond" || /beyond/i.test(card.label)));
      const names = Boolean(card && /expect/i.test(`${card.reason} ${card.readingNote}`) && /potential/i.test(`${card.reason} ${card.readingNote}`));
      return { beyond, names, bucket: card?.bucket || "", label: card?.label || "", reason: card?.reason || "" };
    });
    checks.push({
      id: "T1",
      pass: rows.every((row) => row.beyond && row.names),
      detail: rows.map((row, index) => `run ${index + 1} bucket ${row.bucket || "(none)"} label ${row.label || "(none)"}: ${row.reason}`).join(" | "),
    });
  }

  const norvane = pair(runs, "norvane-q3");
  const brightwell = pair(runs, "brightwell-dental");
  if (norvane.some((row) => !row) || brightwell.some((row) => !row)) {
    const why = norvane.some((row) => !row) ? "norvane-q3" : "brightwell-dental";
    notRun("T2", why);
  } else {
    const failures = [];
    for (const [index, run] of norvane.entries()) {
      const s5 = at(run, "S5");
      const s6 = at(run, "S6");
      const s7 = at(run, "S7");
      const s5ok = s5 && !/^The source supports the sentence\.?$/i.test(s5.reason) && /management|embed|utili[sz]ation|staffing|quality of care/i.test(s5.reason) && !recital(s5.reason);
      const s6ok = s6 && s6.reason !== OFF_TOPIC && /priorit|ramp|standard/i.test(s6.reason) && !recital(s6.reason);
      const s7ok = s7 && /structural demand|value creation|organic expansion|physiotherapy/i.test(s7.reason) && !recital(s7.reason);
      if (!s5ok) failures.push(`run ${index + 1} S5: ${s5?.reason || "missing"}`);
      if (!s6ok) failures.push(`run ${index + 1} S6: ${s6?.reason || "missing"}`);
      if (!s7ok) failures.push(`run ${index + 1} S7: ${s7?.reason || "missing"}`);
    }
    for (const [index, run] of brightwell.entries()) {
      const s6 = at(run, "S6") || run.cards.find((card) => /chief executive/i.test(card.sentence));
      const ok = s6 && /chief executive|Aoife/i.test(s6.reason) && !/capital|acqui|digital imaging/i.test(s6.reason);
      if (!ok) failures.push(`run ${index + 1} Brightwell S6: ${s6?.reason || "missing"}`);
    }
    checks.push({ id: "T2", pass: failures.length === 0, detail: failures.join(" | ") || "focused on both runs" });
  }

  const harbour = pair(runs, "harbourline-investor-letter");
  if (harbour.some((row) => !row)) {
    notRun("T3", "harbourline-investor-letter");
    notRun("T5", "harbourline-investor-letter");
  } else {
    const commas = harbour.map((run) => (at(run, "S3")?.notes || []).filter((note) => /\bcomma\b/i.test(note.note)).map((note) => `${note.rule}: ${note.note}`));
    checks.push({
      id: "T3",
      pass: commas.every((list) => list.length === 0),
      detail: commas.map((list, index) => `run ${index + 1}: ${list.join("; ") || "(none)"}`).join(" | "),
    });
    const percents = harbour.map((run) => (at(run, "S13")?.notes || []).filter((note) => note.rule === "percentage_notation").map((note) => note.note));
    const same = percents[0].join(" || ") === percents[1].join(" || ") && percents[0].length > 0;
    checks.push({
      id: "T5",
      pass: same,
      detail: percents.map((list, index) => `run ${index + 1}: ${list.join("; ") || "(none)"}`).join(" | "),
    });
  }

  const calloway = pair(runs, "calloway-plain-text");
  if (calloway.some((row) => !row)) notRun("T4", "calloway-plain-text");
  else {
    const failures = [];
    for (const [index, run] of calloway.entries()) {
      const s1 = at(run, "S1");
      const s7 = at(run, "S7");
      const range = (s1?.notes || []).filter((note) => note.rule === "numeric_range");
      const growth = (s7?.notes || []).filter((note) => note.rule === "growth_period");
      if (range.length) failures.push(`run ${index + 1} S1 numeric_range: ${range.map((note) => note.note).join("; ")}`);
      if (growth.length) failures.push(`run ${index + 1} S7 growth_period: ${growth.map((note) => note.note).join("; ")}`);
    }
    checks.push({ id: "T4", pass: failures.length === 0, detail: failures.join(" | ") || "no level growth note and no change-as-range note" });
  }

  const lumio = pair(runs, "lumio-press-release");
  if (lumio.some((row) => !row)) notRun("T6", "lumio-press-release");
  else {
    const hits = lumio.flatMap((run, index) => (at(run, "S4")?.notes || [])
      .filter((note) => note.rule === "caution_private_detail" || /privacy|private|confidential|restricted/i.test(note.note))
      .map((note) => `run ${index + 1} ${note.rule}: ${note.note}`));
    checks.push({ id: "T6", pass: hits.length === 0, detail: hits.join(" | ") || "no privacy caution" });
  }

  const holds = [];
  if (calloway.every(Boolean)) {
    const s1 = calloway.map((run) => at(run, "S1"));
    const s2 = calloway.map((run) => at(run, "S2"));
    const s3 = calloway.map((run) => at(run, "S3"));
    const red = s1.every((card) => card?.colour === "red" && /8\.4/.test(card.reason) && /12%/.test(card.reason));
    holds.push({ name: "Calloway S1 red 8.4% not 12%", pass: red, detail: s1.map((card) => card?.reason || "missing").join(" | ") });
    const two = s2.every((card) => /three/i.test(card?.reason || "") && /two/i.test(card?.reason || ""));
    holds.push({ name: "Calloway S2 three to two", pass: two, detail: s2.map((card) => card?.reason || "missing").join(" | ") });
    const gross = s3.flatMap((card) => (card?.notes || []).filter((note) => note.rule === "return_figure_gross_net_qualifier_missing"));
    holds.push({ name: "Calloway S3 no gross-or-net caution", pass: gross.length === 0, detail: gross.map((note) => note.note).join(" | ") || "none" });
  } else {
    holds.push({ name: "Calloway holds", pass: false, detail: "Calloway was not run twice" });
  }
  if (brightwell.every(Boolean)) {
    const consent = brightwell.flatMap((run, index) => {
      const s6 = at(run, "S6") || run.cards.find((card) => /chief executive/i.test(card.sentence));
      return (s6?.notes || []).filter((note) => note.rule === "named_individual_attribution_in_public_content" || /consent/i.test(note.note))
        .map((note) => `run ${index + 1} ${note.rule}: ${note.note}`);
    });
    holds.push({ name: "Brightwell S6 no consent caution", pass: consent.length === 0, detail: consent.join(" | ") || "none" });
  } else {
    holds.push({ name: "Brightwell S6 no consent caution", pass: false, detail: "Brightwell was not run twice" });
  }
  const evidence = runs.flatMap((run) => run.cards.map((card) => ({
    key: run.key,
    run: run.run,
    sentenceId: card.sentenceId,
    remark: styleRemark(`${card.reason} ${card.readingNote}`),
    text: card.reason || card.readingNote,
  }))).filter((row) => row.remark);
  holds.push({
    name: "No style remark in any evidence reason",
    pass: evidence.length === 0,
    detail: evidence.map((row) => `${row.key} ${row.sentenceId} run ${row.run} ${row.remark}`).join(" | ") || "none",
  });
  const byKey = new Map();
  for (const run of runs) {
    const list = byKey.get(run.key) || [];
    list.push(run);
    byKey.set(run.key, list);
  }
  const passive = [];
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    const lines = [1, 2].map((n) => {
      const run = list.find((row) => row.run === n);
      return (run?.cards || []).flatMap((card) => card.notes.filter((note) => note.rule === "active_voice_preference").map((note) => `${card.sentenceId}: ${note.note}`)).sort().join(" | ");
    });
    passive.push({ key, same: lines[0] === lines[1], lines });
  }
  holds.push({
    name: "Passive-voice notes the same on both runs",
    pass: passive.every((row) => row.same),
    detail: passive.map((row) => `${row.key} run 1: ${row.lines[0] || "(none)"}; run 2: ${row.lines[1] || "(none)"}`).join(" | ") || "no paired runs",
  });
  return { checks, holds };
}

async function main() {
  const round = Number(arg("--round") || "1");
  if (!Number.isInteger(round) || round < 1 || round > 3) throw new Error("pass --round 1, 2, or 3");
  const started = new Date();
  mkdirSync(__dirname, { recursive: true });
  const already = priorSpend();
  const estimateAll = money(ORDER.reduce((sum, key) => sum + ESTIMATE[key] * 2, 0));
  console.log(`round ${round} already spent USD ${already.toFixed(4)} full two-run estimate USD ${estimateAll.toFixed(4)} cap USD ${CAP_USD}`);

  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") throw new Error(`refusing to review: database target is ${target.label}, not preview`);

  const sql = await previewSql();
  const fixtures = fixtureJobs();
  const jobs = [];
  for (const key of ORDER) {
    if (fixtures[key]) jobs.push({ key, ...fixtures[key] });
    else {
      const loaded = await loadNamed(sql, key);
      if (loaded.skip) jobs.push({ key, skip: loaded.skip });
      else jobs.push({ key, ...loaded });
    }
  }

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
  const remaining = money(CAP_USD - already);
  armSpendCap(remaining);

  const runs = [];
  const skipped = [];
  let routeUsd = 0;
  let listUsd = 0;
  let calls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedInputTokens = 0;
  let failed = "";
  try {
    for (const item of jobs) {
      if (item.skip) {
        skipped.push({ key: item.key, reason: item.skip });
        console.log(`skip ${item.key}: ${item.skip}`);
        continue;
      }
      const need = money(ESTIMATE[item.key] * 2);
      if (money(already + routeUsd + need) > CAP_USD) {
        skipped.push({ key: item.key, reason: `two-run estimate USD ${need.toFixed(4)} would pass the USD ${CAP_USD} cap (spent USD ${money(already + routeUsd).toFixed(4)})` });
        console.log(`stop before ${item.key}: estimate would cross the cap`);
        continue;
      }
      for (const pass of [1, 2]) {
        const res = resOf();
        await analyse({
          method: "POST",
          headers: { origin: "http://localhost:5173", authorization: "Bearer b715" },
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
        calls += Number(spend.calls) || 0;
        inputTokens += Number(spend.inputTokens) || 0;
        outputTokens += Number(spend.outputTokens) || 0;
        cachedInputTokens += Number(spend.cachedInputTokens) || 0;
        const run = {
          key: item.key,
          run: pass,
          ok: res.statusCode === 200 && body.ok !== false,
          routeUsd: cost,
          listUsd: money(spend.listUsd),
          calls: spend.calls ?? null,
          inputTokens: spend.inputTokens ?? null,
          outputTokens: spend.outputTokens ?? null,
          cachedInputTokens: spend.cachedInputTokens ?? null,
          cards: (Array.isArray(body.statements) ? body.statements : []).map(cardOf),
        };
        runs.push(run);
        console.log(`${item.key} run ${pass} ${run.ok ? "ok" : "FAIL"} route USD ${cost.toFixed(4)} total ${money(already + routeUsd).toFixed(4)} cards ${run.cards.length}`);
        if (!run.ok) throw new Error(`${item.key} run ${pass} failed: ${body.error || res.statusCode}`);
      }
    }
  } catch (err) {
    failed = err?.message || String(err);
    console.error(failed);
  } finally {
    disarmSpendCap();
  }

  const judged = checksOf(runs, skipped);
  const ended = new Date();
  const roundRow = {
    round,
    estimateUsd: estimateAll,
    capUsd: CAP_USD,
    priorUsd: already,
    routeUsd,
    listUsd,
    calls,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    database: target.label,
    cache: "off",
    testUser: TEST_USER,
    skipped,
    failed,
    checks: judged.checks,
    holds: judged.holds,
    perText: ORDER.filter((key) => runs.some((row) => row.key === key)).map((key) => ({
      key,
      routeUsd: money(runs.filter((row) => row.key === key).reduce((sum, row) => sum + row.routeUsd, 0)),
      calls: runs.filter((row) => row.key === key).reduce((sum, row) => sum + (Number(row.calls) || 0), 0),
    })),
    runs: runs.map((run) => ({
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
  const file = path.join(__dirname, "rounds.json");
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { rounds: [] };
  const rounds = (previous.rounds || []).filter((row) => row.round !== round);
  rounds.push(roundRow);
  rounds.sort((a, b) => a.round - b.round);
  const json = `${JSON.stringify({ rounds }, null, 2)}\n`;
  if (/sk_(test|live)_/.test(json) || /Bearer\s+eyJ/.test(json)) throw new Error("refusing to write a secret");
  writeFileSync(file, json);
  console.log(`wrote rounds.json round ${round} route USD ${routeUsd.toFixed(4)}`);
  for (const row of judged.checks) console.log(`${row.id} ${row.pass ? "PASS" : "FAIL"} ${row.detail}`);
  for (const row of judged.holds) console.log(`HOLD ${row.pass ? "PASS" : "FAIL"} ${row.name}: ${row.detail}`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
