/**
 * B655a. As-at phrases, spreadsheet period ends, and the one-off backfill.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { currentFinality } from "../lib/text-status.mjs";
import {
  AS_AT_STATE_SQL,
  latestAsAtDate,
  planAsAtBackfill,
  rowIsFinal,
} from "../lib/text-tags.mjs";

const STAMP = "073295c50d379d88";

const KPI = [
  "Sheet: Fund KPIs",
  "Ostara European Mid-Market Fund II",
  "Net IRR since inception, 31 Dec 2024: 10.8%",
  "Net IRR since inception, 31 Mar 2025: 11.2%",
  "Net IRR since inception, Change: 0.4%",
  "Portfolio companies, 31 Dec 2024: 34",
  "Portfolio companies, 31 Mar 2025: 36",
  "Report date: 31 Mar 2025",
].join("\n");

describe("B655a as-at phrases", () => {
  it("reads at, as at, as of, and a period end", () => {
    assert.equal(latestAsAtDate([{ text: "Net IRR was 11.2 percent at 31 March 2025." }]), "31 March 2025");
    assert.equal(latestAsAtDate([{ text: "at 31 Mar 2025" }]), "31 March 2025");
    assert.equal(latestAsAtDate([{ text: "As at 30 September 2026." }]), "30 September 2026");
    assert.equal(latestAsAtDate([{ text: "As of 30 June 2026." }]), "30 June 2026");
    assert.equal(latestAsAtDate([{ text: "PORTFOLIO SUMMARY AT 30 JUNE 2026" }]), "30 June 2026");
    assert.equal(latestAsAtDate([{ text: "Period: quarter ended 31 March 2025." }]), "31 March 2025");
  });

  it("reads a spreadsheet month-end column and ignores a later report date", () => {
    assert.equal(latestAsAtDate([{ text: KPI }]), "31 March 2025");
    const withLaterIssue = `${KPI}\nDated 12 October 2026.`;
    assert.equal(latestAsAtDate([{ text: withLaterIssue }]), "31 March 2025");
  });

  it("leaves an issue date, a report date, and a mid-month column blank", () => {
    assert.equal(latestAsAtDate([{ text: "Press release dated 12 October 2026." }]), "");
    assert.equal(latestAsAtDate([{ text: "Date: 12 October 2026\nFor immediate release." }]), "");
    assert.equal(latestAsAtDate([{ text: "Report date: 31 Mar 2025\nPublished 1 April 2025." }]), "");
    assert.equal(latestAsAtDate([{ text: "Price, 15 March 2025: 10" }]), "");
    assert.equal(latestAsAtDate([{ text: "London, 12 October 2026\nFOR IMMEDIATE RELEASE" }]), "");
  });

  it("keeps the pipeline stamp", () => {
    assert.equal(reviewContentStamp(), STAMP);
  });
});

describe("B655a as-at backfill", () => {
  const sheet = [{ text: KPI }];

  it("fills a blank, including a Final text, and leaves a hand-set date", () => {
    const plan = planAsAtBackfill([
      { reviewId: "a", accountId: "acc", sources: sheet, asAt: null, final: false },
      { reviewId: "b", accountId: "acc", sources: sheet, asAt: { date: "", setBy: "writer" }, final: false },
      { reviewId: "c", accountId: "acc", sources: sheet, asAt: { date: "30 June 2024", setBy: "writer" }, final: false },
      { reviewId: "d", accountId: "acc", sources: sheet, asAt: { date: "30 June 2024", setBy: "proposed" }, final: true },
      { reviewId: "e", accountId: "acc", sources: sheet, asAt: null, final: true },
      { reviewId: "f", accountId: "acc", sources: [{ text: "Report date: 31 Mar 2025." }], asAt: null, final: false },
    ]);
    assert.equal(plan.given, 3);
    assert.deepEqual(plan.writes.map((row) => row.reviewId), ["a", "e", "f"]);
    assert.equal(plan.writes[0].date, "31 March 2025");
    assert.equal(plan.writes[2].date, "31 March 2025");
    assert.equal(plan.finalsFilled, 1);
    assert.equal(plan.kept, 3);
    assert.equal(plan.leftBlank, 0);
  });

  it("adds nothing the second time", () => {
    const first = planAsAtBackfill([
      { reviewId: "a", accountId: "acc", sources: sheet, asAt: null, final: false },
    ]);
    const second = planAsAtBackfill([
      { reviewId: "a", accountId: "acc", sources: sheet, asAt: { date: first.writes[0].date, setBy: "proposed" }, final: false },
    ]);
    assert.equal(second.given, 0);
    assert.equal(second.writes.length, 0);
    assert.equal(second.kept, 1);
  });

  it("does not rewrite updated_at, and finality matches the status log", () => {
    assert.equal(/updated_at/i.test(AS_AT_STATE_SQL), false);
    const events = [
      { id: 1, action: "mark_final" },
      { id: 2, action: "reopen" },
      { id: 3, action: "mark_final" },
    ];
    assert.equal(rowIsFinal(events), Boolean(currentFinality(events)));
    assert.equal(rowIsFinal(events.slice(0, 2)), Boolean(currentFinality(events.slice(0, 2))));
  });
});
