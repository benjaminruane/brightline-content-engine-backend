/**
 * B646. Every fixture is built with SheetJS write. No binary workbook is committed.
 */
import assert from "node:assert/strict";
import { test } from "vitest";
import * as XLSX from "xlsx";
import {
  SPREADSHEET_FIGURE_CAP,
  spreadsheetToText,
} from "../lib/spreadsheet-to-text.mjs";

const OSTARA_TEXT = [
  "Sheet: Fund KPIs",
  "Ostara European Mid-Market Fund II",
  "Net IRR since inception, 31 Dec 2024: 10.8%",
  "Net IRR since inception, 31 Mar 2025: 11.2%",
  "Net IRR since inception, Change: 0.4%",
  "Total commitments (EUR m), 31 Dec 2024: 1,250",
  "Total commitments (EUR m), 31 Mar 2025: 1,300",
  "Total commitments (EUR m), Change: 50",
  "Portfolio companies, 31 Dec 2024: 34",
  "Portfolio companies, 31 Mar 2025: 36",
  "Portfolio companies, Change: 2",
  "Realised proceeds (EUR), 31 Dec 2024: 31,500,000",
  "Realised proceeds (EUR), 31 Mar 2025: 48,000,000",
  "Report date: 31 Mar 2025",
  "Sheet: Notes",
  "Source: manager quarterly report, unaudited",
].join("\n");

function dateSerial(year, month, day) {
  const utc = Date.UTC(year, month - 1, day);
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utc - epoch) / 86400000);
}

function writeBook(workbook, bookType) {
  return XLSX.write(workbook, { type: "buffer", bookType, cellStyles: true });
}

function ostaraWorkbook() {
  const rows = [
    ["Ostara European Mid-Market Fund II", null, null, null],
    ["Metric", "31 Dec 2024", "31 Mar 2025", "Change"],
    ["Net IRR since inception", 0.108, 0.112, 0.004],
    ["Total commitments (EUR m)", 1250, 1300, 50],
    ["Portfolio companies", 34, 36, 2],
    ["Realised proceeds (EUR)", 31500000, 48000000, null],
    ["Report date", dateSerial(2025, 3, 31), null, null],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
  for (const addr of ["B3", "C3", "D3"]) sheet[addr].z = "0.0%";
  for (const addr of ["B4", "C4", "D4", "B6", "C6"]) sheet[addr].z = "#,##0";
  sheet.B7.t = "n";
  sheet.B7.z = "d mmm yyyy";
  sheet.B3.c = [{ a: "Ben", t: "secret comment" }];
  sheet.B4.s = { fgColor: { rgb: "FFFF00" } };
  const notes = XLSX.utils.aoa_to_sheet([["Source: manager quarterly report, unaudited"]]);
  const hidden = XLSX.utils.aoa_to_sheet([["Do not read this tab"]]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Fund KPIs");
  XLSX.utils.book_append_sheet(workbook, notes, "Notes");
  XLSX.utils.book_append_sheet(workbook, hidden, "Secret");
  workbook.Workbook = {
    Sheets: [
      { Hidden: 0 },
      { Hidden: 0 },
      { Hidden: 1 },
    ],
  };
  return workbook;
}

test("the Ostara workbook is labelled lines of the shown values", () => {
  const result = spreadsheetToText({
    buffer: writeBook(ostaraWorkbook(), "xlsx"),
    fileName: "ostara.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, OSTARA_TEXT);
  assert.equal(result.text.includes("secret comment"), false);
  assert.equal(result.tooLarge, undefined);
  assert.deepEqual(result.summary, {
    tabs: 2,
    figures: 12,
    hiddenRows: 0,
    hiddenColumns: 0,
    hiddenTabs: 1,
    uncalculated: 0,
  });
});

test("an .xls biff8 copy of the Ostara workbook reads the same lines", () => {
  const result = spreadsheetToText({
    buffer: writeBook(ostaraWorkbook(), "xls"),
    fileName: "ostara.xls",
    mimeType: "application/vnd.ms-excel",
  });
  assert.equal(result.text, OSTARA_TEXT);
  assert.equal(result.summary.hiddenTabs, 1);
});

test("a blank in the middle column leaves no line and does not shift the next value", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Metric", "31 Dec 2024", null, "31 Mar 2025"],
    ["Net IRR", 0.108, null, 0.112],
  ]);
  sheet.B2.z = "0.0%";
  sheet.D2.z = "0.0%";
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Blank");
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "blank.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, [
    "Sheet: Blank",
    "Net IRR, 31 Dec 2024: 10.8%",
    "Net IRR, 31 Mar 2025: 11.2%",
  ].join("\n"));
});

test("a merged header covers every column it spans", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Metric", "Period", null, "Change"],
    ["Net IRR", 0.108, 0.112, 0.004],
  ]);
  sheet["!merges"] = [{ s: { r: 0, c: 1 }, e: { r: 0, c: 2 } }];
  sheet.B2.z = "0.0%";
  sheet.C2.z = "0.0%";
  sheet.D2.z = "0.0%";
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Merged");
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "merged.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, [
    "Sheet: Merged",
    "Net IRR, Period: 10.8%",
    "Net IRR, Period: 11.2%",
    "Net IRR, Change: 0.4%",
  ].join("\n"));
});

test("hidden rows and hidden columns are left out and counted", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Item", "Shown", "HiddenCol", "Also"],
    ["Row shown", 1, 9, 2],
    ["Row hidden", 3, 4, 6],
    ["Row shown again", 5, 8, 7],
  ]);
  sheet["!rows"] = [{}, {}, { hidden: true }, {}];
  sheet["!cols"] = [{}, {}, { hidden: true }, {}];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Hidden");
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "hidden.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, [
    "Sheet: Hidden",
    "Row shown, Shown: 1",
    "Row shown, Also: 2",
    "Row shown again, Shown: 5",
    "Row shown again, Also: 7",
  ].join("\n"));
  assert.equal(result.summary.hiddenRows, 1);
  assert.equal(result.summary.hiddenColumns, 1);
  assert.equal(result.text.includes("Row hidden"), false);
  assert.equal(result.text.includes("HiddenCol"), false);
});

test("a very hidden tab is left out and counted", () => {
  const first = XLSX.utils.aoa_to_sheet([["Alpha", 1]]);
  const second = XLSX.utils.aoa_to_sheet([["Beta", 2]]);
  const secret = XLSX.utils.aoa_to_sheet([["Gamma", 3]]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, first, "First");
  XLSX.utils.book_append_sheet(workbook, second, "Second");
  XLSX.utils.book_append_sheet(workbook, secret, "Secret");
  workbook.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 2 }] };
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "tabs.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, [
    "Sheet: First",
    "Alpha: 1",
    "Sheet: Second",
    "Beta: 2",
  ].join("\n"));
  assert.equal(result.summary.tabs, 2);
  assert.equal(result.summary.hiddenTabs, 1);
  assert.equal(result.text.includes("Gamma"), false);
});

test("a formula uses the saved value and a formula with no saved value is counted and left out", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Item", "Base", "Saved", "Missing"],
    ["Total", 10, null, null],
  ]);
  sheet.C2 = { t: "n", f: "B2+1", v: 11 };
  sheet.D2 = { t: "n", f: "B2+2" };
  sheet["!ref"] = "A1:D2";
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Formulas");
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "formulas.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, [
    "Sheet: Formulas",
    "Total, Base: 10",
    "Total, Saved: 11",
  ].join("\n"));
  assert.equal(result.summary.uncalculated, 1);
  assert.equal(result.text.includes("Missing"), false);
});

test("a currency format is the shown value", () => {
  const sheet = XLSX.utils.aoa_to_sheet([["Fee", 1234.5]]);
  sheet.B1.z = '"$"#,##0.00';
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Currency");
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "currency.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, "Sheet: Currency\nFee: $1,234.50");
});

test("a date with no number format stays the stored serial", () => {
  const sheet = XLSX.utils.aoa_to_sheet([["As at", dateSerial(2025, 3, 31)]]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Plain");
  const result = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "plain-date.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(result.text, `Sheet: Plain\nAs at: ${dateSerial(2025, 3, 31)}`);
});

test("a CSV keeps the written text, names the tab from the file, and treats the first row as headings", () => {
  const csv = "Metric,31 Dec 2024,Code\nNet IRR,11.2%,001\nSource note only\n";
  const result = spreadsheetToText({
    buffer: Buffer.from(csv, "utf8"),
    fileName: "Fund KPIs.csv",
    mimeType: "text/csv",
  });
  assert.equal(result.text, [
    "Sheet: Fund KPIs",
    "Net IRR, 31 Dec 2024: 11.2%",
    "Net IRR, Code: 001",
    "Source note only",
  ].join("\n"));
  assert.equal(result.summary.tabs, 1);
  assert.equal(result.summary.figures, 2);
});

test("more than 2,000 figures returns no text", () => {
  assert.equal(SPREADSHEET_FIGURE_CAP, 2000);
  const rows = [["Item", "Value"]];
  for (let i = 1; i <= 2001; i += 1) rows.push([`Row ${i}`, i]);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Big");
  const over = spreadsheetToText({
    buffer: writeBook(workbook, "xlsx"),
    fileName: "big.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(over.text, "");
  assert.deepEqual(over.tooLarge, { figures: 2001 });
  assert.equal(over.summary.figures, 2001);

  rows.pop();
  const atCap = XLSX.utils.aoa_to_sheet(rows);
  const capBook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(capBook, atCap, "Big");
  const kept = spreadsheetToText({
    buffer: writeBook(capBook, "xlsx"),
    fileName: "cap.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  assert.equal(kept.tooLarge, undefined);
  assert.equal(kept.summary.figures, 2000);
  assert.equal(kept.text.includes("Row 2000: 2000"), true);
  assert.equal(kept.text.includes("Row 2001"), false);
});
