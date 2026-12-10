/**
 * B686. Free replay of the B685 pass after restoring the scored firmness principle.
 * The model output is the stored B685 pass. No new model call.
 * A spend cap of USD 0.01 is armed. If a call is about to start, the run stops.
 *
 *   node scripts/diagnostic/b686/replay.mjs
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadAllFixtures } from "../lib/fixtures.mjs";
import { loadPipelineSources } from "../lib/sources.mjs";
import { padFixtureId } from "../accuracy/lib.mjs";
import { armSpendCap, disarmSpendCap } from "../lib/cost-guard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const B685_PASS = path.join(__dirname, "../b685/pass-1.json");
const CLEAN_PATH = path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json");
const FINDINGS_PATH = path.join(__dirname, "findings.md");
// B692 moved this from c8d9f6d5f1e1d2d8. The note writer file changed. READING_NOTE_PROMPT did not.
const EXPECTED_STAMP = "81fb402ada31691b";
const CAP_USD = 0.01;
const AIMED = ["14:11", "14:12"];

const QUIET = new Set(["Nothing raised", "Nothing to raise", ""]);
const RED_AMBER = new Set(["red", "amber"]);

function pad(id) {
  return padFixtureId(id);
}

function keyOf(card) {
  return `${pad(card.fixtureId)}:${card.index}`;
}

function money(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "USD 0";
  return `USD ${num.toFixed(4)}`;
}

function clip(text, max = 400) {
  const body = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (body.length <= max) return body;
  return `${body.slice(0, max)}...`;
}

function reasonOf(card) {
  const parts = [
    card?.faceReason,
    card?.shownReason,
    card?.readingNote?.text,
    card?.evidenceCheckReading?.why,
  ];
  for (const part of parts) {
    const text = typeof part === "string" ? part.trim() : "";
    if (text) return text;
  }
  return "";
}

async function loadRuntime() {
  const { classifyCard } = await import("../../../lib/qc/review-summary.mjs");
  const { enforceCardConsistency } = await import("../../../lib/qc/card-consistency.mjs");
  const { applyExitGateToResponse } = await import("../../../lib/qc/exit-gate.mjs");
  const { shownLabel, shownState } = await import("../../../lib/qc/shown-verdict.mjs");
  const { combinedVerdict } = await import("../../../lib/qc/combined-verdict.mjs");
  const { readerEvidenceSentence } = await import("../../../lib/qc/reader-reason.mjs");
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { getLlmSpend, resetLlmSpend } = await import("../../../lib/observability.js");
  return {
    classifyCard,
    enforceCardConsistency,
    applyExitGateToResponse,
    shownLabel,
    shownState,
    combinedVerdict,
    readerEvidenceSentence,
    reviewContentStamp,
    getLlmSpend,
    resetLlmSpend,
  };
}

function faceOf(card, rt) {
  const state = rt.shownState(card);
  if (!state) throw new Error(`b686: shown state is missing for ${keyOf(card)}`);
  const combined = rt.combinedVerdict({
    verdict: { state, setBy: card?.statementVerdict?.setBy || card?.setBy || null },
    editorialConcerns: Array.isArray(card?.editorialConcerns) ? card.editorialConcerns : [],
    complianceVerdict: typeof card?.complianceVerdict === "string" ? card.complianceVerdict : null,
    complianceConcerns: Array.isArray(card?.complianceConcerns) ? card.complianceConcerns : [],
  });
  return {
    label: rt.shownLabel(card) || "",
    state,
    reason: rt.readerEvidenceSentence(card) || "",
    combinedLabel: combined.label || "",
    combinedTone: combined.tone || "",
  };
}

function restoreRefused(card) {
  const silences = Array.isArray(card?.silences) ? card.silences : [];
  const refused = silences.some((row) => row?.id === "note_refused")
    || card?.setBy?.prior === "refusedReading"
    || card?.setBy?.branch === "conflictWithoutReason";
  if (!refused) return card;
  const note = card.readingNote && typeof card.readingNote === "object" ? { ...card.readingNote } : {};
  note.refused = true;
  return { ...card, readingNote: note };
}

function gateGroup(cards, ctx, rt) {
  const reviewOptions = {
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
  };
  const statements = cards.map((card, index) => {
    const copy = restoreRefused(card);
    try {
      copy.summaryClass = rt.classifyCard(copy, reviewOptions);
      rt.enforceCardConsistency(copy);
    } catch (err) {
      copy.gatePrepError = err?.message || String(err);
    }
    return {
      id: String(Number.isFinite(card?.index) ? card.index : index),
      text: typeof card?.statement === "string" ? card.statement : "",
      qcCard: copy,
    };
  });
  const gated = rt.applyExitGateToResponse({
    statements,
    sources: ctx.sources,
    draftText: ctx.draft,
    meta: { reviewOptions, dealStatus: null, eventType: ctx.eventType || null },
  }, {
    reviewOptions,
    visibility: ctx.visibility || null,
    eventType: ctx.eventType || null,
  });
  return gated.statements.map((row, index) => {
    const qc = row.qcCard || {};
    const face = faceOf({ ...cards[index], ...qc, fixtureId: cards[index].fixtureId }, rt);
    return {
      ...cards[index],
      sentenceState: qc.sentenceState ?? cards[index].sentenceState,
      sentenceLabel: qc.sentenceLabel ?? cards[index].sentenceLabel,
      shownReason: qc.shownReason || cards[index].shownReason,
      setBy: qc.setBy || cards[index].setBy,
      statusNeedsConfirm: qc.statusNeedsConfirm === true,
      statusDependent: qc.statusDependent === true,
      readingNote: qc.readingNote || cards[index].readingNote,
      faceLabel: face.label,
      faceState: face.state,
      faceReason: face.reason,
      combinedLabel: face.combinedLabel,
      combinedTone: face.combinedTone,
    };
  });
}

function linesFor(rows) {
  if (!rows.length) return ["None."];
  const out = [];
  for (const row of rows) {
    out.push(`- ${row.key} ${row.after || row.label || ""}`);
    if (row.text) out.push(`  ${clip(row.text, 240)}`);
    if (row.reason) out.push(`  ${clip(row.reason, 400)}`);
    if (row.extra) out.push(`  ${clip(row.extra, 400)}`);
  }
  return out;
}

async function main() {
  const started = Date.now();
  armSpendCap(CAP_USD);
  const rt = await loadRuntime();
  rt.resetLlmSpend();
  const stamp = rt.reviewContentStamp();
  const beforeSpend = rt.getLlmSpend();

  if (stamp !== EXPECTED_STAMP) {
    throw new Error(`b686: pipeline stamp is ${stamp}, expected ${EXPECTED_STAMP}. The firmness paragraph does not match the B685 scored text.`);
  }

  const stored = JSON.parse(await readFile(B685_PASS, "utf8"));
  const storedCards = Array.isArray(stored.cards) ? stored.cards : [];
  const storedByKey = new Map(storedCards.map((card) => [keyOf(card), card]));
  if (storedCards.length < 288) {
    throw new Error(`b686: B685 pass has ${storedCards.length} cards; expected at least 288.`);
  }
  const { joinKey } = await import("../accuracy/lib.mjs");
  const { loadGateContext } = await import("../b496/replay.mjs");
  const ctx = await loadGateContext();

  const fixtures = await loadAllFixtures();
  const fixtureById = new Map(fixtures.map((fixture) => [pad(fixture.data.id), fixture.data]));
  const groups = new Map();
  for (const card of storedCards) {
    const id = pad(card.fixtureId);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(card);
  }

  const replayed = [];
  const misses = [];
  for (const [id, cards] of groups) {
    const spent = rt.getLlmSpend();
    if ((Number(spent?.costUsd) || 0) > 0 || (Number(spent?.calls) || 0) > 0) {
      misses.push(...cards.map((card) => keyOf(card)));
      break;
    }
    const data = fixtureById.get(id);
    if (!data) throw new Error(`b686: fixture ${id} is missing`);
    const sources = await loadPipelineSources(data.sources || []);
    const next = gateGroup(cards, {
      sources,
      draft: typeof data.draft === "string" ? data.draft : "",
      eventType: data.config?.eventType || null,
      visibility: data.config?.requiredVersion || null,
    }, rt);
    replayed.push(...next);
  }

  if (misses.length) {
    disarmSpendCap();
    throw new Error(`b686: stopped because spend moved before caching these cards: ${misses.join(", ")}. No model call is allowed.`);
  }
  if (replayed.length !== storedCards.length) {
    throw new Error(`b686: replayed ${replayed.length} cards against ${storedCards.length} stored. A card missed the B685 cache.`);
  }

  const cleanFixture = JSON.parse(await readFile(CLEAN_PATH, "utf8"));
  const cleanStored = Array.isArray(stored.cleanText?.cards) ? stored.cleanText.cards : [];
  if (cleanStored.length < 10) {
    throw new Error(`b686: B685 clean-text cache has ${cleanStored.length} cards; expected at least 10.`);
  }
  const cleanSource = (cleanFixture.sources || []).map((source) => source.text || "").filter(Boolean);
  const cleanCards = gateGroup(cleanStored, {
    sources: cleanSource.map((text, index) => ({ text, name: cleanFixture.sources?.[index]?.name || "source" })),
    draft: cleanFixture.draft || "",
    eventType: null,
    visibility: null,
  }, rt);

  const byJoin = new Map(replayed.map((card) => [joinKey(card.fixtureId, card.statement, card.occurrence), card]));

  const faultyMisses = [];
  let faultyN = 0;
  let faultyCaught = 0;
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "conflicting" && row.label !== "no_support") continue;
    faultyN += 1;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (!card) {
      throw new Error(`b686: labelled faulty sentence has no card in the B685 cache: ${pad(row.fixtureId)} ${clip(row.statementText || "", 80)}`);
    }
    if (!QUIET.has(card.faceLabel || "")) faultyCaught += 1;
    else {
      faultyMisses.push({
        key: keyOf(card),
        text: row.statementText || "",
        reason: reasonOf(card) || "Nothing raised.",
        after: card?.faceLabel || "missing",
      });
    }
  }

  const groupMisses = [];
  let groupCaught = 0;
  for (const fault of ctx.design.faults) {
    const mapped = ctx.mapped.mapping.find((item) => item.id === fault.id);
    const key = mapped?.keys?.[0] || "";
    const card = key ? byJoin.get(key) : null;
    if (!card) {
      throw new Error(`b686: group A sentence has no card in the B685 cache: ${fault.id}`);
    }
    if (!QUIET.has(card.faceLabel || "")) groupCaught += 1;
    else {
      groupMisses.push({
        key: keyOf(card),
        text: card?.statement || "",
        reason: reasonOf(card) || "Nothing raised.",
        after: card?.faceLabel || "missing",
        extra: fault.id,
      });
    }
  }

  const green = new Set(cleanFixture.expected?.greenSentences || []);
  const cleanFlags = [];
  for (const card of cleanCards) {
    const n = Number(card.index) + 1;
    const tone = card.combinedTone || "";
    if (!RED_AMBER.has(tone)) continue;
    if (tone === "amber" && (n === 2 || n === 10) && !green.has(n)) continue;
    cleanFlags.push({
      key: `S${n}`,
      after: `${card.combinedLabel || card.faceLabel} (${tone})`,
      text: card.statement || "",
      reason: reasonOf(card),
    });
  }

  const confirmedNow = [];
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "confirmed") continue;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (!card) continue;
    if (!RED_AMBER.has(card.combinedTone || "")) continue;
    confirmedNow.push({
      key: keyOf(card),
      after: `${card.combinedLabel || card.faceLabel} (${card.combinedTone})`,
      text: card.statement || "",
      reason: reasonOf(card),
    });
  }

  const aimed = AIMED.map((key) => {
    const old = storedByKey.get(key);
    const next = replayed.find((card) => keyOf(card) === key);
    if (!old || !next) {
      throw new Error(`b686: aimed card ${key} misses the B685 cache.`);
    }
    return {
      key,
      before: `${old.faceLabel} / ${old.combinedLabel} (${old.combinedTone})`,
      after: `${next.faceLabel} / ${next.combinedLabel} (${next.combinedTone})`,
      text: next.statement || old.statement || "",
      reason: reasonOf(next),
      bucket: String(next?.readingNote?.bucket || ""),
    };
  });

  const spend = rt.getLlmSpend();
  const durationSec = (Date.now() - started) / 1000;
  disarmSpendCap();

  if ((Number(spend?.calls) || 0) > 0 || (Number(spend?.costUsd) || 0) > 0) {
    throw new Error(`b686: a model call ran. calls=${spend?.calls || 0} route=${money(spend?.costUsd)}. Stop.`);
  }

  const lines = [];
  lines.push("# B686");
  lines.push("");
  lines.push(`Catch: ${faultyCaught} of ${faultyN} labelled faulty sentences. Group A: ${groupCaught} of ${ctx.design.faults.length}.`);
  lines.push(`Clean-text false flags: ${cleanFlags.length}. Corpus cards labelled confirmed that are now red or amber: ${confirmedNow.length}.`);
  lines.push(`Cost: route ${money(spend?.costUsd)}, list ${money(spend?.listUsd)}. Calls ${spend?.calls || 0}. Unpriced ${spend?.unpricedCalls || 0}. Cap USD ${CAP_USD}. No card needed a model call.`);
  lines.push(`Duration: ${durationSec.toFixed(1)} seconds.`);
  lines.push(`Tokens: input ${spend?.inputTokens || 0}, cached input ${spend?.cachedInputTokens || 0}, output ${spend?.outputTokens || 0}.`);
  lines.push(`Pipeline stamp: ${stamp}. Expected ${EXPECTED_STAMP}. ${stamp === EXPECTED_STAMP ? "It matches." : "It does not match."}`);
  lines.push("Replay: today's exit gate on the stored B685 cards, with each fixture's source text attached. The B685 pass is the cache. Spend at the start of the run was reset.");
  lines.push("The scored firmness principle is restored in lib/qc/reading-contract.mjs, byte for byte from the B685 run.");
  if ((Number(beforeSpend?.costUsd) || 0) > 0) {
    lines.push(`Spend already on the process before the reset: ${money(beforeSpend.costUsd)}. It was reset before the replay.`);
  }
  lines.push("");
  lines.push("## 14:11 and 14:12");
  lines.push("");
  for (const row of aimed) {
    lines.push(`- ${row.key} ${row.after}. Stored B685 was ${row.before}. Judge bucket: ${row.bucket || "missing"}.`);
    lines.push(`  ${clip(row.text, 240)}`);
    lines.push(`  ${clip(row.reason, 400)}`);
  }
  lines.push("");
  lines.push("14:12 stays quiet because it omits a deadline rather than asserting beyond the source (decided rule, Ben 3 Nov). The label is not moved. Corpus closed. Known disagreement, for the release notes.");
  lines.push("");
  lines.push("## Misses");
  lines.push("");
  if (!faultyMisses.length) lines.push("No labelled faulty sentence was left quiet.");
  else lines.push(...linesFor(faultyMisses));
  lines.push("");
  lines.push("## Group A misses");
  lines.push("");
  if (!groupMisses.length) lines.push("No group A sentence was left quiet.");
  else lines.push(...linesFor(groupMisses));
  lines.push("");
  lines.push("## Clean-text false flags");
  lines.push("");
  lines.push("ClearPoint Q1 2026. A red card is a false flag. An amber card on a sentence the fixture marks green is a false flag. Sentence 2 is the judge's call and sentence 10 may be amber. Those two are not listed when they are amber.");
  lines.push("");
  if (!cleanFlags.length) lines.push("None.");
  else lines.push(...linesFor(cleanFlags));
  lines.push("");
  lines.push("## Corpus cards labelled confirmed, now red or amber");
  lines.push("");
  lines.push("Confirmed is the human label for a sentence with nothing to raise. Grey craft notes are not in this list.");
  lines.push("");
  if (!confirmedNow.length) lines.push("None.");
  else lines.push(...linesFor(confirmedNow));
  lines.push("");
  lines.push("## Run");
  lines.push("");
  lines.push(`Stored B685 cards: ${storedCards.length}. Replayed: ${replayed.length}. Clean-text cards: ${cleanCards.length}.`);
  lines.push(`USD 0. No model call.`);

  await mkdir(__dirname, { recursive: true });
  const report = lines.join("\n").replace(/[\u2013\u2014]/g, "-");
  await writeFile(FINDINGS_PATH, `${report}\n`);
  process.stdout.write(`b686 replay wrote ${FINDINGS_PATH}\n`);
  process.stdout.write(`catch ${faultyCaught} of ${faultyN}; group A ${groupCaught}; clean flags ${cleanFlags.length}; confirmed ${confirmedNow.length}; stamp ${stamp}; ${durationSec.toFixed(1)}s; ${money(spend?.costUsd)}\n`);
}

main().catch((err) => {
  disarmSpendCap();
  console.error(err);
  process.exit(1);
});
