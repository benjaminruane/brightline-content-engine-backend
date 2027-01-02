/**
 * B762. Free replay of problems 1 and 2, plus the P3 later-source set and
 * a cost estimate for a judge-only re-run. No model call.
 *
 * Rechecks only stored not_found figure and date facts against the same
 * labelled source body the live matcher used. Does not rebuild every fact
 * and does not re-run the full exit gate.
 *
 *   node scripts/diagnostic/b762/replay.mjs
 */
import { execSync } from "node:child_process";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadAllFixtures } from "../lib/fixtures.mjs";
import { loadPipelineSources } from "../lib/sources.mjs";
import { extractElements, elementFound } from "../../../lib/qc/b394-elements.mjs";
import { statementVerdict } from "../../../lib/qc/statement-verdict.mjs";
import { pairRepeatsSameName } from "../../../lib/qc/consistency.mjs";
import { citedPassageOf } from "../../../lib/qc/quote-bears.mjs";
import { clearUnaddressedExcerpt } from "../../../lib/qc/b603-card-rules.mjs";
import {
  readingSourceBody,
  readingSourceText,
  evidenceFindingsForReader,
  readingNoteSystem,
  readingUserPrompt,
} from "../../../lib/qc/reading-review.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONTEND = path.resolve(ROOT, "../brightline-content-engine-frontend");
const PACK = path.join(FRONTEND, "tests/fixtures/b759-reviews");
const PASS = path.join(ROOT, "scripts/diagnostic/b747/pass-C32.json");
const COLD = path.join(ROOT, "scripts/diagnostic/b747/examples-cold.json");
const CLEAN = path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json");
const OUT = path.join(__dirname, "replay.json");
const OLD_MATCHER = path.join(ROOT, "lib/qc/b394-elements.HEAD.mjs");

function toneOf(state) {
  if (state === "not_in_source" || state === "conflicts") return "red";
  if (state === "note_withheld" || state === "beyond" || state === "partial") return "amber";
  if (state === "nothing_raised") return "green";
  return "";
}

function excerptText(card) {
  if (typeof card?.primaryExcerptText === "string" && card.primaryExcerptText.trim()) return card.primaryExcerptText;
  if (typeof card?.primaryExcerpt === "string") return card.primaryExcerpt;
  if (card?.primaryExcerpt && typeof card.primaryExcerpt.passage === "string") return card.primaryExcerpt.passage;
  return "";
}

function sourcesAsLoaded(sources) {
  return (Array.isArray(sources) ? sources : []).map((source, index) => {
    if (typeof source === "string") return { text: source, label: `Source ${index + 1}` };
    const text = typeof source?.text === "string" ? source.text : "";
    const label = typeof source?.label === "string" && source.label.trim()
      ? source.label.trim()
      : `Source ${index + 1}`;
    return { ...source, text, label };
  });
}

function liveBodies(sources) {
  const list = sourcesAsLoaded(sources);
  if (!list.length || list.every((row) => !String(row.text || "").trim())) {
    return { factText: "", judgeText: "" };
  }
  return {
    factText: readingSourceBody(list),
    judgeText: readingSourceText(list),
  };
}

let oldMatcher = null;

async function loadOldMatcher() {
  const text = execSync("git show HEAD:lib/qc/b394-elements.mjs", { cwd: ROOT, encoding: "utf8" });
  await writeFile(OLD_MATCHER, text);
  oldMatcher = await import(`${OLD_MATCHER}?t=${Date.now()}`);
}

function foundNow(statement, draft, factText, fact) {
  const elements = extractElements(statement, draft || statement, factText);
  const element = elements.find((row) => row.kind === fact.kind && row.surface === fact.surface);
  return Boolean(element) && elementFound(element, factText);
}

function foundBefore(statement, draft, factText, fact) {
  if (!oldMatcher) return false;
  const elements = oldMatcher.extractElements(statement, draft || statement, factText);
  const element = elements.find((row) => row.kind === fact.kind && row.surface === fact.surface);
  return Boolean(element) && oldMatcher.elementFound(element, factText);
}

function recheckFacts(card, factText, draft) {
  const stored = Array.isArray(card?.readingFacts) ? card.readingFacts : [];
  const statement = typeof card?.statement === "string" ? card.statement : "";
  if (!statement || !factText) return { facts: stored, changed: [] };
  const changed = [];
  const facts = stored.map((fact) => {
    if (!fact || fact.status !== "not_found") return fact;
    if (fact.kind !== "figure" && fact.kind !== "date") return fact;
    const now = foundNow(statement, draft, factText, fact);
    const before = foundBefore(statement, draft, factText, fact);
    if (!now || before) return fact;
    changed.push({ kind: fact.kind, surface: fact.surface, from: "not_found", to: "matched" });
    return { ...fact, status: "matched" };
  });
  return { facts, changed };
}

function replayCard(card, factText, draft) {
  const statement = typeof card?.statement === "string" ? card.statement : "";
  if (!statement) return null;
  const { facts, changed } = recheckFacts(card, factText, draft);
  const note = card.readingNote || null;
  const passage = citedPassageOf(card);
  const beforeState = card.sentenceState || card.faceState || card.statementVerdict?.state || "";
  const afterVerdict = statementVerdict({
    facts,
    note,
    entries: [],
    statement,
    passage,
  });
  let afterState = beforeState;
  if (changed.length && (note?.bucket === "none" || note?.bucket === "wording") && beforeState === "not_in_source") {
    afterState = afterVerdict.state;
  } else if (
    beforeState === "not_in_source"
    && (note?.bucket === "none" || note?.bucket === "wording")
    && afterVerdict.state !== "not_in_source"
  ) {
    afterState = afterVerdict.state;
  }
  const beforeExcerpt = excerptText(card);
  let afterExcerpt = beforeExcerpt;
  let afterAbsent = card.excerptAbsent === true;
  if (changed.length && card.excerptAbsent === true && afterState !== "not_in_source" && afterState !== "beyond") {
    afterExcerpt = citedPassageOf(card) || beforeExcerpt;
    afterAbsent = !afterExcerpt;
  } else if (changed.length && beforeExcerpt && (card.sentenceState === "not_in_source" || card.sentenceState === "beyond")) {
    const cleared = clearUnaddressedExcerpt({
      ...card,
      sentenceState: afterState,
      statementVerdict: { ...(card.statementVerdict || {}), state: afterState },
      readingFacts: facts,
      primaryExcerpt: beforeExcerpt,
      primaryExcerptText: beforeExcerpt,
      excerptAbsent: false,
    });
    afterExcerpt = excerptText(cleared) || beforeExcerpt;
    afterAbsent = cleared.excerptAbsent === true && !afterExcerpt;
  }
  const beforeReason = card.shownReason || card.faceReason || card.readingNote?.text || "";
  let afterReason = beforeReason;
  if (changed.length && /Not found in the source:/i.test(beforeReason)) {
    const stillMissing = facts.filter((fact) => fact.status === "not_found" && (fact.kind === "figure" || fact.kind === "date"));
    if (!stillMissing.length) {
      afterReason = String(beforeReason).replace(/\s*Not found in the source:[^.]*\./i, "").trim();
    }
  }
  const moved = beforeState !== afterState
    || toneOf(beforeState) !== toneOf(afterState)
    || String(beforeReason) !== String(afterReason)
    || String(beforeExcerpt) !== String(afterExcerpt)
    || Boolean(card.excerptAbsent) !== Boolean(afterAbsent)
    || changed.length > 0;
  return {
    moved,
    statement,
    beforeState,
    afterState,
    beforeTone: toneOf(beforeState),
    afterTone: toneOf(afterState),
    beforeReason,
    afterReason,
    beforeExcerpt: String(beforeExcerpt).slice(0, 220),
    afterExcerpt: String(afterExcerpt).slice(0, 220),
    excerptAbsentBefore: card.excerptAbsent === true,
    excerptAbsentAfter: afterAbsent,
    factChanges: changed,
    judge: note?.bucket || "",
    statementVerdictAfter: afterVerdict.state,
  };
}

function pairMoves(consistency) {
  const lines = Array.isArray(consistency?.lines) ? consistency.lines : [];
  const pairs = Array.isArray(consistency?.pairs) ? consistency.pairs : [];
  const dropped = [];
  const kept = [];
  for (const pair of pairs) {
    if (pairRepeatsSameName(pair, lines)) dropped.push(pair);
    else kept.push(pair);
  }
  return { before: pairs.length, after: kept.length, dropped, kept };
}

function laterSourceOrStatusCheck(card) {
  const evidence = evidenceFindingsForReader(card);
  const point = typeof evidence?.point === "string" ? evidence.point.trim() : "";
  if (!point) return false;
  const notes = Array.isArray(card?.supersededSourceNotes)
    ? card.supersededSourceNotes.filter((row) => typeof row === "string" && row.trim()).join("\n")
    : "";
  const later = Boolean(notes.trim())
    || /later source|disagrees with the statement/i.test(`${point}\n${notes}`)
    || (/expected to complete/i.test(point) && /completed/i.test(point));
  const status = /\b(?:already holds|recommending an investment|completed-ownership|pending transaction|transaction status)\b/i.test(point);
  return later || status;
}

function estimateUsd(system, user) {
  const input = Math.ceil((String(system).length + String(user).length) / 4);
  const output = 250;
  return {
    inputTokens: input,
    outputTokens: output,
    listUsd: (input * 5 + output * 25) / 1e6,
  };
}

async function fixtureSources() {
  const fixtures = await loadAllFixtures();
  const map = new Map();
  for (const row of fixtures) {
    const sources = await loadPipelineSources(row.data.sources || []);
    map.set(String(row.data.id).padStart(2, "0"), {
      draft: row.data.draft || "",
      sources,
      ...liveBodies(sources),
    });
  }
  return map;
}

function pushMove(list, id, row) {
  if (row?.moved) list.push({ id, ...row });
}

async function main() {
  await mkdir(__dirname, { recursive: true });
  await loadOldMatcher();
  const pass = JSON.parse(await readFile(PASS, "utf8"));
  const cold = JSON.parse(await readFile(COLD, "utf8"));
  const clean = JSON.parse(await readFile(CLEAN, "utf8"));
  const fixtures = await fixtureSources();
  const moved = [];
  const p3 = [];

  const consider = (id, card, factText, draft, judgeText, eventType) => {
    const row = replayCard(card, factText, draft);
    pushMove(moved, id, row);
    if (laterSourceOrStatusCheck(card)) {
      p3.push({
        id,
        statement: card.statement,
        state: card.sentenceState || card.faceState,
        point: evidenceFindingsForReader(card).point,
        unmatched: evidenceFindingsForReader(card).unmatched,
        statusNeedsConfirm: card.statusNeedsConfirm === true,
        superseded: card.supersededSourceNotes || [],
        note: card.readingNote?.text || "",
        facts: card.readingFacts || [],
        factText,
        judgeText,
        eventType: eventType || "periodic_update",
        draft: draft || card.statement,
      });
    }
  };

  for (const card of pass.cards) {
    const fx = fixtures.get(String(card.fixtureId).padStart(2, "0"));
    consider(`${card.fixtureId}:${card.index}`, card, fx?.factText || "", fx?.draft || "", fx?.judgeText || "", "periodic_update");
  }

  const cleanSources = Array.isArray(clean.sources) && clean.sources.length
    ? clean.sources
    : [{ text: clean.source || "", label: "ClearPoint Q1 2026" }];
  const cleanBodies = liveBodies(cleanSources);
  for (const card of pass.cleanText.cards) {
    consider(`clean:${card.index}`, card, cleanBodies.factText, clean.draft, cleanBodies.judgeText, "periodic_update");
  }

  const pairReport = [];
  for (const fx of pass.fixtures) {
    const change = pairMoves(fx.consistency);
    pairReport.push({
      id: `fixture ${fx.fixtureId}`,
      before: change.before,
      after: change.after,
      dropped: change.dropped.map((pair) => ({ left: pair.leftQuote, right: pair.rightQuote, leftId: pair.leftId, rightId: pair.rightId })),
    });
  }
  const cleanPairs = pairMoves(pass.cleanText.consistency);
  pairReport.push({
    id: "clean",
    before: cleanPairs.before,
    after: cleanPairs.after,
    dropped: cleanPairs.dropped.map((pair) => ({ left: pair.leftQuote, right: pair.rightQuote })),
  });
  const callowayPairs = pairMoves(pass.calloway.consistency);
  pairReport.push({
    id: "calloway",
    before: callowayPairs.before,
    after: callowayPairs.after,
    dropped: callowayPairs.dropped,
    keptQuotes: callowayPairs.kept.map((pair) => `${pair.leftQuote} || ${pair.rightQuote}`),
  });

  const harbourCold = (cold.examples?.C3 || []).find((row) => row.id === "harbourline-investor-letter");
  if (harbourCold) {
    const coldCards = harbourCold.cards || harbourCold.review?.statements || [];
    pairReport.push({
      id: "harbourline-cold-pairs",
      ...pairMoves(harbourCold.consistency),
    });
    const harbourPack = JSON.parse(await readFile(path.join(PACK, "example-harbourline-investor-letter.json"), "utf8"));
    const harbourAnalysis = harbourPack.analysisResult || harbourPack.review || harbourPack;
    const harbourBodies = liveBodies(harbourAnalysis.sources || []);
    for (const [index, card] of (Array.isArray(coldCards) ? coldCards : []).entries()) {
      const statementCard = card.qcCard || card;
      consider(
        `harbourline-cold S${index + 1}`,
        statementCard,
        harbourBodies.factText,
        harbourCold.draft || harbourPack.draft || "",
        harbourBodies.judgeText,
        "investor_letter",
      );
    }
  }

  const packFiles = [
    "r416f.json",
    "rdb65.json",
    "example-harbourline-investor-letter.json",
    "example-ostara-quarterly-check.json",
    "example-lumio-press-release.json",
    "example-northwharf-update.json",
  ];
  const packMoves = [];
  const packPairs = [];
  const considerPack = async (file, review) => {
    const analysis = review.analysisResult || review.review || review;
    const sources = analysis.sources || [];
    const bodies = liveBodies(sources);
    const draft = review.draft || analysis.draft || "";
    for (const [index, statement] of (analysis.statements || []).entries()) {
      const card = statement.qcCard || statement;
      const row = replayCard(card, bodies.factText, draft);
      pushMove(packMoves, `${file} S${index + 1}`, row);
      if (laterSourceOrStatusCheck(card)) {
        p3.push({
          id: `${file} S${index + 1}`,
          statement: card.statement,
          state: card.sentenceState,
          point: evidenceFindingsForReader(card).point,
          unmatched: evidenceFindingsForReader(card).unmatched,
          statusNeedsConfirm: card.statusNeedsConfirm === true,
          superseded: card.supersededSourceNotes || [],
          note: card.readingNote?.text || "",
          facts: card.readingFacts || [],
          factText: bodies.factText,
          judgeText: bodies.judgeText,
          eventType: analysis.eventType || analysis.outputType || "periodic_update",
          draft: draft || card.statement,
        });
      }
    }
    const pairs = pairMoves(analysis.consistency);
    packPairs.push({
      id: file,
      before: pairs.before,
      after: pairs.after,
      dropped: pairs.dropped.map((pair) => ({ left: pair.leftQuote, right: pair.rightQuote, leftId: pair.leftId, rightId: pair.rightId })),
      keptQuotes: pairs.kept.map((pair) => `${pair.leftQuote} || ${pair.rightQuote}`),
    });
  };

  for (const file of packFiles) {
    const review = JSON.parse(await readFile(path.join(PACK, file), "utf8"));
    await considerPack(file, review);
  }

  const manifest = JSON.parse(await readFile(path.join(PACK, "manifest.json"), "utf8"));
  for (const row of manifest.ownerReviews || []) {
    const review = JSON.parse(await readFile(path.join(PACK, row.file), "utf8"));
    await considerPack(row.file, review);
  }

  let estimate = { cards: p3.length, oneRunUsd: 0, twoRunUsd: 0, rows: [] };
  for (const row of p3) {
    const facts = Array.isArray(row.facts) ? row.facts : [];
    const user = readingUserPrompt(
      row.statement || "",
      facts,
      { point: row.point, unmatched: row.unmatched || [] },
      { sourceText: row.factText },
    );
    const system = readingNoteSystem(row.judgeText || row.factText || "Source missing", row.eventType);
    const cost = estimateUsd(system, user);
    estimate.oneRunUsd += cost.listUsd;
    estimate.rows.push({ id: row.id, ...cost });
  }
  estimate.twoRunUsd = estimate.oneRunUsd * 2;
  estimate.oneRunUsd = Number(estimate.oneRunUsd.toFixed(6));
  estimate.twoRunUsd = Number(estimate.twoRunUsd.toFixed(6));

  const p3Public = p3.map((row) => ({
    id: row.id,
    statement: row.statement,
    state: row.state,
    point: row.point,
    unmatched: row.unmatched,
    statusNeedsConfirm: row.statusNeedsConfirm,
    superseded: row.superseded,
    note: row.note,
  }));

  const report = {
    movedB747: moved,
    packMoves,
    pairReport: pairReport.filter((row) => row.dropped?.length || row.id === "calloway" || String(row.id).startsWith("harbourline")),
    packPairs,
    p3: p3Public,
    estimate,
  };
  await writeFile(OUT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({
    movedB747: moved.length,
    movedB747Ids: moved.map((row) => row.id),
    packMoves: packMoves.length,
    packMoveIds: packMoves.map((row) => row.id),
    pairDrops: pairReport.filter((row) => row.dropped?.length).map((row) => ({ id: row.id, dropped: row.dropped.length, after: row.after })),
    packPairDrops: packPairs.filter((row) => row.dropped?.length).map((row) => ({ id: row.id, dropped: row.dropped })),
    calloway: pairReport.find((row) => row.id === "calloway"),
    p3: p3Public.length,
    p3ids: p3Public.map((row) => row.id),
    twoRunUsd: estimate.twoRunUsd,
  }, null, 2));
}

try {
  await main();
} finally {
  await unlink(OLD_MATCHER).catch(() => {});
}
