/**
 * B691 A3. One short Generate + Review with non-default house-style choices.
 * Cap USD 0.30. Short pasted sources only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.30;
const dir = path.dirname(fileURLToPath(import.meta.url));

/** Opposite of new-account defaults (item 4). */
const NON_DEFAULT = Object.freeze({
  spelling: "US",
  thousands: "comma",
  managerTerm: "investment_partner",
  comparables: "public_market",
  yearOnYear: "on",
  oxfordComma: "off",
  countryAbbrev: "dotted",
  bannedWords: [],
});

const SOURCE = [
  {
    id: "src-1",
    kind: "paste",
    name: "Pasted source 1",
    title: "Pasted source 1",
    role: "facts",
    publicationState: "restricted",
    text:
      "Aldermoor Capital Fund VI update, as at 30 September 2026. "
      + "The investment partner reported that revenue rose 8% year on year. "
      + "Public market comparables supported the valuation. "
      + "The US and UK funds both contributed. "
      + "EBITDA was EUR 12 million.",
  },
];

const REQUEST = {
  outputType: "reporting_commentary",
  visibility: "complete",
  writingFor: "Aldermoor Capital",
  investmentName: "Aldermoor Capital Fund VI",
  asAt: "30 September 2026",
  sources: SOURCE,
};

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
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  const { resolveStyleChoices } = await import("../../../lib/style-guide/render.mjs");
  const { applyGuideAutoFix } = await import("../../../lib/style-guide/auto-fix.mjs");
  const { applyConventionNotesToCard } = await import("../../../lib/qc/convention-scan.mjs");

  process.env.AUTH_MODE = "on";
  const account = {
    id: "b691-live",
    email: "b691@example.com",
    name: "B691 Test",
    spelling: "US",
    thousands: "comma",
    style_choices: { ...NON_DEFAULT },
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };

  setSqlOverrideForTests({
    query(text) {
      const sql = String(text);
      if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) {
        return [account];
      }
      if (sql.includes("review_state") || sql.includes("past") || sql.includes("text_list")) return [];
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
  globalThis.__ceLlmCost = (row) => {
    calls.push({ trace: row.traceName, costUsd: row.costUsd, model: row.model });
  };

  let spent = 0;
  async function call(name, handler, body) {
    const before = calls.length;
    const started = Date.now();
    const res = resOf();
    await handler({
      method: "POST",
      headers: { origin: "http://localhost:5173", authorization: "Bearer b691" },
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
      costUsd: Number(delta.toFixed(6)),
      runningUsd: Number(spent.toFixed(6)),
      ms: Date.now() - started,
      calls: calls.slice(before),
    };
  }

  const resolved = resolveStyleChoices(NON_DEFAULT);
  const gen = await call("generate", generate, REQUEST);
  const draft = String(gen.body?.draftText || "");

  const probe =
    "The general partner used listed comparables year over year in the US market. "
    + "Legal, tax and operations advisers attended.";
  const fixed = applyGuideAutoFix(probe, { styleChoices: NON_DEFAULT });
  const card = applyConventionNotesToCard(
    { statement: probe, houseStyleConcerns: [] },
    { houseStyle: NON_DEFAULT },
  );
  const codes = (card.houseStyleConcerns || []).map((row) => row.concernCode || row.ruleId);

  const review = draft
    ? await call("review", analyse, {
      draftText: draft,
      outputType: "reporting_commentary",
      visibility: "complete",
      writingFor: REQUEST.writingFor,
      investmentName: REQUEST.investmentName,
      asAt: REQUEST.asAt,
      sources: SOURCE,
      evidenceEnabled: true,
      editorialEnabled: true,
      complianceEnabled: true,
      houseStyle: NON_DEFAULT,
    })
    : null;

  const problems = [];
  if (!gen.ok) problems.push(gen.error || `generate status ${gen.status}`);
  if (!draft) problems.push("empty draft");
  if (resolved.managerTerm !== "investment_partner") problems.push("choices not investment_partner");
  if (resolved.comparables !== "public_market") problems.push("choices not public_market");
  if (resolved.yearOnYear !== "on") problems.push("choices not year on year");
  if (resolved.oxfordComma !== "off") problems.push("choices not oxford off");
  if (resolved.countryAbbrev !== "dotted") problems.push("choices not dotted");

  // Draft should follow chosen forms when those words appear.
  if (/\bgeneral partner\b/i.test(draft)) problems.push("draft still says general partner");
  if (/\blisted comparables\b/i.test(draft)) problems.push("draft still says listed comparables");
  if (/\byear over year\b/i.test(draft)) problems.push("draft still says year over year");
  if (/\b(US|UK)\b/.test(draft) && !/\bU\.S\.\b/.test(draft) && !/\bU\.K\.\b/.test(draft)) {
    problems.push("draft uses plain US/UK under dotted choice");
  }

  // B693. Firm term is never auto-swapped; the other four conventions still are.
  const expectedFixed =
    "The general partner used public market comparables year on year in the U.S. market. "
    + "Legal, tax and operations advisers attended.";
  if (fixed.text !== expectedFixed) {
    problems.push(`auto-fix mismatch: ${JSON.stringify(fixed.text)}`);
  }
  if (fixed.fired?.includes("manager_term")) problems.push("manager_term auto-fix fired");
  for (const code of ["general_partner", "public_market_comparables", "year_on_year", "country_abbreviation"]) {
    if (!codes.includes(code)) problems.push(`house style miss ${code}`);
  }
  // Oxford off: a missing Oxford comma must not be flagged.
  if (codes.includes("oxford_comma")) problems.push("oxford flagged while choice is off");
  if (review && !review.ok) problems.push(review.error || `review status ${review.status}`);

  const out = {
    ok: problems.length === 0,
    problems,
    choices: resolved,
    draft,
    houseStyleProbe: {
      fixedText: fixed.text,
      fired: fixed.fired || [],
      codes,
      concerns: card.houseStyleConcerns || [],
    },
    generate: {
      status: gen.status,
      costUsd: gen.costUsd,
      ms: gen.ms,
      calls: gen.calls,
    },
    review: review
      ? {
        status: review.status,
        costUsd: review.costUsd,
        ms: review.ms,
        calls: review.calls,
        statementCount: Array.isArray(review.body?.statements) ? review.body.statements.length : null,
      }
      : null,
    totalCostUsd: Number(spent.toFixed(6)),
    estimateUsd: { low: 0.15, high: 0.25 },
  };

  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify({
    ok: out.ok,
    problems: out.problems,
    totalCostUsd: out.totalCostUsd,
    draftHead: draft.slice(0, 240),
    houseCodes: codes,
  }, null, 2));
  if (!out.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err?.stack || err?.message || err);
  process.exit(1);
});
