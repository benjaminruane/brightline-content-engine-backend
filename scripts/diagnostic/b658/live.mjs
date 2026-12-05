/**
 * B658 live check. Real generate handler, two Shopify drafts.
 * Cap USD 0.30. No Review: the partial-support miss predates B657a.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.3;
const NEXT_DRAFT = 0.06;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "../../..");
const request = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b656c/request.json"), "utf8"));
const CARRIED = /organic growth|capital-efficient|reinvestment|SaaS platform|go-to-market/i;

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
    id: "b658-live",
    email: "b658@example.com",
    name: "B658",
    spelling: "US",
    thousands: "comma",
    style_choices: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  setSqlOverrideForTests({
    query(text) {
      const sql = String(text);
      if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) return [account];
      if (sql.includes("review_state")) return faithful.rows.map(sqlFinal);
      return [];
    },
  });
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
  const generate = (await import("../../../api/generate.js")).default;
  resetGuardSpend();
  setSpendListener((spent, next = 0) => {
    if (Number(spent) + Number(next) > CAP) {
      const err = new Error(`live cap USD ${CAP}`);
      err.name = "SpendCapError";
      throw err;
    }
  });
  const calls = [];
  globalThis.__ceLlmCost = (row) => { calls.push({ trace: row.traceName, costUsd: row.costUsd }); };
  let spent = 0;
  const runs = [];

  for (const name of ["draft-1", "draft-2"]) {
    if (spent + NEXT_DRAFT > CAP) {
      runs.push({ name, skipped: true, reason: `spent ${spent} plus ${NEXT_DRAFT} would pass the cap` });
      break;
    }
    const before = calls.length;
    const res = resOf();
    let error = "";
    try {
      await generate({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b658" },
        body: request,
      }, res);
    } catch (err) {
      error = err?.message || String(err);
    }
    const cost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    const delta = cost > spent ? cost - spent : cost;
    spent += delta;
    const draft = res.body?.draftText || "";
    const leaks = res.body?.pastFinals?.leaks || [];
    const note = res.body?.methodologyNote || "";
    const panel = (res.body?.pastFinals?.usage || []).map((row) => row.explanation);
    const problems = [];
    if (res.statusCode !== 200) problems.push(`status ${res.statusCode} ${res.body?.error || error}`);
    if (/USD 9\.1|65%|USD 8 million|USD 40 million|nearly 20,000/.test(draft)) problems.push("an exact restricted figure or a coarser count survived");
    if (/18,000/.test(draft) && !/about 18,000/.test(draft)) problems.push("18,000 was not kept as about 18,000");
    const carried = draft.split(/(?<=[.!?])\s+/).filter((sentence) => CARRIED.test(sentence));
    for (const sentence of carried) {
      const marked = leaks.some((item) => item.phrase && sentence.includes(item.phrase) && /not today's sources/.test(item.message || ""));
      if (!marked) problems.push(`unmarked carried sentence: ${sentence}`);
    }
    if (leaks.length && !/carried over and is marked/.test(`${note}\n${panel.join("\n")}`)) problems.push("the panel or note does not say a sentence was carried over");
    if (leaks.length && /only today's sources|based solely|only figures and facts/i.test(note)) problems.push("the note claims only today's sources");
    const row = {
      name,
      status: res.statusCode,
      error,
      costUsd: delta,
      runningUsd: spent,
      draft,
      leaks: leaks.map((item) => ({ phrase: item.phrase, message: item.message })),
      panel,
      methodologyNote: note,
      calls: calls.slice(before),
      problems,
    };
    runs.push(row);
    console.log(JSON.stringify({ name, status: row.status, costUsd: row.costUsd, runningUsd: spent, problems }));
  }

  const out = { capUsd: CAP, spentUsd: spent, runs };
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  const failed = runs.some((row) => row.problems?.length);
  if (failed) process.exitCode = 1;
}

mkdirSync(dir, { recursive: true });
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
