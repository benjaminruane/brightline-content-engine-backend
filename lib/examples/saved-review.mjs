/**
 * Saved example reviews. The file is read only after the admin check.
 * A non-admin response never includes the review.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reviewContentStamp } from "./review-stamp.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "saved");

export const EXAMPLE_REVIEW_IDS = [
  "ostara-quarterly-check",
  "harbourline-investor-letter",
  "lumio-press-release",
  "northwharf-update",
];

export function exampleReviewId(raw) {
  const id = typeof raw === "string" ? raw.trim() : "";
  return EXAMPLE_REVIEW_IDS.includes(id) ? id : "";
}

export function readSavedExampleReview(exampleId, dir = DIR) {
  const id = exampleReviewId(exampleId);
  if (!id) return null;
  const file = path.join(dir, `${id}.json`);
  if (!existsSync(file)) return null;
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  if (!parsed || typeof parsed !== "object" || !parsed.review || typeof parsed.review !== "object") return null;
  return parsed;
}

export function exampleReviewResponse({ isAdmin, record, currentStamp } = {}) {
  if (isAdmin !== true) return { status: 404, body: { error: "not_found" } };
  if (!record) return { status: 404, body: { error: "not_found" } };
  const stamp = typeof currentStamp === "string" ? currentStamp : reviewContentStamp();
  if (record.reviewStamp !== stamp) return { status: 200, body: { match: false } };
  return {
    status: 200,
    body: {
      match: true,
      savedOn: typeof record.savedOn === "string" ? record.savedOn : "",
      review: record.review,
    },
  };
}
