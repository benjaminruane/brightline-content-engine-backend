/**
 * B679. One Review of Ben's ClearPoint Q1 2026 text.
 * Evidence, Editorial and Caution on. Cap USD 0.50.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });

const CAP = 0.5;
const dir = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(
  path.resolve(dir, "../../../tests/fixtures/clean-text/clearpoint-q1-2026.json"),
  "utf8",
));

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
    id: "b679-live",
    email: "b679@example.com",
    name: "B679",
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
      headers: { origin: "http://localhost:5173", authorization: "Bearer b679" },
      body: {
        draftText: fixture.draft,
        outputType: "reporting_commentary",
        visibility: "complete",
        eventType: "PORTFOLIO_UPDATE",
        authoringOrganisation: "Halden Group",
        evidenceEnabled: true,
        editorialEnabled: true,
        complianceEnabled: true,
        sources: (fixture.sources || []).map((source, index) => ({
          id: `clearpoint-source-${index + 1}`,
          name: source.name || "ClearPoint source",
          text: source.text,
          role: "facts",
          savedExtraction: true,
        })),
      },
    }, res);
  } catch (err) {
    error = err?.message || String(err);
  }
  const durationMs = Date.now() - started;
  const spend = res.body?.meta?.llmSpend || null;
  const statements = (res.body?.statements || []).map((row, index) => {
    const card = row?.qcCard || {};
    return {
      index: index + 1,
      text: row?.text || "",
      sentenceState: card.sentenceState || card.statementVerdict?.state || "",
      sentenceLabel: card.sentenceLabel || "",
      shownReason: card.shownReason || card.evidenceSummary || "",
      bucket: card.readingNote?.bucket || "",
      completion: card.readingNote?.completion || "",
      statusNeedsConfirm: card.statusNeedsConfirm === true,
      setBy: card.statementVerdict?.setBy || card.setBy || null,
    };
  });
  const out = {
    ok: res.body?.ok !== false && !error,
    error: error || res.body?.error || "",
    statusCode: res.statusCode,
    durationMs,
    spend,
    pipelineStamp: res.body?.meta?.pipelineStamp || res.body?.meta?.contentStamp || "",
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
    cards: statements.map((row) => ({
      n: row.index,
      label: row.sentenceLabel,
      state: row.sentenceState,
      bucket: row.bucket,
      reason: String(row.shownReason || "").slice(0, 220),
    })),
  }, null, 2));
  if (!out.ok) process.exit(1);
}

main();
