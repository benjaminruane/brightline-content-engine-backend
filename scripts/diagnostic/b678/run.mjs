/**
 * B678. Read-only diagnosis. No model calls. Preview database only.
 * Loads three stored Reviews, records which step set each card, replays
 * the judge's note as the face, and checks the labelled corpus.
 *
 *   node scripts/diagnostic/b678/run.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { readFileSync as readEnvFile } from "node:fs";
import { loadLocalEnvFiles } from "../lib/env.mjs";
import { resolveScriptDatabaseUrl, printDatabaseTarget } from "../../../lib/db/local-target.mjs";
import { reviewReference } from "../../../lib/export/review-reference.mjs";
import { draftHeader } from "../../../lib/qc/reading-contract.mjs";
import { summariseReview } from "../../../lib/qc/review-summary.mjs";
import { fixedClaims } from "../../../lib/qc/figure-approximation.mjs";
import { decideTransactionStatus } from "../../../lib/qc/transaction-status.mjs";
import {
  checkAttributionClauses,
} from "../../../lib/qc/attribution-clause-check.mjs";
import { matcherNamedGaps, composeBackedAndGapReason } from "../../../lib/qc/b595-card-rules.mjs";
import { factCounts as backendFactCounts } from "../../../lib/qc/fact-passages.mjs";
import { verifyReuseSpans } from "../../../lib/qc/exit-gate.mjs";
import { statedPeriodMismatch } from "../../../lib/qc/period-mismatch.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "../../..");
const WANTED = ["R-6C86", "R-CA10", "R-1469"];
const LABEL = {
  conflicts: "Conflicts with the source",
  not_in_source: "Not in the source",
  beyond: "Goes beyond the source",
  partial: "Goes beyond the source",
  nothing_raised: "Nothing raised",
  nothing_to_raise: "Nothing raised",
  note_withheld: "Needs a look",
};

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function colourOf(state) {
  if (state === "conflicts" || state === "not_in_source") return "red";
  if (state === "nothing_raised" || state === "nothing_to_raise") return "green";
  if (!state) return "";
  return "amber";
}

function judgeFace(note) {
  if (!note || typeof note !== "object") {
    return { missing: true, bucket: "", state: "", label: "", reason: "" };
  }
  const bucket = typeof note.bucket === "string" ? note.bucket.trim().toLowerCase() : "";
  const reason = typeof note.text === "string" ? note.text : "";
  if (note.refused === true) {
    return { missing: false, bucket, state: "note_withheld", label: LABEL.note_withheld, reason };
  }
  if (bucket === "conflicts") return { missing: false, bucket, state: "conflicts", label: LABEL.conflicts, reason };
  if (bucket === "beyond") return { missing: false, bucket, state: "beyond", label: LABEL.beyond, reason };
  if (bucket === "none" || bucket === "wording") {
    return { missing: false, bucket, state: "nothing_raised", label: LABEL.nothing_raised, reason };
  }
  return { missing: false, bucket, state: "", label: "", reason, unknownBucket: true };
}

function snippet(text, index, len) {
  const body = String(text || "");
  const from = Math.max(0, index - 40);
  const to = Math.min(body.length, index + len + 40);
  return body.slice(from, to).replace(/\s+/g, " ").trim();
}

function patternHits(source) {
  const body = String(source || "");
  const patterns = [
    ["agreed to sell", /\b(?:agreed to sell|agreement to sell|has agreed to sell)\b/i],
    ["expected to complete", /\b(?:expected to complete|completion expected)\b/i],
    ["subject to", /\bsubject to\b/i],
    ["recommends", /\b(?:recommends?|recommended|proposes?|proposed|plans to|seek(?:s|ing)? approval)\b/i],
    ["source completed-sale phrase", /\b(?:completed the (?:sale|acquisition|transaction|investment)|transaction closed|closed (?:its |the )?(?:sale|acquisition|transaction))\b/i],
  ];
  return patterns.flatMap(([name, re]) => {
    const match = body.match(re);
    if (!match || match.index == null) return [];
    return [{ name, text: match[0], context: snippet(body, match.index, match[0].length) }];
  });
}

function claimHits(statement) {
  const body = String(statement || "");
  const patterns = [
    ["completed", /\b(?:completed|completion)\b/i],
    ["invested", /\b(?:has invested|have invested|invested in)\b/i],
    ["acquired", /\b(?:was acquired|were acquired|has acquired|have acquired)\b/i],
    ["approved", /\b(?:approved|approval|received approval)\b/i],
    ["sale", /\b(?:sold|sell|sale|exit|divest)\b/i],
  ];
  return patterns.flatMap(([name, re]) => {
    const match = body.match(re);
    if (!match) return [];
    return [{ name, text: match[0] }];
  });
}

function whitespaceDelta(snapshot, draft) {
  const a = typeof snapshot === "string" ? snapshot : null;
  const b = typeof draft === "string" ? draft : null;
  if (a == null || b == null) return { comparable: false };
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return {
    comparable: true,
    strictEqual: a === b,
    trimEqual: a.trim() === b.trim(),
    snapshotLength: a.length,
    draftLength: b.length,
    snapshotLeadingWhitespace: (a.match(/^\s*/) || [""])[0].length,
    draftLeadingWhitespace: (b.match(/^\s*/) || [""])[0].length,
    snapshotTrailingWhitespace: (a.match(/\s*$/) || [""])[0].length,
    draftTrailingWhitespace: (b.match(/\s*$/) || [""])[0].length,
    firstMismatchAt: a === b ? null : i,
    snapshotAround: a === b ? "" : snippet(a, i, 0),
    draftAround: a === b ? "" : snippet(b, i, 0),
  };
}

function factRow(cards) {
  return cards.map((card) => ({
    qcCard: card,
    readingFacts: card.readingFacts,
    facts: card.readingFacts,
    statement: card.statement,
    sourceCorpus: card.sourceCorpus || "",
    matchExplanations: card.matchExplanations,
    governingChoice: card.governingChoice,
    combinedVerdict: card.combinedVerdict,
    sentenceState: card.sentenceState,
  }));
}

function frontendFactMatch(fact, card) {
  const choice = card?.governingChoice;
  const governed = Boolean(choice && (choice.kind === "governs" || choice.kind === "neither"));
  const state = card?.combinedVerdict?.state || card?.sentenceState || "";
  const green = (choice && (choice.kind === "governs" || choice.kind === "neither") && choice.cleared === true)
    || state === "nothing_raised"
    || state === "nothing_to_raise";
  if (governed && !green && fact?.kind === "figure") return false;
  if (fact?.status === "matched") return true;
  return green && fact?.status === "matched_disputed";
}

function countable(fact) {
  return fact && (fact.kind === "figure" || fact.kind === "date" || fact.kind === "name");
}

function factDiff(cards) {
  const rows = [];
  for (const card of cards) {
    const facts = Array.isArray(card.readingFacts) ? card.readingFacts : [];
    for (const fact of facts) {
      if (!countable(fact)) continue;
      const front = frontendFactMatch(fact, card);
      const back = fact.status === "matched" || fact.status === "matched_disputed";
      if (front !== back) {
        rows.push({
          index: card.index,
          surface: fact.surface,
          kind: fact.kind,
          status: fact.status,
          assessmentCountsIt: front,
          headerStyleCountsIt: back,
          state: card.sentenceState,
        });
      }
    }
  }
  return rows;
}

function spanRows(text, spans) {
  return (Array.isArray(spans) ? spans : []).map((span) => ({
    start: Number.isFinite(Number(span?.start)) ? Number(span.start) : null,
    end: Number.isFinite(Number(span?.end)) ? Number(span.end) : null,
    reviewId: span?.reviewId || "",
    versionId: span?.versionId || "",
    shortForm: typeof span?.shortForm === "string" ? span.shortForm : "",
    origin: span?.origin || "",
    slice: typeof text === "string" && Number.isFinite(Number(span?.start)) && Number.isFinite(Number(span?.end))
      ? text.slice(Number(span.start), Number(span.end)).slice(0, 220)
      : "",
  }));
}

function spanSummary(state) {
  const report = state?.pastFinalReport && typeof state.pastFinalReport === "object" ? state.pastFinalReport : {};
  const spans = Array.isArray(report.spans) ? report.spans : [];
  const versions = Array.isArray(state?.versions) ? state.versions : [];
  const versionSpans = versions.map((row) => ({
    id: row?.id || "",
    label: row?.meta?.actionLabel || "",
    spanCount: Array.isArray(row?.meta?.pastFinalSpans) ? row.meta.pastFinalSpans.length : 0,
    textLength: typeof row?.text === "string" ? row.text.length : 0,
  }));
  const meta = state?.analysisResult?.meta && typeof state.analysisResult.meta === "object"
    ? state.analysisResult.meta
    : {};
  const metaKeys = Object.keys(meta).filter((key) => /reuse|span|final/i.test(key));
  return {
    savedSpanCount: spans.length,
    spans: spanRows(typeof state?.draftText === "string" ? state.draftText : "", spans),
    versionSpans,
    analysisMetaReuseKeys: metaKeys,
  };
}

function cardRecord(row, index, sourceText, dealStatus, eventType) {
  const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
  const statement = typeof row?.text === "string" && row.text
    ? row.text
    : (card.statement || "");
  const note = card.readingNote && typeof card.readingNote === "object" ? card.readingNote : null;
  const judge = judgeFace(note);
  const state = card.sentenceState || card.statementVerdict?.state || "";
  const label = card.sentenceLabel || LABEL[state] || "";
  const reason = typeof card.shownReason === "string" ? card.shownReason : "";
  const setBy = card.statementVerdict?.setBy || card.setBy || null;
  const matches = (Array.isArray(card.matchExplanations) ? card.matchExplanations : []).map((item) => ({
    classification: item?.classification || "",
    explanation: clean(item?.explanation || "").slice(0, 500),
  }));
  const corpus = typeof card.sourceCorpus === "string" && card.sourceCorpus
    ? card.sourceCorpus
    : sourceText;
  const failedApprox = fixedClaims(statement, corpus).filter((item) => item.holds === false);
  let status = null;
  try {
    const ruling = decideTransactionStatus({
      statement,
      dealStatus: dealStatus ?? card.dealStatus,
      sourceText: corpus,
      subject: card.transactionSubject || null,
      eventType: eventType || card.eventType || null,
      statusOpened: false,
    });
    status = {
      statusDependent: ruling.statusDependent === true,
      claimedStatus: ruling.claimedStatus || "",
      sourceStatus: ruling.sourceStatus || "",
      state: ruling.state || "",
      reason: clean(ruling.reason || "").slice(0, 400),
      needsConfirm: ruling.needsConfirm === true,
      factConflict: Boolean(ruling.factConflict),
    };
  } catch (err) {
    status = { error: err.message };
  }
  let attribution = null;
  try {
    const attr = checkAttributionClauses(statement, { ...card, statement, sourceCorpus: corpus });
    attribution = {
      ok: attr.ok === true,
      missing: attr.missing || [],
      reason: clean(attr.reason || "").slice(0, 500),
      state: attr.state || "",
    };
  } catch (err) {
    attribution = { error: err.message };
  }
  const gaps = matcherNamedGaps({ ...card, statement }).slice(0, 8);
  const composed = clean(composeBackedAndGapReason({ ...card, statement }, statement)).slice(0, 500);
  const period = statedPeriodMismatch({ readingNote: note });
  return {
    index: Number.isFinite(card.index) ? card.index : index,
    id: row?.id ?? String(index),
    statement,
    judge: {
      bucket: judge.bucket,
      note: judge.reason,
      missing: judge.missing === true,
      unknownBucket: judge.unknownBucket === true,
      refused: note?.refused === true,
      statementPeriod: note?.statementPeriod ?? null,
      sourcePeriod: note?.sourcePeriod ?? null,
      periodMismatch: period === true,
      sourceStance: note?.sourceStance || "",
    },
    evidence: matches,
    final: {
      label,
      evidenceLabel: card.evidenceLabel || "",
      state,
      colour: colourOf(state),
      tier: card.statementVerdict?.tier || card.tier || "",
      reason,
      setBy,
    },
    carriedFromFinal: card.carriedFromFinal || null,
    primaryExcerpt: clean(card.primaryExcerptText || card.primaryExcerpt || "").slice(0, 400),
    facts: (Array.isArray(card.readingFacts) ? card.readingFacts : []).map((fact) => ({
      kind: fact?.kind || "",
      surface: fact?.surface || "",
      status: fact?.status || "",
    })),
    differsFromJudge: !judge.missing && (label !== judge.label || state !== judge.state),
    reasonIsJudgeNote: clean(reason) === clean(judge.reason),
    replay: judge.missing ? null : {
      label: judge.label,
      colour: colourOf(judge.state),
      state: judge.state,
      reason: judge.reason,
    },
    checks: {
      approximationFailures: failedApprox.map((item) => ({ surface: item.surface, reason: item.reason })),
      sourcePatterns: patternHits(corpus),
      claimPatterns: claimHits(statement),
      status,
      attribution,
      matcherGaps: gaps,
      composedGapReason: composed,
    },
  };
}

function readinessOf(cards, options) {
  const summary = summariseReview(cards, options || { evidenceEnabled: true, editorialEnabled: true, complianceEnabled: true });
  return {
    readiness: summary?.readiness || "",
    readinessReason: summary?.readinessReason || "",
    evidence: summary?.evidence || null,
  };
}

function replayCards(cards, faces) {
  return cards.map((card, index) => {
    const face = faces[index];
    if (!face || face.judge.missing) return card;
    return {
      ...card,
      sentenceState: face.judge.state,
      sentenceLabel: face.judge.label,
      evidenceLabel: face.judge.label,
      shownReason: face.judge.reason,
      stampAuthority: card.stampAuthority || "b596",
      statementVerdict: {
        ...(card.statementVerdict || {}),
        state: face.judge.state,
        setBy: { source: "note", bucket: face.judge.bucket },
      },
      carriedFromFinal: null,
    };
  });
}

async function loadReviews(sql) {
  const wantedList = WANTED.map((ref) => `'${ref}'`).join(",");
  const stamped = await sql.query(`
    select review_id, updated_at,
      coalesce(state->>'reviewReference', '') as top_ref,
      coalesce(state->'analysisResult'->'meta'->>'reviewReference', '') as meta_ref,
      coalesce(state->>'analysisRunId', '') as run_id
    from review_state
    where state->>'reviewReference' in (${wantedList})
       or state->'analysisResult'->'meta'->>'reviewReference' in (${wantedList})
  `);
  const hits = [];
  for (const row of stamped) {
    const ref = WANTED.includes(row.meta_ref) ? row.meta_ref : row.top_ref;
    if (WANTED.includes(ref)) hits.push({ reviewId: row.review_id, ref, updatedAt: row.updated_at });
  }
  if (hits.length < WANTED.length) {
    const versionHits = await sql.query(`
      select r.review_id, r.updated_at,
        v->'review'->'analysisResult'->'meta'->>'reviewReference' as ref,
        v->>'id' as version_id
      from review_state r,
           jsonb_array_elements(coalesce(r.state->'versions', '[]'::jsonb)) v
      where v->'review'->'analysisResult'->'meta'->>'reviewReference' in (${wantedList})
    `);
    for (const row of versionHits) {
      if (WANTED.includes(row.ref)) {
        hits.push({
          reviewId: row.review_id,
          ref: row.ref,
          updatedAt: row.updated_at,
          versionId: row.version_id,
        });
      }
    }
  }
  if (hits.length < WANTED.length) {
    const ids = await sql.query(`
      select review_id, updated_at,
        coalesce(state->>'analysisRunId', '') as run_id,
        coalesce(state->'analysisResult'->'meta'->>'analysisRunId', '') as meta_run
      from review_state
      where updated_at >= '2026-12-01'
    `);
    for (const row of ids) {
      for (const candidate of [row.run_id, row.meta_run, row.review_id]) {
        if (!candidate) continue;
        let ref = "";
        try {
          ref = reviewReference(String(candidate));
        } catch {
          ref = "";
        }
        if (WANTED.includes(ref)) hits.push({ reviewId: row.review_id, ref, updatedAt: row.updated_at });
      }
    }
  }
  const byRef = new Map();
  for (const hit of hits) {
    const prev = byRef.get(hit.ref);
    if (!prev || String(hit.updatedAt) > String(prev.updatedAt)) byRef.set(hit.ref, hit);
  }
  const out = [];
  for (const ref of WANTED) {
    const hit = byRef.get(ref);
    if (!hit) {
      out.push({ ref, missing: true });
      continue;
    }
    const rows = await sql.query(
      "select review_id, updated_at, state from review_state where review_id = $1",
      [hit.reviewId],
    );
    const state = rows[0]?.state || {};
    const version = hit.versionId
      ? (Array.isArray(state.versions) ? state.versions : []).find((row) => row?.id === hit.versionId)
      : null;
    const analysis = version?.review?.analysisResult || state.analysisResult || {};
    const draftForReview = typeof version?.text === "string" ? version.text : (typeof state.draftText === "string" ? state.draftText : "");
    const snapshotForReview = typeof version?.review?.lastAssessedDraftText === "string"
      ? version.review.lastAssessedDraftText
      : (typeof state.lastAssessedDraftText === "string" ? state.lastAssessedDraftText : null);
    const statements = Array.isArray(analysis.statements) ? analysis.statements : [];
    const sources = Array.isArray(state.sources) ? state.sources : (Array.isArray(analysis.sources) ? analysis.sources : []);
    const sourceText = sources.map((source) => source?.text || source?.content || "").filter(Boolean).join("\n\n");
    const meta = analysis.meta || {};
    const dealStatus = meta.dealStatus || state.dealStatus || null;
    const eventType = state.scenario || meta.scenario || meta.eventType || null;
    const cards = statements.map((row, index) => cardRecord(row, index, sourceText, dealStatus, eventType));
    const qcCards = statements.map((row, index) => {
      const card = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
      return {
        ...card,
        statement: typeof row?.text === "string" ? row.text : (card.statement || ""),
        index: Number.isFinite(card.index) ? card.index : index,
      };
    });
    const header = analysis.reading?.header || null;
    const headerFromFacts = draftHeader(qcCards.map((card) => ({
      facts: card.readingFacts,
      sentenceState: card.sentenceState,
      note: card.readingNote,
    })));
    const backend = backendFactCounts(factRow(qcCards));
    let assessment = { matched: 0, total: 0 };
    let namesAdded = [];
    try {
      const mod = await import("../../../../brightline-content-engine-frontend/src/modules/drafting/factPassages.js");
      assessment = mod.factCounts(factRow(qcCards));
      namesAdded = qcCards.flatMap((card) => {
        const corpus = typeof card.sourceCorpus === "string" ? card.sourceCorpus : sourceText;
        const names = mod.namesMissingFromSources(card.statement || "", corpus, mod.countableFacts(card));
        return names.length ? [{ index: card.index, names }] : [];
      });
    } catch (err) {
      assessment = { error: err.message, ...backend };
    }
    const faces = cards;
    const before = readinessOf(qcCards, meta.reviewOptions);
    const after = readinessOf(replayCards(qcCards, faces), meta.reviewOptions);
    const draft = draftForReview;
    const snapshot = snapshotForReview;
    const spans = spanSummary(state);
    let spanCheck = null;
    const finals = Array.isArray(analysis.reuseFinals) ? analysis.reuseFinals : [];
    const requestSpans = Array.isArray(analysis.reuseSpans) ? analysis.reuseSpans : (Array.isArray(meta.reuseSpans) ? meta.reuseSpans : null);
    if (requestSpans) {
      spanCheck = {
        requestSpansStored: true,
        verified: verifyReuseSpans(draft, requestSpans, finals),
      };
    } else {
      spanCheck = {
        requestSpansStored: false,
        savedSpans: spans.savedSpanCount,
        note: "The analyse request body is not stored on the review. Saved spans are the autosave copy.",
      };
    }
    const spend = meta.llmSpend || null;
    out.push({
      ref,
      reviewId: hit.reviewId,
      updatedAt: rows[0]?.updated_at || hit.updatedAt,
      textName: state.textName || meta.textName || "",
      scenario: eventType || "",
      dealStatus: dealStatus || "",
      cardCount: cards.length,
      cards,
      counts: {
        assessmentBox: assessment,
        readingHeaderNumbers: header?.numbers || "",
        readingHeaderRecomputed: headerFromFacts.numbers,
        backendFactCounts: backend,
        factMatchDifference: factDiff(qcCards),
        namesAddedByAssessment: namesAdded,
      },
      readiness: {
        stored: meta.reviewSummary?.readiness || before.readiness,
        storedReason: meta.reviewSummary?.readinessReason || "",
        before,
        after,
      },
      draftFingerprint: whitespaceDelta(snapshot, draft),
      sentenceContainment: cards.map((card) => ({
        index: card.index,
        inDraft: draft.includes(card.statement),
        inSnapshot: snapshot == null ? null : snapshot.includes(card.statement),
      })),
      spans,
      reviewSpans: spanRows(
        draft,
        Array.isArray(version?.meta?.pastFinalSpans)
          ? version.meta.pastFinalSpans
          : (Array.isArray(state?.pastFinalReport?.spans) ? state.pastFinalReport.spans : []),
      ),
      spanCheck,
      spend: spend ? {
        calls: spend.calls ?? null,
        inputTokens: spend.inputTokens ?? null,
        outputTokens: spend.outputTokens ?? null,
        costUsd: spend.costUsd ?? null,
      } : null,
    });
  }
  return out;
}

function labelledReplay() {
  const labels = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/accuracy/labels.json"), "utf8"));
  const stored = JSON.parse(readFileSync(path.join(ROOT, "scripts/diagnostic/b659/labelled-after.json"), "utf8"));
  const cards = Array.isArray(stored.cards) ? stored.cards : [];
  const withNote = cards.filter((card) => card?.readingNote).length;
  const faulty = (labels.labels || []).filter((row) => row.label === "conflicting" || row.label === "no_support");
  const norm = (text) => clean(text).toLowerCase();
  const byKey = new Map(cards.map((card) => [`${card.fixtureId}|${norm(card.statement)}`, card]));
  const sampleIds = new Set(cards.map((card) => String(card.fixtureId)));
  const rows = faulty.map((row) => {
    const card = byKey.get(`${row.fixtureId}|${norm(row.statementText)}`) || null;
    const verdict = card?.displayVerdict || "";
    const caught = verdict === "conflicting" || verdict === "conflict" || verdict === "no_support" || verdict === "not_supported";
    return {
      fixtureId: row.fixtureId,
      label: row.label,
      statement: row.statementText,
      inSample: sampleIds.has(String(row.fixtureId)),
      storedVerdict: card ? (verdict || "(no verdict)") : "(fixture not in the stored sample)",
      caughtByStoredEvidenceVerdict: caught,
      hasReadingNote: Boolean(card?.readingNote),
    };
  });
  const inSample = rows.filter((row) => row.inSample);
  return {
    corpus: "scripts/diagnostic/b659/labelled-after.json",
    labels: "scripts/diagnostic/accuracy/labels.json",
    sampleFixtures: [...sampleIds].sort(),
    cardCount: cards.length,
    cardsWithReadingNote: withNote,
    faultyCount: rows.length,
    faultyInSample: inSample.length,
    stoppedBeingCaught: inSample.filter((row) => row.hasReadingNote && !row.caughtByStoredEvidenceVerdict),
    reason: withNote === 0
      ? "The stored sample cards have no reading note. Turning the post-judge rules off leaves their evidence verdict in place. No labelled fault in that sample stops being caught. Fixtures outside the sample have no stored card, so they are not a miss."
      : "A card with a reading note was found. See rows.",
    faulty: rows,
  };
}

async function lookupBorrowedFinals(sql, reviews) {
  const spans = reviews.flatMap((row) => (Array.isArray(row.reviewSpans) ? row.reviewSpans : []));
  const ids = [...new Set(spans.map((span) => span.reviewId).filter(Boolean))];
  const finals = [];
  for (const id of ids) {
    const rows = await sql.query("select state from review_state where review_id = $1", [id]);
    const state = rows[0]?.state || {};
    const asAt = state?.asAt && typeof state.asAt === "object" ? String(state.asAt.date || "") : "";
    const versions = Array.isArray(state.versions) ? state.versions : [];
    const checked = spans.filter((span) => span.reviewId === id).map((span) => {
      const version = versions.find((row) => row?.id === span.versionId) || null;
      const text = typeof version?.text === "string" ? version.text : "";
      return {
        versionId: span.versionId,
        sliceInThatVersion: Boolean(span.slice && text.includes(span.slice)),
        versionMarkedAt: version?.markedAt || version?.meta?.markedAt || version?.meta?.markedFinalAt || "",
      };
    });
    finals.push({ reviewId: id, asAt, spans: checked });
  }
  return finals;
}

const POST_JUDGE = [
  {
    id: "settleApproximationNote",
    file: "lib/qc/figure-approximation.mjs",
    function: "settleApproximationNote",
    when: "Before the note is stored, in reading-review.mjs. A hedge or band claim that elementFound rejects.",
    trigger: "Number pairing. more than, over, less than, at least, and the fixed bands. The reason's beside-figure is the first percent in the source when the claim is under 1000 and not money.",
    overrules: "Replaces the judge bucket and the note text. The stored note is already the replacement.",
    ticket: "B657a",
    meantToCatch: "A fixed approximation that is false of the source figure.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "statementVerdict",
    file: "lib/qc/statement-verdict.mjs",
    function: "statementVerdict",
    when: "Maps the bucket onto the card. A missing figure or date, or a B677 period mismatch, can replace the bucket.",
    trigger: "A figure, date or name marked not_found. A stated period the source does not share.",
    overrules: "Can replace the judge's state. A missing literal is form. A different period is meaning.",
    ticket: "B677 added the period branch. The missing-figure override is older.",
    meantToCatch: "A figure or date that is not in the source, and a conflict about a different period.",
    kind: "form and meaning",
    changedB673toB677: "B677",
  },
  {
    id: "floorState",
    file: "lib/qc/contradiction-floor.mjs",
    function: "floorState",
    when: "After the reader, before the exit gate finishes the face.",
    trigger: "A period the source does not speak to. A missing period is not a mismatch.",
    overrules: "Can move conflicts to beyond.",
    ticket: "B677",
    meantToCatch: "Calling a different period a contradiction.",
    kind: "meaning",
    changedB673toB677: "B677",
  },
  {
    id: "checksDisagree",
    file: "lib/qc/shown-verdict.mjs",
    function: "shown verdict, branch checksDisagree",
    when: "The evidence-check display and the reader note disagree.",
    trigger: "Evidence classification versus the note.",
    overrules: "Can set the label before the exit gate names the reason.",
    ticket: "B595, kept by later tickets",
    meantToCatch: "A reader note and an evidence check that disagree.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "stripInternalVoice",
    file: "lib/qc/exit-gate.mjs",
    function: "stripInternalVoice",
    when: "First step of applyExitGate, and again before the card leaves.",
    trigger: "Reason sentences that name the matcher, the reader, the second check, matchExplanations, supportState, or displayVerdict.",
    overrules: "Drops those sentences. Does not change the label. The words evidence check are not in the list.",
    ticket: "B595. B673 stopped this from cutting the reader note.",
    meantToCatch: "Process language on a card.",
    kind: "form",
    changedB673toB677: "B673",
  },
  {
    id: "demoteFurnitureSupport",
    file: "lib/qc/exit-gate.mjs",
    function: "demoteFurnitureSupport",
    when: "A quiet card whose only support is a title or heading.",
    trigger: "Sentence structure against print furniture.",
    overrules: "Can change a green card to beyond.",
    ticket: "B659",
    meantToCatch: "A heading treated as support.",
    kind: "form",
    changedB673toB677: false,
  },
  {
    id: "demoteUncoveredProse",
    file: "lib/qc/exit-gate.mjs",
    function: "demoteUncoveredProse",
    when: "A quiet card with prose the sources do not cover.",
    trigger: "Uncovered words in the sentence.",
    overrules: "Can change the label to beyond.",
    ticket: "B659",
    meantToCatch: "A half-backed sentence left green.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "applyStatusRuling",
    file: "lib/qc/exit-gate.mjs",
    function: "applyStatusRuling, via decideTransactionStatus in lib/qc/transaction-status.mjs",
    when: "The sentence claims a transaction status the source does not match.",
    trigger: "Status words: completed, completion, invested, acquired, agreed, approved. Also the phrase subject to anywhere in the source. An empty transaction subject makes any such sentence this transaction.",
    overrules: "Replaces the label and the reason, including a card the judge called not in the source.",
    ticket: "B599. B659 said a status question must not replace other findings. These cards show it still does.",
    meantToCatch: "A draft that says a deal has completed when the source only agrees or expects it.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "presentGapGreen",
    file: "lib/qc/exit-gate.mjs",
    function: "applyExitGate present-gap branch",
    when: "An amber or red reason names a gap that already appears in the shown source lines, and every fact matches.",
    trigger: "The named gap is present in the shown lines.",
    overrules: "Can turn the card green.",
    ticket: "I2, inside the exit gate",
    meantToCatch: "A gap that the shown passage already contains.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "namingReason",
    file: "lib/qc/exit-gate.mjs",
    function: "namingReason, composeBackedAndGapReason in lib/qc/b595-card-rules.mjs",
    when: "An amber or red reason is empty, generic, or reads as support.",
    trigger: "Unmatched figures, dates and names, capped at three, plus phrases taken from the evidence-check explanation.",
    overrules: "Replaces the reason. Can leave the label. A matched date is called in the source.",
    ticket: "B595 and B659",
    meantToCatch: "A raised card that does not say what is missing.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "attributionClause",
    file: "lib/qc/attribution-clause-check.mjs",
    function: "applyAttributionClauseCheck",
    when: "A driven-by or because clause, and the card is not already red.",
    trigger: "Sentence structure. The clause is split on commas and the word and. A fragment needs 75 percent of its words in the shown lines.",
    overrules: "Replaces a supported card's label and reason.",
    ticket: "B601",
    meantToCatch: "A cause the source does not state.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "promoteFigureDiffToRed",
    file: "lib/qc/exit-gate.mjs",
    function: "promoteFigureDiffToRed",
    when: "The figure-diff branch finds two different figures.",
    trigger: "Number pairing on the same claim.",
    overrules: "Turns the card red.",
    ticket: "B601",
    meantToCatch: "A figure that disagrees with the source.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "styleNotes",
    file: "lib/qc/exit-gate.mjs",
    function: "applySpellingNotesToCard, applyRangeStyleNotesToCard, applyGrowthPeriodNotesToCard",
    when: "House spelling, a numeric range, or a growth period.",
    trigger: "Word and phrase patterns, and number formatting.",
    overrules: "Adds a note. Does not change the colour.",
    ticket: "B601",
    meantToCatch: "Spelling, range style, and a growth period written the wrong way.",
    kind: "form",
    changedB673toB677: false,
  },
  {
    id: "b602",
    file: "lib/qc/b602-card-rules.mjs",
    function: "applyB602CardRules",
    when: "Gross versus net, a date used as if it governed, two documents with different billion figures, evidence that does not match the reason, an opinion card.",
    trigger: "Literal figures, dates, and two source documents.",
    overrules: "sources_disagree can set Conflicts. The other branches clear a false raise or align the reason.",
    ticket: "B602. B673 limited sources_disagree to two documents.",
    meantToCatch: "A gross figure called net, a cross-date, and two documents that disagree.",
    kind: "meaning",
    changedB673toB677: "B673",
  },
  {
    id: "b603",
    file: "lib/qc/b603-card-rules.mjs",
    function: "applyB603CardRules",
    when: "Leftover face rules after B602.",
    trigger: "The patterns those rules name.",
    overrules: "Can change the face.",
    ticket: "B603",
    meantToCatch: "Faces B602 left wrong.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "b606",
    file: "lib/qc/exit-gate.mjs",
    function: "applyB606CardRules and dedupeJoinedReason",
    when: "A repeated sentence in the reason.",
    trigger: "Repeated wording.",
    overrules: "Changes the reason text. Does not change the colour by itself.",
    ticket: "B606",
    meantToCatch: "The same reason sentence twice.",
    kind: "form",
    changedB673toB677: false,
  },
  {
    id: "agreeVerdictWithReason",
    file: "lib/qc/exit-gate.mjs",
    function: "agreeVerdictWithReason",
    when: "The reason text and the label disagree.",
    trigger: "The wording of the reason.",
    overrules: "Can change the label so it matches the reason.",
    ticket: "Exit gate, before B673",
    meantToCatch: "A green label on a reason that says the source does not support the sentence.",
    kind: "meaning",
    changedB673toB677: false,
  },
  {
    id: "restoreFullReaderNote",
    file: "lib/qc/exit-gate.mjs",
    function: "restoreFullReaderNote",
    when: "The shown reason is a cut-down prefix of the reader note.",
    trigger: "The stored note is longer than the shown reason.",
    overrules: "Puts the rest of the note back, including a sentence about the evidence check. Does not change the label. sources_disagree and rounding reasons stay.",
    ticket: "B673",
    meantToCatch: "A card that showed only the first sentence of the reader note.",
    kind: "form",
    changedB673toB677: "B673",
  },
  {
    id: "nameWhatTheReasonRefersTo",
    file: "lib/qc/exit-gate.mjs",
    function: "nameWhatTheReasonRefersTo",
    when: "A later sentence starts with It after a sentence that already named the source.",
    trigger: "The word It.",
    overrules: "Rewrites It to The source. Does not change the label.",
    ticket: "B677",
    meantToCatch: "A reason that does not say what It is.",
    kind: "form",
    changedB673toB677: "B677",
  },
  {
    id: "releasePeriodMismatch",
    file: "lib/qc/exit-gate.mjs",
    function: "releasePeriodMismatch",
    when: "The note says the periods do not match, after figure promotion.",
    trigger: "statementPeriod and sourcePeriod on the note.",
    overrules: "Moves conflicts to beyond.",
    ticket: "B677",
    meantToCatch: "A different period left red.",
    kind: "meaning",
    changedB673toB677: "B677",
  },
  {
    id: "stampCarriedFromSpans",
    file: "lib/qc/exit-gate.mjs",
    function: "stampCarriedFromSpans",
    when: "The state is beyond or partial, the stance is silent, the branch is not figure, status or decision, every word sits in spans of exactly one final, and that final has a date.",
    trigger: "Reuse spans and the final's asAt or marked date. Same investment is not required.",
    overrules: "Changes Goes beyond into the carried-over label. A missing date leaves Goes beyond and is logged.",
    ticket: "B675",
    meantToCatch: "Unedited wording borrowed from one final, which today's sources do not mention.",
    kind: "form",
    changedB673toB677: "B675",
  },
];

function writeMarkdown(report) {
  const lines = [];
  const reviews = report.reviews.filter((row) => !row.missing);
  const all = reviews.flatMap((row) => row.cards.map((card) => ({ ref: row.ref, ...card })));
  const overruled = all.filter((card) => card.differsFromJudge || !card.reasonIsJudgeNote);
  const figureTookTheNote = all.filter((card) => (
    card.reasonIsJudgeNote
    && card.checks.approximationFailures.some((item) => clean(item.reason) === clean(card.judge.note))
  ));
  lines.push("# B678. Rules that overrule the judge");
  lines.push("");
  lines.push("Read-only. No model call. Preview database. The three Reviews are the stored runs from 7 Dec.");
  lines.push("");
  lines.push("## Plain summary");
  lines.push("");
  lines.push(`On these ${all.length} cards, ${overruled.length} show a different label or a different reason from the note that was stored. Two more, R-CA10 S2 and S7, look the same only because the figure check replaced the model's note before it was stored. The stored sentence on both is "25% does not support more than 175" and "25% does not support more than 60". The source states both 175 and 60. The 25% is the first percent in the source, organic devices growth, and it is not the figure beside those counts.`);
  lines.push("");
  lines.push("Four kinds of rule overrule the judge on meaning. The figure check (settleApproximationNote) rewrites the note. The deal-status check (applyStatusRuling) turns FDA clearance, a Health Canada licence, a first procedure, and a sale the source never mentions into \"The source agreed to sell and does not say it has completed\", because the source contains the words \"subject to\" and the sentence contains \"completed\". The attribution check (applyAttributionClauseCheck) splits a cause the judge and the evidence check both accepted. The gap line (composeBackedAndGapReason) quotes the evidence check's own explanation as if it were a claim in the draft, and it lists at most three missing names.");
  lines.push("");
  lines.push("If the stored judge note stood, and those rules could add a note but not change the label or the reason: R-6C86 stays Needs work (no card changes, because the judge already said the Ostrava sentence goes beyond). R-CA10 moves from Needs significant work to Needs work (S3, S4, S8, S9). R-1469 stays Needs work (S5 changes from Needs a look to Goes beyond). S2 and S7 stay red in this replay, because their stored note is already the figure check. The labelled sample has no reader notes. None of the labelled faulty sentences in that sample stop being caught. Eleven other faulty labels sit in fixtures the sample does not contain, so they are not a miss.");
  lines.push("");
  lines.push("Hover: the note is drawn from the mouse position in the textarea (AssessModule onMouseMove). The blue paint does not sit above the draft. The caret math splits only on hard line breaks, so a wrapped paragraph maps the mouse to the first visual line and the note never appears. Cursor's check was a short line that did not wrap. Reopening a version with no saved spans also has nothing to hover.");
  lines.push("");
  lines.push("Out of date: the banner is \"This draft has changed since it was reviewed.\" Review stores a trimmed copy of the draft (confirmReviewOptionsModal) and compares it to the live textarea with a strict inequality (reviewDraftIsStale). When a version already matches the trimmed text, the textarea is not rewritten, so a leading or trailing line break from a library insert makes the banner true the moment the review finishes. The three saved reviews no longer show that difference. The bug is in that comparison, not in a later change to these saved rows.");
  lines.push("");
  const six = reviews.find((row) => row.ref === "R-6C86");
  const added = six?.counts?.namesAddedByAssessment || [];
  lines.push(`Counts on R-6C86: the Assessment box uses factCounts and says ${six?.counts?.assessmentBox?.matched} of ${six?.counts?.assessmentBox?.total} figures, dates and names match. The summary header uses draftHeader and says "${six?.counts?.readingHeaderNumbers}". That header counts every extracted fact, including the term IRR, so the numerator is 12. factCounts drops IRR and then adds a capitalised phrase the extractor did not already list: ${JSON.stringify(added)}. The header does not use the words "figures, dates and names". For that phrase, 11 matches is the right numerator. The right total, once IRR is dropped and the added phrase is not counted again, is 14.`);
  lines.push("");
  lines.push("## Scoreboard");
  lines.push("");
  lines.push("| Item | Result |");
  lines.push("| --- | --- |");
  lines.push(`| Database | ${report.database} |`);
  lines.push(`| Model calls | 0 |`);
  lines.push(`| Elapsed | ${report.elapsedMs} ms |`);
  lines.push(`| Cards | ${all.length} |`);
  lines.push(`| Label or reason not the judge's | ${overruled.length} |`);
  for (const row of reviews) {
    const changed = row.cards.filter((card) => card.replay && (card.final.label !== card.replay.label || !card.reasonIsJudgeNote)).length;
    lines.push(`| ${row.ref} readiness | stored ${row.readiness.stored}; if the judge stood ${row.readiness.after.readiness}; cards that would change ${changed} |`);
  }
  lines.push("");
  lines.push("## Cards");
  lines.push("");
  for (const row of reviews) {
    lines.push(`### ${row.ref}`);
    lines.push("");
    for (const card of row.cards) {
      const mark = (card.differsFromJudge || !card.reasonIsJudgeNote) ? "DIFFERS" : "same";
      lines.push(`**S${card.index + 1}** ${mark}`);
      lines.push("");
      lines.push(`- Sentence: ${card.statement}`);
      lines.push(`- Judge: ${card.judge.bucket || "(missing)"}. ${card.judge.note || "(no note)"}`);
      lines.push(`- Evidence check: ${card.evidence.map((item) => item.classification).join(", ") || "(none)"}`);
      lines.push(`- Final: ${card.final.label} (${card.final.colour}). ${card.final.reason}`);
      lines.push(`- Set by: ${JSON.stringify(card.final.setBy)}`);
      if (card.checks.approximationFailures.length) {
        lines.push(`- Figure check would write: ${card.checks.approximationFailures.map((item) => item.reason).join(" | ")}`);
      }
      if (card.checks.status?.statusDependent) {
        lines.push(`- Status check would write: ${card.checks.status.reason} (claimed ${card.checks.status.claimedStatus || "none"})`);
      }
      if (card.checks.attribution && card.checks.attribution.ok === false) {
        lines.push(`- Attribution check would write: ${card.checks.attribution.reason}`);
      }
      if (card.checks.composedGapReason && card.checks.composedGapReason !== clean(card.judge.note)) {
        lines.push(`- Gap line would write: ${card.checks.composedGapReason}`);
      }
      lines.push("");
    }
  }
  lines.push("## Replay");
  lines.push("");
  for (const row of reviews) {
    const changed = row.cards.filter((card) => card.replay && (card.final.label !== card.replay.label || clean(card.final.reason) !== clean(card.replay.reason)));
    lines.push(`**${row.ref}.** Readiness stored: ${row.readiness.before.readiness}. If the judge stood: ${row.readiness.after.readiness}. Cards that change: ${changed.map((card) => `S${card.index + 1}`).join(", ") || "none"}.`);
    lines.push("");
  }
  lines.push("## Labelled corpus");
  lines.push("");
  lines.push("Labelled corpus detail is under Part C. A fixture that is not in the stored sample is not a miss.");
  lines.push("");
  lines.push("## Counts");
  lines.push("");
  for (const row of reviews) {
    lines.push(`**${row.ref}.** Assessment recount: ${JSON.stringify(row.counts.assessmentBox)}. Reading header stored: ${row.counts.readingHeaderNumbers}. Header recomputed: ${row.counts.readingHeaderRecomputed}. Backend factCounts: ${JSON.stringify(row.counts.backendFactCounts)}. Facts the two matchers disagree on: ${JSON.stringify(row.counts.factMatchDifference)}.`);
    lines.push("");
  }
  lines.push("## Draft fingerprint");
  lines.push("");
  for (const row of reviews) {
    lines.push(`**${row.ref}.** ${JSON.stringify(row.draftFingerprint)}`);
    lines.push("");
    lines.push(`Spans: ${JSON.stringify(row.spans.spans)}`);
    lines.push("");
    lines.push(`Span check: ${JSON.stringify(row.spanCheck)}`);
    lines.push("");
    lines.push(`Spans on this review's version: ${JSON.stringify(row.reviewSpans)}`);
    lines.push("");
  }
  lines.push("## Known cases");
  lines.push("");
  lines.push("1. R-CA10 S2 and S7. settleApproximationNote in figure-approximation.mjs runs before the note is stored. falseReason pairs the claim with nearestPercent, the first percent in the whole source, because 175 and 60 are under 1000 so nearestCount returns nothing. The first percent is 25% organic devices growth. elementFound is a separate check: \"more than\" needs a same-unit figure strictly greater, and \"over 175\" does not satisfy \"more than 175\". The reason text does not use that nearest same-unit figure. statementVerdict then sets Conflicts because the stored bucket is already conflicts. Set by is statementVerdict.");
  lines.push("");
  lines.push("2. R-CA10 S8, S9 and R-1469 S5. decideTransactionStatus treats \"completed\" as a claim that the transaction is Completed. If the transaction subject is empty, any such sentence counts. If the subject is named and the sentence names it, it also counts. sourceStatusPhrase returns \"agreed to sell and does not say it has completed\" when the source contains \"agreed to sell\" or \"subject to\". The ClearPoint source has \"subject to\" in the risk-factor line, not in a sale. FDA clearance, a licence, and a first procedure are not read as completed, so the source rank stays 0 and the draft exceeds it. applyStatusRuling writes that reason over a judge bucket of none. On R-1469 S5 the judge said beyond and the evidence check said no_support. setBy is transactionStatus / status-composed. The shown reason is the gap line, not the sale sentence. The status step is what put that face on a card the judge called absent. The sale is not in the ClearPoint sources.");
  lines.push("");
  lines.push("3. R-CA10 S4. applyAttributionClauseCheck splits \"neurosurgery navigation, therapy and access division\" on commas and \"and\". \"access division\" fails the 75 percent test against the shown lines. The quote is cut off because the source-instead pattern stops at a period and the stored excerpt is already cut off. The judge bucket was none and the evidence check was confirmed. Set by is attributionClause.");
  lines.push("");
  lines.push("4. R-CA10 S3. composeBackedAndGapReason takes phrases from the evidence-check explanation. That explanation starts \"The source confirms\", so the gap line quotes it as a draft claim. The exit-gate naming branch (setBy checksDisagree, then exitGate named) puts that line on the card. The judge bucket was none.");
  lines.push("");
  lines.push("5. R-CA10 S6 and R-1469 S3. The sentence about the evidence check is inside the judge's own note. The reading prompt tells the model to write the note as what the source supports, followed by that evidence check. stripInternalVoice does not treat \"evidence check\" as internal. restoreFullReaderNote (B673) puts every sentence of the note back. The full-note path is why the process sentence is shown.");
  lines.push("");
  lines.push("6. R-1469 S5. composeBackedAndGapReason lists at most three unmatched surfaces and calls a matched fact \"in the source\". August 2026 is matched, so it is called in the source. Halden Group, Ostrava Pet Care, Canadian, 120 and Kestrel Retail Partners are not found. The line shows three of the five. The closest passage is the stored primaryExcerpt, a ClearPoint sentence about growth in 2026, not Halden. Set by is status-composed, prior not_in_source.");
  lines.push("");
  lines.push("7. R-6C86 S4. There is no carried-over label. carriedMatch requires the state to be beyond or partial (it is beyond), a silent stance, a branch other than figure, status or decision, every word of the sentence inside spans of exactly one final, and a date. The saved span ends at \"expanded into \" and does not cover Sweden. A second span from the same final covers only the following thank-you sentence. The label does not require the same investment. The date must be the final's asAt, or formatMarkedDate(markedAt). The short form's \"5 December 2026\" is not read as that date. The analyse request is not stored. The autosave has the spans, both slices are inside that final's version text, and the final's stored asAt and marked date are empty. A missing date leaves Goes beyond even when the spans cover the sentence.");
  lines.push("");
  lines.push("R-1469 S5 is the same final, with one word edited. The two saved spans cover \"In August 2026, Halden Group completed the sale of its stake in Ostrava Pet Care, a \" and \" chain of 120 pet supply stores, to Kestrel Retail Partners.\" The word between them, Canadian, is not in either span. carriedMatch also refuses a transactionStatus branch, and the status check had already taken the card. The same empty date would have left Goes beyond if the spans had covered every word.");
  lines.push("");
  lines.push("## Part B. Rules that can change a card after the judge");
  lines.push("");
  lines.push("B674 (saving spans) and B676 (the texts dashboard) do not change a verdict. The full inventory is postJudge in findings.json.");
  lines.push("");
  for (const rule of report.postJudge || []) {
    const changed = rule.changedB673toB677 ? ` Changed in ${rule.changedB673toB677}.` : "";
    lines.push(`- ${rule.function} (${rule.file}). ${rule.kind}. ${rule.overrules} Trigger: ${rule.trigger} Ticket: ${rule.ticket}. Meant to catch: ${rule.meantToCatch}.${changed}`);
  }
  lines.push("");
  lines.push("## Part C. Replay");
  lines.push("");
  lines.push("The replay keeps the stored note, including the two notes the figure check already replaced. It does not invent the model text that was overwritten.");
  lines.push("");
  for (const row of reviews) {
    const changed = row.cards.filter((card) => card.replay && (card.final.label !== card.replay.label || clean(card.final.reason) !== clean(card.replay.reason)));
    lines.push(`${row.ref}. Before: ${row.readiness.before.readiness} (${row.readiness.before.readinessReason}). After: ${row.readiness.after.readiness} (${row.readiness.after.readinessReason}). Cards that change: ${changed.map((card) => `S${card.index + 1} would show ${card.replay.label}`).join("; ") || "none"}.`);
    lines.push("");
  }
  lines.push(report.corpus.reason);
  lines.push("");
  lines.push(`Faulty labels: ${report.corpus.faultyCount}. In the stored sample: ${report.corpus.faultyInSample}. Stop being caught: ${report.corpus.stoppedBeingCaught.length}.`);
  lines.push("");
  const outside = (report.corpus.faulty || []).filter((row) => !row.inSample);
  lines.push(`Labels whose fixture is not in the stored sample: ${outside.length}. They are not listed as faults the pipeline missed.`);
  lines.push("");
  lines.push("## Part D. Screen bugs");
  lines.push("");
  lines.push("Hover is wired on the draft textarea, AssessModule.jsx onMouseMove, about line 1406. spansAtOffset and reuseHovertipLines in reuseSpans.js build the note. PastFinalLeakMarks and DraftMarkedText are pointer-events-none, so they do not cover the draft. The offset splits the value on hard newlines only, then uses canvas measureText on that whole row. A soft-wrapped paragraph is one row, so a mouse on the second visual line is read as a column of the first line. The span is missed and the note is cleared. normalizeReuseSpan also drops a span with no origin or no shortForm. load of an old version restores spans only when meta.pastFinalSpans is present. R-CA10's current draft has no spans. R-1469's reviewed version is the one with spans, listed under reviewSpans. Cursor's B677 check used a short new text that did not wrap, so the caret landed in the span. Ben's drafts wrap. This was traced in code. A Review was not started.");
  lines.push("");
  lines.push("The banner copy is DRAFT_CHANGED_COPY, \"This draft has changed since it was reviewed.\" The live screen uses useDraftState. confirmReviewOptionsModal trims the draft and passes that string to runStatementAnalysis, which stores it as analysedDraftTextByRunId. reviewDraftIsStale returns true when that snapshot is not strictly equal to the textarea, including when every sentence is still present (the B673 comment says an insert that leaves every sentence in place still counts). ensureDraftVersionForReview writes the trimmed text back only when it creates a new version. When the current version already trim-matches, the textarea keeps a leading or trailing newline. joinLibraryInsert adds a newline for a whole paragraph or whole text inserted at a line boundary. A newline at the start or the end is what trim removes. The saved fingerprints for these three reviews are strictEqual, so the saved rows do not still show the mismatch. The banner appears in the session, at the moment status becomes done.");
  lines.push("");
  lines.push("## Borrowed finals");
  lines.push("");
  lines.push(JSON.stringify(report.borrowedFinals || [], null, 2));
  lines.push("");
  lines.push("## Figure check notes already stored as the judge");
  lines.push("");
  lines.push(figureTookTheNote.map((card) => `${card.ref} S${card.index + 1}: ${card.judge.note}`).join("\n") || "none");
  lines.push("");
  writeFileSync(path.join(DIR, "findings.md"), `${lines.join("\n")}\n`);
}

const started = Date.now();
loadLocalEnvFiles({ scriptDb: true });
delete process.env.USE_PRODUCTION_DB;
delete process.env.VERCEL_ENV;
const envFile = readEnvFile(path.join(ROOT, ".env.local"), "utf8");
const resolved = resolveScriptDatabaseUrl(process.env, { fileText: envFile });
if (resolved.label !== "preview" || !resolved.url) {
  throw new Error(`B678 requires the preview database (got ${resolved.label})`);
}
process.env.DATABASE_URL = resolved.url;
printDatabaseTarget(resolved.label);
const url = resolved.url;
const sql = neon(url);
const reviews = await loadReviews(sql);
const missing = reviews.filter((row) => row.missing).map((row) => row.ref);
if (missing.length) {
  const recent = await sql.query(`
    select review_id,
      updated_at,
      coalesce(state->>'reviewReference', '') as top_ref,
      coalesce(state->'analysisResult'->'meta'->>'reviewReference', '') as meta_ref,
      coalesce(state->>'analysisRunId', '') as run_id,
      coalesce(state->'analysisResult'->'meta'->>'analysisRunId', '') as meta_run,
      left(coalesce(state->>'textName', state->'analysisResult'->'meta'->>'textName', ''), 80) as name,
      coalesce(jsonb_array_length(state->'analysisResult'->'statements'), 0) as cards
    from review_state
    where updated_at >= '2026-12-05'
    order by updated_at desc
    limit 40
  `);
  const slim = recent.map((row) => {
    const candidates = [row.meta_run, row.run_id, row.review_id].filter(Boolean);
    const hashed = candidates.map((id) => {
      try { return `${id.slice(0, 24)}:${reviewReference(String(id))}`; } catch { return ""; }
    });
    return {
      updatedAt: row.updated_at,
      top: row.top_ref,
      meta: row.meta_ref,
      name: row.name,
      cards: row.cards,
      hashed,
    };
  });
  const mentioned = await sql.query(`
    select review_id, updated_at
    from review_state
    where state::text like '%R-1469%'
    limit 10
  `);
  console.error(JSON.stringify({ missing, recent: slim, mentioned: mentioned.length }, null, 2));
  throw new Error(`review not found in preview: ${missing.join(", ")}`);
}
const corpus = labelledReplay();
const borrowedFinals = await lookupBorrowedFinals(sql, reviews);
const report = {
  spec: "B678",
  database: "preview",
  modelCalls: 0,
  tokenUse: { input: 0, output: 0 },
  elapsedMs: Date.now() - started,
  reviews,
  borrowedFinals,
  postJudge: POST_JUDGE,
  corpus,
};
mkdirSync(DIR, { recursive: true });
writeFileSync(path.join(DIR, "findings.json"), `${JSON.stringify(report, null, 2)}\n`);
writeMarkdown(report);
console.log(JSON.stringify({
  elapsedMs: report.elapsedMs,
  modelCalls: 0,
  reviews: reviews.map((row) => ({
    ref: row.ref,
    cards: row.cardCount,
    readiness: row.readiness.before.readiness,
    judgeStood: row.readiness.after.readiness,
    differs: row.cards.filter((card) => card.differsFromJudge || !card.reasonIsJudgeNote).length,
  })),
  corpusStopped: corpus.stoppedBeingCaught.length,
}, null, 2));
