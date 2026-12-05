/**
 * B656b. Suitability, the sense check, and one redraft.
 * The draft itself stays in api/generate.js and api/rewrite.js.
 * The judge is the drafting snapshot. It is not a review model.
 * A missing model reading is logged and is not treated as a pass.
 * Word overlaps are candidates for the judge. They are not a warning.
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
  descriptionMessage,
  fitPanelLine,
  isDescriptionShape,
  leakCheck,
  noteOnlyAboutDraft,
  normaliseSense,
  pastFinalGuidance,
  pastFinalsRequested,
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
        "explanation is one sentence of at most 30 words saying how this past text will be used and, where it helps, why. For same, name what was followed, such as structure, tone, or opening. For opposite, say that only the order of topics was used. For different, begin with Not used and say why. Use the past text's own name. Call it a text, a post, or a letter. Never call a past final a source. Today's evidence is sources. Never write today's texts.",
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

export function senseMessages({ draft, sourcesText, finals, candidates }) {
  const blocks = (Array.isArray(finals) ? finals : []).map((row) => (
    `Id: ${row.reviewId}\nLabel: ${row.label || row.title}\nHow it was allowed to be used: ${row.relation === "opposite" ? "order of topics only" : "structure, tone, and phrasing"}\nText:\n${row.text}`
  ));
  const overlaps = (Array.isArray(candidates) ? candidates : [])
    .filter((row) => row?.phrase)
    .map((row) => `- ${row.phrase} (also in ${row.title || "a past text"})`);
  return [
    {
      role: "system",
      content: [
        "Read the new draft beside the past texts that were used and today's sources. Return JSON only.",
        "A standing description says what the company is or does, who it serves, or where it operates. It is not a figure, a date, an event, a round, a valuation, or a performance claim. Reusing one from a past text in use is allowed when today's sources do not describe the company. Do not fail the draft for that sentence.",
        "descriptions lists each reused or invented standing description. sentence is the draft's exact sentence. reviewId is the past text it came from, or the closest past text in use when the draft paraphrased one. Leave descriptions empty when today's sources already describe the company.",
        "pass is true when the draft suits this situation and carries no figure, date, event, round, valuation, or performance claim from a past text that today's sources do not support.",
        "House phrasing is an opening, a close, or a transition, such as agreeing to back a company or being pleased to announce. Structure and tone are also welcome. Never fail the draft for those.",
        "A difference of size, amount, or date inside the same kind of news is not a reason to fail.",
        "Word overlaps are candidates only. Each candidate is a span of the draft. Confirm it when it states what a company is, what it does, or who it serves, and today's sources do not. Ignore it when it is an opening, a close, a transition, or structure.",
        "This is not a review. Do not give a verdict word. Do not score the draft. Do not say whether the draft is accurate or inaccurate.",
        "If it does not pass, lookAt is one complete sentence a writer can read on its own. Name the borrowed fact, quote the draft's words exactly as written, say which past text it came from, and say that today's sources do not support it. Keep the draft's case, hyphen, and punctuation inside the quotation marks. Do not start the sentence with the quotation, and do not stop after it. Do not quote a word overlap. Do not use lookAt for a standing description. reasons is a short list for a redraft.",
        "If you cannot name a specific borrowed fact, pass is true and lookAt is empty.",
        "For each past text, explanation is one sentence of at most 30 words a writer would recognise, saying how that text was used and, where it helps, why. When its description was carried into the draft, say that the description was reused and is marked for the writer to check. Use its name. Call it a text, a post, or a letter. Never call a past text a source. Today's evidence is sources. Never write today's texts.",
        "methodologySection is about 40 words on the draft itself: what it borrowed, what it set aside, and why. When a description was carried over, say so in that section. Only describe what is in the draft. Do not say a valuation, a multiple, an IRR, a DPI, or an investment amount was rounded or omitted unless that subject is in the draft. Do not write any sentence that says the draft used only today's sources, or that no figure or claim beyond the sources was introduced. That claim is false when a description was carried over. Do not describe your own checking. Do not say that you compared, checked, or allowed anything. Do not mention accuracy.",
        "Write the sentences yourself. Do not leave explanation or methodologySection empty. Do not use an em dash or an en dash. Do not use the word deal.",
        '{"pass":true,"lookAt":"","reasons":[],"descriptions":[{"sentence":"","reviewId":""}],"methodologySection":"","finals":[{"reviewId":"","explanation":""}]}',
      ].join(" "),
    },
    {
      role: "user",
      content: [
        `Today's sources:\n${sourcesText || "(none)"}`,
        `Draft:\n${draft || "(none)"}`,
        `Past texts used:\n${blocks.join("\n\n")}`,
        `Word overlaps, not findings:\n${overlaps.length ? overlaps.join("\n") : "(none)"}`,
      ].join("\n\n"),
    },
  ];
}

export function redraftMessages({ draft, sourcesText, reasons, lookAt, block }) {
  const why = [lookAt, ...(Array.isArray(reasons) ? reasons : [])].filter(Boolean).join(" ");
  return [
    {
      role: "system",
      content: [
        "Redraft once. The writer's instructions, the writing rules, the house style, and the structure of this type of text outrank any past final.",
        "A standing description of the company may stay when today's sources do not give one. Keep its wording. Drop any figure inside it.",
        "Every figure, date, name, event, round, valuation, and performance claim must come from today's sources.",
        "Where a past final was limited to the order of topics, do not reuse its wording, except that standing description.",
        "Return JSON only: {\"draftText\":\"\"}.",
      ].join(" "),
    },
    {
      role: "user",
      content: `Why the previous draft did not suit the situation: ${why || "It borrowed something that does not belong."}\n\n${block || ""}\n\nToday's sources:\n${sourcesText || "(none)"}\n\nPrevious draft:\n${draft}`,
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
  const block = pastFinalGuidance(usable, sourceTextOf(sources));
  return { block, selected, usable, dropped, choice, candidates };
}

function panelFallback(row) {
  const title = row?.title || "past text";
  if (row?.used === false || row?.relation === "different") {
    return `Not used: your ${title} is a different kind of text.`;
  }
  if (row?.relation === "opposite") {
    return `Only the order of topics was taken from your ${title}, because the news runs the other way.`;
  }
  return `Your ${title} told the same kind of story, so its structure and tone were followed.`;
}

function carriedLineFor(row, mark) {
  const company = mark?.company || "the company";
  const title = row?.title || "past text";
  if (row?.relation === "opposite") {
    return `Only the order of topics was taken from your ${title}, and its description of ${company} was reused and is marked for you to check.`;
  }
  return `Your ${title} was followed, and its description of ${company} was reused and is marked for you to check.`;
}

function usageFrom(rows, senseFinals, { houseStyle, carriedMarks } = {}) {
  return rows.map((row) => {
    const found = (Array.isArray(senseFinals) ? senseFinals : []).find((item) => item?.reviewId === row.reviewId);
    const fromSense = typeof found?.explanation === "string" ? found.explanation.trim() : "";
    let written = plainPastFinalLine(fromSense || row.explanation || "");
    const marks = Array.isArray(carriedMarks) ? carriedMarks : [];
    const carried = marks.find((mark) => mark.reviewId === row.reviewId);
    if (carried && !/was reused and is marked|description of/i.test(written)) written = carriedLineFor(row, carried);
    if (!carried && marks.length && /standing description|description of|supplied the description/i.test(written)) {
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

function absorbDescriptionFailure(reading, draft) {
  if (!reading || reading.pass) return reading;
  const reasons = Array.isArray(reading.reasons) ? reading.reasons : [];
  if (reasons.length && reasons.some((reason) => !/description/i.test(reason))) return reading;
  const quoted = [...String(reading.named || "").matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  const hit = quoted.find((item) => isDescriptionShape(item) || isDescriptionShape(sentenceAround(draft, item)));
  if (!hit) return reading;
  const sentence = sentenceAround(draft, hit) || hit;
  console.error("[past-finals] sense check named a standing description, so it is marked instead");
  return {
    ...reading,
    pass: true,
    lookAt: "",
    named: "",
    descriptions: [...(Array.isArray(reading.descriptions) ? reading.descriptions : []), { sentence, reviewId: "" }],
  };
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

function readSense(callModel, { draft, sourcesText, finals }) {
  const phrases = borrowedDescriptions({ draft, finals, sourcesText }).map((row) => {
    const exact = restoreDraftQuotes(`"${row.phrase}"`, draft).replace(/^"|"$/g, "");
    const span = exact && exact !== row.phrase ? exact : row.phrase;
    return { ...row, phrase: sentenceAround(draft, span) };
  });
  return judgeCall(
    callModel,
    senseMessages({ draft, sourcesText, finals, candidates: phrases }),
    "past-final-sense",
  ).then((raw) => {
    const reading = normaliseSense(raw);
    const named = reading.pass ? "" : restoreDraftQuotes(reading.lookAt, draft);
    return { ...reading, phrases, named };
  });
}

export async function completePastFinals({ draft, methodologyNote, begun, sources, callModel, redraft, transactionDate, houseStyle }) {
  if (!houseStyle) console.error("[past-finals] house style was not passed");
  if (!begun || begun.error) return null;
  const dropped = Array.isArray(begun.dropped) ? begun.dropped : [];
  const usable = Array.isArray(begun.usable) ? begun.usable : [];
  const usage = usageFrom(dropped.map((row) => ({ ...row, used: false })), [], { houseStyle });
  if (!usable.length) {
    return reportOf(begun, {
      draft,
      methodologyNote: styleFeatureCopy(methodologyNote, houseStyle),
      usage,
      leaks: [],
      senseLine: "",
      redrafted: false,
      senseRecorded: [],
    });
  }
  const sourcesText = sourceTextOf(sources);
  let current = typeof draft === "string" ? draft : "";
  let reading = absorbDescriptionFailure(await readSense(callModel, { draft: current, sourcesText, finals: usable }), current);
  const recorded = [];
  let redrafted = false;
  if (!reading.pass && !reading.named) {
    recorded.push(...reading.reasons);
    console.error("[past-finals] sense check named nothing", reading.reasons);
    reading = { ...reading, pass: true, lookAt: "", named: "" };
  }
  if (!reading.pass && reading.named) {
    const next = await redraft({
      draft: current,
      reasons: reading.reasons,
      lookAt: reading.named,
      block: begun.block,
      sources,
    });
    if (typeof next === "string" && next.trim()) {
      current = next.trim();
      redrafted = true;
      reading = absorbDescriptionFailure(await readSense(callModel, { draft: current, sourcesText, finals: usable }), current);
    } else {
      console.error("[past-finals] redraft was empty");
    }
  }
  let senseLine = "";
  if (!reading.pass && reading.named) senseLine = reading.named;
  else if (!reading.pass) {
    recorded.push(...reading.reasons);
    console.error("[past-finals] sense check named nothing", reading.reasons);
  }
  const described = applyStandingDescriptions({
    draft: current,
    finals: usable,
    sourcesText,
    judged: reading.descriptions,
  });
  current = described.draft;
  const leaks = leakCheck({ draft: current, finals: usable, sourcesText, transactionDate });
  const descriptions = described.marks.map((mark) => ({
    ...mark,
    message: styleFeatureCopy(descriptionMessage(mark.phrase, mark.title), houseStyle),
  }));
  const carried = descriptions[0] ? { company: descriptions[0].company, reviewId: descriptions[0].reviewId } : null;
  const section = composeMethodologySection({ prose: reading.methodologySection, usable, carried });
  const claimed = noteOnlyAboutDraft(
    withoutFalseSourceClaim(methodologyNote, leaks.length > 0 || descriptions.length > 0 || Boolean(senseLine)),
    current,
  );
  const joined = section.text ? attachMethodologySection(claimed, section.text) : claimed;
  const note = styleFeatureCopy(joined, houseStyle);
  const styledLeaks = leaks.map((row) => ({
    ...row,
    message: styleFeatureCopy(row.message, houseStyle),
  }));
  usage.push(...usageFrom(usable, reading.finals, { houseStyle, carriedMarks: descriptions }));
  return reportOf(begun, {
    draft: current,
    methodologyNote: note,
    usage,
    leaks: [...descriptions, ...styledLeaks],
    senseLine: styleFeatureCopy(senseLine, houseStyle),
    redrafted,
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
      methodologyFallback: result.methodologyFallback === true,
    },
  };
}

export { appendPastFinalBlock };
