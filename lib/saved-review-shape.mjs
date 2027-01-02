/**
 * B771. Dual read of old embedded saves and new reviewRecords saves.
 * The save writer lives on the client. The server expands before it reads
 * versions, cards, or Final locks.
 */

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function sourceList(sources) {
  return Array.isArray(sources) ? sources : [];
}

function matchSource(row, sources, index) {
  const list = sourceList(sources);
  if (row?.id != null && row.id !== "") {
    const byId = list.find((source) => source && String(source.id) === String(row.id));
    if (byId) return byId;
  }
  if (Number.isInteger(row?.index)) {
    const byIndex = list.find((source) => source && source.index === row.index);
    if (byIndex) return byIndex;
  }
  if (row?.name || row?.label) {
    const name = String(row.name || row.label);
    const byName = list.find((source) => source && (source.name === name || source.label === name));
    if (byName) return byName;
  }
  return list[index] || null;
}

export function joinedSourceCorpus(sources) {
  return sourceList(sources)
    .map((source) => clean(source?.text || source?.content || ""))
    .filter(Boolean)
    .join("\n\n");
}

export function draftSentencesOf(statements) {
  return (Array.isArray(statements) ? statements : []).map((row) => {
    if (typeof row?.text === "string" && row.text) return row.text;
    if (typeof row?.qcCard?.statement === "string") return row.qcCard.statement;
    return "";
  });
}

function restoreSourceTexts(analysisSources, textSources) {
  const rows = sourceList(analysisSources);
  if (!rows.length) {
    return sourceList(textSources).map((source, index) => {
      const next = { ...source, index: Number.isInteger(source?.index) ? source.index : index };
      delete next.contentBase64;
      return next;
    });
  }
  return rows.map((row, index) => {
    if (!row || typeof row !== "object") return row;
    if (typeof row.text === "string" && row.text) return row;
    const match = matchSource(row, textSources, index);
    const text = typeof match?.text === "string" ? match.text : "";
    if (!text) return row;
    const next = { ...row, text };
    if (!Array.isArray(next.furnitureLineIndexes) && Array.isArray(match?.furnitureLineIndexes)) {
      next.furnitureLineIndexes = match.furnitureLineIndexes;
    }
    return next;
  });
}

function hydrateStatements(statements, sources) {
  const rows = Array.isArray(statements) ? statements : [];
  const corpus = joinedSourceCorpus(sources);
  const sentences = draftSentencesOf(rows);
  return rows.map((row) => {
    if (!row || typeof row !== "object") return row;
    const card = row.qcCard && typeof row.qcCard === "object" ? row.qcCard : null;
    if (!card) return row;
    const nextCard = { ...card };
    if (!(typeof nextCard.sourceCorpus === "string" && nextCard.sourceCorpus) && corpus) {
      nextCard.sourceCorpus = corpus;
    }
    if (!Array.isArray(nextCard.draftSentences) || !nextCard.draftSentences.length) {
      nextCard.draftSentences = sentences;
    }
    return { ...row, qcCard: nextCard };
  });
}

export function hydrateAnalysisResult(analysis, sources) {
  if (!analysis || typeof analysis !== "object") return analysis;
  const next = { ...analysis };
  next.sources = restoreSourceTexts(analysis.sources, sources);
  const hydrateFrom = sourceList(next.sources).some((source) => typeof source?.text === "string" && source.text)
    ? next.sources
    : sources;
  if (Array.isArray(analysis.statements)) {
    next.statements = hydrateStatements(analysis.statements, hydrateFrom);
  }
  return next;
}

export function slimAnalysisResult(analysis) {
  if (!analysis || typeof analysis !== "object") return analysis;
  const next = { ...analysis };
  if (Array.isArray(analysis.sources)) {
    next.sources = analysis.sources.map((source) => {
      if (!source || typeof source !== "object") return source;
      const row = { ...source };
      delete row.text;
      delete row.content;
      delete row.contentBase64;
      return row;
    });
  }
  if (Array.isArray(analysis.statements)) {
    next.statements = analysis.statements.map((row) => {
      if (!row?.qcCard || typeof row.qcCard !== "object") return row;
      const card = { ...row.qcCard };
      delete card.sourceCorpus;
      delete card.draftSentences;
      return { ...row, qcCard: card };
    });
  }
  return next;
}

export function slimReviewResponse(body) {
  if (!body || typeof body !== "object") return body;
  const next = slimAnalysisResult(body);
  if (next.analysisResult && typeof next.analysisResult === "object") {
    next.analysisResult = slimAnalysisResult(next.analysisResult);
  }
  return next;
}

function resolveRecord(state, reviewId) {
  const records = state?.reviewRecords && typeof state.reviewRecords === "object" ? state.reviewRecords : null;
  if (!records || typeof reviewId !== "string" || !reviewId) return null;
  const record = records[reviewId];
  return record && typeof record === "object" ? record : null;
}

function hydrateReview(review, sources) {
  if (!review || typeof review !== "object") return review;
  const analysis = review.analysisResult && typeof review.analysisResult === "object"
    ? hydrateAnalysisResult(review.analysisResult, sources)
    : (Array.isArray(review.statements) ? hydrateAnalysisResult(review, sources) : review.analysisResult);
  const statements = Array.isArray(review.statementRows) && review.statementRows.length
    ? hydrateStatements(review.statementRows, analysis?.sources || sources)
    : (Array.isArray(analysis?.statements) ? analysis.statements : []);
  return {
    ...review,
    analysisResult: analysis,
    statementRows: statements,
  };
}

export function expandSavedState(state) {
  if (!state || typeof state !== "object") return state;
  const next = clone(state);
  const sources = sourceList(next.sources);

  if ((!next.analysisResult || typeof next.analysisResult !== "object") && next.liveReviewId) {
    const record = resolveRecord(next, next.liveReviewId);
    if (!record) throw new Error("saved review: the live Review record is missing");
    next.analysisResult = record.analysisResult || record;
    if (next.lastAnalysedAt == null && record.lastAnalysedAt != null) next.lastAnalysedAt = record.lastAnalysedAt;
    if (next.analysisRunId == null && record.analysisRunId != null) next.analysisRunId = record.analysisRunId;
    if (typeof next.reviewerAssessment !== "string" && typeof record.reviewerAssessment === "string") {
      next.reviewerAssessment = record.reviewerAssessment;
    }
    if (next.lastAssessedDraftText == null && record.lastAssessedDraftText != null) {
      next.lastAssessedDraftText = record.lastAssessedDraftText;
    }
  }

  if (next.analysisResult && typeof next.analysisResult === "object") {
    next.analysisResult = hydrateAnalysisResult(next.analysisResult, sources);
  }

  if (Array.isArray(next.versions)) {
    next.versions = next.versions.map((version) => {
      if (!version || typeof version !== "object") return version;
      if (version.review && typeof version.review === "object") {
        return { ...version, review: hydrateReview(version.review, sources) };
      }
      if (typeof version.reviewId === "string" && version.reviewId) {
        const record = resolveRecord(next, version.reviewId);
        if (!record) throw new Error("saved review: a version Review record is missing");
        return { ...version, review: hydrateReview(record, sources) };
      }
      return version;
    });
  }

  if (Array.isArray(next.statementRows) && next.statementRows.length) {
    next.statementRows = hydrateStatements(next.statementRows, next.analysisResult?.sources || sources);
  } else if (Array.isArray(next.analysisResult?.statements)) {
    next.statementRows = next.analysisResult.statements;
  }

  return next;
}
