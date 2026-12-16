/**
 * B704. Form checks after the judge. No prompt change.
 * A figure is compared only with a source figure about the same thing.
 * A stated percentage is checked against the start and end figures in that sentence.
 * An amber or red reason says what is wrong.
 * A dateline joins the headline or the first sentence.
 * The stored colour matches the colour on the screen.
 */
import { fixedClaims } from "./figure-approximation.mjs";
import { isDatelineSentence, nameAppearsInAnotherForm } from "./b595-card-rules.mjs";
import { dropsGrossOrNet } from "./combined-verdict.mjs";
import { citedPassageOf } from "./quote-bears.mjs";

const PAIR_LINE = /^(?:\d+(?:\.\d+)?\s*(?:%|percent\b)|(?:USD|EUR|GBP|CHF|CAD|AUD)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|thousand))?)\s+does not support\b/i;
const BAND = /\b(?:more than doubled|more than halved|fell by more than half|double-digit|single-digit|triple-digit|a majority)\b/i;
const AFFIRMS = /\b(in line with the sentence|supports the sentence|support(?:s|ed)? every part|consistent with the sentence|matches the sentence|as the sentence says)\b/i;
const DIFFERS = /\b(does not|do not|doesn't|not (?:in the source|mentioned|stated|given|carried)|drops?|dropped|cannot tell|says nothing|beyond|conflicts?|instead|whereas|however|widens|omits?|missing|incorrect|wrong|differs?)\b/i;

function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function roundTo(value, places) {
  const factor = 10 ** places;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * factor)) / factor;
}

function formatChange(value) {
  const abs = Math.abs(value);
  const tenths = Math.round(abs * 10) / 10;
  if (Math.abs(tenths - Math.round(tenths)) < 1e-9) return String(Math.round(tenths));
  return tenths.toFixed(1);
}

function figureInPassage(passage, surface) {
  const body = clean(passage).replace(/,/g, "");
  if (!body || !clean(surface)) return false;
  const digits = String(surface).replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!digits) return false;
  const token = digits[0].replace(".", "\\.");
  if (!new RegExp(`(?<![\\d])${token}(?![\\d])`).test(body)) return false;
  const scale = (String(surface).match(/\b(million|billion|thousand)\b/i) || [""])[0];
  if (scale && !new RegExp(`\\b${scale}\\b`, "i").test(body)) return false;
  return true;
}

function amountOf(surface) {
  const text = clean(surface);
  const match = text.match(/([\d,]+(?:\.\d+)?)(?:\s*(million|billion|thousand))?/i);
  if (!match) return null;
  const n = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const scale = (match[2] || "").toLowerCase();
  const mult = scale === "billion" ? 1e9 : scale === "million" ? 1e6 : scale === "thousand" ? 1e3 : 1;
  const currency = (text.match(/\b(USD|EUR|GBP|CHF|CAD|AUD)\b/i) || [null])[0];
  return {
    n: n * mult,
    currency: currency ? currency.toUpperCase() : null,
    raw: text,
  };
}

function reasonOnlySupports(reason) {
  const body = clean(reason);
  if (!body) return false;
  return AFFIRMS.test(body) && !DIFFERS.test(body);
}

/** A stored "60% does not support ..." line the same-figure check would not write. */
export function strayPairingSentence(statement, sourceText, sentence, citedPassage) {
  const line = clean(sentence);
  if (!PAIR_LINE.test(line)) return false;
  const claims = citedPassage === undefined
    ? fixedClaims(statement, sourceText)
    : fixedClaims(statement, citedPassage, citedPassage);
  return !claims.some((row) => row.reason && line.includes(clean(row.reason).replace(/\.$/, "")));
}

function bandPhraseHeld(surface, sourceText) {
  const fact = clean(surface);
  if (!fact || !BAND.test(fact)) return false;
  const escaped = fact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(String(sourceText || ""));
}

function realMiss(card) {
  const source = typeof card?.sourceCorpus === "string" ? card.sourceCorpus : "";
  return (Array.isArray(card?.readingFacts) ? card.readingFacts : []).some((fact) => {
    if (!fact || (fact.kind !== "figure" && fact.kind !== "date" && fact.kind !== "name")) return false;
    const status = String(fact.status || "").toLowerCase();
    if (!status || status === "matched" || status === "matched_disputed") return false;
    if ((fact.kind === "figure" || fact.kind === "date") && bandPhraseHeld(fact.surface || fact.text, source)) return false;
    return true;
  });
}

/**
 * Drop a pairing line that cites a different figure. When that line was the
 * only objection and the judge had supported the sentence, the card is green.
 */
export function withoutStrayPairing(card) {
  if (!card || typeof card !== "object") return null;
  const statement = clean(card.statement || card.text || "");
  const source = typeof card.sourceCorpus === "string" ? card.sourceCorpus : "";
  const passage = citedPassageOf(card);
  const reason = clean(card.shownReason || card.evidenceSummary || "");
  if (!reason) return null;
  const parts = reason.split(/\n+|(?<=[.!?])\s+/).map(clean).filter(Boolean);
  const kept = parts.filter((part) => !strayPairingSentence(statement, source, part, passage));
  const dropped = kept.length !== parts.length;
  const nextReason = (dropped ? kept.join(" ") : reason).trim();
  const bucket = String(card?.readingNote?.bucket || "").toLowerCase();
  const judgeSupported = bucket === "none" || bucket === "wording";
  const state = String(card.sentenceState || card.statementVerdict?.state || "");
  const raisedByLine = state === "not_in_source" || state === "conflicts";
  if (judgeSupported && raisedByLine && !realMiss(card) && reasonOnlySupports(nextReason) && (dropped || reasonOnlySupports(reason))) {
    return {
      state: "nothing_raised",
      reason: nextReason || "The source supports the sentence.",
      setBy: { branch: "sameFigure", source: "form", prior: state },
    };
  }
  if (!dropped) return null;
  return {
    state,
    reason: nextReason,
    setBy: card.setBy || card.statementVerdict?.setBy || null,
  };
}

const FROM_TO = /\bfrom\s+((?:(?:USD|EUR|GBP|CHF|CAD|AUD)\s*)?[\d,]+(?:\.\d+)?(?:\s*(?:million|billion|thousand))?)\s+to\s+((?:(?:USD|EUR|GBP|CHF|CAD|AUD)\s*)?[\d,]+(?:\.\d+)?(?:\s*(?:million|billion|thousand))?)/gi;
const PERCENT_TOKEN = /(\d+(?:\.\d+)?)\s*(%|percent\b|per cent\b)/gi;
const MONEY_TOKEN = /\b((?:USD|EUR|GBP|CHF|CAD|AUD)\s*[\d,]+(?:\.\d+)?(?:\s*(?:million|billion|thousand))?)\b/gi;
const DATED_MONEY_MONTH = "January|February|March|April|May|June|July|August|September|October|November|December";
const DATED_DAY = new RegExp(`\\b(\\d{1,2})\\s+(${DATED_MONEY_MONTH})\\s+(\\d{4})\\b`, "gi");
const DATED_MONTH_INDEX = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

function dateKey(match) {
  const month = DATED_MONTH_INDEX[String(match[2] || "").toLowerCase()];
  const day = Number(match[1]);
  const year = Number(match[3]);
  if (!month || !year || day < 1 || day > 31) return null;
  return year * 10000 + month * 100 + day;
}

/**
 * Two money amounts in one passage, each beside its own date.
 * The earlier date is the start. No from/to words are required.
 * Two amounts without two dates are not a pair.
 */
function datedEndpoints(passage) {
  const body = clean(passage);
  if (!body) return null;
  const amounts = [...body.matchAll(MONEY_TOKEN)];
  if (amounts.length !== 2) return null;
  const dates = [...body.matchAll(DATED_DAY)].filter((match) => dateKey(match) != null);
  if (dates.length !== 2) return null;
  const nearest = (index) => {
    let best = null;
    let gap = Infinity;
    for (const date of dates) {
      const distance = Math.abs(date.index - index);
      if (distance < gap) {
        gap = distance;
        best = date;
      }
    }
    return best;
  };
  const paired = amounts.map((amount) => ({ raw: amount[1], date: nearest(amount.index) }));
  if (paired[0].date === paired[1].date) {
    console.error("[problem] percentage check: both amounts sit on one date, so the change is not computed");
    return null;
  }
  paired.sort((a, b) => dateKey(a.date) - dateKey(b.date));
  return { start: paired[0].raw, end: paired[1].raw };
}

/**
 * The one percent and the one start/end pair it is checked against.
 * A sentence with its own from/to uses that pair, and only when both
 * endpoints are in the cited passage. A sentence with one percent and no
 * from/to uses the single pair in the passage: a from/to, or two dated amounts.
 * null when the check does not run.
 */
function percentageChangeInput(statement, citedPassage) {
  const text = clean(statement);
  if (!text) return null;
  const sentencePairs = [...text.matchAll(FROM_TO)];
  if (sentencePairs.length > 1) return null;
  let startRaw = "";
  let endRaw = "";
  let percents = [];
  if (sentencePairs.length === 1) {
    startRaw = sentencePairs[0][1];
    endRaw = sentencePairs[0][2];
    if (!figureInPassage(citedPassage, startRaw) || !figureInPassage(citedPassage, endRaw)) return null;
    const spanStart = sentencePairs[0].index;
    const spanEnd = spanStart + sentencePairs[0][0].length;
    percents = [...text.matchAll(PERCENT_TOKEN)]
      .filter((match) => match.index < spanStart || match.index >= spanEnd);
  } else {
    percents = [...text.matchAll(PERCENT_TOKEN)];
    if (percents.length !== 1) return null;
    const passage = clean(citedPassage);
    if (!passage) return null;
    const passagePairs = [...passage.matchAll(FROM_TO)];
    if (passagePairs.length === 1) {
      startRaw = passagePairs[0][1];
      endRaw = passagePairs[0][2];
    } else if (passagePairs.length === 0) {
      const ordered = datedEndpoints(passage);
      if (!ordered) return null;
      startRaw = ordered.start;
      endRaw = ordered.end;
    } else {
      return null;
    }
    if (!figureInPassage(passage, startRaw) || !figureInPassage(passage, endRaw)) return null;
  }
  if (percents.length !== 1) return null;
  const start = amountOf(startRaw);
  const end = amountOf(endRaw);
  if (!start || !end) return null;
  if (start.currency && end.currency && start.currency !== end.currency) return null;
  if (start.n === 0) {
    console.error("[problem] percentage check: the starting figure is zero, so the change is not computed");
    return null;
  }
  const stated = Number(percents[0][1]);
  const places = (percents[0][1].split(".")[1] || "").length;
  const change = ((end.n - start.n) / Math.abs(start.n)) * 100;
  const rounded = roundTo(change, places);
  const accepted = Math.abs(Math.abs(rounded) - stated) < 1e-9;
  const shown = formatChange(change);
  const word = end.n >= start.n ? "rise" : "fall";
  const written = `${percents[0][1]}${percents[0][2] === "%" ? "%" : ` ${percents[0][2]}`}`;
  return { text, start, end, change, shown, word, written, percent: percents[0], accepted };
}

/**
 * The percent the arithmetic check accepts, when both endpoints are in the
 * cited passage. Empty when the check does not run or the percent is wrong.
 */
export function acceptedPercentSurface(statement, citedPassage) {
  const row = percentageChangeInput(statement, citedPassage);
  if (!row || !row.accepted) return "";
  return row.written;
}

function samePercentSurface(fact, surface) {
  return clean(fact?.surface).toLowerCase() === clean(surface).toLowerCase();
}

/**
 * A percent the arithmetic check accepts is found. The fact row is what the
 * card, the underline, and the "not in the source" line read.
 */
export function settleAcceptedPercents(card) {
  if (!card || typeof card !== "object") return card;
  const surface = acceptedPercentSurface(card.statement || card.text || "", citedPassageOf(card));
  if (!surface) return card;
  const mark = (facts) => {
    if (!Array.isArray(facts)) return facts;
    return facts.map((fact) => {
      if (!fact || fact.kind !== "figure" || fact.status !== "not_found") return fact;
      if (!samePercentSurface(fact, surface)) return fact;
      return { ...fact, status: "matched", matchedBy: "percentageArithmetic" };
    });
  };
  const next = { ...card, readingFacts: mark(card.readingFacts), facts: mark(card.facts) };
  if (Array.isArray(card.unmatchedElements)) {
    const want = clean(surface).toLowerCase();
    next.unmatchedElements = card.unmatchedElements.filter((el) => {
      const value = typeof el === "string" ? el : el?.surface;
      return clean(value).toLowerCase() !== want;
    });
  }
  return next;
}

/**
 * One percentage and one from/to pair of the same measure.
 * A sentence with one percent and no from/to uses the single pair in the cited passage.
 * Wrong at the precision written. Right, including a coarser rounding, is null.
 */
export function percentageChangeFault(statement, citedPassage) {
  const row = percentageChangeInput(statement, citedPassage);
  if (!row || row.accepted) return null;
  const reason = `${row.start.raw} to ${row.end.raw} is a ${row.word} of ${row.shown}%, not ${row.written}.`;
  const unit = row.percent[2] === "%" ? "%" : ` ${row.percent[2]}`;
  const corrected = `${row.shown}${unit}`;
  const resulting = row.text.replace(row.percent[0], corrected);
  return {
    reason,
    proposedChange: `Change '${row.written}' to '${corrected}'.`,
    resultingSentence: resulting === row.text ? "" : resulting,
  };
}

function irrFigure(statement) {
  const match = String(statement || "").match(/(\d+(?:\.\d+)?)\s*(?:%|percent\b|per cent\b)/i);
  return match ? `${match[1]}%` : "";
}

/** Net or gross beside the sentence figure in the cited passage. Empty when none. */
export function qualifierBeside(card) {
  const statement = clean(card?.statement || card?.text || "");
  if (!/\birr\b/i.test(statement) || /\b(net|gross)\b/i.test(statement)) return "";
  const blob = citedPassageOf(card);
  if (!blob) return "";
  const num = (irrFigure(statement).match(/[\d.]+/) || [""])[0];
  if (!num) return "";
  const near = blob.match(new RegExp(`\\b(net|gross)\\s+irr\\b[^\\n]{0,40}${num.replace(".", "\\.")}`, "i"))
    || blob.match(new RegExp(`${num.replace(".", "\\.")}[^\\n]{0,40}\\b(net|gross)\\s+irr\\b`, "i"));
  return near ? near[1].toLowerCase() : "";
}

function grossNetSentence(card) {
  const which = qualifierBeside(card);
  const figure = irrFigure(card?.statement || card?.text || "");
  if (which && figure) {
    return `The report gives a ${which} IRR of ${figure}; the sentence drops '${which}', so a reader cannot tell whether it is net or gross.`;
  }
  return "The sentence drops the gross or net qualifier, so a reader cannot tell whether the figure is net or gross.";
}

function whatIsTrue(reason) {
  const parts = clean(reason).split(/(?<=[.!?])\s+/);
  const kept = [];
  for (const part of parts) {
    const stripped = clean(part
      .replace(/,?\s*in line with the sentence\.?/gi, "")
      .replace(/,?\s*which (?:supports?|reads as|is consistent with|matches) the sentence\.?/gi, "")
      .replace(/\bThe source supports the sentence\.?/gi, ""));
    if (!stripped || reasonOnlySupports(stripped)) continue;
    kept.push(/[.!?]$/.test(stripped) ? stripped : `${stripped}.`);
  }
  return kept.join(" ").replace(/\s+/g, " ").trim();
}

function raisedFace(card) {
  const tone = card?.combinedVerdict?.tone;
  if (tone === "red" || tone === "amber") return true;
  const label = clean(card?.sentenceLabel || card?.combinedVerdict?.label || "");
  return /^(Not in the source|Conflicts with the source|Goes beyond the source|Needs a look|Caution)\b/.test(label);
}

/**
 * An amber or red card does not say only that the sentence is supported.
 * A known drop of net or gross is named. Otherwise the reason says what is true.
 */
export function reasonForRaisedCard(card) {
  if (!raisedFace(card)) return "";
  if (card?.setBy?.branch === "b519Amber" || card?.statementVerdict?.setBy?.branch === "b519Amber") return "";
  const reason = clean(card?.shownReason || card?.evidenceSummary || "");
  if (reason && !reasonOnlySupports(reason)) return "";
  if (reason && /\b(drops?|dropped|cannot tell whether it is net or gross)\b/i.test(reason)) return "";
  const concerns = Array.isArray(card?.complianceConcerns) ? card.complianceConcerns : [];
  if (concerns.some(dropsGrossOrNet) || qualifierBeside(card)) return grossNetSentence(card);
  const factual = whatIsTrue(reason);
  if (factual && !reasonOnlySupports(factual)) return factual;
  console.error("[problem] an amber or red card had no finding to name");
  return "";
}

const GAP_LINE = /Not found in the source: ([^.]+)\./i;

/** Drop a listed name when the source has that place, company or person in another form. */
export function withoutFoundNames(reason, source) {
  const body = clean(reason);
  const match = body.match(GAP_LINE);
  if (!match || !source) return body;
  const items = match[1].split(",").map((item) => item.trim()).filter(Boolean);
  const kept = items.filter((item) => !nameAppearsInAnotherForm(item, source));
  if (kept.length === items.length) return body;
  if (!kept.length) return body.replace(match[0], "").replace(/\s+/g, " ").trim();
  return body.replace(match[0], `Not found in the source: ${kept.join(", ")}.`);
}

export function statementOf(row) {
  return clean(row?.qcCard?.statement || row?.text || "");
}

function joinText(target, dateline) {
  const left = clean(target);
  const right = clean(dateline);
  if (!left) return right;
  if (!right) return left;
  if (/[.!?]$/.test(left)) return `${left} ${right}`;
  return `${left}. ${right}`;
}

/**
 * A place-and-date line joins the headline, or the first sentence when the
 * dateline comes first. The dateline was already checked on its own card.
 * Same array when there is nothing to join.
 */
export function joinDatelineStatements(statements) {
  if (!Array.isArray(statements) || statements.length < 2) return statements;
  const indexes = [];
  statements.forEach((row, index) => {
    if (isDatelineSentence(statementOf(row))) indexes.push(index);
  });
  if (!indexes.length) return statements;
  const drop = new Set();
  const next = statements.map((row) => ({ ...row, qcCard: row?.qcCard ? { ...row.qcCard } : row?.qcCard }));
  for (const index of indexes) {
    let target = -1;
    for (let i = index - 1; i >= 0; i -= 1) {
      if (drop.has(i) || isDatelineSentence(statementOf(next[i]))) continue;
      if (!/[.!?]$/.test(statementOf(next[i]))) target = i;
      break;
    }
    if (target < 0) {
      for (let i = index - 1; i >= 0; i -= 1) {
        if (!drop.has(i) && !isDatelineSentence(statementOf(next[i]))) {
          target = i;
          break;
        }
      }
    }
    if (target < 0) {
      for (let i = index + 1; i < next.length; i += 1) {
        if (!drop.has(i) && !isDatelineSentence(statementOf(next[i]))) {
          target = i;
          break;
        }
      }
    }
    if (target < 0) continue;
    const joined = joinText(statementOf(next[target]), statementOf(next[index]));
    const host = next[target];
    const line = next[index];
    const hostTone = host?.qcCard?.combinedVerdict?.tone;
    const lineTone = line?.qcCard?.combinedVerdict?.tone;
    const lineLouder = (lineTone === "red" && hostTone !== "red")
      || (lineTone === "amber" && hostTone !== "red" && hostTone !== "amber");
    const kept = lineLouder && line?.qcCard ? { ...line.qcCard } : { ...(host.qcCard || {}) };
    kept.statement = joined;
    next[target] = {
      ...host,
      text: joined,
      qcCard: kept,
    };
    drop.add(index);
  }
  if (!drop.size) return statements;
  const kept = next.filter((_, index) => !drop.has(index));
  const newIndex = new Map();
  let cursor = 0;
  next.forEach((_, index) => {
    if (!drop.has(index)) newIndex.set(index, cursor++);
  });
  const indexMap = next.map((_, index) => {
    if (!drop.has(index)) return newIndex.get(index);
    let host = -1;
    for (let i = 0; i < next.length; i += 1) {
      if (drop.has(i)) continue;
      const text = statementOf(next[i]);
      if (text.includes(statementOf(next[index]))) host = newIndex.get(i);
    }
    return host;
  });
  kept.indexMap = indexMap;
  return kept;
}

/**
 * summaryClass.cardTone follows combinedVerdict.tone, which is what the screen shows.
 * A beyond card stored as notSupported stays beyond.
 */
export function alignStoredColour(card, summaryClass) {
  if (!card || !summaryClass || typeof summaryClass !== "object") return summaryClass;
  const screen = card?.combinedVerdict?.tone;
  const state = String(card.sentenceState || card.statementVerdict?.state || "");
  let cardTone = summaryClass.cardTone;
  let evidence = summaryClass.evidence;
  if ((state === "beyond" || state === "partial") && evidence === "notSupported") evidence = "beyond";
  if (screen === "red" || screen === "amber") cardTone = screen;
  else if ((screen === "none" || screen === "grey") && (cardTone === "red" || cardTone === "amber")) cardTone = "green";
  if (cardTone === summaryClass.cardTone && evidence === summaryClass.evidence) return summaryClass;
  return { ...summaryClass, cardTone, evidence };
}
