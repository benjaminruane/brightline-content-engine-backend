/**
 * B547. A figure confirmed only inside a detected table is not a confident green.
 * B548. A figure the check could not place, which the reader confirms from a
 * table, is the same amber note. A reader conflict in that table is the conflict.
 * A figure absent from the source stays not in the source.
 */
import { lineIsTableRow, stripChartGlyphs } from "../pdf-table-rows.mjs";
import { citedPassageOf } from "./quote-bears.mjs";

export const TABLE_FIGURE_NOTE =
  "This figure was found in a table. Check it is in the right row and column.";

const QUIET = new Set(["nothing_raised", "nothing_to_raise"]);
const EXCERPT_CAP = 400;

function figuresIn(text) {
  const found = String(text || "").match(/\d[\d,'’]*(?:\.\d+)?%?/g) || [];
  return [...new Set(found.map((token) => token.trim()).filter((token) => token.length >= 2 || token.endsWith("%")))];
}

function lineHasFigure(line, figure) {
  if (line.includes(figure)) return true;
  const bare = String(figure || "").replace(/%$/, "");
  return Boolean(bare) && bare !== figure && line.includes(bare);
}

function sourceLines(sourceText) {
  return stripChartGlyphs(sourceText).split(/\n/).map((line) => line.trim()).filter(Boolean);
}

function norm(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function lineCited(passage, line) {
  const quoted = norm(passage);
  const row = norm(line);
  if (!quoted || !row) return false;
  return quoted.includes(row) || row.includes(quoted);
}

function linesInPassage(sourceText, citedPassage) {
  const lines = sourceLines(sourceText);
  if (citedPassage === undefined) return lines;
  if (!String(citedPassage || "").trim()) return [];
  return lines.filter((line) => lineCited(citedPassage, line));
}

/** Every figure in the statement sits on a detected table row. */
export function figureFoundInTable(statement, sourceText, citedPassage) {
  const figures = figuresIn(statement);
  if (!figures.length || typeof sourceText !== "string") return false;
  const lines = linesInPassage(sourceText, citedPassage);
  if (!lines.length) return false;
  return figures.every((figure) => lines.some((line) => lineIsTableRow(line) && lineHasFigure(line, figure)));
}

/** A claimed figure does not appear anywhere in the source. */
export function figureAbsentFromSource(statement, sourceText) {
  const figures = figuresIn(statement);
  if (!figures.length) return false;
  const text = stripChartGlyphs(sourceText);
  return figures.some((figure) => !lineHasFigure(text, figure));
}

/**
 * The reader confirmed a table figure the check could not place, or found a
 * conflict in that table. Null when the figure is absent, or this is not that case.
 */
export function tableFigureVerdict(statement, sourceText, note, citedPassage) {
  if (typeof sourceText !== "string") return null;
  if (citedPassage === undefined || !String(citedPassage || "").trim()) return null;
  if (!note || note.refused === true || typeof note.bucket !== "string") return null;
  const bucket = note.bucket.trim().toLowerCase();
  if (bucket !== "none" && bucket !== "conflicts") return null;
  if (figureAbsentFromSource(statement, sourceText)) return null;
  if (!figureFoundInTable(statement, sourceText, citedPassage)) return null;
  if (bucket === "none") {
    return {
      state: "note_withheld",
      tier: "light",
      setBy: { branch: "tableFigure", source: "table" },
      prose: TABLE_FIGURE_NOTE,
    };
  }
  const text = typeof note.text === "string" ? note.text.trim() : "";
  if (!text) return null;
  return {
    state: "conflicts",
    tier: "demands",
    setBy: { source: "note", bucket: "conflicts" },
    prose: text,
  };
}

function capExcerpt(text) {
  const trimmed = String(text || "").trim();
  if (trimmed.length <= EXCERPT_CAP) return trimmed;
  const cut = trimmed.slice(0, EXCERPT_CAP);
  const line = cut.lastIndexOf("\n");
  if (line > 80) return cut.slice(0, line).trim();
  const word = cut.lastIndexOf(" ");
  return (word > 80 ? cut.slice(0, word) : cut).trim();
}

/**
 * The passage the card already shows, capped. A table row elsewhere in the
 * source is not substituted for it.
 */
export function excerptBearingOnStatement(statement, sourceText, current) {
  void statement;
  void sourceText;
  return capExcerpt(stripChartGlyphs(typeof current === "string" ? current : ""));
}

export function confirmedOnlyByTable(statement, sourceText, citedPassage) {
  const all = figuresIn(statement);
  const years = all.filter((token) => /^(?:19|20)\d{2}$/.test(token));
  const figures = all.filter((token) => !years.includes(token));
  const checked = figures.length ? figures : all;
  if (!checked.length) return false;
  if (citedPassage !== undefined && !String(citedPassage || "").trim()) return false;
  const lines = citedPassage === undefined
    ? String(sourceText || "").split(/\n/)
    : linesInPassage(sourceText, citedPassage);
  for (const figure of checked) {
    const hits = lines.filter((line) => line.includes(figure));
    if (!hits.length) return false;
    if (hits.some((line) => !lineIsTableRow(line))) return false;
  }
  return true;
}

export function applyTableFigureCaution(card, sourceText) {
  if (!card || typeof card !== "object") return card;
  const state = card.sentenceState || card.statementVerdict?.state || "";
  if (!QUIET.has(state)) return card;
  const statement = typeof card.statement === "string" ? card.statement : "";
  const passage = citedPassageOf(card);
  if (!confirmedOnlyByTable(statement, sourceText, passage)) return card;
  const verdict = {
    ...(card.statementVerdict && typeof card.statementVerdict === "object" ? card.statementVerdict : {}),
    state: "note_withheld",
    tier: "amber",
    setBy: { branch: "tableFigure", source: "table" },
  };
  return {
    ...card,
    sentenceState: "note_withheld",
    statementVerdict: verdict,
    displayedEvidenceProse: TABLE_FIGURE_NOTE,
    tableFigureNote: TABLE_FIGURE_NOTE,
  };
}
