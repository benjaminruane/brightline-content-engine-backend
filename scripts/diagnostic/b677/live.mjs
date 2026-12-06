/**
 * B677. One Review of the Harrow Q2 sentence against the Q3 quarterly report.
 * The sentence is unedited borrowed wording from one final.
 * Cap USD 0.40.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.4;
const dir = path.dirname(fileURLToPath(import.meta.url));
const SENTENCE = "In the second quarter of 2026, Harrow Peak Growth Fund II's net asset value rose 6.2% to EUR 412 million, reflecting valuation uplifts at Calder Systems and Meridal Foods.";
const SOURCE = "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026. Net asset value fell 4.8% in the quarter to EUR 392 million, mainly due to a markdown at Calder Systems after a delayed product launch. Net IRR since inception was 12.3%. No new investments were made and no distributions were paid in the quarter. Meridal Foods continued to trade in line with plan.";
const FINAL_TEXT = `${SENTENCE} The fund completed two new investments, in Tessaro Logistics and Brightwell Dental, and paid EUR 18 million in distributions to investors. Net IRR since inception stands at 14.1%.`;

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
  process.env.AUTH_MODE = "on";
  const account = {
    id: "b677-live",
    email: "b677@example.com",
    name: "B677",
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

  const started = Date.now();
  const res = resOf();
  let error = "";
  try {
    await analyse({
      method: "POST",
      headers: { origin: "http://localhost:5173", authorization: "Bearer b677" },
      body: {
        draftText: SENTENCE,
        outputType: "reporting_commentary",
        visibility: "complete",
        eventType: "PORTFOLIO_UPDATE",
        authoringOrganisation: "Halden Group",
        evidenceEnabled: true,
        editorialEnabled: false,
        complianceEnabled: false,
        sources: [{
          id: "harrow-q3",
          name: "Harrow Peak Growth Fund II quarterly report, as at 30 September 2026",
          text: SOURCE,
          role: "facts",
        }],
        investment: { name: "Harrow Peak Growth Fund II" },
        reuseSpans: [{
          start: 0,
          end: SENTENCE.length,
          reviewId: "harrow-q2",
          versionId: "ver-q2",
        }],
        reuseFinals: [{
          reviewId: "harrow-q2",
          versionId: "ver-q2",
          text: FINAL_TEXT,
          asAt: "30 June 2026",
        }],
      },
    }, res);
  } catch (err) {
    error = err?.message || String(err);
  }
  const durationMs = Date.now() - started;
  const spend = res.body?.meta?.llmSpend || null;
  const statements = (res.body?.statements || []).map((row) => {
    const card = row?.qcCard || {};
    return {
      text: row?.text || "",
      sentenceState: card.sentenceState || card.statementVerdict?.state || "",
      sentenceLabel: card.sentenceLabel || "",
      shownReason: card.shownReason || card.evidenceSummary || "",
      statementPeriod: card.readingNote?.statementPeriod ?? null,
      sourcePeriod: card.readingNote?.sourcePeriod ?? null,
      bucket: card.readingNote?.bucket || "",
      sourceStance: card.readingNote?.sourceStance || "",
      setBy: card.statementVerdict?.setBy || card.setBy || null,
    };
  });
  const out = {
    ok: res.body?.ok !== false && !error,
    error: error || res.body?.error || "",
    statusCode: res.statusCode,
    durationMs,
    spend,
    statements,
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "live.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify({
    ok: out.ok,
    error: out.error,
    durationMs,
    costUsd: spend?.costUsd ?? null,
    inputTokens: spend?.inputTokens ?? null,
    outputTokens: spend?.outputTokens ?? null,
    label: statements[0]?.sentenceLabel || "",
    state: statements[0]?.sentenceState || "",
    reason: statements[0]?.shownReason || "",
    periods: statements[0] ? { statementPeriod: statements[0].statementPeriod, sourcePeriod: statements[0].sourcePeriod, bucket: statements[0].bucket } : null,
  }, null, 2));
  if (!out.ok) process.exit(1);
}

main();
