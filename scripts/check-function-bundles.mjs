/**
 * B645b. Build the backend the way Vercel does, then check each function
 * from a copy that cannot see this repo.
 *
 * The copy is a fresh directory under os.tmpdir(), outside the repo.
 * Symlinks are followed so the copy holds the files deploy would ship.
 * Imports run with NODE_PATH unset. A module that resolves to a path
 * outside that copy is missing. That is the walk from
 * .vercel/output/functions up into the repo node_modules, which hid the
 * missing @napi-rs/canvas package in B645.
 *
 * pdfjs-dist is imported in that copy on every function that carries it.
 * The local build has the macOS canvas binary. The Linux binary is not
 * installed here. vercel.json must still name @napi-rs so the platform
 * package npm ci installs on Vercel is packaged.
 *
 * Tesseract is not probed. officeparser imports it only while creating an
 * OCR worker. Extract sets ocr off, and terminateOcr does not import it.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FUNC_ROOT = path.join(ROOT, ".vercel/output/functions");

const NAPI_LINUX_FILE = "node_modules/@napi-rs/canvas-linux-x64-gnu/package.json";

const LLM = new Set([
  "account",
  "adapt",
  "analyse-statements",
  "constructive-feedback",
  "generate",
  "health",
  "query",
  "query-sources",
  "recheck-statements",
  "revise-actions",
  "revise-actions-apply",
  "rewrite",
  "suggest-revision",
  "suggest-roles",
  "summarize-rewrite-label",
  "summarize-source",
  "summarize-source-usage",
  "synthesize-review",
]);

const EXTRACT = new Set([
  "adapt",
  "analyse-statements",
  "extract-draft-text",
  "generate",
  "health",
  "review-state",
  "revise-actions",
  "revise-actions-apply",
  "rewrite",
  "source-relevance",
  "summarize-source",
]);

const JSDOM = new Set([
  ...EXTRACT,
  "fetch-url",
]);

const PROMPTS = new Set([
  "analyse-statements",
  "constructive-feedback",
  "health",
  "recheck-statements",
  "revise-actions",
  "revise-actions-apply",
]);

const PROMPT_FILES = [
  "lib/qc/pipeline-v4/prompts/stage1b_v1.md",
  "lib/qc/pipeline-v4/prompts/stage2_v4.md",
  "lib/qc/pipeline-v4/prompts/stage2_v4_span_elicit.md",
  "lib/qc/pipeline-v4/prompts/stage2_v4_multipassage.md",
  "lib/qc/pipeline-v4/prompts/stage5_v2.md",
];

const EXAMPLE_FILES = [
  "lib/examples/saved/ostara-quarterly-check.json",
  "lib/examples/saved/harbourline-investor-letter.json",
  "lib/examples/saved/lumio-press-release.json",
  "lib/examples/saved/northwharf-update.json",
];

export function formatBundlesOk(count, totalBytes) {
  const mb = totalBytes / (1024 * 1024);
  return `BUNDLES OK ${count} functions ${mb.toFixed(1)} MB`;
}

export function parseBundlesLine(line) {
  const text = String(line || "").trim();
  const ok = text.match(/^BUNDLES OK (\d+) functions (\d+(?:\.\d+)?) MB$/);
  if (ok) return { ok: true, functions: Number(ok[1]), totalMb: Number(ok[2]) };
  const bad = text.match(/^BUNDLES NOT OK (\S+) (.+)$/);
  if (bad) return { ok: false, func: bad[1], missing: bad[2] };
  return null;
}

export function routeCarriesPdfjs(routeId) {
  return EXTRACT.has(routeId);
}

export function outsideCopyMissing(resolvedPath, copyRoot) {
  let real;
  let root;
  try {
    real = realpathSync(resolvedPath);
    root = realpathSync(copyRoot);
  } catch {
    return `resolves outside the function copy: ${resolvedPath}`;
  }
  if (real === root || real.startsWith(root + path.sep)) return null;
  return `resolves outside the function copy: ${real}`;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function functionKeyMatches(key, routeFile) {
  if (key === routeFile) return true;
  const body = String(key).split("*").map(escapeRegExp).join("[^/]*");
  return new RegExp(`^${body}$`).test(routeFile);
}

export function firstIncludeFiles(functions, routeFile) {
  for (const [key, fn] of Object.entries(functions || {})) {
    if (functionKeyMatches(key, routeFile)) return String(fn?.includeFiles || "");
  }
  return "";
}

export function expandBraces(pattern) {
  const match = String(pattern).match(/\{([^{}]*)\}/);
  if (!match) return [String(pattern)];
  const out = [];
  for (const part of match[1].split(",")) {
    const next = pattern.slice(0, match.index) + part + pattern.slice(match.index + match[0].length);
    out.push(...expandBraces(next));
  }
  return out;
}

function globToRegExp(pattern) {
  let out = "^";
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern.startsWith("**", i)) {
      out += ".*";
      i += 1;
      continue;
    }
    const ch = pattern[i];
    if (ch === "*") out += "[^/]*";
    else if ("\\.+^${}()|[]".includes(ch)) out += `\\${ch}`;
    else out += ch;
  }
  return new RegExp(`${out}$`);
}

export function includeCovers(includeFiles, relPath) {
  return expandBraces(includeFiles).some((pattern) => globToRegExp(pattern).test(relPath));
}

export function probesFor(routeId) {
  const probes = [
    { type: "import", spec: "@clerk/backend" },
    { type: "file", rel: "VERSION" },
  ];
  if (LLM.has(routeId)) {
    probes.push(
      { type: "import", spec: "openai" },
      { type: "import", spec: "@anthropic-ai/sdk" },
      { type: "import", spec: "formdata-node/file-from-path" },
      { type: "file", rel: "node_modules/node-fetch/node_modules/tr46/lib/mappingTable.json" },
    );
  }
  if (EXTRACT.has(routeId)) {
    probes.push(
      { type: "import", spec: "officeparser" },
      { type: "import", spec: "xlsx" },
      { type: "import", spec: "file-type" },
      { type: "import", spec: "pdfjs-dist/legacy/build/pdf.mjs" },
      { type: "import", spec: "@napi-rs/canvas" },
      { type: "file", rel: "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs" },
    );
  }
  if (JSDOM.has(routeId)) {
    probes.push(
      { type: "file", rel: "node_modules/mime-db/db.json" },
      { type: "file", rel: "node_modules/whatwg-encoding/lib/supported-names.json" },
      { type: "file", rel: "node_modules/tr46/lib/mappingTable.json" },
    );
  }
  if (routeId === "export") {
    probes.push(
      { type: "file", rel: "node_modules/pdfkit/js/data/Helvetica.afm" },
      { type: "file", rel: "node_modules/pdfkit/js/data/sRGB_IEC61966_2_1.icc" },
    );
  }
  if (PROMPTS.has(routeId)) {
    for (const rel of PROMPT_FILES) probes.push({ type: "file", rel });
  }
  if (routeId === "example-review") {
    for (const rel of EXAMPLE_FILES) probes.push({ type: "file", rel });
  }
  if (routeId === "health") {
    probes.push(
      { type: "file", rel: "db/migrations/001_review_state.sql" },
      { type: "file", rel: "db/migrations/017_spend_review_index.sql" },
    );
  }
  return probes;
}

function routeIdFromFunc(relFunc) {
  return relFunc.replace(/^api\//, "").replace(/\.func$/, "");
}

function routeFileFromFunc(relFunc) {
  return relFunc.replace(/\.func$/, ".js");
}

function listFuncs(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (name.endsWith(".func")) acc.push(abs);
    else {
      try {
        if (lstatSync(abs).isDirectory()) listFuncs(abs, acc);
      } catch {
        /* skip */
      }
    }
  }
  return acc;
}

function walkFiles(dir, base, out) {
  for (const name of readdirSync(dir)) {
    if (base === "" && name === ".vc-config.json") continue;
    const abs = path.join(dir, name);
    const rel = base ? path.join(base, name) : name;
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue;
    }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) walkFiles(abs, rel, out);
    else if (st.isFile()) out.push({ rel, bytes: st.size });
  }
}

function measure(funcDir) {
  const cfg = JSON.parse(readFileSync(path.join(funcDir, ".vc-config.json"), "utf8"));
  const map = cfg.filePathMap || {};
  const disk = [];
  walkFiles(funcDir, "", disk);
  const have = new Set(disk.map((row) => row.rel));
  let bytes = 0;
  let files = 0;
  for (const row of disk) {
    bytes += row.bytes;
    files += 1;
  }
  for (const rel of Object.keys(map)) {
    if (have.has(rel)) continue;
    const src = path.join(ROOT, rel);
    if (!existsSync(src)) continue;
    let st;
    try {
      st = lstatSync(src);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    bytes += st.size;
    files += 1;
  }
  return { bytes, files };
}

function sourceInRepo(rel) {
  const src = path.resolve(ROOT, rel);
  const root = path.resolve(ROOT);
  if (src !== root && !src.startsWith(root + path.sep)) return null;
  if (!existsSync(src)) return null;
  return src;
}

function materialize(funcDir) {
  const tmpRoot = realpathSync(os.tmpdir());
  const repoRoot = realpathSync(ROOT);
  if (tmpRoot === repoRoot || tmpRoot.startsWith(repoRoot + path.sep)) {
    throw new Error("os.tmpdir() is inside the repo, so the bundle copy could see it");
  }
  const destRoot = mkdtempSync(path.join(tmpRoot, "ce-bundle-"));
  const dest = path.join(destRoot, path.basename(funcDir));
  cpSync(funcDir, dest, { recursive: true, dereference: true });
  const cfg = JSON.parse(readFileSync(path.join(funcDir, ".vc-config.json"), "utf8"));
  for (const rel of Object.keys(cfg.filePathMap || {})) {
    const target = path.join(dest, rel);
    if (existsSync(target)) continue;
    const src = sourceInRepo(rel);
    if (!src) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(src, target, { recursive: true, dereference: true });
  }
  return { destRoot, dest };
}

function loadFunction(funcDir, probes) {
  const runner = [
    "import { registerHooks, isBuiltin } from 'node:module';",
    "import { existsSync, readFileSync, realpathSync } from 'node:fs';",
    "import path from 'node:path';",
    "import { pathToFileURL, fileURLToPath } from 'node:url';",
    "const { outsideCopyMissing } = await import(process.env.CHECK_SCRIPT_URL);",
    "const dir = realpathSync(process.cwd());",
    "const probes = JSON.parse(process.env.BUNDLE_PROBES);",
    "registerHooks({",
    "  resolve(specifier, context, nextResolve) {",
    "    if (specifier.startsWith('node:') || isBuiltin(specifier)) return nextResolve(specifier, context);",
    "    const result = nextResolve(specifier, context);",
    "    const url = result && result.url;",
    "    if (!url || !url.startsWith('file:')) return result;",
    "    const reason = outsideCopyMissing(fileURLToPath(url), dir);",
    "    if (reason) throw new Error(specifier + ' ' + reason);",
    "    return result;",
    "  },",
    "});",
    "const cfg = JSON.parse(readFileSync(path.join(dir, '.vc-config.json'), 'utf8'));",
    "const missing = [];",
    "try {",
    "  await import(pathToFileURL(path.join(dir, cfg.handler)).href);",
    "} catch (err) {",
    "  missing.push(String(err && (err.message || err)).split('\\n')[0]);",
    "}",
    "for (const probe of probes) {",
    "  if (probe.type === 'file') {",
    "    const abs = path.join(dir, probe.rel);",
    "    if (!existsSync(abs)) missing.push(probe.rel);",
    "    else {",
    "      const reason = outsideCopyMissing(abs, dir);",
    "      if (reason) missing.push(probe.rel + ' ' + reason);",
    "    }",
    "  } else {",
    "    try { await import(probe.spec); }",
    "    catch (err) { missing.push(probe.spec + ' ' + String(err && (err.message || err)).split('\\n')[0]); }",
    "  }",
    "}",
    "if (missing.length) {",
    "  console.log('MISSING ' + JSON.stringify(missing));",
    "  process.exit(2);",
    "}",
    "console.log('OK');",
  ].join("\n");
  return spawnSync(process.execPath, ["--input-type=module", "-e", runner], {
    cwd: funcDir,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH || "",
      HOME: process.env.HOME || "/tmp",
      BUNDLE_PROBES: JSON.stringify(probes),
      CHECK_SCRIPT_URL: pathToFileURL(fileURLToPath(import.meta.url)).href,
    },
    timeout: 120000,
  });
}

function loginRejected(text) {
  return /vercel login|not authenticated|No existing credentials|please log in|Error: No token/i.test(text);
}

function runBuild() {
  const res = spawnSync("npx", ["vercel", "build", "--yes"], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, CI: "1", VERCEL_TELEMETRY_DISABLED: "1" },
    maxBuffer: 64 * 1024 * 1024,
  });
  const text = `${res.stdout || ""}${res.stderr || ""}`;
  if (text) process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);
  if (loginRejected(text)) {
    process.stdout.write("Ben: run `npx vercel login` in the backend folder, then tell me to continue.\n");
    process.exit(1);
  }
  if (res.status !== 0) {
    process.stdout.write("BUNDLES NOT OK build vercel build failed\n");
    process.exit(1);
  }
}

function readFunctionsConfig() {
  const vercel = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  return vercel.functions || {};
}

function main() {
  const existing = process.argv.includes("--existing");
  if (!existing) runBuild();
  const funcs = listFuncs(FUNC_ROOT).sort();
  if (funcs.length === 0) {
    process.stdout.write("BUNDLES NOT OK build no functions\n");
    process.exit(1);
  }
  const functions = readFunctionsConfig();
  let total = 0;
  const failures = [];
  for (const funcDir of funcs) {
    const relFunc = path.relative(FUNC_ROOT, funcDir);
    const size = measure(funcDir);
    total += size.bytes;
    const mb = size.bytes / (1024 * 1024);
    process.stdout.write(`${relFunc}  ${mb.toFixed(2)} MB  ${size.files} files\n`);
    const routeId = routeIdFromFunc(relFunc);
    const routeFile = routeFileFromFunc(relFunc);
    if (routeCarriesPdfjs(routeId)) {
      const include = firstIncludeFiles(functions, routeFile);
      if (!includeCovers(include, NAPI_LINUX_FILE)) {
        failures.push({ relFunc, missing: `include does not cover ${NAPI_LINUX_FILE}` });
      }
    }
    let copy = null;
    try {
      copy = materialize(funcDir);
      const loaded = loadFunction(copy.dest, probesFor(routeId));
      const out = `${loaded.stdout || ""}${loaded.stderr || ""}`;
      if (loaded.status === 0 && out.includes("OK")) continue;
      let missing = "import failed";
      const tagged = out.split("\n").find((line) => line.startsWith("MISSING "));
      if (tagged) {
        try {
          missing = JSON.parse(tagged.slice("MISSING ".length)).join("; ");
        } catch {
          missing = tagged.slice("MISSING ".length);
        }
      } else if (out.trim()) {
        missing = out.trim().split("\n").find((line) => line.trim()) || missing;
      }
      failures.push({ relFunc, missing });
    } finally {
      if (copy) rmSync(copy.destRoot, { recursive: true, force: true });
    }
  }
  if (failures.length) {
    for (const row of failures) {
      process.stdout.write(`BUNDLES NOT OK ${row.relFunc} ${row.missing}\n`);
    }
    process.exit(1);
  }
  process.stdout.write(`${formatBundlesOk(funcs.length, total)}\n`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
