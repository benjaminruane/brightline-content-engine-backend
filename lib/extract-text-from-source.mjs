/**
 * X1.1: Multi-format source ingestion — deterministic text extraction layer.
 * Converts PDF, Word, PowerPoint, Excel, CSV and text into plain text for the existing pipeline.
 * Spreadsheets are read in lib/spreadsheet-to-text.mjs. officeparser does not read them.
 * No changes to QC, canonicalClaims, or reliabilityScore.
 */

import { markPageFurniture } from "./extract-boilerplate.mjs";
import { extractArticleFromHtml, sourceIsHtml } from "./html-article-extract.mjs";
import { normalizePublicationState } from "./source-publication-state.mjs";
import { decodeSourceText, decodeTextBytes } from "./ingest/text-encoding.mjs";
import {
  canonicalSpreadsheetMime,
  spreadsheetKind,
  spreadsheetToText,
  spreadsheetTooLargeMessage,
  UNSUPPORTED_UPLOAD_MESSAGE,
} from "./spreadsheet-to-text.mjs";

// Supported MIME types (preferred) and extension fallback
export const SUPPORTED_MIME_TYPES = Object.freeze({
  PDF: "application/pdf",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  PPTX: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  XLSM: "application/vnd.ms-excel.sheet.macroEnabled.12",
  XLS: "application/vnd.ms-excel",
  CSV: "text/csv",
});

const EXT_TO_MIME = Object.freeze({
  pdf: SUPPORTED_MIME_TYPES.PDF,
  docx: SUPPORTED_MIME_TYPES.DOCX,
  pptx: SUPPORTED_MIME_TYPES.PPTX,
  xlsx: SUPPORTED_MIME_TYPES.XLSX,
  xlsm: SUPPORTED_MIME_TYPES.XLSM,
  xls: SUPPORTED_MIME_TYPES.XLS,
  csv: SUPPORTED_MIME_TYPES.CSV,
});

const MIME_TO_TYPE = Object.freeze({
  [SUPPORTED_MIME_TYPES.PDF]: "pdf",
  [SUPPORTED_MIME_TYPES.DOCX]: "docx",
  [SUPPORTED_MIME_TYPES.PPTX]: "pptx",
  [SUPPORTED_MIME_TYPES.XLSX]: "xlsx",
  [SUPPORTED_MIME_TYPES.XLSM]: "xlsm",
  [SUPPORTED_MIME_TYPES.XLS]: "xls",
  [SUPPORTED_MIME_TYPES.CSV]: "csv",
});

const SPREADSHEET_TYPES = new Set(["xlsx", "xlsm", "xls", "csv"]);

/** Default max file size (bytes). Reuse existing limit or 25MB. */
export const DEFAULT_MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

/** X1.2: Max PDF size in MB (configurable via env, default 10). Enforced for raw PDF ingestion. */
export const MAX_PDF_MB = Math.max(1, parseInt(process.env.MAX_PDF_MB || "10", 10) || 10);
/** X1.2: Max PDF size in bytes. */
export const MAX_PDF_BYTES = MAX_PDF_MB * 1024 * 1024;

/** Extraction timeout (ms). Tracks vercel.json maxDuration (300s). */
export const EXTRACTION_TIMEOUT_MS = 300_000;

/**
 * B317: second officeparser convert ("chunks" -> extraction.structure).
 * Default OFF. Same true/1 read as DIAG_EXTRACT_SAMPLES in this file.
 * When off, skip the chunks convert and return the empty page/slide/sheet shape.
 */
export function isExtractStructureEnabled() {
  const v = process.env.QC_EXTRACT_STRUCTURE;
  return v === "true" || v === "1";
}

/**
 * B321. PDF_ENGINE default "direct". Only "officeparser" falls back.
 * Per-call options.pdfEngine still wins for local and diagnostic callers.
 * extract-draft-text does not pass a body override (B322).
 */
export function resolvePdfEngine(options = {}) {
  const fromOpt = typeof options.pdfEngine === "string" ? options.pdfEngine.trim() : "";
  if (fromOpt === "officeparser" || fromOpt === "direct") return fromOpt;
  if (fromOpt) {
    console.warn(
      `[extract-text-from-source] unrecognized options.pdfEngine=${JSON.stringify(fromOpt)}; using env`
    );
  }
  const fromEnv = typeof process.env.PDF_ENGINE === "string" ? process.env.PDF_ENGINE.trim() : "";
  if (fromEnv === "officeparser") return "officeparser";
  if (fromEnv && fromEnv !== "direct") {
    console.warn(
      `[extract-text-from-source] unrecognized PDF_ENGINE=${JSON.stringify(fromEnv)}; using direct`
    );
  }
  return "direct";
}

/**
 * Near-empty threshold for unsupported-scanned flag (born-digital scope; OCR deferred).
 * image_only.pdf / scanned pages that yield only image placeholders or tiny text trip this.
 */
export const SCANNED_NEAR_EMPTY_CHARS = 50;

// X1.1b: PDF quality thresholds (configurable via env)
const MIN_TEXT_LEN_PDF = Math.max(50, parseInt(process.env.X1_1B_MIN_TEXT_LEN_PDF || "200", 10) || 200);
const VERY_LOW_TEXT_LEN_PDF = 50;
/** Minimum total text length across all sources to avoid silent empty-source behaviour. */
export const MIN_TOTAL_TEXT = Math.max(100, parseInt(process.env.X1_1B_MIN_TOTAL_TEXT || "300", 10) || 300);

// X1.3: Guardrail config (env with safe defaults)
const MIN_EXTRACT_LEN_PDF = Math.max(100, parseInt(process.env.MIN_EXTRACT_LEN_PDF || "500", 10) || 500);
const MIN_EXTRACT_LEN_WARN_PDF = Math.max(200, parseInt(process.env.MIN_EXTRACT_LEN_WARN_PDF || "1200", 10) || 1200);
const MIN_RAW_BYTES_FOR_EXPECTED_TEXT = Math.max(1000, parseInt(process.env.MIN_RAW_BYTES_FOR_EXPECTED_TEXT || "50000", 10) || 50000);
const MIN_PRINTABLE_RATIO = Math.min(1, Math.max(0.1, parseFloat(process.env.MIN_PRINTABLE_RATIO || "0.75") || 0.75));

/**
 * X1.1b: PDF-specific post-extraction cleanup. Preserves currency and fixes common PDF artifacts.
 * - Normalize hyphenation across line breaks (e.g. "valua-\ntion" -> "valuation")
 * - Replace common ligature artifacts (ﬁ -> fi, ﬂ -> fl)
 * - Do not strip "$"; collapse excessive whitespace but do not join unrelated paragraphs.
 * @param {string} text
 * @returns {string}
 */
function normalisePdfExtractedText(text) {
  if (text == null || typeof text !== "string") return "";
  let out = text
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, "$1$2");
  out = out
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  return out;
}

/**
 * X1.1b: Compute extraction-health metadata (deterministic).
 * @param {string} text
 * @param {"pdf"|"docx"|"pptx"|"xlsx"|"txt"} fileType
 * @param {string} method
 * @param {{ minTextLenPdf?: number, veryLowTextLenPdf?: number }} [thresholds]
 * @returns {{ fileType: string, method: string, textLength: number, numLines: number, hasCurrencyToken: boolean, hasDigits: boolean, warnings: string[] }}
 */
export function computeExtractionHealth(text, fileType, method, thresholds = {}) {
  const minLen = thresholds.minTextLenPdf ?? MIN_TEXT_LEN_PDF;
  const veryLow = thresholds.veryLowTextLenPdf ?? VERY_LOW_TEXT_LEN_PDF;
  const str = text == null || typeof text !== "string" ? "" : text;
  const textLength = str.length;
  const numLines = str ? (str.split(/\n/).length || 1) : 0;
  const hasCurrencyToken = /\$|USD|EUR|GBP|(?:million|billion|m|bn)\s*(?:\.|$)/i.test(str) || /\d[\d,.]*\s*(?:million|billion|m\b|bn\b)/i.test(str);
  const hasDigits = /\d/.test(str);
  const warnings = [];

  if (fileType === "pdf") {
    if (textLength < veryLow) {
      warnings.push("very_low_text");
      if (!hasDigits && !hasCurrencyToken) warnings.push("likely_scanned_pdf");
    } else if (textLength < minLen) {
      warnings.push("low_text");
    }
  }

  if (textLength === 0) {
    warnings.push("empty_text");
  }

  return {
    fileType,
    method,
    textLength,
    numLines,
    hasCurrencyToken,
    hasDigits,
    warnings,
  };
}

/** X1.1f: Default sample size for detected numbers. */
const DETECTED_NUMBERS_SAMPLE_SIZE = 10;

/**
 * X1.1f: Deterministic token probes (observability only; not used for scoring).
 * @param {string} text
 * @returns {{ hasAnyDigits: boolean, hasCurrencySymbol: boolean, hasCompactMagnitude: boolean, hasWordMillion: boolean, hasWordBillion: boolean, hasSevenMillionHints: boolean }}
 */
function computeTokenProbeHits(text) {
  const str = text == null || typeof text !== "string" ? "" : text;
  const hasAnyDigits = /\d/.test(str);
  const hasCurrencySymbol = /\$|US\$|S\$|A\$|NZ\$/i.test(str);
  const hasCompactMagnitude = /[0-9]+(\.[0-9]+)?[\s\u00A0\u2009]*(k|m|mm|b|bn)\b/i.test(str);
  const hasWordMillion = /\bmillion\b/i.test(str);
  const hasWordBillion = /\bbillion\b/i.test(str);
  const hasSevenMillionHints = /\$7\s*m\b|\b7\s*m\b|7\s*million|7,000,000/i.test(str.replace(/\s+/g, " "));
  return {
    hasAnyDigits,
    hasCurrencySymbol,
    hasCompactMagnitude,
    hasWordMillion,
    hasWordBillion,
    hasSevenMillionHints,
  };
}

/**
 * X1.1f: Extract numeric values from text for sample (deterministic, sorted, de-duped). Lightweight; no dependency on analyse pipeline.
 * @param {string} text
 * @param {number} [maxSample]
 * @returns {{ numbers: number[], sample: number[] }}
 */
function getDetectedNumbersForProbe(text, maxSample = DETECTED_NUMBERS_SAMPLE_SIZE) {
  const str = text == null || typeof text !== "string" ? "" : text;
  const set = new Set();
  const magnitudeRegex = /(?:US\$|S\$|A\$|NZ\$|\$)?\s*([\d,]+(?:\.\d+)?)[\s\u00A0\u2009\r\n]*(k|mm|bn|b|m(?!s)(?!in))\b/gi;
  let m;
  while ((m = magnitudeRegex.exec(str)) !== null) {
    const numStr = (m[1] || "").replace(/,/g, "");
    const num = parseFloat(numStr);
    if (!Number.isFinite(num)) continue;
    const suffix = (m[2] || "").toLowerCase();
    const mult = suffix === "k" ? 1e3 : suffix === "mm" || suffix === "m" ? 1e6 : suffix === "bn" || suffix === "b" ? 1e9 : 1;
    let value = num * mult;
    value = Number.isInteger(value) || Math.abs(value - Math.round(value)) < 1e-9 ? Math.round(value) : value;
    if (Number.isFinite(value)) set.add(value);
  }
  const plainMoney = /\$[\d,]+(?:\.\d+)?/g;
  while ((m = plainMoney.exec(str)) !== null) {
    const num = parseFloat((m[0] || "").replace(/[$,]/g, ""));
    if (Number.isFinite(num)) set.add(num);
  }
  const commaNum = /\b[\d]{1,3}(?:,[\d]{3})+(?:\.[\d]+)?\b/g;
  while ((m = commaNum.exec(str)) !== null) {
    const num = parseFloat((m[0] || "").replace(/,/g, ""));
    if (Number.isFinite(num)) set.add(num);
  }
  const numbers = [...set].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const sample = numbers.slice(0, maxSample);
  return { numbers, sample };
}

const DIAG_EXTRACT_SAMPLES = process.env.DIAG_EXTRACT_SAMPLES === "true" || process.env.DIAG_EXTRACT_SAMPLES === "1";

/**
 * X1.1f: Build additive extraction traceability fields (ingestionPath, probes, detected numbers sample).
 * @param {string} text - Extracted text used for probes/sample
 * @param {"raw_file"|"inline_text"|"unknown"} ingestionPath
 * @param {{ filename?: string, name?: string, title?: string, mimeType?: string }} sourceFields
 * @param {{ warnings?: string[] }} extraction - existing extraction (for warnings merge if needed)
 * @returns {object} Fields to spread onto extraction
 */
function buildExtractionTraceability(text, ingestionPath, sourceFields, extraction = {}) {
  const str = text == null || typeof text !== "string" ? "" : text;
  const tokenProbeHits = computeTokenProbeHits(str);
  const { numbers, sample } = getDetectedNumbersForProbe(str, DETECTED_NUMBERS_SAMPLE_SIZE);
  const out = {
    originalFileName: sourceFields?.filename ?? sourceFields?.name ?? sourceFields?.title ?? null,
    originalMimeType: sourceFields?.mimeType ?? null,
    ingestionPath,
    extractedTextLength: str.length,
    detectedNumberCount: numbers.length,
    detectedNumbersSample: sample,
    tokenProbeHits,
  };
  if (DIAG_EXTRACT_SAMPLES) {
    out.extractedTextSample = str.replace(/\s+/g, " ").trim().slice(0, 280);
  }
  return out;
}

/**
 * Detect file type from MIME (preferred) or file extension.
 * @returns {string|null} Normalised MIME type or null if unsupported.
 */
export function detectFileType(mimeType, filename = "") {
  const spreadsheet = canonicalSpreadsheetMime(filename, mimeType);
  if (spreadsheet) return spreadsheet;
  const mime = (mimeType && String(mimeType).trim().toLowerCase()) || "";
  if (Object.values(SUPPORTED_MIME_TYPES).includes(mime)) return mime;
  const ext = (filename && String(filename).trim().toLowerCase().replace(/^\.+/, "").split(".").pop()) || "";
  return EXT_TO_MIME[ext] || null;
}

/**
 * Normalise extracted text: collapse >2 newlines, trim, UTF-8 safe. Loss-minimising.
 * @param {string} text
 * @returns {string}
 */
export function normaliseExtractedText(text) {
  if (text == null || typeof text !== "string") return "";
  let out = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  if (!Buffer.isEncoding("utf8")) return out;
  try {
    Buffer.from(out, "utf8");
  } catch (_) {
    out = out.replace(/[\uFFFD]/g, "").replace(/[^\x00-\x7F\u0080-\uFFFF]/g, "");
  }
  return out;
}

/**
 * Meaningful char count for scanned detection: drop officeparser image placeholders.
 * @param {string} text
 * @returns {number}
 */
function meaningfulExtractedCharCount(text) {
  const str = text == null || typeof text !== "string" ? "" : text;
  return str
    .replace(/\[Image:[^\]]*\]/gi, "")
    .replace(/\s+/g, " ")
    .trim().length;
}

/**
 * Additive structure metadata from officeparser document-structure chunks (page/slide/sheet).
 * Not consumed by the matcher yet — present for drawer/navigation later.
 * @param {Array<{ text?: string, metadata?: Record<string, unknown>, startIndex?: number, endIndex?: number }>} chunks
 * @returns {{ pages: Array<{ page: number, text: string }>, slides: Array<{ slide: number, text: string }>, sheets: Array<{ sheet: string, text: string }> }}
 */
function buildStructureFromChunks(chunks) {
  const pages = [];
  const slides = [];
  const sheets = [];
  const list = Array.isArray(chunks) ? chunks : [];
  for (const c of list) {
    const md = c?.metadata && typeof c.metadata === "object" ? c.metadata : {};
    const text = typeof c?.text === "string" ? c.text : "";
    if (md.pageNumber != null && Number.isFinite(Number(md.pageNumber))) {
      pages.push({ page: Number(md.pageNumber), text });
    }
    if (md.slideNumber != null && Number.isFinite(Number(md.slideNumber))) {
      slides.push({ slide: Number(md.slideNumber), text });
    }
    if (typeof md.sheetName === "string" && md.sheetName.trim()) {
      sheets.push({ sheet: md.sheetName.trim(), text });
    }
  }
  return { pages, slides, sheets };
}

/**
 * Extract text from a file buffer by MIME type via officeparser (OCR disabled).
 * X1.1b: Returns extraction-health metadata (fileType, method, textLength, numLines, hasCurrencyToken, hasDigits, warnings).
 * Additive: `structure` (page/slide/sheet) and `status` (`ok` | `unsupported_scanned`).
 * @param {Buffer} fileBuffer
 * @param {string} mimeType - Normalised MIME (from detectFileType).
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<{ text: string, extraction: { fileType: string, method: string, textLength: number, numLines: number, hasCurrencyToken: boolean, hasDigits: boolean, warnings: string[], status: "ok"|"unsupported_scanned", structure: { pages: object[], slides: object[], sheets: object[] } } }>}
 */
function extractSpreadsheet(fileBuffer, type, options) {
  const started = Date.now();
  const result = spreadsheetToText({
    buffer: fileBuffer,
    fileName: typeof options.fileName === "string" ? options.fileName : "",
    mimeType: typeof options.mimeType === "string" ? options.mimeType : "",
  });
  if (result.tooLarge) {
    const err = new Error("spreadsheet_too_large");
    err.figures = result.tooLarge.figures;
    throw err;
  }
  const text = typeof result.text === "string" ? result.text : "";
  const marked = markPageFurniture(text);
  const extraction = computeExtractionHealth(marked.text, type, "sheetjs");
  extraction.furnitureLineIndexes = marked.furnitureLineIndexes;
  extraction.textConvertMs = Date.now() - started;
  extraction.chunkConvertMs = 0;
  extraction.structure = { pages: [], slides: [], sheets: [] };
  extraction.spreadsheet = result.summary;
  extraction.meaningfulTextLength = marked.text.trim().length;
  extraction.scannedNearEmptyChars = SCANNED_NEAR_EMPTY_CHARS;
  if (!marked.text.trim()) {
    if (!extraction.warnings.includes("unsupported_scanned")) extraction.warnings.push("unsupported_scanned");
    extraction.status = "unsupported_scanned";
  } else {
    extraction.status = "ok";
  }
  return { text: marked.text, extraction };
}

export async function extractTextFromSource(fileBuffer, mimeType, options = {}) {
  const timeoutMs = options.timeoutMs ?? EXTRACTION_TIMEOUT_MS;
  const type = MIME_TO_TYPE[mimeType] || mimeType?.split("/").pop()?.toLowerCase();

  if (SPREADSHEET_TYPES.has(type)) {
    return extractSpreadsheet(fileBuffer, type, { ...options, mimeType });
  }

  if (!["pdf", "docx", "pptx"].includes(type)) {
    throw new Error("unsupported_type");
  }

  const runWithTimeout = (promise) => {
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("extraction_timeout")), timeoutMs)
      ),
    ]);
  };

  const engine = resolvePdfEngine(options);
  const useDirectPdf = type === "pdf" && engine === "direct";

  let raw = "";
  let chunks = [];
  let textConvertMs = 0;
  let chunkConvertMs = 0;
  let method = "officeparser";
  let structureFromDirect = null;

  if (useDirectPdf) {
    const { extractPdfDirect } = await import("./extract-pdf-direct.mjs");
    const direct = await extractPdfDirect(fileBuffer, { timeoutMs });
    raw = typeof direct?.text === "string" ? direct.text : "";
    textConvertMs = Number.isFinite(direct?.textConvertMs) ? direct.textConvertMs : 0;
    chunkConvertMs = 0;
    method = "pdfjs-direct";
    if (isExtractStructureEnabled()) {
      structureFromDirect = {
        pages: Array.isArray(direct?.pages) ? direct.pages : [],
        slides: [],
        sheets: [],
      };
    }
  } else {
    const { OfficeConverter, terminateOcr } = await import("officeparser");
    const parseConfig = {
      ocr: false,
      extractAttachments: false,
      fileType: type,
    };

    let textRes;
    try {
      const tText = Date.now();
      try {
        textRes = await runWithTimeout(
          OfficeConverter.convert(fileBuffer, "text", { parseConfig })
        );
        textConvertMs = Date.now() - tText;
      } catch (e) {
        textConvertMs = Date.now() - tText;
        if (e?.message === "extraction_timeout") {
          const err = new Error("extraction_timeout");
          err.textConvertMs = textConvertMs;
          err.chunkConvertMs = 0;
          throw err;
        }
        throw e;
      }
      if (isExtractStructureEnabled()) {
        const tChunk = Date.now();
        try {
          const chunkRes = await runWithTimeout(
            OfficeConverter.convert(fileBuffer, "chunks", {
              parseConfig,
              generatorConfig: {
                chunksConfig: {
                  strategy: "document-structure",
                  includeMetadata: true,
                  stripWhitespace: false,
                },
              },
            })
          );
          chunkConvertMs = Date.now() - tChunk;
          chunks = Array.isArray(chunkRes?.value) ? chunkRes.value : [];
        } catch (_) {
          chunkConvertMs = Date.now() - tChunk;
          chunks = [];
        }
      } else {
        chunks = [];
        chunkConvertMs = 0;
      }
    } finally {
      // OCR is disabled, but officeparser may still retain worker handles; release them.
      try {
        await terminateOcr();
      } catch (_) {
        /* ignore */
      }
    }

    const rawValue = textRes?.value;
    raw =
      typeof rawValue === "string"
        ? rawValue
        : String(rawValue?.text ?? rawValue ?? "");
  }

  const afterFormatCleanup =
    type === "pdf" ? normalisePdfExtractedText(raw.trim()) : raw.trim();
  const marked = markPageFurniture(normaliseExtractedText(afterFormatCleanup));
  const text = marked.text;
  const structure = structureFromDirect || buildStructureFromChunks(chunks);
  const extraction = computeExtractionHealth(text, type, method);
  extraction.furnitureLineIndexes = marked.furnitureLineIndexes;
  extraction.textConvertMs = textConvertMs;
  extraction.chunkConvertMs = chunkConvertMs;
  const meaningfulLen = meaningfulExtractedCharCount(text);
  const unsupportedScanned = meaningfulLen < SCANNED_NEAR_EMPTY_CHARS;
  if (unsupportedScanned) {
    if (!extraction.warnings.includes("likely_scanned_pdf") && type === "pdf") {
      extraction.warnings.push("likely_scanned_pdf");
    }
    if (!extraction.warnings.includes("unsupported_scanned")) {
      extraction.warnings.push("unsupported_scanned");
    }
  }

  extraction.status = unsupportedScanned ? "unsupported_scanned" : "ok";
  extraction.structure = structure;
  extraction.scannedNearEmptyChars = SCANNED_NEAR_EMPTY_CHARS;
  extraction.meaningfulTextLength = meaningfulLen;

  return { text, extraction };
}

/**
 * X1.2b: Treat source as PDF if name/mime/type indicate PDF.
 * @param {{ name?: string, title?: string, filename?: string, mimeType?: string }} s
 * @returns {boolean}
 */
function isPdfSource(s) {
  if (!s || typeof s !== "object") return false;
  const name = String(s.name ?? s.title ?? s.filename ?? "");
  const mime = String(s.mimeType || "").toLowerCase();
  return /\.pdf$/i.test(name) || mime === "application/pdf";
}

/**
 * X1.2b: Inline text that looks like raw PDF bytes (invalid payload).
 * @param {string} text
 * @returns {boolean}
 */
export function looksLikeRawPdfBytes(text) {
  const str = typeof text === "string" ? text.trim() : "";
  return str.length >= 5 && str.slice(0, 5) === "%PDF-";
}

/**
 * B47: Inline text that looks like a ZIP / Office Open XML package (docx/pptx/xlsx).
 * True when text starts with the PK zip signature, or contains "[Content_Types].xml".
 * @param {string} text
 * @returns {boolean}
 */
export function looksLikeOfficeZipBytes(text) {
  const str = typeof text === "string" ? text : "";
  if (!str) return false;
  // ZIP local-file / empty-archive signatures (PK\x03\x04, PK\x05\x06, …)
  if (str.length >= 2 && str.charCodeAt(0) === 0x50 && str.charCodeAt(1) === 0x4b) return true;
  if (str.includes("[Content_Types].xml")) return true;
  return false;
}

/**
 * X1.3: PDF header signature in extracted text sample (first 200 chars).
 * @param {string} text
 * @returns {boolean}
 */
function pdfHeaderInSample(text) {
  const str = typeof text === "string" ? text : "";
  const sample = str.slice(0, 200);
  return sample.includes("%PDF-");
}

/**
 * X1.3: Printable character ratio (ASCII printable + tab/newline). Rounded to 3 dp.
 * @param {string} text
 * @returns {number|null} null if length 0
 */
function printableCharRatio(text) {
  const str = typeof text === "string" ? text : "";
  if (str.length === 0) return null;
  let printable = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if ((c >= 0x20 && c <= 0x7e) || c === 0x09 || c === 0x0a) printable++;
  }
  const ratio = printable / str.length;
  return Math.round(ratio * 1000) / 1000;
}

/**
 * X1.3: Compute guardrail status, reasons, and metrics for one source (deterministic).
 * @param {string} text - Extracted text
 * @param {{ extractedTextLength?: number, rawBytesLength?: number | null, fileType?: string, tokenProbeHits?: object, detectedNumberCount?: number }} [ext]
 * @returns {{ guardrailStatus: "OK"|"WARN"|"ERROR", guardrailReasons: string[], guardrailMetrics: object }}
 */
export function computeGuardrailForSource(text, ext = {}) {
  const str = typeof text === "string" ? text : "";
  const extractedTextLength = typeof ext.extractedTextLength === "number" ? ext.extractedTextLength : str.length;
  const rawBytesLength = typeof ext.rawBytesLength === "number" ? ext.rawBytesLength : null;
  const fileType = ext.fileType || "unknown";
  const isPdf = fileType === "pdf";
  const hits = ext.tokenProbeHits && typeof ext.tokenProbeHits === "object" ? ext.tokenProbeHits : {};
  const hasAnyDigits = Boolean(hits.hasAnyDigits);
  const hasCurrencySymbol = Boolean(hits.hasCurrencySymbol);
  const hasCompactMagnitude = Boolean(hits.hasCompactMagnitude);
  const detectedNumberCount = typeof ext.detectedNumberCount === "number" ? ext.detectedNumberCount : 0;

  const ratio = printableCharRatio(str);
  const reasons = [];

  // ERROR conditions
  if (pdfHeaderInSample(str)) reasons.push("pdf_header_leaked_into_text");
  if (isPdf && extractedTextLength < MIN_EXTRACT_LEN_PDF && rawBytesLength != null && rawBytesLength >= MIN_RAW_BYTES_FOR_EXPECTED_TEXT) {
    reasons.push("extract_too_short_for_pdf_size");
  }
  if (ratio != null && ratio < MIN_PRINTABLE_RATIO) reasons.push("extract_low_printable_ratio");

  const isError = reasons.length > 0;
  if (!isError) {
    // WARN conditions (between MIN_EXTRACT_LEN_PDF and MIN_EXTRACT_LEN_WARN_PDF = [500, 1200))
    if (isPdf && extractedTextLength >= MIN_EXTRACT_LEN_PDF && extractedTextLength < MIN_EXTRACT_LEN_WARN_PDF) {
      reasons.push("extract_suspiciously_short");
    }
    const expectNumeric = hasAnyDigits || hasCurrencySymbol || hasCompactMagnitude;
    if (expectNumeric && detectedNumberCount === 0) reasons.push("no_numbers_detected_despite_tokens");
  }

  const guardrailStatus = isError ? "ERROR" : (reasons.length > 0 ? "WARN" : "OK");
  const guardrailReasons = [...reasons].sort();

  const guardrailMetrics = {
    extractedTextLength,
    rawBytesLength: rawBytesLength ?? null,
    printableCharRatio: ratio,
    hasAnyDigits,
    hasCurrencySymbol,
    hasCompactMagnitude,
    detectedNumberCount,
  };

  return { guardrailStatus, guardrailReasons, guardrailMetrics };
}

/**
 * Prepare sources for pipeline: resolve contentBase64 + mimeType/filename to .text.
 * X1.1b: Attaches source.meta.extraction (fileType, method, textLength, numLines, hasCurrencyToken, hasDigits, warnings).
 * X1.2b: PDFs must be ingested as raw files only; reject inline_text PDF payloads (400-worthy).
 * Returns sourceIngestionWarning when PDF(s) have very low text; totalTextLowWarning when total text < MIN_TOTAL_TEXT.
 * @param {Array<{ id?: string, name?: string, title?: string, text?: string, contentBase64?: string, mimeType?: string, filename?: string }>} sources
 * @param {{ maxSizeBytes?: number, timeoutMs?: number }} [options]
 * @returns {Promise<{ sources: Array<{ id?: string, name?: string, title?: string, text: string, meta?: { extraction: object } }>, error?: { code: string, message: string }, warnings?: string[], sourceIngestionWarning?: string, totalTextLowWarning?: boolean }>}
 */
export async function prepareUploadedSourcesForPipeline(sources, options = {}) {
  const maxSizeBytes = options.maxSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
  const timeoutMs = options.timeoutMs ?? EXTRACTION_TIMEOUT_MS;
  const warnings = [];
  let anyPdfVeryLow = false;
  let totalTextLength = 0;

  if (!Array.isArray(sources)) {
    return { sources: [], error: { code: "invalid_sources", message: "sources must be an array" } };
  }

  const out = [];
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (!s || typeof s !== "object") {
      const extraction = computeExtractionHealth("", "txt", "inline");
      const x11f = buildExtractionTraceability("", "unknown", {}, extraction);
      extraction.warnings = [...(extraction.warnings || []), "missing_source_content"];
      out.push({
        id: null,
        name: "Untitled source",
        title: "Untitled source",
        text: "",
        publicationState: "unknown",
        meta: { extraction: { ...extraction, ...x11f } },
      });
      continue;
    }

    const hasText = typeof s.text === "string";
    const hasContent = typeof s.contentBase64 === "string" && s.contentBase64.length > 0;

    if (sourceIsHtml(s, hasText ? s.text : "")) {
      let html = hasText ? String(s.text) : "";
      if (!html.trim() && hasContent) {
        try {
          html = Buffer.from(s.contentBase64, "base64").toString("utf8");
        } catch {
          return {
            sources: out,
            error: { code: "invalid_base64", message: `Source ${i + 1}: invalid base64 content` },
          };
        }
      }
      if (!html.trim()) {
        return {
          sources: out,
          error: {
            code: "html_article_unreadable",
            message: `Source ${i + 1}: the web page had no article text. Upload the page again.`,
          },
        };
      }
      let article;
      try {
        article = extractArticleFromHtml(html);
      } catch (err) {
        return {
          sources: out,
          error: {
            code: "html_article_unreadable",
            message: `Source ${i + 1}: the web page had no article text. Upload the page again.`,
          },
        };
      }
      const markedInline = markPageFurniture(article);
      const extraction = computeExtractionHealth(markedInline.text, "txt", "html_article");
      extraction.furnitureLineIndexes = markedInline.furnitureLineIndexes;
      const x11f = buildExtractionTraceability(markedInline.text, "html_article", s, { ...extraction, warnings: extraction.warnings || [] });
      totalTextLength += article.length;
      out.push({
        ...s,
        text: article,
        contentBase64: undefined,
        name: s.name ?? s.title ?? "Untitled source",
        title: s.title ?? s.name ?? "Untitled source",
        publicationState: normalizePublicationState(s.publicationState),
        meta: { ...(s.meta || {}), extraction: { ...extraction, ...x11f, rawBytesLength: html.length } },
      });
      continue;
    }

    // X1.2b PART 3.1: If both raw file and inline text present for a PDF, raw_file wins — use buffer path only; ignore inline.
    const isPdf = isPdfSource(s);
    if (hasText && !hasContent) {
      const text = String(s.text);
      // X1.2b 2.2: Raw PDF bytes sniff — always reject
      if (looksLikeRawPdfBytes(text)) {
        return {
          sources: out,
          error: {
            code: "PDF_INLINE_TEXT_NOT_ALLOWED",
            message: "PDF sources must be uploaded as files (raw PDF). Inline text payload is not accepted.",
          },
        };
      }
      // B47: Office ZIP / OOXML bytes sniff — reject (must use contentBase64 → officeparser)
      if (looksLikeOfficeZipBytes(text)) {
        return {
          sources: out,
          error: {
            code: "OFFICE_INLINE_TEXT_NOT_ALLOWED",
            message:
              "DOCX/PPTX/XLSX sources must be uploaded as files (binary). Inline text payload is not accepted.",
          },
        };
      }
      // B568: a previous run already stored the extracted text. Use that string
      // verbatim so character offsets match the first run. Raw file bytes are
      // still rejected above. A PDF with inline text and no savedExtraction
      // flag is still rejected below.
      if (s.savedExtraction === true && text.trim()) {
        totalTextLength += text.length;
        out.push({
          ...s,
          text,
          contentBase64: undefined,
          name: s.name ?? s.title ?? "Untitled source",
          title: s.title ?? s.name ?? "Untitled source",
          publicationState: normalizePublicationState(s.publicationState),
          furnitureLineIndexes: Array.isArray(s.furnitureLineIndexes) ? s.furnitureLineIndexes : [],
          meta: {
            ...(s.meta || {}),
            extraction: { method: "saved_extraction", status: "ok", warnings: [] },
          },
        });
        continue;
      }
      // X1.2b 2.1: PDF presented as inline only (no file part) — reject
      if (isPdf) {
        return {
          sources: out,
          error: {
            code: "PDF_INLINE_TEXT_NOT_ALLOWED",
            message: "PDF sources must be uploaded as files (raw PDF). Inline text payload is not accepted.",
          },
        };
      }
      const markedInline = markPageFurniture(text);
      const extraction = computeExtractionHealth(markedInline.text, "txt", "inline");
      extraction.furnitureLineIndexes = markedInline.furnitureLineIndexes;
      const x11f = buildExtractionTraceability(markedInline.text, "inline_text", s, { ...extraction, warnings: extraction.warnings || [] });
      totalTextLength += text.length;
      out.push({
        ...s,
        text,
        name: s.name ?? s.title ?? "Untitled source",
        title: s.title ?? s.name ?? "Untitled source",
        publicationState: normalizePublicationState(s.publicationState),
        meta: { ...(s.meta || {}), extraction: { ...extraction, ...x11f, rawBytesLength: null } },
      });
      continue;
    }

    if (!hasContent) {
      const text = hasText ? String(s.text) : "";
      const markedInline = markPageFurniture(text);
      const extraction = computeExtractionHealth(markedInline.text, "txt", "inline");
      extraction.furnitureLineIndexes = markedInline.furnitureLineIndexes;
      const warningsOut = [...(extraction.warnings || [])];
      if (!hasText || !text.trim()) warningsOut.push("missing_source_content");
      const x11f = buildExtractionTraceability(text, hasText ? "inline_text" : "unknown", s, { ...extraction, warnings: warningsOut });
      totalTextLength += text.length;
      out.push({
        ...s,
        text,
        name: s.name ?? s.title ?? "Untitled source",
        title: s.title ?? s.name ?? "Untitled source",
        publicationState: normalizePublicationState(s.publicationState),
        meta: { ...(s.meta || {}), extraction: { ...extraction, warnings: warningsOut, ...x11f, rawBytesLength: null } },
      });
      continue;
    }

    let buffer;
    try {
      buffer = Buffer.from(s.contentBase64, "base64");
    } catch (e) {
      return {
        sources: out,
        error: { code: "invalid_base64", message: `Source ${i + 1}: invalid base64 content` },
      };
    }

    if (buffer.length > maxSizeBytes) {
      return {
        sources: out,
        error: {
          code: "file_too_large",
          message: `Source ${i + 1} exceeds max size (${maxSizeBytes} bytes)`,
        },
      };
    }

    // B603 F65: plain-text uploads decode via BOM / UTF-8 / Windows-1252 detection.
    {
      const nameHint = s.filename || s.name || s.title || "";
      const mimeHint = String(s.mimeType || "").toLowerCase();
      const isPlainText = !spreadsheetKind(nameHint, mimeHint)
        && (mimeHint === "text/plain" || /\.txt$/i.test(nameHint));
      if (isPlainText) {
        const decoded = decodeTextBytes(buffer);
        const markedInline = markPageFurniture(decoded);
        const extraction = computeExtractionHealth(markedInline.text, "txt", "raw_file");
        extraction.furnitureLineIndexes = markedInline.furnitureLineIndexes;
        const x11f = buildExtractionTraceability(markedInline.text, "raw_file", s, {
          ...extraction,
          warnings: extraction.warnings || [],
        });
        totalTextLength += markedInline.text.length;
        out.push({
          ...s,
          text: markedInline.text,
          contentBase64: undefined,
          name: s.name ?? s.title ?? "Untitled source",
          title: s.title ?? s.name ?? "Untitled source",
          publicationState: normalizePublicationState(s.publicationState),
          meta: {
            ...(s.meta || {}),
            extraction: { ...extraction, ...x11f, rawBytesLength: buffer.length, encoding: "detected" },
          },
        });
        continue;
      }
    }

    const mimeType = detectFileType(s.mimeType, s.filename || s.name || s.title);
    // X1.2: PDF-specific size guard (MAX_PDF_MB). Return clear non-500 error.
    if (mimeType === SUPPORTED_MIME_TYPES.PDF && buffer.length > MAX_PDF_BYTES) {
      return {
        sources: out,
        error: {
          code: "pdf_too_large",
          message: `PDF too large to process (limit: ${MAX_PDF_MB} MB).`,
        },
      };
    }
    if (!mimeType) {
      return {
        sources: out,
        error: {
          code: "unsupported_type",
          message: UNSUPPORTED_UPLOAD_MESSAGE,
        },
      };
    }

    let extracted;
    try {
      extracted = await extractTextFromSource(buffer, mimeType, {
        timeoutMs,
        pdfEngine: options.pdfEngine,
        fileName: s.filename || s.name || s.title || "",
      });
    } catch (e) {
      if (e?.message === "spreadsheet_too_large") {
        return {
          sources: out,
          error: {
            code: "spreadsheet_too_large",
            message: spreadsheetTooLargeMessage(e.figures),
          },
        };
      }
      const msg = e?.message === "extraction_timeout" ? "extraction_timeout" : (e?.message || "extraction_failed");
      return {
        sources: out,
        error: {
          code: msg,
          message: `Source ${i + 1}: ${msg}`,
          textConvertMs: Number.isFinite(e?.textConvertMs) ? e.textConvertMs : 0,
          chunkConvertMs: Number.isFinite(e?.chunkConvertMs) ? e.chunkConvertMs : 0,
        },
      };
    }

    const text = extracted?.text != null ? String(extracted.text) : "";
    const extraction = extracted?.extraction || computeExtractionHealth(text, MIME_TO_TYPE[mimeType] || "txt", "extract");
    const method = extraction?.method || "extract";
    // X1.2b PART 3.1: If both raw_file and inline text were present for this PDF, raw_file took precedence — record it
    const extractionWarnings = [...(extraction.warnings || [])];
    if (mimeType === SUPPORTED_MIME_TYPES.PDF && hasText) {
      extractionWarnings.push("pdf_inline_text_ignored");
    }
    const x11f = buildExtractionTraceability(text, "raw_file", { filename: s.filename, name: s.name, title: s.title, mimeType: s.mimeType }, { ...extraction, warnings: extractionWarnings });
    totalTextLength += text.length;

    // X1.2: One line per PDF when parsed server-side (authoritative raw_file path)
    if (mimeType === SUPPORTED_MIME_TYPES.PDF) {
      const name = s.name ?? s.title ?? s.filename ?? "unknown";
      const sizeMB = (buffer.length / (1024 * 1024)).toFixed(2);
      console.log("[X1.2][PDF_RAW]", { name, bytes: buffer.length, sizeMB, extractedLen: text.length, method });
    }

    if (extraction.fileType === "pdf" && (extraction.warnings.includes("very_low_text") || extraction.warnings.includes("empty_text"))) {
      anyPdfVeryLow = true;
    }
    if (text.length === 0) {
      warnings.push(`Source ${i + 1} (${s.name || s.title || "Untitled"}): extracted text is empty`);
    }

    out.push({
      ...s,
      text,
      name: s.name ?? s.title ?? "Untitled source",
      title: s.title ?? s.name ?? "Untitled source",
      publicationState: normalizePublicationState(s.publicationState),
      meta: { ...(s.meta || {}), extraction: { ...extraction, warnings: extractionWarnings, ...x11f, rawBytesLength: buffer.length } },
    });
  }

  let sourceIngestionWarning;
  if (anyPdfVeryLow) {
    sourceIngestionWarning = "One or more PDF sources produced very low extracted text. Results may be incomplete.";
  }
  const totalTextLowWarning = totalTextLength < MIN_TOTAL_TEXT;

  // X1.1c: Expose thresholds for Review response meta.extractionHealth
  const thresholds = {
    minTextLenPdf: MIN_TEXT_LEN_PDF,
    veryLowTextLenPdf: VERY_LOW_TEXT_LEN_PDF,
    minTotalTextLen: MIN_TOTAL_TEXT,
  };

  return {
    sources: out,
    thresholds,
    ...(warnings.length > 0 ? { warnings } : {}),
    ...(sourceIngestionWarning ? { sourceIngestionWarning } : {}),
    ...(totalTextLowWarning ? { totalTextLowWarning: true } : {}),
  };
}
