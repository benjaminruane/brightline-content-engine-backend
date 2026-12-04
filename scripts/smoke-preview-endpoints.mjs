/**
 * B645b. Hit the preview with no sign-in and no body.
 *
 * OPTIONS is answered by applyCors before the handler, so it cannot reach a
 * model. Health is GET and does not call a model. The retention cron is GET
 * and returns 401 before it talks to Langfuse when there is no cron secret.
 * Preview AUTH_MODE is on, so a request that did get past OPTIONS would still
 * stop at requireAccount with 401 before any model call. No route is skipped.
 *
 * While waiting for health to show this commit, a 5xx or a
 * FUNCTION_INVOCATION_FAILED body fails at once. The ten minute wait is only
 * for a healthy reply that still names an older commit.
 */
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_BASE = "https://brightline-content-engine-backend-git-main-brightline-5c69b471.vercel.app";
const WAIT_MS = 10 * 60 * 1000;
const POLL_MS = 5000;
export const HEALTH_BODY_LIMIT = 300;

export const PASS_STATUSES = new Set([200, 204, 400, 401, 403, 404, 405, 413]);

export function classifyStatus(status, body = "") {
  const text = typeof body === "string" ? body : JSON.stringify(body ?? "");
  if (text.includes("FUNCTION_INVOCATION_FAILED")) return "fail";
  if (!PASS_STATUSES.has(Number(status))) return "fail";
  return "pass";
}

export function decideHealthPoll({ status, text, commit, want }) {
  const body = typeof text === "string" ? text : "";
  const invocationFailed = body.includes("FUNCTION_INVOCATION_FAILED");
  const serverError = Number(status) >= 500 && Number(status) <= 599;
  if (invocationFailed || serverError) {
    return {
      action: "fail",
      line: `SMOKE NOT OK /api/health ${status}`,
      body: body.slice(0, HEALTH_BODY_LIMIT),
    };
  }
  if (commit && want && commit === want) return { action: "ready", line: "", body: "" };
  return { action: "wait", line: "", body: "" };
}

export function methodFor(rel) {
  if (rel === "health.js") return "GET";
  if (rel === "cron/langfuse-retention.js") return "GET";
  return "OPTIONS";
}

export function listSmokeRoutes(root = ROOT) {
  const routes = [];
  const apiDir = path.join(root, "api");
  for (const name of readdirSync(apiDir)) {
    if (name.startsWith("_")) continue;
    if (name.endsWith(".js")) routes.push(routeFromRel(name));
    if (name === "cron") {
      for (const sub of readdirSync(path.join(apiDir, "cron"))) {
        if (sub.endsWith(".js") && !sub.startsWith("_")) routes.push(routeFromRel(`cron/${sub}`));
      }
    }
  }
  routes.sort((a, b) => a.path.localeCompare(b.path));
  return routes;
}

function routeFromRel(rel) {
  const id = rel.replace(/\.js$/, "");
  return { file: `api/${rel}`, path: `/api/${id}`, method: methodFor(rel) };
}

function localSha() {
  const res = spawnSync("git", ["rev-parse", "--short=7", "HEAD"], { cwd: ROOT, encoding: "utf8" });
  if (res.status !== 0) return "";
  return String(res.stdout || "").trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readHealth(base) {
  const res = await fetch(`${base}/api/health`, { method: "GET" });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, text, commit: body?.build?.commit || "" };
}

function writeHealthFailure(decision) {
  process.stdout.write(`${decision.line}\n`);
  if (decision.body) process.stdout.write(`${decision.body}\n`);
}

async function waitForCommit(base, sha) {
  const deadline = Date.now() + WAIT_MS;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const health = await readHealth(base);
      const decision = decideHealthPoll({
        status: health.status,
        text: health.text,
        commit: health.commit,
        want: sha,
      });
      if (decision.action === "fail") {
        writeHealthFailure(decision);
        process.exit(1);
      }
      if (decision.action === "ready") return health;
      last = health.commit || `status ${health.status}`;
      process.stdout.write(`health commit ${health.commit || "(none)"} waiting for ${sha}\n`);
    } catch (err) {
      last = err instanceof Error ? err.message : "health unread";
      process.stdout.write(`health read failed ${last}\n`);
    }
    await sleep(POLL_MS);
  }
  return { status: 0, text: last, commit: "" };
}

async function main() {
  const base = (process.argv[2] || process.env.SMOKE_PREVIEW_BASE || DEFAULT_BASE).replace(/\/$/, "");
  const sha = localSha();
  if (!sha) {
    process.stdout.write("SMOKE NOT OK /api/health no local sha\n");
    process.exit(1);
  }
  const health = await waitForCommit(base, sha);
  if (health.commit !== sha) {
    process.stdout.write(`SMOKE NOT OK /api/health ${health.commit || health.status || "timeout"}\n`);
    process.exit(1);
  }
  const routes = listSmokeRoutes(ROOT);
  for (const route of routes) {
    let status = 0;
    let text = "";
    try {
      const res = await fetch(`${base}${route.path}`, { method: route.method });
      status = res.status;
      text = await res.text();
    } catch (err) {
      process.stdout.write(`SMOKE NOT OK ${route.path} ${err instanceof Error ? err.message : "fetch failed"}\n`);
      process.exit(1);
    }
    if (classifyStatus(status, text) !== "pass") {
      process.stdout.write(`SMOKE NOT OK ${route.path} ${status}\n`);
      process.exit(1);
    }
  }
  process.stdout.write(`SMOKE OK ${routes.length} routes\n`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    process.stdout.write(`SMOKE NOT OK /api/health ${err instanceof Error ? err.message : "failed"}\n`);
    process.exit(1);
  });
}
