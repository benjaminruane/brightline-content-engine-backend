/**
 * B657a live check. Real generate and analyse handlers.
 * Cap USD 0.40. Two Close drafts, then three Reviews.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.4;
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

function cardOf(row) {
  const card = row?.qcCard || {};
  const proposal = card.conflictProposal?.proposedChange
    || card.evidenceSuggestedDirection
    || card.evidenceProposal?.proposedChange
    || "";
  return {
    text: row?.text || card.statement || "",
    state: card.sentenceState || card.statementVerdict?.state || "",
    label: card.sentenceLabel || "",
    reason: card.shownReason || "",
    proposal,
  };
}

function panelLines(body) {
  const report = body?.pastFinals;
  const lines = [];
  const walk = (value) => {
    if (typeof value === "string" && /today|text|source/i.test(value) && value.length < 400) lines.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(report);
  return [...new Set(lines)].slice(0, 12);
}

async function main() {
  const faithful = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b656c/finals.json"), "utf8"));
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  process.env.AUTH_MODE = "on";
  const account = {
    id: "b657a-live",
    email: "b657a@example.com",
    name: "B657a",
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
  const analyse = (await import("../../../api/analyse-statements.js")).default;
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
  const record = (row) => {
    runs.push(row);
    console.log(JSON.stringify({ name: row.name, status: row.status, costUsd: row.costUsd, runningUsd: row.runningUsd, problems: row.problems }));
  };

  async function call(name, handler, body) {
    if (spent + 0.02 > CAP) return { stopped: true };
    const before = calls.length;
    const started = Date.now();
    const res = resOf();
    await handler({
      method: "POST",
      headers: { origin: "http://localhost:5173", authorization: "Bearer b657a" },
      body,
    }, res);
    const cost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    const delta = cost > spent ? cost - spent : cost;
    spent += delta;
    return {
      name,
      status: res.statusCode,
      ok: res.body?.ok === true,
      error: res.body?.ok === false ? res.body.error : "",
      body: res.body,
      costUsd: delta,
      runningUsd: Number(spent.toFixed(6)),
      ms: Date.now() - started,
      calls: calls.slice(before),
    };
  }

  const drafts = [];
  for (const pass of [1, 2]) {
    const result = await call(`close-${pass}`, generate, request);
    if (result.stopped) break;
    const draft = result.body?.draftText || "";
    const note = result.body?.methodologyNote || "";
    const panel = panelLines(result.body);
    const problems = [];
    if (!result.ok) problems.push(result.error || `status ${result.status}`);
    if (/USD 9\.1|USD 8 million|USD 40 million|\b65%|\bvaluation\b|\bIRR\b|\bDPI\b/i.test(draft)) problems.push("restricted figure or investment term");
    if (/financing of\.|up significantly/i.test(draft)) problems.push("stub");
    if (!/more than USD 9 million|double-digit/i.test(draft)) problems.push("fixed-meaning approximation missing");
    if (/\bnearly 20,000\b/i.test(draft)) problems.push("nearly 20,000 remains");
    if (/valuation figures are rounded/i.test(note)) problems.push("note mentions a valuation the draft may not contain");
    if (panel.some((line) => /today's texts/i.test(line))) problems.push("panel says today's texts");
    drafts.push(draft);
    record({
      name: result.name,
      status: result.status,
      costUsd: result.costUsd,
      runningUsd: result.runningUsd,
      ms: result.ms,
      problems,
      draft,
      note,
      panel,
      calls: result.calls,
    });
  }

  const good = drafts.find((draft) => /more than USD 9 million/i.test(draft) && /double-digit/i.test(draft)) || drafts[0] || "";
  const reviews = [
    {
      name: "review-good",
      outputType: "linkedin_post",
      visibility: "public",
      draftText: good,
    },
    {
      name: "review-mixed",
      outputType: "linkedin_post",
      visibility: "public",
      draftText: "Shopify reached annualized revenue of more than USD 10 million in October 2026. Shopify now serves nearly 20,000 merchants.",
    },
    {
      name: "review-complete",
      outputType: "investor_letter",
      visibility: "complete",
      draftText: "Shopify reached annualized revenue of more than USD 9 million in October 2026, with double-digit growth year on year.",
    },
  ];
  for (const review of reviews) {
    if (!review.draftText) continue;
    const result = await call(review.name, analyse, {
      draftText: review.draftText,
      outputType: review.outputType,
      visibility: review.visibility,
      eventType: request.eventType,
      authoringOrganisation: "Halden Group",
      evidenceEnabled: true,
      editorialEnabled: true,
      complianceEnabled: true,
      sources: request.sources,
      houseStyle: request.houseStyle,
      investment: request.investment,
    });
    if (result.stopped) break;
    const cards = (result.body?.statements || []).map(cardOf);
    const problems = [];
    if (!result.ok) problems.push(result.error || `status ${result.status}`);
    const proposals = cards.map((card) => card.proposal).join("\n");
    if (/USD 9\.1 million|USD 8 million|USD 40 million|\b65%/.test(proposals) && review.visibility === "public") problems.push("a proposal puts back an exact restricted figure");
    record({
      name: result.name,
      status: result.status,
      costUsd: result.costUsd,
      runningUsd: result.runningUsd,
      ms: result.ms,
      problems,
      cards,
      calls: result.calls,
    });
  }

  const output = { capUsd: CAP, totalUsd: spent, runs };
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(output, null, 2)}\n`);
  console.log(JSON.stringify({ totalUsd: spent, failed: runs.filter((row) => row.problems.length).map((row) => row.name) }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
