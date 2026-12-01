/**
 * B630. Langfuse totals only. Prints cost and call counts. Does not print
 * trace ids, inputs, or outputs.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function envValue(name) {
  const raw = readFileSync(path.join(root, ".env.local"), "utf8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith(`${name}=`)) continue;
    let value = trimmed.slice(name.length + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return "";
}

const host = (envValue("LANGFUSE_HOST") || "https://cloud.langfuse.com").replace(/\/$/, "");
const auth = Buffer.from(`${envValue("LANGFUSE_PUBLIC_KEY")}:${envValue("LANGFUSE_SECRET_KEY")}`).toString("base64");

async function metrics(query) {
  const url = `${host}/api/public/v2/metrics?query=${encodeURIComponent(JSON.stringify(query))}`;
  const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
  const body = await res.json();
  if (!res.ok) {
    console.log(JSON.stringify({ ok: false, status: res.status }));
    return null;
  }
  return body;
}

const fromTimestamp = "2026-11-01T00:00:00.000Z";
const toTimestamp = "2026-12-02T00:00:00.000Z";
const measures = [
  { measure: "totalCost", aggregation: "sum" },
  { measure: "count", aggregation: "count" },
];
const all = await metrics({ view: "observations", metrics: measures, fromTimestamp, toTimestamp });
const named = await metrics({
  view: "observations",
  metrics: measures,
  dimensions: [{ field: "name" }],
  fromTimestamp,
  toTimestamp,
  config: { rowLimit: 30 },
});
const names = (named?.data || []).map((row) => ({
  name: row.name,
  costUsd: Number(row.sum_totalCost) || 0,
  calls: Number(row.count_count) || 0,
}));
console.log(JSON.stringify({
  ok: true,
  fromTimestamp,
  toTimestamp,
  costUsd: Number(all?.data?.[0]?.sum_totalCost) || 0,
  calls: Number(all?.data?.[0]?.count_count) || 0,
  names,
}));
