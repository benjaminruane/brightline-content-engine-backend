import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { reviewContentStamp } from "../lib/examples/review-stamp.mjs";
import { buildNewText, prepareIncomingSave } from "../lib/text-status.mjs";
import { TEXTS_LIST_SQL } from "../lib/texts-list.mjs";
import {
  TAG_STATE_SQL,
  asAtFromState,
  firstInvestmentName,
  frozenAsAt,
  latestAsAtDate,
  nameAppearsIn,
  nameKey,
  nameMatchesQuery,
  namesMatching,
  nextAsAt,
  planBackfill,
  resolveName,
  suggestNames,
  tagsFromState,
  withFirstInvestment,
} from "../lib/text-tags.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAMP_BEFORE = "e904a7ebe5bfdec2";

describe("B655 name list", () => {
  it("matches the start of any word, ignoring case", () => {
    const names = ["Summit Partners", "ABC Storage", "Northwind"];
    assert.deepEqual(namesMatching(names, "s"), ["Summit Partners", "ABC Storage"]);
    assert.equal(nameMatchesQuery("Summit Partners", "SUM"), true);
    assert.equal(nameMatchesQuery("Summit Partners", "part"), true);
    assert.equal(nameMatchesQuery("Summit Partners", "mit"), false);
    assert.equal(nameKey("  Summit   Partners "), "summit partners");
  });

  it("keeps the existing spelling when the same name is picked again", () => {
    const existing = ["Summit Partners"];
    const picked = resolveName(existing, "summit partners");
    assert.equal(picked.created, false);
    assert.equal(picked.name, "Summit Partners");
    const added = resolveName(existing, "Northwind");
    assert.equal(added.created, true);
    assert.equal(added.name, "Northwind");
    const again = resolveName([...existing, added.name], "northwind");
    assert.equal(again.created, false);
    assert.equal(again.name, "Northwind");
  });
});

describe("B655 backfill", () => {
  it("turns an investment name into the first tag and skips an empty name", () => {
    const plan = planBackfill([
      { reviewId: "a", accountId: "acct", subject: "ABC Ltd", hasTags: false },
      { reviewId: "b", accountId: "acct", subject: "   ", hasTags: false },
      { reviewId: "c", accountId: "acct", subject: "abc ltd", hasTags: false },
    ]);
    assert.equal(plan.backfilled, 2);
    assert.equal(plan.skippedEmpty, 1);
    assert.equal(plan.names.length, 1);
    assert.equal(plan.names[0].name, "ABC Ltd");
    assert.equal(plan.tags[1].name, "abc ltd");
    assert.equal(plan.writes.length, 2);
  });

  it("creates nothing the second time", () => {
    const rows = [
      { reviewId: "a", accountId: "acct", subject: "ABC Ltd", hasTags: true },
      { reviewId: "b", accountId: "acct", subject: "", hasTags: false },
    ];
    const second = planBackfill(rows);
    assert.equal(second.backfilled, 0);
    assert.equal(second.skippedEmpty, 1);
    assert.equal(second.names.length, 0);
    assert.equal(TAG_STATE_SQL.includes("updated_at"), false);
    assert.equal(TAG_STATE_SQL.includes("on conflict"), false);
  });
});

describe("B655 suggestions", () => {
  it("offers a known name from the sources and skips one already tagged", () => {
    const names = ["Summit Partners", "Northwind"];
    const offered = suggestNames({
      catalogue: names,
      sources: [{ text: "The note covers Summit Partners and a loan." }],
      draft: "Northwind is mentioned in this draft.",
      tagged: ["Summit Partners"],
    });
    assert.deepEqual(offered, ["Northwind"]);
    assert.equal(nameAppearsIn("The summit partners fund.", "Summit Partners"), true);
    assert.equal(nameAppearsIn("Summits are cold.", "Summit"), false);
  });

  it("does not apply a suggestion and does not call a model", () => {
    const source = readFileSync(path.join(ROOT, "lib/text-tags.mjs"), "utf8");
    assert.equal(/openai|anthropic|generateText|responses\.create/i.test(source), false);
    const offered = suggestNames({
      catalogue: ["Summit Partners"],
      sources: [{ text: "Summit Partners" }],
      draft: "",
      tagged: [],
    });
    assert.deepEqual(offered, ["Summit Partners"]);
  });
});

describe("B655 as-at date", () => {
  const sources = [
    { text: "London, 12 October 2026\nFOR IMMEDIATE RELEASE\nIssued 12 October 2026." },
    { text: "Quarterly report\nAs at 30 September 2026, net assets were unchanged.\nDated 12 October 2026." },
  ];

  it("picks the latest as-at date and ignores a later issue date", () => {
    assert.equal(latestAsAtDate(sources), "30 September 2026");
    assert.equal(latestAsAtDate([{ text: "Press release dated 12 October 2026." }]), "");
    assert.equal(latestAsAtDate([{ text: "For the year ended 31 December 2025 and as of 30 June 2026." }]), "30 June 2026");
  });

  it("stays empty when no source states one", () => {
    assert.equal(latestAsAtDate([{ text: "No date here." }]), "");
    assert.equal(latestAsAtDate([{ text: "Dated 1 January 2026." }]), "");
    assert.equal(nextAsAt({ stored: null, sources: [{ text: "No date here." }] }).date, "");
  });

  it("keeps a date the writer set when the sources change", () => {
    const stored = { date: "31 March 2026", setBy: "writer" };
    const next = nextAsAt({ stored, sources, final: false });
    assert.equal(next.date, "31 March 2026");
    assert.equal(next.setBy, "writer");
    const cleared = nextAsAt({ stored: { date: "", setBy: "writer" }, sources, final: false });
    assert.equal(cleared.date, "");
  });

  it("freezes at Final and unfreezes on reopen", () => {
    const stored = { date: "30 September 2026", setBy: "proposed" };
    const frozen = nextAsAt({ stored, sources: [{ text: "As at 31 December 2026." }], frozen: true });
    assert.equal(frozen.date, "30 September 2026");
    const opened = nextAsAt({ stored, sources: [{ text: "As at 31 December 2026." }], frozen: false });
    assert.equal(opened.date, "31 December 2026");
    assert.equal(opened.setBy, "proposed");
  });
});

describe("B655 first investment stands in for the old name", () => {
  it("keeps the pipeline stamp", () => {
    assert.equal(reviewContentStamp(), STAMP_BEFORE);
  });

  it("uses the first Investment tag as the subject", () => {
    const state = withFirstInvestment({
      documentSubject: "old",
      textTags: { investments: ["ABC Ltd", "Second"], portfolioCompanies: ["Port Co"] },
    });
    assert.equal(state.documentSubject, "ABC Ltd");
    assert.equal(firstInvestmentName(state.textTags), "ABC Ltd");
    const legacy = tagsFromState({ documentSubject: "ABC Ltd" });
    assert.deepEqual(legacy.investments, ["ABC Ltd"]);
  });
});

describe("B655 copy and export", () => {
  it("keeps the tags and the as-at date on a copy", () => {
    const created = buildNewText(
      {
        documentSubject: "ABC Ltd",
        textTags: { investments: ["ABC Ltd"], portfolioCompanies: ["Port Co"] },
        asAt: { date: "30 September 2026", setBy: "writer" },
        sources: [{ id: "s1", text: "body" }],
        versions: [{ id: "v1", versionNumber: 1, text: "Hello there" }],
      },
      { versionId: "v1", markedAt: "2026-10-01T00:00:00.000Z" },
      {
        newReviewId: `nt${"a".repeat(32)}`,
        createdAt: "2026-10-02T00:00:00.000Z",
        originReviewId: "review_old",
      }
    );
    assert.equal(created.documentSubject, "ABC Ltd");
    assert.deepEqual(created.textTags.portfolioCompanies, ["Port Co"]);
    assert.equal(created.asAt.date, "30 September 2026");
  });

  it("does not overwrite a frozen as-at date on save", () => {
    const prepared = prepareIncomingSave(
      { asAt: { date: "30 September 2026", setBy: "writer" }, draftText: "Hello" },
      { asAt: { date: "31 December 2026", setBy: "proposed" }, draftText: "Hello" },
      [{ action: "mark_final", createdAt: "2026-10-01T00:00:00.000Z" }]
    );
    assert.equal(prepared.ok, true);
    assert.equal(asAtFromState(prepared.state).date, "30 September 2026");
    const reopened = prepareIncomingSave(
      { asAt: { date: "30 September 2026", setBy: "writer" } },
      { asAt: { date: "31 December 2026", setBy: "writer" } },
      [
        { action: "mark_final", createdAt: "2026-10-01T00:00:00.000Z" },
        { action: "reopen", createdAt: "2026-10-02T00:00:00.000Z" },
      ]
    );
    assert.equal(asAtFromState(reopened.state).date, "31 December 2026");
    assert.equal(frozenAsAt(
      { asAt: { date: "30 September 2026", setBy: "proposed" } },
      { asAt: { date: "1 January 2027", setBy: "writer" } }
    ).date, "30 September 2026");
  });

  it("keeps tags and the as-at date out of the export", () => {
    const files = [
      "lib/export/build-export.mjs",
      "lib/export/export-document.mjs",
    ];
    const present = files.filter((file) => {
      try {
        readFileSync(path.join(ROOT, file), "utf8");
        return true;
      } catch {
        return false;
      }
    });
    const frontendRoot = path.resolve(ROOT, "../brightline-content-engine-frontend");
    const exportFiles = [
      ...present.map((file) => path.join(ROOT, file)),
      path.join(frontendRoot, "src/export/buildExportDocument.js"),
      path.join(frontendRoot, "src/export/exportReviewIdentity.js"),
      path.join(frontendRoot, "src/components/modals/ExportModal.jsx"),
      path.join(frontendRoot, "src/export/downloadExportFile.js"),
      path.join(frontendRoot, "src/utils/exportReport.js"),
    ];
    for (const file of exportFiles) {
      const source = readFileSync(file, "utf8");
      assert.equal(source.includes("textTags"), false, file);
      assert.equal(source.includes("portfolioCompanies"), false, file);
      assert.equal(/\basAt\b/.test(source), false, file);
    }
  });
});

describe("B655 texts list", () => {
  it("loads tags without the draft or the sources", () => {
    assert.match(TEXTS_LIST_SQL, /text_tags/);
    assert.equal(TEXTS_LIST_SQL.includes("state->"), false);
    assert.equal(TEXTS_LIST_SQL.includes("draftText"), false);
    assert.equal(TEXTS_LIST_SQL.includes("sources"), false);
  });
});
