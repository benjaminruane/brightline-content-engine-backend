import assert from "node:assert/strict";
import { test } from "vitest";
import {
  applySuitability,
  composeMethodologySection,
  restoreDraftQuotes,
} from "../lib/past-finals.mjs";
import { PAST_FINAL_JUDGE, completePastFinals, senseMessages } from "../lib/past-finals-draft.mjs";
import { STAGE_MODELS } from "../lib/qc/model-config.mjs";

function final(overrides) {
  return {
    reviewId: "post",
    relation: "same",
    title: "LinkedIn post",
    outputType: "linkedin_post",
    outputLabel: "LinkedIn post",
    text: "In November 2026, we agreed to back Shopify. Shopify is a SaaS platform that enables small and mid-sized businesses to set up and run online stores.",
    ...overrides,
  };
}

test("the judge is the drafting snapshot", () => {
  assert.equal(PAST_FINAL_JUDGE.model, STAGE_MODELS["writing-generate"].model);
  assert.equal(PAST_FINAL_JUDGE.model, "gpt-5.1-2025-11-13");
});

test("a word overlap is a candidate, and the warning quotes the draft", async () => {
  const draft = "In November 2026, we agreed to back Shopify. Shopify is a SaaS platform that enables small and mid-sized businesses to set up and run online stores.";
  const begun = {
    block: "Past finals",
    choice: { mode: "default" },
    selected: [final()],
    usable: [final()],
    dropped: [],
  };
  let sawCandidates = false;
  const quiet = await completePastFinals({
    draft,
    methodologyNote: "The figures come from today's sources.",
    begun,
    sources: [{ text: "Halden Group invests USD 8 million in Shopify." }],
    callModel: async ({ messages }) => {
      const user = messages.find((row) => row.role === "user")?.content || "";
      sawCandidates = user.includes("SaaS platform") && user.includes("mid-sized") && user.includes("not findings");
      return {
        text: JSON.stringify({
          pass: true,
          lookAt: "",
          reasons: [],
          carried: [{ sentence: "Shopify is a SaaS platform that enables small and mid-sized businesses to set up and run online stores.", reviewId: "post" }],
          finals: [{ reviewId: "post", explanation: "Both sources told the same kind of story, so the structure and opening were followed." }],
        }),
      };
    },
    redraft: async () => "Should not run.",
  });
  assert.equal(sawCandidates, true);
  assert.equal(quiet.pastFinals.senseLine, "");
  assert.equal(quiet.pastFinals.usage[0].explanation, "Your LinkedIn post (Final) was followed, and a sentence from it was carried over and is marked for you to check.");
  assert.equal(/\bsources\b/.test(quiet.pastFinals.usage[0].explanation), false);
  assert.match(quiet.pastFinals.leaks.map((row) => row.message).join(" "), /SaaS platform that enables small and mid-sized businesses/);

  const exact = "a SaaS platform that enables small and mid-sized businesses to set up and run online stores";
  const named = await completePastFinals({
    draft,
    methodologyNote: "The draft uses only the figures from today's sources.",
    begun,
    sources: [{ text: "Halden Group invests USD 8 million in Shopify." }],
    callModel: async () => ({
      text: JSON.stringify({
        pass: false,
        lookAt: 'The description "a saas platform that enables small and mid sized businesses to set up and run online stores" comes from your LinkedIn post, not today\'s sources.',
        reasons: ["description"],
        methodologySection: "This draft followed the structure and opening of the LinkedIn post and set aside a description of what the company does, because today's sources do not support that description. The investment figures come from today's sources.",
        finals: [{ reviewId: "post", explanation: "Your LinkedIn post told the same kind of story, so its structure and opening were followed." }],
      }),
    }),
    redraft: async () => draft,
  });
  const namedMessage = named.pastFinals.leaks.map((row) => row.message).join(" ");
  assert.equal(named.pastFinals.senseLine, "");
  assert.equal(namedMessage.includes(exact), true);
  assert.equal(namedMessage.includes("mid sized"), false);
  assert.equal(namedMessage.includes("in november"), false);
});

test("quotes keep the draft's comma, and the note falls back only when the judge does not write one", () => {
  const draft = "In November 2026, we agreed to back Shopify again.";
  const restored = restoreDraftQuotes(
    'The opening "in november 2026 we agreed to" comes from your LinkedIn post, not today\'s sources.',
    draft,
  );
  assert.equal(restored.includes("In November 2026, we agreed to"), true);
  assert.equal(restored.includes("in november"), false);

  const written = composeMethodologySection({
    prose: "This draft followed the structure and tone of the LinkedIn post and set aside its earlier figures, because those figures belong to the earlier round. Today's sources supply the new round.",
    usable: [final()],
  });
  assert.equal(written.fallback, false);
  assert.match(written.text, /The draft follows your/);
  const missed = composeMethodologySection({ prose: "", usable: [final()] });
  assert.equal(missed.fallback, false);
  assert.match(missed.text, /The draft follows your LinkedIn post/);
  const refused = composeMethodologySection({
    prose: "The past text contained inaccuracies and the draft corrected them so the result is accurate for the reader today.",
    usable: [final()],
  });
  assert.equal(refused.fallback, false);
  assert.equal(/accurac|inaccurac/i.test(refused.text), false);
});

test("ahead of plan against behind plan stays opposite, with no keyword rewrite", () => {
  const judged = applySuitability(
    [final({ reviewId: "q3", title: "Q3 letter" })],
    {
      finals: [{
        reviewId: "q3",
        relation: "opposite",
        explanation: "Your Q3 letter said the project was ahead of plan, and this quarter it is behind, so only the order of topics was used.",
      }],
    },
  );
  assert.equal(judged.usable[0].relation, "opposite");
  assert.match(judged.usable[0].explanation, /order of topics/);
});

test("the sense prompt tells the judge that overlaps are not findings", () => {
  const messages = senseMessages({
    draft: "In November 2026, we agreed to invest.",
    sourcesText: "Halden Group invests USD 8 million.",
    finals: [final()],
    candidates: [{ phrase: "in november 2026 we agreed", title: "LinkedIn post" }],
  });
  const system = messages[0].content;
  assert.match(system, /candidates only/);
  assert.match(system, /draft's exact sentence/);
  assert.match(system, /does not ask for a redraft/);
  assert.match(messages[1].content, /in november 2026 we agreed/);
  assert.match(messages[1].content, /not findings/);
});
