/**
 * B656. Past finals guide a new draft's structure and tone.
 * Selection, the prompt block, the leak check, and the note section are
 * deterministic. Suitability and the sense check are separate model passes.
 * Callers: api/generate.js, api/rewrite.js, api/past-finals.js.
 */

import { currentFinality } from "./text-status.mjs";
import { parseAsAtDate } from "./text-tags.mjs";
import { getEventTypeLabel } from "./event-type.js";
import { getOutputTypeLabel, normalizeOutputType } from "./output-intent.js";
import { countWords } from "./qc/token-estimate.mjs";

export const PAST_FINAL_WORD_CAP = 1500;
export const METHODOLOGY_SECTION_WORDS = 40;
const SELECT_LIMIT = 2;

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};

const NUMBER_WORD_PATTERN = Object.keys(NUMBER_WORDS).sort((left, right) => right.length - left.length).join("|");
const DATE_PATTERN = "(?:\\d{1,2}\\s+[A-Za-z]+\\s+(?:19|20)\\d{2}|[A-Za-z]+\\s+\\d{1,2},?\\s+(?:19|20)\\d{2}|(?:19|20)\\d{2}-\\d{2}-\\d{2})";
const DATE_RE = new RegExp(DATE_PATTERN, "gi");
const FIGURE_RE = new RegExp(
  `\\b(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|${NUMBER_WORD_PATTERN})(?:\\s*(%|percent|per cent))?(?:\\s+([A-Za-z][A-Za-z-]{2,}))?`,
  "gi",
);
const NOUN_STOP = new Set(["and", "the", "at", "of", "under", "a", "to", "in", "on", "for", "with", "from", "by", "or", "as"]);
// AUTHOR-NAME-BLIND: a name in a past final that is not in today's sources is a leak, and the authoring organisation is one of those names. If the house name is not in today's sources, the writer should see it.
const NAME_RE = /\b([A-Z][a-z]+(?:\s+(?:[A-Z][a-z]+|[IVX]{2,4})){1,5})\b/g;
const NAME_STOP = new Set(["The", "This", "That", "These", "Those", "Final", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]);

export function pastFinalsRequested(body) {
  return Boolean(body) && Object.prototype.hasOwnProperty.call(body, "pastFinals");
}

export function choiceFromBody(body) {
  const raw = body?.pastFinals;
  if (!raw || typeof raw !== "object") return { mode: "default", reviewIds: [] };
  if (raw.mode === "none") return { mode: "none", reviewIds: [] };
  if (raw.mode === "chosen") {
    const reviewIds = (Array.isArray(raw.reviewIds) ? raw.reviewIds : [])
      .map((id) => (typeof id === "string" ? id.trim() : ""))
      .filter(Boolean)
      .slice(0, SELECT_LIMIT);
    return { mode: "chosen", reviewIds };
  }
  return { mode: "default", reviewIds: [] };
}

function sameName(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

function sharesInvestment(row, investments) {
  const wanted = (Array.isArray(investments) ? investments : []).map((name) => String(name || "").trim()).filter(Boolean);
  const have = Array.isArray(row?.investments) ? row.investments : [];
  return wanted.some((name) => have.some((item) => sameName(item, name)));
}

function timeOf(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asAtTime(row) {
  const parsed = parseAsAtDate(row?.asAt);
  if (!parsed) return null;
  return Date.UTC(parsed.year, parsed.month - 1, parsed.day);
}

function byRecent(left, right) {
  const leftAsAt = asAtTime(left);
  const rightAsAt = asAtTime(right);
  if (leftAsAt != null || rightAsAt != null) {
    if (leftAsAt == null) return 1;
    if (rightAsAt == null) return -1;
    if (rightAsAt !== leftAsAt) return rightAsAt - leftAsAt;
  }
  const leftMarked = timeOf(left?.markedAt);
  const rightMarked = timeOf(right?.markedAt);
  if (leftMarked == null && rightMarked == null) return String(left?.reviewId || "").localeCompare(String(right?.reviewId || ""));
  if (leftMarked == null) return 1;
  if (rightMarked == null) return -1;
  if (rightMarked !== leftMarked) return rightMarked - leftMarked;
  return String(left?.reviewId || "").localeCompare(String(right?.reviewId || ""));
}

/**
 * Finals only, never the text itself. Same investment and text type first.
 * If that set is empty, the same text type for any investment. At most two.
 * A red card is not a reason to leave a Final out.
 */
export function selectPastFinals({ candidates, selfId, textType, investments, limit = SELECT_LIMIT } = {}) {
  const rows = (Array.isArray(candidates) ? candidates : []).filter((row) => {
    if (!row || row.final !== true) return false;
    if (selfId && row.reviewId === selfId) return false;
    if (textType && row.textType !== textType) return false;
    return true;
  });
  const shared = rows.filter((row) => sharesInvestment(row, investments));
  const pool = shared.length ? shared : rows;
  return pool.slice().sort(byRecent).slice(0, limit);
}

export function resolveSelection(candidates, choice, { selfId, textType, investments } = {}) {
  const mode = choice?.mode === "none" || choice?.mode === "chosen" ? choice.mode : "default";
  if (mode === "none") return [];
  const finals = (Array.isArray(candidates) ? candidates : []).filter((row) => row?.final === true && row.reviewId !== selfId);
  if (mode === "chosen") {
    const wanted = Array.isArray(choice.reviewIds) ? choice.reviewIds : [];
    const picked = [];
    for (const id of wanted) {
      const row = finals.find((item) => item.reviewId === id);
      if (!row) {
        console.error("[past-finals] chosen text is not a final", id);
        continue;
      }
      picked.push(row);
      if (picked.length >= SELECT_LIMIT) break;
    }
    return picked;
  }
  return selectPastFinals({ candidates: finals, selfId, textType, investments });
}

export function formatMarkedDate(iso, dates) {
  const parsed = timeOf(iso);
  if (parsed == null) return "";
  const date = new Date(parsed);
  const day = date.getUTCDate();
  const month = MONTH_NAMES[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  if (dates === "month_day") return `${month} ${day}, ${year}`;
  return `${day} ${month} ${year}`;
}

export function finalLabel(row, dates) {
  const investment = Array.isArray(row?.investments) ? String(row.investments[0] || "").trim() : "";
  const title = typeof row?.title === "string" && row.title.trim()
    ? row.title.trim()
    : (row?.outputLabel || row?.textTypeLabel || "Past final");
  const when = (typeof row?.asAt === "string" && row.asAt.trim())
    ? row.asAt.trim()
    : formatMarkedDate(row?.markedAt, dates);
  const head = [investment, title].filter(Boolean).join(", ");
  return when ? `${head} (Final, as at ${when})` : `${head} (Final)`;
}

export function followingStyleLine(rows) {
  const parts = (Array.isArray(rows) ? rows : []).map((row) => row?.label).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return `Following the style of: ${parts[0]}.`;
  const last = parts[parts.length - 1];
  return `Following the style of: ${parts.slice(0, -1).join(", ")} and ${last}.`;
}

export function capPastFinalText(text) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (words.length <= PAST_FINAL_WORD_CAP) return { text: words.join(" "), truncated: false };
  console.error("[past-finals] past final truncated", words.length);
  return { text: words.slice(0, PAST_FINAL_WORD_CAP).join(" "), truncated: true };
}

export function appendPastFinalBlock(prompt, block) {
  const base = typeof prompt === "string" ? prompt : "";
  const extra = typeof block === "string" ? block.trim() : "";
  if (!extra) return base;
  return `${base}\n\n${extra}`;
}

export function pastFinalGuidance(rows) {
  const list = Array.isArray(rows) ? rows.filter((row) => row && typeof row.text === "string" && row.text.trim()) : [];
  if (!list.length) return "";
  const lines = list.map((row, index) => {
    const use = row.relation === "opposite"
      ? "Borrow the order of topics only. Do not reuse its wording."
      : "Borrow its structure, the order of topics, its tone, and recurring phrasing.";
    const because = typeof row.because === "string" && row.because.trim() ? ` ${row.because.trim()}` : "";
    return `${index + 1}. ${row.label || row.title || "Past final"}. ${use}${because}\n${row.text.trim()}`;
  });
  return [
    "Past finals (lowest authority):",
    "Follow a past final only where the writer's instructions, the writing rules, the house style, and the structure of this type of text leave room. Where a past final contradicts any of those, drop that habit.",
    "A past final is a reference for structure, order, tone, and recurring phrasing. Every figure, date, name, and event in the new draft must come from today's sources. Do not copy a fact from a past final.",
    ...lines,
  ].join("\n\n");
}

export function applySuitability(selected, judgment) {
  const usable = [];
  const dropped = [];
  const rows = Array.isArray(judgment?.finals) ? judgment.finals : [];
  for (const row of Array.isArray(selected) ? selected : []) {
    const found = rows.find((item) => item?.reviewId === row.reviewId);
    const relation = found?.relation;
    const because = typeof found?.because === "string" ? found.because.trim() : "";
    if (relation !== "same" && relation !== "opposite" && relation !== "different") {
      console.error("[past-finals] suitability was not read", row.reviewId);
      dropped.push({
        ...row,
        used: false,
        explanation: "This past final was not compared with today's sources, so it was not used.",
      });
      continue;
    }
    if (relation === "different") {
      dropped.push({
        ...row,
        used: false,
        explanation: because || "Not used: this past final describes a different kind of event.",
      });
      continue;
    }
    usable.push({ ...row, relation, because });
  }
  return { usable, dropped };
}

export function fitMethodologySection(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  if (words.length <= METHODOLOGY_SECTION_WORDS + 15) return words.join(" ");
  return words.slice(0, METHODOLOGY_SECTION_WORDS).join(" ");
}

export function attachMethodologySection(note, section) {
  const body = typeof note === "string" ? note.trim() : "";
  const extra = fitMethodologySection(section);
  if (!extra) return body;
  return body ? `${body}\n\n${extra}` : extra;
}

export function normaliseSense(raw) {
  const pass = raw?.pass === true;
  const rawLine = typeof raw?.lookAt === "string" ? raw.lookAt.trim() : "";
  const lineWords = rawLine.split(/\s+/).filter(Boolean);
  const lookAt = (/[.!?]$/.test(rawLine) && lineWords.length >= 4) || lineWords.length >= 8
    ? rawLine
    : "";
  const reasons = (Array.isArray(raw?.reasons) ? raw.reasons : [])
    .filter((item) => typeof item === "string" && item.trim())
    .map((item) => item.trim());
  const methodologySection = fitMethodologySection(raw?.methodologySection);
  const finals = Array.isArray(raw?.finals) ? raw.finals : [];
  if (!pass && !lookAt) console.error("[past-finals] sense check gave no line");
  return { pass, lookAt, reasons, methodologySection, finals };
}

function overlaps(start, end, spans) {
  return spans.some((span) => start < span.end && end > span.start);
}

function numberKey(raw, percent) {
  const word = NUMBER_WORDS[String(raw || "").toLowerCase()];
  const digits = word != null ? String(word) : String(raw || "").replace(/,/g, "");
  const value = Number(digits);
  if (!Number.isFinite(value)) return "";
  if (value >= 1900 && value <= 2099 && String(Math.trunc(value)) === digits) return "";
  const num = String(value);
  return percent ? `${num}%` : num;
}

function nounKey(raw) {
  const text = String(raw || "").toLowerCase().replace(/[^a-z-]/g, "").trim();
  if (!text || NOUN_STOP.has(text)) return "";
  return text;
}

export function detailKeysIn(text) {
  const source = typeof text === "string" ? text : "";
  const found = [];
  const dates = [];
  DATE_RE.lastIndex = 0;
  let match = DATE_RE.exec(source);
  while (match) {
    const parsed = parseAsAtDate(match[0]);
    if (parsed) {
      dates.push({ start: match.index, end: match.index + match[0].length });
      found.push({
        key: `date:${parsed.iso}`,
        phrase: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    match = DATE_RE.exec(source);
  }
  FIGURE_RE.lastIndex = 0;
  match = FIGURE_RE.exec(source);
  while (match) {
    const start = match.index;
    const end = start + match[0].length;
    const percent = Boolean(match[2]);
    const keyNumber = numberKey(match[1], percent);
    if (keyNumber && !overlaps(start, end, dates)) {
      const noun = nounKey(match[3]);
      let phrase = match[0].trim();
      let spanEnd = end;
      if (match[3] && !noun) {
        phrase = phrase.slice(0, phrase.length - match[3].length).trim();
        spanEnd = start + phrase.length;
      }
      found.push({ key: `figure:${keyNumber}|${noun}`, phrase, start, end: spanEnd });
    }
    match = FIGURE_RE.exec(source);
  }
  NAME_RE.lastIndex = 0;
  match = NAME_RE.exec(source);
  while (match) {
    const phrase = match[1];
    const words = phrase.split(/\s+/);
    if (words.every((word) => NAME_STOP.has(word))) {
      match = NAME_RE.exec(source);
      continue;
    }
    found.push({
      key: `name:${phrase.toLowerCase()}`,
      phrase,
      start: match.index,
      end: match.index + phrase.length,
    });
    match = NAME_RE.exec(source);
  }
  return found;
}

export function leakCheck({ draft, finals, sourcesText }) {
  const inDraft = detailKeysIn(draft);
  const inSources = new Set(detailKeysIn(sourcesText).map((item) => item.key));
  const fromFinals = new Map();
  for (const row of Array.isArray(finals) ? finals : []) {
    for (const item of detailKeysIn(row?.text)) {
      if (!fromFinals.has(item.key)) fromFinals.set(item.key, row);
    }
  }
  const leaks = [];
  const seen = new Set();
  for (const item of inDraft) {
    if (seen.has(item.key)) continue;
    if (inSources.has(item.key)) continue;
    const row = fromFinals.get(item.key);
    if (!row) continue;
    seen.add(item.key);
    const title = row.title || "past final";
    leaks.push({
      key: item.key,
      phrase: item.phrase,
      start: item.start,
      end: item.end,
      reviewId: row.reviewId || "",
      message: `"${item.phrase}" comes from your ${title} and isn't in today's sources. Check it, or add a source that backs it.`,
    });
  }
  return leaks;
}

export function leaksStillInDraft(draft, leaks) {
  const present = new Set(detailKeysIn(draft).map((item) => item.key));
  return (Array.isArray(leaks) ? leaks : []).filter((item) => item?.key && present.has(item.key)).map((item) => {
    const again = detailKeysIn(draft).find((detail) => detail.key === item.key);
    return again ? { ...item, phrase: again.phrase, start: again.start, end: again.end } : item;
  });
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function finalVersionText(draftText, versions, versionId) {
  const rows = asArray(versions);
  const marked = versionId ? rows.find((row) => row?.id === versionId) : null;
  const markedText = typeof marked?.text === "string" ? marked.text.trim() : "";
  if (markedText) return markedText;
  return typeof draftText === "string" ? draftText : "";
}

export function candidatesFromRows(rows, dates) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const events = asArray(row?.events).map((event) => ({
      id: Number(event?.id) || 0,
      action: event?.action || "",
      createdAt: event?.createdAt || event?.created_at || null,
      versionId: event?.versionId || event?.version_id || "",
      reviewCode: event?.reviewCode || event?.review_code || "",
      redCount: event?.redCount == null && event?.red_count == null ? null : Number(event?.redCount ?? event?.red_count),
    }));
    const finality = currentFinality(events);
    const investments = asArray(row?.investments).map((name) => String(name || "").trim()).filter(Boolean);
    const outputType = normalizeOutputType(row?.outputType || row?.output_type || "");
    const textType = typeof row?.textType === "string" ? row.textType : (row?.text_type || "");
    const text = finalVersionText(row?.draftText ?? row?.draft_text, row?.versions, finality?.versionId);
    const capped = capPastFinalText(text);
    const title = (typeof row?.textName === "string" && row.textName.trim())
      || (typeof row?.text_name === "string" && row.text_name.trim())
      || getOutputTypeLabel(outputType);
    const candidate = {
      reviewId: row?.reviewId || row?.review_id || "",
      final: Boolean(finality),
      textType,
      textTypeLabel: getEventTypeLabel(textType),
      outputType,
      outputLabel: getOutputTypeLabel(outputType),
      investments,
      asAt: typeof row?.asAt === "string" ? row.asAt : (row?.as_at || ""),
      markedAt: finality?.markedAt || null,
      redCount: finality?.redCount == null ? 0 : Number(finality.redCount),
      title,
      text: capped.text,
    };
    candidate.label = finalLabel(candidate, dates);
    return candidate;
  }).filter((row) => row.reviewId);
}

export const PAST_FINAL_READ_SQL = `
select r.review_id,
       r.text_name,
       left(coalesce(r.state->>'draftText', ''), 20000) as draft_text,
       coalesce(r.state->>'scenario', '') as text_type,
       coalesce(r.state->'selectedTypes'->>0, '') as output_type,
       coalesce(r.state->'textTags'->'investments', '[]'::jsonb) as investments,
       coalesce(r.state->'asAt'->>'date', '') as as_at,
       coalesce(r.state->'versions', '[]'::jsonb) as versions,
       coalesce((
         select jsonb_agg(jsonb_build_object(
           'id', e.id,
           'action', e.action,
           'createdAt', e.created_at,
           'versionId', e.version_id,
           'reviewCode', e.review_code,
           'redCount', e.red_count
         ) order by e.id)
           from text_status_events e
          where e.review_id = r.review_id
            and e.account_id = r.account_id
       ), '[]'::jsonb) as events
  from review_state r
 where r.account_id = $1
`.trim();

export function publicFinal(row) {
  return {
    reviewId: row.reviewId,
    title: row.title,
    label: row.label,
    textType: row.textType,
    textTypeLabel: row.textTypeLabel,
    outputLabel: row.outputLabel,
    investments: row.investments,
    asAt: row.asAt || "",
    markedAt: row.markedAt || null,
  };
}

export function readJudgeJson(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(body.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export function countNoteWords(text) {
  return countWords(typeof text === "string" ? text : "");
}
