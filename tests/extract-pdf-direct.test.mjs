/**
 * B321. Direct pdfjs PDF path keeps the extractTextFromSource return shape,
 * stamps scanned on image_only.pdf, and leaves structure empty when the flag is off.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, test } from "vitest";
import {
  SUPPORTED_MIME_TYPES,
  detectFileType,
  extractTextFromSource,
  prepareUploadedSourcesForPipeline,
} from "../lib/extract-text-from-source.mjs";
import { UNSUPPORTED_UPLOAD_MESSAGE, spreadsheetTooLargeMessage } from "../lib/spreadsheet-to-text.mjs";
import * as XLSX from "xlsx";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.join(__dirname, "extraction-corpus", "files");
const NATIVE = path.join(CORPUS, "native_clean.pdf");
const SCANNED = path.join(CORPUS, "image_only.pdf");

const ENGINE = "PDF_ENGINE";
const STRUCTURE = "QC_EXTRACT_STRUCTURE";
const ENGINES = ["direct", "officeparser"];
const SCANNED_WARNINGS = ["very_low_text", "likely_scanned_pdf", "unsupported_scanned"];

function setEngine(value) {
  if (value == null) delete process.env[ENGINE];
  else process.env[ENGINE] = value;
}

function setStructure(value) {
  if (value == null) delete process.env[STRUCTURE];
  else process.env[STRUCTURE] = value;
}

afterEach(() => {
  delete process.env[ENGINE];
  delete process.env[STRUCTURE];
});

function assertReturnShape(result) {
  assert.equal(typeof result, "object");
  assert.equal(typeof result.text, "string");
  const ex = result.extraction;
  assert.equal(typeof ex, "object");
  assert.equal(typeof ex.fileType, "string");
  assert.equal(typeof ex.method, "string");
  assert.equal(typeof ex.textLength, "number");
  assert.equal(typeof ex.numLines, "number");
  assert.equal(typeof ex.hasCurrencyToken, "boolean");
  assert.equal(typeof ex.hasDigits, "boolean");
  assert.ok(Array.isArray(ex.warnings));
  assert.ok(ex.status === "ok" || ex.status === "unsupported_scanned");
  assert.equal(typeof ex.structure, "object");
  assert.ok(Array.isArray(ex.structure.pages));
  assert.ok(Array.isArray(ex.structure.slides));
  assert.ok(Array.isArray(ex.structure.sheets));
  assert.equal(typeof ex.textConvertMs, "number");
  assert.equal(typeof ex.chunkConvertMs, "number");
  assert.equal(typeof ex.scannedNearEmptyChars, "number");
  assert.equal(typeof ex.meaningfulTextLength, "number");
}

describe("B321 extract-pdf-direct", () => {
  for (const engine of ENGINES) {
    test(
      `${engine}: image_only.pdf stamps unsupported_scanned with the scanned warnings`,
      async () => {
        setEngine(engine);
        setStructure(undefined);
        const buf = await readFile(SCANNED);
        const result = await extractTextFromSource(buf, SUPPORTED_MIME_TYPES.PDF);
        assertReturnShape(result);
        assert.equal(result.extraction.status, "unsupported_scanned");
        for (const w of SCANNED_WARNINGS) {
          assert.ok(
            result.extraction.warnings.includes(w),
            `missing warning ${w}: ${JSON.stringify(result.extraction.warnings)}`
          );
        }
        assert.ok(result.extraction.meaningfulTextLength < result.extraction.scannedNearEmptyChars);
      },
      60_000
    );

    test(
      `${engine}: native text PDF returns text and status ok`,
      async () => {
        setEngine(engine);
        setStructure(undefined);
        const buf = await readFile(NATIVE);
        const result = await extractTextFromSource(buf, SUPPORTED_MIME_TYPES.PDF);
        assertReturnShape(result);
        assert.equal(result.extraction.status, "ok");
        assert.ok(result.text.length > 50);
        assert.match(result.text, /Vantor Systems/i);
      },
      60_000
    );

    test(
      `${engine}: QC_EXTRACT_STRUCTURE off returns the empty structure shape, not undefined`,
      async () => {
        setEngine(engine);
        setStructure(undefined);
        const buf = await readFile(NATIVE);
        const result = await extractTextFromSource(buf, SUPPORTED_MIME_TYPES.PDF);
        assertReturnShape(result);
        assert.deepEqual(result.extraction.structure, { pages: [], slides: [], sheets: [] });
        assert.equal(result.extraction.chunkConvertMs, 0);
      },
      60_000
    );
  }

  test(
    "direct: structure on fills pages only and leaves chunkConvertMs at 0",
    async () => {
      setEngine("direct");
      setStructure("true");
      const buf = await readFile(NATIVE);
      const result = await extractTextFromSource(buf, SUPPORTED_MIME_TYPES.PDF);
      assertReturnShape(result);
      assert.equal(result.extraction.status, "ok");
      assert.ok(result.extraction.structure.pages.length > 0);
      assert.equal(result.extraction.structure.slides.length, 0);
      assert.equal(result.extraction.structure.sheets.length, 0);
      assert.equal(result.extraction.chunkConvertMs, 0);
      assert.equal(result.extraction.method, "pdfjs-direct");
    },
    60_000
  );
});

describe("B646 spreadsheet routing", () => {
  test("csv is recognised by mime and by extension, and xls by mime", () => {
    assert.equal(detectFileType("text/csv", "upload.bin"), SUPPORTED_MIME_TYPES.CSV);
    assert.equal(detectFileType("text/plain", "kpi.csv"), SUPPORTED_MIME_TYPES.CSV);
    assert.equal(detectFileType("application/vnd.ms-excel", "book.xls"), SUPPORTED_MIME_TYPES.XLS);
    assert.equal(detectFileType("", "model.xlsm"), SUPPORTED_MIME_TYPES.XLSM);
  });

  test("a csv reaches the labelled reader by mime and by extension", async () => {
    const csv = "Metric,Q1\nRevenue,11.2%\n";
    const byMime = await prepareUploadedSourcesForPipeline([{
      name: "upload.bin",
      mimeType: "text/csv",
      contentBase64: Buffer.from(csv).toString("base64"),
    }]);
    assert.equal(byMime.error, undefined);
    assert.equal(byMime.sources[0].text, "Sheet: upload\nRevenue: 11.2%");
    assert.equal(byMime.sources[0].meta.extraction.method, "sheetjs");
    assert.equal(byMime.sources[0].meta.extraction.spreadsheet.figures, 1);

    const byExt = await prepareUploadedSourcesForPipeline([{
      name: "kpi.csv",
      mimeType: "text/plain",
      contentBase64: Buffer.from(csv).toString("base64"),
    }]);
    assert.equal(byExt.error, undefined);
    assert.equal(byExt.sources[0].text, "Sheet: kpi\nRevenue: 11.2%");
    assert.equal(byExt.sources[0].meta.extraction.fileType, "csv");
  });

  test("an xls file is read as a spreadsheet, not refused", async () => {
    const sheet = XLSX.utils.aoa_to_sheet([["Fee", 10]]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Fees");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xls" });
    const result = await prepareUploadedSourcesForPipeline([{
      name: "fees.xls",
      mimeType: "application/octet-stream",
      contentBase64: buffer.toString("base64"),
    }]);
    assert.equal(result.error, undefined);
    assert.equal(result.sources[0].text, "Sheet: Fees\nFee: 10");
    assert.equal(result.sources[0].meta.extraction.method, "sheetjs");
    assert.equal(result.sources[0].meta.extraction.fileType, "xls");
  });

  test("a file type that is still not handled names the types Content Engine reads", async () => {
    const result = await prepareUploadedSourcesForPipeline([{
      name: "photo.png",
      mimeType: "image/png",
      contentBase64: Buffer.from("not a png").toString("base64"),
    }]);
    assert.equal(result.error?.code, "unsupported_type");
    assert.equal(result.error?.message, UNSUPPORTED_UPLOAD_MESSAGE);
    assert.equal(result.error.message.includes("—"), false);
  });

  test("a spreadsheet over the figure cap is refused with the count", async () => {
    const rows = [["Item", "Value"]];
    for (let i = 1; i <= 2001; i += 1) rows.push([`Row ${i}`, i]);
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Big");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    const result = await prepareUploadedSourcesForPipeline([{
      name: "big.xlsx",
      mimeType: SUPPORTED_MIME_TYPES.XLSX,
      contentBase64: buffer.toString("base64"),
    }]);
    assert.equal(result.error?.code, "spreadsheet_too_large");
    assert.equal(result.error?.message, spreadsheetTooLargeMessage(2001));
    assert.equal(result.error.message, "This spreadsheet has 2,001 figures. Upload a smaller export, or just the tab you need.");
  });
});
