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
  applySuitability,
  attachMethodologySection,
  candidatesFromRows,
  choiceFromBody,
  borrowedDescriptions,
  composeMethodologySection,
  leakCheck,
  normaliseSense,
  pastFinalGuidance,
  pastFinalsRequested,
  plainPastFinalLine,
  publicFinal,
  readJudgeJson,
  resolveSelection,
  restoreDraftQuotes,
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
        "explanation is one natural sentence saying how this past text will be used and, where it helps, why. For same, name what was followed, such as structure, tone, or opening. For opposite, say that only the order of topics was used. For different, begin with Not used and say why. Use the past text's own name. Call it a text, a post, or a letter. Never call a past final a source. Sources means today's evidence only.",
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
        "pass is true when the draft suits this situation and carries no fact or factual description from a past text that today's sources do not support.",
        "A factual description says what the company is, what it does, or who it serves. That is a fact even when the same sentence is repeated in more than one past text. It is not house phrasing.",
        "House phrasing is an opening, a close, or a transition, such as agreeing to back a company or being pleased to announce. Structure and tone are also welcome. Never fail the draft for those.",
        "A difference of size, amount, or date inside the same kind of news is not a reason to fail.",
        "Word overlaps are candidates only. Each candidate is a span of the draft. Confirm it when it states what a company is, what it does, or who it serves, and today's sources do not. Ignore it when it is an opening, a close, a transition, or structure.",
        "This is not a review. Do not give a verdict word. Do not score the draft. Do not say whether the draft is accurate or inaccurate.",
        "If it does not pass, lookAt is one complete sentence a writer can read on its own. Name the borrowed fact or description, quote the draft's words exactly as written, say which past text it came from, and say that today's sources do not support it. Keep the draft's case, hyphen, and punctuation inside the quotation marks. Do not start the sentence with the quotation, and do not stop after it. Do not quote a word overlap. reasons is a short list for a redraft.",
        "If you cannot name a specific borrowed fact or description, pass is true and lookAt is empty.",
        "For each past text, explanation is one graceful sentence a writer would recognise, saying how that text was used and, where it helps, why. Use its name. Call it a text, a post, or a letter. Never call a past text a source. Sources means today's evidence only.",
        "methodologySection is about 40 words on the draft itself: what it borrowed, what it set aside, and why. Do not describe your own checking. Do not say that you compared, checked, or allowed anything. Do not mention accuracy.",
        "Write the sentences yourself. Do not leave explanation or methodologySection empty. Do not use an em dash or an en dash. Do not use the word deal.",
        '{"pass":true,"lookAt":"","reasons":[],"methodologySection":"","finals":[{"reviewId":"","explanation":""}]}',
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
        "Every figure, date, name, event, and factual description of the company, the transaction, or its context must come from today's sources. Do not copy a description from a past final.",
        "Where a past final was limited to the order of topics, do not reuse its wording.",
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
  const block = pastFinalGuidance(usable);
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

function usageFrom(rows, senseFinals) {
  return rows.map((row) => {
    const found = (Array.isArray(senseFinals) ? senseFinals : []).find((item) => item?.reviewId === row.reviewId);
    const fromSense = typeof found?.explanation === "string" ? found.explanation.trim() : "";
    const written = plainPastFinalLine(fromSense || row.explanation || "");
    if (!written) console.error("[past-finals] panel line was not returned", row.reviewId);
    return {
      reviewId: row.reviewId,
      title: row.title,
      label: row.label,
      used: row.used === false ? false : found?.use !== "not_used",
      explanation: written || panelFallback(row),
    };
  });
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

export async function completePastFinals({ draft, methodologyNote, begun, sources, callModel, redraft, transactionDate }) {
  if (!begun || begun.error) return null;
  const dropped = Array.isArray(begun.dropped) ? begun.dropped : [];
  const usable = Array.isArray(begun.usable) ? begun.usable : [];
  const usage = usageFrom(dropped.map((row) => ({ ...row, used: false })), []);
  if (!usable.length) {
    return reportOf(begun, {
      draft,
      methodologyNote,
      usage,
      leaks: [],
      senseLine: "",
      redrafted: false,
      senseRecorded: [],
    });
  }
  const sourcesText = sourceTextOf(sources);
  let current = typeof draft === "string" ? draft : "";
  let reading = await readSense(callModel, { draft: current, sourcesText, finals: usable });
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
      reading = await readSense(callModel, { draft: current, sourcesText, finals: usable });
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
  const leaks = leakCheck({ draft: current, finals: usable, sourcesText, transactionDate });
  const section = composeMethodologySection({ prose: reading.methodologySection, usable });
  const claimed = withoutFalseSourceClaim(methodologyNote, leaks.length > 0 || Boolean(senseLine));
  const note = section.text ? attachMethodologySection(claimed, section.text) : claimed;
  usage.push(...usageFrom(usable, reading.finals));
  return reportOf(begun, {
    draft: current,
    methodologyNote: note,
    usage,
    leaks,
    senseLine,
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
