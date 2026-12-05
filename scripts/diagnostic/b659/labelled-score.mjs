/**
 * B659 labelled-set partial re-score helpers.
 * Full before-and-after estimate ~USD 52. Cost rule: sample only.
 * Before: score committed oct-06 cards for sample fixtures (free).
 * After: run via run-evidence.mjs CLI, then score.
 *
 *   node scripts/diagnostic/b659/labelled-score.mjs --before
 *   node scripts/diagnostic/accuracy/run-evidence.mjs --ids 01,02,08,09,13 --pass b659 --runs-root scripts/diagnostic/b659/evidence-after
 *   node scripts/diagnostic/b659/labelled-score.mjs --after
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "../../..");
export const SAMPLE = ["01", "02", "08", "09", "13"];
const BEFORE_CARDS = path.join(
  root,
  "scripts/diagnostic/accuracy/runs/evidence-pass-oct-06-b378/cards.json",
);

function filterCards(doc, ids) {
  const want = new Set(ids.map((id) => String(id).padStart(2, "0")));
  const cards = Array.isArray(doc?.cards) ? doc.cards : Array.isArray(doc) ? doc : [];
  return cards.filter((row) => want.has(String(row.fixtureId || "").padStart(2, "0")));
}

function keyOf(row) {
  return `${String(row.fixtureId).padStart(2, "0")}|${row.occurrence ?? 0}|${String(row.statement || "").slice(0, 100)}`;
}

async function scoreCards(cardsPath) {
  const { runScore } = await import("../accuracy/score.mjs");
  return runScore({
    labelsPath: path.join(root, "scripts/diagnostic/accuracy/labels.json"),
    cardsPath,
    manifestPath: path.join(root, "scripts/diagnostic/accuracy/sample-manifest.json"),
  });
}

function summarise(score) {
  return {
    groupA: {
      n: score?.groupA?.n ?? 0,
      agreements: score?.groupA?.agreements ?? 0,
      disagreements: (score?.groupA?.disagreements || []).length,
    },
    groupB: {
      n: score?.groupB?.n ?? 0,
      agreements: score?.groupB?.agreements ?? 0,
      disagreements: (score?.groupB?.disagreements || []).length,
      amongBenConfirmed: score?.groupB?.amongBenConfirmed || null,
    },
    escapes: score?.escapes || null,
    anyConfirmedWins: score?.anyConfirmedWins || null,
  };
}

async function writeBefore() {
  const beforeDoc = JSON.parse(readFileSync(BEFORE_CARDS, "utf8"));
  const filtered = { ...beforeDoc, cards: filterCards(beforeDoc, SAMPLE), sampleIds: SAMPLE };
  const beforePath = path.join(dir, "labelled-before.json");
  writeFileSync(beforePath, `${JSON.stringify(filtered, null, 2)}\n`);
  const score = await scoreCards(beforePath);
  const out = { sampleIds: SAMPLE, phase: "before", score: summarise(score), fullScore: score };
  writeFileSync(path.join(dir, "labelled-before-score.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify({ phase: "before", ...summarise(score) }, null, 2));
  return out;
}

async function writeAfter() {
  const afterCardsPath = path.join(dir, "evidence-after", "evidence-pass-b659", "cards.json");
  const afterDoc = JSON.parse(readFileSync(afterCardsPath, "utf8"));
  const afterPath = path.join(dir, "labelled-after.json");
  writeFileSync(afterPath, `${JSON.stringify(afterDoc, null, 2)}\n`);
  const afterScore = await scoreCards(afterPath);

  const beforeDoc = JSON.parse(readFileSync(BEFORE_CARDS, "utf8"));
  const beforeMap = new Map(filterCards(beforeDoc, SAMPLE).map((row) => [keyOf(row), row]));
  const changed = [];
  for (const row of filterCards(afterDoc, SAMPLE)) {
    const prior = beforeMap.get(keyOf(row));
    if (!prior) continue;
    if (String(prior.displayVerdict || "") !== String(row.displayVerdict || "")) {
      changed.push({
        fixtureId: row.fixtureId,
        occurrence: row.occurrence,
        statement: row.statement,
        before: prior.displayVerdict,
        after: row.displayVerdict,
        reading: "open question unless clearly right under P1-P5",
      });
    }
  }

  const report = {
    sampleIds: SAMPLE,
    fullRunEstimateUsd: 52.2,
    costRule: "full before-and-after exceeds USD 8; sample only",
    afterCostUsd: afterDoc.costUsd ?? null,
    before: summarise(JSON.parse(readFileSync(path.join(dir, "labelled-before-score.json"), "utf8")).fullScore),
    after: summarise(afterScore),
    changed,
  };
  // Re-read before summary if present
  try {
    const beforeScoreFile = JSON.parse(readFileSync(path.join(dir, "labelled-before-score.json"), "utf8"));
    report.before = summarise(beforeScoreFile.fullScore);
  } catch {
    /* keep */
  }
  writeFileSync(path.join(dir, "labelled-score.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  return report;
}

const mode = process.argv.includes("--after") ? "after" : "before";
mkdirSync(dir, { recursive: true });
if (mode === "before") {
  writeBefore().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  writeAfter().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
