/**
 * B656b / B660i. Suitability, then a past-text judgement call for panel
 * lines, carried-over marks, and the Methodology Note sentence.
 * No automatic check-and-redraft. Review is the product's checking step.
 * The draft itself stays in api/generate.js and api/rewrite.js.
 * The judge is the drafting snapshot. It is not a review model.
 * A missing model reading is logged. Word overlaps are candidates for
 * the judge. They are not a warning.
 */

import { getSql } from "./db/client.mjs";
import { STAGE_MODELS } from "./qc/model-config.mjs";
import {
  PAST_FINAL_READ_SQL,
  appendPastFinalBlock,
  applyStandingDescriptions,
  applySuitability,
  attachMethodologySection,
  candidatesFromRows,
  choiceFromBody,
  borrowedDescriptions,
  composeMethodologySection,
  styleNotice,
  fitPanelLine,
  leakCheck,
  noteOnlyAboutDraft,
  carryOverSentences,
  normaliseSense,
  pastFinalGuidance,
  pastFinalsRequested,
  pastTextShortForm,
  plainPastFinalLine,
  publicFinal,
  readJudgeJson,
  resolveSelection,
  restoreDraftQuotes,
  styleFeatureCopy,
  withoutFalseSourceClaim,
} from "./past-finals.mjs";

/** Same snapshot as writing-generate. Referenced, not a new stamp key. */
export const PAST_FINAL_JUDGE = STAGE_MODELS["writing-generate"];

export function suitabilityMessages({ sourcesText, finals }) {
  const blocks = (Array.isArray(finals) ? finals : []).map((row) => (
    `Id: ${row.reviewId}\nLabel: ${row.label || row.title}\nText:\n${row.text}`
  ));
  return [
    {
      role: "system",
      content: [
        "Compare today's sources with each past final. Return JSON only.",
        "For each past final, relation is one of: same, opposite, different.",
        "same: the same kind of news for the reader. A larger or smaller amount, a higher or lower valuation, or a different date, inside the same kind of news, is same. A new investment and an earlier new investment are the same situation.",
        "opposite: the news runs the other way for the reader. A rise against a decline, ahead of plan against behind plan, a gain against a loss, losses widening against losses narrowing.",
        "different: a different kind of event, such as an exit against a quarterly update.",
        "explanation is one sentence of at most 30 words saying how this past text will be used and, where it helps, why. For same, name what was followed, such as structure, tone, or opening. For opposite, say that only the order of topics was used. For different, begin with Not used and say why. Use the past text's own name. Call it a text, a post, or a letter. Never call a past final a source. Today's evidence is sources. Call them today's sources. Never write today's texts. Never call today's sources texts.",
        "Write the sentence from these texts. Do not leave explanation empty. Do not use an em dash or an en dash. Do not use the word deal.",
        "This is not a review and it does not score anything.",
        '{"finals":[{"reviewId":"","relation":"same","explanation":""}]}',
      ].join(" "),
    },
    {
      role: "user",
      content: `Today's sources:\n${sourcesText || "(none)"}\n\nPast finals:\n${blocks.join("\n\n")}`,
    },
  ];
}

export function senseMessages({ draft, sourcesText, finals, candidates, investment }) {
  const blocks = (Array.isArray(finals) ? finals : []).map((row) => (
    `Id: ${row.reviewId}\nLabel: ${row.label || row.title}\nHow it was allowed to be used: ${row.relation === "opposite" ? "order of topics only" : "structure, tone, and phrasing"}\nText:\n${row.text}`
  ));
  const overlaps = (Array.isArray(candidates) ? candidates : [])
    .filter((row) => row?.phrase)
    .map((row) => `- ${row.phrase} (also in ${row.title || "a past text"})`);
  const carryOver = carryOverSentences(finals, sourcesText, investment);
  return [
    {
      role: "system",
      content: [
        "Past texts teach how to write. Today's sources decide what is said. Return JSON only.",
        "This call only names carry-overs and writes the panel and Methodology Note lines. It does not score the draft, and it does not ask for a redraft. Review is the product's checking step.",
        "The draft may follow a past text's structure, tone, and phrasing. Anything it asserts about the company, the transaction, or the world must rest on today's sources, except a same-investment carry-over listed in carried.",
        "carried lists each assertion that is in the draft and does not rest on today's sources. sentence is the draft's exact sentence. reviewId is the past text it came from, or the closest past text in use when the draft paraphrased one. Leave carried empty only when every assertion rests on today's sources. A sentence rests on today's sources when those sources support its meaning, even if the words differ. Do not list a sentence whose meaning today's sources already state. A shared name, a shared figure, or a neighbouring sentence is not enough.",
        "A standing description of what the company or fund is, when today's sources do not state it and the past text is about that same company, is a carry-over. List it in carried. A past text about a different company supplies structure and tone only. Do not list a sentence about that other company as a carry-over.",
        "Prefer that any other assertion only a past text provides is left out. When it is still in the draft, list it in carried.",
        "When the user message lists an allowed carry-over, a draft sentence that states it is listed in carried.",
        "House phrasing is an opening, a close, or a transition, such as agreeing to back a company or being pleased to announce. Structure and tone are also welcome. Do not list those in carried.",
        "Word overlaps are candidates only. Each candidate is a span of the draft. A candidate that asserts something today's sources do not state is listed in carried, as the draft's exact sentence. Do not call that span phrasing. Ignore a candidate when it is an opening, a close, a transition, or structure, or when today's sources state it.",
        "This is not a review. Do not give a verdict word. Do not score the draft. Do not say whether the draft is accurate or inaccurate. Return only carried, methodologySection, and finals.",
        "For each past text, explanation is one sentence of at most 30 words. Start with that text's short form, for example Your Shopify LinkedIn post (Final, 30 November 2026). Say how its structure and tone were used. When that past text has a carried span or note, also say that wording was carried over and is marked for the writer to check. When it has none, describe structure and tone only. Call it a text, a post, or a letter. Never call a past text a source. Today's evidence is sources. Call them today's sources. Never write today's texts. Never call today's sources texts.",
        "methodologySection is about 40 words on the draft itself: what it borrowed, what it set aside, and why. When an assertion was carried over, say so in that section. Only describe what is in the draft. Do not say a valuation, a multiple, an IRR, a DPI, or an investment amount was rounded or omitted unless that subject is in the draft. Do not write any sentence that says the draft used only today's sources, or that no figure or claim beyond the sources was introduced. That claim is false when an assertion was carried over. Do not describe your own checking. Do not say that you compared, checked, or allowed anything. Do not mention accuracy.",
        "Write the sentences yourself. Do not leave explanation or methodologySection empty. Do not use an em dash or an en dash. Do not use the word deal.",
        '{"carried":[{"sentence":"","reviewId":""}],"methodologySection":"","finals":[{"reviewId":"","explanation":""}]}',
      ].join(" "),
    },
    {
      role: "user",
      content: [
        `Today's sources:\n${sourcesText || "(none)"}`,
        `Draft:\n${draft || "(none)"}`,
        `Past texts used:\n${blocks.join("\n\n")}`,
        `Word overlaps, not findings:\n${overlaps.length ? overlaps.join("\n") : "(none)"}`,
        `Allowed carry-over: ${carryOver.length ? carryOver.join(" ") : "(none). A description today's sources do not state is not a carry-over unless it is listed here."}`,
      ].join("\n\n"),
    },
  ];
}

function sourceTextOf(sources) {
  return (Array.isArray(sources) ? sources : [])
    .map((row) => (typeof row?.text === "string" ? row.text : ""))
    .filter((part) => part.trim())
    .join("\n\n");
}

async function judgeCall(callModel, messages, traceName) {
  const completion = await callModel({
    provider: PAST_FINAL_JUDGE.provider,
    model: PAST_FINAL_JUDGE.model,
    temperature: 0,
    messages,
    traceName,
    spanName: traceName,
    metadata: { route: traceName },
  });
  const parsed = readJudgeJson(completion?.text || "");
  if (!parsed) {
    console.error(traceName === "past-final-sense"
      ? "[past-finals] sense check was not read"
      : "[past-finals] suitability was not read");
  }
  return parsed;
}

export async function loadPastFinalCandidates(sql, accountId, dates) {
  const rows = await sql.query(PAST_FINAL_READ_SQL, [accountId]);
  return candidatesFromRows(rows, dates);
}

export async function beginPastFinals({ account, body, textType, outputType, investments, sources, dates, callModel }) {
  if (!pastFinalsRequested(body)) return null;
  const choice = choiceFromBody(body);
  if (choice.mode === "none") {
    return { block: "", selected: [], usable: [], dropped: [], choice };
  }
  if (!account?.accountId) {
    console.error("[past-finals] account was not available");
    if (choice.mode === "chosen") {
      return { error: "Past finals could not be read for this draft." };
    }
    return { block: "", selected: [], usable: [], dropped: [], choice };
  }
  let sql;
  try {
    sql = getSql();
  } catch (err) {
    console.error("[past-finals] the database was not available", err?.message || err);
    return { error: "Past finals could not be read for this draft." };
  }
  let candidates;
  try {
    candidates = await loadPastFinalCandidates(sql, account.accountId, dates);
  } catch (err) {
    console.error("[past-finals] past finals were not read", err?.message || err);
    return { error: "Past finals could not be read for this draft." };
  }
  const names = (Array.isArray(investments) ? investments : []).filter((name) => typeof name === "string" && name.trim());
  if (!names.length && typeof body?.investment === "string" && body.investment.trim()) names.push(body.investment.trim());
  const selected = resolveSelection(candidates, choice, {
    selfId: typeof body?.reviewId === "string" ? body.reviewId.trim() : "",
    textType,
    outputType: outputType || body?.outputType || "",
    investments: names,
    sourcesText: sourceTextOf(sources),
  });
  if (!selected.length) {
    return { block: "", selected: [], usable: [], dropped: [], choice, candidates };
  }
  const judgment = await judgeCall(
    callModel,
    suitabilityMessages({ sourcesText: sourceTextOf(sources), finals: selected }),
    "past-final-suitability",
  );
  if (!judgment) return { error: "Past finals could not be compared with today's sources." };
  const { usable, dropped } = applySuitability(selected, judgment);
  const block = pastFinalGuidance(usable, sourceTextOf(sources), { investment: names[0] || "" });
  return { block, selected, usable, dropped, choice, candidates };
}

function panelName(row) {
  return pastTextShortForm(row) || row?.title || "past text";
}

function panelFallback(row) {
  const title = panelName(row);
  if (row?.used === false || row?.relation === "different") {
    return `Your ${title} was not used, because it is a different kind of text.`;
  }
  if (row?.relation === "opposite") {
    return `Your ${title} supplied the order of topics only, because the news runs the other way.`;
  }
  return `Your ${title} told the same kind of story, so its structure and tone were followed.`;
}

function carriedLineFor(row) {
  const title = panelName(row);
  if (row?.relation === "opposite") {
    return `Your ${title} supplied the order of topics only, and a sentence from it was carried over and is marked for you to check.`;
  }
  return `Your ${title} was followed, and a sentence from it was carried over and is marked for you to check.`;
}

function claimsCarryOver(text) {
  return /\bcarried over\b|\bcarried into\b|\bwere carried\b|\bwas carried\b|\breused and is marked\b/i.test(String(text || ""));
}

function usageFrom(rows, senseFinals, { houseStyle, carriedMarks } = {}) {
  return rows.map((row) => {
    const found = (Array.isArray(senseFinals) ? senseFinals : []).find((item) => item?.reviewId === row.reviewId);
    const fromSense = typeof found?.explanation === "string" ? found.explanation.trim() : "";
    let written = plainPastFinalLine(fromSense || row.explanation || "");
    const marks = Array.isArray(carriedMarks) ? carriedMarks : [];
    const carried = marks.find((mark) => mark.reviewId === row.reviewId);
    const phrase = String(carried?.phrase || "");
    const namesGreeting = /\bgreeting\b/i.test(written);
    const phraseIsGreeting = /^dear\b/i.test(phrase.trim());
    const opener = `Your ${panelName(row)}`;
    if (carried && namesGreeting && !phraseIsGreeting) written = carriedLineFor(row);
    else if (carried && !claimsCarryOver(written)) written = carriedLineFor(row);
    if (!carried && (claimsCarryOver(written) || /standing description|supplied the description|description of/i.test(written))) {
      written = panelFallback(row);
    }
    if (written && !written.startsWith(opener)) written = carried ? carriedLineFor(row) : panelFallback(row);
    if (!written) console.error("[past-finals] panel line was not returned", row.reviewId);
    const styled = styleFeatureCopy(written || panelFallback(row), houseStyle);
    return {
      reviewId: row.reviewId,
      title: row.title,
      label: row.label,
      used: row.used === false ? false : found?.use !== "not_used",
      explanation: fitPanelLine(styled),
    };
  });
}

function judgedCarried(reading) {
  const listed = [...(reading?.carried || reading?.descriptions || [])];
  for (const row of reading?.phrases || []) {
    const sentence = typeof row?.phrase === "string" ? row.phrase.trim() : "";
    if (!sentence) continue;
    const line = sentence.toLowerCase();
    const already = listed.some((item) => {
      const quoted = String(item?.sentence || "").trim().toLowerCase();
      return quoted && (quoted.includes(line) || line.includes(quoted));
    });
    if (already) continue;
    console.error("[past-finals] a candidate was not listed, so it is marked");
    listed.push({ sentence, reviewId: row.reviewId || "" });
  }
  return listed;
}

function sentenceAround(draft, span) {
  const source = String(draft || "");
  const at = span ? source.indexOf(span) : -1;
  if (at < 0) return span;
  const left = Math.max(source.lastIndexOf(". ", at), source.lastIndexOf("! ", at), source.lastIndexOf("? ", at));
  const from = left >= 0 ? left + 2 : 0;
  let end = source.length;
  for (const mark of [".", "!", "?"]) {
    const hit = source.indexOf(mark, at);
    if (hit >= 0) end = Math.min(end, hit + 1);
  }
  return source.slice(from, end).trim() || span;
}

function readSense(callModel, { draft, sourcesText, finals, investment }) {
  const phrases = borrowedDescriptions({ draft, finals, sourcesText }).map((row) => {
    const exact = restoreDraftQuotes(`"${row.phrase}"`, draft).replace(/^"|"$/g, "");
    const span = exact && exact !== row.phrase ? exact : row.phrase;
    return { ...row, phrase: sentenceAround(draft, span) };
  });
  return judgeCall(
    callModel,
    senseMessages({ draft, sourcesText, finals, candidates: phrases, investment }),
    "past-final-sense",
  ).then((raw) => {
    const reading = normaliseSense(raw);
    return { ...reading, phrases, named: "", raw: raw || {} };
  });
}

export async function completePastFinals({ draft, methodologyNote, begun, sources, callModel, transactionDate, houseStyle, investment }) {
  if (!houseStyle) console.error("[past-finals] house style was not passed");
  if (!begun || begun.error) return null;
  const dropped = Array.isArray(begun.dropped) ? begun.dropped : [];
  const usable = Array.isArray(begun.usable) ? begun.usable : [];
  const usage = usageFrom(dropped.map((row) => ({ ...row, used: false })), [], { houseStyle });
  const sourcesText = sourceTextOf(sources);
  let current = typeof draft === "string" ? draft : "";
  let reading = {
    pass: true,
    lookAt: "",
    reasons: [],
    methodologySection: "",
    finals: [],
    carried: [],
    descriptions: [],
    phrases: [],
    named: "",
    raw: {},
  };

  if (!usable.length) {
    return reportOf(begun, {
      draft: current,
      methodologyNote: styleFeatureCopy(methodologyNote, houseStyle),
      usage,
      leaks: [],
      senseLine: "",
      redrafted: false,
      checks: [],
      senseRecorded: [],
      methodologyFallback: false,
    });
  }

  if (typeof callModel !== "function") {
    console.error("[past-finals] sense check had no model");
    return reportOf(begun, {
      draft: current,
      methodologyNote: styleFeatureCopy(methodologyNote, houseStyle),
      usage,
      leaks: [],
      senseLine: "",
      redrafted: false,
      checks: [],
      senseRecorded: [],
      methodologyFallback: false,
    });
  }

  reading = await readSense(callModel, {
    draft: current,
    sourcesText,
    finals: usable,
    investment,
  });
  const judged = judgedCarried(reading);
  const described = applyStandingDescriptions({
    draft: current,
    finals: usable,
    sourcesText,
    judged,
    investment,
  });
  current = described.draft;
  const leaks = leakCheck({ draft: current, finals: usable, sourcesText, transactionDate });
  const descriptions = described.marks.map((mark) => ({
    ...mark,
    message: styleNotice(
      mark.phrase,
      `comes from your ${mark.shortForm || mark.title || "past text"}, not today's sources. Check it is still accurate, or add a source that backs it.`,
      houseStyle,
    ),
  }));
  const carried = descriptions[0]
    ? { company: descriptions[0].company, reviewId: descriptions[0].reviewId, title: descriptions[0].title }
    : null;
  const section = composeMethodologySection({ prose: reading.methodologySection, usable, carried });
  const claimed = noteOnlyAboutDraft(
    withoutFalseSourceClaim(methodologyNote, leaks.length > 0 || descriptions.length > 0),
    current,
  );
  const joined = section.text ? attachMethodologySection(claimed, section.text) : claimed;
  const note = styleFeatureCopy(joined, houseStyle);
  const styledLeaks = leaks.map((row) => ({
    ...row,
    message: styleNotice(
      row.phrase,
      row.message.replace(/^"[^"]*"\s*/, "").replace(/^'[^']*'\s*/, ""),
      houseStyle,
    ),
  }));
  usage.push(...usageFrom(usable, reading.finals, {
    houseStyle,
    carriedMarks: [...descriptions, ...styledLeaks],
  }));
  return reportOf(begun, {
    draft: current,
    methodologyNote: note,
    usage,
    leaks: [...descriptions, ...styledLeaks],
    senseLine: "",
    redrafted: false,
    checks: [],
    evidence: { facts: [], sentences: [], repeats: [], resultingAmounts: [] },
    senseRecorded: [],
    methodologyFallback: section.fallback,
  });
}

function reportOf(begun, result) {
  const selected = Array.isArray(begun?.selected) ? begun.selected : [];
  const asked = begun?.choice?.mode;
  const writerPicked = begun?.choice?.writerPicked === true;
  // Never promote an automatic selection to "chosen". That flag is only for Choose other texts.
  const mode = asked === "none"
    ? "none"
    : asked === "chosen" && writerPicked
      ? "chosen"
      : "default";
  const reviewIds = mode === "chosen"
    ? selected.map((row) => row.reviewId)
    : [];
  return {
    draft: result.draft,
    methodologyNote: result.methodologyNote,
    redrafted: result.redrafted === true,
    pastFinals: {
      mode,
      writerPicked: mode === "chosen" && writerPicked,
      reviewIds,
      selected: (Array.isArray(begun?.selected) ? begun.selected : []).map(publicFinal),
      usage: result.usage,
      leaks: result.leaks,
      senseLine: result.senseLine || "",
      senseRecorded: Array.isArray(result.senseRecorded) ? result.senseRecorded : [],
      checks: Array.isArray(result.checks) ? result.checks : [],
      evidence: result.evidence || { facts: [], sentences: [], repeats: [], resultingAmounts: [] },
      redrafted: result.redrafted === true,
      methodologyFallback: result.methodologyFallback === true,
    },
  };
}

/** Kept for historical diagnostic scripts. Product paths never call it (B660i). */
export function redraftMessages() {
  console.error("[past-finals] redraftMessages is retired; automatic check-and-redraft was removed in B660i");
  return [
    { role: "system", content: "Redraft is retired." },
    { role: "user", content: "Redraft is retired." },
  ];
}

export { appendPastFinalBlock };
