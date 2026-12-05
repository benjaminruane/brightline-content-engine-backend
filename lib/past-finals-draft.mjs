/**
 * B656. Suitability, the sense check, and one redraft.
 * The draft itself stays in api/generate.js and api/rewrite.js.
 * A missing model reading is logged and is not treated as a pass.
 * Judge model is the pinned mini snapshot. It is not a review model.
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
  descriptionLine,
  leakCheck,
  methodologySectionFrom,
  normaliseSense,
  pastFinalGuidance,
  pastFinalsRequested,
  plainPastFinalLine,
  publicFinal,
  readJudgeJson,
  resolveSelection,
  withoutFalseSourceClaim,
} from "./past-finals.mjs";

const JUDGE = STAGE_MODELS["summarize-source"];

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
        "opposite: the news runs the other way. A rise against a decline, ahead of plan against behind, a gain against a loss.",
        "different: a different kind of event, such as an exit against a quarterly update.",
        "because is one plain sentence a writer can read. Call a past final a text, not a source. Sources means today's evidence only. Do not use a dash character.",
        "This is not a review and it does not score anything.",
        '{"finals":[{"reviewId":"","relation":"same","because":""}]}',
      ].join(" "),
    },
    {
      role: "user",
      content: `Today's sources:\n${sourcesText || "(none)"}\n\nPast finals:\n${blocks.join("\n\n")}`,
    },
  ];
}

export function senseMessages({ draft, sourcesText, finals }) {
  const blocks = (Array.isArray(finals) ? finals : []).map((row) => (
    `Id: ${row.reviewId}\nLabel: ${row.label || row.title}\nHow it was allowed to be used: ${row.relation === "opposite" ? "order of topics only" : "structure, tone, and phrasing"}\nText:\n${row.text}`
  ));
  return [
    {
      role: "system",
      content: [
        "Read the new draft beside the past finals that were used and today's sources.",
        "pass is true when the draft suits this situation and does not carry a fact or a factual description of the company, the transaction, or its context that comes from a past final and is not in today's sources.",
        "A difference of size, amount, or date inside the same kind of news is not a reason to fail. Do not fail a draft that suits the situation.",
        "This is not a review. Do not give a verdict word. Do not score the draft. Do not say whether the draft is accurate.",
        "If it does not pass, lookAt is one natural sentence that names the specific thing and which past text it came from. reasons is a short list for a redraft.",
        "If you cannot name a specific thing, pass is true and lookAt is empty.",
        "For each past final, explanation is one natural sentence about how it was used. Call it a text, not a source. Sources means today's evidence only.",
        "borrowed, setAside, and why are short phrases for the methodology note: what was borrowed, what was set aside, and why. Do not mention accuracy.",
        "Do not use a dash character.",
        '{"pass":true,"lookAt":"","reasons":[],"borrowed":"","setAside":"","why":"","finals":[{"reviewId":"","explanation":""}]}',
      ].join(" "),
    },
    {
      role: "user",
      content: `Today's sources:\n${sourcesText || "(none)"}\n\nDraft:\n${draft || "(none)"}\n\nPast finals used:\n${blocks.join("\n\n")}`,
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
    provider: JUDGE.provider,
    model: JUDGE.model,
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

function knownUseLine(row) {
  const because = typeof row?.because === "string" ? row.because.trim() : "";
  if (because) return because;
  if (row?.relation === "opposite") return "The news runs the other way, so the wording was set aside.";
  if (row?.relation === "same") return "The situation is the same kind of news, so the structure and tone were used.";
  return "";
}

function usageFrom(rows, senseFinals) {
  return rows.map((row) => {
    const found = (Array.isArray(senseFinals) ? senseFinals : []).find((item) => item?.reviewId === row.reviewId);
    const explanation = typeof found?.explanation === "string" ? found.explanation.trim() : "";
    const known = knownUseLine(row);
    if (!explanation && row.used !== false && !row.explanation) {
      console.error("[past-finals] suitability explanation was not returned", row.reviewId);
    }
    const written = plainPastFinalLine(explanation || row.explanation || known || "How this past final was used was not returned.");
    return {
      reviewId: row.reviewId,
      title: row.title,
      label: row.label,
      used: row.used === false ? false : found?.use !== "not_used",
      explanation: written,
    };
  });
}

function readSense(callModel, { draft, sourcesText, finals }) {
  return judgeCall(
    callModel,
    senseMessages({ draft, sourcesText, finals }),
    "past-final-sense",
  ).then((raw) => {
    const reading = normaliseSense(raw);
    const phrases = borrowedDescriptions({ draft, finals, sourcesText });
    const named = descriptionLine(phrases[0]) || reading.lookAt;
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
  const seenPhrases = reading.phrases.slice();
  const recorded = [];
  let redrafted = false;
  const opposite = usable.some((row) => row.relation === "opposite");
  const vague = !reading.pass && !reading.named && !reading.phrases.length;
  if (vague && !opposite) {
    recorded.push(...reading.reasons);
    console.error("[past-finals] sense check named nothing", reading.reasons);
    reading = { ...reading, pass: true, lookAt: "", named: "" };
  }
  if (!reading.pass || reading.phrases.length) {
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
      if (reading.phrases.length) seenPhrases.push(...reading.phrases);
    } else {
      console.error("[past-finals] redraft was empty");
    }
  }
  const stillNamed = descriptionLine(reading.phrases[0]) || (!reading.pass ? reading.lookAt : "");
  if ((!reading.pass || reading.phrases.length) && !stillNamed) {
    recorded.push(...reading.reasons);
    console.error("[past-finals] sense check named nothing", reading.reasons);
  }
  const senseLine = stillNamed || "";
  const leaks = leakCheck({ draft: current, finals: usable, sourcesText, transactionDate });
  const section = methodologySectionFrom({
    prose: reading.methodologySection,
    borrowed: reading.borrowed,
    setAside: reading.setAside || (seenPhrases[0] ? `the description "${seenPhrases[0].phrase}"` : ""),
    why: reading.why,
    usable,
  });
  const claimed = withoutFalseSourceClaim(methodologyNote, leaks.length > 0 || reading.phrases.length > 0);
  const note = section ? attachMethodologySection(claimed, section) : claimed;
  usage.push(...usageFrom(usable, reading.finals));
  return reportOf(begun, {
    draft: current,
    methodologyNote: note,
    usage,
    leaks,
    senseLine,
    redrafted,
    senseRecorded: recorded,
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
    },
  };
}

export { appendPastFinalBlock };
