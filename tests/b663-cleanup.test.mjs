/**
 * B663. Never an empty draft; drafting instruction does not invite descriptions;
 * Review flags repeated information.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import * as observability from "../lib/observability.js";
import generate from "../api/generate.js";
import rewrite from "../api/rewrite.js";
import { EMPTY_DRAFT_MESSAGE, isEmptyModelDraft, pressFieldsIncomplete } from "../lib/draft-empty.mjs";
import { DRAFT_FACTS_LINE } from "../lib/style-guide/principles.mjs";
import editorialRules from "../lib/rulebook/editorialRules.js";
import {
  DOCUMENT_LEVEL_EDITORIAL_RULE_IDS,
  buildDocumentLevelSystemPrompt,
} from "../lib/qc/document-level-review.mjs";

function createRes() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
}

function postReq(body) {
  return {
    method: "POST",
    headers: { origin: "http://localhost:5173" },
    body,
  };
}

const baseBody = {
  eventType: "NEW_DIRECT_INVESTMENT",
  outputType: "reporting_commentary",
  visibility: "complete",
  sources: [
    {
      id: "t1",
      name: "memo.txt",
      text: "Halden Group invested EUR 5 million in Shopify in February 2022.",
      role: "facts",
    },
  ],
  referenceDate: "28 February 2022",
  investment: "Shopify",
  transactionDate: "2022-02",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("B663 empty draft, principles, repeated information", () => {
  test("helpers treat whitespace and incomplete press fields as empty", () => {
    assert.equal(isEmptyModelDraft(""), true);
    assert.equal(isEmptyModelDraft("   "), true);
    assert.equal(isEmptyModelDraft("A draft."), false);
    assert.equal(pressFieldsIncomplete({ headline: "", body: "" }), true);
    assert.equal(pressFieldsIncomplete({ headline: "H", body: "" }), true);
    assert.equal(pressFieldsIncomplete({ headline: "H", body: "B" }), false);
    assert.equal(EMPTY_DRAFT_MESSAGE, "The draft could not be written. Try again.");
  });

  test("Generate retries once on empty model output, then refuses without saving a draft", async () => {
    vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
    vi.spyOn(observability, "flushObservability").mockResolvedValue(undefined);
    const llmSpy = vi.spyOn(observability, "callLLM").mockResolvedValue({
      text: JSON.stringify({ draftText: "   " }),
    });
    const res = createRes();
    await generate(postReq(baseBody), res);
    assert.equal(llmSpy.mock.calls.length >= 2, true);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body?.ok, false);
    assert.equal(res.body?.error, EMPTY_DRAFT_MESSAGE);
    assert.equal(res.body?.draftText, undefined);
  });

  test("Generate keeps a draft when the empty retry recovers", async () => {
    vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
    vi.spyOn(observability, "flushObservability").mockResolvedValue(undefined);
    const llmSpy = vi.spyOn(observability, "callLLM")
      .mockResolvedValueOnce({ text: JSON.stringify({ draftText: "" }) })
      .mockResolvedValue({
        text: JSON.stringify({
          draftText: "In February 2022, Halden Group invested EUR 5 million in Shopify.",
        }),
      });
    const res = createRes();
    await generate(postReq(baseBody), res);
    assert.equal(llmSpy.mock.calls.length >= 2, true);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body?.ok, true);
    assert.match(String(res.body?.draftText || ""), /Shopify/);
  });

  test("Rewrite retries once on empty model output, then refuses", async () => {
    vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
    vi.spyOn(observability, "flushObservability").mockResolvedValue(undefined);
    const llmSpy = vi.spyOn(observability, "callLLM").mockResolvedValue({
      text: JSON.stringify({ draftText: "" }),
    });
    const res = createRes();
    await rewrite(
      postReq({
        ...baseBody,
        text: "In February 2022, Halden Group invested in Shopify.",
        instructions: "Keep it factual.",
      }),
      res
    );
    assert.equal(llmSpy.mock.calls.length >= 2, true);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body?.error, EMPTY_DRAFT_MESSAGE);
    assert.equal(res.body?.draftText, undefined);
  });

  test("the carry-over clause does not invite a description without a source or past text", () => {
    assert.match(DRAFT_FACTS_LINE, /carried-over assertion from a past text about the same investment/);
    assert.match(
      DRAFT_FACTS_LINE,
      /description of the company or fund may be carried over only when today's sources or that same-investment past text state it/
    );
    assert.match(DRAFT_FACTS_LINE, /never invent one/);
    assert.doesNotMatch(DRAFT_FACTS_LINE, /including what the company or fund is/);
  });

  test("Review has an on-card document-level repeated_information rule", () => {
    const rule = editorialRules.find((row) => row.id === "repeated_information");
    assert.equal(Boolean(rule), true);
    assert.match(rule.description, /repeats information already stated earlier/);
    assert.doesNotMatch(rule.description, /Swedish manufacturer|electric outboard/);
    assert.equal(DOCUMENT_LEVEL_EDITORIAL_RULE_IDS.includes("repeated_information"), true);
    const prompt = buildDocumentLevelSystemPrompt({
      outputTypeLabel: "Reporting commentary",
      rules: [rule],
      outputSlug: "reporting_commentary",
      houseName: "Halden Group",
    });
    assert.match(prompt, /REPEATED INFORMATION/);
    assert.match(prompt, /repeated_information/);
  });
});
