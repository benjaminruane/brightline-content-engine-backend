/**
 * B629. Save one review for each example that has a draft.
 * Estimates about USD 0.37 per 100 draft words. Stops if that is over the ceiling
 * (USD 1.00 unless B629_SPEND_CAP is set). Never runs the long 3i PDF.
 *
 *   node scripts/diagnostic/b629/save-example-reviews.mjs
 *   node scripts/diagnostic/b629/save-example-reviews.mjs harbourline-investor-letter
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnvFiles } from "../lib/env.mjs";

loadLocalEnvFiles({ liveMeasurement: true });
process.env.AUTH_MODE = "off";

const { measuredReviewCostUsd } = await import("../../../lib/qc/review-cost-baseline.mjs");
const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");

const here = path.dirname(fileURLToPath(import.meta.url));
const contentDir = path.resolve(here, "../../../../brightline-content-engine-frontend/src/modules/examples/content");
const outDir = path.resolve(here, "../../../lib/examples/saved");
const CAP = Number(process.env.B629_SPEND_CAP) > 0 ? Number(process.env.B629_SPEND_CAP) : 1;
const FY2025_3I = /3i[-_\s]?press[-_\s]?release[-_\s]?fy2025/i;

function textFile(name) {
  return readFileSync(path.join(contentDir, name), "utf8");
}

function source(id, name, file, publicationState) {
  const text = textFile(file);
  if (FY2025_3I.test(name) || FY2025_3I.test(file)) {
    throw new Error("The 3i FY2025 PDF is never run through Review in tests.");
  }
  return {
    id,
    kind: "file",
    name,
    title: name,
    text,
    role: "facts",
    publicationState,
  };
}

const examples = [
  {
    id: "ostara-quarterly-check",
    draft: textFile("ostara-draft.txt"),
    outputType: "reporting_commentary",
    eventType: "SPECIAL_TOPIC",
    visibility: "complete",
    dealStatus: "As the source states",
    sources: [
      source("example-ostara-factsheet", "Ostara European Mid-Market Fund II fund fact sheet", "ostara-factsheet.txt", "restricted"),
      source("example-ostara-performance", "Ostara European Mid-Market Fund II quarterly performance report", "ostara-performance.txt", "restricted"),
    ],
  },
  {
    id: "harbourline-investor-letter",
    draft: textFile("harbourline-draft.txt"),
    outputType: "investor_letter",
    eventType: "DIRECT_INVESTMENT_EXIT",
    visibility: "complete",
    dealStatus: "Signed or agreed",
    sources: [
      source("example-harbourline-press", "Kestrel Partners sale of Harbourline Foods", "harbourline-press.txt", "published_external"),
      source("example-harbourline-distribution", "Kestrel Partners Fund IV distribution notice", "harbourline-distribution.txt", "restricted"),
      source("example-harbourline-quarterly", "Kestrel Partners Fund IV quarterly report, Q2 2026", "harbourline-letter.txt", "restricted"),
    ],
  },
  {
    id: "lumio-press-release",
    draft: textFile("lumio-draft.txt"),
    outputType: "press_release",
    eventType: "GENERAL",
    visibility: "public",
    dealStatus: "",
    sources: [
      source("example-lumio-brief", "Lumio Kettle product brief", "lumio-brief.txt", "restricted"),
    ],
  },
  {
    id: "northwharf-update",
    draft: textFile("northwharf-draft.txt"),
    outputType: "general_text",
    eventType: "GENERAL",
    visibility: "complete",
    dealStatus: "",
    sources: [
      source("example-northwharf-note", "Northwharf Pantry volunteer note", "northwharf-note.txt", "restricted"),
    ],
  },
];

const onlyId = typeof process.argv[2] === "string" ? process.argv[2].trim() : "";
const selected = onlyId ? examples.filter((example) => example.id === onlyId) : examples;
if (onlyId && selected.length !== 1) {
  console.log(`No example named ${onlyId}.`);
  process.exit(2);
}

function estimateOne(example) {
  const words = example.draft.trim().split(/\s+/).filter(Boolean).length;
  return measuredReviewCostUsd({ draftWords: words });
}

const estimates = selected.map((example) => ({ id: example.id, usd: estimateOne(example) }));
const total = estimates.reduce((sum, row) => sum + row.usd, 0);
for (const row of estimates) console.log(`${row.id}: estimated USD ${row.usd.toFixed(2)}`);
console.log(`Estimated total USD ${total.toFixed(2)}. Ceiling USD ${CAP.toFixed(2)}.`);
if (total > CAP) {
  console.log("Not running.");
  process.exit(2);
}

function resStub() {
  return {
    statusCode: 200,
    body: undefined,
    setHeader() {},
    getHeader() { return undefined; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; },
  };
}

armSpendCap(CAP);
const analyse = (await import("../../../api/analyse-statements.js")).default;
const stamp = reviewContentStamp();
mkdirSync(outDir, { recursive: true });
const spend = [];

try {
  for (const example of selected) {
    const res = resStub();
    await analyse({
      method: "POST",
      headers: {},
      url: "/api/analyse-statements",
      body: {
        draftText: example.draft,
        outputType: example.outputType,
        eventType: example.eventType,
        scenario: example.eventType,
        visibility: example.visibility,
        versionType: example.visibility,
        dealStatus: example.dealStatus,
        sources: example.sources,
        evidenceEnabled: true,
        editorialEnabled: true,
        complianceEnabled: true,
        publicSearch: false,
      },
    }, res);
    const measured = Number(res.body?.meta?.llmSpend?.costUsd);
    if (!Number.isFinite(measured)) throw new Error(`${example.id} returned no cost`);
    const cost = Math.round(measured * 1e8) / 1e8;
    spend.push({
      id: example.id,
      status: res.statusCode,
      ok: res.body?.ok !== false,
      costUsd: cost,
      statements: Array.isArray(res.body?.statements) ? res.body.statements.length : 0,
      llmSpend: res.body.llmSpend,
    });
    const running = spend.reduce((sum, row) => sum + row.costUsd, 0);
    console.log(`${example.id}: status ${res.statusCode}, statements ${spend.at(-1).statements}, USD ${cost}. Running USD ${running.toFixed(2)}.`);
    if (running > CAP) {
      console.log(`Measured USD ${running.toFixed(2)} is over the ceiling of USD ${CAP.toFixed(2)}. Not starting another.`);
      break;
    }
    if (res.statusCode !== 200 || !res.body || res.body.ok === false) {
      writeFileSync(path.join(here, "failed.json"), JSON.stringify({ id: example.id, status: res.statusCode, error: res.body?.error || "" }, null, 2));
      throw new Error(`${example.id} did not review`);
    }
    writeFileSync(path.join(outDir, `${example.id}.json`), JSON.stringify({
      exampleId: example.id,
      savedOn: "2026-12-04",
      reviewStamp: stamp,
      review: res.body,
    }));
  }
} finally {
  disarmSpendCap();
}

writeFileSync(path.join(here, "spend.json"), JSON.stringify({ stamp, estimates, spend, totalUsd: spend.reduce((sum, row) => sum + row.costUsd, 0) }, null, 2));
console.log(`Wrote ${selected.length} saved reviews. Stamp ${stamp}.`);
