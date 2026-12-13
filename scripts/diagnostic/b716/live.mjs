/**
 * B716 step 5. Harbourline twice on the local handler (preview database,
 * cache off), then one deployed preview review each of GP and
 * calloway-consistency via scripts/live/preview-review.mjs.
 *
 * The shared cap is USD 6 for steps 2, 5 and 6. Step 2 spend is read from
 * name-case.json. This script stops before a review whose estimate would
 * pass what is left.
 *
 *   node scripts/diagnostic/b716/live.mjs <merge-commit>
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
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
const EXAMPLES = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
const SHARED_CAP = 6;
const TEST_USER = "user_3NNKfbKM5XNd6JicZRhJE0H0BIq";
const HARBOUR_ONE = 1.0;
const GP_ESTIMATE = 0.72;
const CALLOWAY_ESTIMATE = 0.45;

function money(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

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
  const claimIndex = Number.isFinite(card.index) ? card.index : index;
  return {
    sentenceId: `S${claimIndex + 1}`,
    index: claimIndex,
    sentence: String(card.statement || row?.text || "").replace(/\s+/g, " ").trim(),
    colour: card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "",
    label: card.sentenceLabel || card?.combinedVerdict?.label || "",
    bucket: String(reading.bucket || "").toLowerCase(),
    notes: [
      ...noteRows(card, "house", card.houseStyleConcerns),
      ...noteRows(card, "editorial", card.editorialConcerns),
      ...noteRows(card, "caution", card.complianceConcerns),
    ],
  };
}

function pairTheme(pair) {
  const quotes = `${pair?.leftQuote || ""} ${pair?.rightQuote || ""} ${pair?.note || ""}`;
  if (/12\s*%/.test(quotes) && /8\.4/.test(quotes)) return "12-vs-8.4";
  if (/Haldor Wind/i.test(quotes) && /Haldor Energy/i.test(quotes)) return "haldor-name";
  if (/412/.test(quotes) && /421/.test(quotes)) return "412-vs-421";
  if (/22/.test(quotes) && /million/i.test(quotes)) return "restatement-22";
  if (/30 June/i.test(quotes) && /30 September/i.test(quotes)) return "dated-nav";
  return "other";
}

function harbourJob() {
  return {
    draft: textFile("harbourline-draft.txt"),
    sources: [
      { id: "b716-harbourline-press", name: "Kestrel Partners sale of Harbourline Foods", text: textFile("harbourline-press.txt"), role: "facts", mimeType: "text/plain", publicationState: "published_external" },
      { id: "b716-harbourline-distribution", name: "Kestrel Partners Fund IV distribution notice", text: textFile("harbourline-distribution.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
      { id: "b716-harbourline-quarterly", name: "Kestrel Partners Fund IV quarterly report, Q2 2026", text: textFile("harbourline-letter.txt"), role: "facts", mimeType: "text/plain", publicationState: "restricted" },
    ],
  };
}

function oneRunOnly(runs) {
  if (runs.length < 2) return [];
  const [a, b] = runs;
  const ids = new Set([...a.cards, ...b.cards].map((card) => card.sentenceId));
  const rows = [];
  for (const id of ids) {
    const left = a.cards.find((card) => card.sentenceId === id);
    const right = b.cards.find((card) => card.sentenceId === id);
    const leftNotes = (left?.notes || []).map((note) => `${note.kind}:${note.rule}:${note.note}`);
    const rightNotes = (right?.notes || []).map((note) => `${note.kind}:${note.rule}:${note.note}`);
    for (const note of leftNotes.filter((item) => !rightNotes.includes(item))) {
      rows.push({ sentenceId: id, run: a.run, kind: "note", value: note });
    }
    for (const note of rightNotes.filter((item) => !leftNotes.includes(item))) {
      rows.push({ sentenceId: id, run: b.run, kind: "note", value: note });
    }
    if ((left?.label || "") !== (right?.label || "")) {
      rows.push({ sentenceId: id, run: a.run, kind: "label", value: left?.label || "(none)" });
      rows.push({ sentenceId: id, run: b.run, kind: "label", value: right?.label || "(none)" });
    }
  }
  return rows;
}

function juneCard(run) {
  return run?.cards?.find((card) => /17 June 2026/.test(card.sentence)) || null;
}

function percentCard(run) {
  return run?.cards?.find((card) => card.sentenceId === "S13") || null;
}

function commaNotes(card) {
  return (card?.notes || []).filter((note) => /\bcomma\b/i.test(note.note)).map((note) => `${note.rule}: ${note.note}`);
}

function percentNotes(card) {
  return (card?.notes || []).filter((note) => note.rule === "percentage_notation").map((note) => note.note);
}

function harbourChecks(runs) {
  const checks = [];
  const june = runs.map(juneCard);
  const commas = june.map(commaNotes);
  checks.push({
    name: "Harbourline has no comma note after 17 June 2026",
    pass: june.every(Boolean) && commas.every((list) => list.length === 0),
    detail: june.map((card, index) => `run ${index + 1} ${card?.sentenceId || "missing"}: ${commas[index].join("; ") || "(none)"}`).join(" | "),
  });
  const s13 = runs.map(percentCard);
  const percents = s13.map(percentNotes);
  const same = percents.length === 2 && percents[0].join(" || ") === percents[1].join(" || ") && percents[0].length > 0;
  const onIrr = s13.every((card) => card && /15\.9 percent/.test(card.sentence));
  checks.push({
    name: "Harbourline percentage-notation note on S13 is the same on both runs",
    pass: Boolean(s13[0] && s13[1]) && same && onIrr,
    detail: s13.map((card, index) => `run ${index + 1} ${card?.sentenceId || "missing"} "${card?.sentence || ""}": ${percents[index].join("; ") || "(none)"}`).join(" | "),
  });
  return checks;
}

function gpCheck(run) {
  const cards = run?.cards || [];
  const s8 = cards.find((card) => card.sentenceId === "S8");
  const expects = cards.find((card) => /\bexpects\b/i.test(card.sentence || ""));
  const beyond = (card) => Boolean(card && (card.bucket === "beyond" || /\bbeyond\b/i.test(card.label || "")));
  return {
    name: "GP S8 goes beyond on firmness",
    pass: beyond(s8) && beyond(expects) && expects?.sentenceId === "S8",
    detail: `S8 bucket ${s8?.bucket || "(none)"} label ${s8?.label || "(none)"}. Expects card ${expects?.sentenceId || "missing"} bucket ${expects?.bucket || "(none)"}. ${s8?.sentence || ""}`,
  };
}

function callowayCheck(run) {
  const pairs = run?.consistency?.pairs || [];
  const themes = pairs.map(pairTheme);
  const expected = ["12-vs-8.4", "haldor-name", "412-vs-421"];
  const extra = themes.filter((theme) => !expected.includes(theme));
  const missing = expected.filter((theme) => !themes.includes(theme));
  const headline = pairs.find((pair) => pairTheme(pair) === "12-vs-8.4");
  const names = [headline?.leftName, headline?.rightName].filter(Boolean);
  const lines = run?.consistency?.lines || [];
  const cards = run?.cards || [];
  const contiguous = cards.length > 0 && cards.every((card, index) => card.sentenceId === `S${index + 1}`);
  const badNames = lines.filter((line) => {
    const named = String(line.name || "");
    const hasCard = Number.isInteger(line.statementIndex) && line.statementIndex >= 0;
    if (named === "Headline") return false;
    if (hasCard) return named !== `S${line.statementIndex + 1}`;
    return /^S\d+$/.test(named);
  });
  const headlineNamed = lines.some((line) => line.name === "Headline");
  return [
    {
      name: "Calloway consistency pairs match the three expected pairs",
      pass: pairs.length === 3 && missing.length === 0 && extra.length === 0 && names.includes("Headline"),
      detail: `themes ${themes.join(", ") || "(none)"}. missing ${missing.join(", ") || "none"}. extra ${extra.join(", ") || "none"}. names ${names.join(" / ") || "(none)"}`,
    },
    {
      name: "Calloway numbering: cards S1 to Sn, headline named Headline",
      pass: contiguous && headlineNamed && badNames.length === 0,
      detail: `cards ${cards.length}. headline ${headlineNamed ? "Headline" : "missing"}. bad names ${badNames.map((line) => `${line.id}=${line.name}`).join(", ") || "none"}`,
    },
  ];
}

async function waitForCommit(previewJson, commit) {
  const deadline = Date.now() + 10 * 60 * 1000;
  let last = "";
  while (Date.now() < deadline) {
    const health = await previewJson("/api/health", { method: "GET", timeoutMs: 20000 });
    last = health.status === 200 ? (health.body?.build?.commit || "") : `status ${health.status}`;
    console.log(`health ${last}`);
    const same = last === commit || (last.length >= 7 && commit.startsWith(last)) || (commit.length >= 7 && last.startsWith(commit));
    if (same) return last;
    await new Promise((resolve) => setTimeout(resolve, 15000));
  }
  throw new Error(`health did not show ${commit} within 10 minutes. Last seen ${last || "(empty)"}.`);
}

function runPreviewReview(name) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/live/preview-review.mjs", name], {
      cwd: ROOT,
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`preview-review ${name} exited ${code}`));
    });
  });
}

function readDeployed(fileName) {
  return JSON.parse(readFileSync(path.join(__dirname, fileName), "utf8"));
}

function listFromSpend(spend, pricing) {
  const byModel = spend?.byModel && typeof spend.byModel === "object" ? spend.byModel : null;
  if (!byModel) return null;
  let total = 0;
  for (const [key, bucket] of Object.entries(byModel)) {
    const slash = key.indexOf("/");
    const provider = slash >= 0 ? key.slice(0, slash) : "";
    const model = slash >= 0 ? key.slice(slash + 1) : key;
    const rate = pricing?.[provider]?.[model];
    if (!rate) return null;
    total += ((Number(bucket.inputTokens) || 0) / 1e6) * rate.input;
    total += ((Number(bucket.outputTokens) || 0) / 1e6) * rate.output;
  }
  return money(total);
}

function writeSummary(out) {
  const lines = [];
  lines.push("# B716 live checks");
  lines.push("");
  lines.push(`Shared cap USD ${out.sharedCapUsd}. Step 2 already spent USD ${out.spentBeforeUsd}.`);
  lines.push(`Estimate before step 5 model calls: Harbourline two runs USD ${out.estimate.harbourlineTwo} (USD ${HARBOUR_ONE} each; B712 two-run route was USD 1.709592, B696 one run was USD 0.963841). GP USD ${out.estimate.gp} (B712 deployed route USD 0.655927, rounded up). Calloway consistency USD ${out.estimate.calloway} (local runs USD 0.444068 and USD 0.350001).`);
  lines.push(`This script route USD ${out.routeUsd}. List USD ${out.listUsd ?? "(missing)"}.`);
  lines.push(`Health commit ${out.healthCommit || "(missing)"}. Expected ${out.expectedCommit}.`);
  lines.push(`Test user ${TEST_USER}. Harbourline cache off, preview database. Deployed cache is the preview function's own cache.`);
  if (out.stopped) lines.push(`Stopped: ${out.stopped}`);
  lines.push("");
  lines.push("## Cost by text");
  lines.push("");
  for (const row of out.perText) {
    lines.push(`- ${row.key}: route USD ${row.routeUsd ?? "(missing)"}, list USD ${row.listUsd ?? "(missing)"}, calls ${row.calls ?? "(missing)"}`);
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
  if (!out.oneRunOnly.length) lines.push("None.");
  for (const row of out.oneRunOnly) {
    lines.push(`- Harbourline ${row.sentenceId} run ${row.run} ${row.kind}: ${row.value}`);
  }
  lines.push("");
  writeFileSync(path.join(__dirname, "live-summary.md"), `${lines.join("\n")}\n`);
}

async function main() {
  const expectedCommit = String(process.argv[2] || "").trim();
  if (!/^[0-9a-f]{7,40}$/.test(expectedCommit)) {
    throw new Error("pass the merge commit sha");
  }
  mkdirSync(__dirname, { recursive: true });
  const nameCase = JSON.parse(readFileSync(path.join(__dirname, "name-case.json"), "utf8"));
  const spentBefore = money(nameCase.routeUsd);
  if (!(spentBefore > 0)) throw new Error("name-case.json has no route spend. The shared cap cannot be applied.");
  const harbourEstimate = money(HARBOUR_ONE * 2);
  console.log(`step 2 spent USD ${spentBefore.toFixed(6)}. shared cap USD ${SHARED_CAP.toFixed(2)}`);
  console.log(`estimate harbourline USD ${harbourEstimate.toFixed(2)}, gp USD ${GP_ESTIMATE.toFixed(2)}, calloway-consistency USD ${CALLOWAY_ESTIMATE.toFixed(2)}`);
  const plan = money(spentBefore + harbourEstimate + GP_ESTIMATE + CALLOWAY_ESTIMATE);
  console.log(`step 2 plus step 5 estimates USD ${plan.toFixed(4)}. Step 6 is not in this script.`);

  const out = {
    started: new Date().toISOString(),
    sharedCapUsd: SHARED_CAP,
    spentBeforeUsd: spentBefore,
    estimate: { harbourlineTwo: harbourEstimate, gp: GP_ESTIMATE, calloway: CALLOWAY_ESTIMATE },
    expectedCommit,
    healthCommit: "",
    routeUsd: 0,
    listUsd: 0,
    perText: [],
    checks: [],
    oneRunOnly: [],
    harbourline: [],
    deployed: {},
    stopped: "",
    failed: "",
  };

  if (money(spentBefore + harbourEstimate) > SHARED_CAP) {
    out.stopped = `Harbourline estimate USD ${harbourEstimate.toFixed(2)} would pass the shared cap. Not started.`;
    out.finished = new Date().toISOString();
    writeFileSync(path.join(__dirname, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
    writeSummary(out);
    console.error(out.stopped);
    process.exitCode = 2;
    return;
  }

  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { resolveRouteDatabaseUrl } = await import("../../../lib/db/local-target.mjs");
  const target = resolveRouteDatabaseUrl();
  if (target.label !== "preview") throw new Error(`refusing to review: database target is ${target.label}, not preview`);
  const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { getLlmPricingTable } = await import("../../../lib/observability.js");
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

  const remainingForLocal = money(SHARED_CAP - spentBefore);
  armSpendCap(remainingForLocal);
  const pricing = getLlmPricingTable();
  const job = harbourJob();
  let routeUsd = 0;
  let listUsd = 0;
  const runs = [];
  try {
    for (let pass = 1; pass <= 2; pass += 1) {
      if (money(spentBefore + routeUsd + HARBOUR_ONE) > SHARED_CAP) {
        out.stopped = `Harbourline run ${pass} estimate would pass the shared cap. Not started.`;
        break;
      }
      const res = resOf();
      const t0 = Date.now();
      await analyse({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b716" },
        body: {
          draftText: job.draft,
          outputType: "investor_letter",
          eventType: "DIRECT_INVESTMENT_EXIT",
          scenario: "DIRECT_INVESTMENT_EXIT",
          visibility: "complete",
          versionType: "complete",
          dealStatus: "",
          sources: job.sources,
          evidenceEnabled: true,
          editorialEnabled: true,
          complianceEnabled: true,
          publicSearch: false,
        },
      }, res);
      const body = res.body || {};
      const spend = body?.meta?.llmSpend || {};
      const cost = money(spend.costUsd);
      const listed = listFromSpend(spend, pricing);
      routeUsd = money(routeUsd + cost);
      if (listed != null) listUsd = money(listUsd + listed);
      const run = {
        run: pass,
        ok: res.statusCode === 200 && body.ok !== false,
        status: res.statusCode,
        error: body.error || body.message || "",
        wallMs: Date.now() - t0,
        routeUsd: cost,
        listUsd: listed,
        calls: spend.calls ?? null,
        inputTokens: spend.inputTokens ?? null,
        outputTokens: spend.outputTokens ?? null,
        cachedInputTokens: spend.cachedInputTokens ?? null,
        cards: (Array.isArray(body.statements) ? body.statements : []).map(cardOf),
      };
      runs.push(run);
      console.log(`harbourline run ${pass} ${run.ok ? "ok" : "FAIL"} route USD ${cost.toFixed(6)} total ${routeUsd.toFixed(6)} cards ${run.cards.length}`);
      if (!run.ok) throw new Error(`harbourline run ${pass} failed: ${run.error || res.statusCode}`);
    }
  } catch (err) {
    out.failed = err?.message || String(err);
    console.error(out.failed);
    if (err?.code === "cost_cap") out.stopped = out.failed;
  } finally {
    disarmSpendCap();
  }

  out.harbourline = runs.map((run) => ({
    run: run.run,
    ok: run.ok,
    routeUsd: run.routeUsd,
    listUsd: run.listUsd,
    calls: run.calls,
    wallMs: run.wallMs,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    cachedInputTokens: run.cachedInputTokens,
    cards: run.cards.map((card) => ({
      sentenceId: card.sentenceId,
      label: card.label,
      colour: card.colour,
      sentence: card.sentence,
      notes: card.notes,
    })),
  }));
  out.routeUsd = routeUsd;
  out.listUsd = listUsd;
  out.stamp = reviewContentStamp();
  if (runs.length === 2) {
    out.checks.push(...harbourChecks(runs));
    out.oneRunOnly = oneRunOnly(runs);
  } else {
    out.checks.push({
      name: "Harbourline has no comma note after 17 June 2026",
      pass: false,
      detail: out.failed || out.stopped || "both runs did not finish",
    });
    out.checks.push({
      name: "Harbourline percentage-notation note on S13 is the same on both runs",
      pass: false,
      detail: out.failed || out.stopped || "both runs did not finish",
    });
  }
  if (runs.length) {
    out.perText.push({
      key: "harbourline-investor-letter",
      routeUsd: money(runs.reduce((sum, run) => sum + run.routeUsd, 0)),
      listUsd: runs.every((run) => run.listUsd != null) ? money(runs.reduce((sum, run) => sum + run.listUsd, 0)) : null,
      calls: runs.reduce((sum, run) => sum + (Number(run.calls) || 0), 0),
    });
  }

  const spentNow = money(spentBefore + out.routeUsd);
  if (!out.stopped && money(spentNow + GP_ESTIMATE) > SHARED_CAP) {
    out.stopped = `GP estimate USD ${GP_ESTIMATE.toFixed(2)} would pass the shared cap after USD ${spentNow.toFixed(4)}. Deployed reviews were not started.`;
  }

  if (!out.stopped) {
    try {
      const { previewJson, revokePreviewSessions, PREVIEW_TEST_USER_ID } = await import("../../live/preview-session.mjs");
      if (PREVIEW_TEST_USER_ID !== TEST_USER) throw new Error("preview test user changed");
      try {
        out.healthCommit = await waitForCommit(previewJson, expectedCommit);
        await runPreviewReview("gp");
        const gp = readDeployed("gp-deployed.json");
        out.deployed.gp = {
          routeUsd: gp.cost?.routeUsd ?? null,
          listUsd: gp.cost?.listUsd ?? null,
          calls: gp.cost?.calls ?? null,
          inputTokens: gp.cost?.inputTokens ?? null,
          outputTokens: gp.cost?.outputTokens ?? null,
          cachedInputTokens: gp.cost?.cachedInputTokens ?? null,
          healthCommit: gp.stamp?.healthBuild?.commit || "",
          cards: (gp.cards || []).map((card) => ({
            sentenceId: card.sentenceId,
            label: card.label,
            bucket: card.bucket,
            sentence: card.sentence,
          })),
        };
        out.routeUsd = money(out.routeUsd + (Number(gp.cost?.routeUsd) || 0));
        if (gp.cost?.listUsd != null) out.listUsd = money(out.listUsd + Number(gp.cost.listUsd));
        out.perText.push({ key: "gp-industries-30th", routeUsd: gp.cost?.routeUsd ?? null, listUsd: gp.cost?.listUsd ?? null, calls: gp.cost?.calls ?? null });
        out.checks.push(gpCheck(gp));
        const afterGp = money(spentBefore + out.routeUsd);
        if (money(afterGp + CALLOWAY_ESTIMATE) > SHARED_CAP) {
          out.stopped = `Calloway estimate USD ${CALLOWAY_ESTIMATE.toFixed(2)} would pass the shared cap after USD ${afterGp.toFixed(4)}. That review was not started.`;
          out.checks.push({ name: "Calloway consistency pairs match the three expected pairs", pass: false, detail: out.stopped });
          out.checks.push({ name: "Calloway numbering: cards S1 to Sn, headline named Headline", pass: false, detail: out.stopped });
        } else {
          await runPreviewReview("calloway-consistency");
          const calloway = readDeployed("calloway-consistency-deployed.json");
          out.deployed.calloway = {
            routeUsd: calloway.cost?.routeUsd ?? null,
            listUsd: calloway.cost?.listUsd ?? null,
            calls: calloway.cost?.calls ?? null,
            inputTokens: calloway.cost?.inputTokens ?? null,
            outputTokens: calloway.cost?.outputTokens ?? null,
            cachedInputTokens: calloway.cost?.cachedInputTokens ?? null,
            healthCommit: calloway.stamp?.healthBuild?.commit || "",
            pairs: calloway.consistency?.pairs || [],
            lines: calloway.consistency?.lines || [],
            cards: (calloway.cards || []).map((card) => ({ sentenceId: card.sentenceId, label: card.label, sentence: card.sentence })),
          };
          out.routeUsd = money(out.routeUsd + (Number(calloway.cost?.routeUsd) || 0));
          if (calloway.cost?.listUsd != null) out.listUsd = money(out.listUsd + Number(calloway.cost.listUsd));
          out.perText.push({
            key: "calloway-consistency",
            routeUsd: calloway.cost?.routeUsd ?? null,
            listUsd: calloway.cost?.listUsd ?? null,
            calls: calloway.cost?.calls ?? null,
          });
          out.checks.push(...callowayCheck(calloway));
        }
      } finally {
        await revokePreviewSessions();
      }
    } catch (err) {
      const message = err?.message || String(err);
      out.failed = out.failed ? `${out.failed} | ${message}` : message;
      console.error(message);
      if (!out.checks.some((row) => row.name.startsWith("GP "))) {
        out.checks.push({ name: "GP S8 goes beyond on firmness", pass: false, detail: message });
      }
      if (!out.checks.some((row) => row.name.startsWith("Calloway "))) {
        out.checks.push({ name: "Calloway consistency pairs match the three expected pairs", pass: false, detail: message });
        out.checks.push({ name: "Calloway numbering: cards S1 to Sn, headline named Headline", pass: false, detail: message });
      }
    }
  } else if (!out.checks.some((row) => row.name.startsWith("GP "))) {
    out.checks.push({ name: "GP S8 goes beyond on firmness", pass: false, detail: out.stopped });
    out.checks.push({ name: "Calloway consistency pairs match the three expected pairs", pass: false, detail: out.stopped });
    out.checks.push({ name: "Calloway numbering: cards S1 to Sn, headline named Headline", pass: false, detail: out.stopped });
  }

  out.finished = new Date().toISOString();
  writeFileSync(path.join(__dirname, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  writeSummary(out);
  console.log(`wrote live.json route USD ${out.routeUsd.toFixed(6)} stopped ${out.stopped || "no"}`);
  if (out.failed && !out.stopped) process.exitCode = 1;
}

main();
