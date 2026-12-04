/**
 * B646. Spreadsheets become labelled lines of the values Excel shows.
 * Formulas are never calculated. Hidden rows, columns and tabs are left out and counted.
 */
import * as XLSX from "xlsx";
import { decodeTextBytes } from "./ingest/text-encoding.mjs";

export const SPREADSHEET_FIGURE_CAP = 2000;

export const UNSUPPORTED_UPLOAD_MESSAGE =
  "Content Engine reads PDF, Word, PowerPoint, Excel, CSV and text files. Save this file as one of those and upload it again.";

export const SPREADSHEET_MIME = Object.freeze({
  csv: "text/csv",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
});

const READ_OPTS = Object.freeze({
  cellStyles: true,
  cellNF: true,
  cellFormula: true,
  cellDates: false,
  cellText: true,
});

export function spreadsheetTooLargeMessage(figures) {
  return `This spreadsheet has ${formatThousands(figures)} figures. Upload a smaller export, or just the tab you need.`;
}

export function spreadsheetKind(fileName, mimeType) {
  const ext = extensionOf(fileName);
  if (ext === "csv" || ext === "xls" || ext === "xlsx" || ext === "xlsm") return ext;
  const mime = mimeBase(mimeType);
  if (mime === "text/csv" || mime === "application/csv" || mime === "text/comma-separated-values") return "csv";
  if (mime === "application/vnd.ms-excel") return "xls";
  if (mime === "application/vnd.ms-excel.sheet.macroenabled.12") return "xlsm";
  if (mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xlsx";
  return null;
}

export function canonicalSpreadsheetMime(fileName, mimeType) {
  const kind = spreadsheetKind(fileName, mimeType);
  return kind ? SPREADSHEET_MIME[kind] : null;
}

/**
 * @param {{ buffer: Buffer|Uint8Array|string, fileName?: string, mimeType?: string }} input
 * @returns {{ text: string, summary: { tabs: number, figures: number, hiddenRows: number, hiddenColumns: number, hiddenTabs: number, uncalculated: number }, tooLarge?: { figures: number } }}
 */
export function spreadsheetToText({ buffer, fileName, mimeType } = {}) {
  const kind = spreadsheetKind(fileName, mimeType);
  if (!kind) {
    throw new Error("unsupported_type");
  }
  if (kind === "csv") return csvToText(buffer, fileName);
  const bytes = asBuffer(buffer);
  if (!bytes || bytes.length === 0) throw new Error("spreadsheet_missing_bytes");
  const workbook = XLSX.read(bytes, { ...READ_OPTS, type: "buffer" });
  return workbookToText(workbook);
}

function csvToText(buffer, fileName) {
  const text = decodeTextBytes(asBuffer(buffer));
  if (typeof text !== "string") throw new Error("spreadsheet_missing_bytes");
  const workbook = XLSX.read(text, { type: "string", raw: true });
  const name = workbook.SheetNames && workbook.SheetNames[0];
  if (!name || !workbook.Sheets || !workbook.Sheets[name]) throw new Error("spreadsheet_unreadable");
  const tab = tabNameFromFile(fileName);
  const body = linesFromCsv(workbook.Sheets[name]);
  const summary = {
    tabs: 1,
    figures: body.figures,
    hiddenRows: 0,
    hiddenColumns: 0,
    hiddenTabs: 0,
    uncalculated: 0,
  };
  if (body.figures > SPREADSHEET_FIGURE_CAP) {
    return { text: "", summary, tooLarge: { figures: body.figures } };
  }
  const lines = [`Sheet: ${tab}`, ...body.lines];
  return { text: lines.join("\n"), summary };
}

function workbookToText(workbook) {
  const names = Array.isArray(workbook?.SheetNames) ? workbook.SheetNames : [];
  const summary = {
    tabs: 0,
    figures: 0,
    hiddenRows: 0,
    hiddenColumns: 0,
    hiddenTabs: 0,
    uncalculated: 0,
  };
  const blocks = [];
  for (let i = 0; i < names.length; i += 1) {
    if (sheetIsHidden(workbook, i)) {
      summary.hiddenTabs += 1;
      continue;
    }
    const sheet = workbook.Sheets[names[i]];
    summary.tabs += 1;
    if (!sheet) {
      blocks.push([`Sheet: ${names[i]}`]);
      continue;
    }
    const hiddenRows = hiddenIndexSet(sheet["!rows"]);
    const hiddenCols = hiddenIndexSet(sheet["!cols"]);
    summary.hiddenRows += hiddenRows.size;
    summary.hiddenColumns += hiddenCols.size;
    const body = linesFromSheet(sheet, hiddenRows, hiddenCols);
    summary.figures += body.figures;
    summary.uncalculated += body.uncalculated;
    const lines = [`Sheet: ${names[i]}`];
    if (summary.figures <= SPREADSHEET_FIGURE_CAP) lines.push(...body.lines);
    blocks.push(lines);
  }
  if (summary.figures > SPREADSHEET_FIGURE_CAP) {
    return { text: "", summary, tooLarge: { figures: summary.figures } };
  }
  return { text: blocks.map((lines) => lines.join("\n")).join("\n"), summary };
}

function linesFromSheet(sheet, hiddenRows, hiddenCols) {
  const range = sheetRange(sheet);
  const lines = [];
  let figures = 0;
  let uncalculated = 0;
  /** @type {number[]} */
  let headerRows = [];
  if (!range) return { lines, figures, uncalculated };
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    if (hiddenRows.has(r)) continue;
    const cells = visibleCells(sheet, range, r, hiddenCols);
    if (cells.length === 0) {
      headerRows = [];
      continue;
    }
    const outcome = emitRow(sheet, r, cells, headerRows, hiddenCols, lines);
    figures += outcome.figures;
    uncalculated += outcome.uncalculated;
    if (outcome.header) headerRows.push(r);
    if (figures > SPREADSHEET_FIGURE_CAP) {
      lines.length = 0;
    }
  }
  return { lines, figures, uncalculated };
}

function emitRow(sheet, r, cells, headerRows, hiddenCols, lines) {
  let uncalculated = 0;
  const texts = [];
  for (const cell of cells) {
    if (cell.kind === "uncalculated") uncalculated += 1;
    else if (cell.kind === "text") texts.push(cell);
  }
  const hasValue = cells.some((cell) => cell.kind === "value");
  if (!hasValue) {
    if (texts.length === 1) lines.push(texts[0].shown);
    const header = cells.every((cell) => cell.kind === "text");
    return { figures: 0, uncalculated, header };
  }
  const label = texts[0] || null;
  const values = cells.filter((cell) => cell.kind === "value" || (cell.kind === "text" && cell !== label));
  let figures = 0;
  if (values.length === 1) {
    const only = values[0];
    const name = label && label.c < only.c ? label.shown : only.address;
    lines.push(`${name}: ${only.shown}`);
    figures = 1;
  } else {
    for (const value of values) {
      const left = label && label.c < value.c ? label.shown : value.address;
      const heading = headingFor(sheet, headerRows, value.c, hiddenCols);
      const right = heading || value.address;
      lines.push(`${left}, ${right}: ${value.shown}`);
      figures += 1;
    }
  }
  return { figures, uncalculated, header: false };
}

function linesFromCsv(sheet) {
  const range = sheetRange(sheet);
  const lines = [];
  let figures = 0;
  if (!range) return { lines, figures };
  const headings = new Map();
  for (let c = range.s.c; c <= range.e.c; c += 1) {
    const shown = csvShown(sheet, range.s.r, c);
    if (shown) headings.set(c, shown);
  }
  for (let r = range.s.r + 1; r <= range.e.r; r += 1) {
    const filled = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const shown = csvShown(sheet, r, c);
      if (!shown) continue;
      filled.push({ c, address: XLSX.utils.encode_cell({ r, c }), shown });
    }
    if (filled.length === 0) continue;
    if (filled.length === 1) {
      lines.push(filled[0].shown);
      continue;
    }
    const label = filled[0];
    const values = filled.slice(1);
    if (values.length === 1) {
      lines.push(`${label.shown}: ${values[0].shown}`);
      figures += 1;
      continue;
    }
    for (const value of values) {
      const heading = headings.get(value.c) || "";
      const right = heading || value.address;
      lines.push(`${label.shown}, ${right}: ${value.shown}`);
      figures += 1;
    }
    if (figures > SPREADSHEET_FIGURE_CAP) {
      lines.length = 0;
    }
  }
  return { lines, figures };
}

function headingFor(sheet, headerRows, c, hiddenCols) {
  for (let i = headerRows.length - 1; i >= 0; i -= 1) {
    const text = textOnRowColumn(sheet, headerRows[i], c, hiddenCols);
    if (text) return text;
  }
  return "";
}

function textOnRowColumn(sheet, r, c, hiddenCols) {
  if (hiddenCols.has(c)) return "";
  const direct = readCell(sheet, r, c);
  if (direct && direct.kind === "text") return direct.shown;
  const merges = Array.isArray(sheet["!merges"]) ? sheet["!merges"] : [];
  for (const merge of merges) {
    if (!merge || !merge.s || !merge.e) continue;
    if (r < merge.s.r || r > merge.e.r || c < merge.s.c || c > merge.e.c) continue;
    const origin = readCell(sheet, merge.s.r, merge.s.c);
    if (origin && origin.kind === "text") return origin.shown;
  }
  return "";
}

function visibleCells(sheet, range, r, hiddenCols) {
  const cells = [];
  for (let c = range.s.c; c <= range.e.c; c += 1) {
    if (hiddenCols.has(c)) continue;
    const cell = readCell(sheet, r, c);
    if (cell) cells.push(cell);
  }
  return cells;
}

function readCell(sheet, r, c) {
  const address = XLSX.utils.encode_cell({ r, c });
  const cell = sheet[address];
  if (!cell || typeof cell !== "object") return null;
  if (typeof cell.f === "string" && cell.f && (cell.v === undefined || cell.v === null)) {
    return { r, c, address, kind: "uncalculated" };
  }
  if (isPlainText(cell)) {
    const shown = shownOf(cell);
    if (!shown) return null;
    return { r, c, address, kind: "text", shown };
  }
  if (cell.t === "z") return null;
  if (cell.v === undefined || cell.v === null || cell.v === "") return null;
  const shown = shownOf(cell);
  if (!shown) return null;
  return { r, c, address, kind: "value", shown };
}

function isPlainText(cell) {
  if (typeof cell.f === "string" && cell.f) return false;
  return cell.t === "s" || cell.t === "str";
}

function shownOf(cell) {
  if (typeof cell.w === "string" && cell.w !== "") return cell.w;
  if (typeof cell.z === "string" && cell.z && cell.z !== "General" && typeof cell.v === "number") {
    try {
      const formatted = XLSX.SSF.format(cell.z, cell.v);
      if (typeof formatted === "string" && formatted !== "") return formatted;
    } catch {
      /* The number format did not apply. The stored value is used. */
    }
  }
  if (typeof cell.v === "boolean") return cell.v ? "TRUE" : "FALSE";
  if (cell.v == null) return "";
  return String(cell.v);
}

function csvShown(sheet, r, c) {
  const address = XLSX.utils.encode_cell({ r, c });
  const cell = sheet[address];
  if (!cell || typeof cell !== "object") return "";
  if (typeof cell.v === "string") return cell.v;
  if (cell.v == null) return "";
  return String(cell.v);
}

function sheetRange(sheet) {
  if (!sheet || typeof sheet["!ref"] !== "string" || !sheet["!ref"]) return null;
  return XLSX.utils.decode_range(sheet["!ref"]);
}

function sheetIsHidden(workbook, index) {
  const sheets = workbook?.Workbook?.Sheets;
  if (!Array.isArray(sheets)) return false;
  const hidden = sheets[index]?.Hidden;
  return hidden === 1 || hidden === 2 || hidden === true;
}

function hiddenIndexSet(list) {
  const set = new Set();
  if (!Array.isArray(list)) return set;
  list.forEach((entry, index) => {
    if (entry && entry.hidden === true) set.add(index);
  });
  return set;
}

function asBuffer(buffer) {
  if (Buffer.isBuffer(buffer)) return buffer;
  if (buffer instanceof Uint8Array) return Buffer.from(buffer);
  if (typeof buffer === "string") return Buffer.from(buffer);
  return Buffer.alloc(0);
}

function tabNameFromFile(fileName) {
  const base = basename(fileName);
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  if (!stem) throw new Error("spreadsheet_missing_name");
  return stem;
}

function basename(fileName) {
  const name = String(fileName || "").trim();
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"));
  return slash >= 0 ? name.slice(slash + 1) : name;
}

function extensionOf(fileName) {
  const base = basename(fileName).toLowerCase();
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1);
}

function mimeBase(mimeType) {
  return String(mimeType || "").split(";")[0].trim().toLowerCase();
}

function formatThousands(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error("spreadsheet_figure_count_missing");
  const sign = n < 0 ? "-" : "";
  const digits = String(Math.trunc(Math.abs(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
