/**
 * B693 A3. Two short Reviews on one text (text cost sum) plus one short Generate
 * with Investment partner and a source that says portfolio manager.
 * Cap USD 0.25. Short pasted sources only. Never the long 3i PDF.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.25;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REVIEW_ID = "b693-live-text";

const CHOICES = Object.freeze({
  spelling: "US",
  thousands: "comma",
  managerTerm: "investment_partner",
  comparables: "listed",
  yearOnYear: "on",
  oxfordComma: "on",
  countryAbbrev: "plain",
  bannedWords: [],
});

const DRAFT = "Revenue rose in the quarter. The portfolio manager raised the fund.";

const SOURCE = [
  {
    id: "src-1",
    kind: "paste",
    name: "Pasted source 1",
    title: "Pasted source 1",
    role: "facts",
    publicationState: "restricted",
    text:
      "Aldermoor note, as at 30 September 2026. "
      + "Revenue rose in the quarter. "
      + "The portfolio manager raised the fund in May 2026. "
      + "EBITDA was EUR 4 million.",
  },
];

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
  const { setSqlOverrideForTests, getSql } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  const { applyGuideAutoFix } = await import("../../../lib/style-guide/auto-fix.mjs");
  const { applyConventionNotesToCard } = await import("../../../lib/qc/convention-scan.mjs");
  const { textCostUsd } = await import("../../../lib/spend/admin-costs.mjs");

  process.env.AUTH_MODE = "on";
  const account = {
    id: "b693-live",
    email: "admin@example.com",
    name: "B693 Admin",
    spelling: "US",
    thousands: "comma",
    style_choices: { ...CHOICES },
    monthly_allowance_usd: null,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };

  const spendRows = [];
  setSqlOverrideForTests({
    async query(text, params) {
      const sql = String(text);
      if (sql.includes("from accounts") || sql.includes("into accounts") || sql.includes("update accounts")) {
        return [account];
      }
      if (sql.includes("insert into spend_events")) {
        spendRows.push({
          account_id: params[0],
          route: params[1],
          review_id: params[2],
          cost_usd: Number(params[3]) || 0,
        });
        return [];
      }
      if (sql.includes("sum(cost_usd)") && sql.includes("review_id")) {
        const sum = spendRows
          .filter((row) => row.account_id === params[0] && row.review_id === params[1])
          .reduce((total, row) => total + row.cost_usd, 0);
        return sum > 0 ? [{ spent: sum }] : [{ spent: null }];
      }
      if (sql.includes("sum(cost_usd)")) {
        const sum = spendRows
          .filter((row) => row.account_id === params[0])
          .reduce((total, row) => total + row.cost_usd, 0);
        return [{ spent: sum }];
      }
      if (sql.includes("from review_state") && sql.includes("account_id")) {
        return [{ review_id: REVIEW_ID }];
      }
      if (sql.includes("from review_state")) {
        return [{
          review_id: REVIEW_ID,
          account_id: account.id,
          owner_key: "owner",
          state: { draftText: DRAFT },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }];
      }
      return [];
    },
  });
  process.env.ADMIN_EMAILS = account.email;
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

  const problems = [];
  const runs = [];
  let spent = 0;

  async function call(name, handler, body) {
    const started = Date.now();
    const res = resOf();
    await handler({
      method: "POST",
      headers: {
        origin: "http://localhost:5173",
        authorization: "Bearer b693",
        "x-timezone": "Asia/Singapore",
      },
      body: { ...body, reviewId: REVIEW_ID },
    }, res);
    const cost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    spent += cost;
    const row = {
      name,
      status: res.statusCode,
      ok: res.body?.ok === true,
      error: res.body?.ok === false ? res.body.error : "",
      costUsd: Number(cost.toFixed(6)),
      runningUsd: Number(spent.toFixed(6)),
      ms: Date.now() - started,
      reviewCost: cost,
      draftText: typeof res.body?.draftText === "string" ? res.body.draftText : "",
      body: res.body,
    };
    runs.push(row);
    return row;
  }

  const reviewBody = {
    draftText: DRAFT,
    outputType: "reporting_commentary",
    visibility: "complete",
    writingFor: "Aldermoor Capital",
    investmentName: "Aldermoor Capital Fund VI",
    asAt: "30 September 2026",
    sources: SOURCE,
    evidenceEnabled: true,
    editorialEnabled: false,
    complianceEnabled: false,
    houseStyle: CHOICES,
  };

  const first = await call("review-1", analyse, reviewBody);
  const second = await call("review-2", analyse, reviewBody);
  if (!first.ok) problems.push(`review-1: ${first.error || first.status}`);
  if (!second.ok) problems.push(`review-2: ${second.error || second.status}`);

  const sql = getSql();
  const textTotal = await textCostUsd(sql, account.id, REVIEW_ID);
  const expectedSum = Number(((first.reviewCost || 0) + (second.reviewCost || 0)).toFixed(6));
  if (!(textTotal > 0)) problems.push(`text cost missing: ${textTotal}`);
  if (Math.abs(Number(textTotal) - expectedSum) > 0.0001) {
    problems.push(`text cost ${textTotal} != sum of reviews ${expectedSum}`);
  }

  const gen = await call("generate", generate, {
    outputType: "reporting_commentary",
    visibility: "complete",
    writingFor: "Aldermoor Capital",
    investmentName: "Aldermoor Capital Fund VI",
    asAt: "30 September 2026",
    sources: SOURCE,
    houseStyle: CHOICES,
    styleChoices: CHOICES,
  });
  if (!gen.ok) problems.push(`generate: ${gen.error || gen.status}`);
  const draft = gen.draftText || "";
  if (/\binvestment partners?\b/i.test(draft) && /portfolio\s+investment\s+partner/i.test(draft)) {
    problems.push("code swapped portfolio manager into portfolio investment partner");
  }
  // Auto-fix must leave portfolio manager alone when it appears in a probe.
  const probe = "The portfolio manager raised the fund with listed comparables.";
  const fixed = applyGuideAutoFix(probe, { styleChoices: CHOICES });
  if (!/portfolio manager/i.test(fixed.text)) {
    problems.push(`auto-fix changed portfolio manager: ${JSON.stringify(fixed.text)}`);
  }
  if (fixed.fired?.includes("manager_term")) problems.push("manager_term fired on Generate auto-fix");

  const card = applyConventionNotesToCard(
    { statement: "The portfolio manager raised the fund.", houseStyleConcerns: [] },
    { houseStyle: CHOICES },
  );
  const codes = (card.houseStyleConcerns || []).map((row) => row.concernCode || row.ruleId);
  if (!codes.includes("general_partner")) {
    problems.push("Review did not flag portfolio manager for the writer");
  }

  const out = {
    ok: problems.length === 0,
    problems,
    textTotal,
    expectedSum,
    runs: runs.map(({ body, ...rest }) => rest),
    draft,
    fixedText: fixed.text,
    fired: fixed.fired || [],
    flagCodes: codes,
    spendRows,
    totalUsd: Number(spent.toFixed(6)),
  };

  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    ok: out.ok,
    problems: out.problems,
    textTotal: out.textTotal,
    expectedSum: out.expectedSum,
    totalUsd: out.totalUsd,
    draftHasPortfolioManager: /\bportfolio manager\b/i.test(draft),
    flagCodes: out.flagCodes,
  }, null, 2));
  if (!out.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
