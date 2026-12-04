import { withCors } from "../lib/http/with-cors.mjs";
import { applyCors } from "../lib/http/frontend-origins.mjs";
import { rememberAccount, requireAccount } from "../lib/auth/require-account.mjs";
import { prepareUploadedSourcesForPipeline } from "../lib/extract-text-from-source.mjs";
import { reportRouteFailure } from "../lib/problem-events.mjs";
import { unreadableFileMessage } from "../lib/unreadable-source.mjs";
import { decodeSourceText } from "../lib/ingest/text-encoding.mjs";
import { spreadsheetKind } from "../lib/spreadsheet-to-text.mjs";

const NO_TEXT = "This file had no text to read.";


async function handler(req, res) {
  if (applyCors(req, res, { methods: "GET,POST,OPTIONS" })) return;
  const account = await requireAccount(req, res);
  if (!account) return;
  rememberAccount(account);
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const name = typeof body.name === "string" ? body.name : "draft-upload";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "text/plain";
  const text = typeof body.text === "string" ? body.text : "";
  const contentBase64 = typeof body.contentBase64 === "string" ? body.contentBase64 : "";
  const isText = !spreadsheetKind(name, mimeType) && (mimeType === "text/plain" || /\.txt$/i.test(name));

  // B603 F65: prefer bytes + encoding detection for .txt uploads.
  if (isText && contentBase64) {
    const decoded = decodeSourceText({ name, mimeType, contentBase64 });
    if (decoded.trim()) return res.status(200).json({ ok: true, text: decoded });
  }
  if (isText && text.trim()) {
    return res.status(200).json({ ok: true, text });
  }
  if (isText) {
    const message = unreadableFileMessage(name);
    await reportRouteFailure({
      account,
      route: "extract-draft-text",
      req,
      status: 200,
      error: message,
    });
    return res.status(200).json({ ok: false, text: "", unreadable: true, message });
  }

  const routeStartedAt = Date.now();
  try {
    // B322. Ordinary requests cannot select a PDF engine. Env PDF_ENGINE stays the switch.
    const prepared = await prepareUploadedSourcesForPipeline(
      [
        {
          id: "assess_draft_upload",
          name,
          title: name,
          type: "file",
          mimeType,
          contentBase64,
        },
      ]
    );
    if (prepared?.error) {
      const message = typeof prepared.error.message === "string" && prepared.error.message.trim()
        ? prepared.error.message.trim()
        : unreadableFileMessage(name);
      await reportRouteFailure({
        account,
        route: "extract-draft-text",
        req,
        status: 200,
        error: message,
        startedAt: routeStartedAt,
      });
      return res.status(200).json({ ok: false, text: "", unreadable: true, message, status: null });
    }
    const row = Array.isArray(prepared?.sources) ? prepared.sources[0] : null;
    const extractedText = typeof row?.text === "string" ? row.text : "";
    const status = row?.meta?.extraction?.status ?? null;
    const furnitureLineIndexes = Array.isArray(row?.meta?.extraction?.furnitureLineIndexes)
      ? row.meta.extraction.furnitureLineIndexes
      : [];
    const spreadsheet = row?.meta?.extraction?.spreadsheet;
    if (!extractedText.trim()) {
      const fileType = row?.meta?.extraction?.fileType;
      const scannedKind = fileType === "pdf" || fileType === "docx" || fileType === "pptx"
        || fileType === "xlsx" || fileType === "xlsm" || fileType === "xls"
        || /\.(pdf|docx|pptx|xlsx|xlsm|xls)$/i.test(name);
      const message = scannedKind ? unreadableFileMessage(name) : NO_TEXT;
      await reportRouteFailure({
        account,
        route: "extract-draft-text",
        req,
        status: 200,
        error: message,
        startedAt: routeStartedAt,
      });
      return res.status(200).json({ ok: false, text: "", unreadable: true, message, status });
    }
    return res.status(200).json({
      ok: true,
      text: extractedText,
      status,
      furnitureLineIndexes,
      ...(spreadsheet && typeof spreadsheet === "object" ? { spreadsheet } : {}),
    });
  } catch (err) {
    await reportRouteFailure({
      account,
      route: "extract-draft-text",
      req,
      status: 200,
      error: err?.message || "Could not extract draft text",
      startedAt: routeStartedAt,
    });
    return res.status(200).json({ ok: false, text: "", status: null, error: err?.message || "Could not extract draft text" });
  }
}

export default withCors(handler, {});
