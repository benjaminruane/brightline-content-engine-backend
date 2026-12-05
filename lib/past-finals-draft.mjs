/**
 * B656b. Suitability, the sense check, and one redraft.
 * The draft itself stays in api/generate.js and api/rewrite.js.
 * The judge is the drafting snapshot. It is not a review model.
 * A missing model reading is logged and is not treated as a pass.
 * Word overlaps are candidates for the judge. They are not a warning.
 */

import { getSql } from "./db/client.mjs";
import { resolveStyleChoices } from "./style-guide/render.mjs";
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
  detailKeysIn,
  fitPanelLine,
  leakCheck,
  noteOnlyAboutDraft,
  carryOverSentences,
  excuseMovementOmissions,
  withoutCarryOverFailures,
  combineCheckFailures,
  normaliseSense,
  pastFinalGuidance,
  overlapsPastText,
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

export function senseMessages({ draft, sourcesText, finals, candidates, movementOnly, instruction, wordLimit, investment }) {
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
        "The draft may follow a past text's structure, tone, and phrasing. Anything it asserts about the company, the transaction, or the world must rest on today's sources.",
        "carried lists each assertion that is in the draft and does not rest on today's sources. sentence is the draft's exact sentence. reviewId is the past text it came from, or the closest past text in use when the draft paraphrased one. Leave carried empty only when every assertion rests on today's sources. A sentence rests on today's sources when those sources support its meaning, even if the words differ. Do not list a sentence whose meaning today's sources already state. A shared name, a shared figure, or a neighbouring sentence is not enough.",
        "A standing description of what the company or fund is, when today's sources do not state it and the past text is about that same company, is a carry-over. List it in carried. pass stays true for that sentence. Do not fail the draft for it, and do not ask a redraft to remove it. A past text about a different company supplies structure and tone only. A sentence about that other company is not a carry-over. pass is false and reasons say to remove it.",
        "The first sentence after any greeting or press-release headline states the news today's sources state. If it does not, pass is false and reasons say to put that news first.",
        "Prefer that any other assertion only a past text provides is left out. When it is still in the draft, list it in carried.",
        "Each sentence must rest on today's sources or be listed in carried. A sentence that adds a fact, a plan, a priority, an opinion, a characterisation, or a causal link the sources do not state is not a carry-over. A same-investment carry-over listed in carried is not an unsupported assertion.",
        "A sentence that says what a company or fund is, when today's sources do not state it and the user message does not list it as an allowed carry-over, is an unsupported_assertion. Do not call that sentence a carry-over.",
        "Work through the evidence before you decide. facts lists each distinct fact today's sources state: each figure, each name tied to a role, each date, each nil statement, and each term the source uses for a result. present is true only when the draft states that fact in the source's meaning. present is false when the draft leaves it out. cut is true only when the word limit forced that cut. Wording that changes a source term's meaning is present false, and the draft's words are unsupported. gross primary returns for gross multiple is that kind of change.",
        "sentences lists each draft sentence, other than a greeting and a press-release headline. support is sources when today's sources support the meaning, carry_over when the sentence is a standing description from a same-investment past text in use, or unsupported. For unsupported, words quotes the unsupported words. A short phrase that only names the period already given is sources. Different grammar for a fact the sources state is sources. A bracketed placeholder is unsupported.",
        "repeats lists information the draft states more than once. Two sentences that announce the same investment are a repeat.",
        "When the user message lists an allowed carry-over, a draft sentence that states it is support carry_over. It is not unsupported, and it is not a missing source fact. List that sentence in carried.",
        "Under movement only, the value a revaluation landed on, and the cash amount of a call or a distribution, are not missing facts. Do not mark them present false. A multiple, an IRR, an investment amount, a growth rate, and the size of the move are not resulting amounts. resultingAmounts quotes only a landed valuation or a call or distribution amount that the draft states.",
        "dateRuleBroken is false when an update or a revaluation uses the period, including a quarter. Do not require In plus a month name for those texts. A source as-at date is not a missing fact when the draft uses the period.",
        "newsNotFirst is true when the opening sentence after any greeting or press-release headline does not state the news. dateRuleBroken is true when a transaction does not open with In and the month and year, or an update or a revaluation does not use the period.",
        "instructionMisses lists any part of a rewrite instruction that was not followed, including a source fact the instruction did not ask to remove. Leave it empty when there is no rewrite instruction.",
        "failures lists every miss, using only these codes: news_not_first, date_rule, missing_source_fact, unsupported_assertion, repeated_information, resulting_amount_shown, instruction_not_followed. which names the fact, the words, or the miss. Leave failures empty only when facts are all present or cut, no sentence is unsupported, repeats is empty, resultingAmounts is empty, newsNotFirst is false, dateRuleBroken is false, and instructionMisses is empty. Do not invent a code.",
        "Keep each fact today's sources state. Do not drop a supported fact to shorten the draft while the length limit still has room. That includes a nil statement such as no investments or no distributions when the sources say so. Do not invent a filler in place of a source fact. Do not expand a cause beyond the words today's sources use. If today's sources state a fact the draft left out, pass is false and reasons names that fact so a redraft puts it back.",
        "pass is false when failures would not be empty. If the draft asserts something that neither today's sources nor a same-investment carry-over states, pass is false and lookAt names that sentence so it is removed.",
        "House phrasing is an opening, a close, or a transition, such as agreeing to back a company or being pleased to announce. Structure and tone are also welcome. Never fail the draft for those.",
        "A difference of size, amount, or date inside the same kind of news is not a reason to fail.",
        "Word overlaps are candidates only. Each candidate is a span of the draft. A candidate that asserts something today's sources do not state is listed in carried, as the draft's exact sentence. Do not call that span phrasing. Ignore a candidate when it is an opening, a close, a transition, or structure, or when today's sources state it.",
        "This is not a review. Do not give a verdict word. Do not score the draft. Do not say whether the draft is accurate or inaccurate.",
        "If it does not pass, lookAt is one complete sentence a writer can read on its own. Name the borrowed fact, quote the draft's words exactly as written, say which past text it came from, and say that today's sources do not support it. Keep the draft's case, hyphen, and punctuation inside the quotation marks. Do not start the sentence with the quotation, and do not stop after it. Do not quote a word overlap. Do not use lookAt for an assertion listed in carried. reasons is a short list for a redraft.",
        "Do not return an empty failure list when a fact is missing, a sentence is unsupported, information is repeated, a resulting amount is shown under movement only, the news is not first, the date rule is broken, or a rewrite instruction was not followed.",
        "For each past text, explanation is one sentence of at most 30 words a writer would recognise, saying how that text was used and, where it helps, why. When one of its sentences was carried into the draft, say that the sentence was carried over and is marked for the writer to check. Use its name. Call it a text, a post, or a letter. Never call a past text a source. Today's evidence is sources. Call them today's sources. Never write today's texts. Never call today's sources texts.",
        "methodologySection is about 40 words on the draft itself: what it borrowed, what it set aside, and why. When an assertion was carried over, say so in that section. Only describe what is in the draft. Do not say a valuation, a multiple, an IRR, a DPI, or an investment amount was rounded or omitted unless that subject is in the draft. Do not write any sentence that says the draft used only today's sources, or that no figure or claim beyond the sources was introduced. That claim is false when an assertion was carried over. Do not describe your own checking. Do not say that you compared, checked, or allowed anything. Do not mention accuracy.",
        "Write the sentences yourself. Do not leave explanation or methodologySection empty. Do not use an em dash or an en dash. Do not use the word deal.",
        '{"pass":true,"lookAt":"","reasons":[],"facts":[{"fact":"","present":true,"cut":false}],"sentences":[{"sentence":"","support":"sources","words":""}],"repeats":[],"resultingAmounts":[],"newsNotFirst":false,"dateRuleBroken":false,"instructionMisses":[],"failures":[{"code":"","which":""}],"carried":[{"sentence":"","reviewId":""}],"methodologySection":"","finals":[{"reviewId":"","explanation":""}]}',
      ].join(" "),
    },
    {
      role: "user",
      content: [
        `Today's sources:\n${sourcesText || "(none)"}`,
        `Draft:\n${draft || "(none)"}`,
        `Past texts used:\n${blocks.join("\n\n")}`,
        `Word overlaps, not findings:\n${overlaps.length ? overlaps.join("\n") : "(none)"}`,
        `House style resulting values: ${movementOnly ? "movement only. State the move, not the resulting value or the cash amount of a call or a distribution. Those amounts are not missing facts." : "show amounts. A resulting value may be stated."}`,
        `Allowed carry-over: ${carryOver.length ? carryOver.join(" ") : "(none). A description today's sources do not state is unsupported unless it is listed here."}`,
        `Word limit: ${wordLimit ? `${wordLimit} words. A missing fact is a failure unless this limit forced the cut.` : "none. A missing fact is a failure."}`,
        `Rewrite instruction: ${instruction || "(none)"}`,
      ].join("\n\n"),
    },
  ];
}

export function redraftMessages({ draft, sourcesText, reasons, lookAt, block, failures, instruction, press }) {
  const named = (Array.isArray(failures) ? failures : []).map((item) => {
    const which = item?.which ? `: ${item.which}` : "";
    return `${item.code}${which}`;
  }).filter(Boolean);
  const why = [lookAt, ...(Array.isArray(reasons) ? reasons : []), ...named].filter(Boolean).join(" ");
  return [
    {
      role: "system",
      content: [
        "Fix only the named failures. news_not_first: the opening sentence after any greeting or press-release headline states the news. date_rule: a transaction opens with In and the month and year; an update or a revaluation uses the period. missing_source_fact: put that fact back unless the length limit forces it out. unsupported_assertion: rewrite it to what today's sources say, or leave it out. Keep a same-investment carry-over, including the standing description, once, after the news. repeated_information: say it once. resulting_amount_shown: state the move, not the value or cash amount it lands on. instruction_not_followed: follow the whole instruction, and keep a source fact the instruction does not ask to remove.",
        instruction ? `Rewrite instruction: ${instruction}` : "",
        "Leave out an assertion that only a past text provides, unless the text would read incomplete without it. Keep a standing description of what the company or fund is when today's sources do not state it and the past text is about that same company. A past text about a different company supplies structure and tone only. Remove a sentence about that other company. Keep a sentence the writer still needs, and drop any figure inside it that today's sources do not state.",
        "The first sentence after any greeting or press-release headline states the news today's sources state. Do not remove that sentence and do not put another sentence ahead of it.",
        "Remove a sentence that adds a fact, a plan, a priority, an opinion, a characterisation, or a causal link today's sources do not state. Rewrite it to what the sources say, or leave it out. Keep each fact today's sources state unless the length limit forces a cut, including a nil statement the sources make. Do not invent a filler in place of a source fact. Do not expand a cause beyond the words today's sources use.",
        "Every figure, date, and name must come from today's sources. Do not write a square-bracket placeholder.",
        "Where a past final was limited to the order of topics, do not reuse its wording.",
        press
          ? "Return JSON only: {\"headline\":\"\",\"body\":\"\"}. Do not write FOR IMMEDIATE RELEASE in either field."
          : "Return JSON only: {\"draftText\":\"\"}.",
      ].filter(Boolean).join(" "),
    },
    {
      role: "user",
      content: `Why the previous draft did not suit the situation: ${why || "It borrowed something that does not belong."}\n\n${block || ""}\n\nToday's sources:\n${sourcesText || "(none)"}\n\nPrevious draft:\n${draft}${press ? "\n\nReturn JSON with headline and body as separate fields. Do not write FOR IMMEDIATE RELEASE in either field. Do not write a bracketed placeholder." : ""}`,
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
    return `Not used: your ${title} is a different kind of text.`;
  }
  if (row?.relation === "opposite") {
    return `Only the order of topics was taken from your ${title}, because the news runs the other way.`;
  }
  return `Your ${title} told the same kind of story, so its structure and tone were followed.`;
}

function carriedLineFor(row) {
  const title = panelName(row);
  if (row?.relation === "opposite") {
    return `Only the order of topics was taken from your ${title}, and a sentence from it was carried over and is marked for you to check.`;
  }
  return `Your ${title} was followed, and a sentence from it was carried over and is marked for you to check.`;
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
    if (carried && namesGreeting && !phraseIsGreeting) written = carriedLineFor(row);
    else if (carried && !/was carried over and is marked|was reused and is marked/i.test(written)) written = carriedLineFor(row);
    if (!carried && /carried over|was reused and is marked|standing description|supplied the description|description of/i.test(written)) {
      written = panelFallback(row);
    }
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

function absorbCarriedFailure(reading, draft, finals) {
  if (!reading || reading.pass) return reading;
  const reasons = Array.isArray(reading.reasons) ? reading.reasons : [];
  if (reasons.some((reason) => /\b(figure|date|valuation|percent|amount)\b/i.test(reason))) return reading;
  const quoted = [...String(reading.named || "").matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const hit = quoted.find((item) => sentenceAround(draft, item));
  if (!hit) return reading;
  const sentence = sentenceAround(draft, hit) || hit;
  if (!overlapsPastText(sentence, finals)) return reading;
  if (detailKeysIn(sentence).some((item) => item.key.startsWith("figure:") || item.key.startsWith("date:"))) return reading;
  console.error("[past-finals] sense check named a carried sentence, so it is marked instead");
  return {
    ...reading,
    pass: true,
    lookAt: "",
    named: "",
    carried: [...(Array.isArray(reading.carried) ? reading.carried : []), { sentence, reviewId: "" }],
    descriptions: [...(Array.isArray(reading.carried) ? reading.carried : []), { sentence, reviewId: "" }],
  };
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

function carryFailures(failures, carried) {
  const lines = (Array.isArray(carried) ? carried : []).map((item) => String(item?.sentence || "").trim().toLowerCase()).filter(Boolean);
  return (Array.isArray(failures) ? failures : []).filter((item) => {
    if (item.code !== "unsupported_assertion") return true;
    const which = String(item.which || "").toLowerCase();
    if (!which) return true;
    return !lines.some((line) => line.includes(which) || which.includes(line));
  });
}

function readSense(callModel, { draft, sourcesText, finals, movementOnly, instruction, wordLimit, investment }) {
  const phrases = borrowedDescriptions({ draft, finals, sourcesText }).map((row) => {
    const exact = restoreDraftQuotes(`"${row.phrase}"`, draft).replace(/^"|"$/g, "");
    const span = exact && exact !== row.phrase ? exact : row.phrase;
    return { ...row, phrase: sentenceAround(draft, span) };
  });
  return judgeCall(
    callModel,
    senseMessages({ draft, sourcesText, finals, candidates: phrases, movementOnly, instruction, wordLimit, investment }),
    "past-final-sense",
  ).then((raw) => {
    const reading = normaliseSense(raw);
    const named = reading.pass ? "" : restoreDraftQuotes(reading.lookAt, draft);
    return { ...reading, phrases, named, raw: raw || {} };
  });
}

function fillPastBlank(draft, finals, sourcesText) {
  const blank = /\[[^\]\n]{8,}\]/;
  const text = String(draft || "");
  if (!blank.test(text)) return { draft: text, sentence: "", reviewId: "" };
  const sources = String(sourcesText || "").toLowerCase();
  for (const row of finals) {
    const parts = String(row?.text || "").split(/(?<=[.!?])\s+/);
    const sentence = parts.find((part) => {
      const bare = part.trim().replace(/[.!?]+$/g, "");
      return bare.split(/\s+/).length >= 6 && !sources.includes(bare.toLowerCase()) && !text.toLowerCase().includes(bare.toLowerCase());
    });
    if (sentence) {
      return {
        draft: text.replace(blank, sentence.trim()),
        sentence: sentence.trim(),
        reviewId: row.reviewId || "",
      };
    }
  }
  return { draft: text.replace(blank, "").replace(/[ ]{2,}/g, " ").trim(), sentence: "", reviewId: "" };
}

export async function completePastFinals({ draft, methodologyNote, begun, sources, callModel, redraft, transactionDate, houseStyle, investment, priorDraft, instruction, wordLimit }) {
  if (!houseStyle) console.error("[past-finals] house style was not passed");
  if (!begun || begun.error) return null;
  const dropped = Array.isArray(begun.dropped) ? begun.dropped : [];
  const usable = Array.isArray(begun.usable) ? begun.usable : [];
  const usage = usageFrom(dropped.map((row) => ({ ...row, used: false })), [], { houseStyle });
  const sourcesText = sourceTextOf(sources);
  const movementOnly = resolveStyleChoices(houseStyle || {}).resultingValues === "movement";
  if (typeof callModel !== "function") {
    console.error("[past-finals] sense check had no model");
    return reportOf(begun, {
      draft,
      methodologyNote: styleFeatureCopy(methodologyNote, houseStyle),
      usage,
      leaks: [],
      senseLine: "",
      redrafted: false,
      checks: [],
      senseRecorded: [],
    });
  }
  let current = typeof draft === "string" ? draft : "";
  let reading = await readSense(callModel, {
    draft: current,
    sourcesText,
    finals: usable,
    movementOnly,
    instruction,
    wordLimit,
    investment,
  });
  const recorded = [];
  let checks = excuseMovementOmissions(
    withoutCarryOverFailures(
      carryFailures(combineCheckFailures(reading.raw, { movementOnly, draft: current }), reading.carried),
      usable,
      sourcesText,
      investment,
    ),
    { movementOnly, sourcesText, draft: current },
  );
  if (!checks.length && !reading.pass && reading.named) {
    checks = [{ code: "unsupported_assertion", which: reading.named }];
  }
  let redrafted = false;
  if (checks.length) {
    const next = await redraft({
      draft: current,
      reasons: reading.reasons,
      lookAt: reading.named,
      block: begun.block,
      sources,
      failures: checks,
      instruction,
    });
    if (typeof next === "string" && next.trim()) {
      current = next.trim();
      redrafted = true;
      reading = { ...reading, pass: true, lookAt: "", named: "" };
    } else {
      console.error("[past-finals] redraft was empty");
    }
  } else if (!reading.pass && !reading.named) {
    recorded.push(...reading.reasons);
    console.error("[past-finals] sense check named nothing", reading.reasons);
  }
  let senseLine = "";
  if (!reading.pass && reading.named) senseLine = reading.named;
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
  const section = usable.length
    ? composeMethodologySection({ prose: reading.methodologySection, usable, carried })
    : { text: "", fallback: false };
  const claimed = noteOnlyAboutDraft(
    withoutFalseSourceClaim(methodologyNote, leaks.length > 0 || descriptions.length > 0 || Boolean(senseLine)),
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
  usage.push(...usageFrom(usable, reading.finals, { houseStyle, carriedMarks: descriptions }));
  return reportOf(begun, {
    draft: current,
    methodologyNote: note,
    usage,
    leaks: [...descriptions, ...styledLeaks],
    senseLine: styleFeatureCopy(senseLine, houseStyle),
    redrafted,
    checks,
    evidence: {
      facts: Array.isArray(reading.raw?.facts) ? reading.raw.facts : [],
      sentences: Array.isArray(reading.raw?.sentences) ? reading.raw.sentences : [],
      repeats: Array.isArray(reading.raw?.repeats) ? reading.raw.repeats : [],
      resultingAmounts: Array.isArray(reading.raw?.resultingAmounts) ? reading.raw.resultingAmounts : [],
    },
    senseRecorded: recorded,
    methodologyFallback: section.fallback,
  });
}

function reportOf(begun, result) {
  const selected = Array.isArray(begun?.selected) ? begun.selected : [];
  const asked = begun?.choice?.mode;
  const mode = asked === "none"
    ? "none"
    : asked === "chosen"
      ? "chosen"
      : (selected.length ? "chosen" : "default");
  const reviewIds = selected.map((row) => row.reviewId);
  return {
    draft: result.draft,
    methodologyNote: result.methodologyNote,
    redrafted: result.redrafted === true,
    pastFinals: {
      mode,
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

export { appendPastFinalBlock };
