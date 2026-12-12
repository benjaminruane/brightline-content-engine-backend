/**
 * B706. Two fresh Reviews each of Calloway (text), Ostara plus Shopify,
 * Harbourline, Lumio and Brightwell. Local handler, preview database,
 * session user_b702_test. Cache off. Never Ben's account.
 *
 *   node scripts/diagnostic/b706/live.mjs
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from "node:fs";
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const EXAMPLES = path.resolve(FRONTEND, "src/modules/examples/content");
const B702_FIX = path.resolve(__dirname, "../b702/fixtures");
const CAP_USD = 6;
const EXPECTED_STAMP = "81fb402ada31691b";
const TEST_ACCOUNT = {
  id: "user_b702_test",
  email: "b702-test@brightline.example",
  name: "B702 Test Account",
};
const BEN_ACCOUNT = "user_3MEXd29Q5DiKgX1ExsWZy0HcYtW";
const BRIGHTWELL_REVIEW = "a8f9cec8-4d48-4c91-a3ae-b40321573215";
const OFF_TOPIC = "This sentence is about a subject the sources do not cover.";

// B702 ledger, cache off, two reviews per text, route costUsd. Sum USD 4.5000.
const ESTIMATE_TWO_RUNS = [
  ["calloway-plain-text", 0.6291],
  ["ostara-shopify", 0.9772],
  ["harbourline-investor-letter", 1.7986],
  ["lumio-press-release", 0.5064],
  ["brightwell-dental", 0.5887],
];

function textFile(name) {
  return readFileSync(path.join(EXAMPLES, name), "utf8");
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

function paint(tone) {
  if (tone === "red" || tone === "amber") return tone;
  if (tone === "green" || tone === "none" || tone === "grey") return "green";
  return tone || "missing";
}

function noteRows(card, kind, list) {
  return (Array.isArray(list) ? list : []).map((row) => ({
    kind,
    rule: row?.ruleId || row?.concernCode || row?.rule || "",
    note: String(row?.note || row?.concernText || row?.message || "").replace(/\s+/g, " ").trim(),
    direction: String(row?.suggestedDirection || row?.proposedChange || "").replace(/\s+/g, " ").trim(),
  }));
}

function cardOf(row, index) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  const proposal = card.evidenceProposal && typeof card.evidenceProposal === "object" ? card.evidenceProposal : {};
  const conflict = card.conflictProposal && typeof card.conflictProposal === "object" ? card.conflictProposal : {};
  const proposed = [
    proposal.proposedChange,
    proposal.resultingSentence,
    conflict.proposedChange,
    conflict.resultingSentence,
    card.editorialSuggestedDirection,
    card.suggestedImprovement,
    card.evidenceSuggestedDirection,
  ].map((part) => String(part || "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" | ");
  return {
    sentenceId: `S${index + 1}`,
    sentence: card.statement || row?.text || "",
    colour: paint(card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || ""),
    storedColour: card?.summaryClass?.cardTone || "",
    screenColour: card?.combinedVerdict?.tone || "",
    coloursMatch: paint(card?.summaryClass?.cardTone) === paint(card?.combinedVerdict?.tone)
      && paint(card?.summaryClass?.cardTone) !== "missing",
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    reason: card.shownReason || card.evidenceSummary || "",
    sentenceState: card.sentenceState || "",
    proposed,
    notes: [
      ...noteRows(card, "house", card.houseStyleConcerns),
      ...noteRows(card, "editorial", card.editorialConcerns),
      ...noteRows(card, "caution", card.complianceConcerns),
    ],
  };
}

function job(label, draft, sources, outputType, eventType, visibility) {
  if (!draft || !sources.length) throw new Error(`${label} is missing a draft or a source`);
  return { label, draft, sources, outputType, eventType, visibility };
}

async function loadBrightwell() {
  const { neon } = await import("@neondatabase/serverless");
  const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL;
  if (!url) throw new Error("preview database url is missing");
  const sql = neon(url);
  const rows = await sql.query(
    `select state, account_id from review_state where review_id = $1`,
    [BRIGHTWELL_REVIEW],
  );
  const row = rows[0];
  if (!row) throw new Error("Brightwell review is missing");
  if (row.account_id === BEN_ACCOUNT) {
    console.log("Brightwell text is read from the stored review. The session is the B702 test account.");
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
      id: source.id || "b706-brightwell-source",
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
}

function applyGoverning(statements, sources) {
  const input = path.join(__dirname, ".governing-input.json");
  const output = path.join(__dirname, ".governing-output.json");
  writeFileSync(input, JSON.stringify({ statements, sources }));
  const res = spawnSync(
    "node",
    [path.join(FRONTEND, "scripts/b705-apply-governing.mjs"), input, output],
    { cwd: FRONTEND, encoding: "utf8", timeout: 120000 },
  );
  unlinkSync(input);
  if (res.status !== 0) {
    return { ok: false, error: `${res.stderr || res.stdout || "governing script failed"}`.slice(0, 500) };
  }
  const parsed = JSON.parse(readFileSync(output, "utf8"));
  unlinkSync(output);
  return parsed;
}

function findCard(runs, key, run, id) {
  return runs.find((row) => row.key === key && row.run === run)?.cards.find((card) => card.sentenceId === id);
}

function notFoundLine(reason) {
  const match = String(reason || "").match(/Not found in the source:[^.]*\./i);
  return match ? match[0] : "";
}

function stability(runs) {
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
      const leftLabel = left?.label || "";
      const rightLabel = right?.label || "";
      if (leftLabel !== rightLabel) {
        rows.push({ key, sentenceId: id, run: a.run, kind: "label", value: leftLabel || "(none)" });
        rows.push({ key, sentenceId: id, run: b.run, kind: "label", value: rightLabel || "(none)" });
      }
    }
  }
  return rows;
}

function check(name, pass, detail, run) {
  return { name, run, pass: Boolean(pass), detail: String(detail || "").replace(/\s+/g, " ").slice(0, 400) };
}

function writeSummary(out) {
  const lines = [];
  lines.push("# B706 live confirmation");
  lines.push("");
  lines.push(`Estimate before any model call: USD ${out.estimateUsd} from the B702 cache-off route totals for these five texts, two reviews each. Cap USD ${CAP_USD}.`);
  lines.push(`Route USD ${out.routeUsd}. ${out.crossedCap ? "Cap crossed." : "Cap not crossed."}`);
  lines.push(`Stamp expected ${EXPECTED_STAMP}. Session ${out.testAccount}. Ben's account was not the session.`);
  lines.push(`Database target ${out.database}. Cache ${out.cache}.`);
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
  for (const row of out.checks) {
    lines.push(`- ${row.name}, run ${row.run}: ${row.pass ? "PASS" : "FAIL"} ${row.detail}`);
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
  const started = new Date();
  mkdirSync(__dirname, { recursive: true });
  const estimateUsd = Math.round(ESTIMATE_TWO_RUNS.reduce((sum, row) => sum + row[1], 0) * 10000) / 10000;
  console.log(`estimate USD ${estimateUsd.toFixed(4)} from B702 cache-off totals. cap USD ${CAP_USD}`);
  if (estimateUsd > CAP_USD) {
    throw new Error(`estimate USD ${estimateUsd} is over the cap USD ${CAP_USD}. No review was started.`);
  }
  if (!process.env.OPENAI_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    throw new Error("API keys are missing");
  }
  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") {
    throw new Error(`refusing to review: database target is ${target.label}, not preview`);
  }
  console.log(`[database] review target ${target.label}`);
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const analyse = (await import("../../../api/analyse-statements.js")).default;
  const stamp = reviewContentStamp();
  if (stamp !== EXPECTED_STAMP) throw new Error(`stamp moved to ${stamp}`);

  const brightwell = await loadBrightwell();
  const b702 = JSON.parse(readFileSync(path.resolve(__dirname, "../b702/results.json"), "utf8"));
  const ostaraSaved = JSON.parse(readFileSync(path.join(ROOT, "lib/examples/saved/ostara-quarterly-check.json"), "utf8"));
  const ostaraDraft = b702.texts.find((row) => row.key === "ostara-shopify")?.draft || "";
  if (!ostaraDraft.includes("Shopify")) throw new Error("Ostara draft is missing the Shopify sentences");

  const jobs = [
    job(
      "calloway-plain-text",
      readFileSync(path.join(B702_FIX, "calloway-draft.txt"), "utf8"),
      [{
        id: "b706-calloway-txt",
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
    job(
      "ostara-shopify",
      ostaraDraft,
      (ostaraSaved.review.sources || []).map((source) => ({
        id: source.id,
        name: source.displayName || source.label,
        text: source.text,
        role: "facts",
        mimeType: "text/plain",
        publicationState: source.publicationState || "restricted",
      })),
      "reporting_commentary",
      "OTHER_UPDATE",
      "complete",
    ),
    job(
      "harbourline-investor-letter",
      textFile("harbourline-draft.txt"),
      [
        { id: "b706-harbourline-press", name: "Kestrel Partners sale of Harbourline Foods", text: textFile("harbourline-press.txt"), role: "facts", mimeType: "text/plain", publicationState: "published_external" },
        { id: "b706-harbourline-distribution", name: "Kestrel Partners Fund IV distribution notice", text: textFile("harbourline-distribution.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
        { id: "b706-harbourline-quarterly", name: "Kestrel Partners Fund IV quarterly report, Q2 2026", text: textFile("harbourline-letter.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
      ],
      "investor_letter",
      "DIRECT_INVESTMENT_EXIT",
      "complete",
    ),
    job(
      "lumio-press-release",
      textFile("lumio-draft.txt"),
      [{ id: "b706-lumio-brief", name: "Lumio Kettle product brief", text: textFile("lumio-brief.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" }],
      "press_release",
      "GENERAL",
      "public",
    ),
    job("brightwell-dental", brightwell.draft, brightwell.sources, brightwell.outputType, brightwell.eventType, brightwell.visibility),
  ];

  const account = {
    id: TEST_ACCOUNT.id,
    email: TEST_ACCOUNT.email,
    name: TEST_ACCOUNT.name,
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
  if (account.id === BEN_ACCOUNT) throw new Error("refusing to review as Ben");

  const half = Object.fromEntries(ESTIMATE_TWO_RUNS.map(([key, total]) => [key, total / 2]));
  armSpendCap(CAP_USD);
  const runs = [];
  let routeUsd = 0;
  let crossedCap = false;
  try {
    for (const item of jobs) {
      for (const pass of [1, 2]) {
        const nextGuess = Math.round((routeUsd + (half[item.label] || 0)) * 10000) / 10000;
        if (nextGuess > CAP_USD) {
          crossedCap = true;
          console.log(`stopping before ${item.label} run ${pass}: estimate would be USD ${nextGuess.toFixed(4)}`);
          break;
        }
        const t0 = Date.now();
        const res = resOf();
        await analyse({
          method: "POST",
          headers: { origin: "http://localhost:5173", authorization: "Bearer b706" },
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
        const cost = Number(spend.costUsd) || 0;
        routeUsd = Math.round((routeUsd + cost) * 10000) / 10000;
        const cards = (Array.isArray(body.statements) ? body.statements : []).map(cardOf);
        const run = {
          key: item.label,
          run: pass,
          ms: Date.now() - t0,
          ok: res.statusCode === 200 && body.ok !== false,
          statusCode: res.statusCode,
          error: body.error || "",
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
        runs.push(run);
        console.log(`${item.label} run ${pass} ${run.ok ? "ok" : "FAIL"} route USD ${cost.toFixed(4)} total ${routeUsd.toFixed(4)} ${run.ms} ms ${cards.length} cards`);
      }
      if (crossedCap) break;
    }
  } catch (err) {
    if (err?.code === "cost_cap") {
      crossedCap = true;
      console.error(err.message);
    } else {
      throw err;
    }
  } finally {
    disarmSpendCap();
  }

  const checks = [];
  for (const pass of [1, 2]) {
    const h8 = findCard(runs, "harbourline-investor-letter", pass, "S8");
    const h13 = findCard(runs, "harbourline-investor-letter", pass, "S13");
    const c1 = findCard(runs, "calloway-plain-text", pass, "S1");
    const c2 = findCard(runs, "calloway-plain-text", pass, "S2");
    const c5 = findCard(runs, "calloway-plain-text", pass, "S5");
    const o7 = findCard(runs, "ostara-shopify", pass, "S7");
    const o8 = findCard(runs, "ostara-shopify", pass, "S8");
    const l6 = findCard(runs, "lumio-press-release", pass, "S6");
    const b6 = findCard(runs, "brightwell-dental", pass, "S6");
    const mine = runs.filter((row) => row.run === pass);
    const mismatched = mine.flatMap((row) => row.cards.filter((card) => !card.coloursMatch).map((card) => `${row.key} ${card.sentenceId} stored=${card.storedColour} screen=${card.screenColour}`));
    const passive = mine.flatMap((row) => row.cards.flatMap((card) => card.notes.filter((note) => /passive voice/i.test(note.note)).map((note) => `${row.key} ${card.sentenceId}: ${note.note}`)));
    const gov = runs.find((row) => row.key === "ostara-shopify" && row.run === pass)?.governing;
    const gap = notFoundLine(c5?.reason || "");
    checks.push(check("Harbourline S8 green", h8?.colour === "green", h8 ? `${h8.colour} ${h8.label}` : "card missing", pass));
    checks.push(check("Harbourline S13 reason names net", h13 && /\bnet\b/i.test(h13.reason), h13 ? h13.reason.slice(0, 220) : "card missing", pass));
    checks.push(check(
      "Calloway S1 red with 8.4 not 12 and a fix to 8.4",
      Boolean(c1 && c1.colour === "red" && /a rise of 8\.4%, not 12%/.test(c1.reason) && /8\.4%/.test(c1.proposed)),
      c1 ? `${c1.colour} ${c1.reason.slice(0, 180)} | ${c1.proposed.slice(0, 160)}` : "card missing",
      pass,
    ));
    checks.push(check(
      "Ostara quarterly governing turns S4 green with the rounding note",
      Boolean(gov?.ok && (gov.tone === "green" || gov.tone === "none") && /rounded/i.test(gov.reason || "")),
      gov ? `${gov.tone} ${gov.reason}` : "not run",
      pass,
    ));
    checks.push(check(
      "Calloway S5 Not found without Danish",
      Boolean(c5 && /Not found in the source/i.test(c5.reason) && gap && !/Danish/i.test(gap)),
      c5 ? (gap || c5.reason.slice(0, 220)) : "card missing",
      pass,
    ));
    checks.push(check(
      "Stored colour equals shown colour",
      mine.length > 0 && mine.every((row) => row.ok) && mismatched.length === 0,
      mismatched.join(" | ") || `${mine.reduce((sum, row) => sum + row.cards.length, 0)} cards`,
      pass,
    ));
    checks.push(check(
      "Calloway S2 fix Change three to two",
      Boolean(c2 && /Change 'three' to 'two'/.test(c2.proposed)),
      c2 ? (c2.proposed || "no fix") : "card missing",
      pass,
    ));
    checks.push(check(
      "Ostara S7 has no capitalisation note",
      Boolean(o7) && !(o7?.notes || []).some((note) => /capitalised inconsistently/i.test(note.note)),
      o7 ? ((o7.notes.map((note) => note.note).join(" | ")) || "no notes") : "card missing",
      pass,
    ));
    checks.push(check(
      "Lumio S6 has no repeat note",
      Boolean(l6) && !(l6?.notes || []).some((note) => /repeats information/i.test(note.note)),
      l6 ? ((l6.notes.map((note) => note.note).join(" | ")) || "no notes") : "card missing",
      pass,
    ));
    checks.push(check("No passive-voice note", passive.length === 0, passive.join(" | ") || "none", pass));
    checks.push(check(
      "Brightwell S6 has no consent caution",
      Boolean(b6) && !(b6?.notes || []).some((note) => /consent/i.test(note.note)),
      b6 ? ((b6.notes.map((note) => note.note).join(" | ")) || "no notes") : "card missing",
      pass,
    ));
    checks.push(check(
      "Ostara S7 and S8 off topic with no suggestions",
      Boolean(o7 && o8 && o7.reason === OFF_TOPIC && o8.reason === OFF_TOPIC && o7.notes.length === 0 && o8.notes.length === 0 && !o7.proposed && !o8.proposed),
      `S7 ${o7 ? o7.reason : "missing"} | S8 ${o8 ? o8.reason : "missing"}`,
      pass,
    ));
    const stamps = mine.map((row) => row.stamp).filter(Boolean);
    checks.push(check(
      "Stamp unchanged",
      stamps.length === mine.length && stamps.every((value) => value === EXPECTED_STAMP),
      stamps.join(", ") || "no stamp",
      pass,
    ));
  }

  const perText = ESTIMATE_TWO_RUNS.map(([key]) => {
    const mine = runs.filter((row) => row.key === key);
    return {
      key,
      routeUsd: Math.round(mine.reduce((sum, row) => sum + (Number(row.routeUsd) || 0), 0) * 10000) / 10000,
      calls: mine.reduce((sum, row) => sum + (Number(row.calls) || 0), 0),
      inputTokens: mine.reduce((sum, row) => sum + (Number(row.inputTokens) || 0), 0),
      cachedInputTokens: mine.reduce((sum, row) => sum + (Number(row.cachedInputTokens) || 0), 0),
      outputTokens: mine.reduce((sum, row) => sum + (Number(row.outputTokens) || 0), 0),
    };
  });
  const ended = new Date();
  const out = {
    started: started.toISOString(),
    ended: ended.toISOString(),
    estimateUsd,
    estimateSource: "docs/SPEND_LEDGER.md B702 per-text route, cache off, two reviews",
    capUsd: CAP_USD,
    crossedCap,
    routeUsd,
    expectedStamp: EXPECTED_STAMP,
    testAccount: TEST_ACCOUNT.id,
    benAccountNotReviewed: BEN_ACCOUNT,
    database: "preview",
    cache: "off",
    perText,
    checks,
    oneRun: stability(runs),
    runs,
    wallClock: {
      start: started.toISOString(),
      end: ended.toISOString(),
      totalMinutes: Math.round(((ended - started) / 60000) * 10) / 10,
    },
  };
  writeFileSync(path.join(__dirname, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  writeSummary(out);
  console.log(`wrote live.json. route USD ${routeUsd}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
