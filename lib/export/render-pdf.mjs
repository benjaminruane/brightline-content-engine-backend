import PDFDocument from "pdfkit";
import { draftFlow, exportBlocks, sourceDetail } from "./export-blocks.mjs";
import { EXPORT_STYLE, fontName, mmToPt } from "./export-style.mjs";

function gap(size) {
  return size * (EXPORT_STYLE.body.lineHeight - 1);
}

function contentBottom(doc, margin) {
  return doc.page.height - margin - Math.max(18, EXPORT_STYLE.pageNumber.size * 2);
}

function ensureRoom(doc, margin, needed) {
  if (doc.y + needed > contentBottom(doc, margin)) doc.addPage();
}

function paint(doc, block, next) {
  const margin = mmToPt(EXPORT_STYLE.page.marginMm);
  const width = doc.page.width - margin * 2;
  if (block.kind === "cardHeading") {
    const statementSpace = EXPORT_STYLE.body.size * 4 + EXPORT_STYLE.cardHeading.size * 2;
    ensureRoom(doc, margin, statementSpace);
    const dot = mmToPt(EXPORT_STYLE.cardHeading.dotMm);
    const color = EXPORT_STYLE.verdict[block.tone] || EXPORT_STYLE.verdict.green;
    const y = doc.y + EXPORT_STYLE.layout.headingLiftPt;
    doc.circle(margin + dot / 2, y + dot / 2, dot / 2).fill(color);
    doc.fillColor(EXPORT_STYLE.cardHeading.color)
      .font(fontName(EXPORT_STYLE.cardHeading.weight))
      .fontSize(EXPORT_STYLE.cardHeading.size)
      .text(block.text, margin + dot + EXPORT_STYLE.layout.dotGapPt, y, { width: width - dot - EXPORT_STYLE.layout.dotGapPt, lineGap: gap(EXPORT_STYLE.cardHeading.size) });
    doc.x = margin;
    doc.moveDown(EXPORT_STYLE.layout.afterCard);
    return;
  }
  if (block.kind === "cardLabel") {
    doc.x = margin;
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.lineRef.size).fillColor(EXPORT_STYLE.lineRef.color)
      .text(block.text, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.lineRef.size) });
    return;
  }
  if (block.kind === "titleSources") {
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
      .text("Sources reviewed: ", { continued: true, lineGap: gap(EXPORT_STYLE.body.size) });
    block.names.forEach((name, index) => {
      const last = index === block.names.length - 1;
      doc.font(fontName("regular", true)).text(name, { continued: !last, lineGap: gap(EXPORT_STYLE.body.size) });
      if (!last) doc.font(fontName("regular")).text(", ", { continued: true });
    });
    return;
  }
  if (block.kind === "title") {
    doc.font(fontName(EXPORT_STYLE.title.weight)).fontSize(EXPORT_STYLE.title.size).fillColor(EXPORT_STYLE.title.color)
      .text(block.text, { lineGap: gap(EXPORT_STYLE.title.size) });
    return;
  }
  if (block.kind === "assessmentPill") {
    const color = EXPORT_STYLE.verdict[block.tone] || EXPORT_STYLE.verdict.green;
    const padX = EXPORT_STYLE.assessmentPill.padX;
    const padY = EXPORT_STYLE.assessmentPill.padY;
    const size = EXPORT_STYLE.body.size;
    const textW = doc.font(fontName("bold")).fontSize(size).widthOfString(block.text) + padX * 2;
    const textH = size + padY * 2;
    ensureRoom(doc, margin, textH + 6);
    const x = margin;
    const y = doc.y;
    doc.save();
    doc.roundedRect(x, y, textW, textH, EXPORT_STYLE.assessmentPill.radius).fill(color);
    doc.fillColor(EXPORT_STYLE.assessmentPill.text).font(fontName("bold")).fontSize(size)
      .text(block.text, x + padX, y + padY, { width: textW - padX * 2, lineGap: 0 });
    doc.restore();
    doc.y = y + textH + 8;
    return;
  }
  if (block.kind === "spacer") {
    doc.moveDown(Number(block.size) || 1);
    return;
  }
  if (block.kind === "heading") {
    const nextKind = next?.kind || "";
    const keep = nextKind === "summary" || nextKind === "howToRead" || nextKind === "draft"
      || nextKind === "body" || nextKind === "source" || nextKind === "cardHeading";
    if (keep) {
      const headingH = EXPORT_STYLE.section.size * EXPORT_STYLE.body.lineHeight
        + EXPORT_STYLE.section.spaceBefore + EXPORT_STYLE.section.spaceAfter;
      const follow = nextKind === "summary" || nextKind === "howToRead"
        ? EXPORT_STYLE.body.size * 6
        : EXPORT_STYLE.body.size * 3;
      ensureRoom(doc, margin, headingH + follow);
    }
    doc.moveDown(EXPORT_STYLE.section.spaceBefore / EXPORT_STYLE.body.size);
    doc.font(fontName(EXPORT_STYLE.section.weight)).fontSize(EXPORT_STYLE.section.size).fillColor(EXPORT_STYLE.section.color)
      .text(block.text, { lineGap: gap(EXPORT_STYLE.section.size) });
    doc.moveDown(EXPORT_STYLE.section.spaceAfter / EXPORT_STYLE.body.size);
    return;
  }
  if (block.kind === "summary" || block.kind === "howToRead") {
    const rows = block.kind === "summary"
      ? (Array.isArray(block.rows) ? block.rows : [
        block.summary?.readiness,
        block.summary?.facts,
        ...(block.summary?.counts || []),
        ...(Array.isArray(block.summary?.sourceDates) ? block.summary.sourceDates : []),
        block.summary?.houseStyle,
        block.summary?.editorial,
      ].filter(Boolean))
      // B602 F24: bullets in How to read this review.
      : [
        block.title,
        ...(block.labels || []).map((label) => `• ${label}`),
        block.disclaimer,
      ].filter(Boolean);
    const pairIndent = 14;
    if (block.kind === "howToRead") {
      // B726: keep the heading with at least its first three bullets.
      const keepRows = rows.slice(0, 4);
      const keepH = keepRows.reduce((sum, row, index) => {
        const size = EXPORT_STYLE.body.size;
        return sum + doc.font(index === 0 ? fontName(EXPORT_STYLE.summary.labelWeight) : fontName("regular"))
          .fontSize(size)
          .heightOfString(row, { width, lineGap: gap(size) });
      }, 0);
      if (doc.y + keepH > contentBottom(doc, margin)) doc.addPage();
    }
    rows.forEach((row, index) => {
      const italic = block.kind === "howToRead" && index === rows.length - 1;
      const size = italic ? EXPORT_STYLE.disclaimer.size : EXPORT_STYLE.body.size;
      const pair = block.kind === "summary" && /^•\s/.test(row);
      const textWidth = pair ? width - pairIndent : width;
      const needed = doc.font(fontName("regular")).fontSize(size).heightOfString(row, { width: textWidth, lineGap: gap(size) });
      ensureRoom(doc, margin, needed);
      doc.font(index === 0 ? fontName(EXPORT_STYLE.summary.labelWeight) : fontName("regular", italic))
        .fontSize(size)
        .fillColor(italic ? EXPORT_STYLE.disclaimer.color : EXPORT_STYLE.body.color)
        .text(row, margin + (pair ? pairIndent : 0), doc.y, { width: textWidth, lineGap: gap(size) });
    });
    doc.moveDown(0.4);
    return;
  }
  if (block.kind === "draft") {
    // B595 / F11. One continued run per line; last segment uses continued:false.
    // "\n" starts a new line; "\n\n" adds the paragraph gap. No overlapping lines.
    const events = draftFlow(block.sentences, block.fullDraft || "");
    const lineGap = gap(EXPORT_STYLE.body.size);
    const marginX = mmToPt(EXPORT_STYLE.page.marginMm);
    // B604: every paragraph starts where the first one does (later ones drifted left).
    const startX = doc.x;
    const size = EXPORT_STYLE.body.size;
    // B602 F24: light shaded background behind the draft text.
    const draftText = typeof block.fullDraft === "string"
      ? block.fullDraft
      : (Array.isArray(block.sentences) ? block.sentences.map((row) => row?.text || "").join("") : "");
    const textWidthForDraft = doc.page.width - marginX * 2;
    const shadeH = Math.min(
      draftPaintHeight(doc, events, textWidthForDraft, size, lineGap) + 6,
      contentBottom(doc, margin) - doc.y,
    );
    if (shadeH > 8) {
      doc.save();
      doc.rect(margin - 4, doc.y - 4, width + 8, shadeH).fill(EXPORT_STYLE.draftShade.fill);
      doc.restore();
    }
    let pending = [];
    let pendingBreaks = 0;
    const paintSeg = (seg, continued) => {
      if (seg.kind === "marker") {
        // B604: a marker that wraps to a new line must advance a full body line,
        // or the next line is drawn over the one above (Aldermoor PDF overlap).
        const bodyLine = doc.font(fontName("regular")).fontSize(size).currentLineHeight(true) + lineGap;
        const markerLine = doc.fontSize(EXPORT_STYLE.superscript.size).currentLineHeight(true);
        doc.fillColor(EXPORT_STYLE.superscript.color)
          .text(seg.text, { continued, lineGap: Math.max(0, bodyLine - markerLine) });
        return;
      }
      doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
        .text(seg.text || " ", { continued, lineGap });
    };
    const flushLine = () => {
      if (!pending.length) return;
      const yBefore = doc.y;
      // B726: close the run on the last segment. A trailing space after a full
      // line used to wrap and leave a blank line after S3.
      pending.forEach((seg, index) => paintSeg(seg, index < pending.length - 1));
      doc.x = startX;
      // B726: only lift Y when paint failed to advance. Measuring the body
      // without the marker used to invent a wrap and leave a blank line.
      const minAdvance = size * 1.15;
      if (doc.y < yBefore + minAdvance) doc.y = yBefore + minAdvance;
      pending = [];
    };
    // B598: one break = new line; two or more = paragraph gap (~0.7 line).
    const paragraphGap = () => {
      doc.x = startX;
      doc.font(fontName("regular")).fontSize(size);
      doc.moveDown(0.7);
    };
    for (const event of events) {
      if (event.kind === "break") {
        flushLine();
        pendingBreaks += 1;
        continue;
      }
      if (pendingBreaks >= 2) {
        paragraphGap();
      }
      pendingBreaks = 0;
      pending.push(event);
    }
    flushLine();
    if (pendingBreaks >= 2) paragraphGap();
    doc.moveDown(EXPORT_STYLE.layout.afterSentence);
    return;
  }
  if (block.kind === "quote") {
    doc.x = margin;
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
      .text(`"${block.text}"`, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.body.size) });
    return;
  }
  if (block.kind === "passage" || block.kind === "also") {
    const indent = mmToPt(EXPORT_STYLE.passage.indentMm);
    // B613: badges are letters ([A], [B], ...). Numbers from older exports still print.
    const badge = block.number != null && String(block.number).trim() !== "" ? `[${block.number}] ` : "";
    // B608: also-appears keeps its heading and the same badge the screen shows.
    const body = String(block.text || block.inline || "").replace(/\s*\(lines?\s+\d+(?:\s+to\s+\d+)?\)\s*$/i, "").trim();
    const text = block.kind === "also"
      ? `${block.heading}: ${badge}${body}`
      : `${badge}${body}`;
    const start = doc.y;
    const strikeAt = block.strike && text.includes(block.strike) ? text.indexOf(block.strike) : -1;
    if (strikeAt >= 0) {
      const before = text.slice(0, strikeAt);
      const after = text.slice(strikeAt + block.strike.length);
      doc.font(fontName("regular", true)).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color);
      if (before) doc.text(before, margin + indent, start, { width: width - indent, continued: true, lineGap: gap(EXPORT_STYLE.body.size) });
      doc.text(block.strike, before ? undefined : margin + indent, before ? undefined : start, {
        width: width - indent,
        continued: true,
        strike: true,
        lineGap: gap(EXPORT_STYLE.body.size),
      });
      doc.text(`${after}${block.notGoverning ? " not governing" : ""}`, { width: width - indent, lineGap: gap(EXPORT_STYLE.body.size) });
    } else {
      doc.font(fontName("regular", true)).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
        .text(text, margin + indent, start, { width: width - indent, lineGap: gap(EXPORT_STYLE.body.size) });
    }
    const end = doc.y;
    doc.moveTo(margin + 1, start).lineTo(margin + 1, end).strokeColor(EXPORT_STYLE.passage.rule).lineWidth(EXPORT_STYLE.passage.ruleWidthPt).stroke();
    doc.x = margin;
    return;
  }
  if (block.kind === "source") {
    const badge = block.number != null && String(block.number).trim() !== ""
      ? `${block.number}. `
      : "";
    doc.font(fontName("regular", true)).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
      .text(`${badge}${block.name}`, { lineGap: gap(EXPORT_STYLE.body.size) });
    if (block.summary) {
      doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.lineRef.color)
        .text(block.summary, { lineGap: gap(EXPORT_STYLE.body.size) });
    }
    if (block.description) doc.font(fontName("regular")).text(block.description, { lineGap: gap(EXPORT_STYLE.body.size) });
    const detail = sourceDetail(block);
    if (detail) doc.font(fontName("regular")).text(detail, { lineGap: gap(EXPORT_STYLE.body.size) });
    doc.moveDown(EXPORT_STYLE.layout.afterSource);
    return;
  }
  if (block.kind === "disclaimer") return;
  if (block.kind === "titleLine") {
    const text = String(block.text || "");
    doc.x = margin;
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color);
    const lineGap = gap(EXPORT_STYLE.body.size);
    if (text.includes(" · ")) {
      const items = text.split(" · ");
      let line = items[0];
      for (let i = 1; i < items.length; i += 1) {
        const next = `${line} · ${items[i]}`;
        if (doc.widthOfString(next) <= width) {
          line = next;
        } else {
          doc.text(line, margin, doc.y, { width, lineGap });
          line = items[i];
        }
      }
      doc.text(line, margin, doc.y, { width, lineGap });
      return;
    }
    doc.text(text, margin, doc.y, { width, lineGap });
    return;
  }
  if (block.kind === "concern") {
    const label = typeof block.label === "string" && block.label.trim() ? `${block.label.trim()}: ` : "";
    doc.x = margin;
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
      .text(`${label}${block.text}`, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.body.size) });
    if (typeof block.suggestion === "string" && block.suggestion.trim()) {
      doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
        .text(block.suggestion.trim(), margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.body.size) });
    }
    return;
  }
  doc.x = margin;
  doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
    .text(block.text, { lineGap: gap(EXPORT_STYLE.body.size) });
}

/** Height the draft painter will use, from the same flow events. */
function draftPaintHeight(doc, events, textWidth, size, lineGap) {
  const lineH = size * EXPORT_STYLE.body.lineHeight;
  let pending = "";
  let pendingBreaks = 0;
  let height = 0;
  const flush = () => {
    if (!pending) return;
    doc.font(fontName("regular")).fontSize(size);
    const ink = doc.heightOfString(pending, { width: textWidth, lineGap });
    const lines = Math.max(1, Math.round(ink / Math.max(lineH, 1)));
    height += Math.max(ink, lines * lineH, size * 1.15);
    pending = "";
  };
  for (const event of Array.isArray(events) ? events : []) {
    if (event.kind === "break") {
      flush();
      pendingBreaks += 1;
      continue;
    }
    if (pendingBreaks >= 2) height += lineH * 0.7;
    pendingBreaks = 0;
    pending += event.text || "";
  }
  flush();
  if (pendingBreaks >= 2) height += lineH * 0.7;
  return height;
}

function fileInfo(properties = {}) {
  const source = properties && typeof properties === "object" ? properties : {};
  const info = {};
  if (source.title) info.Title = source.title;
  if (source.subject) info.Subject = source.subject;
  if (source.author) info.Author = source.author;
  if (source.keywords) info.Keywords = source.keywords;
  if (source.creator) info.Creator = source.creator;
  return info;
}

/**
 * Write page numbers inside the bottom margin without letting PDFKit open a new page.
 * Footer .text() below maxY is what created the blank "Page n of k" pages.
 */
function paintFooters(doc, document, margin, footerBand) {
  const range = doc.bufferedPageRange();
  const pageCount = range.count;
  for (let i = 0; i < pageCount; i += 1) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    if (i > 0 && document.header) {
      doc.font(fontName("regular")).fontSize(EXPORT_STYLE.running.size).fillColor(EXPORT_STYLE.running.color)
        .text(document.header, margin, margin * EXPORT_STYLE.layout.headerBand, {
          width: doc.page.width - margin * 2,
          lineBreak: false,
        });
    }
    const label = `Page ${i + 1} of ${pageCount}`;
    const y = doc.page.height - margin - footerBand + 4;
    const exported = typeof document?.title?.exported === "string" ? document.title.exported.trim() : "";
    if (exported) {
      doc.font(fontName("regular")).fontSize(EXPORT_STYLE.pageNumber.size).fillColor(EXPORT_STYLE.pageNumber.color)
        .text(exported, margin, y, {
          width: doc.page.width - margin * 2 - 80,
          align: "left",
          lineBreak: false,
          height: EXPORT_STYLE.pageNumber.size + 2,
        });
    }
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.pageNumber.size).fillColor(EXPORT_STYLE.pageNumber.color)
      .text(label, margin, y, {
        width: doc.page.width - margin * 2,
        align: "right",
        lineBreak: false,
        height: EXPORT_STYLE.pageNumber.size + 2,
      });
    doc.page.margins.bottom = savedBottom;
  }
  return pageCount;
}

export function renderPdf(document, sections) {
  const blocks = exportBlocks(document, sections);
  const margin = mmToPt(EXPORT_STYLE.page.marginMm);
  // Keep page numbers inside the bottom margin band so footer .text() cannot open a blank page.
  const footerBand = Math.max(18, EXPORT_STYLE.pageNumber.size * 2);
  const doc = new PDFDocument({
    size: EXPORT_STYLE.page.size,
    margins: { top: margin, right: margin, bottom: margin + footerBand, left: margin },
    bufferPages: true,
    compress: EXPORT_STYLE.compress,
    info: fileInfo(document.properties),
  });
  const chunks = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  for (let i = 0; i < blocks.length; i += 1) {
    paint(doc, blocks[i], blocks[i + 1]);
  }
  paintFooters(doc, document, margin, footerBand);
  doc.end();
  return finished;
}

/** Content page count after render. Used by tests to assert no footer-only pages. */
export async function renderPdfPageCount(document, sections) {
  const blocks = exportBlocks(document, sections);
  const margin = mmToPt(EXPORT_STYLE.page.marginMm);
  const footerBand = Math.max(18, EXPORT_STYLE.pageNumber.size * 2);
  const doc = new PDFDocument({
    size: EXPORT_STYLE.page.size,
    margins: { top: margin, right: margin, bottom: margin + footerBand, left: margin },
    bufferPages: true,
    compress: EXPORT_STYLE.compress,
    info: fileInfo(document.properties),
  });
  const chunks = [];
  doc.on("data", (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    doc.on("end", () => resolve({ buffer: Buffer.concat(chunks), pageCount: null }));
    doc.on("error", reject);
  });
  for (let i = 0; i < blocks.length; i += 1) {
    paint(doc, blocks[i], blocks[i + 1]);
  }
  const beforeFooters = doc.bufferedPageRange().count;
  const afterFooters = paintFooters(doc, document, margin, footerBand);
  doc.end();
  const { buffer } = await finished;
  return { buffer, contentPages: beforeFooters, pageCount: afterFooters, footerOnlyPages: afterFooters - beforeFooters };
}
