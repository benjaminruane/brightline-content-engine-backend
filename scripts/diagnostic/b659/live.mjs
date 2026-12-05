/**
 * B659 live replay. Real analyse-statements path for the six SEEN sentences
 * and two good catches. Cap USD 1.00.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 1.0;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "../../..");
const SEEN = JSON.parse(readFileSync(path.join(root, "tests/fixtures/b659/seen-cases.json"), "utf8")).cases;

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

function cardFace(row) {
  const card = row?.qcCard || {};
  return {
    text: row?.text || card.statement || "",
    state: card.sentenceState || card.statementVerdict?.state || "",
    label: card.sentenceLabel || "",
    reason: card.shownReason || card.evidenceSummary || "",
    statusNeedsConfirm: card.statusNeedsConfirm === true,
    statusDependent: card.statusDependent === true,
    primary: card.primaryExcerptText || card.primaryExcerpt || "",
  };
}

function judge(face, expect, unbacked = "", backed = []) {
  const problems = [];
  const reason = String(face.reason || "");
  const quiet = face.state === "nothing_raised" || face.state === "nothing_to_raise";
  if (expect === "not_supported" || expect === "beyond") {
    if (quiet) problems.push("should not be quiet");
    if (unbacked && !new RegExp(unbacked.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(reason)
      && !/beyond|does not support|not in the source|title line|goes beyond/i.test(reason)) {
      problems.push("reason does not name the unbacked part");
    }
  }
  if (expect === "no_completion_question") {
    if (face.statusNeedsConfirm) problems.push("statusNeedsConfirm should be false");
    if (/confirm its status|does not say this transaction has completed/i.test(reason) && quiet === false) {
      // Status-only amber is a failure; other findings may still raise.
      if (!/beyond|does not support|differ/i.test(reason)) {
        problems.push("completion question still shown");
      }
    }
  }
  if (expect === "both_findings") {
    if (quiet) problems.push("should not be quiet");
    if (unbacked && !new RegExp(unbacked.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(reason)) {
      problems.push("description finding missing from reason");
    }
  }
  if (expect === "names_gap") {
    if (quiet) problems.push("should not be quiet");
    if (/^Nothing in the source addresses this\.?$/i.test(reason)) {
      problems.push("absolute nothing copy");
    }
    if (unbacked && !new RegExp(unbacked.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(reason)) {
      problems.push("reason does not name the description");
    }
    const namedBacked = (Array.isArray(backed) ? backed : []).some((bit) => reason.includes(bit));
    if (!namedBacked && !/in the source|supports|backs|figure/i.test(reason)) {
      problems.push("reason does not confirm the figures");
    }
  }
  return problems;
}

async function main() {
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  const { resetGuardSpend, setSpendListener } = await import("../../../lib/observability.js");
  process.env.AUTH_MODE = "on";
  const account = {
    id: "b659-live",
    email: "b659@example.com",
    name: "B659",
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
      return [];
    },
  });
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));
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

  for (const row of SEEN) {
    if (spent + 0.05 > CAP) {
      runs.push({ name: row.name, skipped: true, reason: `spent ${spent}` });
      break;
    }
    const before = calls.length;
    const started = Date.now();
    const res = resOf();
    let error = "";
    try {
      await analyse({
        method: "POST",
        headers: { origin: "http://localhost:5173", authorization: "Bearer b659" },
        body: {
          draftText: row.sentence,
          outputType: "investor_letter",
          visibility: "complete",
          eventType: row.id === 3 || row.id === 8 ? "DIRECT_INVESTMENT_EXIT" : "NEW_DIRECT_INVESTMENT",
          authoringOrganisation: "Halden Group",
          evidenceEnabled: true,
          editorialEnabled: false,
          complianceEnabled: false,
          sources: [{ id: `b659-${row.id}`, name: `Source ${row.id}`, text: row.source }],
          investment: { name: "Halden Group" },
        },
      }, res);
    } catch (err) {
      error = err?.message || String(err);
    }
    const cost = Number(res.body?.meta?.llmSpend?.costUsd) || 0;
    const delta = cost > 0 ? cost : calls.slice(before).reduce((sum, c) => sum + (Number(c.costUsd) || 0), 0);
    spent += delta;
    const faces = (res.body?.statements || []).map(cardFace);
    const face = faces[0] || { state: "", reason: "", statusNeedsConfirm: false };
    const problems = error
      ? [error]
      : (res.body?.ok === false ? [res.body.error || `status ${res.statusCode}`] : judge(face, row.expect, row.unbacked, row.backed));
    const out = {
      name: row.name,
      id: row.id,
      expect: row.expect,
      status: res.statusCode,
      ok: res.body?.ok === true,
      costUsd: Number(delta.toFixed(6)),
      runningUsd: Number(spent.toFixed(6)),
      ms: Date.now() - started,
      face,
      problems,
      calls: calls.slice(before),
    };
    runs.push(out);
    console.log(JSON.stringify({
      name: out.name,
      state: face.state,
      statusNeedsConfirm: face.statusNeedsConfirm,
      problems: out.problems,
      costUsd: out.costUsd,
    }));
  }

  const output = {
    capUsd: CAP,
    totalUsd: Number(spent.toFixed(6)),
    failed: runs.filter((row) => (row.problems || []).length).map((row) => row.name),
    runs,
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(output, null, 2)}\n`);
  console.log(JSON.stringify({ totalUsd: output.totalUsd, failed: output.failed }));
  if (output.failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
