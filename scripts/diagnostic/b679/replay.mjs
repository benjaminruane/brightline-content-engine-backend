/**
 * B679 free replay. No model calls. Preview database.
 * Replays the three stored Reviews through the exit gate and the labelled sample.
 *
 *   node scripts/diagnostic/b679/replay.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { loadLocalEnvFiles } from "../lib/env.mjs";
import { resolveScriptDatabaseUrl, printDatabaseTarget } from "../../../lib/db/local-target.mjs";
import { reviewReference } from "../../../lib/export/review-reference.mjs";
import { draftHeader } from "../../../lib/qc/reading-contract.mjs";
import { factCounts } from "../../../lib/qc/fact-passages.mjs";
import { applyExitGate, verifyReuseSpans } from "../../../lib/qc/exit-gate.mjs";
import { reviewContentStamp } from "../../../lib/examples/review-stamp.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "../../..");
const WANTED = ["R-6C86", "R-CA10", "R-1469"];
const started = Date.now();

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function face(card) {
  return {
    index: card.index,
    statement: clean(card.statement).slice(0, 180),
    label: card.sentenceLabel || "",
    state: card.sentenceState || card.statementVerdict?.state || "",
    reason: clean(card.shownReason || card.evidenceSummary || "").slice(0, 400),
    bucket: card.readingNote?.bucket || "",
    completion: card.readingNote?.completion || "",
    statusDependent: card.statusDependent === true,
    statusNeedsConfirm: card.statusNeedsConfirm === true,
  };
}

function replayCard(card, sourceText) {
  return applyExitGate({
    ...card,
    sourceCorpus: card.sourceCorpus || sourceText,
  });
}

async function loadReviews(sql) {
  const wantedList = WANTED.map((ref) => `'${ref}'`).join(",");
  const stamped = await sql.query(`
    select review_id, updated_at,
      coalesce(state->>'reviewReference', '') as top_ref,
      coalesce(state->'analysisResult'->'meta'->>'reviewReference', '') as meta_ref
    from review_state
    where state->>'reviewReference' in (${wantedList})
       or state->'analysisResult'->'meta'->>'reviewReference' in (${wantedList})
  `);
  const hits = [];
  for (const row of stamped) {
    const ref = WANTED.includes(row.meta_ref) ? row.meta_ref : row.top_ref;
    if (WANTED.includes(ref)) hits.push({ reviewId: row.review_id, ref, updatedAt: row.updated_at });
  }
  if (hits.length < WANTED.length) {
    const versionHits = await sql.query(`
      select r.review_id, r.updated_at,
        v->'review'->'analysisResult'->'meta'->>'reviewReference' as ref,
        v->>'id' as version_id
      from review_state r,
           jsonb_array_elements(coalesce(r.state->'versions', '[]'::jsonb)) v
      where v->'review'->'analysisResult'->'meta'->>'reviewReference' in (${wantedList})
    `);
    for (const row of versionHits) {
      if (WANTED.includes(row.ref)) {
        hits.push({ reviewId: row.review_id, ref: row.ref, updatedAt: row.updated_at, versionId: row.version_id });
      }
    }
  }
  if (hits.length < WANTED.length) {
    const ids = await sql.query(`
      select review_id, updated_at,
        coalesce(state->>'analysisRunId', '') as run_id,
        coalesce(state->'analysisResult'->'meta'->>'analysisRunId', '') as meta_run
      from review_state
      where updated_at >= '2026-12-01'
    `);
    for (const row of ids) {
      for (const candidate of [row.run_id, row.meta_run, row.review_id]) {
        if (!candidate) continue;
        let ref = "";
        try { ref = reviewReference(String(candidate)); } catch { ref = ""; }
        if (WANTED.includes(ref)) hits.push({ reviewId: row.review_id, ref, updatedAt: row.updated_at });
      }
    }
  }
  const byRef = new Map();
  for (const hit of hits) {
    const prev = byRef.get(hit.ref);
    if (!prev || String(hit.updatedAt) > String(prev.updatedAt)) byRef.set(hit.ref, hit);
  }
  const out = [];
  for (const ref of WANTED) {
    const hit = byRef.get(ref);
    if (!hit) {
      out.push({ ref, missing: true });
      continue;
    }
    const rows = await sql.query("select state from review_state where review_id = $1", [hit.reviewId]);
    const state = rows[0]?.state || {};
    const version = hit.versionId
      ? (Array.isArray(state.versions) ? state.versions : []).find((row) => row?.id === hit.versionId)
      : null;
    const analysis = version?.review?.analysisResult || state.analysisResult || {};
    const statements = Array.isArray(analysis.statements) ? analysis.statements : [];
    const sources = Array.isArray(state.sources) ? state.sources : [];
    const sourceText = sources.map((source) => source?.text || source?.content || "").filter(Boolean).join("\n\n");
    const cards = statements.map((row, index) => {
      const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
      return {
        ...card,
        statement: typeof row?.text === "string" ? row.text : (card.statement || ""),
        index,
        sourceCorpus: card.sourceCorpus || sourceText,
      };
    });
    const after = cards.map((card) => {
      try {
        return replayCard(card, sourceText);
      } catch (err) {
        return { ...card, replayError: err.message };
      }
    });
    const headerCards = after.map((card) => ({
      facts: card.readingFacts,
      statement: card.statement,
      sourceCorpus: card.sourceCorpus || sourceText,
      sentenceState: card.sentenceState || card.statementVerdict?.state,
      note: card.readingNote,
    })).filter((row) => row.sentenceState);
    let header = "";
    try {
      header = draftHeader(headerCards).numbers;
    } catch (err) {
      header = `header error: ${err.message}`;
    }
    const counts = factCounts(after);
    const changes = cards.map((before, index) => {
      const next = after[index];
      const from = face(before);
      const to = face(next);
      const moved = from.label !== to.label || from.reason !== to.reason || from.statusNeedsConfirm !== to.statusNeedsConfirm;
      return moved ? { before: from, after: to } : null;
    }).filter(Boolean);
    out.push({
      ref,
      reviewId: hit.reviewId,
      textName: state.textName || analysis.meta?.textName || "",
      cardCount: cards.length,
      factCounts: counts,
      header,
      changes,
      cards: cards.map((before, index) => ({ before: face(before), after: face(after[index]) })),
      pastFinals: collectFinals(state, analysis),
    });
  }
  return out;
}

function collectFinals(state, analysis) {
  const bags = [
    state.pastFinals,
    state.finals,
    analysis.reuseFinals,
    state.pastFinalReport?.finals,
  ];
  const rows = [];
  for (const bag of bags) {
    if (!Array.isArray(bag)) continue;
    for (const row of bag) {
      if (!row || typeof row !== "object") continue;
      rows.push({
        reviewId: row.reviewId || "",
        asAt: row.asAt || "",
        markedAt: row.markedAt || "",
        shortForm: row.shortForm || row.label || "",
      });
    }
  }
  const spans = state.pastFinalReport?.spans || state.pastFinalSpans || analysis.meta?.pastFinalSpans || [];
  return {
    rows: rows.slice(0, 8),
    spanCount: Array.isArray(spans) ? spans.length : 0,
    spanSample: Array.isArray(spans) ? spans.slice(0, 3).map((span) => ({
      reviewId: span?.reviewId || "",
      shortForm: span?.shortForm || "",
      start: span?.start,
      end: span?.end,
    })) : [],
  };
}

function labelledReplay() {
  const labels = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/accuracy/labels.json"), "utf8"));
  const stored = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/labelled-after.json"), "utf8"));
  const cards = Array.isArray(stored.cards) ? stored.cards : [];
  const faulty = (labels.labels || []).filter((row) => row.label === "conflicting" || row.label === "no_support");
  const norm = (text) => clean(text).toLowerCase();
  const byKey = new Map(cards.map((card) => [`${card.fixtureId}|${norm(card.statement)}`, card]));
  const sampleIds = new Set(cards.map((card) => String(card.fixtureId)));
  const uncaught = [];
  let inSample = 0;
  let stillRaised = 0;
  for (const row of faulty) {
    if (!sampleIds.has(String(row.fixtureId))) continue;
    const card = byKey.get(`${row.fixtureId}|${norm(row.statementText)}`);
    if (!card) continue;
    inSample += 1;
    let after;
    try {
      after = applyExitGate({
        ...card,
        statement: card.statement || row.statementText,
        sourceCorpus: card.sourceCorpus || card.sourceText || "",
      });
    } catch (err) {
      uncaught.push({ fixtureId: row.fixtureId, error: err.message, statement: clean(row.statementText).slice(0, 120) });
      continue;
    }
    const state = after.sentenceState || after.statementVerdict?.state || "";
    const beforeState = card.sentenceState || card.statementVerdict?.state || "";
    const verdict = String(after.displayVerdict || card.displayVerdict || "");
    const evidenceCaught = verdict === "conflicting" || verdict === "conflict" || verdict === "no_support" || verdict === "not_supported";
    const raised = state === "conflicts" || state === "not_in_source" || state === "beyond" || state === "partial" || state === "note_withheld";
    if (raised || (!beforeState && evidenceCaught)) stillRaised += 1;
    else {
      uncaught.push({
        fixtureId: row.fixtureId,
        label: row.label,
        state,
        statement: clean(row.statementText).slice(0, 160),
        hasReadingNote: Boolean(card.readingNote),
      });
    }
  }
  return {
    sampleCards: cards.length,
    cardsWithReadingNote: cards.filter((card) => card?.readingNote).length,
    faultyInSample: inSample,
    stillRaised,
    uncaught,
  };
}

loadLocalEnvFiles({ scriptDb: true });
delete process.env.USE_PRODUCTION_DB;
delete process.env.VERCEL_ENV;
const envFile = readFileSync(path.join(ROOT, ".env.local"), "utf8");
const resolved = resolveScriptDatabaseUrl(process.env, { fileText: envFile });
if (resolved.label !== "preview" || !resolved.url) {
  throw new Error(`B679 replay requires the preview database (got ${resolved.label})`);
}
process.env.DATABASE_URL = resolved.url;
printDatabaseTarget(resolved.label);
const sql = neon(resolved.url);
const reviews = await loadReviews(sql);
const labelled = labelledReplay();
const report = {
  stamp: reviewContentStamp(),
  durationMs: Date.now() - started,
  tokens: { input: 0, output: 0, costUsd: 0 },
  reviews,
  labelled,
};
mkdirSync(DIR, { recursive: true });
writeFileSync(path.join(DIR, "replay.json"), `${JSON.stringify(report, null, 2)}\n`);
const lines = [
  `# B679 free replay`,
  ``,
  `Stamp: ${report.stamp}`,
  `Duration: ${report.durationMs} ms. Tokens: 0. Cost: USD 0.`,
  ``,
];
for (const review of reviews) {
  lines.push(`## ${review.ref}${review.missing ? " MISSING" : ""}`);
  if (review.missing) continue;
  lines.push(`Facts: ${review.factCounts.matched} of ${review.factCounts.total}. Header: ${review.header}`);
  lines.push(`Cards that moved: ${review.changes.length}`);
  for (const change of review.changes) {
    lines.push(`- S${change.before.index + 1} ${change.before.label} -> ${change.after.label}`);
    lines.push(`  before: ${change.before.reason}`);
    lines.push(`  after: ${change.after.reason}`);
    lines.push(`  buttons: ${change.after.statusNeedsConfirm}`);
  }
  lines.push("");
}
lines.push(`## Labelled`);
lines.push(`In sample: ${labelled.faultyInSample}. Still raised: ${labelled.stillRaised}. Uncaught: ${labelled.uncaught.length}. Notes on sample cards: ${labelled.cardsWithReadingNote}.`);
if (labelled.uncaught.length) {
  for (const row of labelled.uncaught) lines.push(`- ${row.fixtureId} ${row.state || row.error}: ${row.statement || ""}`);
}
writeFileSync(path.join(DIR, "replay.md"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
