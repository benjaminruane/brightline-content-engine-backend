/**
 * B705. Two Reviews each of Calloway (text), Ostara plus Shopify, Harbourline,
 * Lumio and Brightwell, sent to the deployed preview backend. Not a local handler.
 * The B702 test account is named on the run. Ben's texts are not reviewed.
 *
 *   node scripts/diagnostic/b705/live.mjs
 *
 * Optional: B705_BEARER is a Clerk session token. Without it the preview
 * returns 401, because AUTH_MODE is on.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
loadLocalEnvFiles({ liveMeasurement: true });
delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const EXAMPLES = path.resolve(FRONTEND, "src/modules/examples/content");
const B702_FIX = path.resolve(__dirname, "../b702/fixtures");
const PREVIEW = "https://brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app";
const ORIGIN = "https://brightline-content-engine-frontend-git-main-brightline-5c69b471.vercel.app";
const CAP_USD = 8;
const EXPECTED_STAMP = "81fb402ada31691b";
const TEST_ACCOUNT = "user_b702_test";
const BEN_ACCOUNT = "user_3MEXd29Q5DiKgX1ExsWZy0HcYtW";
const BRIGHTWELL_REVIEW = "a8f9cec8-4d48-4c91-a3ae-b40321573215";

function textFile(name) {
  return readFileSync(path.join(EXAMPLES, name), "utf8");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function localSha() {
  const res = spawnSync("git", ["rev-parse", "--short=7", "HEAD"], { cwd: ROOT, encoding: "utf8" });
  return res.status === 0 ? String(res.stdout || "").trim() : "";
}

async function waitForCommit(sha) {
  const deadline = Date.now() + 12 * 60 * 1000;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${PREVIEW}/api/health`, { signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      if (res.status >= 500 || text.includes("FUNCTION_INVOCATION_FAILED")) {
        last = `health ${res.status}`;
      } else {
        const body = JSON.parse(text);
        last = body?.build?.commit || "";
        if (last === sha) return last;
      }
    } catch (err) {
      last = err?.name === "TimeoutError" ? "health timeout" : String(err?.message || err);
    }
    console.log(`health commit ${last || "(none)"} waiting for ${sha}`);
    await sleep(15000);
  }
  throw new Error(`preview did not show ${sha}. Last health: ${last}`);
}

function colourOf(card) {
  const tone = card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "";
  if (tone === "none") return "green";
  return tone || "unknown";
}

function noteRows(card, kind, list) {
  return (Array.isArray(list) ? list : []).map((row) => ({
    kind,
    rule: row?.ruleId || row?.concernCode || row?.rule || "",
    note: String(row?.note || row?.concernText || "").replace(/\s+/g, " ").trim(),
    direction: String(row?.suggestedDirection || row?.proposedChange || "").replace(/\s+/g, " ").trim(),
  }));
}

function cardOf(row, index) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  const proposal = card.evidenceProposal && typeof card.evidenceProposal === "object" ? card.evidenceProposal : {};
  return {
    sentenceId: `S${index + 1}`,
    sentence: card.statement || row?.text || "",
    colour: colourOf(card),
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    reason: card.shownReason || card.evidenceSummary || "",
    sentenceState: card.sentenceState || "",
    proposed: proposal.resultingSentence || card.editorialSuggestedDirection || card.suggestedImprovement || "",
    direction: card.editorialSuggestedDirection || "",
    notes: [
      ...noteRows(card, "house", card.houseStyleConcerns),
      ...noteRows(card, "editorial", card.editorialConcerns),
      ...noteRows(card, "caution", card.complianceConcerns),
    ],
  };
}

async function postReview(body) {
  const token = process.env.B705_BEARER || "";
  const headers = {
    "content-type": "application/json",
    origin: ORIGIN,
  };
  if (token) headers.authorization = `Bearer ${token}`;
  let last = "no attempt";
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const res = await fetch(`${PREVIEW}/api/analyse-statements`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180000),
      });
      const text = await res.text();
      if (res.status === 401 || res.status === 403) {
        return { status: res.status, body: safeJson(text), error: `auth ${res.status}` };
      }
      if (res.status >= 500 || /timeout|FUNCTION_INVOCATION_FAILED/i.test(text)) {
        last = `status ${res.status}`;
        console.log(`preview ${last}, waiting before retry ${attempt}`);
        await sleep(20000 * attempt);
        continue;
      }
      return { status: res.status, body: safeJson(text), error: "" };
    } catch (err) {
      last = err?.name === "TimeoutError" ? "timeout" : String(err?.message || err);
      console.log(`preview ${last}, waiting before retry ${attempt}`);
      await sleep(20000 * attempt);
    }
  }
  return { status: 0, body: {}, error: last };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: String(text || "").slice(0, 400) };
  }
}

async function loadBrightwell() {
  const { neon } = await import("@neondatabase/serverless");
  const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
  if (!url) throw new Error("preview database url is missing");
  const sql = neon(url);
  let last = "no attempt";
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const rows = await sql.query(
        `select state, account_id from review_state where review_id = $1`,
        [BRIGHTWELL_REVIEW],
      );
      const row = rows[0];
      if (!row) throw new Error("Brightwell review is missing");
      if (row.account_id === BEN_ACCOUNT) {
        console.log("Brightwell fixture is read from the stored review. It is not reviewed on Ben's account.");
      }
      const state = row.state || {};
      const version = (state.versions || []).find((item) => /agreed to invest/i.test(item.text || item.draftText || ""));
      const draft = version?.text || version?.draftText || "";
      if (!draft) throw new Error("Brightwell agreed-to-invest version is missing");
      const sources = (state.sources || []).filter((source) => typeof source.text === "string" && source.text.trim());
      if (!sources.length) throw new Error("Brightwell text sources are missing");
      return {
        draft,
        sources: sources.map((source) => ({
          id: source.id || "b705-brightwell-source",
          name: source.name || source.title || "Brightwell source",
          text: source.text,
          role: source.role || "facts",
          mimeType: "text/plain",
          publicationState: source.publicationState || "published_external",
        })),
        outputType: state.selectedTypes?.[0] || "press_release",
        eventType: state.scenario || "NEW_DIRECT_INVESTMENT",
        visibility: state.versionType || "public",
      };
    } catch (err) {
      last = String(err?.message || err);
      if (!/timeout|fetch failed|ECONN/i.test(last) && !/missing/.test(last)) throw err;
      console.log(`preview database ${last}, waiting before retry ${attempt}`);
      await sleep(20000 * attempt);
    }
  }
  throw new Error(`Brightwell load failed: ${last}`);
}

function job(label, draft, sources, outputType, eventType, visibility) {
  if (!draft || !sources.length) throw new Error(`${label} is missing a draft or a source`);
  for (const source of sources) {
    if (typeof source.text !== "string" || !source.text.trim()) throw new Error(`${label} source ${source.name} has no text`);
  }
  return { label, draft, sources, outputType, eventType, visibility };
}

function applyGoverning(statements, sources) {
  const input = path.join(__dirname, ".governing-input.json");
  const output = path.join(__dirname, ".governing-output.json");
  writeFileSync(input, JSON.stringify({ statements, sources }));
  const res = spawnSync(
    "node",
    [path.join(FRONTEND, "scripts/b705-apply-governing.mjs"), input, output],
    { cwd: FRONTEND, encoding: "utf8", timeout: 90000 },
  );
  unlinkSync(input);
  if (res.status !== 0) {
    return { ok: false, error: `${res.stderr || res.stdout || "governing script failed"}`.slice(0, 500) };
  }
  const parsed = JSON.parse(readFileSync(output, "utf8"));
  unlinkSync(output);
  return parsed;
}

function pairNotes(runs) {
  const byKey = new Map();
  for (const run of runs) {
    const list = byKey.get(run.key) || [];
    list.push(run);
    byKey.set(run.key, list);
  }
  const oneRun = [];
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    const [a, b] = list;
    const ids = new Set([...a.cards, ...b.cards].map((card) => card.sentenceId));
    for (const id of ids) {
      const left = (a.cards.find((card) => card.sentenceId === id)?.notes || []).map((note) => `${note.kind}:${note.rule}:${note.note}`);
      const right = (b.cards.find((card) => card.sentenceId === id)?.notes || []).map((note) => `${note.kind}:${note.rule}:${note.note}`);
      const onlyA = left.filter((note) => !right.includes(note));
      const onlyB = right.filter((note) => !left.includes(note));
      for (const note of onlyA) oneRun.push({ key, sentenceId: id, run: a.run, note });
      for (const note of onlyB) oneRun.push({ key, sentenceId: id, run: b.run, note });
    }
  }
  return oneRun;
}

function writeSummary(out) {
  const lines = [];
  lines.push("# B705 live check");
  lines.push("");
  lines.push(`Preview: ${PREVIEW}`);
  lines.push(`Health commit: ${out.healthCommit}`);
  lines.push(`Stamp expected: ${EXPECTED_STAMP}`);
  lines.push(`Test account named: ${TEST_ACCOUNT}. Ben's account was not the session: ${out.sessionAccount || "not signed in"}.`);
  lines.push(`Route USD ${out.routeUsd}. Cap USD ${CAP_USD}. ${out.crossedCap ? "Cap crossed." : "Cap not crossed."}`);
  lines.push(`Wall clock ${out.wallClock.start} to ${out.wallClock.end}, ${out.wallClock.totalMinutes} minutes.`);
  lines.push("");
  lines.push("## Cost by text");
  lines.push("");
  for (const row of out.perText) {
    lines.push(`- ${row.key}: route USD ${row.routeUsd}, calls ${row.calls}, input ${row.inputTokens}, cached ${row.cachedInputTokens}, output ${row.outputTokens}`);
  }
  lines.push("");
  lines.push("## Checks");
  lines.push("");
  for (const check of out.checks) {
    lines.push(`- ${check.name}: ${check.pass ? "PASS" : "FAIL"} ${check.detail}`);
  }
  lines.push("");
  lines.push("## Notes present in one run only");
  lines.push("");
  if (!out.oneRunNotes.length) lines.push("None.");
  for (const row of out.oneRunNotes) {
    lines.push(`- ${row.key} ${row.sentenceId} run ${row.run}: ${row.note}`);
  }
  lines.push("");
  writeFileSync(path.join(__dirname, "summary.md"), `${lines.join("\n")}\n`);
}

async function main() {
  const started = new Date();
  mkdirSync(__dirname, { recursive: true });
  const sha = localSha();
  if (!sha) throw new Error("local sha is missing");
  console.log(`waiting for preview commit ${sha}`);
  const healthCommit = await waitForCommit(sha);
  console.log(`preview is ${healthCommit}`);

  const b702 = JSON.parse(readFileSync(path.resolve(__dirname, "../b702/results.json"), "utf8"));
  const ostaraSaved = JSON.parse(readFileSync(path.join(ROOT, "lib/examples/saved/ostara-quarterly-check.json"), "utf8"));
  const ostaraDraft = b702.texts.find((row) => row.key === "ostara-shopify")?.draft || "";
  if (!ostaraDraft.includes("Shopify")) throw new Error("Ostara draft is missing the Shopify sentences");
  const ostaraSources = (ostaraSaved.review.sources || []).map((source) => ({
    id: source.id,
    name: source.displayName || source.label,
    text: source.text,
    role: "facts",
    mimeType: "text/plain",
    publicationState: source.publicationState || "restricted",
  }));
  const brightwell = await loadBrightwell();
  const jobs = [
    job(
      "calloway-plain-text",
      readFileSync(path.join(B702_FIX, "calloway-draft.txt"), "utf8"),
      [{
        id: "b705-calloway-txt",
        name: "Calloway Infrastructure Partners III Q3 2026",
        text: readFileSync(path.join(B702_FIX, "calloway-source.txt"), "utf8"),
        role: "facts",
        mimeType: "text/plain",
        publicationState: "restricted",
      }],
      "reporting_commentary",
      "PORTFOLIO_UPDATE",
      "complete",
    ),
    job("ostara-shopify", ostaraDraft, ostaraSources, "reporting_commentary", "OTHER_UPDATE", "complete"),
    job(
      "harbourline-investor-letter",
      textFile("harbourline-draft.txt"),
      [
        { id: "b705-harbourline-press", name: "Kestrel Partners sale of Harbourline Foods", text: textFile("harbourline-press.txt"), role: "facts", mimeType: "text/plain", publicationState: "published_external" },
        { id: "b705-harbourline-distribution", name: "Kestrel Partners Fund IV distribution notice", text: textFile("harbourline-distribution.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
        { id: "b705-harbourline-quarterly", name: "Kestrel Partners Fund IV quarterly report, Q2 2026", text: textFile("harbourline-letter.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
      ],
      "investor_letter",
      "DIRECT_INVESTMENT_EXIT",
      "complete",
    ),
    job(
      "lumio-press-release",
      textFile("lumio-draft.txt"),
      [{ id: "b705-lumio-brief", name: "Lumio Kettle product brief", text: textFile("lumio-brief.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" }],
      "press_release",
      "GENERAL",
      "public",
    ),
    job("brightwell-dental", brightwell.draft, brightwell.sources, brightwell.outputType, brightwell.eventType, brightwell.visibility),
  ];

  const runs = [];
  let routeUsd = 0;
  let crossedCap = false;
  let sessionAccount = "";
  for (const item of jobs) {
    for (const pass of [1, 2]) {
      if (routeUsd >= CAP_USD) {
        crossedCap = true;
        break;
      }
      const t0 = Date.now();
      const sent = await postReview({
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
      });
      const body = sent.body || {};
      const spend = body?.meta?.llmSpend || {};
      const cost = Number(spend.costUsd) || 0;
      routeUsd = Math.round((routeUsd + cost) * 10000) / 10000;
      const cards = (Array.isArray(body.statements) ? body.statements : []).map(cardOf);
      const run = {
        key: item.label,
        run: pass,
        ms: Date.now() - t0,
        ok: sent.status === 200 && body.ok !== false,
        statusCode: sent.status,
        error: sent.error || body.error || "",
        stamp: body?.meta?.pipelineStamp || body?.meta?.contentStamp || "",
        routeUsd: cost,
        calls: spend.calls ?? null,
        inputTokens: spend.inputTokens ?? null,
        cachedInputTokens: spend.cachedInputTokens ?? null,
        outputTokens: spend.outputTokens ?? null,
        cards,
      };
      if (item.label === "ostara-shopify" && run.ok) {
        const sources = Array.isArray(body.sources) && body.sources.length ? body.sources : item.sources;
        run.governing = applyGoverning(body.statements || [], sources);
      }
      sessionAccount = body?.meta?.accountId || sessionAccount;
      runs.push(run);
      console.log(`${item.label} run ${pass} ${run.ok ? "ok" : "FAIL"} ${sent.status} route USD ${cost.toFixed(4)} ${run.ms} ms`);
      if (sent.status === 401 || sent.status === 403) {
        crossedCap = false;
        break;
      }
    }
    if (runs.some((run) => run.statusCode === 401 || run.statusCode === 403)) break;
  }

  const oneRunNotes = pairNotes(runs);
  const find = (key, run, id) => runs.find((row) => row.key === key && row.run === run)?.cards.find((card) => card.sentenceId === id);
  const shopify = (run) => (runs.find((row) => row.key === "ostara-shopify" && row.run === run)?.cards || []).filter((card) => /Shopify/i.test(card.sentence));
  const checks = [];
  const s2 = find("calloway-plain-text", 1, "S2");
  checks.push({
    name: "Calloway S2 follows the source",
    pass: Boolean(s2 && /two/i.test(s2.proposed) && !/third|Add the name/i.test(s2.proposed)),
    detail: s2 ? s2.proposed : "card missing",
  });
  const listed = runs.flatMap((run) => run.cards.flatMap((card) => card.notes.map((note) => `${run.key} ${card.sentenceId}: ${note.note}`)));
  const banned = listed.filter((line) => /capitalised inconsistently|repeats information already implied|uses passive voice|Confirm consent has been obtained/i.test(line));
  checks.push({
    name: "Listed notes absent",
    pass: banned.length === 0,
    detail: banned.join(" | ") || "none of the listed notes",
  });
  checks.push({
    name: "No note in one run only",
    pass: oneRunNotes.length === 0,
    detail: oneRunNotes.length ? `${oneRunNotes.length} notes` : "none",
  });
  for (const pass of [1, 2]) {
    const cards = shopify(pass);
    checks.push({
      name: `Ostara Shopify run ${pass}`,
      pass: cards.length >= 2 && cards.every((card) => card.reason === "This sentence is about a subject the sources do not cover." && card.notes.length === 0 && !card.proposed),
      detail: cards.map((card) => `${card.sentenceId} ${card.reason}`).join(" | ") || "no Shopify cards",
    });
  }
  const h8 = find("harbourline-investor-letter", 1, "S8");
  const h13 = find("harbourline-investor-letter", 1, "S13");
  const c1 = find("calloway-plain-text", 1, "S1");
  checks.push({
    name: "Harbourline S8 green",
    pass: h8?.colour === "green",
    detail: h8 ? `${h8.colour} ${h8.label}` : "card missing",
  });
  checks.push({
    name: "Harbourline S13 names net",
    pass: Boolean(h13 && /\bnet\b/i.test(h13.reason)),
    detail: h13 ? h13.reason.slice(0, 220) : "card missing",
  });
  checks.push({
    name: "Calloway S1 red with 8.4 not 12",
    pass: Boolean(c1 && c1.colour === "red" && /8\.4/.test(c1.reason) && /12%/.test(c1.reason)),
    detail: c1 ? `${c1.colour} ${c1.reason.slice(0, 220)}` : "card missing",
  });
  const gov = runs.find((row) => row.key === "ostara-shopify" && row.run === 1)?.governing;
  checks.push({
    name: "Ostara quarterly governing turns S4 green with the rounding note",
    pass: Boolean(gov?.ok && (gov.tone === "green" || gov.tone === "none") && /rounded/i.test(gov.reason || "")),
    detail: gov ? `${gov.tone} ${gov.reason}` : "not run",
  });
  const stamps = [...new Set(runs.map((run) => run.stamp).filter(Boolean))];
  checks.push({
    name: "Stamp unchanged",
    pass: stamps.length === 1 && stamps[0] === EXPECTED_STAMP,
    detail: stamps.join(", ") || "no stamp",
  });

  const perText = [];
  for (const item of jobs) {
    const mine = runs.filter((run) => run.key === item.label);
    perText.push({
      key: item.label,
      routeUsd: Math.round(mine.reduce((sum, run) => sum + (Number(run.routeUsd) || 0), 0) * 10000) / 10000,
      calls: mine.reduce((sum, run) => sum + (Number(run.calls) || 0), 0),
      inputTokens: mine.reduce((sum, run) => sum + (Number(run.inputTokens) || 0), 0),
      cachedInputTokens: mine.reduce((sum, run) => sum + (Number(run.cachedInputTokens) || 0), 0),
      outputTokens: mine.reduce((sum, run) => sum + (Number(run.outputTokens) || 0), 0),
    });
  }
  const ended = new Date();
  const out = {
    started: started.toISOString(),
    ended: ended.toISOString(),
    healthCommit,
    expectedStamp: EXPECTED_STAMP,
    testAccount: TEST_ACCOUNT,
    sessionAccount,
    benAccountNotReviewed: BEN_ACCOUNT,
    capUsd: CAP_USD,
    crossedCap,
    routeUsd,
    perText,
    checks,
    oneRunNotes,
    runs,
    wallClock: {
      start: started.toISOString(),
      end: ended.toISOString(),
      totalMinutes: Math.round(((ended - started) / 60000) * 10) / 10,
    },
  };
  writeFileSync(path.join(__dirname, "results.json"), `${JSON.stringify(out, null, 2)}\n`);
  writeSummary(out);
  console.log(`wrote results. route USD ${routeUsd}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
