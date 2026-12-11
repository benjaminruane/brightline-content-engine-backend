import { withCors } from "../lib/http/with-cors.mjs";
// api/query.js

import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { beginBillableRequest, endBillableRequest, enterRequestSpend } from "../lib/spend/ledger.mjs";
import { deriveQueryFromAsk, runWebSearch } from "../lib/web.js";
import { callLLM, flushObservability, getLlmSpend, hasProviderApiKey } from "../lib/observability.js";
import { STAGE_MODELS } from "../lib/qc/model-config.mjs";
import { beginRequestBudget, FUNCTION_MAX_DURATION_MS } from "../lib/qc/request-budget.mjs";

/**
 * Heuristic: detect whether results are generic / listicle-like.
 */
function resultsAreGeneric(results = [], entity = "") {
  if (!results.length) return true;

  const titles = results.map(r => (r.title || "").toLowerCase()).join(" ");
  if (entity && !titles.includes(entity.toLowerCase())) return true;

  return results.every(r =>
    /list|how to|guide|examples|famous|history of/.test(
      (r.title || "").toLowerCase()
    )
  );
}

async function handler(req, res) {
  if (applyCors(req, res, { methods: "POST,OPTIONS" })) return;
  let account = null;
  try {
    account = await requireAccount(req, res);
    if (!account) return;
    rememberAccount(account);
    if (!(await beginBillableRequest(res, account, req))) return;
    enterRequestSpend();

    if (req.method !== "POST") {
      return res.status(405).json({ ok: false, error: "Method not allowed" });
    }

    beginRequestBudget({
      startedAt: Date.now(),
      maxDurationMs: FUNCTION_MAX_DURATION_MS,
      model: STAGE_MODELS["ask-query"].model,
    });

    const {
      question,
      title = "",
      draftText = "",
    } = req.body;

    if (!question) {
      return res.status(400).json({ ok: false, error: "Missing question" });
    }

    // ----- Web search (always on for Ask AI)
    // Force publicSearch = true regardless of client request
    const publicSearch = true;
    const initialQuery = deriveQueryFromAsk({
      question,
      title,
      draftText,
    });

    let queryUsed = initialQuery;

    let search = await runWebSearch({
      query: initialQuery,
      apiKey: process.env.TAVILY_API_KEY,
    });

    // Single refinement pass if results are weak
    if (resultsAreGeneric(search.results, title)) {
      const refinedQuery = `${initialQuery} founded headquarters CEO leadership`;
      queryUsed = refinedQuery;

      search = await runWebSearch({
        query: refinedQuery,
        apiKey: process.env.TAVILY_API_KEY,
      });
    }

    const references = (search.results || []).map((r, i) => ({
      id: i + 1,
      title: r.title,
      url: r.url,
    }));

    // ----- Prompt
    const systemPrompt = `
You are answering a factual research question using web sources.

Rules:
- ALWAYS answer using the provided sources.
- Produce ONE cohesive answer (no Answer/Evidence split).
- Rich text allowed: paragraphs and bullet points are fine.
- Insert inline citations like [1] at the exact supporting sentence.
- Do NOT say you lack browsing or live web access.
- If sources still do not support a clear answer, ask ONE clarifying question instead.
`;

    const userPrompt = `
Question:
${question}

Web sources:
${references.map(r => `[${r.id}] ${r.title}`).join("\n")}
`;

    const modelConfig = STAGE_MODELS["ask-query"];
    if (!hasProviderApiKey(modelConfig.provider)) {
      return res.status(500).json({ ok: false, error: "Missing provider API key for ask-query" });
    }
    const completion = await callLLM({
      provider: modelConfig.provider,
      model: modelConfig.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
      traceName: "ask-query",
      spanName: "ask-query-answer",
      metadata: { route: "query" },
    });

    const answer = completion?.text || "";

    // Simple confidence heuristic
    const confidence =
      references.length >= 3 ? 70 :
      references.length === 2 ? 50 :
      references.length === 1 ? 30 : 10;

    const confidenceReason =
      references.length
        ? "The answer is based on relevant web sources that directly address the question."
        : "Available web sources did not clearly support a definitive answer.";

    return res.json({
      ok: true,
      answer,
      confidence,
      confidenceReason,
      references,
      meta: {
        webSearch: {
          enabled: true,
          queryUsed,
          resultsCount: references.length,
        },
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      ok: false,
      error: err.message || "Ask AI failed",
    });
  } finally {
    await endBillableRequest({ account, route: "query", req, spend: getLlmSpend() });
    await flushObservability();
  }
}

export default withCors(handler, {});
