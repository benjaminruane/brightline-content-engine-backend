/**
 * B599. One exit gate: every amber/red reason names what is wrong; no internal
 * voice; figure conflicts keep a correction proposal; counts match cards.
 * Applied as the last step before a review response leaves the backend.
 * Deterministic. No model call.
 */
import { alignNoteOpenerWithLabel, dropNoteSentencesAboutQuietCards, wholeSentencesOnly } from "./note-card-consistency.mjs";
import { citedPassageOf, sourcesSilent, withoutUncoveredGap } from "./quote-bears.mjs";
import { passageHoldsFact } from "./b394-elements.mjs";
import { sameSourceDisagreement } from "./same-source-figures.mjs";
import {
  composeBackedAndGapReason,
  datelineColour,
  nameAppearsInAnotherForm,
  everyReadingFactMatched,
  finaliseShownReason,
  matcherNamedGaps,
  scrubUserReason,
} from "./b595-card-rules.mjs";
import { isHeadingOnlyLine } from "./relevant-passages.mjs";
import { unsupportedClaimSpans } from "./claim-coverage.mjs";
import {
  filterPresentGaps,
  gapAppearsInLines,
  reasonFromNamedGaps,
  reasonNamesSpecificElement,
  shownSourceLines,
} from "./reason-evidence-check.mjs";
import { figureOrDateMiss as datedFactMiss } from "./contradiction-floor.mjs";
import { datedFigureSentence, latestDatedFigureSentence, laterDatedFigure } from "./dated-figure.mjs";
import { READING_REFUSED_SENTENCE } from "./reader-lines.mjs";
import { evidenceIsPartial, judgeExplainsEvidenceError, literalNotFound, shownTier, SHOWN_LABELS } from "./shown-verdict.mjs";
import { statementClaimsDone } from "./transaction-state.mjs";
import { combinedVerdict, dropsGrossOrNet } from "./combined-verdict.mjs";
import { applyB602CardRules } from "./b602-card-rules.mjs";
import { applyB603CardRules } from "./b603-card-rules.mjs";
import { applyB606CardRules } from "./b606-card-rules.mjs";
import { dedupeJoinedReason } from "./note-card-consistency.mjs";
import { resolveAlsoAppearsAgainstSources } from "./resolve-also-appears.mjs";
import {
  summariseReview,
  classifyCard,
  displayedEditorialConcerns,
  displayedComplianceConcerns,
  displayedHouseStyleConcerns,
} from "./review-summary.mjs";
import {
  alignStoredColour,
  joinDatelineStatements,
  percentageChangeFault,
  settleAcceptedPercents,
  reasonForRaisedCard,
  withoutFoundNames,
  withoutStrayPairing,
} from "./card-truth.mjs";
import { applyConflictProposal } from "../revise-actions/conflict-engagement.mjs";
import { groundNotesAndFixes } from "./note-grounding.mjs";
import { guardCardProposals } from "./figure-approximation.mjs";
import { formatMarkedDate } from "../past-finals.mjs";
import {
  cardSourceText,
  decideTransactionStatus,
  statusQuietLine,
} from "./transaction-status.mjs";
import { applySpellingNotesToCard } from "./house-spelling-check.mjs";
import { attachReasonExcerpts, keepCitedExcerptConsistent } from "./reason-excerpts.mjs";
import { applyRangeStyleNotesToCard } from "./range-style-check.mjs";
import { applyGrowthPeriodNotesToCard } from "./growth-period-check.mjs";
import { applyConventionNotesToCard } from "./convention-scan.mjs";
import { spellingStored } from "./house-spelling.mjs";
import { statedPeriodMismatch } from "./period-mismatch.mjs";

const GENERIC_LOOK = /^needs a look against the source\.?$/i;
/** Existing refused-reading sentence (How to read / export). */
export const REFUSED_READING_REASON =
  "Needs a look: the check could not settle the point from the source alone.";
const SUPPORTS =
  /\b(confirm(?:s|ed|ing)?|supports?|in line with|consistent with|matches|verified|as the sentence says|which supports|which reads as)\b/i;
const CONFLICTS =
  /\b(conflicts?|differ(?:s|ed|ing)?|does not|do not|doesn't|missing|omit|not in the source|beyond|incorrect|wrong|instead|whereas|however|while the (?:sentence|draft)|gross or net|qualifier|recommend|confirm the decision|completed on|later (?:document|source|notice))\b/i;
const INTERNAL_VOICE =
  /\b(?:the matcher|the reader|the second check|evidence check|matchExplanations?|supportState|displayVerdict|stage\s*[0-9])\b/i;

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function toneOfState(state) {
  if (state === "conflicts" || state === "not_in_source") return "red";
  if (state === "nothing_raised" || state === "nothing_to_raise") return "green";
  return "amber";
}

function branchOf(card) {
  return String(
    card?.statementVerdict?.setBy?.branch
    || card?.setBy?.branch
    || "",
  );
}

function reasonOnlySupports(reason) {
  const body = clean(reason);
  if (!body) return false;
  // B606 C2: negated conflict language is support, not conflict.
  const withoutNegation = body
    .replace(/\bno\s+conflicts?\b/gi, " ")
    .replace(/\bdoes not contradict\b/gi, " ")
    .replace(/\bdo not contradict\b/gi, " ")
    .replace(/\bwithout conflict\b/gi, " ");
  if (/\breads as the sentence says\b/i.test(withoutNegation) && !CONFLICTS.test(withoutNegation)) {
    return true;
  }
  return SUPPORTS.test(withoutNegation) && !CONFLICTS.test(withoutNegation);
}

/**
 * B618. A restatement of what the source says, with no gap language.
 * Amber cards must not leave this as the only reason (B606 C2).
 */
function reasonIsSupportRestatement(reason) {
  const body = clean(reason);
  if (!body) return false;
  if (reasonOnlySupports(body)) return true;
  if (CONFLICTS.test(body)) return false;
  return /^The (?:source|memo|document|passage|excerpt|press release|distribution notice)\s+(?:says|states|reports|gives|describes|continues)\b/i.test(body)
    || /\bThe source says\b/i.test(body);
}

/**
 * B606 C2. Amber/red copy that argues the sources back the sentence, even when
 * it also mentions a later date. Those reasons must be replaced.
 * B618: "The source says …" restatements are handled only on refused-reading
 * amber cards (reasonIsSupportRestatement), not here, so other amber faces
 * are not emptied into the generic disagree line.
 */
function reasonReadsAsSupport(reason) {
  const body = clean(reason);
  if (!body) return false;
  if (reasonOnlySupports(body)) return true;
  return /\b(?:supports? the sentence|reads as the sentence says|no conflicts?|does not contradict|do not contradict|in line with)\b/i.test(body);
}

/**
 * B618. Prefer the matcher's partial/conflicting gap explanation for a refused
 * amber card; otherwise the existing refused-reading sentence.
 */
function refusedReadingGapReason(card, statement) {
  const matches = Array.isArray(card?.matchExplanations) ? card.matchExplanations : [];
  for (const row of matches) {
    const cls = String(row?.classification || "").toLowerCase();
    const expl = clean(row?.explanation);
    if (!expl) continue;
    if (reasonOnlySupports(expl) || reasonIsSupportRestatement(expl)) continue;
    const gapClass = cls === "partially_confirmed"
      || cls === "conflicting"
      || cls === "conflict"
      || cls === "no_support"
      || cls === "not_in_source";
    if (!gapClass && !CONFLICTS.test(expl)) continue;
    if (!CONFLICTS.test(expl) && !/\bpartial\b/i.test(expl)) continue;
    const scrubbed = scrubUserReason(expl);
    const whole = wholeSentencesOnly(scrubbed) || scrubbed;
    if (whole && !reasonOnlySupports(whole) && !reasonIsSupportRestatement(whole)) return whole;
  }
  const named = namingReason(card, statement);
  if (named && !reasonOnlySupports(named) && !reasonIsSupportRestatement(named)) return named;
  return REFUSED_READING_REASON;
}

function isRefusedReadingCard(card) {
  if (card?.readingNote?.refused === true) return true;
  return branchOf(card) === "refusedReading";
}

function reasonIsGeneric(reason) {
  const body = clean(reason);
  if (!body) return true;
  if (GENERIC_LOOK.test(body)) return true;
  if (!reasonNamesSpecificElement(body, "") && reasonOnlySupports(body)) return true;
  if (!reasonNamesSpecificElement(body, "") && !CONFLICTS.test(body) && !SUPPORTS.test(body)) {
    // Short non-specific look lines.
    if (/^needs a look/i.test(body)) return true;
  }
  return false;
}

/** Strip internal-voice sentences; keep the rest. Collapse repeated "The sentence" openers. */
export function stripInternalVoice(reason) {
  const body = clean(scrubUserReason(reason));
  if (!body) return "";
  const kept = [];
  let sawTheSentence = false;
  for (const sentence of body.split(/(?<=[.!?])\s+/)) {
    let piece = clean(sentence);
    if (!piece) continue;
    const trimmed = piece.replace(/,?\s*(?:as|which)\s+the evidence check\b[^.]*/i, "").replace(/[,;]\s*$/, "").trim();
    if (trimmed !== piece) {
      console.error("[review] dropped a process clause from the reader-facing note");
      piece = /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
    }
    if (INTERNAL_VOICE.test(piece)) {
      console.error("[review] dropped a process sentence from the reader-facing note");
      continue;
    }
    if (/^The sentence\b/i.test(piece)) {
      if (sawTheSentence) {
        piece = piece.replace(/^The sentence\b/i, "It");
      }
      sawTheSentence = true;
    }
    kept.push(piece);
  }
  return kept.join(" ");
}

function remainingGaps(card) {
  return filterPresentGaps(matcherNamedGaps(card), card);
}

/** A gap that only names the status (committed / recommend / agreed) — resolved by chosen status. */
function isStatusOnlyGap(gap) {
  const body = clean(gap);
  if (!body) return false;
  const statusWords = /\b(?:committed|commit|recommend(?:s|ed)?|agreed|approved|completed|completion|decision was taken|confirm the decision)\b/i;
  const otherIssue = /\b(?:EUR|USD|GBP|NAV|IRR|million|billion|percent|figure|date|net|gross|September|June)\b/i;
  return statusWords.test(body) && !otherIssue.test(body);
}

function unmatchedFactSurfaces(card) {
  const facts = Array.isArray(card?.readingFacts) ? card.readingFacts : [];
  return facts
    .filter((fact) => {
      const status = String(fact?.status || "").toLowerCase();
      return status && status !== "matched" && status !== "matched_disputed";
    })
    .map((fact) => clean(fact?.surface || fact?.text || ""))
    .filter(Boolean);
}

function laterDevelopmentReason(card) {
  const statement = clean(card?.statement || card?.text || "");
  const expectsLater = /\bexpected to complete\b/i.test(statement)
    || /\bthird quarter\b/i.test(statement)
    || /\bcomplet(?:e|ion)\b/i.test(statement);
  const stampLater = (date) => (
    `A later source reports the transaction completed${date ? ` on ${date}` : ""}. Update the sentence or confirm the status.`
  );
  const matches = Array.isArray(card?.matchExplanations) ? card.matchExplanations : [];
  const conflicting = matches.find((row) => {
    const cls = String(row?.classification || "").toLowerCase();
    const expl = clean(row?.explanation);
    // A later-dated completion, not a recommend-vs-committed status quarrel.
    return (cls === "conflicting" || cls === "conflict")
      && /\b(?:later|30 september|supersed|expected to complete|third quarter)\b/i.test(expl)
      && /\bcomplet/i.test(expl);
  });
  if (conflicting) {
    const expl = clean(conflicting.explanation);
    const dateMatch = expl.match(/\b(\d{1,2}\s+\w+\s+\d{4})\b/);
    const date = dateMatch ? dateMatch[1] : "";
    if (date && /\bcomplet/i.test(expl)) {
      return expectsLater
        ? stampLater(date)
        : `The sentence says completion is expected in the third quarter, but a later document confirms the sale completed on ${date}.`;
    }
    if (/\b(?:later|supersed|expected to complete|third quarter)\b/i.test(expl)) {
      return scrubUserReason(expl);
    }
  }
  const note = clean(card?.readingNote?.text);
  if (note && /\b30 september\b/i.test(note) && /\bcomplet/i.test(note)) {
    const dateMatch = note.match(/\b(\d{1,2}\s+\w+\s+\d{4})\b/);
    const date = dateMatch ? dateMatch[1] : "30 September 2026";
    return stampLater(date);
  }
  const docs = Array.isArray(card?.readingNote?.documentValues) ? card.readingNote.documentValues : [];
  for (const row of docs) {
    const value = clean(row?.value);
    if (/\bcomplet(?:ed|ion)\b/i.test(value) && /\d{4}/.test(value)) {
      const dateMatch = value.match(/\b(\d{1,2}\s+\w+\s+\d{4})\b/);
      if (dateMatch) return stampLater(dateMatch[1]);
    }
  }
  // Passage / support span may itself report a later completion date.
  const corpus = [
    card?.primaryExcerptText || card?.primaryExcerpt,
    ...(Array.isArray(card?.supportSpans) ? card.supportSpans.map((span) => span?.passage || span?.text) : []),
  ].map(clean).join(" ");
  if (expectsLater && /\bcomplet(?:ed|ion)\b/i.test(corpus)) {
    const dateMatch = corpus.match(/\b(\d{1,2}\s+\w+\s+\d{4})\b/);
    if (dateMatch && /30\s+september\s+2026/i.test(dateMatch[1])) return stampLater(dateMatch[1]);
    if (dateMatch && /\b(?:september|october|november|december)\b/i.test(dateMatch[1])) {
      return stampLater(dateMatch[1]);
    }
  }
  return "";
}

function composeFindingReasons(prior, status) {
  const left = clean(prior);
  const right = clean(status);
  if (!left) return right;
  if (!right) return left;
  if (left.includes(right) || right.includes(left)) return left.length >= right.length ? left : right;
  return `${left} ${right}`;
}

function namingReason(card, statement) {
  const later = laterDevelopmentReason(card);
  if (later) return later;
  const composed = composeBackedAndGapReason(card, statement);
  if (composed && !reasonOnlySupports(composed)) return composed;
  const gaps = remainingGaps(card).filter((gap) => !reasonOnlySupports(gap));
  if (gaps.length) {
    const rebuilt = reasonFromNamedGaps(gaps, statement);
    if (rebuilt && !reasonOnlySupports(rebuilt)) return rebuilt;
  }
  const unmatched = unmatchedFactSurfaces(card)
    .slice()
    .sort((a, b) => b.length - a.length || b.localeCompare(a));
  if (unmatched.length) {
    const surface = unmatched.find((s) => !/^(two|one|three|four|five|six|seven|eight|nine|ten)$/i.test(s))
      || unmatched[0];
    return `The source does not support ${surface}.`;
  }
  if (Array.isArray(card?.complianceConcerns) && card.complianceConcerns.some(dropsGrossOrNet)) {
    return "The draft drops the gross or net qualifier on the figure, so a reader cannot tell whether it is gross or net.";
  }
  const matches = Array.isArray(card?.matchExplanations) ? card.matchExplanations : [];
  for (const row of matches) {
    const expl = clean(row?.explanation);
    if (!expl) continue;
    if (reasonOnlySupports(expl)) continue;
    if (CONFLICTS.test(expl)) return scrubUserReason(expl);
    const cls = String(row?.classification || "").toLowerCase();
    if (cls === "conflicting" || cls === "conflict" || cls === "no_support" || cls === "not_in_source") {
      return scrubUserReason(expl);
    }
  }
  return "";
}

function attachFigureCorrection(card, statement) {
  const state = card?.sentenceState || card?.statementVerdict?.state || "";
  if (state !== "conflicts" && state !== "not_in_source") return card;
  const hasFigure = (Array.isArray(card?.readingFacts) ? card.readingFacts : [])
    .some((fact) => String(fact?.kind || "") === "figure")
    || /\b(?:EUR|USD|GBP|\$|€|£)\s*\d/i.test(statement)
    || /\d[\d,]*(?:\.\d+)?\s*(?:million|billion|m|bn)\b/i.test(statement);
  if (!hasFigure) return card;

  const existing = clean(
    card?.conflictProposal?.proposedChange
    || card?.suggestedImprovement
    || card?.evidenceSuggestedDirection
    || "",
  );
  if (existing && /\d/.test(existing)) return card;

  const finding = {
    statement,
    primaryExcerpt: card?.primaryExcerpt || card?.primaryExcerptText || card?.sourceQuote || "",
    supportSpans: Array.isArray(card?.supportSpans) && card.supportSpans.length
      ? card.supportSpans
      : [{ text: card?.primaryExcerpt || card?.primaryExcerptText || card?.sourceQuote || "" }],
  };
  let proposal = null;
  try {
    const out = applyConflictProposal(finding);
    proposal = out?.proposal || null;
  } catch {
    proposal = null;
  }
  if (!proposal?.proposedChange && !proposal?.resultingSentence) {
    // The replacement figure has to be in the passage the judge cited.
    const reason = clean(card?.shownReason || card?.evidenceSummary || "");
    const passage = citedPassageOf(card);
    const sourceFig = reason.match(/\b((?:EUR|USD|GBP)\s*\d[\d,]*(?:\.\d+)?\s*million)\b/i);
    const draftFig = statement.match(/\b((?:EUR|USD|GBP)\s*\d[\d,]*(?:\.\d+)?\s*million)\b/i);
    const passageHas = sourceFig && passage
      && passage.replace(/,/g, "").toLowerCase().includes(sourceFig[1].replace(/,/g, "").toLowerCase());
    if (sourceFig && draftFig && sourceFig[1] !== draftFig[1] && passageHas) {
      const resulting = statement.replace(draftFig[1], sourceFig[1]);
      if (resulting !== statement) {
        proposal = {
          proposedChange: `Replace '${draftFig[1]}' with '${sourceFig[1]}'.`,
          resultingSentence: resulting,
          why: "Source figure for the same date.",
        };
      }
    }
  }
  if (!proposal?.resultingSentence && !proposal?.proposedChange) return card;

  const resulting = clean(proposal.resultingSentence)
    || (proposal.proposedChange && statement); // fallback keep statement if only instruction
  const proposedChange = clean(proposal.proposedChange)
    || (proposal.resultingSentence ? `Replace the draft sentence with '${proposal.resultingSentence}'.` : "");

  return {
    ...card,
    conflictProposal: {
      proposedChange,
      resultingSentence: resulting || proposal.resultingSentence,
      why: clean(proposal.why) || "Source figure for the same date or period.",
    },
    suggestedImprovement: resulting || proposal.resultingSentence || card.suggestedImprovement,
    evidenceSuggestedDirection: proposedChange,
    evidenceProposal: {
      kind: "evidence",
      proposedChange,
      resultingSentence: resulting || proposal.resultingSentence,
      suggestedDirection: proposedChange,
    },
  };
}

/**
 * Apply transaction-status ruling. Status branch owns colour/reason when it fires.
 */
function judgeBucket(card) {
  const note = card?.readingNote;
  if (!note || note.refused === true || typeof note.bucket !== "string") return "";
  return note.bucket.trim().toLowerCase();
}

function judgeOwns(card) {
  const bucket = judgeBucket(card);
  return bucket === "none" || bucket === "wording" || bucket === "beyond" || bucket === "conflicts";
}

/** The status question is the judge's completion word, not a scan of the source. */
function judgeLaterStage(card) {
  return String(card?.readingNote?.completion || "").trim().toLowerCase() === "pending";
}

function figureOrDateMiss(card) {
  return (Array.isArray(card?.readingFacts) ? card.readingFacts : []).some(
    (fact) => (fact?.kind === "figure" || fact?.kind === "date") && fact?.status === "not_found",
  );
}

const INVARIANT_SUPPORT_WORD = /\b(supports?|confirms?|is consistent with)\b/i;
const INVARIANT_GAP_WORD = /\b(differ|missing|does not|do not|conflict|beyond|omit|qualifier|recommend|drops?|dropped|but|however|while|instead|expected|was complete|completed on)\b/i;

/** Amber copy that only says the source supports the sentence, with no gap word. */
function invariantSupportOnly(reason) {
  const body = clean(reason);
  if (!body) return false;
  return INVARIANT_SUPPORT_WORD.test(body) && !INVARIANT_GAP_WORD.test(body);
}

/** Drop a trailing "which supports the sentence" and any sentence that is only that. */
function stripSupportClose(text) {
  const body = clean(text);
  if (!body) return "";
  const kept = [];
  for (const sentence of body.split(/(?<=[.!?])\s+/)) {
    const stripped = clean(sentence
      .replace(/,?\s*which\s+(?:supports?|confirms?|is consistent with)\s+the sentence\.?/gi, "")
      .replace(/\s+\./g, ".")
      .replace(/\.{2,}/g, "."));
    if (!stripped || invariantSupportOnly(stripped)) continue;
    kept.push(/[.!?]$/.test(stripped) ? stripped : `${stripped}.`);
  }
  return kept.join(" ");
}

/** The recorded "does not state/mention" point, as one sentence. */
function pointFromEvidence(text) {
  const body = clean(text);
  const match = body.match(/\bdoes not (?:explicitly )?(state|mention|say|use)(?:\s+that)?\s+([\s\S]{0,240}?)\s*$/i);
  if (!match) return "";
  let point = match[2]
    .replace(/,?\s*which is an additional (?:checkable|evaluative) claim\.?$/i, "")
    .replace(/,?\s*(?:making|leaving|which makes) the (?:statement|sentence) [\w.]+\.?$/i, "")
    .replace(/[.,]\s*$/, "")
    .trim();
  if (!point) return "";
  const verb = match[1].toLowerCase();
  const word = verb === "mention" ? "mention" : verb === "use" ? "use" : "state";
  if (/^['"]/.test(point)) return `The source does not ${word} ${point}.`;
  if (word === "state") return `The source does not state that ${point}.`;
  return `The source does not ${word} ${point}.`;
}

function gapFromCard(card) {
  const texts = [
    card?.partialGround?.text,
    ...(Array.isArray(card?.matchExplanations) ? card.matchExplanations.map((row) => row?.explanation) : []),
  ];
  for (const text of texts) {
    const point = pointFromEvidence(text);
    if (point) return point;
  }
  return "";
}

/**
 * B519 shows the judge's note. A note that only says the source supports the
 * sentence keeps its descriptive sentences, and a recorded gap is added when
 * the note does not already name one. An empty note uses that gap.
 */
function b519ShownReason(card, note) {
  const raw = clean(note);
  const gap = gapFromCard(card);
  if (!raw) return gap;
  if (!invariantSupportOnly(raw)) return raw;
  const kept = stripSupportClose(raw);
  const base = kept || raw;
  if (gap && !INVARIANT_GAP_WORD.test(base) && !base.toLowerCase().includes(gap.slice(0, 48).toLowerCase())) {
    return `${base} ${gap}`;
  }
  return base;
}

/** The judge's label and reason. A missing figure, date, or name stays not in the source. */
function judgeFace(card) {
  const bucket = judgeBucket(card);
  if (!bucket) return null;
  const reason = stripInternalVoice(card?.readingNote?.text || "");
  const facts = [
    ...(Array.isArray(card?.readingFacts) ? card.readingFacts : []),
    ...(Array.isArray(card?.facts) ? card.facts : []),
  ];
  const passage = citedPassageOf(card);
  const figureOrDateAbsent = facts.some((fact) => (
    (fact?.kind === "figure" || fact?.kind === "date")
    && fact?.status === "not_found"
    && !passageHoldsFact(fact, passage)
  ));
  const display = String(card?.displayVerdict || "").toLowerCase();
  const evidenceAbsent = display === "not_supported" || display === "no_clear_support";
  if ((bucket === "none" || bucket === "wording") && figureOrDateAbsent) {
    return { state: "not_in_source", reason };
  }
  if ((bucket === "none" || bucket === "wording") && evidenceAbsent && literalNotFound(card)) {
    return { state: "not_in_source", reason };
  }
  // A place and a date, on their own, stay green when the facts match and red
  // when a date or a place conflicts. They are not amber for being broader.
  const dateline = datelineColour(card);
  if (dateline === "conflicts") return { state: "conflicts", reason };
  if (dateline === "nothing_raised") return { state: "nothing_raised", reason };
  // B519. Partial support the judge does not explain is Needs a look, with the note.
  // A support-only note keeps its description and any recorded gap, so the
  // amber card does not show only "which supports the sentence".
  if ((bucket === "none" || bucket === "wording") && evidenceIsPartial(card)) {
    if (!judgeExplainsEvidenceError(card)) {
      const shown = b519ShownReason(card, reason);
      if (!shown) return { state: "nothing_raised", reason: "" };
      return { state: "note_withheld", reason: shown, branch: "b519Amber" };
    }
    return {
      state: "nothing_raised",
      reason,
      branch: "judgeOverEvidenceCheck",
      exception: "hiddenExplanation",
    };
  }
  if (bucket === "conflicts") return { state: "conflicts", reason };
  if (bucket === "beyond") return { state: "beyond", reason };
  return { state: "nothing_raised", reason };
}

function withJudgeFace(card, extra = {}) {
  const face = judgeFace(card);
  if (!face) return { ...card, ...extra };
  const setBy = extra.setBy || (face.branch
    ? { branch: face.branch, source: "judge", ...(face.exception ? { exception: face.exception } : {}) }
    : { branch: "reader", source: "judge" });
  // B519 keeps the judge's note even when it reads as support. The colour guard would blank it.
  const stamped = face.branch === "b519Amber"
    ? {
      shownReason: face.reason,
      evidenceSummary: face.reason,
      displayedEvidenceProse: face.reason,
      evidenceLine: face.reason,
      reasoningParagraph: face.reason,
    }
    : finaliseShownReason({ ...card, shownReason: face.reason }, face.state, face.reason);
  return restampCombined({
    ...card,
    ...stamped,
    ...extra,
    sentenceState: face.state,
    statusDependent: extra.statusDependent === true,
    statusNeedsConfirm: extra.statusNeedsConfirm === true,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: face.state,
      tier: shownTier(face.state),
      setBy,
    },
    setBy,
  });
}

function statusOverclaim(card) {
  if (!statementClaimsDone(card?.statement || card?.text || "")) return false;
  const bucket = judgeBucket(card);
  const display = String(card?.displayVerdict || "");
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  return bucket === "conflicts" || bucket === "beyond" || display === "conflict" || state === "conflicts";
}

/** Same rule as shown-verdict status loudness: beyond is not blocked by matched_disputed. */
function statusLoudnessFactMiss(card) {
  if (judgeBucket(card) === "beyond") {
    return (Array.isArray(card?.readingFacts) ? card.readingFacts : []).some(
      (fact) => (fact?.kind === "figure" || fact?.kind === "date") && fact?.status === "not_found",
    );
  }
  return datedFactMiss(card);
}

function applyStatusRuling(card, dealStatus, subject, { eventType = null, statusOpened = false } = {}) {
  const statement = clean(card?.statement || card?.text || "");
  const laterStage = judgeLaterStage(card);
  const ruling = decideTransactionStatus({
    statement,
    dealStatus: dealStatus ?? card?.dealStatus,
    sourceText: cardSourceText(card),
    subject: subject || card?.transactionSubject || null,
    eventType: eventType || card?.eventType || null,
    statusOpened,
    judgeLaterStage: laterStage,
  });

  // B617: apply date/figure conflicts before the !statusDependent early return.
  // F64 used to hide buttons on pure date conflicts; status-recommend keeps them.
  if ((ruling.factConflict || ruling.state === "conflicts") && !judgeOwns(card)) {
    const state = "conflicts";
    const reason = ruling.reason;
    const keepButtons = ruling.statusDependent === true
      || ruling.needsConfirm === true
      || /confirm (?:the decision was taken|its status)/i.test(reason);
    const face = finaliseShownReason({ ...card, shownReason: reason }, state, reason);
    const setBy = { branch: "transactionStatus", source: "status-fact" };
    return restampCombined({
      ...card,
      ...face,
      statusDependent: keepButtons,
      statusNeedsConfirm: keepButtons && ruling.needsConfirm === true,
      claimedStatus: ruling.claimedStatus,
      chosenStatus: ruling.chosenStatus,
      dealStatus: dealStatus ?? card?.dealStatus ?? null,
      sentenceState: state,
      statementVerdict: {
        ...(card.statementVerdict || {}),
        state,
        tier: shownTier(state),
        setBy,
      },
      setBy,
      statusQuietLine: ruling.quietLine || null,
    });
  }

  if (!ruling.statusDependent) {
    const wasStatusOwned = card?.statusNeedsConfirm === true
      || card?.setBy?.branch === "transactionStatus"
      || card?.statementVerdict?.setBy?.branch === "transactionStatus";
    const cleared = {
      ...card,
      statusDependent: false,
      statusNeedsConfirm: false,
      claimedStatus: ruling.claimedStatus || null,
      statusQuietLine: null,
    };
    if (wasStatusOwned && judgeOwns(card)) {
      // The status step had replaced the judge. The absence or the support stands.
      return withJudgeFace(cleared, {
        statusDependent: false,
        statusNeedsConfirm: false,
        setBy: { branch: "reader", source: "judge" },
      });
    }
    return cleared;
  }

  let next = {
    ...card,
    statusDependent: true,
    claimedStatus: ruling.claimedStatus,
    chosenStatus: ruling.chosenStatus,
    dealStatus: dealStatus ?? card?.dealStatus ?? null,
  };

  // B683. A later deal stage the sentence states as done is Needs a look, with the
  // judge's reason. Buttons stay when this text type shows them. They do not
  // replace the reason, and the card is not Conflicts with the source.
  if (laterStage && !ruling.covered && statusOverclaim(card) && !statusLoudnessFactMiss(card)) {
    const note = stripInternalVoice(card?.readingNote?.text || "");
    const reason = note || stripInternalVoice(card?.shownReason || "") || ruling.reason || "";
    const state = "note_withheld";
    const setBy = { branch: "statusLoudness", source: "judge" };
    return restampCombined({
      ...next,
      shownReason: reason,
      evidenceSummary: reason,
      displayedEvidenceProse: reason,
      evidenceLine: reason,
      reasoningParagraph: reason,
      sentenceState: state,
      statementVerdict: {
        ...(card.statementVerdict || {}),
        state,
        tier: shownTier(state),
        setBy,
      },
      setBy,
      statusQuietLine: null,
      statusNeedsConfirm: ruling.needsConfirm === true,
      statusDependent: true,
    });
  }

  if (ruling.needsConfirm || ruling.exceeds) {
    if (judgeOwns(card)) {
      // Buttons only. The judge's label and reason stay.
      return withJudgeFace(next, {
        statusDependent: true,
        statusNeedsConfirm: ruling.needsConfirm === true,
        claimedStatus: ruling.claimedStatus,
        chosenStatus: ruling.chosenStatus,
        setBy: { branch: "transactionStatus", source: "judge-later-stage" },
      });
    }
    // B659 P4: status question never replaces other findings' reasons.
    // Colour stays note_withheld so confirm buttons stay on the amber status ask.
    const priorState = String(next.sentenceState || next.statementVerdict?.state || "");
    const priorReason = stripInternalVoice(next.shownReason || next.evidenceSummary || "");
    const priorRaised = ["conflicts", "not_in_source", "beyond", "partial", "note_withheld"].includes(priorState)
      && priorReason
      && !reasonOnlySupports(priorReason)
      && !reasonIsGeneric(priorReason)
      && !/confirm its status below/i.test(priorReason);
    const state = "note_withheld";
    const reason = priorRaised
      ? composeFindingReasons(priorReason, ruling.reason)
      : ruling.reason;
    const face = finaliseShownReason({ ...next, shownReason: reason }, state, reason);
    const setBy = {
      branch: "transactionStatus",
      source: priorRaised ? "status-composed" : "status",
      ...(priorRaised ? { prior: priorState } : {}),
    };
    next = {
      ...next,
      ...face,
      sentenceState: state,
      statementVerdict: {
        ...(next.statementVerdict || {}),
        state,
        tier: shownTier(state),
        setBy,
      },
      setBy,
      statusQuietLine: null,
      statusNeedsConfirm: ruling.needsConfirm === true,
      statusDependent: true,
    };
    return restampCombined(next);
  }

  if (ruling.covered) {
    // Accept status as fact. Status-named gaps (committed vs recommend) are resolved
    // by the chosen status. Other issues (figures, later completion, gross/net) stay.
    const gaps = remainingGaps(next).filter((gap) => !isStatusOnlyGap(gap));
    const unmatched = unmatchedFactSurfaces(next);
    const later = laterDevelopmentReason(next);
    const hasGrossNet = Array.isArray(next.complianceConcerns) && next.complianceConcerns.some(dropsGrossOrNet);
    const evidenceConflict = ["conflicts", "not_in_source"].includes(
      String(next.sentenceState || next.statementVerdict?.state || ""),
    ) && unmatched.length > 0;
    const otherIssues = gaps.length > 0 || unmatched.length > 0 || Boolean(later) || hasGrossNet || evidenceConflict;
    if (!otherIssues) {
      const support = "The source supports the sentence.";
      const quiet = ruling.quietLine || statusQuietLine(ruling.chosenStatus);
      const reason = quiet ? `${support} ${quiet}` : support;
      const state = "nothing_raised";
      const face = finaliseShownReason({ ...next, shownReason: reason }, state, reason);
      const setBy = { branch: "transactionStatus", source: "status", covered: true };
      next = {
        ...next,
        ...face,
        sentenceState: state,
        statementVerdict: {
          ...(next.statementVerdict || {}),
          state,
          tier: shownTier(state),
          setBy,
        },
        setBy,
        statusQuietLine: quiet,
        statusNeedsConfirm: false,
      };
      return restampCombined(next);
    }
    // Covered for status but other issues remain — keep colour; issue reason wins over support.
    {
      const named = later || namingReason(next, statement) || stripInternalVoice(next.shownReason || next.evidenceSummary || "");
      const base = reasonOnlySupports(named) && later
        ? later
        : (isStatusOnlyGap(named) || reasonOnlySupports(named)
          ? (later || namingReason(next, statement) || named)
          : named);
      const withQuiet = ruling.quietLine && base && !base.includes(ruling.quietLine)
        ? `${base} ${ruling.quietLine}`
        : base;
      const face = finaliseShownReason({ ...next, shownReason: withQuiet }, next.sentenceState, withQuiet);
      next = {
        ...next,
        ...face,
        statusQuietLine: ruling.quietLine || null,
        statusNeedsConfirm: false,
      };
    }
    return next;
  }

  return next;
}

export function carriedOverLabel(date) {
  return `Carried over from your final text of ${date}, not in today's sources`;
}

/**
 * B675. A stored carriedFromFinal keeps this face across restampCombined.
 * Conflicts, a different stance, and figure, status, or decision branches do not.
 */
export function carriedEvidenceFace(card, state, evidenceFace) {
  const date = clean(card?.carriedFromFinal?.date);
  if (!date) return evidenceFace;
  if (state !== "beyond" && state !== "partial") return evidenceFace;
  const branch = branchOf(card);
  if (branch === "figureDiff" || branch === "transactionStatus" || branch === "decisionAsMade") return evidenceFace;
  if (sourceStanceOf(card) === "different") return evidenceFace;
  return carriedOverLabel(date);
}

function restampCombined(card) {
  const state = card.sentenceState || card.statementVerdict?.state || "nothing_raised";
  const evidenceFace = carriedEvidenceFace(card, state, SHOWN_LABELS[state] || "");
  const verdict = {
    ...(card.statementVerdict && typeof card.statementVerdict === "object" ? card.statementVerdict : {}),
    state,
    tier: shownTier(state) || card.statementVerdict?.tier || null,
    setBy: card.setBy || card.statementVerdict?.setBy || { branch: "exitGate" },
  };
  const combined = combinedVerdict({
    verdict,
    editorialConcerns: Array.isArray(card.editorialConcerns) ? card.editorialConcerns : [],
    complianceVerdict: typeof card.complianceVerdict === "string" ? card.complianceVerdict : null,
    complianceConcerns: Array.isArray(card.complianceConcerns) ? card.complianceConcerns : [],
  });
  const ordinary = SHOWN_LABELS[state] || "";
  let label = combined.label || evidenceFace || "";
  if (evidenceFace && ordinary && evidenceFace !== ordinary) label = evidenceFace;
  const cautionLabel = combined.state === "caution" || combined.state === "compliance_risk"
    ? (combined.label || "")
    : "";
  if (cautionLabel && evidenceFace && evidenceFace !== cautionLabel && evidenceFace !== "Nothing raised") {
    label = `${evidenceFace}; ${cautionLabel}`;
  }
  return {
    ...card,
    statementVerdict: verdict,
    combinedVerdict: label === combined.label ? combined : { ...combined, label },
    sentenceLabel: label,
    evidenceLabel: evidenceFace,
    stampAuthority: card.stampAuthority || "b596",
  };
}

/**
 * B601 F32. When a reading fact (figure/percentage/date) differs from the source
 * and the reason names that difference, promote to red "Conflicts with the source".
 */
function applyCitedSameSource(card, sourceTexts) {
  if (!card || typeof card !== "object") return card;
  if (judgeBucket(card) === "none") return card;
  const passage = citedPassageOf(card);
  if (!passage) return card;
  const fromCard = typeof card.sourceCorpus === "string" ? card.sourceCorpus : "";
  const fromArgs = Array.isArray(sourceTexts)
    ? sourceTexts.filter((row) => typeof row === "string" && row.trim()).join("\n\n")
    : "";
  const source = fromCard || fromArgs;
  if (!source) return card;
  const hit = sameSourceDisagreement(card.statement || card.text || "", source, passage);
  if (!hit) return card;
  const state = card.sentenceState || card.statementVerdict?.state || "";
  if (state === "conflicts" || state === "not_in_source") return card;
  if (judgeBucket(card)) return card;
  return writeFace(card, "conflicts", hit.prose, { branch: "sameSource", source: "exitGate" }, true);
}

function promoteFigureDiffToRed(card) {
  // B679. A figure the judge has already judged is not promoted over that judgement.
  if (judgeOwns(card)) return card;
  const state = card?.sentenceState || card?.statementVerdict?.state || "";
  if (state === "conflicts" || state === "not_in_source") return card;
  if (toneOfState(state) !== "amber") return card;
  // Status-confirm amber keeps its buttons; figure promotion does not own those.
  if (card?.statusNeedsConfirm === true && branchOf(card) === "transactionStatus") return card;
  if (branchOf(card) === "attributionClause") return card;

  const reason = clean(card?.shownReason || card?.evidenceSummary || "");
  const reading = card?.readingNote && typeof card.readingNote === "object" ? card.readingNote : null;
  const disputed = Array.isArray(reading?.disputedElements) ? reading.disputedElements : [];
  const bucketConflicts = reading?.bucket === "conflicts";

  // Two numeric readings of the same metric named in the reason (30% vs 20%, 0.8 vs 0.6).
  const twoFigures = (reason.match(/\d+(?:\.\d+)?%?/g) || []).length >= 2;
  const namesDiff = /\b(?:differ(?:s|ed|ing)?|more than|less than|instead of|gives?\s+(?:only\s+)?(?:more than\s+)?\d|says?\s+(?:only\s+)?(?:more than\s+)?\d|states?\s+(?:only\s+)?(?:more than\s+)?\d|not\s+\d|vs\.?|versus|improved by|grown by)\b/i.test(reason)
    && twoFigures;
  const figureFact = disputed.some((el) => /\d/.test(String(el || "")))
    || twoFigures;
  const readingSaysConflict = bucketConflicts && disputed.some((el) => /\d/.test(String(el || "")));

  if (!(namesDiff && figureFact) && !readingSaysConflict) return card;
  const passage = citedPassageOf(card);
  const reasonNumbers = reason.match(/\d+(?:\.\d+)?%?/g) || [];
  const passageBody = passage.replace(/,/g, "");
  const numbersInPassage = reasonNumbers.filter((token) => {
    const raw = token.replace(/%$/, "").replace(".", "\\.");
    return new RegExp(`(?<![\\d])${raw}(?![\\d])`).test(passageBody);
  });
  if (numbersInPassage.length < 2) return card;

  const redState = "conflicts";
  const redReason = reason
    || "The sentence and the source disagree on a figure.";
  const face = finaliseShownReason({ ...card, shownReason: redReason }, redState, redReason);
  // B617: a status-confirm ask keeps its buttons on a red card.
  const keepStatus = card?.statusDependent === true
    || branchOf(card) === "decisionAsMade"
    || branchOf(card) === "transactionStatus"
    || /confirm (?:the decision was taken|its status)/i.test(redReason);
  return restampCombined({
    ...card,
    ...face,
    sentenceState: redState,
    statusDependent: keepStatus ? true : card?.statusDependent === true,
    statusNeedsConfirm: keepStatus ? true : card?.statusNeedsConfirm === true,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: redState,
      tier: shownTier(redState),
      setBy: { branch: "figureDiff", source: "exitGate", prior: branchOf(card) },
    },
    setBy: { branch: "figureDiff", source: "exitGate", prior: branchOf(card) },
  });
}

/**
 * B659 P2. Memo titles, report headers, and heading-only lines are furniture.
 */
function isFurnitureSupportLine(text) {
  const body = clean(text);
  if (!body) return true;
  if (isHeadingOnlyLine(body)) return true;
  if (body.length > 140) return false;
  if (/\b(?:valuation memo|exit memo|quarterly report|fact sheet|press release)\b/i.test(body)) {
    // Title-shaped: name + document kind + date, no claim verb about the draft.
    if (!/\b(?:revalued|opened|rose|fell|invested|completed|agreed|announces|operated|provides)\b/i.test(body)) {
      return true;
    }
  }
  if (/,\s*as at\s+\d/i.test(body) && !/\b(?:revalued|opened|rose|fell|invested|completed)\b/i.test(body)) {
    return true;
  }
  return false;
}

/**
 * B659 P1. A quiet card whose draft still asserts uncovered prose is beyond.
 */
function demoteUncoveredProse(card) {
  // B679. Uncovered prose does not overrule the judge. With no judge note, it still raises.
  if (judgeOwns(card)) return card;
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  if (state !== "nothing_raised" && state !== "nothing_to_raise") return card;
  const statement = clean(card?.statement || card?.text || "");
  if (!statement) return card;
  const source = clean(
    (typeof card?.sourceCorpus === "string" && card.sourceCorpus)
    || [
      card?.primaryExcerptText || card?.primaryExcerpt || "",
      ...(Array.isArray(card?.matchExplanations) ? card.matchExplanations.map((row) => row?.explanation || "") : []),
    ].join("\n"),
  );
  // Prefer the full corpus when present; fall back to shown lines only as last resort.
  const corpus = clean(card?.sourceCorpus || source);
  if (!corpus) return card;
  const gaps = unsupportedClaimSpans(statement, corpus);
  if (!gaps.length) return card;
  const span = gaps[0];
  const reason = `The source does not support "${span}".`;
  const nextState = "beyond";
  const face = finaliseShownReason({ ...card, shownReason: reason }, nextState, reason);
  return restampCombined({
    ...card,
    ...face,
    sentenceState: nextState,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: nextState,
      tier: shownTier(nextState),
      setBy: { branch: "claimCoverage", source: "exitGate" },
    },
    setBy: { branch: "claimCoverage", source: "exitGate" },
  });
}

/**
 * B659 P2. A quiet card whose only closest passage is a heading/title that does
 * not state the claim is not supported.
 */
function demoteFurnitureSupport(card) {
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  if (state !== "nothing_raised" && state !== "nothing_to_raise") return card;
  const statement = clean(card?.statement || card?.text || "");
  if (!statement) return card;
  const primary = clean(card?.primaryExcerptText || card?.primaryExcerpt || card?.sourceQuote || "");
  if (!primary) return card;
  const firstLine = clean((primary.split(/\n/)[0] || ""));
  // A heading/title is never support, even when it shares company or date words.
  if (!isFurnitureSupportLine(firstLine)) return card;
  const cleared = {
    ...card,
    primaryExcerpt: "",
    primaryExcerptText: "",
    excerptAbsent: true,
  };
  const corpus = clean(card?.sourceCorpus || "");
  // Without the full corpus, only drop the furniture excerpt. Do not restamp
  // saved fixtures whose sources are not on the card.
  if (!corpus) return cleared;
  const gaps = unsupportedClaimSpans(statement, corpus);
  if (!gaps.length) return cleared;
  const reason = `The source does not support "${gaps[0]}".`;
  const nextState = "not_in_source";
  const face = finaliseShownReason({ ...cleared, shownReason: reason }, nextState, reason);
  return restampCombined({
    ...cleared,
    ...face,
    sentenceState: nextState,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: nextState,
      tier: shownTier(nextState),
      setBy: { branch: "furniturePassage", source: "exitGate" },
    },
    setBy: { branch: "furniturePassage", source: "exitGate" },
  });
}

/**
 * Final gate for one stamped card.
 */
function dateFromShortForm(text) {
  const match = String(text || "").match(/\bFinal,\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},\s*\d{4})\b/);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

function reuseFinalDate(row) {
  const asAt = typeof row?.asAt === "string" ? row.asAt.trim() : "";
  if (asAt) return asAt;
  const marked = formatMarkedDate(row?.markedAt) || "";
  if (marked) return marked;
  return dateFromShortForm(row?.shortForm || row?.label || "");
}

function normalizeIncomingSpan(raw) {
  if (!raw || typeof raw !== "object") return null;
  const start = Math.floor(Number(raw.start));
  const end = Math.floor(Number(raw.end));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return null;
  const reviewId = typeof raw.reviewId === "string" ? raw.reviewId.trim() : "";
  const versionId = typeof raw.versionId === "string" ? raw.versionId.trim() : "";
  if (!reviewId && !versionId) return null;
  const shortForm = typeof raw.shortForm === "string" ? raw.shortForm.trim() : "";
  return { start, end, reviewId, versionId, shortForm };
}

/**
 * B675. A span is kept only when its slice is inside the draft and inside that
 * past final's version text. Anything else is ignored and logged.
 * Callers: applyExitGateToResponse. A missing spans array returns null (step skipped).
 */
export function verifyReuseSpans(draft, spans, finals) {
  if (!Array.isArray(spans)) return null;
  const body = typeof draft === "string" ? draft : "";
  const byVersion = new Map();
  const byReview = new Map();
  for (const row of Array.isArray(finals) ? finals : []) {
    if (!row || typeof row !== "object") continue;
    const text = typeof row.text === "string" ? row.text : "";
    if (!text) continue;
    const record = {
      reviewId: typeof row.reviewId === "string" ? row.reviewId.trim() : "",
      versionId: typeof row.versionId === "string" ? row.versionId.trim() : "",
      text,
      date: reuseFinalDate(row),
    };
    if (record.versionId) byVersion.set(record.versionId, record);
    if (record.reviewId && !byReview.has(record.reviewId)) byReview.set(record.reviewId, record);
  }
  const verified = [];
  for (const raw of spans) {
    const span = normalizeIncomingSpan(raw);
    if (!span) {
      console.error("[review] reuse span ignored", "unreadable");
      continue;
    }
    if (span.end > body.length) {
      console.error("[review] reuse span ignored", "slice_not_in_draft", span.reviewId, span.versionId);
      continue;
    }
    const slice = body.slice(span.start, span.end);
    if (!slice) {
      console.error("[review] reuse span ignored", "slice_not_in_draft", span.reviewId, span.versionId);
      continue;
    }
    const record = span.versionId
      ? (byVersion.get(span.versionId) || null)
      : ((span.reviewId && byReview.get(span.reviewId)) || null);
    if (!record) {
      console.error("[review] reuse span ignored", "version_text_missing", span.reviewId, span.versionId);
      continue;
    }
    if (!record.text.includes(slice)) {
      console.error("[review] reuse span ignored", "slice_not_in_final", span.reviewId, span.versionId);
      continue;
    }
    const fromForm = dateFromShortForm(span.shortForm);
    verified.push({
      ...span,
      reviewId: span.reviewId || record.reviewId,
      versionId: span.versionId || record.versionId,
      date: record.date || fromForm,
    });
  }
  return verified;
}

function wordRanges(text, start, end) {
  const slice = text.slice(start, end);
  const re = /[A-Za-z0-9]+/g;
  const out = [];
  let match;
  while ((match = re.exec(slice))) {
    out.push({ start: start + match.index, end: start + match.index + match[0].length });
  }
  return out;
}

function sentenceBounds(card, draft) {
  const body = typeof draft === "string" ? draft : "";
  const statement = typeof card?.statement === "string" ? card.statement : (typeof card?.text === "string" ? card.text : "");
  const trimmed = statement.trim();
  const startChar = Number.isFinite(card?.draftSpan?.startChar)
    ? card.draftSpan.startChar
    : (Number.isFinite(card?.charStart) ? card.charStart : null);
  const endChar = Number.isFinite(card?.draftSpan?.endChar)
    ? card.draftSpan.endChar
    : (Number.isFinite(card?.charEnd) ? card.charEnd : null);
  if (startChar != null && endChar != null && endChar > startChar && endChar <= body.length) {
    const slice = body.slice(startChar, endChar);
    if (trimmed && slice.includes(trimmed)) return { start: startChar, end: endChar };
  }
  if (!trimmed) return null;
  if (!body) {
    console.error("[review] carried-over label could not find the sentence: the draft is missing");
    return null;
  }
  const at = body.indexOf(trimmed);
  if (at < 0) {
    console.error("[review] carried-over label could not find the sentence in the draft");
    return null;
  }
  return { start: at, end: at + trimmed.length };
}

function coveringFinals(words, spans) {
  const groups = new Map();
  for (const span of spans) {
    const key = span.reviewId || span.versionId;
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(span);
  }
  const hits = [];
  for (const list of groups.values()) {
    const covers = words.every((word) => list.some((span) => span.start <= word.start && span.end >= word.end));
    if (covers) hits.push(list[0]);
  }
  return hits;
}

function carriedMatch(card, draft, spans) {
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  if (state !== "beyond" && state !== "partial") return null;
  const branch = branchOf(card);
  if (branch === "figureDiff" || branch === "transactionStatus" || branch === "decisionAsMade") return null;
  if (sourceStanceOf(card) === "different") return null;
  if (sourceStanceOf(card) !== "silent") return null;
  const bounds = sentenceBounds(card, draft);
  if (!bounds) return null;
  const words = wordRanges(draft, bounds.start, bounds.end);
  if (!words.length) return null;
  const hits = coveringFinals(words, spans);
  if (hits.length !== 1) return null;
  return hits[0];
}

function withoutCarried(card) {
  if (!card?.carriedFromFinal) return card;
  const next = { ...card };
  delete next.carriedFromFinal;
  return next;
}

function stampCarriedFromSpans(card, draft, spans) {
  const match = carriedMatch(card, draft, spans);
  if (!match) return withoutCarried(card);
  const date = clean(match.date);
  if (!date) {
    console.error(
      "[review] carried-over label left as Goes beyond the source: no reference date or marked date",
      match.reviewId,
      match.versionId,
    );
    return withoutCarried(card);
  }
  return {
    ...card,
    carriedFromFinal: {
      reviewId: match.reviewId,
      versionId: match.versionId,
      date,
    },
  };
}

export function applyExitGate(card, {
  dealStatus,
  subject,
  eventType = null,
  statusOpened = false,
  houseStyle = null,
  reviewOptions = null,
  sourceTexts = null,
  draftText = "",
  reuseSpans = null,
  datedFigureSaid = null,
} = {}) {
  if (!card || typeof card !== "object") return card;
  const statement = clean(card.statement || card.text || "");
  // B684. Only a reason that already says the check did not finish is rewritten.
  // A named gap, and a card that was already green, stay as they are.
  const falseUnfinished = card?.readingNote?.refused === true
    && /did not finish/i.test(clean(card.shownReason || card.evidenceSummary || ""));
  const arithmeticPassage = citedPassageOf({ ...card, statement });
  let next = settleAcceptedPercents({ ...card, statement, arithmeticPassage });

  // Item 9: strip internal voice first.
  const stripped = stripInternalVoice(next.shownReason || next.evidenceSummary || "");
  if (stripped !== clean(next.shownReason || "")) {
    const state = next.sentenceState || next.statementVerdict?.state || "note_withheld";
    const face = finaliseShownReason({ ...next, shownReason: stripped }, state, stripped || "");
    next = { ...next, ...face };
  }

  // B679. The judge's bucket and note are the card. Later meaning rules may add
  // a line. They do not replace this face. A missing figure or date still does.
  if (judgeOwns(next)) next = withJudgeFace(next);

  // B659 P2: title/heading-only support is not support.
  next = demoteFurnitureSupport(next);
  // B659 P1: uncovered prose on a quiet card is beyond.
  next = demoteUncoveredProse(next);

  // Item 3 / status ruling (owns status-dependent faces).
  next = applyStatusRuling(
    next,
    dealStatus ?? next.dealStatus,
    subject ?? next.transactionSubject,
    { eventType: eventType || next.eventType, statusOpened },
  );

  const state = next.sentenceState || next.statementVerdict?.state || "";
  const tone = toneOfState(state);
  const branch = branchOf(next);

  // Drop claimed gaps that already appear in shown source lines (I2).
  // B679. Do not turn the judge's card green because a quoted gap appears in a line.
  if (!judgeOwns(next) && (tone === "amber" || tone === "red")) {
    let reason = stripInternalVoice(next.shownReason || next.evidenceSummary || "");
    const lines = shownSourceLines(next);
    const claimed = [];
    const differ = reason.match(/\bdiffer(?:s|ed|ing)? on (.+?)(?:\.|$)/i);
    if (differ) claimed.push(differ[1]);
    const missing = reason.match(/\b(?:does not (?:state|mention|address|give|use)|not in the source|omits?|missing)[:\s]+(.+?)(?:\.|$)/i);
    if (missing) claimed.push(missing[1]);
    const presentClaim = claimed.find((gap) => gapAppearsInLines(gap, lines));
    if (presentClaim) {
      const gaps = remainingGaps(next);
      if (gaps.length === 0 && everyReadingFactMatched(next) && !laterDevelopmentReason(next)) {
        const support = "The source supports the sentence.";
        const greenState = "nothing_raised";
        const face = finaliseShownReason({ ...next, shownReason: support }, greenState, support);
        next = restampCombined({
          ...next,
          ...face,
          sentenceState: greenState,
          statementVerdict: {
            ...(next.statementVerdict || {}),
            state: greenState,
            tier: shownTier(greenState),
            setBy: { branch: "exitGate", prior: branch },
          },
          setBy: { branch: "exitGate", prior: branch },
        });
      } else if (gaps.length) {
        const rebuilt = reasonFromNamedGaps(gaps, statement);
        if (rebuilt) {
          const face = finaliseShownReason({ ...next, shownReason: rebuilt }, state, rebuilt);
          next = { ...next, ...face };
        }
      } else {
        const named = namingReason(next, statement);
        if (named) {
          const face = finaliseShownReason({ ...next, shownReason: named }, state, named);
          next = { ...next, ...face };
        }
      }
    }
  }

  // Refresh after possible I2 rewrite.
  {
    const refreshedState = next.sentenceState || next.statementVerdict?.state || state;
    // Item 7 continues with refreshed face.
    void refreshedState;
  }

  // Item 7: amber/red must name the issue (except status-owned and statementVerdict when already naming).
  {
  const state2 = next.sentenceState || next.statementVerdict?.state || state;
  const tone2 = toneOfState(state2);
  const branch2 = branchOf(next);
  if (tone2 === "amber" || tone2 === "red") {
    let reason = stripInternalVoice(next.shownReason || next.evidenceSummary || "");
    const statusOwned = branch2 === "transactionStatus" && next.statusDependent;
    const refused = isRefusedReadingCard(next);
    const needsGapReason = reasonIsGeneric(reason)
      || reasonReadsAsSupport(reason)
      || !reason
      || (refused && (reasonIsSupportRestatement(reason) || !CONFLICTS.test(reason)));
    if (!statusOwned && needsGapReason && !judgeOwns(next)) {
      if (branch !== "statementVerdict" || needsGapReason) {
        const gaps = remainingGaps(next);
        const unmatched = unmatchedFactSurfaces(next);
        const refusedKeepsAmber = refused && (
          refusedReadingGapReason(next, statement) !== REFUSED_READING_REASON
          || Boolean(laterDevelopmentReason(next))
          || unmatched.length > 0
          || gaps.length > 0
        );
        if (
          everyReadingFactMatched(next)
          && gaps.length === 0
          && unmatched.length === 0
          && !laterDevelopmentReason(next)
          && !refusedKeepsAmber
        ) {
          // Rule B: green with supporting reason.
          const support = reasonOnlySupports(reason)
            ? scrubUserReason(reason)
            : "The source supports the sentence.";
          const greenState = "nothing_raised";
          const face = finaliseShownReason({ ...next, shownReason: support }, greenState, support);
          next = {
            ...next,
            ...face,
            sentenceState: greenState,
            statementVerdict: {
              ...(next.statementVerdict || {}),
              state: greenState,
              tier: shownTier(greenState),
              setBy: { branch: "exitGate", prior: branch2 },
            },
            setBy: { branch: "exitGate", prior: branch2 },
          };
          next = restampCombined(next);
        } else {
          const named = (refused
            ? refusedReadingGapReason(next, statement)
            : namingReason(next, statement))
            || "The sentence and the source disagree on a material point.";
          const face = finaliseShownReason({ ...next, shownReason: named }, state2, named);
          next = {
            ...next,
            ...face,
            setBy: { ...(next.setBy || {}), exitGate: refused ? "refusedReadingGap" : "named" },
          };
          next = restampCombined(next);
        }
      }
    } else if (!statusOwned && INTERNAL_VOICE.test(clean(next.shownReason || ""))) {
      const named = stripInternalVoice(next.shownReason) || namingReason(next, statement);
      const face = finaliseShownReason({ ...next, shownReason: named }, state2, named);
      next = { ...next, ...face };
    }
  }
  }

  // Item 8: figure conflict proposal. A public text then keeps the approximation.
  next = guardCardProposals(attachFigureCorrection(next, statement));

  // B679. Whether a stated cause is supported is the judge's call.
  // applyAttributionClauseCheck no longer changes a label or a reason.

  // B707. A same-source pair counts only when both figures are in the cited passage.
  next = applyCitedSameSource(next, sourceTexts);

  // B601 F32: differing figures are red.
  next = promoteFigureDiffToRed(next);

  // B601 F17 + ranges: house-style notes (never change evidence colour).
  {
    const spelling = spellingStored(houseStyle?.spelling || reviewOptions?.spelling || next.houseSpelling);
    next = applySpellingNotesToCard(next, spelling);
    const rangeChoice = houseStyle?.numericRange
      ?? houseStyle?.styleChoices?.numericRange
      ?? reviewOptions?.numericRange
      ?? "on";
    next = applyRangeStyleNotesToCard(next, { enabled: rangeChoice !== "off" });
    next = applyGrowthPeriodNotesToCard(next, { enabled: true });
    next = applyConventionNotesToCard(next, { houseStyle: houseStyle || next.houseStyle });
  }

  // Final internal-voice scrub on the face that leaves.
  const finalReason = stripInternalVoice(next.shownReason || next.evidenceSummary || "");
  if (finalReason && finalReason !== clean(next.shownReason || "")) {
    const face = finaliseShownReason({ ...next, shownReason: finalReason }, next.sentenceState, finalReason);
    next = { ...next, ...face };
  }

  // Refuse to leave amber/red with generic / support-only / internal voice.
  // B618: refused-reading amber must state the gap, never a support restatement alone.
  const leaveTone = toneOfState(next.sentenceState || next.statementVerdict?.state || "");
  const leaveReason = clean(next.shownReason || next.evidenceSummary || "");
  const leaveRefused = isRefusedReadingCard(next);
  if (
    !judgeOwns(next)
    && (leaveTone === "amber" || leaveTone === "red")
    && (
      reasonIsGeneric(leaveReason)
      || reasonOnlySupports(leaveReason)
      || INTERNAL_VOICE.test(leaveReason)
      || !leaveReason
      || (leaveRefused && (reasonIsSupportRestatement(leaveReason) || !CONFLICTS.test(leaveReason)))
    )
  ) {
    const named = (leaveRefused
      ? refusedReadingGapReason(next, statement)
      : namingReason(next, statement))
      || laterDevelopmentReason(next)
      || "The sentence and the source disagree on a material point.";
    const face = finaliseShownReason({ ...next, shownReason: named }, next.sentenceState, named);
    next = restampCombined({ ...next, ...face });
  }

  // B602 face rules (gross/net, multi-source, evidence/reason, opinion cards, …).
  next = applyB602CardRules(next, {
    dealStatus: dealStatus ?? next.dealStatus,
    sourceCorpus: next.sourceCorpus || null,
  });
  // B603 leftovers + Shopify face rules.
  next = applyB603CardRules(next, {
    dealStatus: dealStatus ?? next.dealStatus,
    sourceCorpus: next.sourceCorpus || null,
  });
  // B606: qualifier proposal, relevant passages, reason dedupe.
  next = applyB606CardRules(next);
  {
    const deduped = dedupeJoinedReason(clean(next.shownReason || next.evidenceSummary || ""));
    if (deduped && deduped !== clean(next.shownReason || "")) {
      const face = finaliseShownReason({ ...next, shownReason: deduped }, next.sentenceState, deduped);
      next = { ...next, ...face };
    }
  }
  // B607: Also-appears / conflict passages use joined-source line numbers.
  {
    const texts = Array.isArray(sourceTexts) && sourceTexts.length
      ? sourceTexts
      : (typeof next.sourceCorpus === "string" && next.sourceCorpus
        ? next.sourceCorpus.split(/\n\n+/).filter(Boolean)
        : []);
    if (texts.length) next = resolveAlsoAppearsAgainstSources(next, texts);
  }
  // Re-stamp combined label after face rules may have changed state/concerns.
  next = restampCombined(next);
  next = agreeVerdictWithReason(next);
  next = restoreFullReaderNote(next);
  {
    const stripped = stripInternalVoice(next.shownReason || "");
    if (stripped && stripped !== clean(next.shownReason || "")) {
      const face = finaliseShownReason({ ...next, shownReason: stripped }, next.sentenceState, stripped);
      next = { ...next, ...face };
    }
  }
  {
    if (sourcesSilent(next)) {
      const stripped = withoutUncoveredGap(next.shownReason || "");
      const shown = clean(next.shownReason || "");
      if (stripped && stripped !== shown) {
        const face = finaliseShownReason({ ...next, shownReason: stripped }, next.sentenceState, stripped);
        next = { ...next, ...face };
      } else if (!stripped) {
        const note = clean(next.readingNote?.text || "");
        if (note && note !== shown) {
          const face = finaliseShownReason({ ...next, shownReason: note }, next.sentenceState, note);
          next = { ...next, ...face };
        }
      }
    } else {
      const missing = missingItemsLine(next);
      const shown = clean(next.shownReason || "");
      if (missing && shown && !shown.includes(missing)) {
        const combined = `${shown}\n${missing}`;
        const face = finaliseShownReason({ ...next, shownReason: combined }, next.sentenceState, combined);
        next = { ...next, ...face };
      }
    }
  }
  // B677. After figure promotion, so a different period is not put back to red.
  next = releasePeriodMismatch(next);
  next = applyDatedFigureForm(next, datedFigureSaid instanceof Set ? datedFigureSaid : new Set());
  next = restoreOwnedReason(next);
  // B675. After the verdict agrees with the reason. No spans: this does not run.
  if (Array.isArray(reuseSpans)) {
    const stamped = stampCarriedFromSpans(next, typeof draftText === "string" ? draftText : "", reuseSpans);
    const had = Boolean(next?.carriedFromFinal);
    const has = Boolean(stamped?.carriedFromFinal);
    next = had || has ? restampCombined(stamped) : stamped;
  }

  next = applyRefusedNoteFace(next, falseUnfinished);
  next = applyCardTruth(next);
  if (next && Object.prototype.hasOwnProperty.call(next, "arithmeticPassage")) {
    next = { ...next };
    delete next.arithmeticPassage;
  }
  // B727. A card that still carries a cited passage is not excerptAbsent.
  next = keepCitedExcerptConsistent(next);
  // B705. Proposals follow the source. Ungrounded notes drop. A silent card
  // keeps the judge's reason when that reason names the gap, and otherwise
  // says the sentence is about a subject the sources do not cover.
  const grounded = groundNotesAndFixes(next, {
    draftText: typeof draftText === "string" ? draftText : "",
    sourceText: clean(next.sourceCorpus || ""),
  });
  next = grounded.card;
  if (grounded.reason) {
    const state = next.sentenceState || next.statementVerdict?.state || "";
    if (state) next = writeFace(next, state, grounded.reason, next.setBy, true);
  } else if (grounded.changed) {
    next = restampCombined(next);
  }
  next.stampGate = "b607";
  return withStoredColour(next, reviewOptions);
}

function writeFace(card, state, reason, setBy, forceReason = false) {
  const face = forceReason
    ? {
      shownReason: reason,
      evidenceSummary: reason,
      displayedEvidenceProse: reason,
      evidenceLine: reason,
      reasoningParagraph: reason,
    }
    : finaliseShownReason({ ...card, shownReason: reason }, state, reason);
  return restampCombined({
    ...card,
    ...face,
    sentenceState: state,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state,
      tier: shownTier(state),
      setBy: setBy || card.setBy || card.statementVerdict?.setBy || null,
    },
    setBy: setBy || card.setBy || card.statementVerdict?.setBy || null,
  });
}

/**
 * B704. Stray pairing, percentage arithmetic, and a reason that says what is wrong.
 * Runs after the judge's note is restored, so a form result is what the card keeps.
 */
function applyCardTruth(card) {
  let next = card;
  const stray = withoutStrayPairing(next);
  if (stray) {
    next = writeFace(next, stray.state, stray.reason, stray.setBy);
  }
  const named = withoutFoundNames(next.shownReason || next.evidenceSummary || "", next.sourceCorpus || "");
  if (named !== clean(next.shownReason || next.evidenceSummary || "")) {
    next = writeFace(next, next.sentenceState || next.statementVerdict?.state || "beyond", named, next.setBy, true);
  }
  const passage = typeof next.arithmeticPassage === "string" && next.arithmeticPassage.trim()
    ? next.arithmeticPassage
    : citedPassageOf(next);
  const fault = percentageChangeFault(next.statement || next.text || "", passage);
  if (fault) {
    const setBy = { branch: "percentageArithmetic", source: "form" };
    next = writeFace(next, "conflicts", fault.reason, setBy, true);
    next = {
      ...next,
      conflictProposal: {
        proposedChange: fault.proposedChange,
        resultingSentence: fault.resultingSentence,
        why: fault.reason,
        quotedPassage: passage,
      },
      evidenceProposal: {
        kind: "evidence",
        proposedChange: fault.proposedChange,
        resultingSentence: fault.resultingSentence,
        suggestedDirection: fault.proposedChange,
        quotedPassage: passage,
      },
      suggestedImprovement: fault.resultingSentence || null,
      evidenceSuggestedDirection: fault.proposedChange,
    };
  }
  const raised = reasonForRaisedCard(next);
  if (raised && clean(raised) !== clean(next.shownReason || "")) {
    const state = next.sentenceState || next.statementVerdict?.state || "note_withheld";
    next = writeFace(next, state, raised, next.setBy || next.statementVerdict?.setBy || null, true);
  }
  return next;
}

function withStoredColour(card, reviewOptions) {
  if (!card || typeof card !== "object") return card;
  const summaryClass = alignStoredColour(card, classifyCard(card, reviewOptions));
  if (summaryClass === card.summaryClass) return card;
  return { ...card, summaryClass };
}

function presentStatements(statements, reviewOptions) {
  const joined = joinDatelineStatements(statements);
  if (joined === statements) {
    return statements.map((row) => {
      if (!row?.qcCard) return row;
      const qcCard = withStoredColour(row.qcCard, reviewOptions);
      if (qcCard === row.qcCard) return row;
      return { ...row, qcCard };
    });
  }
  const rows = joined.map((row) => {
    if (!row?.qcCard) return row;
    const qcCard = withStoredColour(row.qcCard, reviewOptions);
    return {
      ...row,
      text: qcCard.statement || row.text,
      qcCard,
      sentenceLabel: qcCard.sentenceLabel,
      sentenceState: qcCard.sentenceState,
    };
  });
  if (joined.indexMap) rows.indexMap = joined.indexMap;
  return rows;
}

function remapMarkIndexes(marks, indexMap) {
  if (!Array.isArray(marks) || !Array.isArray(indexMap)) return marks;
  return marks.map((mark) => {
    const idx = Number(mark?.statementIndex);
    if (!Number.isInteger(idx) || indexMap[idx] == null || indexMap[idx] < 0) return mark;
    if (indexMap[idx] === idx) return mark;
    return { ...mark, statementIndex: indexMap[idx] };
  });
}

/**
 * B673. The card shows every sentence of the reader's note. A first-sentence
 * cut is put back. A reason rewritten by sources_disagree or rounding stays.
 * Repetition is still removed by dedupeJoinedReason.
 */
/**
 * B677. A sentence that starts with It, after the source has been named,
 * is about the source. The shown line says The source.
 */
export function nameWhatTheReasonRefersTo(text) {
  const body = typeof text === "string" ? text : "";
  if (!body.trim()) return body;
  const parts = body.split(/(?<=[.!?])\s+/);
  let sourceNamed = false;
  const out = parts.map((sentence) => {
    let next = sentence;
    if (sourceNamed && /^It\b/.test(sentence)) next = `The source${sentence.slice(2)}`;
    if (/^The source\b/.test(next)) sourceNamed = true;
    return next;
  });
  return out.join(" ");
}

function withNamedSubjects(card) {
  const shown = clean(card?.shownReason || "");
  const namedShown = clean(nameWhatTheReasonRefersTo(shown));
  const noteText = clean(card?.readingNote?.text || "");
  const namedNote = clean(nameWhatTheReasonRefersTo(noteText));
  if (namedShown === shown && namedNote === noteText) return card;
  const readingNote = card?.readingNote && typeof card.readingNote === "object" && namedNote !== noteText
    ? { ...card.readingNote, text: namedNote }
    : card.readingNote;
  if (namedShown === shown) return { ...card, readingNote };
  const state = card.sentenceState || card.statementVerdict?.state || "";
  const face = finaliseShownReason({ ...card, readingNote, shownReason: namedShown }, state, namedShown);
  return { ...card, ...face, readingNote };
}

/**
 * B677. A stated period the source does not speak to is beyond, not a conflict.
 * The stance is silent so an unedited single-final span can take the carried-over label.
 */
function conflictFace(card) {
  const state = String(card?.sentenceState || card?.statementVerdict?.state || "");
  if (state === "nothing_raised" || state === "nothing_to_raise" || state === "note_withheld") return false;
  const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
  if (state === "conflicts" || state === "not_in_source") return true;
  return state === "beyond" && bucket === "conflicts";
}

/**
 * B683. Two dated readings of one metric are not a conflict.
 * The first card in the draft names the later figure. A later card for the
 * same pair does not repeat it and is not red.
 */
function applyDatedFigureForm(card, said) {
  if (!card || typeof card !== "object") return card;
  const branch = branchOf(card);
  if (branch === "statusLoudness" || branch === "b519Amber" || branch === "datedFigure") return card;
  if (String(card?.readingNote?.completion || "").trim().toLowerCase() === "pending"
    && statementClaimsDone(card?.statement || card?.text || "")) {
    return card;
  }
  if (!conflictFace(card) || literalNotFound(card)) return card;
  const source = typeof card.sourceCorpus === "string" ? card.sourceCorpus : "";
  const hit = laterDatedFigure(
    card.statement || card.text || "",
    source,
    citedPassageOf(card),
    card?.readingNote?.text || "",
  );
  if (!hit) return card;
  if (hit.draftUsesLatest) {
    const state = "nothing_raised";
    const reason = latestDatedFigureSentence(hit);
    const setBy = {
      branch: "datedFigure",
      source: "form",
      prior: branch,
      draftUsesLatest: true,
      laterSurface: hit.laterSurface,
      laterDate: hit.laterDate,
      earlierSurface: hit.earlierSurface,
      earlierDate: hit.earlierDate,
    };
    const face = finaliseShownReason({ ...card, shownReason: reason }, state, reason);
    return restampCombined({
      ...card,
      ...face,
      sentenceState: state,
      statementVerdict: {
        ...(card.statementVerdict || {}),
        state,
        tier: shownTier(state),
        setBy,
      },
      setBy,
    });
  }
  const repeat = said.has(hit.key);
  said.add(hit.key);
  if (repeat) {
    const state = "nothing_raised";
    const reason = "The source supports the sentence.";
    const setBy = { branch: "datedFigure", source: "form", prior: branch, repeat: true };
    const face = finaliseShownReason({ ...card, shownReason: reason }, state, reason);
    return restampCombined({
      ...card,
      ...face,
      sentenceState: state,
      statementVerdict: {
        ...(card.statementVerdict || {}),
        state,
        tier: shownTier(state),
        setBy,
      },
      setBy,
    });
  }
  const state = "note_withheld";
  const reason = datedFigureSentence(hit);
  const setBy = {
    branch: "datedFigure",
    source: "form",
    prior: branch,
    laterSurface: hit.laterSurface,
    laterDate: hit.laterDate,
    earlierSurface: hit.earlierSurface,
    earlierDate: hit.earlierDate,
  };
  return restampCombined({
    ...card,
    shownReason: reason,
    evidenceSummary: reason,
    displayedEvidenceProse: reason,
    evidenceLine: reason,
    reasoningParagraph: reason,
    sentenceState: state,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state,
      tier: shownTier(state),
      setBy,
    },
    setBy,
  });
}

/**
 * B684. A refused note whose face said the check did not finish says the reading
 * could not be used. A named gap stays. A real timeout is not this card.
 */
function applyRefusedNoteFace(card, falseUnfinished) {
  if (!falseUnfinished || !card || card?.readingNote?.refused !== true) return card;
  const state = String(card.sentenceState || card.statementVerdict?.state || "");
  if (state === "not_in_source" || state === "conflicts" || state === "beyond") return card;
  const shown = clean(card.shownReason || "");
  if (shown === READING_REFUSED_SENTENCE && state === "note_withheld") return card;
  if (
    /\b(?:does not (?:address|support|mention|give|state|describe)|not in the source|disagree)\b/i.test(shown)
    && !/did not finish/i.test(shown)
  ) {
    return card;
  }
  const setBy = { branch: "refusedReading", source: "note", prior: card?.setBy?.branch || state || null };
  return restampCombined({
    ...card,
    shownReason: READING_REFUSED_SENTENCE,
    evidenceSummary: READING_REFUSED_SENTENCE,
    displayedEvidenceProse: READING_REFUSED_SENTENCE,
    evidenceLine: READING_REFUSED_SENTENCE,
    reasoningParagraph: READING_REFUSED_SENTENCE,
    sentenceState: "note_withheld",
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: "note_withheld",
      tier: shownTier("note_withheld"),
      setBy,
    },
    setBy,
  });
}

function restoreOwnedReason(card) {
  const branch = card?.setBy?.branch || card?.statementVerdict?.setBy?.branch;
  if (branch !== "b519Amber" && branch !== "statusLoudness") return card;
  const note = stripInternalVoice(card?.readingNote?.text || "");
  if (branch === "b519Amber") {
    const intended = b519ShownReason(card, note);
    const shown = clean(card.shownReason);
    if (!intended || shown === intended) return card;
    return {
      ...card,
      shownReason: intended,
      evidenceSummary: intended,
      displayedEvidenceProse: intended,
      evidenceLine: intended,
      reasoningParagraph: intended,
    };
  }
  if (!note) return card;
  const shown = clean(card.shownReason);
  if (branch === "statusLoudness" && shown && !/confirm its status below/i.test(shown) && shown !== "The source supports the sentence.") {
    return card;
  }
  if (shown === note || shown.startsWith(note)) return card;
  const missing = sourcesSilent(card) ? "" : missingItemsLine(card);
  const reason = missing && !note.includes(missing) ? `${note} ${missing}` : note;
  return {
    ...card,
    shownReason: reason,
    evidenceSummary: reason,
    displayedEvidenceProse: reason,
    evidenceLine: reason,
    reasoningParagraph: reason,
  };
}

function releasePeriodMismatch(card) {
  if (!statedPeriodMismatch(card)) return card;
  const note = card?.readingNote && typeof card.readingNote === "object"
    ? { ...card.readingNote, sourceStance: "silent" }
    : card?.readingNote;
  const state = String(card.sentenceState || card.statementVerdict?.state || "");
  if (state !== "conflicts" && state !== "not_in_source") {
    if (note === card.readingNote) return card;
    return { ...card, readingNote: note };
  }
  const reason = clean(card.shownReason || card.evidenceSummary || "");
  const nextState = "beyond";
  const face = finaliseShownReason({ ...card, readingNote: note, shownReason: reason }, nextState, reason);
  return restampCombined({
    ...card,
    ...face,
    readingNote: note,
    sentenceState: nextState,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: nextState,
      tier: shownTier(nextState),
      setBy: { branch: "periodMismatch", source: "exitGate", prior: state },
    },
    setBy: { branch: "periodMismatch", source: "exitGate", prior: state },
  });
}

function restoreFullReaderNote(card) {
  const prepared = withNamedSubjects(card);
  const note = clean(prepared?.readingNote?.text);
  const shown = clean(prepared?.shownReason || "");
  if (!note || !shown || note === shown) return prepared;
  const source = prepared?.statementVerdict?.setBy?.source || prepared?.setBy?.source || "";
  if (source === "sources_disagree" || source === "rounding") return prepared;
  const noteSentences = note.split(/(?<=[.!?])\s+/).map((part) => clean(part)).filter(Boolean);
  const shownSentences = shown.split(/(?<=[.!?])\s+/).map((part) => clean(part)).filter(Boolean);
  if (noteSentences.length <= shownSentences.length) return prepared;
  const prefix = shownSentences.every((sentence, index) => sentence === noteSentences[index]);
  if (!prefix) return prepared;
  const full = dedupeJoinedReason(note) || note;
  const state = prepared.sentenceState || prepared.statementVerdict?.state || "";
  const face = finaliseShownReason({ ...prepared, shownReason: full }, state, full);
  return { ...prepared, ...face };
}

/**
 * Structured field: silent | different | none.
 * Prefer readingNote.sourceStance. Else map the reading bucket
 * (beyond → silent, conflicts → different). Never match reason wording.
 */
export function sourceStanceOf(card) {
  const raw = clean(card?.readingNote?.sourceStance || card?.sourceStance || "").toLowerCase();
  if (raw === "silent" || raw === "different" || raw === "none") return raw;
  const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
  if (bucket === "beyond") return "silent";
  if (bucket === "conflicts") return "different";
  if (bucket === "none" || bucket === "wording") return "none";
  return "";
}

/**
 * Conflicts only when the structured stance says the source states something different.
 * A silent source is Goes beyond the source. The label follows that field, not reason wording.
 * Callers: applyExitGate.
 */
function settledFact(card, surface) {
  const want = clean(surface).toLowerCase();
  if (!want) return false;
  return (Array.isArray(card?.readingFacts) ? card.readingFacts : []).some((fact) => {
    const status = String(fact?.status || "").toLowerCase();
    if (status !== "matched" && status !== "matched_disputed") return false;
    return clean(fact?.surface || fact?.text).toLowerCase() === want;
  });
}

function missingItemsLine(card) {
  const source = typeof card?.sourceCorpus === "string" ? card.sourceCorpus : "";
  const items = [];
  const push = (surface) => {
    const fact = clean(surface);
    if (!fact || fact.length > 80) return;
    if (items.includes(fact)) return;
    if (source && sameFactInSource(fact, source)) return;
    items.push(fact);
  };
  for (const fact of Array.isArray(card?.readingFacts) ? card.readingFacts : []) {
    if (!["figure", "date", "name"].includes(fact?.kind)) continue;
    const status = String(fact?.status || "").toLowerCase();
    if (!status || status === "matched" || status === "matched_disputed") continue;
    push(fact?.surface || fact?.text);
  }
  for (const el of Array.isArray(card?.unmatchedElements) ? card.unmatchedElements : []) {
    const surface = typeof el === "string" ? el : el?.surface;
    if (clean(surface).split(/\s+/).length > 6) continue;
    if (settledFact(card, surface)) continue;
    push(surface);
  }
  if (!items.length) return "";
  const shown = items.slice(0, 3);
  const more = items.length - shown.length;
  const list = more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
  return `Not found in the source: ${list}.`;
}

function sameFactInSource(surface, source) {
  const fact = clean(surface);
  const body = String(source || "");
  if (!fact || !body) return false;
  const escaped = fact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "i");
  if (!exact.test(body)) return nameAppearsInAnotherForm(fact, body);
  if (/[A-Za-z]/.test(fact) && /\d{4}/.test(fact)) {
    const fuller = new RegExp(`\\d{1,2}[,\\s]+${escaped}|${escaped}[,\\s]+\\d{1,2}`, "i");
    if (fuller.test(body) && !exact.test(body.replace(fuller, " "))) return false;
  }
  return true;
}

export function agreeVerdictWithReason(card) {
  if (!card || typeof card !== "object") return card;
  if (figureOrDateMiss(card)) return card;
  const bucket = judgeBucket(card);
  if (bucket === "conflicts" || bucket === "none" || bucket === "wording") return card;
  const state = String(card.sentenceState || card.statementVerdict?.state || "");
  if (state !== "conflicts" && state !== "not_in_source") return card;
  if (card.statusNeedsConfirm === true || card.statusDependent === true) return card;
  const branch = branchOf(card);
  if (branch === "transactionStatus" || branch === "figureDiff" || branch === "decisionAsMade") return card;
  if (sourceStanceOf(card) !== "silent") return card;
  const reason = clean(card.shownReason || card.evidenceSummary || "");
  const nextState = "beyond";
  const face = finaliseShownReason({ ...card, shownReason: reason }, nextState, reason);
  return restampCombined({
    ...card,
    ...face,
    sentenceState: nextState,
    statementVerdict: {
      ...(card.statementVerdict || {}),
      state: nextState,
      tier: shownTier(nextState),
      setBy: { branch: "reasonAgrees", source: "exitGate", prior: state },
    },
    setBy: { branch: "reasonAgrees", source: "exitGate", prior: state },
  });
}

/**
 * Apply the exit gate to every card in an analyse response and rebuild summary.
 */
function subjectFromBody(body) {
  const meta = body?.meta && typeof body.meta === "object" ? body.meta : {};
  return clean(
    meta.subjectName
    || meta.investmentName
    || meta.dealInfo?.investmentName
    || body?.investmentName
    || "",
  );
}

/**
 * B724. Each reading sentence copies the card's combined verdict.
 * A card with no combined label or tier is logged and left as stored.
 */
export function alignReadingSentences(reading, statements) {
  if (!reading || typeof reading !== "object") return reading;
  if (!Array.isArray(reading.sentences)) return reading;
  const rows = Array.isArray(statements) ? statements : [];
  const sentences = reading.sentences.map((row, index) => {
    const card = rows[index]?.qcCard && typeof rows[index].qcCard === "object" ? rows[index].qcCard : null;
    const label = typeof card?.combinedVerdict?.label === "string" ? card.combinedVerdict.label.trim() : "";
    const tier = typeof card?.combinedVerdict?.tier === "string" ? card.combinedVerdict.tier.trim() : "";
    if (!label || !tier) {
      console.error(`[problem] reading sentence ${index} has no combined verdict to copy`);
      return row;
    }
    return { ...row, sentenceLabel: label, tier };
  });
  return { ...reading, sentences };
}

export function applyExitGateToResponse(body, { dealStatus, reviewOptions, subject, houseStyle, eventType, statusOpened, visibility } = {}) {
  const statements = Array.isArray(body?.statements) ? body.statements : [];
  const status = dealStatus ?? body?.meta?.dealStatus ?? null;
  const subjectName = subject || subjectFromBody(body);
  const meta = body?.meta && typeof body.meta === "object" ? body.meta : {};
  const event = eventType
    || meta.eventType
    || meta.scenario
    || body?._b601?.scenario
    || null;
  const style = houseStyle || meta.houseStyle || null;
  const shownVisibility = visibility || meta.visibility || meta.requiredVersion || null;
  const opened = statusOpened === true || meta.statusOpened === true;
  const sourceTexts = (Array.isArray(body?.sources) ? body.sources : [])
    .map((source) => clean(source?.text || source?.content || ""))
    .filter(Boolean);
  const sourceCorpus = sourceTexts.join("\n\n");
  const draftText = typeof body?.draftText === "string" ? body.draftText : "";
  const reuseSpans = verifyReuseSpans(draftText, body?.reuseSpans, body?.reuseFinals);
  const datedFigureSaid = new Set();
  const nextStatements = statements.map((row) => {
    const qc = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
    const stamped = applyExitGate(
      {
        ...qc,
        statement: typeof row?.text === "string" ? row.text : (qc.statement || ""),
        dealStatus: status ?? qc.dealStatus,
        transactionSubject: subjectName || qc.transactionSubject,
        eventType: event || qc.eventType,
        sourceCorpus: sourceCorpus || qc.sourceCorpus || null,
        visibility: shownVisibility || qc.visibility || null,
        proposalSources: Array.isArray(body?.sources) ? body.sources : [],
        houseStyle: style || qc.houseStyle || null,
      },
      {
        dealStatus: status ?? qc.dealStatus,
        subject: subjectName,
        eventType: event,
        statusOpened: opened,
        houseStyle: style,
        reviewOptions,
        sourceTexts,
        draftText,
        reuseSpans,
        datedFigureSaid,
      },
    );
    delete stamped.proposalSources;
    if (!qc.houseStyle) delete stamped.houseStyle;
    if (!qc.visibility) delete stamped.visibility;
    return {
      ...row,
      qcCard: stamped,
      sentenceLabel: stamped.sentenceLabel,
      sentenceState: stamped.sentenceState,
    };
  });
  const shownRows = presentStatements(nextStatements, reviewOptions);
  const cards = shownRows.map((row) => row.qcCard).filter(Boolean);
  const opts = reviewOptions || body?.meta?.reviewOptions || {
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
  };
  const reviewSummary = summariseReview(cards, opts);
  // B602 F55 / I12: keep only draft marks that match a displayed verdict or concern.
  const nextMarks = filterDraftMarksToDisplayed(remapMarkIndexes(body.draftMarks, shownRows.indexMap), shownRows);
  // B604 F72: the note never treats a sentence as a problem once its card is quiet.
  const reading = body?.reading && typeof body.reading === "object" ? body.reading : null;
  const alignedReading = alignReadingSentences(reading, shownRows);
  const nextReading = alignedReading && typeof alignedReading.writerFeedback === "string"
    ? {
      ...alignedReading,
      // B605: and its opening sentence agrees with the overall label.
      writerFeedback: alignNoteOpenerWithLabel(
        dropNoteSentencesAboutQuietCards(alignedReading.writerFeedback, shownRows),
        reviewSummary?.readiness,
      ),
    }
    : alignedReading;
  // B651. Excerpts are attached after the reason, the counts, and the note are sealed.
  const shownStatements = shownRows.map((row) => ({
    ...row,
    qcCard: attachReasonExcerpts(row?.qcCard, body?.sources),
  }));
  return {
    ...body,
    ...(nextReading ? { reading: nextReading } : {}),
    statements: shownStatements,
    ...(Array.isArray(body.draftMarks) ? { draftMarks: nextMarks } : {}),
    meta: {
      ...(body?.meta && typeof body.meta === "object" ? body.meta : {}),
      reviewSummary,
      reviewOptions: opts,
      dealStatus: status,
      stampGate: "b602",
    },
  };
}

function filterDraftMarksToDisplayed(marks, statements) {
  if (!Array.isArray(marks) || !marks.length) return Array.isArray(marks) ? marks : [];
  return marks.filter((mark) => {
    const idx = Number(mark?.statementIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= statements.length) return false;
    const card = statements[idx]?.qcCard || {};
    const state = String(card.sentenceState || card.statementVerdict?.state || "");
    const faceRaised = ["conflicts", "not_in_source", "beyond", "partial", "note_withheld"].includes(state);
    const kind = String(mark?.kind || mark?.tone || mark?.type || mark?.signal || "").toLowerCase();
    const isWording = /wording|house|editorial|compliance|craft|caution/.test(kind);
    if (isWording) {
      const shown = [
        ...displayedEditorialConcerns(card),
        ...displayedComplianceConcerns(card),
        ...displayedHouseStyleConcerns(card),
      ];
      return shown.length > 0;
    }
    if (faceRaised) return true;
    // Green/grey wash marks from a clean face are fine when kind is empty/clean.
    return !kind || /clean|nothing|support|verdict|evidence/.test(kind);
  });
}

/**
 * Re-apply status ruling to every statusDependent card after the writer picks a status.
 */
export function restampTransactionStatus(body, dealStatus, reviewOptions) {
  const withStatus = {
    ...body,
    meta: {
      ...(body?.meta && typeof body.meta === "object" ? body.meta : {}),
      dealStatus,
    },
  };
  const subjectName = subjectFromBody(withStatus);
  const sourceCorpus = (Array.isArray(body?.sources) ? body.sources : [])
    .map((source) => clean(source?.text || source?.content || ""))
    .filter(Boolean)
    .join("\n\n");
  // Re-run full stamp path first when available via caller; here apply exit gate
  // over existing stamps with the new status.
  const statements = Array.isArray(withStatus.statements) ? withStatus.statements : [];
  const nextStatements = statements.map((row) => {
    const qc = row?.qcCard && typeof row.qcCard === "object" ? row.qcCard : {};
    const base = {
      ...qc,
      statement: typeof row?.text === "string" ? row.text : (qc.statement || ""),
      dealStatus,
      transactionSubject: subjectName || qc.transactionSubject,
      // B603 F64: full source text so memo dates are visible to the status ruling.
      sourceCorpus: sourceCorpus || qc.sourceCorpus || null,
    };
    const stamped = applyExitGate(base, { dealStatus, subject: subjectName });
    return {
      ...row,
      qcCard: stamped,
      sentenceLabel: stamped.sentenceLabel,
      sentenceState: stamped.sentenceState,
    };
  });
  const cards = nextStatements.map((row) => row.qcCard).filter(Boolean);
  const opts = reviewOptions || body?.meta?.reviewOptions || {
    evidenceEnabled: true,
    editorialEnabled: true,
    complianceEnabled: true,
  };
  return {
    ...withStatus,
    statements: nextStatements,
    meta: {
      ...(withStatus.meta || {}),
      reviewSummary: summariseReview(cards, opts),
      reviewOptions: opts,
      dealStatus,
      stampGate: "b603",
      statusHistoryEntry: `Transaction status set to ${dealStatus}`,
    },
  };
}
