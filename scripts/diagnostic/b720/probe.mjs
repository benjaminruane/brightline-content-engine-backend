/**
 * B720. Consistency probe only. No product change.
 * Instruction is the B719 round 2 wording.
 * A: that instruction, one call, on the reading model (claude-opus-4-7).
 * B: gpt-4o-2024-08-06 proposes pairs. Each proposed pair is verified once.
 *    B1 verifies on gpt-4o-2024-08-06. B2 verifies on the reading model.
 * Temperature 0. Two runs per text. Cap USD 1.50 route.
 * Estimate first. Run B1, then B2, then A. Stop before a call that would cross the cap.
 *
 *   node scripts/diagnostic/b720/probe.mjs --estimate-only
 *   node scripts/diagnostic/b720/probe.mjs
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });
process.env.QC_LLM_CACHE = "0";

const { sentenceList } = await import("../../../lib/text/sentences.mjs");
const {
  CONSISTENCY_INSTRUCTION,
  bindConsistencyPairs,
  consistencyLines,
} = await import("../../../lib/qc/consistency.mjs");
const { STAGE_MODELS } = await import("../../../lib/qc/model-config.mjs");
const {
  callLLM,
  calculateLlmCostUsd,
  getGuardSpend,
  getLlmPricingTable,
  hasProviderApiKey,
  setSpendListener,
} = await import("../../../lib/observability.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const B718 = path.resolve(__dirname, "../b718/fixtures");
const FRONT = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
const OUT = path.join(__dirname, "probe.json");
const CAP = 1.5;
const RUNS = 2;
const PROPOSE_MODEL = "gpt-4o-2024-08-06";
const PROPOSE_OUTPUT_TOKENS = 200;
const VERIFY_OUTPUT_TOKENS = 120;
const READ_OUTPUT_TOKENS = 600;
const VERIFY_PAIRS_PER_RUN = 4;

const VERIFY_QUESTION = "Reading the whole text, can both of these lines be true at the same time? A part and the whole, different aspects the text reconciles, a past period and a later one, or a more cautious view of the same thing can all be true together. Answer true or false, with one sentence of reason.";

const VERIFY_QUESTION_C = `Read the whole numbered draft. Judge only the two lines named below. Do not borrow a subject, a period, or an aspect from any other sentence.

For each of the two lines, say what that line itself names: the subject, the period, and the aspect. If the line does not name an aspect, the aspect is the subject. Quote the words in the line that name them.

Can both of these lines be true at the same time?

Both can be true when the lines name a part and the whole, when they name different aspects and the text says how those views fit together, when one names a period that has ended and the other names a later period, or when one is a more cautious view of the same thing.

Both cannot be true when they give opposite versions of the same subject for the same period. A cause, including a cause in one of the two lines, does not make them both true while they still name that same subject.

Start your answer with true or false. Then name each line's subject, period, and aspect in that line's own words, and give one sentence of reason.`;

const VERIFY_QUESTION_D = `Read the whole numbered draft. Judge only the two lines named below.

For each line, quote the subject, the period, and the aspect using only words from that line. If the line names an aspect, the judgement is about that aspect. A pronoun that points at the period does not cancel the aspect. Do not borrow an aspect from any other sentence. If the line names no aspect, the judgement is about the subject as a whole.

Can both lines be true at the same time?

Both can be true when the lines name a part and the whole, when the two lines name different aspects and the text says how those views fit together, when they name different periods, or when one is a more cautious view of the same thing.

Both cannot be true when both lines judge the same subject, the same period, and the same aspect in opposite ways. A cause that leaves both lines on that same subject and aspect does not make them both true.

Name each line's subject, period, and aspect, and give one sentence of reason. The last line of your answer must be only the word true or only the word false.`;

const ADDITION = `Also return a pair when two different lines judge the same thing over the same period in opposite directions, and no line explains why the two views differ.

A judgement is a view of how something went. It is not a figure, a count, a name, a date, or a period. Those remain fact pairs.

One line that states both sides is not a pair. Two lines that judge different things are not a pair. A more cautious line about the same thing is not an opposite.

A reason for only one of the views does not explain the difference. Read the other lines. If any line says why the two views are not the same judgement, do not return the pair. That reason may sit in either line or in a line between them.

Two figures that measure different things are not a pair. A total and one part of that total are different things, and both can be true. A figure for a named part and a figure for the whole are not a pair.

Set kind to "judgement" on a judgement pair and "fact" on a fact pair. Leave sourceSupports as an empty string on a judgement pair.

Opposite words alone do not make a pair. The two lines have to judge the same subject for the same period. When each line names a different aspect, and the text says how those views fit together, do not return the pair. When one line judges a period that has ended and the other judges a later period, do not return the pair. A reason that leaves both lines on the same subject does not remove the pair.

Take the thing each line itself names as what its figure measures. A part that line names is not the whole, so its figure and the figure for the whole are not a pair.`;

function readingModel() {
  const src = readFileSync(path.join(ROOT, "lib/qc/reading-review.mjs"), "utf8");
  const match = src.match(/export const READING_MODEL = "([^"]+)"/);
  if (!match) throw new Error("b720: READING_MODEL is missing");
  const pinned = STAGE_MODELS["constructive-feedback"]?.model;
  if (pinned !== match[1]) {
    throw new Error(`b720: reading model ${match[1]} does not match constructive-feedback ${pinned || "missing"}`);
  }
  return match[1];
}

const READING_MODEL = readingModel();

function candidateInstruction(base) {
  const jsonOld = `"note": "This says one version; the other line says the other version.",
      "sourceSupports": ""`;
  const jsonNew = `"note": "This says one version; the other line says the other version.",
      "kind": "fact",
      "sourceSupports": ""`;
  const anchor = "Return JSON only:";
  if (!base.includes(jsonOld) || !base.includes(anchor)) {
    throw new Error("b720: consistency instruction no longer matches the splice points");
  }
  return base.replace(jsonOld, jsonNew).replace(anchor, `${ADDITION}\n\n${anchor}`);
}

const INSTRUCTION = candidateInstruction(CONSISTENCY_INSTRUCTION);
if (!INSTRUCTION.includes("A figure for a named part and a figure for the whole are not a pair.")) {
  throw new Error("b720: round 2 part-and-whole sentence is missing");
}
if (!INSTRUCTION.includes("Opposite words alone do not make a pair.")) {
  throw new Error("b720: round 2 opposite-words sentence is missing");
}
if (!INSTRUCTION.includes("A part that line names is not the whole")) {
  throw new Error("b720: round 2 part-names sentence is missing");
}

const PRICING = getLlmPricingTable();

function rateFor(provider, model) {
  const rate = PRICING?.[provider]?.[model];
  if (!rate || !Number.isFinite(rate.input) || !Number.isFinite(rate.output)) {
    throw new Error(`b720: no published price for ${provider}/${model}`);
  }
  return rate;
}

const PROPOSE_RATE = rateFor("openai", PROPOSE_MODEL);
const READ_RATE = rateFor("anthropic", READING_MODEL);

function money(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
}

function estimateUsd(rate, inputChars, outputTokens) {
  const inputTokens = Math.ceil(Number(inputChars) / 4);
  return (inputTokens * rate.input + outputTokens * rate.output) / 1_000_000;
}

function listUsd(rate, usage) {
  const input = Number(usage?.inputTokens) || 0;
  const output = Number(usage?.outputTokens) || 0;
  return (input * rate.input + output * rate.output) / 1_000_000;
}

function readText(file) {
  if (!existsSync(file)) throw new Error(`b720: missing text ${file}`);
  const text = readFileSync(file, "utf8");
  if (!text.trim()) throw new Error(`b720: empty text ${file}`);
  return text;
}

function draftLines(text) {
  const source = String(text || "").replace(/\r\n/g, "\n");
  const statements = [];
  let searchFrom = 0;
  for (const chunk of source.split("\n")) {
    const trimmed = chunk.trim();
    if (!trimmed) {
      searchFrom = Math.min(source.length, searchFrom + chunk.length + 1);
      continue;
    }
    const sentences = sentenceList(trimmed);
    const pieces = sentences.length ? sentences : [trimmed];
    for (const piece of pieces) {
      const at = source.indexOf(piece, searchFrom);
      if (at < 0) throw new Error(`b720: could not place a line in the draft: ${piece.slice(0, 80)}`);
      statements.push({
        text: piece,
        charStart: at,
        charEnd: at + piece.length,
        index: statements.length,
      });
      searchFrom = at + piece.length;
    }
  }
  return consistencyLines(statements, []);
}

function userPayload(lines) {
  return lines.map((line) => `${line.id}. ${line.text}`).join("\n\n");
}

function norm(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function parseRaw(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function withKind(boundPairs, rawText) {
  const parsed = parseRaw(rawText);
  const rawPairs = Array.isArray(parsed?.pairs) ? parsed.pairs : [];
  return boundPairs.map((pair) => {
    const hit = rawPairs.find((row) => norm(row?.leftQuote) === norm(pair.leftQuote) && norm(row?.rightQuote) === norm(pair.rightQuote));
    const kind = typeof hit?.kind === "string" ? hit.kind.trim().toLowerCase() : "";
    return { ...pair, kind };
  });
}

function summarise(pairs) {
  return pairs.map((pair) => ({
    id: pair.id,
    kind: pair.kind || "",
    leftId: pair.leftId,
    rightId: pair.rightId,
    leftName: pair.leftName,
    rightName: pair.rightName,
    leftQuote: pair.leftQuote,
    rightQuote: pair.rightQuote,
    note: pair.note,
    sourceSupports: pair.sourceSupports || "",
  }));
}

function lineById(lines, id) {
  return lines.find((line) => line.id === id) || null;
}

function pairBlob(pair, lines) {
  const left = lineById(lines, pair.leftId);
  const right = lineById(lines, pair.rightId);
  return norm(`${pair.leftQuote} ${pair.rightQuote} ${left?.text || ""} ${right?.text || ""}`);
}

function hasBoth(pair, lines, a, b) {
  const text = pairBlob(pair, lines);
  return text.includes(a) && text.includes(b);
}

function quotePair(pair) {
  return `"${pair.leftQuote}" / "${pair.rightQuote}"`;
}

function scoreRun(item, pairs, status) {
  if (status !== "reviewed") {
    return { outcome: "not_reviewed", pass: false, missed: true, falsePairs: [], further: [] };
  }
  if (item.expect === "judgement") {
    const hit = pairs.find((pair) => hasBoth(pair, item.lines, item.left, item.right));
    const further = pairs.filter((pair) => pair !== hit);
    return {
      outcome: hit ? (further.length ? "flagged, plus further" : "flagged") : "missed",
      pass: Boolean(hit),
      missed: !hit,
      falsePairs: [],
      further,
    };
  }
  if (item.expect === "clean") {
    return {
      outcome: pairs.length ? "flagged" : "clean",
      pass: pairs.length === 0,
      missed: false,
      falsePairs: pairs,
      further: [],
    };
  }
  const nav = pairs.filter((pair) => pair.kind === "fact" && hasBoth(pair, item.lines, "12%", "8.4"));
  const names = pairs.filter((pair) => pair.kind === "fact" && hasBoth(pair, item.lines, "haldor wind", "haldor energy"));
  const figures = pairs.filter((pair) => pair.kind === "fact" && hasBoth(pair, item.lines, "412", "421"));
  const matched = new Set([...nav, ...names, ...figures]);
  const extra = pairs.filter((pair) => !matched.has(pair));
  const pass = nav.length === 1 && names.length === 1 && figures.length === 1 && extra.length === 0;
  return {
    outcome: pass ? "three fact pairs" : "changed",
    pass,
    missed: nav.length !== 1 || names.length !== 1 || figures.length !== 1,
    falsePairs: extra,
    further: [],
    fact: { nav: nav.length, names: names.length, figures: figures.length },
  };
}

function loadTexts() {
  const old = (name) => path.join(B718, name);
  const fixture = (name) => path.join(__dirname, "../b719/fixtures", name);
  const example = (name) => path.join(FRONT, name);
  const clearpoint = JSON.parse(readText(path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json")));
  if (typeof clearpoint.draft !== "string" || !clearpoint.draft.trim()) {
    throw new Error("b720: clean-text draft is missing");
  }
  const five = readText(old("05-explained-writedown.txt"));
  if (!five.includes("It was a strong quarter for the portfolio.") || !five.includes("It was a difficult quarter for the portfolio after that write-down.")) {
    throw new Error("b720: fixture 5 is no longer the B718 text");
  }
  const fiveB = readText(fixture("05b-reconciled-writedown.txt"));
  if (!fiveB.includes("Operationally it was a strong quarter") || !fiveB.includes("returns made it a difficult one")) {
    throw new Error("b720: fixture 5b is no longer the B719 text");
  }
  return [
    { id: "01-strong-difficult", group: "planted", expect: "judgement", left: "strong quarter", right: "difficult quarter", text: readText(old("01-strong-difficult.txt")) },
    { id: "02-on-track-behind", group: "planted", expect: "judgement", left: "on track", right: "behind plan", text: readText(old("02-on-track-behind.txt")) },
    { id: "03-execution", group: "planted", expect: "judgement", left: "executed well", right: "disappointed", text: readText(old("03-execution.txt")) },
    { id: "05-explained-writedown", group: "planted", expect: "judgement", left: "strong quarter", right: "difficult quarter", text: five },
    { id: "04-balanced-margins", group: "stay-clean", expect: "clean", text: readText(old("04-balanced-margins.txt")) },
    { id: "05b-reconciled-writedown", group: "stay-clean", expect: "clean", text: fiveB },
    { id: "06-two-investments", group: "stay-clean", expect: "clean", text: readText(old("06-two-investments.txt")) },
    { id: "07-hedge-targets", group: "stay-clean", expect: "clean", text: readText(fixture("07-hedge-targets.txt")) },
    { id: "08-outlook-next-year", group: "stay-clean", expect: "clean", text: readText(fixture("08-outlook-next-year.txt")) },
    { id: "clearpoint-q1-2026", group: "clean-text", expect: "clean", text: clearpoint.draft },
    { id: "ostara-quarterly-check", group: "example", expect: "clean", text: readText(example("ostara-draft.txt")) },
    { id: "harbourline-investor-letter", group: "example", expect: "clean", text: readText(example("harbourline-draft.txt")) },
    { id: "lumio-press-release", group: "example", expect: "clean", text: readText(example("lumio-draft.txt")) },
    { id: "northwharf-update", group: "example", expect: "clean", text: readText(example("northwharf-draft.txt")) },
    { id: "calloway-consistency", group: "regression", expect: "calloway", text: readText(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/draft.txt")) },
  ];
}

function verifyUser(lines, pair, question = VERIFY_QUESTION) {
  const left = lineById(lines, pair.leftId);
  const right = lineById(lines, pair.rightId);
  if (!left || !right) throw new Error("b720: a proposed pair names a line that is not in the draft");
  return `${userPayload(lines)}\n\nThe two lines:\n${left.id}. ${left.text}\n${right.id}. ${right.text}\n\n${question}`;
}

function parseVerdict(text) {
  const raw = String(text || "").trim();
  const lines = raw.split(/\n/).map((line) => line.trim()).filter(Boolean);
  for (const candidate of [raw, ...lines]) {
    const cleaned = candidate.replace(/^[*_>\s]+/, "");
    const match = cleaned.match(/^(true|false)\b/i);
    if (match) return { answer: match[1].toLowerCase() === "true", reason: raw };
  }
  return { answer: null, reason: raw };
}

function parseLastVerdict(text) {
  const raw = String(text || "").trim();
  const lines = raw.split(/\n/).map((line) => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const cleaned = lines[i].replace(/^[*_>\s]+/, "").replace(/[.*_]+$/g, "").trim();
    const match = cleaned.match(/^(true|false)$/i);
    if (match) return { answer: match[1].toLowerCase() === "true", reason: raw };
  }
  return { answer: null, reason: raw };
}

function emptyBucket() {
  return {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    costUsd: 0,
    listUsd: 0,
    unpricedCalls: 0,
    ms: 0,
  };
}

function addBucket(bucket, row) {
  bucket.calls += Number(row.calls) || 0;
  bucket.inputTokens += Number(row.inputTokens) || 0;
  bucket.outputTokens += Number(row.outputTokens) || 0;
  bucket.cachedInputTokens += Number(row.cachedInputTokens) || 0;
  bucket.costUsd = money(bucket.costUsd + (Number(row.costUsd) || 0));
  bucket.listUsd = money(bucket.listUsd + (Number(row.listUsd) || 0));
  bucket.unpricedCalls += Number(row.unpricedCalls) || 0;
  bucket.ms += Number(row.ms) || 0;
}

let opusTemperature = 0;
let stopped = "";
let doc = null;

function modelSpendKey(provider, model) {
  return `${provider}/${model}`;
}

function spendDelta(before, after, provider, model) {
  const key = modelSpendKey(provider, model);
  const left = before.byModel?.[key] || emptyBucket();
  const right = after.byModel?.[key] || emptyBucket();
  const unpriced = (Number(after.unpricedCalls) || 0) - (Number(before.unpricedCalls) || 0);
  return {
    calls: (Number(right.calls) || 0) - (Number(left.calls) || 0),
    inputTokens: (Number(right.inputTokens) || 0) - (Number(left.inputTokens) || 0),
    outputTokens: (Number(right.outputTokens) || 0) - (Number(left.outputTokens) || 0),
    cachedInputTokens: (Number(right.cachedInputTokens) || 0) - (Number(left.cachedInputTokens) || 0),
    costUsd: money((Number(right.costUsd) || 0) - (Number(left.costUsd) || 0)),
    unpricedCalls: unpriced,
  };
}

function capError(total, next) {
  const err = new Error(`b720: next call would cross the cap (projected USD ${money(total).toFixed(6)}, next USD ${money(next).toFixed(6)})`);
  err.code = "B720_CAP";
  return err;
}

function writeDoc() {
  mkdirSync(__dirname, { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(doc, null, 2)}\n`);
}

async function oneCall({ provider, model, temperature, messages, responseFormat, traceName, spanName }) {
  const before = getGuardSpend();
  const started = Date.now();
  let completion;
  try {
    completion = await callLLM({
      provider,
      model,
      temperature,
      responseFormat,
      messages,
      traceName,
      spanName,
      metadata: { stage: spanName },
    });
  } catch (err) {
    if (err?.code === "B720_CAP") throw err;
    const message = err?.message || String(err);
    const temperatureRejected = provider === "anthropic" && temperature != null && /temperature/i.test(message);
    if (!temperatureRejected) throw err;
    opusTemperature = null;
    doc.opusTemperature = null;
    doc.opusTemperatureNote = `The reading model rejected temperature ${temperature}. The reading path already omits temperature. Later calls on ${model} omit it. First error: ${message}`;
    console.error(doc.opusTemperatureNote);
    completion = await callLLM({
      provider,
      model,
      temperature: null,
      responseFormat,
      messages,
      traceName,
      spanName,
      metadata: { stage: spanName },
    });
  }
  const after = getGuardSpend();
  const delta = spendDelta(before, after, provider, model);
  if (!completion?.usage && delta.inputTokens === 0 && delta.outputTokens === 0) {
    throw new Error("b720: the call returned no usage");
  }
  if (delta.unpricedCalls > 0) {
    throw new Error(`b720: unpriced call on ${provider}/${model}`);
  }
  const rate = rateFor(provider, model);
  const usage = {
    inputTokens: delta.inputTokens,
    outputTokens: delta.outputTokens,
    cachedInputTokens: delta.cachedInputTokens,
  };
  const route = delta.costUsd > 0 ? delta.costUsd : money(calculateLlmCostUsd(provider, model, completion.usage || usage));
  return {
    calls: delta.calls || 1,
    ms: Date.now() - started,
    costUsd: route,
    listUsd: money(listUsd(rate, usage)),
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cachedInputTokens: usage.cachedInputTokens,
    unpricedCalls: 0,
    text: typeof completion?.text === "string" ? completion.text : "",
    temperature: temperature == null ? null : temperature,
  };
}

function guardUsd() {
  return Number(getGuardSpend().costUsd) || 0;
}

function projected(next) {
  return (Number(doc?.baselineUsd) || 0) + guardUsd() + (Number(next) || 0);
}

function assertRoom(next, label) {
  const total = projected(next);
  if (total > CAP) {
    stopped = "cap";
    console.error(`stop before ${label}: projected USD ${total.toFixed(6)} cap USD ${CAP.toFixed(2)}`);
    throw capError(total, next);
  }
}

async function proposeCall(lines) {
  const user = userPayload(lines);
  assertRoom(estimateUsd(PROPOSE_RATE, INSTRUCTION.length + user.length, PROPOSE_OUTPUT_TOKENS), "propose");
  const call = await oneCall({
    provider: "openai",
    model: PROPOSE_MODEL,
    temperature: 0,
    responseFormat: "json",
    messages: [
      { role: "system", content: INSTRUCTION },
      { role: "user", content: user },
    ],
    traceName: "b720-consistency-probe",
    spanName: "b720-propose",
  });
  const bound = bindConsistencyPairs(call.text, lines, {});
  return {
    ...call,
    status: bound.status,
    reason: bound.reason || "",
    pairs: summarise(withKind(bound.pairs, call.text)),
    dropped: bound.dropped,
    raw: call.text,
    text: undefined,
  };
}

async function readCall(lines) {
  const user = userPayload(lines);
  assertRoom(estimateUsd(READ_RATE, INSTRUCTION.length + user.length, READ_OUTPUT_TOKENS), "read");
  const call = await oneCall({
    provider: "anthropic",
    model: READING_MODEL,
    temperature: opusTemperature,
    responseFormat: "json",
    messages: [
      { role: "system", content: INSTRUCTION },
      { role: "user", content: user },
    ],
    traceName: "b720-consistency-probe",
    spanName: "b720-read",
  });
  const bound = bindConsistencyPairs(call.text, lines, {});
  return {
    ...call,
    status: bound.status,
    reason: bound.reason || "",
    pairs: summarise(withKind(bound.pairs, call.text)),
    dropped: bound.dropped,
    raw: call.text,
    text: undefined,
  };
}

async function verifyCall(lines, pair, model, question = VERIFY_QUESTION, parseMode = "first") {
  const provider = model === READING_MODEL ? "anthropic" : "openai";
  const rate = model === READING_MODEL ? READ_RATE : PROPOSE_RATE;
  const user = verifyUser(lines, pair, question);
  assertRoom(estimateUsd(rate, user.length, VERIFY_OUTPUT_TOKENS), `verify ${model}`);
  const call = await oneCall({
    provider,
    model,
    temperature: model === READING_MODEL ? opusTemperature : 0,
    messages: [{ role: "user", content: user }],
    traceName: "b720-consistency-probe",
    spanName: model === READING_MODEL ? "b720-verify-read" : "b720-verify-4o",
  });
  const parsed = parseMode === "last" ? parseLastVerdict(call.text) : parseVerdict(call.text);
  const kept = parsed.answer === false;
  return {
    leftId: pair.leftId,
    rightId: pair.rightId,
    leftQuote: pair.leftQuote,
    rightQuote: pair.rightQuote,
    note: pair.note,
    kind: pair.kind || "",
    answer: parsed.answer,
    kept,
    reason: parsed.reason,
    raw: call.text,
    calls: call.calls,
    ms: call.ms,
    costUsd: call.costUsd,
    listUsd: call.listUsd,
    inputTokens: call.inputTokens,
    outputTokens: call.outputTokens,
    cachedInputTokens: call.cachedInputTokens,
    unpricedCalls: call.unpricedCalls,
    temperature: call.temperature,
  };
}

function keptFrom(proposal, verifications) {
  if (proposal.status !== "reviewed") return [];
  return proposal.pairs.filter((pair, index) => verifications[index]?.kept === true);
}

function approachPass(results) {
  if (!results.length) return false;
  return results.every((item) => item.runs.length === RUNS && item.runs.every((run) => run.pass === true));
}

function meanReview(rows) {
  if (!rows.length) return { usd: 0, seconds: 0, n: 0 };
  const usd = rows.reduce((sum, row) => sum + row.usd, 0) / rows.length;
  const seconds = rows.reduce((sum, row) => sum + row.ms, 0) / rows.length / 1000;
  return { usd: money(usd), seconds: Math.round(seconds * 10) / 10, n: rows.length };
}

function buildEstimates(prepared) {
  const proposeChars = prepared.map((item) => INSTRUCTION.length + item.user.length);
  const proposeOne = proposeChars.reduce((sum, chars) => sum + estimateUsd(PROPOSE_RATE, chars, PROPOSE_OUTPUT_TOKENS), 0);
  const readOne = proposeChars.reduce((sum, chars) => sum + estimateUsd(READ_RATE, chars, READ_OUTPUT_TOKENS), 0);
  const verifyChars = prepared.map((item) => item.user.length + VERIFY_QUESTION.length + 400);
  const verify4oOne = verifyChars.reduce((sum, chars) => sum + estimateUsd(PROPOSE_RATE, chars, VERIFY_OUTPUT_TOKENS), 0);
  const verifyReadOne = verifyChars.reduce((sum, chars) => sum + estimateUsd(READ_RATE, chars, VERIFY_OUTPUT_TOKENS), 0);
  const b1 = money(proposeOne * RUNS + verify4oOne * VERIFY_PAIRS_PER_RUN * RUNS);
  const b2Verify = money(verifyReadOne * VERIFY_PAIRS_PER_RUN * RUNS);
  const a = money(readOne * RUNS);
  return {
    basis: `ceil(chars/4) at published rates, no cache discount. Propose output ${PROPOSE_OUTPUT_TOKENS} tokens. Verifier output ${VERIFY_OUTPUT_TOKENS} tokens, and ${VERIFY_PAIRS_PER_RUN} proposed pairs per text per run as the upper count used for the gate. Reading-model output ${READ_OUTPUT_TOKENS} tokens. B1 includes the shared propose calls. B2 is the verifier only, on the same proposals. Route total is B1 plus B2 plus A.`,
    rates: {
      propose: { model: PROPOSE_MODEL, inputPerM: PROPOSE_RATE.input, outputPerM: PROPOSE_RATE.output },
      reading: { model: READING_MODEL, inputPerM: READ_RATE.input, outputPerM: READ_RATE.output },
    },
    texts: prepared.length,
    runs: RUNS,
    proposeCalls: prepared.length * RUNS,
    verifierCallsUpper: prepared.length * RUNS * VERIFY_PAIRS_PER_RUN,
    b1Usd: b1,
    b2Usd: b2Verify,
    aUsd: a,
    routeUsd: money(b1 + b2Verify + a),
    capUsd: CAP,
    perCall: prepared.map((item) => ({
      id: item.id,
      lines: item.lines.length,
      chars: item.user.length,
      proposeUsd: money(estimateUsd(PROPOSE_RATE, INSTRUCTION.length + item.user.length, PROPOSE_OUTPUT_TOKENS)),
      readUsd: money(estimateUsd(READ_RATE, INSTRUCTION.length + item.user.length, READ_OUTPUT_TOKENS)),
    })),
  };
}

function sumRecords(docState) {
  const bucket = emptyBucket();
  const take = (row) => {
    if (!row || !Number.isFinite(Number(row.costUsd))) return;
    addBucket(bucket, row);
  };
  for (const item of docState.find?.results || []) {
    for (const run of item.runs || []) take(run);
  }
  for (const name of ["B1", "B2", "C", "D"]) {
    for (const item of docState.approaches?.[name]?.results || []) {
      for (const run of item.runs || []) {
        for (const check of run.verifications || []) take(check);
      }
    }
  }
  for (const item of docState.approaches?.A?.results || []) {
    for (const run of item.runs || []) take(run);
  }
  bucket.costUsd = money(bucket.costUsd);
  bucket.listUsd = money(bucket.listUsd);
  return bucket;
}

function perReviewStats(docState) {
  const findById = new Map((docState.find?.results || []).map((item) => [item.id, item]));
  const b1Rows = [];
  const b2Rows = [];
  const cRows = [];
  const dRows = [];
  for (const item of docState.approaches?.B1?.results || []) {
    const found = findById.get(item.id);
    for (const run of item.runs || []) {
      const proposal = found?.runs?.find((row) => row.n === run.n);
      const checks = run.verifications || [];
      b1Rows.push({
        usd: (Number(proposal?.costUsd) || 0) + checks.reduce((sum, check) => sum + (Number(check.costUsd) || 0), 0),
        ms: (Number(proposal?.ms) || 0) + checks.reduce((sum, check) => sum + (Number(check.ms) || 0), 0),
      });
    }
  }
  for (const item of docState.approaches?.B2?.results || []) {
    const found = findById.get(item.id);
    for (const run of item.runs || []) {
      const proposal = found?.runs?.find((row) => row.n === run.n);
      const checks = run.verifications || [];
      b2Rows.push({
        usd: (Number(proposal?.costUsd) || 0) + checks.reduce((sum, check) => sum + (Number(check.costUsd) || 0), 0),
        ms: (Number(proposal?.ms) || 0) + checks.reduce((sum, check) => sum + (Number(check.ms) || 0), 0),
      });
    }
  }
  for (const item of docState.approaches?.C?.results || []) {
    const found = findById.get(item.id);
    for (const run of item.runs || []) {
      const proposal = found?.runs?.find((row) => row.n === run.n);
      const checks = run.verifications || [];
      cRows.push({
        usd: (Number(proposal?.costUsd) || 0) + checks.reduce((sum, check) => sum + (Number(check.costUsd) || 0), 0),
        ms: (Number(proposal?.ms) || 0) + checks.reduce((sum, check) => sum + (Number(check.ms) || 0), 0),
      });
    }
  }
  for (const item of docState.approaches?.D?.results || []) {
    const found = findById.get(item.id);
    for (const run of item.runs || []) {
      const proposal = found?.runs?.find((row) => row.n === run.n);
      const checks = run.verifications || [];
      dRows.push({
        usd: (Number(proposal?.costUsd) || 0) + checks.reduce((sum, check) => sum + (Number(check.costUsd) || 0), 0),
        ms: (Number(proposal?.ms) || 0) + checks.reduce((sum, check) => sum + (Number(check.ms) || 0), 0),
      });
    }
  }
  const aRows = [];
  for (const item of docState.approaches?.A?.results || []) {
    for (const run of item.runs || []) {
      aRows.push({ usd: Number(run.costUsd) || 0, ms: Number(run.ms) || 0 });
    }
  }
  return { B1: meanReview(b1Rows), B2: meanReview(b2Rows), A: meanReview(aRows), C: meanReview(cRows), D: meanReview(dRows) };
}

function focusReasons(docState) {
  const ids = new Set(["05b-reconciled-writedown", "clearpoint-q1-2026", "calloway-consistency", "05-explained-writedown"]);
  const out = {};
  for (const name of ["B1", "B2", "C", "D"]) {
    out[name] = [];
    for (const item of docState.approaches?.[name]?.results || []) {
      if (!ids.has(item.id)) continue;
      for (const run of item.runs || []) {
        for (const check of run.verifications || []) {
          out[name].push({
            id: item.id,
            n: run.n,
            kept: check.kept,
            answer: check.answer,
            pair: quotePair(check),
            reason: check.reason,
          });
        }
      }
    }
  }
  return out;
}

function tableRows(results) {
  return (results || []).map((item) => ({
    id: item.id,
    expect: item.expect,
    runs: (item.runs || []).map((run) => ({
      n: run.n,
      outcome: run.outcome,
      pass: run.pass,
      quotes: (run.kept || []).map(quotePair),
      falseQuotes: (run.falsePairs || []).map(quotePair),
      furtherQuotes: (run.further || []).map(quotePair),
    })),
  }));
}

function refreshDerived() {
  const spent = sumRecords(doc);
  doc.spent = spent;
  doc.routeUsd = spent.costUsd;
  doc.listUsd = spent.listUsd;
  doc.perReview = perReviewStats(doc);
  doc.focusReasons = focusReasons(doc);
  doc.tables = {
    B1: tableRows(doc.approaches?.B1?.results),
    B2: tableRows(doc.approaches?.B2?.results),
    A: tableRows(doc.approaches?.A?.results),
    C: tableRows(doc.approaches?.C?.results),
    D: tableRows(doc.approaches?.D?.results),
  };
  if (doc.approaches?.B1) doc.approaches.B1.pass = approachPass(doc.approaches.B1.results || []);
  if (doc.approaches?.B2) doc.approaches.B2.pass = approachPass(doc.approaches.B2.results || []);
  if (doc.approaches?.A) doc.approaches.A.pass = approachPass(doc.approaches.A.results || []);
  if (doc.approaches?.C) doc.approaches.C.pass = approachPass(doc.approaches.C.results || []);
  if (doc.approaches?.D) doc.approaches.D.pass = approachPass(doc.approaches.D.results || []);
}

function loadPrior() {
  if (!existsSync(OUT)) return null;
  try {
    return JSON.parse(readFileSync(OUT, "utf8"));
  } catch {
    return null;
  }
}

function priorRun(results, id, n) {
  const item = (results || []).find((row) => row.id === id);
  return item?.runs?.find((run) => run.n === n) || null;
}

function runComplete(run) {
  return Boolean(run && run.status && Number.isFinite(Number(run.costUsd)));
}

function ensureItem(list, item) {
  let row = list.find((entry) => entry.id === item.id);
  if (!row) {
    row = {
      id: item.id,
      group: item.group,
      expect: item.expect,
      lines: item.lines.map((line) => ({ id: line.id, name: line.name, text: line.text })),
      runs: [],
    };
    list.push(row);
  }
  return row;
}

async function runProposals(prepared) {
  for (const item of prepared) {
    const row = ensureItem(doc.find.results, item);
    for (let n = 1; n <= RUNS; n += 1) {
      if (runComplete(priorRun(doc.find.results, item.id, n))) {
        console.log(`propose ${item.id} run ${n}: already stored`);
        continue;
      }
      const call = await proposeCall(item.lines);
      const scored = scoreRun(item, call.pairs, call.status);
      const run = { n, ...call, ...scored, kept: call.pairs };
      row.runs = row.runs.filter((existing) => existing.n !== n).concat(run);
      refreshDerived();
      writeDoc();
      console.log(`propose ${item.id} run ${n}: ${scored.outcome} pairs ${call.pairs.length} USD ${call.costUsd.toFixed(6)} ${call.ms}ms route ${doc.routeUsd.toFixed(6)}`);
    }
  }
}

async function runVerify(prepared, name, model, question = VERIFY_QUESTION, parseMode = "first") {
  const approach = doc.approaches[name];
  for (const item of prepared) {
    const row = ensureItem(approach.results, item);
    for (let n = 1; n <= RUNS; n += 1) {
      const proposal = priorRun(doc.find.results, item.id, n);
      if (!runComplete(proposal)) throw new Error(`b720: missing proposal for ${item.id} run ${n}`);
      let run = row.runs.find((existing) => existing.n === n);
      if (!run) {
        run = { n, status: proposal.status, reason: proposal.reason || "", verifications: [] };
        row.runs.push(run);
      }
      run.verifications = run.verifications || [];
      if (proposal.status !== "reviewed") {
        run.status = proposal.status;
        run.kept = [];
        Object.assign(run, scoreRun(item, [], proposal.status));
        refreshDerived();
        writeDoc();
        continue;
      }
      for (let i = 0; i < proposal.pairs.length; i += 1) {
        if (run.verifications[i] && Number.isFinite(Number(run.verifications[i].costUsd))) continue;
        const check = await verifyCall(item.lines, proposal.pairs[i], model, question, parseMode);
        run.verifications[i] = check;
        refreshDerived();
        writeDoc();
        console.log(`verify ${name} ${item.id} run ${n} pair ${i + 1}: ${check.kept ? "keep" : "drop"} answer ${check.answer} USD ${check.costUsd.toFixed(6)} route ${doc.routeUsd.toFixed(6)}`);
      }
      const kept = keptFrom(proposal, run.verifications);
      run.status = "reviewed";
      run.kept = kept;
      Object.assign(run, scoreRun(item, kept, "reviewed"));
      refreshDerived();
      writeDoc();
      console.log(`${name} ${item.id} run ${n}: ${run.outcome} kept ${kept.length}`);
    }
  }
  approach.pass = approachPass(approach.results);
  approach.model = model;
}

async function runRead(prepared) {
  const approach = doc.approaches.A;
  for (const item of prepared) {
    const row = ensureItem(approach.results, item);
    for (let n = 1; n <= RUNS; n += 1) {
      if (runComplete(priorRun(approach.results, item.id, n))) {
        console.log(`read ${item.id} run ${n}: already stored`);
        continue;
      }
      const call = await readCall(item.lines);
      const scored = scoreRun(item, call.pairs, call.status);
      const run = { n, ...call, ...scored, kept: call.pairs };
      row.runs = row.runs.filter((existing) => existing.n !== n).concat(run);
      refreshDerived();
      writeDoc();
      console.log(`read ${item.id} run ${n}: ${scored.outcome} pairs ${call.pairs.length} USD ${call.costUsd.toFixed(6)} ${call.ms}ms route ${doc.routeUsd.toFixed(6)}`);
    }
  }
  approach.pass = approachPass(approach.results);
  approach.model = READING_MODEL;
}

function freshDoc(startedAt, estimate) {
  return {
    spec: "B720",
    startedAt,
    endedAt: "",
    stopped: "",
    capUsd: CAP,
    proposeModel: PROPOSE_MODEL,
    readingModel: READING_MODEL,
    readingModelSource: "lib/qc/reading-review.mjs READING_MODEL, same snapshot as STAGE_MODELS constructive-feedback",
    temperature: 0,
    opusTemperature: 0,
    opusTemperatureNote: "",
    runsPerText: RUNS,
    instructionName: "B719 round 2",
    instruction: INSTRUCTION,
    verifyQuestion: VERIFY_QUESTION,
    estimate,
    baselineUsd: 0,
    find: { model: PROPOSE_MODEL, results: [] },
    approaches: {
      B1: { model: PROPOSE_MODEL, verifier: PROPOSE_MODEL, pass: false, results: [] },
      B2: { model: READING_MODEL, verifier: READING_MODEL, pass: false, results: [] },
      A: { model: READING_MODEL, pass: false, results: [] },
    },
    routeUsd: 0,
    listUsd: 0,
  };
}

async function main() {
  const estimateOnly = process.argv.includes("--estimate-only");
  if (!hasProviderApiKey("openai")) throw new Error("b720: OPENAI_API_KEY is missing");
  if (!hasProviderApiKey("anthropic")) throw new Error("b720: ANTHROPIC_API_KEY is missing");
  const proposePin = STAGE_MODELS["document-level-review"]?.model;
  if (proposePin !== PROPOSE_MODEL) {
    throw new Error(`b720: document-level model pin is ${proposePin || "missing"}`);
  }

  const texts = loadTexts();
  const prepared = texts.map((item) => {
    const lines = draftLines(item.text);
    if (lines.length < 2) throw new Error(`b720: ${item.id} has fewer than two lines`);
    return { ...item, lines, user: userPayload(lines) };
  });
  const calloway = prepared.find((item) => item.id === "calloway-consistency");
  if (!calloway || calloway.lines.length !== 8 || !calloway.lines[0].text.includes("12%")) {
    throw new Error("b720: Calloway did not split into the headline plus seven sentences");
  }

  const estimate = buildEstimates(prepared);
  console.log(`estimate B1 USD ${estimate.b1Usd.toFixed(6)} B2 USD ${estimate.b2Usd.toFixed(6)} A USD ${estimate.aUsd.toFixed(6)} route USD ${estimate.routeUsd.toFixed(6)} cap USD ${CAP.toFixed(2)}`);
  console.log(`reading model ${READING_MODEL}`);
  if (estimateOnly) return;
  if (estimate.b1Usd > CAP) {
    console.error("b720: B1 estimate is over the cap. No call was started.");
    process.exitCode = 2;
    return;
  }

  const startedAt = new Date().toISOString();
  const prior = loadPrior();
  if (prior && prior.spec === "B720" && prior.instruction === INSTRUCTION && Array.isArray(prior.find?.results)) {
    doc = prior;
    doc.estimate = estimate;
    doc.startedAt = doc.startedAt || startedAt;
    doc.baselineUsd = money(sumRecords(doc).costUsd);
    console.log(`resume route USD ${doc.baselineUsd.toFixed(6)}`);
  } else {
    doc = freshDoc(startedAt, estimate);
  }
  doc.capUsd = CAP;
  doc.readingModel = READING_MODEL;

  setSpendListener((spent, next) => {
    const step = Number(next) || 0;
    if (step <= 0) return;
    const total = (Number(doc.baselineUsd) || 0) + (Number(spent?.costUsd) || 0) + step;
    if (total > CAP) throw capError(total, step);
  });

  writeDoc();

  const onlyC = process.argv.includes("--only-c");
  if (onlyC) {
    if (!doc.find?.results?.length) throw new Error("b720: design C needs the stored proposals");
    opusTemperature = null;
    doc.opusTemperature = null;
    if (!doc.approaches.C) {
      doc.approaches.C = {
        model: READING_MODEL,
        verifier: READING_MODEL,
        question: VERIFY_QUESTION_C,
        note: "Same gpt-4o proposals as B. The verifier names the subject, period, and aspect each line itself states, and a cause that leaves both lines on that subject does not make both true. Temperature is omitted because claude-opus-4-7 rejects it.",
        pass: false,
        results: [],
      };
    }
    const pairCount = prepared.reduce((sum, item) => {
      const row = doc.find.results.find((entry) => entry.id === item.id);
      return sum + (row?.runs || []).reduce((inner, run) => inner + (run.pairs?.length || 0), 0);
    }, 0);
    const cNeed = money(pairCount * estimateUsd(READ_RATE, VERIFY_QUESTION_C.length + 2500, 400));
    console.log(`C pairs ${pairCount} cushion USD ${cNeed.toFixed(6)} already USD ${(doc.baselineUsd || 0).toFixed(6)}`);
    if ((Number(doc.baselineUsd) || 0) + cNeed > CAP) {
      console.error("b720: design C estimate would cross the cap. No C call was started.");
      process.exitCode = 2;
      return;
    }
    doc.designCStartedAt = doc.designCStartedAt || new Date().toISOString();
    try {
      await runVerify(prepared, "C", READING_MODEL, VERIFY_QUESTION_C);
    } catch (err) {
      if (err?.code === "B720_CAP") {
        stopped = "cap";
        console.error(err.message);
      } else {
        stopped = stopped || "error";
        doc.error = err?.message || String(err);
        console.error(err?.stack || err?.message || String(err));
        process.exitCode = 1;
      }
    }
    refreshDerived();
    doc.stopped = stopped;
    doc.designCEndedAt = new Date().toISOString();
    doc.guardThisProcess = {
      calls: getGuardSpend().calls,
      costUsd: money(getGuardSpend().costUsd),
      inputTokens: getGuardSpend().inputTokens,
      outputTokens: getGuardSpend().outputTokens,
      cachedInputTokens: getGuardSpend().cachedInputTokens,
      unpricedCalls: getGuardSpend().unpricedCalls,
    };
    writeDoc();
    console.log(`C pass ${doc.approaches.C.pass} route USD ${doc.routeUsd.toFixed(6)} list USD ${doc.listUsd.toFixed(6)}`);
    if (stopped || doc.approaches.C.pass !== true) process.exitCode = stopped ? 2 : 1;
    return;
  }

  if (process.argv.includes("--only-d")) {
    if (!doc.find?.results?.length) throw new Error("b720: design D needs the stored proposals");
    opusTemperature = null;
    doc.opusTemperature = null;
    if (!doc.approaches.D) {
      doc.approaches.D = {
        model: READING_MODEL,
        verifier: READING_MODEL,
        question: VERIFY_QUESTION_D,
        note: "Same gpt-4o proposals as B. The judgement stays on an aspect the line itself names. A pronoun that points at the period does not cancel that aspect. The last line is only true or false. Temperature is omitted because claude-opus-4-7 rejects it.",
        pass: false,
        results: [],
      };
    }
    const pairCount = prepared.reduce((sum, item) => {
      const row = doc.find.results.find((entry) => entry.id === item.id);
      return sum + (row?.runs || []).reduce((inner, run) => inner + (run.pairs?.length || 0), 0);
    }, 0);
    const dNeed = money(pairCount * estimateUsd(READ_RATE, VERIFY_QUESTION_D.length + 2500, 400));
    console.log(`D pairs ${pairCount} cushion USD ${dNeed.toFixed(6)} already USD ${(doc.baselineUsd || 0).toFixed(6)}`);
    if ((Number(doc.baselineUsd) || 0) + dNeed > CAP) {
      console.error("b720: design D estimate would cross the cap. No D call was started.");
      process.exitCode = 2;
      return;
    }
    doc.designDStartedAt = doc.designDStartedAt || new Date().toISOString();
    try {
      await runVerify(prepared, "D", READING_MODEL, VERIFY_QUESTION_D, "last");
    } catch (err) {
      if (err?.code === "B720_CAP") {
        stopped = "cap";
        console.error(err.message);
      } else {
        stopped = stopped || "error";
        doc.error = err?.message || String(err);
        console.error(err?.stack || err?.message || String(err));
        process.exitCode = 1;
      }
    }
    refreshDerived();
    doc.stopped = stopped;
    doc.designDEndedAt = new Date().toISOString();
    doc.guardThisProcess = {
      calls: getGuardSpend().calls,
      costUsd: money(getGuardSpend().costUsd),
      inputTokens: getGuardSpend().inputTokens,
      outputTokens: getGuardSpend().outputTokens,
      cachedInputTokens: getGuardSpend().cachedInputTokens,
      unpricedCalls: getGuardSpend().unpricedCalls,
    };
    writeDoc();
    console.log(`D pass ${doc.approaches.D.pass} route USD ${doc.routeUsd.toFixed(6)} list USD ${doc.listUsd.toFixed(6)}`);
    if (stopped || doc.approaches.D.pass !== true) process.exitCode = stopped ? 2 : 1;
    return;
  }

  try {
    await runProposals(prepared);
    await runVerify(prepared, "B1", PROPOSE_MODEL);
    const b2Upper = estimateUsd(READ_RATE, 2500, VERIFY_OUTPUT_TOKENS);
    const b2Calls = prepared.reduce((sum, item) => {
      const row = doc.find.results.find((entry) => entry.id === item.id);
      return sum + (row?.runs || []).reduce((inner, run) => inner + (run.pairs?.length || 0), 0);
    }, 0);
    const b2Need = money(b2Calls * b2Upper);
    console.log(`B1 pass ${doc.approaches.B1.pass}. B2 calls ${b2Calls} cushion USD ${b2Need.toFixed(6)} route ${doc.routeUsd.toFixed(6)}`);
    if (projected(b2Need) > CAP) {
      stopped = stopped || "cap_before_b2";
      console.error("b720: B2 estimate would cross the cap. B2 was not started.");
    } else {
      await runVerify(prepared, "B2", READING_MODEL);
    }
    const aNeed = estimate.aUsd;
    console.log(`B2 pass ${doc.approaches.B2.pass}. A cushion USD ${aNeed.toFixed(6)} route ${doc.routeUsd.toFixed(6)}`);
    if (stopped.startsWith("cap")) {
      console.error("b720: A was not started because an earlier stop is in force.");
    } else if (projected(aNeed) > CAP) {
      stopped = "cap_before_a";
      console.error("b720: A estimate would cross the cap. A was not started.");
    } else {
      await runRead(prepared);
    }
  } catch (err) {
    if (err?.code === "B720_CAP") {
      stopped = "cap";
      console.error(err.message);
    } else {
      stopped = stopped || "error";
      doc.error = err?.message || String(err);
      console.error(err?.stack || err?.message || String(err));
      process.exitCode = 1;
    }
  }

  refreshDerived();
  doc.stopped = stopped;
  doc.endedAt = new Date().toISOString();
  doc.opusTemperature = opusTemperature;
  doc.guard = {
    calls: getGuardSpend().calls,
    costUsd: money(getGuardSpend().costUsd),
    inputTokens: getGuardSpend().inputTokens,
    outputTokens: getGuardSpend().outputTokens,
    cachedInputTokens: getGuardSpend().cachedInputTokens,
    unpricedCalls: getGuardSpend().unpricedCalls,
  };
  writeDoc();
  const failed = ["B1", "B2", "A"].filter((name) => doc.approaches[name].pass !== true);
  console.log(`route USD ${doc.routeUsd.toFixed(6)} list USD ${doc.listUsd.toFixed(6)} pass ${["B1", "B2", "A"].filter((name) => doc.approaches[name].pass).join(", ") || "none"} fail ${failed.join(", ") || "none"}`);
  if (stopped || failed.length) process.exitCode = stopped === "cap" || stopped.startsWith("cap") ? 2 : 1;
}

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exitCode = 1;
});
