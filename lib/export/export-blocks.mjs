/**
 * The words both export renderers paint, in order.
 * The renderers do not choose verdicts, reasons, counts, or excerpts.
 */
import {
  cutLineEllipsis,
  isCompleteCutLine,
  lineRefLabel,
  nextLineContinuesSentence,
  passageWithLineRef,
  stripTrailingLineRef,
} from "./passage-cut.mjs";
import { filterRelevantPassages } from "../qc/relevant-passages.mjs";
import { sourceLetterFromNumber } from "./source-letter.mjs";

const FORBIDDEN = [
  /evidence concern/i,
  /note_withheld/,
  /primaryExcerpt/,
  /Nothing raised \(high/i,
  /Editorial note: No editorial/i,
];

export const HOW_TO_READ_TITLE = "How to read this review";
export const HOW_TO_READ_LABELS = [
  "Conflicts with the source: a figure, date or claim differs from what the source says.",
  "Goes beyond the source: the draft adds a claim the source does not make.",
  "Needs a look: the check could not settle the point from the source alone.",
  "Nothing raised: the sentence sits with the source.",
  "Craft notes or cautions: house style or wording points for the writer.",
  "Consistency: two lines in the draft state the same fact two ways that cannot both be true.",
  "Mixed message: two lines give opposite judgements on the same thing over the same period.",
];
export const HOW_TO_READ_LINE_NOTE = "Line numbers refer to the source text as Content Engine read it.";
export const CARRIED_HOW_TO_READ = "Carried over from a final text: the wording is from a final text, and today's sources do not mention it.";

export function cardShowsCarriedOver(card) {
  const date = typeof card?.carriedFromFinal?.date === "string" ? card.carriedFromFinal.date.trim() : "";
  if (date) return true;
  const label = [card?.sentenceLabel, card?.label, card?.evidenceLabel, card?.heading]
    .filter((part) => typeof part === "string")
    .join(" ");
  return /Carried over from your final text of .+ not in today's sources/.test(label);
}

/** The how-to-read list gains the carried line only when a card has that face. */
export function howToReadLabels(labels, cards) {
  const base = Array.isArray(labels) ? labels.filter((row) => row && row !== CARRIED_HOW_TO_READ) : [];
  const has = (Array.isArray(cards) ? cards : []).some(cardShowsCarriedOver);
  if (!has) return base;
  const next = base.slice();
  const at = next.findIndex((row) => String(row).startsWith("Goes beyond the source"));
  next.splice(at >= 0 ? at + 1 : next.length, 0, CARRIED_HOW_TO_READ);
  return next;
}

function must(value, message) {
  if (typeof value !== "string" || !value.trim()) throw new Error(message);
  return value.trim();
}

function present(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function sourceDetail(block) {
  const parts = [block?.publication, block?.fileType].map((part) => present(part)).filter(Boolean);
  return parts.length ? parts.join(" · ") : "";
}

export function sourceStatusLine(block) {
  const name = present(block?.name);
  const badge = block?.number != null && String(block.number).trim() !== ""
    ? `${String(block.number).trim()}. `
    : "";
  const titled = `${badge}${name}`.trim();
  const status = sourceDetail(block);
  if (!titled) return status;
  return status ? `${titled} · ${status}` : titled;
}

export function sourceDisplayName(source) {
  for (const key of ["name", "label", "fileName", "filename", "sourceName", "title"]) {
    const value = present(source?.[key]);
    if (value) return value;
  }
  return "";
}

/** Subject-derived title, e.g. "PPET half-year commentary: review". Falls back to text type. */
export function exportTitleName({ subject, textName, textType } = {}) {
  const label = present(subject) || present(textName) || present(textType);
  if (!label) return "";
  if (/:\s*review$/i.test(label)) return label;
  if (/\breview$/i.test(label)) return label.replace(/\s+review$/i, ": review");
  return `${label}: review`;
}

/** B604: same colour as the screen badge when the caller sends no tone. */
function readinessTone(verdict) {
  const label = String(verdict || "").replace(/^Assessment:\s*/i, "").trim();
  if (label === "Needs significant work") return "red";
  if (label === "Ready") return "green";
  return "amber";
}

function titleLines(title) {
  const sourceNames = Array.isArray(title.sourceNames)
    ? title.sourceNames.map((name) => present(name)).filter(Boolean)
    : [];
  const lines = [];
  const name = present(title.name);
  if (name) lines.push({ kind: "title", text: name });
  const finalLine = present(title.finalLine);
  if (finalLine) lines.push({ kind: "titleLine", text: finalLine });
  const meta = present(title.metaLine) || [present(title.detail), present(title.reviewed)].filter(Boolean).join(" · ");
  if (meta) lines.push({ kind: "titleLine", text: meta });
  const changesLine = present(title.changesSinceReviewLine);
  if (changesLine) lines.push({ kind: "titleLine", text: changesLine });
  // B602 F6 / F24: reviewed-version banner and transaction status.
  const reviewedBanner = present(title.reviewedBanner);
  if (reviewedBanner) lines.push({ kind: "titleLine", text: reviewedBanner });
  const dealStatus = present(title.dealStatus) || present(title.transactionStatus);
  if (dealStatus && dealStatus !== "As the source states") {
    lines.push({ kind: "titleLine", text: `Transaction status: ${dealStatus} (set by you)` });
  }
  const writingFor = present(title.writingFor);
  if (writingFor) lines.push({ kind: "titleLine", text: writingFor });
  // B602 F24: coloured Assessment pill (tone mirrors the screen).
  const verdict = present(title.verdict) || present(title.readiness);
  const tone = present(title.assessmentTone) || present(title.tone) || "";
  if (verdict) {
    lines.push({
      kind: "assessmentPill",
      text: verdict.startsWith("Assessment") ? verdict : `Assessment: ${verdict}`,
      tone: tone === "red" || tone === "amber" || tone === "green" || tone === "grey" ? tone : readinessTone(verdict),
    });
  }
  if (sourceNames.length) lines.push({ kind: "titleSources", names: sourceNames });
  return lines;
}

/** Summary box rows: house style appears once. */
export function summaryRows(summary) {
  const pack = summary && typeof summary === "object" ? summary : {};
  const counts = Array.isArray(pack.counts) ? pack.counts.map((row) => present(row)).filter(Boolean) : [];
  const sourceDates = Array.isArray(pack.sourceDates)
    ? pack.sourceDates.map((row) => present(row)).filter(Boolean)
    : [];
  const house = present(pack.houseStyle);
  const governing = Array.isArray(pack.governingChoices)
    ? pack.governingChoices.map((row) => present(row)).filter(Boolean)
    : [];
  const rows = [
    ...governing,
    present(pack.facts),
    ...counts,
    ...sourceDates,
  ].filter(Boolean);
  if (house && !rows.some((row) => /house style/i.test(row))) rows.push(house);
  const editorial = present(pack.editorial);
  if (editorial) rows.push(editorial);
  return rows;
}

function proposedChangeText(card) {
  if (typeof card?.proposedChange === "string") return card.proposedChange.trim();
  const state = typeof card?.proposedChange?.state === "string" ? card.proposedChange.state.trim() : "";
  if (state === "checked") return "";
  if (state === "accepted" || state === "modified") {
    const before = typeof card?.proposedChange?.before === "string" ? card.proposedChange.before.trim() : "";
    const after = typeof card?.proposedChange?.after === "string" ? card.proposedChange.after.trim() : "";
    const text = typeof card?.proposedChange?.text === "string" ? card.proposedChange.text.trim() : "";
    if (before && after) return `${before}\n${after}`;
    return text || after || before;
  }
  if (typeof card?.proposedChange?.text === "string") return card.proposedChange.text.trim();
  return "";
}

function pairRowText(row) {
  if (typeof row === "string") return row.trim();
  const screen = typeof row?.screenText === "string" ? row.screenText.trim() : "";
  if (screen) return screen;
  return typeof row?.text === "string" ? row.text.trim() : "";
}

function pairWasSegments(text) {
  const body = typeof text === "string" ? text : "";
  const parts = [];
  const pattern = /~~([\s\S]*?)~~/g;
  let last = 0;
  let match = pattern.exec(body);
  while (match) {
    if (match.index > last) parts.push({ text: body.slice(last, match.index), struck: false });
    parts.push({ text: match[1], struck: true });
    last = match.index + match[0].length;
    match = pattern.exec(body);
  }
  if (last < body.length) parts.push({ text: body.slice(last), struck: false });
  return parts.filter((part) => part.text);
}

function pairRowSpans(row, text) {
  if (Array.isArray(row?.spans) && row.spans.length) {
    return row.spans.map((span) => ({
      text: typeof span?.text === "string" ? span.text : "",
      struck: span?.struck === true,
    })).filter((span) => span.text);
  }
  return pairWasSegments(text);
}

function pairRowsOf(card, kind) {
  const rowsKey = kind === "mixed" ? "mixedRows" : "consistencyRows";
  const linesKey = kind === "mixed" ? "mixedLines" : "consistencyLines";
  if (Array.isArray(card?.[rowsKey]) && card[rowsKey].length) {
    return card[rowsKey].map((row) => {
      const text = pairRowText(row);
      return {
        text,
        spans: pairRowSpans(row, text),
        tick: row?.tick === true || row?.status === "resolved",
        status: typeof row?.status === "string" ? row.status : "open",
      };
    }).filter((row) => row.text);
  }
  if (Array.isArray(card?.[linesKey])) {
    return card[linesKey].map((text) => ({
      text: typeof text === "string" ? text.trim() : "",
      tick: false,
      status: "open",
    })).filter((row) => row.text);
  }
  return [];
}

function pairGroupLabel(kind, rows) {
  if (!rows.length) return "";
  const openCount = rows.filter((row) => row.status !== "resolved" && row.status !== "stale").length;
  const allResolved = openCount < 1 && rows.every((row) => row.status === "resolved" || row.tick === true);
  if (kind === "mixed") {
    const label = rows.length === 1 || openCount <= 1 ? "Mixed message" : "Mixed messages";
    return `${label}: ${allResolved ? "Resolved" : String(openCount || rows.length)}`;
  }
  return `Inconsistencies: ${allResolved ? "Resolved" : String(openCount || rows.filter((row) => row.status !== "resolved").length)}`;
}

function noteRowsOf(card) {
  const packed = [];
  for (const key of ["wordingRows", "editorialRows", "cautionRows"]) {
    for (const row of Array.isArray(card?.[key]) ? card[key] : []) {
      const text = typeof row?.text === "string" ? row.text.trim() : "";
      if (!text) continue;
      const extra = typeof row?.statusCopy === "string" ? row.statusCopy.trim() : "";
      packed.push({
        text: extra ? `${text} ${extra}` : text,
        tick: row?.tick === true || row?.status === "resolved",
        status: typeof row?.status === "string" ? row.status : "open",
      });
    }
  }
  if (packed.length) return packed;
  return (Array.isArray(card?.concerns) ? card.concerns : []).map((concern) => ({
    text: typeof concern?.text === "string" ? concern.text.trim() : "",
    tick: false,
    suggestion: typeof concern?.suggestion === "string" ? concern.suggestion.trim() : "",
  })).filter((row) => row.text);
}

function cardNumber(card) {
  const numbered = present(card?.number) || present(card?.sNumber);
  if (numbered) return numbered;
  const heading = present(card?.heading);
  const match = heading.match(/^(S\d+)\b/);
  return match ? match[1] : heading;
}

function cardStatus(card) {
  const labelled = present(card?.label) || present(card?.evidenceStatus);
  if (labelled) return labelled;
  const heading = present(card?.heading);
  const parts = heading.split(" · ");
  return parts.length > 1 ? parts.slice(1).join(" · ") : "";
}

function pairStillOpen(row) {
  const status = typeof row?.status === "string" ? row.status : "open";
  return status !== "resolved" && status !== "stale";
}

function cardEdgeTone(card) {
  const tone = card?.tone;
  if (tone === "red" || tone === "amber" || tone === "grey" || tone === "green") return tone;
  const pairs = [...pairRowsOf(card, "fact"), ...pairRowsOf(card, "mixed")].filter(pairStillOpen).length;
  const notes = noteRowsOf(card).filter((row) => row.status !== "stale").length;
  if ((pairs || notes) && tone !== "red" && tone !== "amber") return "grey";
  return tone === "none" || !tone ? "green" : "green";
}

function passageLetter(passage) {
  if (typeof passage?.sourceLetter === "string" && passage.sourceLetter.trim()) return passage.sourceLetter.trim();
  if (Number.isInteger(passage?.sourceNumber) && passage.sourceNumber > 0) return sourceLetterFromNumber(passage.sourceNumber);
  return null;
}

function cleanedPassage(original) {
  const cleaned = cleanPassageText(original);
  if (cleaned !== String(original || "").trim()) {
    console.warn("[export] cleaned table or bullet characters from a source passage");
  }
  return cutLineEllipsis(stripTrailingLineRef(cleaned).replace(/\s*\bAlso in the source \(line [^)]+\):\s*[\s\S]*$/i, "").trim());
}

function cardPassages(card, sentence, skipFilter = false) {
  const raw = Array.isArray(card?.passages) && card.passages.length
    ? card.passages
    : (Array.isArray(card?.sourcePassages) ? card.sourcePassages.map((piece) => ({
      text: piece?.text || piece?.passage || "",
      sourceLetter: piece?.sourceLetter,
      sourceNumber: piece?.sourceNumber,
      strike: piece?.strike,
      notGoverning: piece?.notGoverning,
    })) : []);
  // B606 C4: drop heading-only / unrelated lines. If the screen already chose
  // the passages and the filter would drop every one, keep the screen list.
  const filtered = skipFilter ? raw : filterRelevantPassages(raw, sentence);
  const list = filtered.length
    ? filtered
    : raw.filter((piece) => typeof (piece?.text || piece?.passage) === "string" && String(piece.text || piece.passage).trim());
  const out = [];
  for (const passage of list) {
    const original = must(passage?.text || passage?.passage, "export: a source passage is missing");
    const text = cleanedPassage(original);
    if (!text) continue;
    scan(text);
    out.push({
      text,
      number: passageLetter(passage),
      strike: typeof passage?.strike === "string" ? passage.strike : "",
      notGoverning: passage?.notGoverning === true,
    });
  }
  return out;
}

/**
 * B591. A passage piece from a table row shows its cells with clear spacing, and printed
 * bullets are removed. Formatting never stops the export.
 */
export function cleanPassageText(text) {
  const lines = String(text || "").split(/\r?\n/);
  const cleaned = lines.map((line) => {
    let out = line.replace(/^\s*[\u00b7\u2022]\s*/, "");
    out = out.replace(/\s+[\u00b7\u2022]\s+/g, " ");
    if (out.includes("|")) {
      out = out
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join("   ");
    }
    return out.trim();
  });
  return cleaned.filter((line, i) => line || i === 0).join("\n").trim();
}

function scan(text) {
  const body = String(text || "");
  for (const pattern of FORBIDDEN) {
    if (pattern.test(body)) throw new Error(`export: an internal phrase is in the document (${pattern})`);
  }
}

function cardList(document, include) {
  if (Array.isArray(document.cards)) {
    const list = document.cards;
    if (include.attentionOnly) return list.filter((card) => card?.attention === true || card?.tone === "red" || card?.tone === "amber");
    return list;
  }
  const needs = Array.isArray(document.needsAttention) ? document.needsAttention : [];
  const quiet = Array.isArray(document.nothingRaised) ? document.nothingRaised : [];
  if (include.attentionOnly) return needs;
  return [...needs, ...quiet];
}

function cardBlocks(blocks, card, compact) {
  const sentence = must(card?.sentence || card?.statement, "export: a card sentence is missing");
  const reason = must(card?.reason, "export: a card reason is missing");
  const number = cardNumber(card);
  if (!number) throw new Error("export: a card heading is missing");
  const status = cardStatus(card);
  scan(number);
  scan(sentence);
  scan(reason);
  if (status) scan(status);
  const confirmed = typeof card.statusConfirmedLine === "string" ? card.statusConfirmedLine.trim() : "";
  if (confirmed) scan(confirmed);
  const passageGroups = Array.isArray(card.passageGroups) && card.passageGroups.length
    ? card.passageGroups.map((group) => {
      const heading = must(group?.heading, "export: a passage group heading is missing");
      scan(heading);
      const grouped = cardPassages({ passages: group.passages }, sentence, group.role !== "support");
      return { role: group.role || "", heading, passages: grouped };
    }).filter((group) => group.passages.length)
    : [];
  const supportGroup = passageGroups.find((group) => group.role === "support");
  const passages = passageGroups.length
    ? (supportGroup ? supportGroup.passages : [])
    : cardPassages(card, sentence);
  let also = null;
  if (!passageGroups.length && card.also && card.also.text) {
    const heading = must(card.also.heading, "export: an extra passage heading is missing");
    scan(heading);
    const alsoText = cleanedPassage(card.also.text);
    scan(alsoText);
    also = {
      heading,
      text: alsoText,
      number: passageLetter(card.also),
    };
  } else if (passageGroups.length) {
    const extra = passageGroups.find((group) => group.role !== "support");
    const first = extra?.passages?.[0];
    if (first) {
      also = {
        heading: extra.heading,
        text: first.text,
        number: first.number,
      };
    }
  }
  const proposed = proposedChangeText(card);
  if (proposed) scan(proposed);
  const consistency = pairRowsOf(card, "fact");
  const mixed = pairRowsOf(card, "mixed");
  for (const row of [...consistency, ...mixed]) scan(row.text);
  const notes = noteRowsOf(card);
  for (const note of notes) {
    scan(note.text);
    if (note.suggestion) scan(note.suggestion);
  }
  const cleanLine = typeof card.cleanLine === "string" ? card.cleanLine.trim() : "";
  if (cleanLine) scan(cleanLine);
  blocks.push({
    kind: "card",
    tone: cardEdgeTone(card),
    compact: compact === true,
    number,
    statement: sentence,
    evidenceStatus: status,
    reason,
    statusConfirmedLine: confirmed,
    passages,
    also,
    passageGroups,
    proposedChange: proposed,
    consistency: {
      label: pairGroupLabel("fact", consistency),
      rows: consistency,
    },
    mixed: {
      label: pairGroupLabel("mixed", mixed),
      rows: mixed,
    },
    notes,
    cleanLine,
  });
}

function howToReadCards(document) {
  return [
    ...(Array.isArray(document?.cards) ? document.cards : []),
    ...(Array.isArray(document?.needsAttention) ? document.needsAttention : []),
    ...(Array.isArray(document?.nothingRaised) ? document.nothingRaised : []),
    ...(Array.isArray(document?.sentenceReview) ? document.sentenceReview : []),
  ];
}

function howToReadBlock(document) {
  const pack = document.howToRead && typeof document.howToRead === "object" ? document.howToRead : {};
  const supplied = Array.isArray(pack.labels) && pack.labels.length
    ? pack.labels.map((row) => present(row)).filter(Boolean)
    : HOW_TO_READ_LABELS.slice();
  const labels = howToReadLabels(supplied, howToReadCards(document));
  const disclaimer = present(pack.disclaimer) || present(document.disclaimer);
  if (!disclaimer) throw new Error("export: the disclaimer is missing");
  for (const label of labels) scan(label);
  scan(disclaimer);
  return {
    kind: "howToRead",
    title: present(pack.title) || HOW_TO_READ_TITLE,
    labels,
    lineNote: "",
    disclaimer,
  };
}

/**
 * B592 order: header (title), Draft, Sources, Assessment, Reviewer's note, Sentence review,
 * then How to read this review.
 */
export function exportBlocks(document, sections = {}) {
  if (!document || typeof document !== "object") throw new Error("export: the document is missing");
  const title = document.title;
  if (!title || typeof title !== "object") throw new Error("export: the title block is missing");
  const lines = titleLines(title);
  for (const line of lines) {
    if (line.text) scan(line.text);
    for (const name of line.names || []) scan(name);
  }
  const blocks = lines;
  const include = sections && typeof sections === "object" ? sections : {};

  if (include.draft) {
    const sentences = Array.isArray(document.draft) ? document.draft : null;
    if (!sentences) throw new Error("export: the draft is missing");
    blocks.push({ kind: "heading", text: "Draft" });
    if (!sentences.length) throw new Error("export: the draft has no sentences");
    const fullDraft = typeof document.fullDraft === "string"
      ? document.fullDraft
      : sentences.map((row) => String(row?.text || "")).join("");
    blocks.push({ kind: "draft", sentences, fullDraft });
  }

  if (include.sources) {
    const sources = Array.isArray(document.sources) ? document.sources : [];
    const named = sources
      .map((source) => ({
        name: sourceDisplayName(source),
        publication: present(source?.publication),
        fileType: present(source?.fileType),
        description: present(source?.description),
        // B602 F45: model-written summary under the source name.
        summary: present(source?.summary),
        number: (() => {
          if (typeof source?.letter === "string" && source.letter.trim()) return source.letter.trim();
          const n = source?.number ?? source?.index ?? null;
          if (typeof n === "string" && n.trim() && !/^\d+$/.test(n.trim())) return n.trim();
          if (Number.isInteger(Number(n)) && Number(n) > 0) return sourceLetterFromNumber(Number(n));
          return null;
        })(),
      }))
      .filter((source) => source.name);
    if (named.length) {
      blocks.push({ kind: "heading", text: "Sources" });
      for (const source of named) {
        blocks.push({
          kind: "source",
          name: source.name,
          publication: source.publication,
          fileType: source.fileType,
          description: source.description,
          summary: source.summary,
          number: source.number,
        });
      }
    }
  }

  if (include.reviewSummary) {
    const summary = document.summary;
    if (!summary || typeof summary !== "object") throw new Error("export: the review summary is missing");
    blocks.push({ kind: "heading", text: "Assessment" });
    const rows = summaryRows(summary);
    blocks.push({ kind: "summary", summary, rows });
    scan(must(summary.readiness, "export: the assessment label is missing"));
    for (const line of rows) scan(line);
  }

  if (include.note) {
    const note = typeof document.reviewerNote === "string" ? document.reviewerNote.trim() : "";
    if (!note) throw new Error("export: the reviewer's note is missing");
    scan(note);
    blocks.push({ kind: "heading", text: "Reviewer's note" });
    blocks.push({ kind: "body", text: note });
  }

  if (include.cards) {
    const cards = cardList(document, include);
    if (!Array.isArray(document.cards) && !Array.isArray(document.needsAttention) && !Array.isArray(document.nothingRaised)) {
      throw new Error("export: the cards are missing");
    }
    if (!Array.isArray(document.cards) && (!Array.isArray(document.needsAttention) || !Array.isArray(document.nothingRaised))) {
      throw new Error("export: the cards are missing");
    }
    blocks.push({ kind: "heading", text: "Sentence review" });
    for (const card of cards) {
      // B602 F24: blank line between statements.
      blocks.push({ kind: "spacer", size: 1 });
      const compact = !(card?.attention === true || card?.tone === "red" || card?.tone === "amber");
      cardBlocks(blocks, card, compact);
    }
    // B604: sentences the backend kept as the writer's own view.
    for (const view of Array.isArray(document.views) ? document.views : []) {
      const text = typeof view?.text === "string" ? view.text.trim() : "";
      if (!text) continue;
      const line = typeof view?.line === "string" && view.line.trim()
        ? view.line.trim()
        : "A view, not checked against the sources.";
      scan(text);
      scan(line);
      blocks.push({ kind: "spacer", size: 1 });
      blocks.push({
        kind: "card",
        tone: "grey",
        compact: true,
        number: "A view",
        statement: text,
        evidenceStatus: "",
        reason: line,
        statusConfirmedLine: "",
        passages: [],
        also: null,
        proposedChange: "",
        consistency: { label: "", rows: [] },
        mixed: { label: "", rows: [] },
        notes: [],
        cleanLine: "",
      });
    }
    blocks.push({ kind: "spacer", size: 1 });
  }

  blocks.push(howToReadBlock(document));
  const properties = document.properties && typeof document.properties === "object" ? document.properties : {};
  for (const value of [properties.title, properties.subject, properties.author, properties.keywords, properties.creator, document.header]) {
    if (present(value)) scan(value);
  }
  return blocks;
}

export function exportLines(document, sections) {
  const lines = [];
  for (const block of exportBlocks(document, sections)) {
    if (block.kind === "summary") {
      for (const row of (Array.isArray(block.rows) ? block.rows : summaryRows(block.summary))) {
        lines.push(row);
      }
      continue;
    }
    if (block.kind === "draft") {
      for (const sentence of block.sentences) {
        lines.push(sentence.text);
        if (sentence.marker) lines.push(sentence.marker);
      }
      continue;
    }
    if (block.kind === "passage" || block.kind === "also") {
      if (block.kind === "also") {
        const badge = block.number != null && String(block.number).trim() !== "" ? `[${block.number}] ` : "";
        lines.push(`${block.heading} ${badge}${block.inline || block.text}`);
      } else {
        lines.push(block.inline || block.text);
      }
      continue;
    }
    if (block.kind === "concern") {
      lines.push(block.label);
      lines.push(block.text);
      if (block.suggestion) lines.push(block.suggestion);
      continue;
    }
    if (block.kind === "titleSources") {
      lines.push(`Sources reviewed: ${block.names.join(", ")}`);
      continue;
    }
    if (block.kind === "card") {
      if (block.number) lines.push(block.number);
      if (block.statement) lines.push(block.statement);
      if (block.evidenceStatus) {
        lines.push("Evidence");
        lines.push(block.evidenceStatus);
      }
      if (block.reason) lines.push(block.reason);
      if (block.statusConfirmedLine) lines.push(block.statusConfirmedLine);
      if (Array.isArray(block.passageGroups) && block.passageGroups.length) {
        for (const group of block.passageGroups) {
          if (group.role === "support") {
            lines.push("Source");
            for (const passage of group.passages) {
              const badge = passage.number != null && String(passage.number).trim() !== "" ? `[${passage.number}] ` : "";
              lines.push(`${badge}${passage.text}`);
            }
          } else {
            for (const passage of group.passages) {
              const badge = passage.number != null && String(passage.number).trim() !== "" ? `[${passage.number}] ` : "";
              lines.push(`${group.heading} ${badge}${passage.text}`);
            }
          }
        }
      } else {
        if (Array.isArray(block.passages) && block.passages.length) {
          lines.push("Source");
          for (const passage of block.passages) {
            const badge = passage.number != null && String(passage.number).trim() !== "" ? `[${passage.number}] ` : "";
            lines.push(`${badge}${passage.text}`);
          }
        }
        if (block.also?.text) {
          const badge = block.also.number != null && String(block.also.number).trim() !== "" ? `[${block.also.number}] ` : "";
          lines.push(`${block.also.heading} ${badge}${block.also.text}`);
        }
      }
      if (block.proposedChange) {
        lines.push("Proposed change");
        lines.push(block.proposedChange);
      }
      if (block.consistency?.label) {
        lines.push(block.consistency.label);
        for (const row of block.consistency.rows || []) lines.push(row.text);
      }
      if (block.mixed?.label) {
        lines.push(block.mixed.label);
        for (const row of block.mixed.rows || []) lines.push(row.text);
      }
      for (const note of block.notes || []) {
        lines.push(note.text);
        if (note.suggestion) lines.push(note.suggestion);
      }
      if (block.cleanLine) lines.push(block.cleanLine);
      continue;
    }
    if (block.kind === "source") {
      lines.push(sourceStatusLine(block));
      if (block.description) lines.push(`Description: ${block.description}`);
      continue;
    }
    if (block.kind === "howToRead") {
      lines.push(block.title);
      for (const label of block.labels) lines.push(label);
      if (block.lineNote) lines.push(block.lineNote);
      lines.push(block.disclaimer);
      continue;
    }
    if (block.kind === "cardLabel") {
      lines.push(block.text);
      continue;
    }
    if (block.text) lines.push(block.text);
  }
  return lines;
}

/**
 * How the PDF draft should flow: text and markers stay on one line until an
 * explicit "\n". Used by the renderer and by the paragraph tests.
 *
 * B596: when fullDraft is given, line and paragraph breaks are taken from the
 * characters between (and after) sentence spans in that text, so a "\n\n" that
 * lives between two spans still becomes a paragraph gap.
 */
export function draftFlow(sentences, fullDraft = "") {
  const runs = Array.isArray(sentences) ? sentences : [];
  const events = [];
  const draft = typeof fullDraft === "string" ? fullDraft : "";
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const sentence = runs[i];
    const text = String(sentence?.text || "");
    const marker = String(sentence?.marker || "");
    // Trailing newlines on the span itself.
    const trailing = text.match(/\n+$/);
    let body = trailing ? text.slice(0, -trailing[0].length) : text;
    let breaks = trailing ? trailing[0].length : 0;
    // B609: spaces after the sentence sit after the S-marker, not before it.
    const trailingSpace = body.match(/[ \t]+$/);
    const spaceAfter = trailingSpace ? trailingSpace[0] : "";
    if (trailingSpace) body = body.slice(0, -trailingSpace[0].length);

    if (draft) {
      // Locate using the span including its trailing spaces so fullDraft gaps stay correct.
      const locateBody = spaceAfter ? `${body}${spaceAfter}` : body;
      const at = locateBody ? draft.indexOf(locateBody, cursor) : -1;
      const start = at >= 0 ? at : cursor;
      const end = at >= 0 ? at + locateBody.length : cursor + locateBody.length;
      const next = runs[i + 1];
      const nextText = String(next?.text || "");
      const nextBody = nextText.replace(/\n+$/, "").replace(/[ \t]+$/, "");
      let between = "";
      if (nextBody) {
        const nextAt = draft.indexOf(nextBody, end);
        between = nextAt >= end ? draft.slice(end, nextAt) : draft.slice(end);
      } else {
        between = draft.slice(end);
      }
      const betweenBreaks = (between.match(/\n/g) || []).length;
      if (betweenBreaks > breaks) breaks = betweenBreaks;
      cursor = end + between.length;
      void start;
    }

    const chunks = body.split(/(\n)/);
    for (const chunk of chunks) {
      if (chunk === "\n") {
        events.push({ kind: "break" });
        continue;
      }
      if (chunk) events.push({ kind: "text", text: chunk });
    }
    if (marker) events.push({ kind: "marker", text: marker });
    if (spaceAfter) events.push({ kind: "text", text: spaceAfter });
    for (let b = 0; b < breaks; b += 1) events.push({ kind: "break" });
  }
  return events;
}

/** Rebuild plain draft text from flow events (markers omitted). */
export function draftFlowPlain(events) {
  let out = "";
  for (const event of Array.isArray(events) ? events : []) {
    if (event.kind === "break") out += "\n";
    else if (event.kind === "text") out += event.text;
  }
  return out;
}

export { cutLineEllipsis, lineRefLabel, passageWithLineRef, stripTrailingLineRef, nextLineContinuesSentence, isCompleteCutLine };
