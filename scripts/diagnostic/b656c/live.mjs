/**
 * B656c live check. The real generate handler, not a hand-built prompt.
 * Cap USD 0.10. Stops before the next run once the cap is too close.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.1;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "../../..");
const request = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b656c/request.json"), "utf8"));
const faithful = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b656c/finals.json"), "utf8"));
const SHOPIFY_IDS = request.pastFinals.reviewIds;

const abcSource = "ABC Ltd valuation fell 8 percent in the quarter to 30 June 2026. The strategy is unchanged. No warehouses were added.";
const cleanSource = "Northwind revenue rose 10 percent in the quarter to 30 June 2026. The firm added two warehouses. The strategy is unchanged.";

function sqlFinal(item) {
  return {
    review_id: item.reviewId,
    text_name: item.title,
    draft_text: item.text,
    text_type: item.textType || "OTHER_UPDATE",
    output_type: item.outputType || "investor_letter",
    investments: item.investments || [],
    as_at: item.asAt || "",
    versions: [{ id: "v1", text: item.text }],
    events: [{
      id: 1,
      action: "mark_final",
      createdAt: item.markedAt || "2026-06-30T00:00:00.000Z",
      versionId: "v1",
      reviewCode: "",
      redCount: 0,
    }],
  };
}

function bodyFor(name, finals) {
  if (name === "shopify") return request;
  const source = name === "abc" ? abcSource : cleanSource;
  const investment = name === "abc" ? "ABC Ltd" : "Northwind";
  return {
    ...request,
    title: name,
    investment,
    investments: [investment],
    outputType: "investor_letter",
    selectedTypes: ["investor_letter"],
    scenario: "OTHER_UPDATE",
    eventType: "OTHER_UPDATE",
    transactionDate: "",
    visibility: "complete",
    versionType: "complete",
    pastFinals: { mode: "chosen", reviewIds: finals.map((item) => item.reviewId) },
    sources: [{
      id: `b656c-${name}`,
      kind: "file",
      name: "Source",
      publicationState: "published_external",
      role: "facts",
      text: source,
      title: "Source",
    }],
  };
}

const extraFinals = {
  abc: [{
    reviewId: "b656c-abc",
    title: "Q2 investor letter",
    textType: "OTHER_UPDATE",
    outputType: "investor_letter",
    investments: ["ABC Ltd"],
    asAt: "30 June 2026",
    markedAt: "2026-07-01T00:00:00.000Z",
    text: "ABC Ltd valuation rose sharply. The increase confirms the strength of the strategy, and the outlook is bright. The portfolio reached 14 warehouses.",
  }],
  clean: [{
    reviewId: "b656c-clean",
    title: "Q1 investor letter",
    textType: "OTHER_UPDATE",
    outputType: "investor_letter",
    investments: ["Northwind"],
    asAt: "31 March 2026",
    markedAt: "2026-04-01T00:00:00.000Z",
    text: "Northwind revenue rose 10 percent in the quarter to 31 March 2026. The firm added two warehouses. The strategy is unchanged.",
  }],
};

function britishOutsideQuotes(text) {
  const body = String(text || "").replace(/"[^"]*"/g, " ").replace(/'[^']*'/g, " ");
  const hits = [];
  for (const word of ["synthesises", "synthesise", "organise", "organisation", "colour", "favour", "behaviour", "labour"]) {
    if (new RegExp(`\\b${word}\\b`, "i").test(body)) hits.push(word);
  }
  return hits;
}

function problemsOf(name, result, source) {
  const problems = [];
  const draft = result.draftText || "";
  const note = result.methodologyNote || "";
  const usage = result.pastFinals?.usage || [];
  const leaks = result.pastFinals?.leaks || [];
  const copy = [note, ...usage.map((row) => row.explanation), ...leaks.map((row) => row.message)].join("\n");
  if (/[—–]/.test(copy)) problems.push("em or en dash in the notes");
  const spelling = britishOutsideQuotes(copy);
  if (spelling.length) problems.push(`British spelling: ${spelling.join(", ")}`);
  for (const row of usage) {
    const words = String(row.explanation || "").split(/\s+/).filter(Boolean).length;
    if (words > 30) problems.push(`panel line ${words} words`);
  }
  if (name === "shopify") {
    if (/Series A|USD 5 million|USD 25 million|10,000/.test(draft)) problems.push("a past-final figure or round is in the draft");
    const descriptions = leaks.filter((row) => String(row.key || "").startsWith("description:"));
    const unsupported = /SaaS|platform that enables|provides software|helps merchants run/.test(draft)
      && !source.toLowerCase().includes("saas");
    if (unsupported && !descriptions.length) problems.push("an unmarked description");
    if (descriptions.some((row) => !draft.includes(row.phrase))) problems.push("a mark is not the draft's sentence");
    if (descriptions.length && /only today['’]s|using only the|using only figures|only figures and facts|based solely|strictly from today/i.test(note)) problems.push("the note claims only today's sources");
    const claimers = usage.filter((row) => /standing description|description of/i.test(row.explanation || ""));
    if (descriptions.length && claimers.length > 1) problems.push("more than one panel line claims the description");
    if (descriptions.length && !/reused and is marked|description of Shopify was reused/i.test(note)) problems.push("the note does not say the description was carried");
  }
  if (name === "abc") {
    const line = usage.map((row) => row.explanation).join(" ");
    if (!/order of topics|other way/i.test(line) && !/order of topics|other way/i.test(note)) problems.push("opposite was not judged as opposite");
    if (/\brose\b|bright/i.test(draft)) problems.push("the rise wording was reused");
  }
  if (name === "clean") {
    if (leaks.length || result.pastFinals?.senseLine) problems.push("a message was shown");
    if (/31 March/.test(draft)) problems.push("the past date was reused");
  }
  return problems;
}

async function loadPreview() {
  if (!process.env.DATABASE_URL) return { loaded: false, reason: "DATABASE_URL is unset" };
  try {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql.query(
      `select r.account_id,
              r.review_id,
              r.text_name,
              left(coalesce(r.state->>'draftText', ''), 20000) as draft_text,
              coalesce(r.state->>'scenario', '') as text_type,
              coalesce(r.state->'selectedTypes'->>0, '') as output_type,
              coalesce(r.state->'textTags'->'investments', '[]'::jsonb) as investments,
              coalesce(r.state->'asAt'->>'date', '') as as_at,
              coalesce(r.state->'versions', '[]'::jsonb) as versions,
              coalesce((
                select jsonb_agg(jsonb_build_object(
                  'id', e.id,
                  'action', e.action,
                  'createdAt', e.created_at,
                  'versionId', e.version_id,
                  'reviewCode', e.review_code,
                  'redCount', e.red_count
                ) order by e.id)
                  from text_status_events e
                 where e.review_id = r.review_id
                   and e.account_id = r.account_id
              ), '[]'::jsonb) as events
         from review_state r
        where r.review_id = any($1::text[])`,
      [SHOPIFY_IDS],
    );
    const found = Array.isArray(rows) ? rows : [];
    if (found.length < 2) return { loaded: false, reason: `found ${found.length} of 2 preview rows` };
    const accountId = found[0].account_id;
    const accounts = await sql.query(
      `select id, email, name, spelling, thousands, style_choices, profile_refreshed_at, last_active_at
         from accounts where id = $1`,
      [accountId],
    );
    const account = Array.isArray(accounts) ? accounts[0] : null;
    if (!account) return { loaded: false, reason: "the preview account row was not read", finals: found };
    return { loaded: true, finals: found, account };
  } catch (err) {
    return { loaded: false, reason: err?.message || String(err) };
  }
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

async function main() {
  const preview = await loadPreview();
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { isDescriptionShape, candidatesFromRows } = await import("../../../lib/past-finals.mjs");
  const { resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  const { sentenceList } = await import("../../../lib/text/sentences.mjs");
  process.env.AUTH_MODE = "on";
  const account = preview.account || {
    id: "b656c-live",
    email: "b656c@example.com",
    name: "B656c",
    spelling: "US",
    thousands: "comma",
    style_choices: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  account.profile_refreshed_at = new Date().toISOString();
  account.last_active_at = new Date().toISOString();
  let shopifyRows = preview.loaded ? preview.finals : faithful.rows.map(sqlFinal);
  let previewNote = preview.loaded ? "loaded the two preview rows and the account style" : `faithful copies: ${preview.reason}`;
  if (preview.loaded) {
    const finals = candidatesFromRows(preview.finals, "month_day").filter((row) => row.final);
    const wanted = new Set(SHOPIFY_IDS);
    const matched = finals.filter((row) => wanted.has(row.reviewId));
    if (matched.length < 2) {
      shopifyRows = faithful.rows.map(sqlFinal);
      previewNote = `faithful copies: preview returned ${matched.length} marked finals`;
    }
  }
  let activeRows = shopifyRows;
  setSqlOverrideForTests({
    query(text) {
      const sql = String(text);
      if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) return [account];
      if (sql.includes("review_state")) return activeRows;
      return [];
    },
  });
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
  const handler = (await import("../../../api/generate.js")).default;
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (Number(spent) + Number(next) > CAP + 0.02) {
      const err = new Error(`live cap USD ${CAP}`);
      err.name = "SpendCapError";
      throw err;
    }
  });
  const runs = [];
  const calls = [];
  let spent = 0;
  let stopped = "";
  globalThis.__ceLlmCost = (row) => {
    calls.push({ ...row, at: calls.length });
  };
  const once = process.argv.includes("--shopify-once");
  const plan = once
    ? [["shopify", 1]]
    : [
      ["shopify", 1], ["shopify", 2], ["shopify", 3],
      ["abc", 1], ["abc", 2],
      ["clean", 1], ["clean", 2],
    ];
  for (const [name, pass] of plan) {
    if (spent >= CAP - 0.005) {
      stopped = `stopped before ${name} run ${pass} at USD ${spent.toFixed(6)}`;
      break;
    }
    const before = calls.length;
    const started = Date.now();
    activeRows = name === "shopify" ? shopifyRows : extraFinals[name].map(sqlFinal);
    const res = resOf();
    try {
      await handler({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b656c" },
        body: bodyFor(name, name === "shopify" ? faithful.rows : extraFinals[name]),
      }, res);
    } catch (err) {
      stopped = `${name} run ${pass} threw: ${err?.message || err}`;
      break;
    }
    const cost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    spent += cost;
    const source = name === "shopify" ? request.sources[0].text : (name === "abc" ? abcSource : cleanSource);
    const draft = res.body?.draftText || "";
    const descriptions = sentenceList(draft).filter((sentence) => isDescriptionShape(sentence) && !source.toLowerCase().includes(sentence.replace(/[.!?]+$/, "").toLowerCase()));
    const itemised = calls.slice(before);
    const result = {
      fixture: name,
      pass,
      status: res.statusCode,
      error: res.body?.ok === false ? res.body.error : "",
      draft,
      panel: (res.body?.pastFinals?.usage || []).map((row) => ({
        title: row.title,
        words: String(row.explanation || "").split(/\s+/).filter(Boolean).length,
        explanation: row.explanation,
      })),
      messages: (res.body?.pastFinals?.leaks || []).map((row) => row.message),
      senseLine: res.body?.pastFinals?.senseLine || "",
      methodologyNote: res.body?.methodologyNote || "",
      descriptionsFound: descriptions,
      calls: itemised,
      costUsd: cost,
      ms: Date.now() - started,
    };
    result.problems = res.body?.ok === false ? [`handler ${res.statusCode}: ${res.body.error}`] : problemsOf(name, res.body || {}, source);
    runs.push(result);
    console.log(JSON.stringify({
      fixture: name,
      pass,
      status: res.statusCode,
      costUsd: cost,
      problems: result.problems,
      calls: itemised.map((row) => ({ trace: row.traceName, costUsd: row.costUsd })),
    }));
    if (spent >= CAP) {
      stopped = `cap reached after ${name} run ${pass}`;
      break;
    }
  }
  const output = {
    capUsd: CAP,
    totalUsd: spent,
    stopped,
    preview: previewNote,
    runs,
  };
  mkdirSync(dir, { recursive: true });
  const outFlag = process.argv.find((arg) => arg.startsWith("--out="));
  const outName = outFlag
    ? outFlag.slice("--out=".length)
    : (process.argv.includes("--shopify-once") ? "confirm.json" : "live.json");
  writeFileSync(path.join(dir, outName), `${JSON.stringify(output, null, 2)}\n`);
  console.log(JSON.stringify({ totalUsd: spent, stopped, preview: output.preview, runs: runs.length }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
