import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test, vi } from "vitest";
import { setSqlOverrideForTests } from "../lib/db/client.mjs";
import {
  applyStandingDescriptions,
  dropDescriptionFigures,
  fitPanelLine,
  pastFinalGuidance,
  styleFeatureCopy,
} from "../lib/past-finals.mjs";
import { completePastFinals } from "../lib/past-finals-draft.mjs";
import * as observability from "../lib/observability.js";
import * as auth from "../lib/auth/require-account.mjs";
import handler from "../api/generate.js";

const request = JSON.parse(readFileSync(new URL("./fixtures/b656c/request.json", import.meta.url), "utf8"));
const finalsFile = JSON.parse(readFileSync(new URL("./fixtures/b656c/finals.json", import.meta.url), "utf8"));
const sourceText = request.sources[0].text;
const description = "Shopify is a SaaS platform that enables merchants to set up and run online stores.";

function row(overrides) {
  return {
    reviewId: "post",
    relation: "same",
    title: "LinkedIn post",
    outputType: "linkedin_post",
    outputLabel: "LinkedIn post",
    investments: ["Shopify"],
    asAt: "30 November 2026",
    markedAt: "2026-11-30T00:00:00.000Z",
    text: description,
    ...overrides,
  };
}

function sqlRow(item) {
  return {
    review_id: item.reviewId,
    text_name: item.title,
    draft_text: item.text,
    text_type: item.textType,
    output_type: item.outputType,
    investments: item.investments,
    as_at: item.asAt,
    versions: [{ id: "v1", text: item.text }],
    events: [{ id: 1, action: "mark_final", createdAt: item.markedAt, versionId: "v1", redCount: 0 }],
  };
}

afterEach(() => {
  setSqlOverrideForTests(null);
  vi.restoreAllMocks();
});

test("a reused description is marked, and editing the sentence clears it", async () => {
  const draft = `${description} Halden Group has agreed to invest.`;
  const marked = applyStandingDescriptions({
    draft,
    finals: [row()],
    sourcesText: sourceText,
    judged: [{ sentence: description, reviewId: "post" }],
  });
  assert.equal(marked.marks.length, 1);
  assert.equal(marked.marks[0].phrase, description);
  assert.match(marked.marks[0].message || "", /^$/);
  const begun = {
    block: "Past finals",
    choice: { mode: "chosen" },
    selected: [row()],
    usable: [row()],
    dropped: [],
  };
  const finished = await completePastFinals({
    draft,
    methodologyNote: "The draft uses only today's sources.",
    begun,
    sources: request.sources,
    houseStyle: { spelling: "US", thousands: "comma", quotes: "double" },
    callModel: async () => ({
      text: JSON.stringify({
        pass: true,
        lookAt: "",
        reasons: [],
        descriptions: [{ sentence: description, reviewId: "post" }],
        methodologySection: "This draft followed the structure of the LinkedIn post and set aside a description of the business, because the note does not describe Shopify. The investment is the new round.",
        finals: [{ reviewId: "post", explanation: "Your LinkedIn post told the same kind of story, so its structure was followed." }],
      }),
    }),
    redraft: async () => "Should not run.",
  });
  const message = finished.pastFinals.leaks.find((item) => String(item.key).startsWith("description:")).message;
  assert.equal(message, `"${description}" comes from your Shopify LinkedIn post (Final, 30 November 2026), not today's sources. Check it is still accurate, or add a source that backs it.`);
  assert.equal(/only today's sources/.test(finished.methodologyNote), false);
  assert.match(finished.methodologyNote, /The draft follows your Shopify LinkedIn post \(Final, 30 November 2026\)/);
  assert.equal(/accurac/i.test(finished.methodologyNote), false);
  const { leaksStillInDraft } = await import("../lib/past-finals.mjs");
  assert.equal(leaksStillInDraft("Halden Group has agreed to invest.", finished.pastFinals.leaks).some((item) => String(item.key).startsWith("description:")), false);
});

test("a source-only claim is removed, and the most recent past text is named", async () => {
  const commentary = row({
    reviewId: "commentary",
    title: "Reporting commentary",
    asAt: "",
    markedAt: "2026-12-04T00:00:00.000Z",
  });
  const post = row({ asAt: "30 November 2026", markedAt: "2026-11-30T00:00:00.000Z" });
  const finished = await completePastFinals({
    draft: `${description} The round is the Series B.`,
    methodologyNote: "This draft is based solely on the source. It presents only figures and facts supported by the source. The round is the Series B.",
    begun: {
      block: "Past finals",
      choice: { mode: "chosen" },
      selected: [commentary, post],
      usable: [commentary, post],
      dropped: [],
    },
    sources: request.sources,
    houseStyle: { spelling: "US", quotes: "double" },
    callModel: async () => ({
      text: JSON.stringify({
        pass: true,
        lookAt: "",
        reasons: [],
        descriptions: [{ sentence: description, reviewId: "commentary" }],
        methodologySection: "This draft followed the structure of the earlier texts and set aside a description, because the note does not describe Shopify. The round is the new financing.",
        finals: [
          { reviewId: "commentary", explanation: "This reporting commentary supplied the standing description of Shopify, which the draft reused and marked." },
          { reviewId: "post", explanation: "Your LinkedIn post told the same kind of story, so its structure was followed." },
        ],
      }),
    }),
    redraft: async () => "Should not run.",
  });
  assert.equal(/based solely|only figures and facts/i.test(finished.methodologyNote), false);
  assert.match(finished.methodologyNote, /The round is the Series B/);
  assert.match(finished.methodologyNote, /The draft follows your/);
  assert.doesNotMatch(finished.methodologyNote, /was carried over and is marked/);
  assert.match(finished.pastFinals.leaks[0].message, /LinkedIn post/i);
  const commentaryLine = finished.pastFinals.usage.find((item) => item.reviewId === "commentary").explanation;
  assert.equal(/standing description|description of/i.test(commentaryLine), false);
  assert.match(finished.pastFinals.usage.find((item) => item.reviewId === "post").explanation, /a sentence from it was carried over/);
});

test("a figure inside a borrowed description is dropped, and today's description is preferred", () => {
  const figured = "Shopify serves about 10,000 customers across Europe.";
  const dropped = applyStandingDescriptions({
    draft: figured,
    finals: [row({ text: figured })],
    sourcesText: sourceText,
    judged: [{ sentence: figured, reviewId: "post" }],
  });
  assert.equal(dropped.draft.includes("10,000"), false);
  assert.equal(dropped.draft.includes("about"), false);
  assert.match(dropped.draft, /Shopify serves customers across Europe/);
  assert.equal(dropped.marks.length, 1);
  assert.equal(dropDescriptionFigures("Shopify serves about 10,000 customers.", null).includes("10,000"), false);

  const preferred = applyStandingDescriptions({
    draft: description,
    finals: [row()],
    sourcesText: `${sourceText} ${description}`,
    judged: [{ sentence: description, reviewId: "post" }],
  });
  assert.equal(preferred.marks.length, 0);
  assert.equal(preferred.draft, description);
  const guidance = pastFinalGuidance([row()], `${sourceText} ${description}`);
  assert.match(guidance, /Today's sources decide what is said/);
  assert.equal(guidance.includes("Reuse this sentence"), false);
});

test("a description is not taken from a different kind of event, and an opposite text can supply it", () => {
  const different = row({
    reviewId: "exit",
    relation: "different",
    title: "Exit note",
    text: "Shopify operates a marketplace that serves merchants in Europe.",
  });
  assert.equal(pastFinalGuidance([different]), "");
  assert.equal(applyStandingDescriptions({
    draft: different.text,
    finals: [different],
    sourcesText: sourceText,
    judged: [{ sentence: different.text, reviewId: "exit" }],
  }).marks.length, 0);

  const opposite = row({
    reviewId: "letter",
    relation: "opposite",
    title: "Investor letter",
    outputType: "investor_letter",
    outputLabel: "Investor letter",
    asAt: "31 December 2026",
    text: "Shopify provides software that helps merchants run their stores. Valuation fell.",
  });
  const same = row({ reviewId: "older", asAt: "31 March 2026", text: "An older line about warehouses." });
  const guidance = pastFinalGuidance([opposite, same], sourceText);
  assert.match(guidance, /Do not reuse its wording/);
  // B660b: guidance names the standing-description principle.
  assert.match(guidance, /standing description|What the company or fund is/i);
  assert.equal(guidance.includes("Exit note"), false);
  const kept = "Shopify provides software that helps merchants run their stores.";
  const marked = applyStandingDescriptions({
    draft: kept,
    finals: [different, opposite, same],
    sourcesText: sourceText,
    judged: [{ sentence: kept, reviewId: "letter" }],
  });
  assert.equal(marked.marks[0].reviewId, "letter");
  assert.notEqual(marked.marks[0].reviewId, "exit");
});

test("panel lines, messages, and the note follow house style, and a panel line stays within 30 words", () => {
  const styled = styleFeatureCopy(
    `The note dated 1 December 2026 synthesises the sources. "The organisation synthesises stores."`,
    { spelling: "US", dates: "month_day", quotes: "single" },
  );
  assert.match(styled, /December 1, 2026/);
  assert.match(styled, /synthesizes the sources/);
  assert.match(styled, /'The organisation synthesises stores\.'/);
  assert.equal(styled.includes("synthesises the sources"), false);
  const long = Array.from({ length: 40 }, (_, index) => `word${index}`).join(" ");
  const fitted = fitPanelLine(`${long}.`);
  assert.equal(fitted.split(/\s+/).length, 30);
  assert.match(fitted, /\.$/);
});

test("the real generate request marks a description and loads the account house style", async () => {
  vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
  vi.spyOn(observability, "flushObservability").mockResolvedValue(undefined);
  vi.spyOn(auth, "requireAccount").mockResolvedValue({ accountId: "acct-b656c", email: "ben@example.com" });
  setSqlOverrideForTests({
    query(text) {
      const sql = String(text);
      if (sql.includes("from accounts")) {
        return [{
          id: "acct-b656c",
          email: "ben@example.com",
          name: "Ben",
          spelling: "US",
          thousands: "comma",
          style_choices: { dates: "month_day", quotes: "double" },
          profile_refreshed_at: new Date().toISOString(),
          last_active_at: new Date().toISOString(),
        }];
      }
      if (sql.includes("review_state")) return finalsFile.rows.map(sqlRow);
      return [];
    },
  });
  const long = "This past text was followed for its structure and tone and for the order of its topics and for the way it opened the announcement and for the way it closed the announcement today.";
  let generatePrompt = "";
  let systemPrompt = "";
  vi.spyOn(observability, "callLLM").mockImplementation(async (args) => {
    if (args.traceName === "past-final-suitability") {
      return {
        text: JSON.stringify({
          finals: finalsFile.rows.map((item) => ({
            reviewId: item.reviewId,
            relation: "same",
            explanation: "Your past text told the same kind of story, so its structure was followed.",
          })),
        }),
      };
    }
    if (args.traceName === "writing-generate") {
      systemPrompt = args.messages.find((item) => item.role === "system")?.content || "";
      generatePrompt = args.messages.find((item) => item.role === "user")?.content || "";
      return {
        text: JSON.stringify({
          draftText: `${description}\n---METHODOLOGY---\nThe draft uses only today's sources. The note dated 1 December 2026 synthesises the sources.`,
        }),
      };
    }
    if (args.traceName === "past-final-sense") {
      return {
        text: JSON.stringify({
          pass: true,
          lookAt: "",
          reasons: [],
          descriptions: [{ sentence: description, reviewId: finalsFile.rows[0].reviewId }],
          methodologySection: "This draft followed the structure and tone of the LinkedIn post and set aside a description of the business, because the note does not say what Shopify is. The round is the new financing.",
          finals: [
            { reviewId: finalsFile.rows[0].reviewId, explanation: long },
            { reviewId: finalsFile.rows[1].reviewId, explanation: "Your LinkedIn post told the same kind of story, so its structure was followed." },
          ],
        }),
      };
    }
    return { text: JSON.stringify({ draftText: description }) };
  });
  const res = {
    statusCode: 200,
    body: undefined,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; },
  };
  await handler({ method: "POST", headers: { origin: "http://localhost:5173" }, body: request }, res);
  assert.equal(res.statusCode, 200, res.body?.error || "generate failed");
  assert.match(systemPrompt, /Dates in prose use September 30, 2026/);
  assert.match(systemPrompt, /straight double quotation marks/);
  assert.match(generatePrompt, /restricted/);
  assert.match(generatePrompt, /Today's sources decide what is said/);
  assert.equal(generatePrompt.includes("Reuse this sentence"), false);
  const mark = res.body.pastFinals.leaks.find((item) => String(item.key).startsWith("description:"));
  assert.equal(mark.phrase, description);
  assert.equal(mark.title, "LinkedIn post");
  assert.match(mark.message, new RegExp(`"${description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  assert.match(mark.message, /LinkedIn post/i);
  assert.equal(/5 million|25 million|10,000|Series A/.test(res.body.draftText), false);
  assert.equal(/only today's sources/.test(res.body.methodologyNote), false);
  assert.match(res.body.methodologyNote, /synthesizes/);
  assert.match(res.body.methodologyNote, /December 1, 2026/);
  assert.equal(/synthesises/.test(res.body.methodologyNote), false);
  for (const line of res.body.pastFinals.usage) {
    assert.ok(line.explanation.split(/\s+/).filter(Boolean).length <= 30, line.explanation);
  }
});
