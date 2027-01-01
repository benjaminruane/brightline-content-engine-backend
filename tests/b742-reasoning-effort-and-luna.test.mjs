/**
 * B742. callLLM sends reasoning_effort. Luna pins use effort none.
 * gpt-5.1 and Claude calls stay on today's shape.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test } from "vitest";
import {
  callLLM,
  getLlmPricingTable,
  useOpenAIClientForTests,
} from "../lib/observability.js";
import {
  STAGE_MODELS,
  applyModelConfiguration,
  llmArgsForStage,
} from "../lib/qc/model-config.mjs";

const RETIRING = [
  "stage1-splitting",
  "stage1b-claim-spans",
  "stage2-matching",
  "stage5-commentary",
  "editorial-review",
  "editorial-style-review",
  "document-level-review",
  "compliance-review",
  "style-review",
  "claim-extraction",
  "claim-verifier",
  "summarize-source",
  "summarize-source-usage",
  "summarize-rewrite-label",
  "synthesize-review",
  "output-scoring",
  "editorial-duplication-judge",
  "framing-fidelity-judge",
];

function fakeOpenAI(record) {
  return {
    chat: {
      completions: {
        create: async (params) => {
          record.push(params);
          return {
            choices: [{ message: { content: "{\"ok\":true}" } }],
            usage: { prompt_tokens: 8, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 0 } },
          };
        },
      },
    },
  };
}

describe("B742 reasoning effort and luna pins", () => {
  let previous = null;
  afterEach(() => {
    if (previous !== null) {
      useOpenAIClientForTests(previous);
      previous = null;
    }
    applyModelConfiguration("C3");
  });

  test("retiring steps stay on gpt-6-luna except the five sensitive C3 pins", () => {
    const sensitive = new Set([
      "stage1b-claim-spans",
      "stage2-matching",
      "editorial-style-review",
      "document-level-review",
      "compliance-review",
    ]);
    for (const key of RETIRING) {
      if (sensitive.has(key)) {
        assert.equal(STAGE_MODELS[key].model, "gpt-5.1-2025-11-13", key);
        assert.equal(STAGE_MODELS[key].reasoningEffort, undefined, key);
        continue;
      }
      assert.equal(STAGE_MODELS[key].model, "gpt-6-luna", key);
      assert.equal(STAGE_MODELS[key].reasoningEffort, "none", key);
    }
    assert.equal(STAGE_MODELS["writing-generate"].model, "gpt-5.1-2025-11-13");
    assert.equal(STAGE_MODELS["writing-generate"].reasoningEffort, undefined);
    assert.equal(STAGE_MODELS["constructive-feedback"].model, "claude-opus-4-7");
  });

  test("luna and sol are priced", () => {
    const pricing = getLlmPricingTable();
    assert.deepEqual(pricing.openai["gpt-6-luna"], { input: 0.1, cachedInput: 0.01, output: 0.5 });
    assert.deepEqual(pricing.openai["gpt-6.2-sol"], { input: 2.0, cachedInput: 0.1, output: 10.0 });
  });

  test("llmArgsForStage sends reasoning_effort for a luna step", () => {
    assert.deepEqual(llmArgsForStage("stage2-matching"), {
      provider: "openai",
      model: "gpt-5.1-2025-11-13",
    });
    assert.deepEqual(llmArgsForStage("stage1-splitting"), {
      provider: "openai",
      model: "gpt-6-luna",
      reasoning_effort: "none",
    });
    assert.deepEqual(llmArgsForStage("writing-generate"), {
      provider: "openai",
      model: "gpt-5.1-2025-11-13",
    });
  });

  test("effort none sends temperature and reasoning_effort", async () => {
    const record = [];
    previous = useOpenAIClientForTests(fakeOpenAI(record));
    await callLLM({
      provider: "openai",
      model: "gpt-6-luna",
      messages: [{ role: "user", content: "hello" }],
      temperature: 0,
      reasoning_effort: "none",
      responseFormat: "json",
      seed: 1,
    });
    assert.equal(record.length, 1);
    assert.equal(record[0].model, "gpt-6-luna");
    assert.equal(record[0].temperature, 0);
    assert.equal(record[0].reasoning_effort, "none");
    assert.equal(record[0].seed, 1);
    assert.deepEqual(record[0].response_format, { type: "json_object" });
    assert.equal(Object.hasOwn(record[0], "top_p"), false);
    assert.equal(Object.hasOwn(record[0], "top_logprobs"), false);
  });

  test("effort low omits temperature, top_p and top_logprobs", async () => {
    const record = [];
    previous = useOpenAIClientForTests(fakeOpenAI(record));
    await callLLM({
      provider: "openai",
      model: "gpt-6.2-sol",
      messages: [{ role: "user", content: "hello" }],
      temperature: 0,
      reasoning_effort: "low",
    });
    assert.equal(record.length, 1);
    assert.equal(record[0].reasoning_effort, "low");
    assert.equal(Object.hasOwn(record[0], "temperature"), false);
    assert.equal(Object.hasOwn(record[0], "top_p"), false);
    assert.equal(Object.hasOwn(record[0], "top_logprobs"), false);
  });

  test("gpt-5.1 without reasoning_effort keeps temperature", async () => {
    const record = [];
    previous = useOpenAIClientForTests(fakeOpenAI(record));
    await callLLM({
      provider: "openai",
      model: "gpt-5.1-2025-11-13",
      messages: [{ role: "user", content: "hello" }],
      temperature: 0,
    });
    assert.equal(record.length, 1);
    assert.equal(record[0].temperature, 0);
    assert.equal(Object.hasOwn(record[0], "reasoning_effort"), false);
  });

  test("configuration B moves only the sensitive steps to gpt-6.2-sol at effort low", () => {
    applyModelConfiguration("B");
    assert.equal(STAGE_MODELS["stage2-matching"].model, "gpt-6.2-sol");
    assert.equal(STAGE_MODELS["stage2-matching"].reasoningEffort, "low");
    assert.equal(STAGE_MODELS["stage1b-claim-spans"].model, "gpt-6.2-sol");
    assert.equal(STAGE_MODELS["editorial-style-review"].model, "gpt-6.2-sol");
    assert.equal(STAGE_MODELS["document-level-review"].model, "gpt-6.2-sol");
    assert.equal(STAGE_MODELS["stage1-splitting"].model, "gpt-6-luna");
    assert.equal(STAGE_MODELS["compliance-review"].model, "gpt-6.2-sol");
    applyModelConfiguration("C3");
    assert.equal(STAGE_MODELS["stage2-matching"].model, "gpt-5.1-2025-11-13");
    assert.equal(STAGE_MODELS["compliance-review"].model, "gpt-5.1-2025-11-13");
  });
});
