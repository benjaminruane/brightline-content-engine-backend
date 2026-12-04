/**
 * B645. Build the backend the way Vercel does, then check each function
 * carries the files it will actually load.
 *
 * Size is the traced files in the .func directory plus includeFiles listed
 * in .vc-config.json filePathMap (those are copied in at deploy, not during
 * the local build). The import check symlinks the map into the folder first,
 * which is the same join deploy performs.
 *
 * Tesseract is not probed. officeparser imports it only while creating an OCR
 * worker. Extract sets ocr off, and terminateOcr does not import it. No
 * traineddata file is in this repo. Language data would be fetched, and OCR
 * does not run.
 *
 * scripts/diagnostic/sources is not probed. reader-reason returns empty text
 * when that optional file is absent. The LLM disk cache path comes from the
 * environment, not from the repo.
 */
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FUNC_ROOT = path.join(ROOT, ".vercel/output/functions");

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
      { type: "import", spec: "file-type" },
      { type: "import", spec: "pdfjs-dist/legacy/build/pdf.mjs" },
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

function hydrate(funcDir) {
  const cfg = JSON.parse(readFileSync(path.join(funcDir, ".vc-config.json"), "utf8"));
  const map = cfg.filePathMap || {};
  for (const rel of Object.keys(map)) {
    const dest = path.join(funcDir, rel);
    if (existsSync(dest)) continue;
    const src = path.join(ROOT, rel);
    if (!existsSync(src)) continue;
    mkdirSync(path.dirname(dest), { recursive: true });
    try {
      symlinkSync(src, dest);
    } catch (err) {
      if (err && err.code === "EEXIST") continue;
      throw err;
    }
  }
}

function loadFunction(funcDir, probes) {
  const runner = [
    "import { pathToFileURL } from 'node:url';",
    "import path from 'node:path';",
    "import { existsSync, readFileSync } from 'node:fs';",
    "const dir = process.cwd();",
    "const probes = JSON.parse(process.argv[1]);",
    "const cfg = JSON.parse(readFileSync(path.join(dir, '.vc-config.json'), 'utf8'));",
    "const missing = [];",
    "try {",
    "  await import(pathToFileURL(path.join(dir, cfg.handler)).href);",
    "} catch (err) {",
    "  missing.push(String(err && (err.message || err)).split('\\n')[0]);",
    "}",
    "for (const probe of probes) {",
    "  if (probe.type === 'file') {",
    "    if (!existsSync(path.join(dir, probe.rel))) missing.push(probe.rel);",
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
  return spawnSync(process.execPath, ["--input-type=module", "-e", runner, JSON.stringify(probes)], {
    cwd: funcDir,
    encoding: "utf8",
    env: { PATH: process.env.PATH || "", HOME: process.env.HOME || "/tmp" },
    timeout: 60000,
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

function main() {
  const existing = process.argv.includes("--existing");
  if (!existing) runBuild();
  const funcs = listFuncs(FUNC_ROOT).sort();
  if (funcs.length === 0) {
    process.stdout.write("BUNDLES NOT OK build no functions\n");
    process.exit(1);
  }
  let total = 0;
  const failures = [];
  for (const funcDir of funcs) {
    const relFunc = path.relative(FUNC_ROOT, funcDir);
    const size = measure(funcDir);
    total += size.bytes;
    const mb = size.bytes / (1024 * 1024);
    process.stdout.write(`${relFunc}  ${mb.toFixed(2)} MB  ${size.files} files\n`);
    hydrate(funcDir);
    const routeId = routeIdFromFunc(relFunc);
    const loaded = loadFunction(funcDir, probesFor(routeId));
    const out = `${loaded.stdout || ""}${loaded.stderr || ""}`;
    if (loaded.status === 0 && out.includes("OK")) continue;
    let missing = "import failed";
    const tagged = out.match(/MISSING (\[.*\])/);
    if (tagged) {
      try {
        missing = JSON.parse(tagged[1]).join("; ");
      } catch {
        missing = tagged[1];
      }
    } else if (out.trim()) {
      missing = out.trim().split("\n")[0];
    }
    failures.push({ relFunc, missing });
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
