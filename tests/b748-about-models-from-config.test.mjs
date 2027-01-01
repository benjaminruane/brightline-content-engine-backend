/**
 * B748. About this app lists models from the live configuration.
 * The text follows STAGE_MODELS. An unknown id is shown as itself.
 */
import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import healthHandler from "../api/health.js";
import { resetSqlCache, setSqlOverrideForTests } from "../lib/db/client.mjs";
import { STAGE_MODELS } from "../lib/qc/model-config.mjs";
import {
  ABOUT_AI_TODAY,
  aboutAiFromConfig,
  displayNameForModel,
} from "../lib/about-models.mjs";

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

afterEach(() => {
  setSqlOverrideForTests(null);
  resetSqlCache();
  vi.unstubAllEnvs();
});

describe("B748 About models from config", () => {
  test("display names cover the live pins, and an unknown id falls back to itself", () => {
    assert.equal(displayNameForModel("gpt-5.1-2025-11-13"), "OpenAI GPT-5.1");
    assert.equal(displayNameForModel("gpt-5.1"), "OpenAI GPT-5.1");
    assert.equal(displayNameForModel("gpt-6-luna"), "OpenAI GPT-6 Luna");
    assert.equal(displayNameForModel("claude-opus-4-7"), "Anthropic Claude Opus 4.7");
    assert.equal(displayNameForModel("gpt-9-unknown"), "gpt-9-unknown");
  });

  test("today's pins produce the approved About sentence", () => {
    const about = aboutAiFromConfig();
    assert.equal(about.text, ABOUT_AI_TODAY);
    assert.equal(STAGE_MODELS["stage2-matching"].model, "gpt-5.1-2025-11-13");
    assert.equal(STAGE_MODELS["writing-generate"].model, "gpt-5.1-2025-11-13");
    assert.equal(STAGE_MODELS["stage1-splitting"].model, "gpt-6-luna");
    assert.equal(STAGE_MODELS["summarize-source"].model, "gpt-6-luna");
    assert.equal(STAGE_MODELS["constructive-feedback"].model, "claude-opus-4-7");
  });

  test("the text follows the config when a pin changes", () => {
    const shifted = {
      ...STAGE_MODELS,
      "stage2-matching": { provider: "openai", model: "gpt-9-unknown" },
      "document-level-review": { provider: "openai", model: "gpt-9-unknown" },
      "compliance-review": { provider: "openai", model: "gpt-9-unknown" },
      "writing-generate": { provider: "openai", model: "gpt-9-unknown" },
    };
    const about = aboutAiFromConfig(shifted);
    assert.match(about.text, /^gpt-9-unknown checks each sentence against your sources/);
    assert.equal(about.text.includes("OpenAI GPT-5.1"), false);
    assert.match(about.text, /OpenAI GPT-6 Luna handles the other review steps/);
    assert.match(about.text, /Anthropic Claude Opus 4.7 reads each sentence's evidence/);
  });

  test("health exposes the live About models", async () => {
    setSqlOverrideForTests({
      async query() {
        return [{ "?column?": 1 }];
      },
    });
    const res = createRes();
    await healthHandler({ method: "GET", headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.aboutAi.text, ABOUT_AI_TODAY);
    assert.equal(Array.isArray(res.body.aboutAi.roles), true);
    assert.equal(res.body.aboutAi.roles.some((row) => row.role === "drafts" && row.model === "gpt-5.1-2025-11-13"), true);
  });
});
