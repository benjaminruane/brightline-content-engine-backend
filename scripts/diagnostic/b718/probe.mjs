/**
 * B718. Consistency call only. No product change.
 * gpt-4o-2024-08-06, temperature 0, two runs per text.
 * Estimate first. Stop before a call that would pass USD 0.20.
 *
 *   node scripts/diagnostic/b718/probe.mjs
 *   node scripts/diagnostic/b718/probe.mjs --round 2
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });
process.env.QC_LLM_CACHE = "0";

const { sentenceList } = await import("../../../lib/text/sentences.mjs");
const {
  CONSISTENCY_INSTRUCTION,
  CONSISTENCY_MODEL_KEY,
  bindConsistencyPairs,
  consistencyLines,
} = await import("../../../lib/qc/consistency.mjs");
const { STAGE_MODELS } = await import("../../../lib/qc/model-config.mjs");
const {
  callLLM,
  calculateLlmCostUsd,
  getGuardSpend,
  resetGuardSpend,
} = await import("../../../lib/observability.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FRONT = path.resolve(ROOT, "../brightline-content-engine-frontend/src/modules/examples/content");
const OUT = path.join(__dirname, "probe.json");
const CAP = 0.2;
const RUNS = 2;
const INPUT_PER_M = 2.5;
const OUTPUT_PER_M = 10;
const OUTPUT_TOKENS_ASSUMED = 300;
const MODEL = "gpt-4o-2024-08-06";

const ADDITION_R1 = `Also return a pair when two different lines judge the same thing over the same period in opposite directions, and the text does not explain the difference.

A judgement is a view of how something went. It is not a figure, a count, a name, a date, or a period. Those remain fact pairs.

One line that states both sides is not a pair. Two lines that judge different things are not a pair. A difference the text explains is not a pair. A more cautious line about the same thing is not an opposite.

Set kind to "judgement" on a judgement pair and "fact" on a fact pair. Leave sourceSupports as an empty string on a judgement pair.`;

const ADDITION_R2 = `Also return a pair when two different lines judge the same thing over the same period in opposite directions, and no line explains why the two views differ.

A judgement is a view of how something went. It is not a figure, a count, a name, a date, or a period. Those remain fact pairs.

One line that states both sides is not a pair. Two lines that judge different things are not a pair. A more cautious line about the same thing is not an opposite.

A reason for only one of the views does not explain the difference. Read the other lines. If any line says why the two views are not the same judgement, do not return the pair. That reason may sit in either line or in a line between them.

Two figures that measure different things are not a pair. A total and one part of that total are different things, and both can be true.

Set kind to "judgement" on a judgement pair and "fact" on a fact pair. Leave sourceSupports as an empty string on a judgement pair.`;

function roundArg(argv) {
  const hit = argv.find((arg) => arg.startsWith("--round"));
  if (!hit) return 1;
  const value = hit.includes("=") ? hit.split("=")[1] : argv[argv.indexOf(hit) + 1];
  const n = Number(value);
  if (n !== 1 && n !== 2) throw new Error("b718: round must be 1 or 2");
  return n;
}

const ROUND = roundArg(process.argv.slice(2));
const ADDITION = ROUND === 2 ? ADDITION_R2 : ADDITION_R1;

function candidateInstruction(base) {
  const jsonOld = `"note": "This says one version; the other line says the other version.",
      "sourceSupports": ""`;
  const jsonNew = `"note": "This says one version; the other line says the other version.",
      "kind": "fact",
      "sourceSupports": ""`;
  const anchor = "Return JSON only:";
  if (!base.includes(jsonOld) || !base.includes(anchor)) {
    throw new Error("b718: consistency instruction no longer matches the splice points");
  }
  return base.replace(jsonOld, jsonNew).replace(anchor, `${ADDITION}\n\n${anchor}`);
}

const INSTRUCTION = candidateInstruction(CONSISTENCY_INSTRUCTION);

function readText(file) {
  if (!existsSync(file)) throw new Error(`b718: missing text ${file}`);
  const text = readFileSync(file, "utf8");
  if (!text.trim()) throw new Error(`b718: empty text ${file}`);
  return text;
}

function draftLines(text) {
  const source = String(text || "").replace(/\r\n/g, "\n");
  const statements = [];
  let searchFrom = 0;
  const chunks = source.split("\n");
  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) {
      searchFrom = Math.min(source.length, searchFrom + chunk.length + 1);
      continue;
    }
    const sentences = sentenceList(trimmed);
    const pieces = sentences.length ? sentences : [trimmed];
    for (const piece of pieces) {
      const at = source.indexOf(piece, searchFrom);
      if (at < 0) throw new Error(`b718: could not place a line in the draft: ${piece.slice(0, 80)}`);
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

function estimateCallUsd(user) {
  const inputTokens = Math.ceil((INSTRUCTION.length + user.length) / 4);
  return (inputTokens * INPUT_PER_M + OUTPUT_TOKENS_ASSUMED * OUTPUT_PER_M) / 1_000_000;
}

function listUsd(usage) {
  const input = Number(usage?.inputTokens) || 0;
  const output = Number(usage?.outputTokens) || 0;
  return (input * INPUT_PER_M + output * OUTPUT_PER_M) / 1_000_000;
}

function money(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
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

function norm(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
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

function blob(pair) {
  return norm(`${pair.leftQuote} ${pair.rightQuote}`);
}

function hasBoth(pair, a, b) {
  const text = blob(pair);
  return text.includes(a) && text.includes(b);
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

function scoreRun(item, pairs, status) {
  if (status !== "reviewed") {
    return { outcome: "not_reviewed", pass: false, falseClashes: [] };
  }
  const judgement = pairs.filter((pair) => pair.kind === "judgement");
  const facts = pairs.filter((pair) => pair.kind === "fact");
  const other = pairs.filter((pair) => pair.kind !== "judgement" && pair.kind !== "fact");
  if (item.expect === "judgement") {
    const hit = judgement.some((pair) => hasBoth(pair, item.left, item.right));
    const falseClashes = judgement.filter((pair) => !hasBoth(pair, item.left, item.right));
    return { outcome: hit ? "flagged" : "clean", pass: hit && falseClashes.length === 0, falseClashes };
  }
  if (item.expect === "clean") {
    return { outcome: pairs.length ? "flagged" : "clean", pass: pairs.length === 0, falseClashes: pairs };
  }
  const nav = facts.filter((pair) => hasBoth(pair, "12%", "8.4"));
  const names = facts.filter((pair) => hasBoth(pair, "haldor wind", "haldor energy"));
  const figures = facts.filter((pair) => hasBoth(pair, "412", "421"));
  const matched = new Set([...nav, ...names, ...figures]);
  const extra = pairs.filter((pair) => !matched.has(pair));
  const pass = nav.length === 1 && names.length === 1 && figures.length === 1 && extra.length === 0 && judgement.length === 0 && other.length === 0;
  return {
    outcome: pass ? "three fact pairs" : "changed",
    pass,
    falseClashes: extra,
    fact: { nav: nav.length, names: names.length, figures: figures.length },
  };
}

function loadTexts() {
  const fixture = (name) => path.join(__dirname, "fixtures", name);
  const example = (name) => path.join(FRONT, name);
  const clearpoint = JSON.parse(readText(path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json")));
  if (typeof clearpoint.draft !== "string" || !clearpoint.draft.trim()) {
    throw new Error("b718: clean-text draft is missing");
  }
  return [
    { id: "01-strong-difficult", group: "planted", expect: "judgement", left: "strong quarter", right: "difficult quarter", text: readText(fixture("01-strong-difficult.txt")) },
    { id: "02-on-track-behind", group: "planted", expect: "judgement", left: "on track", right: "behind plan", text: readText(fixture("02-on-track-behind.txt")) },
    { id: "03-execution", group: "planted", expect: "judgement", left: "executed well", right: "disappointed", text: readText(fixture("03-execution.txt")) },
    { id: "04-balanced-margins", group: "stay-clean", expect: "clean", text: readText(fixture("04-balanced-margins.txt")) },
    { id: "05-explained-writedown", group: "stay-clean", expect: "clean", text: readText(fixture("05-explained-writedown.txt")) },
    { id: "06-two-investments", group: "stay-clean", expect: "clean", text: readText(fixture("06-two-investments.txt")) },
    { id: "clearpoint-q1-2026", group: "clean-text", expect: "clean", text: clearpoint.draft },
    { id: "ostara-quarterly-check", group: "example", expect: "clean", text: readText(example("ostara-draft.txt")) },
    { id: "harbourline-investor-letter", group: "example", expect: "clean", text: readText(example("harbourline-draft.txt")) },
    { id: "lumio-press-release", group: "example", expect: "clean", text: readText(example("lumio-draft.txt")) },
    { id: "northwharf-update", group: "example", expect: "clean", text: readText(example("northwharf-draft.txt")) },
    { id: "calloway-consistency", group: "regression", expect: "calloway", text: readText(path.join(ROOT, "scripts/live/fixtures/calloway-consistency/draft.txt")) },
  ];
}

function priorSpend() {
  if (!existsSync(OUT)) return 0;
  try {
    const doc = JSON.parse(readFileSync(OUT, "utf8"));
    return Number(doc?.routeUsd) || 0;
  } catch {
    return 0;
  }
}

async function oneCall(lines) {
  const modelConfig = STAGE_MODELS[CONSISTENCY_MODEL_KEY];
  if (modelConfig?.model !== MODEL) {
    throw new Error(`b718: model pin is ${modelConfig?.model || "missing"}`);
  }
  const messages = [
    { role: "system", content: INSTRUCTION },
    { role: "user", content: userPayload(lines) },
  ];
  const started = Date.now();
  const completion = await callLLM({
    provider: modelConfig.provider,
    model: modelConfig.model,
    temperature: 0,
    responseFormat: "json",
    messages,
    traceName: "b718-tone-probe",
    spanName: "consistency-review",
    metadata: { stage: "consistency-review" },
  });
  const text = typeof completion?.text === "string" ? completion.text : "";
  const usage = completion?.usage || null;
  const bound = bindConsistencyPairs(text, lines, {});
  const costUsd = usage ? calculateLlmCostUsd(modelConfig.provider, modelConfig.model, usage) : 0;
  if (!usage) throw new Error("b718: the call returned no usage");
  return {
    status: bound.status,
    reason: bound.reason || "",
    ms: Date.now() - started,
    costUsd: money(costUsd),
    listUsd: money(listUsd(usage)),
    inputTokens: Number(usage.inputTokens) || 0,
    outputTokens: Number(usage.outputTokens) || 0,
    cachedInputTokens: Number(usage.cachedInputTokens) || 0,
    pairs: summarise(withKind(bound.pairs, text)),
    dropped: bound.dropped,
    raw: text,
  };
}

function writeDoc(doc) {
  writeFileSync(OUT, `${JSON.stringify(doc, null, 2)}\n`);
}

async function main() {
  if (process.argv.includes("--control")) {
    await runControl();
    return;
  }
  const round = ROUND;
  const texts = loadTexts();
  const prepared = texts.map((item) => {
    const lines = draftLines(item.text);
    if (lines.length < 2) throw new Error(`b718: ${item.id} has fewer than two lines`);
    return { ...item, lines, user: userPayload(lines) };
  });
  const calloway = prepared.find((item) => item.id === "calloway-consistency");
  if (!calloway || calloway.lines.length !== 8 || !calloway.lines[0].text.includes("12%")) {
    throw new Error("b718: Calloway did not split into the headline plus seven sentences");
  }
  const perCall = prepared.map((item) => ({
    id: item.id,
    lines: item.lines.length,
    chars: item.user.length,
    estimateUsd: money(estimateCallUsd(item.user)),
  }));
  const oneRound = perCall.reduce((sum, row) => sum + row.estimateUsd, 0);
  const estimate = money(oneRound * RUNS);
  const already = round === 1 ? 0 : priorSpend();
  const estimateDoc = {
    model: MODEL,
    temperature: 0,
    runsPerText: RUNS,
    texts: prepared.length,
    calls: prepared.length * RUNS,
    outputTokensAssumed: OUTPUT_TOKENS_ASSUMED,
    perCall,
    oneRoundUsd: money(oneRound),
    thisRoundUsd: estimate,
    priorRouteUsd: money(already),
    projectedRouteUsd: money(already + estimate),
    capUsd: CAP,
    basis: "ceil(chars/4) input tokens at USD 2.50 per million, plus 300 output tokens at USD 10 per million, no cache discount, twice per text",
  };
  console.log(`estimate this round USD ${estimate.toFixed(6)} prior USD ${already.toFixed(6)} cap USD ${CAP.toFixed(2)}`);
  if (already + estimate > CAP) {
    const stoppedDoc = {
      spec: "B718",
      round,
      stopped: "estimate_over_cap",
      estimate: estimateDoc,
      instruction: INSTRUCTION,
      routeUsd: money(already),
    };
    const previous = round === 2 && existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : null;
    writeDoc(previous ? { ...previous, round2: stoppedDoc } : stoppedDoc);
    console.error("b718: estimate is over the cap. No call was started.");
    process.exitCode = 2;
    return;
  }

  resetGuardSpend();
  const startedAt = new Date().toISOString();
  const results = [];
  let stopped = "";
  for (const item of prepared) {
    const runs = [];
    for (let n = 1; n <= RUNS; n += 1) {
      const spent = already + (Number(getGuardSpend().costUsd) || 0);
      const next = estimateCallUsd(item.user);
      if (spent + next > CAP) {
        stopped = "cap";
        console.error(`stop before ${item.id} run ${n}: spent USD ${spent.toFixed(6)} next USD ${next.toFixed(6)}`);
        break;
      }
      const call = await oneCall(item.lines);
      const scored = scoreRun(item, call.pairs, call.status);
      runs.push({ n, ...call, ...scored });
      console.log(`${item.id} run ${n}: ${scored.outcome} USD ${call.costUsd.toFixed(6)} ${call.ms}ms`);
    }
    results.push({
      id: item.id,
      group: item.group,
      expect: item.expect,
      lines: item.lines.map((line) => ({ id: line.id, name: line.name, text: line.text })),
      runs,
    });
    if (stopped) break;
  }
  const guard = getGuardSpend();
  const routeUsd = money(already + (Number(guard.costUsd) || 0));
  const doc = {
    spec: "B718",
    model: MODEL,
    temperature: 0,
    round,
    startedAt,
    endedAt: new Date().toISOString(),
    stopped,
    estimate: estimateDoc,
    instruction: INSTRUCTION,
    addition: ADDITION,
    results,
    thisRound: {
      routeUsd: money(guard.costUsd),
      listUsd: money((guard.inputTokens * INPUT_PER_M + guard.outputTokens * OUTPUT_PER_M) / 1_000_000),
      calls: guard.calls,
      inputTokens: guard.inputTokens,
      outputTokens: guard.outputTokens,
      cachedInputTokens: guard.cachedInputTokens,
      unpricedCalls: guard.unpricedCalls,
    },
    routeUsd,
  };
  const previous = round === 2 && existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : null;
  const stored = previous ? { ...previous, round2: doc, routeUsd } : doc;
  writeDoc(stored);
  const failed = results.filter((item) => item.runs.length < RUNS || item.runs.some((run) => !run.pass));
  console.log(`route USD ${routeUsd.toFixed(6)} calls ${guard.calls} failed ${failed.map((item) => item.id).join(", ") || "none"}`);
  if (stopped || failed.length) process.exitCode = 1;
}

async function runControl() {
  const already = priorSpend();
  const texts = loadTexts().filter((item) => item.id === "05-explained-writedown" || item.id === "clearpoint-q1-2026");
  const prepared = texts.map((item) => ({ ...item, lines: draftLines(item.text) }));
  const modelConfig = STAGE_MODELS[CONSISTENCY_MODEL_KEY];
  if (modelConfig?.model !== MODEL) throw new Error(`b718: model pin is ${modelConfig?.model || "missing"}`);
  const estimate = money(prepared.reduce((sum, item) => {
    const inputTokens = Math.ceil((CONSISTENCY_INSTRUCTION.length + userPayload(item.lines).length) / 4);
    return sum + ((inputTokens * INPUT_PER_M + OUTPUT_TOKENS_ASSUMED * OUTPUT_PER_M) / 1_000_000);
  }, 0) * RUNS);
  console.log(`control estimate USD ${estimate.toFixed(6)} prior USD ${already.toFixed(6)}`);
  if (already + estimate > CAP) {
    console.error("b718: control estimate is over the cap. No call was started.");
    process.exitCode = 2;
    return;
  }
  resetGuardSpend();
  const startedAt = new Date().toISOString();
  const results = [];
  for (const item of prepared) {
    const runs = [];
    for (let n = 1; n <= RUNS; n += 1) {
      const messages = [
        { role: "system", content: CONSISTENCY_INSTRUCTION },
        { role: "user", content: userPayload(item.lines) },
      ];
      const started = Date.now();
      const completion = await callLLM({
        provider: modelConfig.provider,
        model: modelConfig.model,
        temperature: 0,
        responseFormat: "json",
        messages,
        traceName: "b718-tone-probe",
        spanName: "consistency-review",
        metadata: { stage: "consistency-review" },
      });
      const text = typeof completion?.text === "string" ? completion.text : "";
      const usage = completion?.usage || null;
      if (!usage) throw new Error("b718: the control call returned no usage");
      const bound = bindConsistencyPairs(text, item.lines, {});
      const pairs = summarise(withKind(bound.pairs, text));
      const costUsd = money(calculateLlmCostUsd(modelConfig.provider, modelConfig.model, usage));
      runs.push({
        n,
        status: bound.status,
        ms: Date.now() - started,
        costUsd,
        pairs,
        dropped: bound.dropped,
        raw: text,
      });
      console.log(`control ${item.id} run ${n}: pairs ${pairs.length} USD ${costUsd.toFixed(6)}`);
    }
    results.push({ id: item.id, runs });
  }
  const guard = getGuardSpend();
  const previous = JSON.parse(readFileSync(OUT, "utf8"));
  const routeUsd = money((Number(previous.routeUsd) || 0) + (Number(guard.costUsd) || 0));
  writeDoc({
    ...previous,
    routeUsd,
    control: {
      instruction: "CONSISTENCY_INSTRUCTION unchanged",
      startedAt,
      endedAt: new Date().toISOString(),
      results,
      thisRound: {
        routeUsd: money(guard.costUsd),
        listUsd: money((guard.inputTokens * INPUT_PER_M + guard.outputTokens * OUTPUT_PER_M) / 1_000_000),
        calls: guard.calls,
        inputTokens: guard.inputTokens,
        outputTokens: guard.outputTokens,
        cachedInputTokens: guard.cachedInputTokens,
        unpricedCalls: guard.unpricedCalls,
      },
    },
  });
  console.log(`route USD ${routeUsd.toFixed(6)}`);
}

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exitCode = 1;
});
