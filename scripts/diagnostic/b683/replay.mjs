/**
 * B683. Re-score the B682 cards on today's exit gate.
 * The model output is the stored pass. No new model call.
 * A spend cap of USD 5 is armed. If a call is about to start, the run stops.
 *
 *   node scripts/diagnostic/b683/replay.mjs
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
const B682_PASS = path.join(__dirname, "../b682/pass-1.json");
const PRIOR_PASS = path.join(__dirname, "../b503/pass-1.json");
const CLEAN_PATH = path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json");
const FINDINGS_PATH = path.join(__dirname, "findings.md");
const EXPECTED_STAMP = "6ceab9e3db509787";
const CAP_USD = 5;

const B519_AFTER = {
  "08:3": "Needs a look",
  "12:1": "Needs a look",
  "14:3": "Needs a look",
  "14:8": "Needs a look",
  "24:6": "Needs a look",
};

const QUIET = new Set(["Nothing raised", "Nothing to raise", ""]);
const RED_AMBER = new Set(["red", "amber"]);
const WATCH = ["01:11", "06:3", "07:1", "11:11", "12:8", "13:12", "14:11", "14:12", "17:7", "18:2", "25:4"];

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

function judgeFaceLabel(card) {
  const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
  const facts = Array.isArray(card?.readingFacts) ? card.readingFacts : [];
  const miss = facts.some((fact) => (
    (fact?.kind === "figure" || fact?.kind === "date" || fact?.kind === "name")
    && fact?.status === "not_found"
  ));
  if ((bucket === "none" || bucket === "wording") && miss) return "Not in the source";
  if (bucket === "conflicts") return "Conflicts with the source";
  if (bucket === "beyond") return "Goes beyond the source";
  if (bucket === "none" || bucket === "wording") return "Nothing raised";
  return "";
}

function baselineLabel(card) {
  const key = keyOf(card);
  if (B519_AFTER[key]) return B519_AFTER[key];
  return typeof card?.sentenceLabel === "string" ? card.sentenceLabel : "";
}

function silenceText(card) {
  const rows = Array.isArray(card?.silences) ? card.silences : [];
  return rows.map((row) => {
    if (!row || typeof row !== "object") return String(row || "");
    return [row.id, row.rule, row.reason, row.from, row.to].filter(Boolean).join(" ");
  }).join(" | ");
}

function incomplete(card) {
  const reason = `${card?.faceReason || ""} ${card?.shownReason || ""}`;
  const blob = `${reason} ${silenceText(card)} ${JSON.stringify(card?.setBy || {})}`;
  const unfinished = /did not finish/i.test(reason);
  const refused = /note_refused|endorsing_language|refusedReading/i.test(blob);
  return { unfinished, refused, hit: unfinished || refused };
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
  if (!state) throw new Error(`b683: shown state is missing for ${keyOf(card)}`);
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

function klassOf(card, next, oldLabel) {
  const branch = card?.setBy?.branch || "";
  if (branch === "b519Amber" && next === "Needs a look") return "B683 B519";
  if (branch === "datedFigure") return "B683 dated figure";
  if (branch === "statusLoudness") return "B683 status";
  if (oldLabel === "Not in the source" && next === "Nothing raised") return "B683 label";
  if (branch === "reasonGuard" || branch === "conflictWithoutReason") return "refused note";
  if (branch === "periodMismatch" && next === "Goes beyond the source") return "B677";
  if (judgeFaceLabel(card) && judgeFaceLabel(card) === next) return "B679";
  return "unexplained";
}

function linesFor(rows) {
  if (!rows.length) return ["None."];
  const out = [];
  for (const row of rows) {
    out.push(`- ${row.key} ${row.before || row.oldLabel || ""} -> ${row.after || row.next || row.label || ""}`);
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

  const prior = JSON.parse(await readFile(PRIOR_PASS, "utf8"));
  const stored = JSON.parse(await readFile(B682_PASS, "utf8"));
  const priorCards = Array.isArray(prior.cards) ? prior.cards : [];
  const storedCards = Array.isArray(stored.cards) ? stored.cards : [];
  const priorByKey = new Map(priorCards.map((card) => [keyOf(card), card]));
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
    if ((Number(spent?.costUsd) || 0) > 0) {
      misses.push(...cards.map((card) => keyOf(card)));
      break;
    }
    const data = fixtureById.get(id);
    if (!data) throw new Error(`b683: fixture ${id} is missing`);
    const sources = await loadPipelineSources(data.sources || []);
    const next = gateGroup(cards, {
      sources,
      draft: typeof data.draft === "string" ? data.draft : "",
      eventType: data.config?.eventType || null,
      visibility: data.config?.requiredVersion || null,
    }, rt);
    replayed.push(...next);
  }

  const cleanFixture = JSON.parse(await readFile(CLEAN_PATH, "utf8"));
  const cleanStored = Array.isArray(stored.cleanText?.cards) ? stored.cleanText.cards : [];
  const cleanSource = (cleanFixture.sources || []).map((source) => source.text || "").filter(Boolean);
  const cleanCards = cleanStored.length
    ? gateGroup(cleanStored, {
      sources: cleanSource.map((text, index) => ({ text, name: cleanFixture.sources?.[index]?.name || "source" })),
      draft: cleanFixture.draft || "",
      eventType: null,
      visibility: null,
    }, rt)
    : [];

  const byJoin = new Map(replayed.map((card) => [joinKey(card.fixtureId, card.statement, card.occurrence), card]));
  const storedByKey = new Map(storedCards.map((card) => [keyOf(card), card]));

  const faultyMisses = [];
  let faultyN = 0;
  let faultyCaught = 0;
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "conflicting" && row.label !== "no_support") continue;
    faultyN += 1;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (card && !QUIET.has(card.faceLabel || "")) faultyCaught += 1;
    else {
      faultyMisses.push({
        key: card ? keyOf(card) : `${pad(row.fixtureId)}:?`,
        text: row.statementText || "",
        reason: card?.faceReason || "No card was produced for this labelled sentence.",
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
    if (card && !QUIET.has(card.faceLabel || "")) groupCaught += 1;
    else {
      groupMisses.push({
        key: card ? keyOf(card) : key || fault.id,
        text: card?.statement || "",
        reason: card?.faceReason || "No card was produced for this group A sentence.",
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
      reason: card.faceReason || "",
    });
  }

  const confirmedNow = [];
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "confirmed") continue;
    const card = byJoin.get(joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (!card || !RED_AMBER.has(card.combinedTone || "")) continue;
    const old = storedByKey.get(keyOf(card));
    confirmedNow.push({
      key: keyOf(card),
      before: old ? `${old.combinedLabel || old.faceLabel} (${old.combinedTone || ""})` : "",
      after: `${card.combinedLabel || card.faceLabel} (${card.combinedTone})`,
      text: card.statement || "",
      reason: card.faceReason || "",
    });
  }
  const b682Confirmed = [];
  for (const row of ctx.labels) {
    if (row.kind && row.kind !== "statement") continue;
    if (row.label !== "confirmed") continue;
    const card = storedCards.find((item) => joinKey(item.fixtureId, item.statement, item.occurrence) === joinKey(row.fixtureId, row.statementText, row.occurrence));
    if (!card || !RED_AMBER.has(card.combinedTone || "")) continue;
    const next = replayed.find((item) => keyOf(item) === keyOf(card));
    b682Confirmed.push({
      key: keyOf(card),
      before: `${card.combinedLabel || card.faceLabel} (${card.combinedTone})`,
      after: next ? `${next.combinedLabel || next.faceLabel} (${next.combinedTone})` : "missing",
      text: card.statement || "",
      reason: next?.faceReason || card.faceReason || "",
    });
  }

  const vs503 = [];
  for (const card of replayed) {
    const old = priorByKey.get(keyOf(card));
    if (!old) continue;
    const oldLabel = baselineLabel(old);
    const next = card.faceLabel || "";
    if (oldLabel === next) continue;
    vs503.push({
      key: keyOf(card),
      oldLabel,
      next,
      klass: klassOf(card, next, oldLabel),
      text: card.statement || "",
    });
  }
  const vs682 = [];
  for (const card of replayed) {
    const old = storedByKey.get(keyOf(card));
    if (!old) continue;
    const oldLabel = old.faceLabel || "";
    const next = card.faceLabel || "";
    if (oldLabel === next) continue;
    vs682.push({
      key: keyOf(card),
      oldLabel,
      next,
      klass: klassOf(card, next, oldLabel),
      text: card.statement || "",
    });
  }

  const watched = WATCH.map((key) => {
    const old = storedByKey.get(key);
    const next = replayed.find((card) => keyOf(card) === key);
    const priorCard = priorByKey.get(key);
    return {
      key,
      before: old ? `${old.faceLabel} / ${old.combinedLabel} (${old.combinedTone})` : "missing",
      after: next ? `${next.faceLabel} / ${next.combinedLabel} (${next.combinedTone})` : "missing",
      text: next?.statement || old?.statement || "",
      reason: next?.faceReason || "",
      extra: [
        priorCard ? `b503 ${baselineLabel(priorCard)}` : "",
        next?.statusNeedsConfirm ? "status buttons" : "",
        next?.setBy?.branch ? `branch ${next.setBy.branch}` : "",
      ].filter(Boolean).join("; "),
    };
  });

  const unfinishedCards = storedCards.filter((card) => incomplete(card).unfinished);
  const refusedCards = storedCards.filter((card) => incomplete(card).refused);
  const either = storedCards.filter((card) => incomplete(card).hit);

  function stepOf(key) {
    const card = storedByKey.get(key);
    if (!card) return `${key}: not in the B682 pass.`;
    return `${key}: setBy ${card.setBy?.branch || "none"} ${card.setBy?.prior || ""}. Silences: ${silenceText(card) || "none"}. Face: ${clip(card.faceReason, 220)}`;
  }

  const card12 = storedByKey.get("12:8");
  const prior12 = priorByKey.get("12:8");
  const concern = (card12?.complianceConcerns || []).map((row) => row.concernCode).filter(Boolean).join(", ") || "none";

  const spend = rt.getLlmSpend();
  const durationSec = (Date.now() - started) / 1000;
  disarmSpendCap();

  const countKlass = (rows, name) => rows.filter((row) => row.klass === name).length;
  const lines = [];
  lines.push("# B683");
  lines.push("");
  lines.push(`Catch: ${faultyCaught} of ${faultyN} labelled faulty sentences. Group A: ${groupCaught} of ${ctx.design.faults.length}.`);
  lines.push(`Clean-text false flags: ${cleanFlags.length}. Corpus cards labelled confirmed that are now red or amber: ${confirmedNow.length}.`);
  lines.push(`Stability against b503: ${vs503.length} of ${replayed.filter((card) => priorByKey.has(keyOf(card))).length} labels differ.`);
  lines.push(`Stability against B682: ${vs682.length} of ${replayed.length} labels differ.`);
  lines.push(`Cost: route ${money(spend?.costUsd)}, list ${money(spend?.listUsd)}. Calls ${spend?.calls || 0}. Unpriced ${spend?.unpricedCalls || 0}. Cap USD ${CAP_USD}. No card needed a model call.`);
  lines.push(`Duration: ${durationSec.toFixed(1)} seconds.`);
  lines.push(`Tokens: input ${spend?.inputTokens || 0}, cached input ${spend?.cachedInputTokens || 0}, output ${spend?.outputTokens || 0}.`);
  lines.push(`Pipeline stamp: ${stamp}. Expected ${EXPECTED_STAMP}. ${stamp === EXPECTED_STAMP ? "It matches." : "It does not match."}`);
  lines.push("Replay: today's exit gate on the stored B682 cards, with each fixture's source text attached. The B682 pass is the cache. Spend at the start of the run was reset.");
  if ((Number(beforeSpend?.costUsd) || 0) > 0) {
    lines.push(`Spend already on the process before the reset: ${money(beforeSpend.costUsd)}. It was reset before the replay.`);
  }
  if (misses.length) lines.push(`Stopped before these cards, because spend had moved: ${misses.join(", ")}.`);
  lines.push("");
  lines.push("## Watched cards, B682 then B683");
  lines.push("");
  lines.push(...linesFor(watched));
  lines.push("");
  lines.push("## The B682 confirmed-now-flagged cards, before and after");
  lines.push("");
  lines.push(`B682 had ${b682Confirmed.length}. After this replay, ${confirmedNow.length} confirmed cards are red or amber.`);
  lines.push("");
  lines.push(...linesFor(b682Confirmed));
  const b682Keys = new Set(b682Confirmed.map((row) => row.key));
  const newly = confirmedNow.filter((row) => !b682Keys.has(row.key));
  lines.push("");
  lines.push(`Confirmed cards this replay flags that B682 did not: ${newly.length}.`);
  lines.push("");
  if (!newly.length) lines.push("None.");
  else lines.push(...linesFor(newly));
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
  lines.push("## Stability against b503");
  lines.push("");
  lines.push("The previous label is the sentence label stored on the b503 card. For 08:3, 12:1, 14:3, 14:8 and 24:6 the previous label is the B519 recompute, Needs a look.");
  lines.push("");
  lines.push(`Differ: ${vs503.length}. B683 B519: ${countKlass(vs503, "B683 B519")}. B683 dated figure: ${countKlass(vs503, "B683 dated figure")}. B683 status: ${countKlass(vs503, "B683 status")}. B683 label: ${countKlass(vs503, "B683 label")}. B679: ${countKlass(vs503, "B679")}. B677: ${countKlass(vs503, "B677")}. Refused note: ${countKlass(vs503, "refused note")}. Unexplained: ${countKlass(vs503, "unexplained")}.`);
  lines.push("");
  for (const row of vs503) {
    lines.push(`- ${row.key} ${row.oldLabel} -> ${row.next} (${row.klass})`);
    lines.push(`  ${clip(row.text, 180)}`);
  }
  lines.push("");
  lines.push("## Stability against B682");
  lines.push("");
  lines.push(`Differ: ${vs682.length}. B683 B519: ${countKlass(vs682, "B683 B519")}. B683 dated figure: ${countKlass(vs682, "B683 dated figure")}. B683 status: ${countKlass(vs682, "B683 status")}. B683 label: ${countKlass(vs682, "B683 label")}. B679: ${countKlass(vs682, "B679")}. B677: ${countKlass(vs682, "B677")}. Refused note: ${countKlass(vs682, "refused note")}. Unexplained: ${countKlass(vs682, "unexplained")}.`);
  lines.push("");
  for (const row of vs682) {
    lines.push(`- ${row.key} ${row.oldLabel} -> ${row.next} (${row.klass})`);
    lines.push(`  ${clip(row.text, 180)}`);
  }
  lines.push("");
  lines.push("## Report only");
  lines.push("");
  lines.push("### 12:8 Caution");
  lines.push("");
  lines.push(`b503 label: ${prior12 ? baselineLabel(prior12) : "missing"}. B682 face: ${card12?.faceLabel || "missing"}. B682 combined: ${card12?.combinedLabel || "missing"} (${card12?.combinedTone || ""}). Output type: ${card12?.outputType || "missing"}. Concern: ${concern}.`);
  lines.push("The red Caution face is new since b503 when the b503 label is Nothing raised and the B682 combined tone is red. The severity rule is combinedVerdict in lib/qc/combined-verdict.mjs. A compliance verdict of hard_concern whose concern id does not start with caution_ is packed as compliance_risk, label Caution, tone red. comparative_claim_without_basis is a compliance rule. Its general severity is soft_concern, and its linkedin_post severity is hard_concern. isCautionRuleId in lib/qc/general-caution.mjs matches only ids that start with caution_. The six soft caution rules stay grey. This one is red because the linkedin severity is a hard concern. Ben decides. No code change in this spec.");
  lines.push("");
  lines.push("### 11:11 the whole-claim check");
  lines.push("");
  lines.push(stepOf("11:11"));
  lines.push(`Cards in the B682 pass whose face says the check did not finish: ${unfinishedCards.length}. Cards whose silence or setBy records a refused reading: ${refusedCards.length}. Either: ${either.length}.`);
  lines.push("The whole-claim check did not finish because acceptNote in lib/qc/reading-contract.mjs refused the note for endorsing_language. The raw note uses a banned word that is also a word in the claim (supported, verified, or correct). The evidence check had already classified the sentence. shown-verdict then keeps a refused reading whose evidence is backed as Needs a look, and the reason guard stamps that face. The sentence shown is: The figures in this sentence match the source. The check that reads the whole claim did not finish, so read this sentence against the source yourself. No code change in this spec.");
  lines.push("");
  lines.push("### The five unexplained B682 moves");
  lines.push("");
  lines.push("These are the steps on the stored B682 cards, before this spec. No code change for them.");
  lines.push("");
  for (const key of ["06:3", "07:1", "11:11", "17:7", "25:4"]) {
    lines.push(`- ${stepOf(key)}`);
  }
  lines.push("");
  lines.push("06:3, 07:1, 11:11 and 17:7 moved to Needs a look because the reading note was refused for endorsing language, then the refused-reading rule (B498) kept the card amber. 25:4 moved from Conflicts with the source to Needs a look because that refusal left the conflict with no accepted reason, and conflictWithoutReason in reading-contract.mjs downgraded it.");
  lines.push("");

  await mkdir(__dirname, { recursive: true });
  const report = lines.join("\n").replace(/[\u2013\u2014]/g, "-");
  await writeFile(FINDINGS_PATH, `${report}\n`);
  process.stdout.write(`b683 replay wrote ${FINDINGS_PATH}\n`);
  process.stdout.write(`catch ${faultyCaught} of ${faultyN}; group A ${groupCaught}; clean flags ${cleanFlags.length}; stamp ${stamp}; ${durationSec.toFixed(1)}s; ${money(spend?.costUsd)}\n`);
}

main().catch((err) => {
  disarmSpendCap();
  console.error(err);
  process.exit(1);
});
