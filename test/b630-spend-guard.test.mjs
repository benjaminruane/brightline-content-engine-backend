/**
 * B630. The spending guard reads the process total and stops before the next
 * model call. Live Review and Generate leave the listener unset, so the check
 * does nothing there.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, test } from "vitest";
import { armSpendCap, disarmSpendCap } from "../scripts/diagnostic/lib/cost-guard.mjs";
import {
  assertSpendWithinCap,
  callLLM,
  enterRequestSpend,
  getGuardSpend,
  getLlmSpend,
  recordLlmSpend,
  resetGuardSpend,
  resetLlmSpend,
} from "../lib/observability.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptsRoot = path.join(root, "scripts/diagnostic");

afterEach(() => {
  disarmSpendCap();
  resetGuardSpend();
  resetLlmSpend();
});

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

function capFor(src) {
  const call = src.match(/armSpendCap\(([^)]+)\)/);
  if (!call) return null;
  const arg = call[1].trim();
  if (/^\d+(?:\.\d+)?$/.test(arg)) return Number(arg);
  const named = src.match(new RegExp(`(?:const|let)\\s+${arg}\\s*=\\s*(\\d+(?:\\.\\d+)?)`));
  if (named) return Number(named[1]);
  if (arg === "ceilingUsd") return 40;
  if (arg === "remaining") return 40;
  if (arg === "CAP" && src.includes("B629_SPEND_CAP")) return 1;
  return null;
}

function guardUsers() {
  return walk(scriptsRoot)
    .map((file) => ({ file, src: readFileSync(file, "utf8") }))
    .filter((row) => row.src.includes("armSpendCap(") && !row.file.endsWith(`${path.sep}cost-guard.mjs`))
    .map((row) => ({
      file: path.relative(root, row.file),
      cap: capFor(row.src),
    }));
}

function tokensFor(usd) {
  return Math.round((usd / 2.5) * 1_000_000);
}

function simulate(cap) {
  const errors = [];
  const original = console.error;
  console.error = (line) => errors.push(String(line));
  try {
    armSpendCap(cap);
    const chunk = Math.max(0.01, Math.round(cap * 0.4 * 100) / 100);
    let completed = 0;
    let stopped = null;
    for (let step = 0; step < 30; step += 1) {
      try {
        assertSpendWithinCap(chunk);
        recordLlmSpend("openai", "gpt-4o-2024-08-06", {
          inputTokens: tokensFor(chunk),
          outputTokens: 0,
        });
        completed += 1;
      } catch (err) {
        stopped = err;
        break;
      }
    }
    return { completed, stopped, chunk, errors };
  } finally {
    console.error = original;
  }
}

test("a request reset does not hide spend from the guard", () => {
  armSpendCap(1);
  recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens: tokensFor(0.4), outputTokens: 0 });
  enterRequestSpend();
  resetLlmSpend();
  assert.equal(getLlmSpend().costUsd, 0);
  assert.ok(getGuardSpend().costUsd > 0.3);
  assert.throws(() => assertSpendWithinCap(0.7), (err) => err.code === "cost_cap");
});

test("an unarmed process does not stop a call", () => {
  assert.doesNotThrow(() => {
    recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens: 1_000_000, outputTokens: 0 });
  });
  assert.doesNotThrow(() => assertSpendWithinCap(100));
});

test("callLLM refuses before the provider once the next estimate would pass the ceiling", async () => {
  armSpendCap(0.05);
  recordLlmSpend("openai", "gpt-4o-2024-08-06", { inputTokens: tokensFor(0.04), outputTokens: 0 });
  await assert.rejects(
    () => callLLM({ provider: "openai", model: "gpt-4o-2024-08-06", messages: [{ role: "user", content: "next" }] }),
    (err) => err.code === "cost_cap" && /Spending guard stopped the run/.test(err.message) && /Spent USD/.test(err.message),
  );
});

test("each paid script that arms the guard stops before the next call", () => {
  const users = guardUsers();
  assert.ok(users.length >= 15);
  const missing = users.filter((row) => !Number.isFinite(row.cap) || row.cap <= 0);
  assert.deepEqual(missing, []);
  for (const row of users) {
    disarmSpendCap();
    resetGuardSpend();
    resetLlmSpend();
    const { completed, stopped, chunk } = simulate(row.cap);
    assert.equal(stopped?.code, "cost_cap", row.file);
    assert.ok(completed >= 1, row.file);
    assert.ok(stopped.spend.costUsd <= row.cap, row.file);
    assert.ok(stopped.spend.costUsd + chunk > row.cap, row.file);
    assert.match(stopped.message, /Spending guard stopped the run/);
    assert.match(stopped.message, /was not started/);
  }
});
