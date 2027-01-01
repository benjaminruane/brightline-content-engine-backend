/**
 * B651. A card quotes the passage its reason relies on, from that passage's own document.
 * Verdicts, colours, counts, reasons, and wording stay as they were.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "vitest";
import { applyExitGate } from "../lib/qc/exit-gate.mjs";
import { attachReasonExcerpts, excerptsForReason } from "../lib/qc/reason-excerpts.mjs";

const SAVED = path.resolve("lib/examples/saved");

function loadReviews() {
  return readdirSync(SAVED).filter((name) => name.endsWith(".json")).sort().map((name) => {
    const body = JSON.parse(readFileSync(path.join(SAVED, name), "utf8"));
    const review = body.review || body;
    return { name, review };
  });
}

function cardAt(review, index) {
  const row = review.statements.find((stmt) => stmt?.qcCard?.index === index);
  if (!row?.qcCard) throw new Error(`card ${index} is missing`);
  return row.qcCard;
}

function identity(card) {
  return {
    shownReason: card?.shownReason || "",
    evidenceSummary: card?.evidenceSummary || "",
    reasoningParagraph: card?.reasoningParagraph || "",
    evidenceLine: card?.evidenceLine || "",
    displayVerdict: card?.displayVerdict || null,
    supportState: card?.supportState || null,
    sentenceState: card?.sentenceState || null,
    sentenceLabel: card?.sentenceLabel || null,
    combinedVerdict: card?.combinedVerdict || null,
    editorialVerdict: card?.editorialVerdict || null,
    complianceVerdict: card?.complianceVerdict || null,
    houseStyleConcerns: Array.isArray(card?.houseStyleConcerns) ? card.houseStyleConcerns.length : 0,
    editorialConcerns: Array.isArray(card?.editorialConcerns) ? card.editorialConcerns.length : 0,
    complianceConcerns: Array.isArray(card?.complianceConcerns) ? card.complianceConcerns.length : 0,
    supportRefIds: card?.supportRefIds || [],
    factualBadge: card?.factualBadge || null,
  };
}

function shown(card) {
  return String(typeof card?.primaryExcerpt === "string" ? card.primaryExcerpt : "").replace(/\s+/g, " ").trim();
}

describe("B651 card excerpts", () => {
  const reviews = loadReviews();
  const harbourline = reviews.find((row) => row.name === "harbourline-investor-letter.json").review;
  const lumio = reviews.find((row) => row.name === "lumio-press-release.json").review;

  test("the five saved cards quote the passage the reason uses", () => {
    const stake = excerptsForReason(cardAt(harbourline, 3), harbourline.sources);
    assert.deepEqual(stake.map((row) => row.letter), ["A", "B"]);
    assert.equal(stake[0].passage, "Kestrel Partners Fund IV will retain a 40% stake and continue to support the business alongside Northshore and the management team.");
    assert.equal(stake[1].passage, "The Fund retains a 40% shareholding.");
    console.log("CARD 1 before:", shown(cardAt(harbourline, 3)));
    console.log("CARD 1 after:", stake.map((row) => `${row.letter}: ${row.passage}`).join(" | "));

    const listings = excerptsForReason(cardAt(harbourline, 7), harbourline.sources);
    assert.deepEqual(listings.map((row) => row.letter), ["A"]);
    assert.match(listings[0].passage, /five of the six largest UK grocers/);
    assert.match(listings[0].passage, /Cork site/);
    assert.equal(/record level/.test(listings[0].passage), false);
    console.log("CARD 2 before:", shown(cardAt(harbourline, 7)));
    console.log("CARD 2 after:", listings.map((row) => `${row.letter}: ${row.passage}`).join(" | "));

    const volumes = excerptsForReason(cardAt(harbourline, 9), harbourline.sources);
    assert.deepEqual(volumes.map((row) => row.letter), ["C"]);
    assert.match(volumes[0].passage, /record level/);
    assert.equal(/17 June 2026 - Kestrel Partners today announced/.test(volumes[0].passage), false);
    console.log("CARD 3 before:", shown(cardAt(harbourline, 9)));
    console.log("CARD 3 after:", volumes.map((row) => `${row.letter}: ${row.passage}`).join(" | "));

    const launch = lumio.statements.find((stmt) => /Lumio today launches the Lumio Kettle/.test(stmt.qcCard?.statement || ""));
    if (!launch?.qcCard) throw new Error("the Lumio launch card is missing");
    const portland = excerptsForReason(launch.qcCard, lumio.sources);
    assert.deepEqual(portland.map((row) => row.letter), ["A"]);
    assert.equal(portland[0].passage, "Lumio launches the Lumio Kettle on 12 May 2026.");
    assert.equal(/USD 49|four minutes/.test(portland[0].passage), false);
    console.log("CARD 4 before:", shown(launch.qcCard));
    console.log("CARD 4 after:", portland.map((row) => `${row.letter}: ${row.passage}`).join(" | "));

    const irr = excerptsForReason(cardAt(harbourline, 12), harbourline.sources);
    assert.ok(irr.length >= 1);
    assert.equal(irr[0].letter, "C");
    assert.equal(irr[0].passage, "Net IRR 15.9% 15.4%");
    console.log("CARD 5 before:", shown(cardAt(harbourline, 12)));
    console.log("CARD 5 after:", irr.map((row) => `${row.letter}: ${row.passage}`).join(" | "));
  });

  test("every excerpt is text from the document its letter names", () => {
    for (const { review } of reviews) {
      for (const stmt of review.statements) {
        const rows = excerptsForReason(stmt.qcCard, review.sources);
        for (const row of rows) {
          const source = review.sources.find((item) => Number(item.index) === row.sourceRefId);
          assert.ok(source, `${row.letter} has no document`);
          const hay = String(source.text || "").replace(/\s+/g, " ");
          assert.equal(hay.includes(row.passage), true, `${row.letter} does not contain the passage`);
          assert.equal(row.letter, String.fromCharCode(65 + row.sourceRefId));
        }
      }
    }
  });

  test("replaying saved reviews leaves verdicts, colours, counts, and reasons unchanged", () => {
    let compared = 0;
    for (const { review } of reviews) {
      const sourceTexts = review.sources.map((source) => source.text || "");
      for (const stmt of review.statements) {
        const saved = stmt.qcCard;
        const attached = attachReasonExcerpts(saved, review.sources);
        assert.deepEqual(identity(attached), identity(saved));
        const gated = applyExitGate(saved, { sourceTexts });
        const after = attachReasonExcerpts(gated, review.sources);
        assert.deepEqual(identity(after), identity(gated));
        compared += 1;
      }
    }
    console.log(`compared ${compared}`);
    assert.equal(compared, 26);
  });
});
