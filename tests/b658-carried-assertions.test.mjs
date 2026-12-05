import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  applyStandingDescriptions,
  leaksStillInDraft,
  pastFinalGuidance,
} from "../lib/past-finals.mjs";
import { completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";

const request = JSON.parse(readFileSync(new URL("./fixtures/b656c/request.json", import.meta.url), "utf8"));
const sourceText = request.sources[0].text;
const identity = "Shopify is a SaaS platform that enables merchants to set up and run online stores.";
const thesis = "Our investment thesis centers on continued organic growth from a scaled, profitable base.";
const outlook = "We expect the payments product to deepen merchant relationships.";
const supported = "The company remains profitable.";

function row() {
  return {
    reviewId: "post",
    relation: "same",
    title: "LinkedIn post",
    outputType: "linkedin_post",
    outputLabel: "LinkedIn post",
    investments: ["Shopify"],
    asAt: "30 November 2026",
    markedAt: "2026-11-30T00:00:00.000Z",
    text: `${identity} ${thesis} ${outlook}`,
  };
}

test("a carried assertion of any kind is marked, and one today's sources already state is not", () => {
  const draft = `${identity} ${thesis} ${outlook} ${supported}`;
  const marked = applyStandingDescriptions({
    draft,
    finals: [row()],
    sourcesText: sourceText,
    judged: [
      { sentence: identity, reviewId: "post" },
      { sentence: thesis, reviewId: "post" },
      { sentence: outlook, reviewId: "post" },
      { sentence: supported, reviewId: "post" },
    ],
  });
  const phrases = marked.marks.map((item) => item.phrase);
  assert.equal(phrases.includes(identity), true);
  assert.equal(phrases.includes(thesis), true);
  assert.equal(phrases.includes(outlook), true);
  assert.equal(phrases.includes(supported), false);
  assert.equal(applyStandingDescriptions({
    draft: "Shopify remains profitable.",
    finals: [row()],
    sourcesText: sourceText,
    judged: [{ sentence: "Shopify remains profitable.", reviewId: "post" }],
  }).marks.length, 0);
  assert.equal(applyStandingDescriptions({
    draft: identity,
    finals: [row()],
    sourcesText: sourceText,
    judged: [],
  }).marks.length, 0);
});

test("editing a carried sentence clears the mark, and the note names the past text", async () => {
  const draft = `${thesis} The company remains profitable.`;
  const finished = await completePastFinals({
    draft,
    methodologyNote: "The draft uses only today's sources.",
    begun: {
      block: "Past finals",
      choice: { mode: "chosen" },
      selected: [row()],
      usable: [row()],
      dropped: [],
    },
    sources: request.sources,
    houseStyle: { spelling: "US", thousands: "comma" },
    callModel: async () => ({
      text: JSON.stringify({
        pass: true,
        lookAt: "",
        reasons: [],
        carried: [{ sentence: thesis, reviewId: "post" }],
        methodologySection: "This draft followed the structure of the LinkedIn post and kept one sentence the note does not support. The profitable line comes from today's sources.",
        finals: [{ reviewId: "post", explanation: "Your LinkedIn post told the same kind of story, so its structure was followed." }],
      }),
    }),
    redraft: async () => "Should not run.",
  });
  const mark = finished.pastFinals.leaks.find((item) => item.phrase === thesis);
  assert.equal(mark.title, "LinkedIn post");
  assert.match(mark.message, /comes from your Shopify linkedin post \(Final, 30 November 2026\), not today's sources/);
  assert.match(finished.methodologyNote, /The draft follows your/);
  assert.match(finished.pastFinals.usage.map((item) => item.explanation).join(" "), /carried over and is marked/);
  assert.equal(/only today's sources/.test(finished.methodologyNote), false);
  assert.equal(leaksStillInDraft("The company remains profitable.", finished.pastFinals.leaks).some((item) => item.phrase === thesis), false);
});

test("a word overlap the judge does not list is still marked", async () => {
  const draft = `${identity} The company remains profitable.`;
  const finished = await completePastFinals({
    draft,
    methodologyNote: "The figures come from today's sources.",
    begun: {
      block: "Past finals",
      choice: { mode: "chosen" },
      selected: [row()],
      usable: [row()],
      dropped: [],
    },
    sources: request.sources,
    houseStyle: { spelling: "US" },
    callModel: async () => ({
      text: JSON.stringify({
        pass: true,
        lookAt: "",
        reasons: [],
        carried: [],
        methodologySection: "This draft followed the structure of the LinkedIn post. No sentences were carried over with unsupported assertions. The profitable line comes from today's sources.",
        finals: [{ reviewId: "post", explanation: "Your LinkedIn post told the same kind of story, so its structure was followed." }],
      }),
    }),
    redraft: async () => "Should not run.",
  });
  const mark = finished.pastFinals.leaks.find((item) => item.phrase === identity);
  assert.equal(mark.title, "LinkedIn post");
  assert.match(mark.message, /not today's sources/);
  assert.equal(/no sentences were carried/i.test(finished.methodologyNote), false);
  assert.match(finished.methodologyNote, /The draft follows your Shopify linkedin post/);
  assert.match(finished.pastFinals.usage.map((item) => item.explanation).join(" "), /carried over and is marked/);
});

test("the product path no longer decides by a list of sentence kinds", () => {
  const finals = readFileSync(new URL("../lib/past-finals.mjs", import.meta.url), "utf8");
  const draft = readFileSync(new URL("../lib/past-finals-draft.mjs", import.meta.url), "utf8");
  assert.equal(finals.includes("isDescriptionShape"), false);
  assert.equal(draft.includes("isDescriptionShape"), false);
  // B660b: "standing description" is principle language, not a sentence-kind classifier.
  const guidance = pastFinalGuidance([row()], sourceText);
  assert.match(guidance, /Today's sources decide what is said/);
  assert.match(guidance, /standing description|What the company or fund is/i);
  const prompt = senseMessages({ draft: thesis, sourcesText: sourceText, finals: [row()], candidates: [] });
  assert.match(prompt[0].content, /standing description/);
  assert.match(prompt[0].content, /"carried"/);
});
