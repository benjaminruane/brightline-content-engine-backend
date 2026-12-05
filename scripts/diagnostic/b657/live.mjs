/**
 * B657 live check. The real generate handler.
 * Cap USD 0.10. Stops before the next run once the cap is too close.
 * Close x3, Broad x1, Complete x1, published source x1, on the B656c Shopify request.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const once = process.argv.includes("--close-once");
const CAP = once ? 0.018 : 0.1;
const NEXT_ESTIMATE = 0.02;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "../../..");
const request = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b656c/request.json"), "utf8"));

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

function bodyFor(kind) {
  if (kind === "complete") {
    return { ...request, visibility: "complete", versionType: "complete" };
  }
  if (kind === "published") {
    return {
      ...request,
      sources: request.sources.map((source) => ({ ...source, publicationState: "published_external" })),
    };
  }
  return request;
}

function outsideQuotes(text) {
  return String(text || "").replace(/"[^"]*"/g, " ").replace(/'[^']*'/g, " ");
}

function problemsOf(kind, result, spelling) {
  const problems = [];
  const draft = result.draftText || "";
  const note = result.methodologyNote || "";
  const notice = result.publicFigureNote || "";
  const body = outsideQuotes(draft);
  if (/[—–]/.test(`${draft}\n${note}\n${notice}`)) problems.push("em or en dash");
  if (/\bdeal\b/i.test(`${draft}\n${note}\n${notice}`)) problems.push("the word deal");
  if (String(spelling || "US").toUpperCase() === "US" && /\bannualised\b/i.test(body)) problems.push("US account still says annualised");
  if (String(spelling || "").toUpperCase() === "UK" && /\bannualized\b/i.test(body)) problems.push("UK account still says annualized");
  const exact = /USD 9\.1 million|USD 8 million|USD 40 million|\b65%|\b18,000\b|\babout 18,000\b/i.test(draft);
  const stub = /up significantly|at a pre-money valuation/i.test(draft);
  if (kind === "close" || kind === "broad") {
    if (exact) problems.push("an exact restricted figure remains");
    if (/pre-money|post-money|\bvaluation\b/i.test(draft)) problems.push("a valuation remains");
    if (stub) problems.push("a stub or an unsupported intensifier");
    if (notice) problems.push(`notice: ${notice}`);
    if (/only today|only the source|beyond those in the source|based solely|no figures or claims beyond/i.test(note)) problems.push("the note claims source-only content");
    const leaks = result.pastFinals?.leaks || [];
    const descriptions = leaks.filter((row) => String(row.key || "").startsWith("description:"));
    if (/SaaS platform/i.test(draft) && !descriptions.length) problems.push("the description was not marked");
  }
  if (kind === "close") {
    if (!/more than USD 9 million/i.test(draft)) problems.push("Close revenue approximation is missing");
    if (!/nearly 20,000/i.test(draft)) problems.push("Close merchant approximation is missing");
    if (!/double-digit/i.test(draft)) problems.push("Close growth band is missing");
  }
  if (kind === "broad") {
    if (!/close to USD 10 million/i.test(draft)) problems.push("Broad revenue approximation is missing");
    if (!/more than (?:USD )?10,000/i.test(draft)) problems.push("Broad merchant approximation is missing");
    if (/more than USD 9 million/i.test(draft)) problems.push("Broad used the Close revenue wording");
    if (exact) problems.push("Broad kept an exact figure");
  }
  if (kind === "complete") {
    if (!exact && !/USD 9\.1|65%|18,000|USD 8 million|USD 40 million/i.test(draft)) problems.push("a complete draft dropped the source figures");
    if (notice) problems.push(`a complete draft was noticed: ${notice}`);
  }
  if (kind === "published") {
    if (notice) problems.push(`a published figure was noticed: ${notice}`);
    if (/more than USD 9 million|close to USD 10 million|nearly 20,000/i.test(draft) && !/USD 9\.1 million/.test(draft)) {
      problems.push("a published figure was approximated");
    }
  }
  return problems;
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
  const faithful = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b656c/finals.json"), "utf8"));
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  process.env.AUTH_MODE = "on";
  const account = {
    id: "b657-live",
    email: "b657@example.com",
    name: "B657",
    spelling: "US",
    thousands: "comma",
    style_choices: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  const rows = faithful.rows.map(sqlFinal);
  setSqlOverrideForTests({
    query(text) {
      const sql = String(text);
      if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) return [account];
      if (sql.includes("review_state")) return rows;
      return [];
    },
  });
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
  const handler = (await import("../../../api/generate.js")).default;
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (Number(spent) + Number(next) > CAP + (once ? 0 : 0.005)) {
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
  const plan = once
    ? [["close", 1]]
    : [
      ["close", 1],
      ["close", 2],
      ["close", 3],
      ["broad", 1],
      ["complete", 1],
      ["published", 1],
    ];
  for (const [kind, pass] of plan) {
    if (spent + (once ? 0.01 : NEXT_ESTIMATE) > CAP) {
      stopped = `stopped before ${kind} run ${pass} at USD ${spent.toFixed(6)}`;
      break;
    }
    account.style_choices = kind === "broad" ? { confidentialFigures: "broad" } : null;
    const before = calls.length;
    const started = Date.now();
    const res = resOf();
    try {
      await handler({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b657" },
        body: bodyFor(kind),
      }, res);
    } catch (err) {
      stopped = `${kind} run ${pass} threw: ${err?.message || err}`;
      break;
    }
    const cost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    spent += cost;
    const itemised = calls.slice(before);
    const result = {
      kind,
      pass,
      status: res.statusCode,
      error: res.body?.ok === false ? res.body.error : "",
      draft: res.body?.draftText || "",
      publicFigureNote: res.body?.publicFigureNote || "",
      methodologyNote: res.body?.methodologyNote || "",
      spelling: account.spelling,
      closeness: kind === "broad" ? "broad" : "close",
      calls: itemised.map((row) => ({ trace: row.traceName, costUsd: row.costUsd })),
      costUsd: cost,
      runningUsd: spent,
      ms: Date.now() - started,
    };
    result.problems = res.body?.ok === false
      ? [`handler ${res.statusCode}: ${res.body.error}`]
      : problemsOf(kind, res.body || {}, account.spelling);
    runs.push(result);
    console.log(JSON.stringify({
      kind,
      pass,
      status: res.statusCode,
      costUsd: cost,
      runningUsd: Number(spent.toFixed(6)),
      problems: result.problems,
      note: result.publicFigureNote,
      calls: result.calls,
    }));
  }
  const output = {
    capUsd: CAP,
    totalUsd: spent,
    stopped,
    accountSpelling: account.spelling,
    runs,
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, once ? "confirm.json" : "live.json"), `${JSON.stringify(output, null, 2)}\n`);
  console.log(JSON.stringify({ totalUsd: spent, stopped, runs: runs.length, failed: runs.filter((row) => row.problems.length).length }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
