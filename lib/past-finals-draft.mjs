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
  leakCheck,
  normaliseSense,
  pastFinalGuidance,
  pastFinalsRequested,
  publicFinal,
  readJudgeJson,
  resolveSelection,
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
        "same: the same kind of situation. opposite: the direction has turned, such as a rise against a decline, or ahead of plan against behind. different: a different kind of event, such as an exit against a quarterly update.",
        "because is one plain sentence a writer can read. Do not use a dash character.",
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
        "Judge only whether the draft suits this situation: the tone fits what happened, nothing was borrowed that does not belong, and a writing rule was not broken.",
        "This is not a review. Do not give a verdict word. Do not score the draft.",
        "pass is true only when the draft suits the situation.",
        "If it does not, lookAt is one plain sentence telling the writer what to look at, and reasons is a short list for a redraft.",
        "For each past final, explanation is one natural sentence about how it was used.",
        "Examples of explanation: Q2 described a rise; this quarter shows a decline, so only its layout was used.",
        "Not used: Q2 described an exit, and this text is a quarterly update.",
        "methodologySection is about 40 words. Say what was borrowed, what was set aside, and why. Write it from this reading. Do not claim a check that this reading did not do.",
        "Do not use a dash character.",
        '{"pass":false,"lookAt":"","reasons":[],"finals":[{"reviewId":"","use":"layout","explanation":""}],"methodologySection":""}',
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
        "Every figure, date, name, and event must come from today's sources.",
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

export async function beginPastFinals({ account, body, textType, investments, sources, dates, callModel }) {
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
  if (row?.relation === "opposite") {
    return because ? `${because} Only its layout was used.` : "Only its layout was used.";
  }
  if (row?.relation === "same") {
    return because ? `${because} Its structure, tone, and phrasing were used.` : "Its structure, tone, and phrasing were used.";
  }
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
    const written = explanation || row.explanation || known || "How this past final was used was not returned.";
    return {
      reviewId: row.reviewId,
      title: row.title,
      label: row.label,
      used: row.used === false ? false : found?.use !== "not_used",
      explanation: written,
    };
  });
}

export async function completePastFinals({ draft, methodologyNote, begun, sources, callModel, redraft }) {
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
    });
  }
  const sourcesText = sourceTextOf(sources);
  let current = typeof draft === "string" ? draft : "";
  let reading = normaliseSense(await judgeCall(
    callModel,
    senseMessages({ draft: current, sourcesText, finals: usable }),
    "past-final-sense",
  ));
  let redrafted = false;
  if (!reading.pass) {
    const next = await redraft({
      draft: current,
      reasons: reading.reasons,
      lookAt: reading.lookAt,
      block: begun.block,
      sources,
    });
    if (typeof next === "string" && next.trim()) {
      current = next.trim();
      redrafted = true;
      reading = normaliseSense(await judgeCall(
        callModel,
        senseMessages({ draft: current, sourcesText, finals: usable }),
        "past-final-sense",
      ));
    } else {
      console.error("[past-finals] redraft was empty");
    }
  }
  const senseLine = reading.pass ? "" : (reading.lookAt || "Read this draft against today's sources before you use it.");
  const leaks = leakCheck({ draft: current, finals: usable, sourcesText });
  const note = reading.methodologySection
    ? attachMethodologySection(methodologyNote, reading.methodologySection)
    : methodologyNote;
  usage.push(...usageFrom(usable, reading.finals));
  return reportOf(begun, {
    draft: current,
    methodologyNote: note,
    usage,
    leaks,
    senseLine,
    redrafted,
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
    },
  };
}

export { appendPastFinalBlock };
