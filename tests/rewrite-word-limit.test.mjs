import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import * as observability from "../lib/observability.js";
import handler from "../api/rewrite.js";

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

function draftOfWordCount(n, token = "token") {
  return Array.from({ length: n }, () => token).join(" ");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("rewrite word limit", () => {
  test("rewrite never makes a second model call to hit a word limit", async () => {
    const keySpy = vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
    const flushSpy = vi.spyOn(observability, "flushObservability").mockResolvedValue(undefined);

    async function runOnce(modelDraftText) {
      const llmSpy = vi.spyOn(observability, "callLLM").mockResolvedValue({
        text: JSON.stringify({ draftText: modelDraftText }),
      });
      const res = createRes();
      await handler(
        postReq({
          text: "Original draft about the transaction.",
          instructions: "Tighten the second paragraph",
          maxWords: 80,
          outputType: "reporting_commentary",
          visibility: "complete",
          referenceDate: "30 September 2026",
        }),
        res
      );
      const callCount = llmSpy.mock.calls.length;
      llmSpy.mockRestore();
      return { res, callCount };
    }

    const farOver = draftOfWordCount(300, "overword");
    const over = await runOnce(farOver);
    assert.equal(over.res.statusCode, 200);
    assert.equal(over.res.body?.ok, true);
    assert.equal(over.res.body?.draftText, farOver);
    assert.equal(over.callCount, 1);
    assert.equal(over.res.body?.meta?.rewriteReport?.metrics?.wordsOverLimit, 220);
    assert.equal(over.res.body?.meta?.rewriteReport?.metrics?.hitTarget, undefined);
    assert.equal(over.res.body?.meta?.outputIntent?.wordLimitMiss, undefined);

    const farUnder = draftOfWordCount(8, "underword");
    const under = await runOnce(farUnder);
    assert.equal(under.res.statusCode, 200);
    assert.equal(under.res.body?.ok, true);
    assert.equal(under.res.body?.draftText, farUnder);
    assert.equal(under.callCount, 1);
    assert.equal(under.res.body?.meta?.rewriteReport?.metrics?.wordsOverLimit, 0);

    keySpy.mockRestore();
    flushSpy.mockRestore();
  });

  test("instruction rewrite prompt states the word limit as a firm ceiling, not a hedge", async () => {
    vi.spyOn(observability, "hasProviderApiKey").mockReturnValue(true);
    vi.spyOn(observability, "flushObservability").mockResolvedValue(undefined);
    const llmSpy = vi.spyOn(observability, "callLLM").mockResolvedValue({
      text: JSON.stringify({ draftText: "Rewritten draft." }),
    });

    const res = createRes();
    await handler(
      postReq({
        text: "Original draft about the transaction.",
        instructions: "Tighten the second paragraph",
        maxWords: 80,
        outputType: "reporting_commentary",
        visibility: "complete",
        eventType: "NEW_DIRECT_INVESTMENT",
        referenceDate: "30 September 2026",
      }),
      res
    );

    assert.equal(res.statusCode, 200);
    const prompt = llmSpy.mock.calls[0][0].messages.map((m) => m.content).join("\n");
    const limitAt = prompt.indexOf("Length: no more than 80 words.");
    assert.ok(limitAt >= 0);
    const limit = prompt.slice(limitAt, limitAt + 400);
    assert.equal(limit.includes("where possible"), false);
    assert.equal(limit.includes("under ~"), false);
    assert.equal(/try to/i.test(limit), false);
    assert.equal((prompt.match(/Length:/g) || []).length, 1);
    assert.equal(prompt.includes("100 to 150 words"), false);
    assert.equal(prompt.includes("Word limit:"), false);
    assert.match(prompt, /Do not add a sentence the sources do not support to reach a length\./);
  });
});
