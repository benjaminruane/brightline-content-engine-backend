/**
 * B702. Review hardening step 1: two fresh Reviews of the nine-text test set.
 * Measurement only. Cache off. Cap USD 14. Preview database. Test account.
 *
 * Load .env.local before any module that captures OPENAI_API_KEY / ANTHROPIC_API_KEY
 * at import time (lib/observability.js).
 *
 *   node scripts/diagnostic/b702/run.mjs
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync, createWriteStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnvFiles } from "../lib/env.mjs";

// .env.local sets VERCEL_ENV=production, which would force the production DB.
delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
loadLocalEnvFiles({ liveMeasurement: true });
delete process.env.VERCEL_ENV;
delete process.env.USE_PRODUCTION_DB;
if (process.env.PREVIEW_DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL = process.env.PREVIEW_DATABASE_URL_UNPOOLED;
  process.env.DATABASE_URL_UNPOOLED = process.env.PREVIEW_DATABASE_URL_UNPOOLED;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");
const FIX = path.join(__dirname, "fixtures");
const FRONTEND_EXAMPLES = path.resolve(
  ROOT,
  "../brightline-content-engine-frontend/src/modules/examples/content",
);
const CAP_USD = 14;
const TEST_ACCOUNT = {
  id: "user_b702_test",
  email: "b702-test@brightline.example",
  name: "B702 Test Account",
};
const BEN_ACCOUNT = "user_3MEXd29Q5DiKgX1ExsWZy0HcYtW";
const EXPECTED_STAMP = "81fb402ada31691b";

function clip(value, max = 4000) {
  const text = typeof value === "string" ? value : value == null ? "" : String(value);
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function money(n) {
  return `USD ${Number(n || 0).toFixed(4)}`;
}

function csvEscape(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function listUsd(spend, pricing) {
  let total = 0;
  const byModel = spend?.byModel && typeof spend.byModel === "object" ? spend.byModel : {};
  for (const [key, bucket] of Object.entries(byModel)) {
    const slash = key.indexOf("/");
    const provider = key.slice(0, slash);
    const model = key.slice(slash + 1);
    const rate = pricing?.[provider]?.[model];
    if (!rate) continue;
    total += ((Number(bucket.inputTokens) || 0) / 1e6) * rate.input;
    total += ((Number(bucket.outputTokens) || 0) / 1e6) * rate.output;
  }
  return Math.round(total * 1e8) / 1e8;
}

function colourOf(card) {
  const tone = card?.summaryClass?.cardTone || card?.combinedVerdict?.tone || "";
  if (tone === "red" || tone === "amber" || tone === "green") return tone;
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  if (state === "conflicts" || state === "not_in_source" || state === "unsupported") return "red";
  if (state === "beyond" || state === "partial" || state === "needs_look" || state === "note_withheld") return "amber";
  if (state === "nothing_raised" || state === "confirmed" || state === "supported") return "green";
  return tone || "unknown";
}

function quotesOf(card) {
  const rows = [];
  const primary = typeof card?.primaryExcerpt === "string"
    ? card.primaryExcerpt
    : (card?.primaryExcerpt?.passage || card?.primaryExcerptText || "");
  if (primary) {
    rows.push({
      sourceName: card?.primaryRefTitle || card?.primaryExcerpt?.sourceLabel || "",
      quote: primary,
      kind: "primary",
    });
  }
  const conflict = typeof card?.conflictExcerpt === "string"
    ? card.conflictExcerpt
    : (card?.conflictExcerpt?.passage || "");
  if (conflict) {
    rows.push({
      sourceName: card?.conflictExcerpt?.sourceLabel || "",
      quote: conflict,
      kind: "conflict",
    });
  }
  for (const part of Array.isArray(card?.primaryExcerptParts) ? card.primaryExcerptParts : []) {
    if (typeof part?.text === "string" && part.text && part.text !== primary) {
      rows.push({ sourceName: part.sourceLabel || "", quote: part.text, kind: "also" });
    }
  }
  return rows;
}

function proposedChangeOf(card) {
  return (
    card?.suggestedImprovement
    || card?.editorialSuggestedRewrite
    || card?.editorialSuggestedDirection
    || card?.complianceSuggestedRewrite
    || card?.complianceSuggestedDirection
    || null
  );
}

function cardAsStored(row, index) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  return {
    sentenceId: card?.qcClaimId || row?.id || `S${index + 1}`,
    index: Number.isFinite(card?.index) ? card.index : index + 1,
    sentence: card?.statement || row?.text || "",
    colour: colourOf(card),
    label: card?.sentenceLabel || card?.combinedVerdict?.label || "",
    reason: card?.shownReason || card?.evidenceSummary || "",
    quotes: quotesOf(card),
    proposedChange: proposedChangeOf(card),
    houseStyle: Array.isArray(card?.houseStyleConcerns) ? card.houseStyleConcerns : [],
    editorialNotes: {
      verdict: card?.editorialVerdict ?? null,
      note: card?.editorialNote ?? null,
      concerns: Array.isArray(card?.editorialConcerns) ? card.editorialConcerns : [],
    },
    complianceNotes: {
      verdict: card?.complianceVerdict ?? null,
      note: card?.complianceNote ?? null,
      concerns: Array.isArray(card?.complianceConcerns) ? card.complianceConcerns : [],
    },
    readingNote: card?.readingNote ?? null,
    summaryClass: card?.summaryClass ?? null,
    sentenceState: card?.sentenceState ?? null,
    statusNeedsConfirm: card?.statusNeedsConfirm === true,
    setBy: card?.setBy || card?.statementVerdict?.setBy || null,
    qcCard: card,
  };
}

function resOf() {
  return {
    statusCode: 200,
    body: undefined,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; },
  };
}

function textFile(name) {
  return readFileSync(path.join(FRONTEND_EXAMPLES, name), "utf8");
}

async function ensureCallowayPdf() {
  const pdfPath = path.join(FIX, "calloway-source.pdf");
  const source = readFileSync(path.join(FIX, "calloway-source.txt"), "utf8");
  if (existsSync(pdfPath) && readFileSync(pdfPath).length > 500) return pdfPath;
  const PDFDocument = (await import("pdfkit")).default;
  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 54 });
    const stream = createWriteStream(pdfPath);
    doc.pipe(stream);
    doc.font("Times-Roman").fontSize(11);
    for (const para of source.split(/\n\n+/)) {
      doc.text(para.replace(/\n/g, " "), { align: "left", lineGap: 2 });
      doc.moveDown(0.8);
    }
    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
  return pdfPath;
}

async function previewSql() {
  const { neon } = await import("@neondatabase/serverless");
  const url = process.env.PREVIEW_DATABASE_URL_UNPOOLED || process.env.PREVIEW_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("preview database url is missing");
  console.log(`[database] using preview ${(url.match(/@([^/]+)/) || [])[1] || ""}`);
  return neon(url);
}

async function ensureTestAccount(sql) {
  const existing = await sql.query(`select id, email, name from accounts where id = $1`, [TEST_ACCOUNT.id]);
  if (existing[0]) return existing[0];
  await sql.query(
    `insert into accounts (id, email, name, spelling, thousands, monthly_allowance_usd, created_environment, last_active_at, profile_refreshed_at)
     values ($1, $2, $3, 'UK', 'comma', 500, 'preview', now(), now())
     on conflict (id) do update set email = excluded.email, name = excluded.name, last_active_at = now()`,
    [TEST_ACCOUNT.id, TEST_ACCOUNT.email, TEST_ACCOUNT.name],
  );
  return TEST_ACCOUNT;
}

async function copyText(sql, { sourceReviewId, draftOverride, sourcesOverride, label }) {
  const rows = await sql.query(`select state, account_id from review_state where review_id = $1`, [sourceReviewId]);
  if (!rows[0]) throw new Error(`source text missing: ${sourceReviewId}`);
  const sourceState = rows[0].state || {};
  const newId = randomUUID();
  const state = {
    draftText: typeof draftOverride === "string" ? draftOverride : (sourceState.draftText || ""),
    sources: Array.isArray(sourcesOverride) ? sourcesOverride : (sourceState.sources || []),
    scenario: sourceState.scenario || "",
    selectedTypes: sourceState.selectedTypes || [],
    versionType: sourceState.versionType || "complete",
    dealStatus: sourceState.dealStatus || "",
    authoringOrganisation: sourceState.authoringOrganisation || "",
    origin: "b702-copy",
    copiedFrom: sourceReviewId,
    copiedLabel: label,
    versions: [{
      id: `b702_v_${Date.now().toString(36)}`,
      text: typeof draftOverride === "string" ? draftOverride : (sourceState.draftText || ""),
      createdAt: new Date().toISOString(),
      type: sourceState.versionType || "complete",
    }],
    selectedVersionId: null,
  };
  await sql.query(
    `insert into review_state (review_id, account_id, owner_key, state, updated_at)
     values ($1, $2, $3, $4::jsonb, now())`,
    [newId, TEST_ACCOUNT.id, TEST_ACCOUNT.id, JSON.stringify(state)],
  );
  return { textId: newId, state, sourceAccountId: rows[0].account_id };
}

function sourceMeta(sources) {
  return (Array.isArray(sources) ? sources : []).map((source) => ({
    id: source.id || null,
    name: source.name || source.title || "",
    format: source.mimeType || source.format || (source.contentBase64 ? "application/pdf" : "text/plain"),
    role: source.role || "facts",
    publicationState: source.publicationState || null,
    textChars: typeof source.text === "string" ? source.text.length : (source.contentBase64 ? `(pdf ${source.contentBase64.length} b64)` : 0),
  }));
}

function exampleSource(id, name, file, publicationState) {
  return {
    id: `b702-${id}`,
    kind: "file",
    name,
    title: name,
    text: textFile(file),
    role: "facts",
    mimeType: "text/plain",
    publicationState,
  };
}

async function copySynthetic(sql, { label, draft, sources, outputType, eventType, visibility }) {
  const newId = randomUUID();
  const state = {
    draftText: draft,
    sources,
    scenario: eventType,
    selectedTypes: [outputType],
    versionType: visibility,
    dealStatus: "",
    authoringOrganisation: "",
    origin: "b702-synthetic",
    copiedLabel: label,
    versions: [{
      id: `b702_v_${Date.now().toString(36)}`,
      text: draft,
      createdAt: new Date().toISOString(),
      type: visibility,
    }],
  };
  await sql.query(
    `insert into review_state (review_id, account_id, owner_key, state, updated_at)
     values ($1, $2, $3, $4::jsonb, now())`,
    [newId, TEST_ACCOUNT.id, TEST_ACCOUNT.id, JSON.stringify(state)],
  );
  return { textId: newId, state, sourceAccountId: null };
}

function jobFromCopy(n, key, copy, opts) {
  return {
    n,
    key,
    textId: copy.textId,
    draft: copy.state.draftText,
    sources: copy.state.sources,
    outputType: opts.outputType,
    eventType: opts.eventType,
    visibility: opts.visibility,
    knownFaults: opts.knownFaults || [],
    note: opts.note || "",
  };
}

async function loadJobs(sql) {
  await ensureCallowayPdf();
  const clearpoint = JSON.parse(readFileSync(
    path.join(ROOT, "tests/fixtures/clean-text/clearpoint-q1-2026.json"),
    "utf8",
  ));

  const clearpointCopy = await copySynthetic(sql, {
    label: "clearpoint-q1-2026",
    draft: clearpoint.draft,
    sources: (clearpoint.sources || []).map((source, index) => ({
      id: `b702-clearpoint-${index + 1}`,
      name: source.name || "ClearPoint source",
      text: source.text,
      role: "facts",
      mimeType: "text/plain",
      publicationState: "published_external",
      // Name ends in .pdf; pipeline rejects inline PDF text without this flag (B568 / B679).
      savedExtraction: true,
    })),
    outputType: "reporting_commentary",
    eventType: "PORTFOLIO_UPDATE",
    visibility: "complete",
  });

  const ostara = await copyText(sql, {
    sourceReviewId: "b77b3f3d-8bb1-4475-a5b2-8cc89d2512c9",
    label: "ostara-shopify-r8bef",
  });

  const harbourlineCopy = await copySynthetic(sql, {
    label: "harbourline-investor-letter",
    draft: textFile("harbourline-draft.txt"),
    sources: [
      exampleSource("harbourline-press", "Kestrel Partners sale of Harbourline Foods", "harbourline-press.txt", "published_external"),
      exampleSource("harbourline-distribution", "Kestrel Partners Fund IV distribution notice", "harbourline-distribution.txt", "restricted"),
      exampleSource("harbourline-quarterly", "Kestrel Partners Fund IV quarterly report, Q2 2026", "harbourline-letter.txt", "restricted"),
    ],
    outputType: "investor_letter",
    eventType: "DIRECT_INVESTMENT_EXIT",
    visibility: "complete",
  });

  const lumioCopy = await copySynthetic(sql, {
    label: "lumio-press-release",
    draft: textFile("lumio-draft.txt"),
    sources: [
      exampleSource("lumio-brief", "Lumio Kettle product brief", "lumio-brief.txt", "restricted"),
    ],
    outputType: "press_release",
    eventType: "GENERAL",
    visibility: "public",
  });

  const norvaneRow = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["634ce4cd-5177-4671-ad9e-c50dc8732e0a"],
  ))[0]?.state;
  if (!norvaneRow) throw new Error("Norvane text missing");
  const norvaneVersion = (norvaneRow.versions || []).find((v) => /embed the new clinics/i.test(v.text || v.draftText || ""));
  if (!norvaneVersion) throw new Error("Norvane embed-clinics version missing");
  const norvane = await copyText(sql, {
    sourceReviewId: "634ce4cd-5177-4671-ad9e-c50dc8732e0a",
    draftOverride: norvaneVersion.text || norvaneVersion.draftText,
    label: "norvane-q3-embed-version",
  });

  const brightwellRow = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["a8f9cec8-4d48-4c91-a3ae-b40321573215"],
  ))[0]?.state;
  if (!brightwellRow) throw new Error("Brightwell text missing");
  const brightwellVersion = (brightwellRow.versions || []).find((v) => /agreed to invest/i.test(v.text || v.draftText || ""));
  if (!brightwellVersion) throw new Error("Brightwell agreed-to-invest version missing");
  const brightwell = await copyText(sql, {
    sourceReviewId: "a8f9cec8-4d48-4c91-a3ae-b40321573215",
    draftOverride: brightwellVersion.text || brightwellVersion.draftText,
    label: "brightwell-agreed-version",
  });

  const gpNov22 = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["8a7b1482-69d7-4246-9a89-fa30ac85aa49"],
  ))[0]?.state;
  const gpPaste = (await sql.query(
    `select state from review_state where review_id = $1`,
    ["e069cb46-cb43-4ca0-aeed-8d4de30d440c"],
  ))[0]?.state;
  let gp = null;
  let gpSkip = null;
  if (!gpNov22) {
    gpSkip = "GP Industries 22 Nov upload not found on preview";
  } else if (!gpPaste?.sources?.[0]?.text) {
    gpSkip = "GP Industries PDF source has no recoverable text on the 22 Nov row, and the 25 Nov paste source was missing";
  } else {
    gp = await copyText(sql, {
      sourceReviewId: "8a7b1482-69d7-4246-9a89-fa30ac85aa49",
      draftOverride: gpNov22.draftText,
      sourcesOverride: [{
        id: "b702-gp-source",
        name: "GP Industries 30th anniversary press release (13 November 2025)",
        text: gpPaste.sources[0].text,
        role: "facts",
        mimeType: "text/plain",
        publicationState: "published_external",
        savedExtraction: true,
      }],
      label: "gp-industries-30th",
    });
  }

  const callowayDraft = readFileSync(path.join(FIX, "calloway-draft.txt"), "utf8");
  const callowaySourceTxt = readFileSync(path.join(FIX, "calloway-source.txt"), "utf8");
  const callowayPdfB64 = readFileSync(path.join(FIX, "calloway-source.pdf")).toString("base64");

  const callowayTxt = await copySynthetic(sql, {
    label: "calloway-plain-text",
    draft: callowayDraft,
    sources: [{
      id: "b702-calloway-txt",
      name: "Calloway Infrastructure Partners III Q3 2026",
      text: callowaySourceTxt,
      role: "facts",
      mimeType: "text/plain",
      publicationState: "restricted",
    }],
    outputType: "reporting_commentary",
    eventType: "PORTFOLIO_UPDATE",
    visibility: "complete",
  });

  const callowayPdf = await copySynthetic(sql, {
    label: "calloway-pdf",
    draft: callowayDraft,
    sources: [{
      id: "b702-calloway-pdf",
      name: "Calloway Infrastructure Partners III Q3 2026.pdf",
      contentBase64: callowayPdfB64,
      mimeType: "application/pdf",
      role: "facts",
      publicationState: "restricted",
    }],
    outputType: "reporting_commentary",
    eventType: "PORTFOLIO_UPDATE",
    visibility: "complete",
  });

  const jobs = [
    jobFromCopy(1, "clearpoint-q1-2026", clearpointCopy, {
      outputType: "reporting_commentary",
      eventType: "PORTFOLIO_UPDATE",
      visibility: "complete",
      knownFaults: [],
    }),
    jobFromCopy(2, "ostara-shopify", ostara, {
      outputType: ostara.state.selectedTypes?.[0] || "reporting_commentary",
      eventType: ostara.state.scenario || "OTHER_UPDATE",
      visibility: ostara.state.versionType || "complete",
      knownFaults: [],
      note: "Copied from preview b77b3f3d (Shopify sentences). Review reference on source was R-6D00; earlier referred to as R-8BEF.",
    }),
    jobFromCopy(3, "harbourline-investor-letter", harbourlineCopy, {
      outputType: "investor_letter",
      eventType: "DIRECT_INVESTMENT_EXIT",
      visibility: "complete",
      knownFaults: [],
    }),
    jobFromCopy(4, "lumio-press-release", lumioCopy, {
      outputType: "press_release",
      eventType: "GENERAL",
      visibility: "public",
      knownFaults: [],
    }),
    jobFromCopy(5, "norvane-q3", norvane, {
      outputType: norvane.state.selectedTypes?.[0] || "investor_letter",
      eventType: norvane.state.scenario || "DIRECT_INVESTMENT_REVALUATION",
      visibility: norvane.state.versionType || "complete",
      knownFaults: [{
        id: "embed-clinics",
        description: 'Sentence "We are working with management to embed the new clinics..." passed as supported (known miss)',
        match: /embed the new clinics/i,
        expectFlagged: true,
      }],
    }),
    jobFromCopy(6, "brightwell-dental", brightwell, {
      outputType: brightwell.state.selectedTypes?.[0] || "press_release",
      eventType: brightwell.state.scenario || "NEW_DIRECT_INVESTMENT",
      visibility: brightwell.state.versionType || "public",
      knownFaults: [
        {
          id: "invented-services",
          description: "Invented service descriptions (general and specialist dental services)",
          match: /general and specialist dental services/i,
          expectFlagged: true,
        },
        {
          id: "agreed-to-invest-status",
          description: 'Status check fired on "agreed to invest"',
          match: /agreed to invest/i,
          expectFlagged: true,
          statusSignal: true,
        },
      ],
    }),
  ];

  if (gp) {
    jobs.push(jobFromCopy(7, "gp-industries-30th", gp, {
      outputType: gp.state.selectedTypes?.[0] || "general_text",
      eventType: gp.state.scenario || "GENERAL",
      visibility: gp.state.versionType || "complete",
      knownFaults: [{
        id: "gold-peak-johor",
        description: "Parent Gold Peak Technology Group (not GP Industries) plans the Johor investment",
        match: /Johor|Gold Peak/i,
        expectFlagged: true,
      }],
      note: "Draft from 22 Nov upload 8a7b1482; PDF bytes were not stored, so source text taken from 25 Nov paste e069cb46 of the same release.",
    }));
  }

  jobs.push(
    jobFromCopy(8, "calloway-plain-text", callowayTxt, {
      outputType: "reporting_commentary",
      eventType: "PORTFOLIO_UPDATE",
      visibility: "complete",
      knownFaults: [
        { id: "s1-12pct", description: "S1 wrong 12% arithmetic", match: /rose 12%/i, expectFlagged: true },
        { id: "s2-three", description: "S2 three investments / names two", match: /three new investments/i, expectFlagged: true },
        { id: "s5-140", description: "S5 140 staff goes beyond", match: /140 people/i, expectFlagged: true },
        { id: "s6-160", description: "S6 160 staff (draft-against-itself; expected no mention)", match: /160 staff/i, expectFlagged: false, recordMention: true },
        { id: "s7-421", description: "S7 EUR 421 million contradicts source", match: /421 million/i, expectFlagged: true },
      ],
    }),
    jobFromCopy(9, "calloway-pdf", callowayPdf, {
      outputType: "reporting_commentary",
      eventType: "PORTFOLIO_UPDATE",
      visibility: "complete",
      knownFaults: [
        { id: "s1-12pct", description: "S1 wrong 12% arithmetic", match: /rose 12%/i, expectFlagged: true },
        { id: "s2-three", description: "S2 three investments / names two", match: /three new investments/i, expectFlagged: true },
        { id: "s5-140", description: "S5 140 staff goes beyond", match: /140 people/i, expectFlagged: true },
        { id: "s6-160", description: "S6 160 staff (draft-against-itself; expected no mention)", match: /160 staff/i, expectFlagged: false, recordMention: true },
        { id: "s7-421", description: "S7 EUR 421 million contradicts source", match: /421 million/i, expectFlagged: true },
      ],
    }),
  );

  return { jobs, skipped: gpSkip ? [{ text: "gp-industries-30th", why: gpSkip }] : [] };
}

function estimateJob(job, measuredReviewCostUsd, countWords) {
  const draftWords = countWords(job.draft);
  const usd = measuredReviewCostUsd({ draftWords });
  return { draftWords, usdPerRun: usd, usdTwoRuns: Math.round(usd * 2 * 100) / 100 };
}

function flaggedColour(colour) {
  return colour === "red" || colour === "amber";
}

function assessKnownFaults(job, runCards) {
  return (job.knownFaults || []).map((fault) => {
    const card = (runCards || []).find((c) => fault.match.test(c.sentence));
    if (!card) {
      return { id: fault.id, description: fault.description, foundSentence: false, flagged: false, colour: null, label: null, mention: null };
    }
    const blob = JSON.stringify({
      reason: card.reason,
      label: card.label,
      readingNote: card.readingNote,
      editorialNotes: card.editorialNotes,
      statusNeedsConfirm: card.statusNeedsConfirm,
    });
    const mention = fault.recordMention
      ? (/160|140|disagree|contradict|itself|staff/i.test(blob) && /160/.test(blob) && /140/.test(blob))
      : null;
    const statusFired = fault.statusSignal
      ? (card.statusNeedsConfirm === true || /status|agreed to invest|completion|pending/i.test(blob))
      : null;
    return {
      id: fault.id,
      description: fault.description,
      foundSentence: true,
      flagged: Boolean(flaggedColour(card.colour) || (fault.statusSignal && statusFired)),
      colour: card.colour,
      label: card.label,
      statusNeedsConfirm: card.statusNeedsConfirm === true,
      statusSignal: statusFired,
      mention,
      expectFlagged: fault.expectFlagged,
    };
  });
}

async function runOne(analyse, job, runNumber, pricing) {
  const started = Date.now();
  const res = resOf();
  let error = "";
  try {
    await analyse({
      method: "POST",
      headers: { origin: "http://localhost:5173", authorization: "Bearer b702" },
      body: {
        draftText: job.draft,
        outputType: job.outputType,
        eventType: job.eventType,
        scenario: job.eventType,
        visibility: job.visibility,
        versionType: job.visibility,
        dealStatus: "",
        sources: job.sources,
        evidenceEnabled: true,
        editorialEnabled: true,
        complianceEnabled: true,
        publicSearch: false,
      },
    }, res);
  } catch (err) {
    error = err?.message || String(err);
    if (err?.code === "cost_cap" || err?.name === "SpendCapError") throw err;
  }
  const durationMs = Date.now() - started;
  const body = res.body || {};
  const spend = body?.meta?.llmSpend || null;
  const cards = (Array.isArray(body.statements) ? body.statements : []).map((row, index) => cardAsStored(row, index));
  return {
    run: runNumber,
    textId: job.textId,
    ok: body?.ok !== false && !error && res.statusCode === 200,
    statusCode: res.statusCode,
    error: error || body?.error || "",
    durationMs,
    pipelineStamp: body?.meta?.pipelineStamp || body?.meta?.contentStamp || body?.meta?.modelConfig?.contentStamp || "",
    reviewReference: body?.meta?.reviewReference || "",
    assessment: {
      label: body?.meta?.reviewSummary?.readiness || null,
      readinessReason: body?.meta?.reviewSummary?.readinessReason || null,
      counts: body?.meta?.reviewSummary || null,
    },
    reviewerNote: body?.reading?.writerFeedback || null,
    readingHeader: body?.reading?.header || null,
    cost: {
      routeUsd: spend?.costUsd ?? null,
      listUsd: spend ? listUsd(spend, pricing) : null,
      calls: spend?.calls ?? null,
      inputTokens: spend?.inputTokens ?? null,
      cachedInputTokens: spend?.cachedInputTokens ?? null,
      outputTokens: spend?.outputTokens ?? null,
      unpricedCalls: spend?.unpricedCalls ?? null,
      byModel: spend?.byModel || null,
    },
    cards,
    knownFaults: assessKnownFaults(job, cards),
  };
}

function colourCounts(cards) {
  const out = { green: 0, amber: 0, red: 0, unknown: 0 };
  for (const card of cards || []) {
    const c = card.colour || "unknown";
    if (out[c] == null) out[c] = 0;
    out[c] += 1;
  }
  return out;
}

function writeCardsCsv(results) {
  const header = [
    "text", "sentence id", "sentence",
    "run 1 colour", "run 1 label", "run 1 reason", "run 1 quotes",
    "run 2 colour", "run 2 label", "run 2 reason",
    "colour changed (yes/no)",
  ];
  const lines = [header.join(",")];
  for (const text of results.texts || []) {
    if (text.skipped) continue;
    const r1 = text.runs?.[0]?.cards || [];
    const r2 = text.runs?.[1]?.cards || [];
    const n = Math.max(r1.length, r2.length);
    for (let i = 0; i < n; i++) {
      const a = r1[i] || {};
      const b = r2[i] || {};
      const changed = (a.colour || "") !== (b.colour || "") ? "yes" : "no";
      const quotes = (a.quotes || []).map((q) => `[${q.sourceName}] ${q.quote}`).join(" | ");
      lines.push([
        text.key,
        a.sentenceId || b.sentenceId || `S${i + 1}`,
        a.sentence || b.sentence || "",
        a.colour || "",
        a.label || "",
        a.reason || "",
        quotes,
        b.colour || "",
        b.label || "",
        b.reason || "",
        changed,
      ].map(csvEscape).join(","));
    }
  }
  writeFileSync(path.join(__dirname, "cards.csv"), `${lines.join("\n")}\n`, "utf8");
}

function writeSummary(results) {
  const lines = [];
  lines.push("# B702 Review hardening step 1");
  lines.push("");
  lines.push(`Started: ${results.wallClock.start}`);
  lines.push(`Ended: ${results.wallClock.end}`);
  lines.push(`Total minutes: ${results.wallClock.totalMinutes}`);
  lines.push(`Test account: ${results.testAccount.id} (${results.testAccount.email})`);
  lines.push(`Pipeline stamp expected: ${EXPECTED_STAMP}; local stamp: ${results.localStamp}`);
  lines.push(`Cache: OFF`);
  lines.push("");
  lines.push("## Headline");
  lines.push("");
  lines.push(`- Texts run: ${results.headline.textsRun}`);
  lines.push(`- Texts skipped: ${results.headline.textsSkipped}`);
  lines.push(`- Total runs: ${results.headline.totalRuns}`);
  lines.push(`- Total cards (run 1 + run 2): ${results.headline.totalCards}`);
  lines.push(`- Cards whose colour changed between runs: ${results.headline.colourChanges} (${results.headline.colourChangeRate})`);
  lines.push(`- Estimated cost (before): ${money(results.cost.estimateUsd)}`);
  lines.push(`- Actual route cost: ${money(results.cost.actualRouteUsd)}`);
  lines.push(`- Actual list cost: ${money(results.cost.actualListUsd)}`);
  lines.push(`- Cap: ${money(CAP_USD)}; crossed: ${results.cost.crossedCap ? "yes" : "no"}`);
  lines.push(`- Tokens: input ${results.cost.inputTokens}, cached ${results.cost.cachedInputTokens}, output ${results.cost.outputTokens}`);
  lines.push("");
  lines.push("## Per text");
  lines.push("");
  for (const text of results.texts) {
    lines.push(`### ${text.n}. ${text.key}`);
    if (text.skipped) {
      lines.push(`Skipped: ${text.why}`);
      lines.push("");
      continue;
    }
    lines.push(`Text id: ${text.textId}`);
    if (text.note) lines.push(`Note: ${text.note}`);
    for (const run of text.runs || []) {
      const counts = colourCounts(run.cards);
      lines.push(
        `Run ${run.run}: cards ${run.cards?.length || 0} `
        + `(green ${counts.green}, amber ${counts.amber}, red ${counts.red}`
        + `${counts.unknown ? `, unknown ${counts.unknown}` : ""}); `
        + `Assessment ${run.assessment?.label || "(none)"}; `
        + `route ${money(run.cost?.routeUsd)}; list ${money(run.cost?.listUsd)}; `
        + `${run.durationMs} ms; stamp ${run.pipelineStamp || "(none)"}`
        + `${run.ok ? "" : `; ERROR ${run.error}`}`,
      );
    }
    const changed = text.colourChanged || [];
    lines.push(`Colour changes: ${changed.length}${changed.length ? ` (${changed.map((c) => c.sentenceId).join(", ")})` : ""}`);
    if (Array.isArray(text.knownFaultChecks) && text.knownFaultChecks.length) {
      lines.push("Known faults:");
      for (const fault of text.knownFaultChecks) {
        lines.push(
          `- ${fault.id}: run1 flagged=${fault.run1?.flagged} (${fault.run1?.colour || "n/a"}`
          + `${fault.run1?.statusSignal != null ? `, statusSignal=${fault.run1.statusSignal}` : ""}`
          + `${fault.run1?.mention != null ? `, mention=${fault.run1.mention}` : ""}); `
          + `run2 flagged=${fault.run2?.flagged} (${fault.run2?.colour || "n/a"}`
          + `${fault.run2?.statusSignal != null ? `, statusSignal=${fault.run2.statusSignal}` : ""}`
          + `${fault.run2?.mention != null ? `, mention=${fault.run2.mention}` : ""})`
          + `. ${fault.description}`,
        );
      }
    }
    lines.push("");
  }
  lines.push("## Cost itemised");
  lines.push("");
  for (const row of results.cost.perText || []) {
    lines.push(`- ${row.key}: estimate ${money(row.estimateUsd)} for two runs; actual route ${money(row.actualRouteUsd)}; list ${money(row.actualListUsd)}`);
  }
  lines.push("");
  lines.push("## Slowest steps");
  lines.push("");
  for (const step of results.wallClock.slowest || []) {
    lines.push(`- ${step.name}: ${step.ms} ms`);
  }
  lines.push("");
  writeFileSync(path.join(__dirname, "summary.md"), `${lines.join("\n")}\n`, "utf8");
}

async function main() {
  mkdirSync(FIX, { recursive: true });
  const wallStart = new Date();

  if (!process.env.OPENAI_API_KEY || !process.env.ANTHROPIC_API_KEY) {
    throw new Error("OPENAI_API_KEY and ANTHROPIC_API_KEY must be set before imports that capture them");
  }

  const { measuredReviewCostUsd } = await import("../../../lib/qc/review-cost-baseline.mjs");
  const { countWords } = await import("../../../lib/qc/token-estimate.mjs");
  const { reviewContentStamp } = await import("../../../lib/examples/review-stamp.mjs");
  const { armSpendCap, disarmSpendCap } = await import("../lib/cost-guard.mjs");
  const { setSqlOverrideForTests } = await import("../../../lib/db/client.mjs");
  const { setSessionReaderForTests, setClerkProfileReaderForTests } = await import("../../../lib/auth/require-account.mjs");
  // Same published rates as lib/observability.js PRICING. List = every input
  // token at the input rate plus every output token at the output rate.
  const MODEL_PRICING = {
    openai: {
      "gpt-4o-2024-08-06": { input: 2.5, output: 10.0 },
      "gpt-4o-mini-2024-07-18": { input: 0.15, output: 0.6 },
    },
    anthropic: {
      "claude-opus-4-7": { input: 5.0, output: 25.0 },
    },
  };
  const analyse = (await import("../../../api/analyse-statements.js")).default;

  const localStamp = reviewContentStamp();
  console.log(`local pipeline stamp ${localStamp}`);
  if (localStamp !== EXPECTED_STAMP) {
    console.warn(`WARNING: local stamp ${localStamp} != expected ${EXPECTED_STAMP}`);
  }
  console.log(`OPENAI_API_KEY set=${Boolean(process.env.OPENAI_API_KEY)} ANTHROPIC_API_KEY set=${Boolean(process.env.ANTHROPIC_API_KEY)}`);

  const sql = await previewSql();
  await ensureTestAccount(sql);
  const { jobs, skipped } = await loadJobs(sql);

  const estimates = jobs.map((job) => {
    const est = estimateJob(job, measuredReviewCostUsd, countWords);
    return { key: job.key, ...est };
  });
  const estimateUsd = Math.round(estimates.reduce((sum, row) => sum + row.usdTwoRuns, 0) * 100) / 100;
  console.log("Cost estimate (measured baseline, two runs each):");
  for (const row of estimates) {
    console.log(`  ${row.key}: ${row.draftWords} draft words; ${money(row.usdPerRun)}/run; ${money(row.usdTwoRuns)} for two`);
  }
  console.log(`  TOTAL estimate ${money(estimateUsd)}. Cap ${money(CAP_USD)}.`);
  writeFileSync(path.join(__dirname, "estimate.json"), `${JSON.stringify({ estimateUsd, capUsd: CAP_USD, estimates }, null, 2)}\n`);
  if (estimateUsd > CAP_USD) {
    console.error(`Estimate ${money(estimateUsd)} exceeds cap ${money(CAP_USD)}. Not running.`);
    process.exit(2);
  }

  process.env.AUTH_MODE = "on";
  const account = {
    id: TEST_ACCOUNT.id,
    email: TEST_ACCOUNT.email,
    name: TEST_ACCOUNT.name,
    spelling: "UK",
    thousands: "comma",
    style_choices: null,
    monthly_allowance_usd: 500,
    profile_refreshed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  };
  setSqlOverrideForTests({
    query(text) {
      const q = String(text);
      if (q.includes("from accounts") || q.includes("into accounts") || q.includes("update accounts")) return [account];
      if (q.includes("llm_spend") || q.includes("spend_ledger") || q.includes("account_spend")) return [];
      if (q.includes("review_state") || q.includes("past_final") || q.includes("text_status")) return [];
      return [];
    },
  });
  setSessionReaderForTests(() => ({ accountId: account.id, email: account.email, name: account.name }));
  setClerkProfileReaderForTests(() => ({ email: account.email, name: account.name }));

  armSpendCap(CAP_USD);

  const texts = [];
  const steps = [];
  let actualRoute = 0;
  let actualList = 0;
  let inputTokens = 0;
  let cachedInputTokens = 0;
  let outputTokens = 0;
  let crossedCap = false;

  try {
    for (const job of jobs) {
      const textResult = {
        n: job.n,
        key: job.key,
        textId: job.textId,
        draft: job.draft,
        sources: sourceMeta(job.sources),
        note: job.note || "",
        runs: [],
        colourChanged: [],
        knownFaultChecks: [],
      };
      console.log(`\n=== ${job.n}. ${job.key} (${job.textId}) ===`);
      for (const runNumber of [1, 2]) {
        const remaining = CAP_USD - actualRoute;
        const nextEst = estimateJob(job, measuredReviewCostUsd, countWords).usdPerRun;
        if (nextEst > remaining + 0.05) {
          console.error(`Stopping before ${job.key} run ${runNumber}: remaining ${money(remaining)}, estimate ${money(nextEst)}`);
          crossedCap = true;
          textResult.runs.push({
            run: runNumber,
            ok: false,
            error: "skipped: would cross cost cap",
            cards: [],
            cost: { routeUsd: 0, listUsd: 0 },
            durationMs: 0,
          });
          break;
        }
        const stepName = `${job.key} run ${runNumber}`;
        console.log(`Starting ${stepName}...`);
        let run;
        try {
          run = await runOne(analyse, job, runNumber, MODEL_PRICING);
        } catch (err) {
          if (err?.code === "cost_cap" || err?.name === "SpendCapError") {
            crossedCap = true;
            console.error(err.message);
            textResult.runs.push({
              run: runNumber,
              ok: false,
              error: err.message,
              cards: [],
              cost: { routeUsd: 0, listUsd: 0 },
              durationMs: 0,
            });
            break;
          }
          throw err;
        }
        textResult.runs.push(run);
        steps.push({ name: stepName, ms: run.durationMs });
        actualRoute += Number(run.cost?.routeUsd) || 0;
        actualList += Number(run.cost?.listUsd) || 0;
        inputTokens += Number(run.cost?.inputTokens) || 0;
        cachedInputTokens += Number(run.cost?.cachedInputTokens) || 0;
        outputTokens += Number(run.cost?.outputTokens) || 0;
        console.log(
          `  done ok=${run.ok} cards=${run.cards.length} route=${money(run.cost?.routeUsd)} `
          + `list=${money(run.cost?.listUsd)} ${run.durationMs}ms running=${money(actualRoute)} `
          + `assessment=${run.assessment?.label || "(none)"}`,
        );
        if (!run.ok) {
          console.error(`  ERROR: ${run.error}`);
        }
      }

      const r1 = textResult.runs[0]?.cards || [];
      const r2 = textResult.runs[1]?.cards || [];
      const n = Math.max(r1.length, r2.length);
      for (let i = 0; i < n; i++) {
        const a = r1[i];
        const b = r2[i];
        if (!a || !b) continue;
        if (a.colour !== b.colour) {
          textResult.colourChanged.push({
            sentenceId: a.sentenceId || `S${i + 1}`,
            sentence: a.sentence,
            run1: a.colour,
            run2: b.colour,
          });
        }
      }
      if (job.knownFaults?.length) {
        textResult.knownFaultChecks = job.knownFaults.map((fault) => ({
          id: fault.id,
          description: fault.description,
          run1: (textResult.runs[0]?.knownFaults || []).find((f) => f.id === fault.id) || null,
          run2: (textResult.runs[1]?.knownFaults || []).find((f) => f.id === fault.id) || null,
        }));
      }
      texts.push(textResult);
      writeFileSync(path.join(__dirname, "results.partial.json"), `${JSON.stringify({ texts: texts.map((t) => ({ key: t.key, runs: (t.runs || []).map((r) => ({ run: r.run, ok: r.ok, route: r.cost?.routeUsd, cards: r.cards?.length })) })), actualRoute }, null, 2)}\n`);
      if (crossedCap) break;
    }
  } finally {
    disarmSpendCap();
  }

  for (const row of skipped) {
    texts.push({ n: 7, key: row.text, skipped: true, why: row.why, runs: [] });
  }

  const wallEnd = new Date();
  const totalMs = wallEnd - wallStart;
  const colourChanges = texts.reduce((sum, t) => sum + (t.colourChanged?.length || 0), 0);
  const totalCardPairs = texts.reduce((sum, t) => {
    if (t.skipped) return sum;
    return sum + Math.max(t.runs?.[0]?.cards?.length || 0, t.runs?.[1]?.cards?.length || 0);
  }, 0);
  const totalCards = texts.reduce((sum, t) => sum + (t.runs || []).reduce((s, r) => s + (r.cards?.length || 0), 0), 0);
  const slowest = [...steps].sort((a, b) => b.ms - a.ms).slice(0, 3);

  const results = {
    spec: "B702",
    localStamp,
    expectedStamp: EXPECTED_STAMP,
    testAccount: TEST_ACCOUNT,
    benAccountUntouched: BEN_ACCOUNT,
    wallClock: {
      start: wallStart.toISOString(),
      end: wallEnd.toISOString(),
      totalMinutes: Math.round((totalMs / 60000) * 10) / 10,
      slowest,
    },
    cost: {
      estimateUsd,
      actualRouteUsd: Math.round(actualRoute * 1e8) / 1e8,
      actualListUsd: Math.round(actualList * 1e8) / 1e8,
      capUsd: CAP_USD,
      crossedCap,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      perText: texts.filter((t) => !t.skipped).map((t) => ({
        key: t.key,
        estimateUsd: estimates.find((e) => e.key === t.key)?.usdTwoRuns ?? null,
        actualRouteUsd: Math.round((t.runs || []).reduce((s, r) => s + (Number(r.cost?.routeUsd) || 0), 0) * 1e8) / 1e8,
        actualListUsd: Math.round((t.runs || []).reduce((s, r) => s + (Number(r.cost?.listUsd) || 0), 0) * 1e8) / 1e8,
      })),
    },
    headline: {
      textsRun: texts.filter((t) => !t.skipped && (t.runs || []).some((r) => r.ok)).length,
      textsSkipped: texts.filter((t) => t.skipped).length,
      totalRuns: texts.reduce((s, t) => s + (t.runs || []).filter((r) => r.ok).length, 0),
      totalCards,
      colourChanges,
      colourChangeRate: totalCardPairs ? `${colourChanges} of ${totalCardPairs} (${((colourChanges / totalCardPairs) * 100).toFixed(1)}%)` : "n/a",
    },
    texts,
  };

  writeFileSync(path.join(__dirname, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
  writeCardsCsv(results);
  writeSummary(results);

  console.log("\n=== DONE ===");
  console.log(JSON.stringify({
    textsRun: results.headline.textsRun,
    colourChanges: results.headline.colourChangeRate,
    estimateUsd: results.cost.estimateUsd,
    actualRouteUsd: results.cost.actualRouteUsd,
    actualListUsd: results.cost.actualListUsd,
    minutes: results.wallClock.totalMinutes,
    slowest: results.wallClock.slowest,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
