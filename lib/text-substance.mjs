/**
 * B639. A new text is saved only once it has draft words, a source, or a review.
 * A partial object that is not an editor snapshot is left to the existing save.
 */

export function isEditorSnapshot(state) {
  return Boolean(
    state
    && typeof state === "object"
    && (typeof state.draftText === "string" || Array.isArray(state.sources))
  );
}

export function textHasSubstance(state) {
  if (!state || typeof state !== "object") return false;
  const draft = typeof state.draftText === "string" ? state.draftText.trim() : "";
  if (draft.length > 0) return true;
  if (Array.isArray(state.sources) && state.sources.length > 0) return true;
  const reviewed = typeof state.lastAnalysedAt === "string" ? state.lastAnalysedAt.trim() : "";
  if (reviewed) return true;
  const statements = state.analysisResult?.statements;
  if (Array.isArray(statements) && statements.length > 0) return true;
  if (typeof state.liveReviewId === "string" && state.liveReviewId.trim()) return true;
  if (state.reviewRecords && typeof state.reviewRecords === "object" && Object.keys(state.reviewRecords).length > 0) {
    return true;
  }
  return false;
}

/** False only for a new editor snapshot that is still empty. */
export function shouldInsertText(state) {
  if (!isEditorSnapshot(state)) return true;
  return textHasSubstance(state);
}
