import PDFDocument from "pdfkit";
import { draftFlow, exportBlocks, sourceDetail } from "./export-blocks.mjs";
import { EXPORT_STYLE, fontName, mmToPt } from "./export-style.mjs";

function gap(size) {
  return size * (EXPORT_STYLE.body.lineHeight - 1);
}

function indentPt() {
  return EXPORT_STYLE.layout.indentPt;
}

function contentBottom(doc, margin) {
  return doc.page.height - margin - Math.max(18, EXPORT_STYLE.pageNumber.size * 2);
}

function ensureRoom(doc, margin, needed) {
  if (doc.y + needed > contentBottom(doc, margin)) doc.addPage();
}

function textHeight(doc, text, width, size, weight = "regular", italic = false) {
  return doc.font(fontName(weight, italic)).fontSize(size)
    .heightOfString(String(text || " "), { width, lineGap: gap(size) });
}

function plainWasText(text) {
  return String(text || "").replace(/~~/g, "");
}

function wasSegments(text, spans) {
  if (Array.isArray(spans) && spans.length) {
    return spans.map((span) => ({
      text: typeof span?.text === "string" ? span.text : "",
      struck: span?.struck === true,
    })).filter((span) => span.text);
  }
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

function paintWasText(doc, text, spans, x, y, width, size, color) {
  const parts = wasSegments(text, spans);
  const plain = parts.length ? parts.map((part) => part.text).join("") : plainWasText(text);
  const fill = color || EXPORT_STYLE.body.color;
  if (!parts.some((part) => part.struck === true)) {
    doc.font(fontName("regular")).fontSize(size).fillColor(fill)
      .text(plain, x, y, { width, lineGap: gap(size) });
    return;
  }
  parts.forEach((part, index) => {
    const last = index === parts.length - 1;
    const opts = {
      width,
      continued: !last,
      strike: part.struck === true,
      lineGap: gap(size),
    };
    doc.font(fontName("regular")).fontSize(size)
      .fillColor(part.struck === true ? EXPORT_STYLE.lineRef.color : EXPORT_STYLE.body.color);
    if (index === 0) doc.text(part.text, x, y, opts);
    else doc.text(part.text, opts);
  });
}

function drawTick(doc, x, y) {
  const size = EXPORT_STYLE.tick.sizePt;
  doc.save();
  doc.strokeColor(EXPORT_STYLE.tick.color).lineWidth(1.2).lineCap("round").lineJoin("round");
  doc.moveTo(x, y + size * 0.55).lineTo(x + size * 0.35, y + size * 0.85).lineTo(x + size, y + size * 0.2).stroke();
  doc.restore();
}

function drawDot(doc, x, y, color) {
  doc.save();
  doc.circle(x + 3, y + 5, 2.4).fill(color);
  doc.restore();
}

function markGapPt() {
  return EXPORT_STYLE.layout.markGapPt;
}

function drawSummaryMark(doc, mark, textX, y) {
  const gap = markGapPt();
  if (mark === "tick") {
    drawTick(doc, textX - gap - EXPORT_STYLE.tick.sizePt, y + 1);
    return;
  }
  const radius = 2.4;
  drawDot(doc, textX - gap - radius - 3, y, EXPORT_STYLE.verdict[mark] || EXPORT_STYLE.verdict.grey);
}

export function summaryCountMark(row, summary) {
  const text = String(row || "");
  if (!text || /^•\s/.test(text)) return "";
  if (summary && text === summary.facts) return "tick";
  if (/\bconflicts? with the source\b|\b(?:is|are) not in the source\b/.test(text)) return "red";
  if (/\bgo(?:es)? beyond the source\b/.test(text)) return "amber";
  if (/\binconsistenc/.test(text) || /\bmixed messages?\b/.test(text)) return "grey";
  return "";
}

function drawCardBox(doc, x, y, w, h, tone) {
  const radius = EXPORT_STYLE.card.radiusPt;
  const edge = EXPORT_STYLE.verdict[tone] || EXPORT_STYLE.verdict.green;
  doc.save();
  doc.roundedRect(x, y, w, h, radius).clip();
  doc.rect(x, y, EXPORT_STYLE.card.edgePt, h).fill(edge);
  doc.restore();
  doc.roundedRect(x, y, w, h, radius)
    .lineWidth(EXPORT_STYLE.card.outlineWidthPt)
    .strokeColor(EXPORT_STYLE.card.outline)
    .stroke();
}

function cardInner(doc, margin) {
  const width = doc.page.width - margin * 2;
  const x = margin + EXPORT_STYLE.card.edgePt + EXPORT_STYLE.card.padPt;
  const innerW = width - EXPORT_STYLE.card.edgePt - EXPORT_STYLE.card.padPt * 2;
  return { width, x, innerW };
}

function measureCardPieces(doc, block, innerW) {
  const size = EXPORT_STYLE.body.size;
  const pieces = [];
  const push = (kind, extra, height) => pieces.push({ kind, height, ...extra });
  if (block.number) {
    push("number", { text: block.number }, textHeight(doc, block.number, innerW, EXPORT_STYLE.lineRef.size) + 2);
  }
  push("statement", { text: block.statement }, textHeight(doc, block.statement, innerW, size, "bold") + 4);
  if (block.evidenceStatus) {
    const line = `Evidence  ${block.evidenceStatus}`;
    push("evidence", { status: block.evidenceStatus }, textHeight(doc, line, innerW, size) + 3);
  }
  if (block.reason) {
    const reasonW = innerW - indentPt();
    push("reason", { text: block.reason }, textHeight(doc, block.reason, reasonW, size) + 4);
  }
  if (block.statusConfirmedLine) {
    push("body", { text: block.statusConfirmedLine }, textHeight(doc, block.statusConfirmedLine, innerW, size) + 2);
  }
  if (Array.isArray(block.passageGroups) && block.passageGroups.length) {
    for (const group of block.passageGroups) {
      if (group.role === "support") {
        push("label", { text: "Source" }, textHeight(doc, "Source", innerW, EXPORT_STYLE.lineRef.size) + 2);
        for (const passage of group.passages) {
          const badge = passage.number != null && String(passage.number).trim() !== "" ? `[${passage.number}] ` : "";
          const text = `${badge}${passage.text}`;
          push("passage", { passage, text }, textHeight(doc, text, innerW - indentPt(), size, "regular", true) + 3);
        }
      } else {
        for (const passage of group.passages) {
          const badge = passage.number != null && String(passage.number).trim() !== "" ? `[${passage.number}] ` : "";
          const heading = String(group.heading || "").replace(/:$/, "");
          const text = `${heading}: ${badge}${passage.text}`;
          push("passage", { passage, text }, textHeight(doc, text, innerW - indentPt(), size, "regular", true) + 3);
        }
      }
    }
  } else {
    if (Array.isArray(block.passages) && block.passages.length) {
      push("label", { text: "Source" }, textHeight(doc, "Source", innerW, EXPORT_STYLE.lineRef.size) + 2);
      for (const passage of block.passages) {
        const badge = passage.number != null && String(passage.number).trim() !== "" ? `[${passage.number}] ` : "";
        const text = `${badge}${passage.text}`;
        push("passage", { passage, text }, textHeight(doc, text, innerW - indentPt(), size, "regular", true) + 3);
      }
    }
    if (block.also?.text) {
      const badge = block.also.number != null && String(block.also.number).trim() !== "" ? `[${block.also.number}] ` : "";
      const heading = String(block.also.heading || "").replace(/:$/, "");
      const text = `${heading}: ${badge}${block.also.text}`;
      push("passage", { passage: block.also, text }, textHeight(doc, text, innerW - indentPt(), size, "regular", true) + 3);
    }
  }
  if (block.proposedChange) {
    const pad = EXPORT_STYLE.card.proposedPadPt;
    const labelH = textHeight(doc, "Proposed change", innerW - pad * 2, EXPORT_STYLE.lineRef.size);
    const bodyH = textHeight(doc, block.proposedChange, innerW - pad * 2, size);
    push("proposed", { text: block.proposedChange }, labelH + bodyH + pad * 2 + 6);
  }
  const paintGroup = (group) => {
    if (!group?.label) return;
    push("label", { text: group.label }, textHeight(doc, group.label, innerW, size, "bold") + 2);
    for (const row of group.rows || []) {
      const rowW = innerW - indentPt() - 10;
      push("pair", { row }, textHeight(doc, plainWasText(row.text), rowW, size) + 2);
    }
  };
  paintGroup(block.consistency);
  paintGroup(block.mixed);
  for (const note of block.notes || []) {
    const rowW = innerW - indentPt() - 10;
    push("pair", { row: note }, textHeight(doc, note.text, rowW, size) + 2);
    if (note.suggestion) push("body", { text: note.suggestion }, textHeight(doc, note.suggestion, innerW, size) + 2);
  }
  if (block.cleanLine) {
    push("clean", { text: block.cleanLine }, textHeight(doc, block.cleanLine, innerW - indentPt(), size) + 6);
  }
  return pieces;
}

function paintCardPiece(doc, piece, x, y, innerW) {
  const size = EXPORT_STYLE.body.size;
  const lineGap = gap(size);
  if (piece.kind === "number") {
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.lineRef.size).fillColor(EXPORT_STYLE.lineRef.color)
      .text(piece.text, x, y, { width: innerW, lineGap: gap(EXPORT_STYLE.lineRef.size) });
    return;
  }
  if (piece.kind === "statement") {
    doc.font(fontName("bold")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
      .text(piece.text, x, y, { width: innerW, lineGap });
    return;
  }
  if (piece.kind === "evidence") {
    doc.font(fontName("bold")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
      .text("Evidence", x, y, { continued: true, lineGap });
    doc.font(fontName("regular")).fillColor(EXPORT_STYLE.body.color)
      .text(`  ${piece.status}`, { lineGap });
    return;
  }
  if (piece.kind === "reason") {
    const start = y;
    doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
      .text(piece.text, x + indentPt(), y, { width: innerW - indentPt(), lineGap });
    doc.moveTo(x + 1, start).lineTo(x + 1, doc.y).strokeColor(EXPORT_STYLE.passage.rule)
      .lineWidth(EXPORT_STYLE.passage.ruleWidthPt).stroke();
    return;
  }
  if (piece.kind === "label") {
    const bold = piece.text !== "Source";
    doc.font(fontName(bold ? "bold" : "regular")).fontSize(bold ? size : EXPORT_STYLE.lineRef.size)
      .fillColor(bold ? EXPORT_STYLE.body.color : EXPORT_STYLE.lineRef.color)
      .text(piece.text, x, y, { width: innerW, lineGap: gap(bold ? size : EXPORT_STYLE.lineRef.size) });
    return;
  }
  if (piece.kind === "passage") {
    const start = y;
    const passage = piece.passage || {};
    const text = piece.text;
    const strikeAt = passage.strike && text.includes(passage.strike) ? text.indexOf(passage.strike) : -1;
    doc.font(fontName("regular", true)).fontSize(size).fillColor(EXPORT_STYLE.body.color);
    if (strikeAt >= 0) {
      const before = text.slice(0, strikeAt);
      const after = text.slice(strikeAt + passage.strike.length);
      if (before) doc.text(before, x + indentPt(), start, { width: innerW - indentPt(), continued: true, lineGap });
      doc.text(passage.strike, before ? undefined : x + indentPt(), before ? undefined : start, {
        width: innerW - indentPt(),
        continued: true,
        strike: true,
        lineGap,
      });
      doc.text(`${after}${passage.notGoverning ? " not governing" : ""}`, { width: innerW - indentPt(), lineGap });
    } else {
      doc.text(text, x + indentPt(), start, { width: innerW - indentPt(), lineGap });
    }
    return;
  }
  if (piece.kind === "proposed") {
    const pad = EXPORT_STYLE.card.proposedPadPt;
    const labelH = textHeight(doc, "Proposed change", innerW - pad * 2, EXPORT_STYLE.lineRef.size);
    const bodyH = textHeight(doc, piece.text, innerW - pad * 2, size);
    const boxH = labelH + bodyH + pad * 2;
    doc.save();
    doc.roundedRect(x, y, innerW, boxH, 3).fill(EXPORT_STYLE.card.proposedFill);
    doc.restore();
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.lineRef.size).fillColor(EXPORT_STYLE.lineRef.color)
      .text("Proposed change", x + pad, y + pad, { width: innerW - pad * 2, lineGap: gap(EXPORT_STYLE.lineRef.size) });
    doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
      .text(piece.text, x + pad, y + pad + labelH, { width: innerW - pad * 2, lineGap });
    doc.y = y + boxH;
    return;
  }
  if (piece.kind === "pair") {
    const markX = x + indentPt();
    if (piece.row?.tick === true) drawTick(doc, markX, y + 1);
    else {
      doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
        .text(EXPORT_STYLE.bullet, markX, y, { width: 10, lineGap });
    }
    paintWasText(
      doc,
      piece.row.text,
      piece.row.spans,
      markX + 10,
      y,
      innerW - indentPt() - 10,
      size,
      piece.row?.status === "stale" ? EXPORT_STYLE.lineRef.color : EXPORT_STYLE.body.color,
    );
    return;
  }
  if (piece.kind === "clean") {
    doc.moveTo(x, y).lineTo(x + innerW, y).strokeColor(EXPORT_STYLE.card.outline).lineWidth(0.5).stroke();
    drawTick(doc, x, y + 5);
    doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.lineRef.color)
      .text(piece.text, x + indentPt(), y + 4, { width: innerW - indentPt(), lineGap });
    return;
  }
  doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
    .text(piece.text, x, y, { width: innerW, lineGap });
}

function pieceText(piece) {
  if (piece.kind === "pair") return plainWasText(piece.row?.text || "");
  if (piece.kind === "evidence") return String(piece.status || "");
  return String(piece.text || "");
}

function pieceWidth(piece, innerW) {
  if (piece.kind === "reason" || piece.kind === "passage") return innerW - indentPt();
  if (piece.kind === "pair") return innerW - indentPt() - 10;
  if (piece.kind === "proposed") return innerW - EXPORT_STYLE.card.proposedPadPt * 2;
  return innerW;
}

function pieceFont(piece) {
  if (piece.kind === "statement") return { size: EXPORT_STYLE.body.size, weight: "bold", italic: false };
  if (piece.kind === "passage") return { size: EXPORT_STYLE.body.size, weight: "regular", italic: true };
  if (piece.kind === "number" || piece.kind === "label") {
    return { size: EXPORT_STYLE.lineRef.size, weight: "regular", italic: false };
  }
  return { size: EXPORT_STYLE.body.size, weight: "regular", italic: false };
}

function fittingPrefix(doc, text, width, maxH, font) {
  const parts = String(text || "").split(/(\s+)/);
  if (!parts.length || !String(text || "").trim()) return { head: String(text || ""), tail: "" };
  let lo = 1;
  let hi = parts.length;
  let best = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const chunk = parts.slice(0, mid).join("");
    const height = textHeight(doc, chunk, width, font.size, font.weight, font.italic);
    if (height <= maxH) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const head = parts.slice(0, best).join("").trimEnd();
  const tail = parts.slice(best).join("").trimStart();
  return { head: head || parts[0], tail: head ? tail : parts.slice(1).join("").trimStart() };
}

function continuationPiece(piece, text) {
  if (piece.kind === "pair") return { ...piece, row: { ...piece.row, text }, height: 0 };
  return { ...piece, text, height: 0 };
}

function paintCard(doc, block) {
  const margin = mmToPt(EXPORT_STYLE.page.marginMm);
  const { width, x, innerW } = cardInner(doc, margin);
  const pieces = measureCardPieces(doc, block, innerW);
  const pad = EXPORT_STYLE.card.padPt;
  const total = pad * 2 + pieces.reduce((sum, piece) => sum + piece.height, 0);
  const freshCapacity = contentBottom(doc, margin) - margin;
  // Keep a card on one page when the whole box fits on a fresh page.
  if (total <= freshCapacity && doc.y + total > contentBottom(doc, margin)) doc.addPage();
  else ensureRoom(doc, margin, pad * 2 + (pieces[0]?.height || sizeFallback()));

  let pageTop = doc.y;
  let y = pageTop + pad;
  const closeBox = (bottom) => {
    drawCardBox(doc, margin, pageTop, width, Math.max(bottom - pageTop, pad * 2), block.tone);
  };
  const startNewPage = () => {
    closeBox(Math.min(contentBottom(doc, margin), Math.max(y + pad, pageTop + pad * 2)));
    doc.addPage();
    pageTop = doc.y;
    y = pageTop + pad;
  };

  for (const original of pieces) {
    let piece = original;
    while (piece) {
      const room = contentBottom(doc, margin) - y - pad;
      if (piece.height <= room) {
        paintCardPiece(doc, piece, x, y, innerW);
        y = Math.max(doc.y, y + piece.height);
        break;
      }
      const font = pieceFont(piece);
      const minLine = font.size * EXPORT_STYLE.body.lineHeight + 4;
      if (room < minLine) {
        startNewPage();
        continue;
      }
      const widthForPiece = pieceWidth(piece, innerW);
      const maxH = Math.max(font.size * EXPORT_STYLE.body.lineHeight, room - 4);
      const split = fittingPrefix(doc, pieceText(piece), widthForPiece, maxH, font);
      if (!split.tail) {
        paintCardPiece(doc, piece, x, y, innerW);
        y = Math.max(doc.y, y + piece.height);
        break;
      }
      const head = continuationPiece(piece, split.head);
      head.height = textHeight(doc, split.head, widthForPiece, font.size, font.weight, font.italic) + 4;
      paintCardPiece(doc, head, x, y, innerW);
      y = Math.max(doc.y, y + head.height);
      startNewPage();
      piece = continuationPiece(piece, split.tail);
      piece.height = textHeight(doc, split.tail, widthForPiece, font.size, font.weight, font.italic) + 4;
    }
  }
  closeBox(y + pad);
  doc.x = margin;
  doc.y = y + pad + EXPORT_STYLE.card.gapPt;
}

function sizeFallback() {
  return EXPORT_STYLE.body.size * 2;
}

function paint(doc, block, next) {
  const margin = mmToPt(EXPORT_STYLE.page.marginMm);
  const width = doc.page.width - margin * 2;
  if (block.kind === "card") {
    paintCard(doc, block);
    return;
  }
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
    doc.x = margin;
    doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
      .text("Sources reviewed: ", margin, doc.y, { continued: true, width, lineGap: gap(EXPORT_STYLE.body.size) });
    block.names.forEach((name, index) => {
      const last = index === block.names.length - 1;
      doc.font(fontName("regular", true)).text(name, { continued: !last, lineGap: gap(EXPORT_STYLE.body.size) });
      if (!last) doc.font(fontName("regular")).text(", ", { continued: true });
    });
    return;
  }
  if (block.kind === "title") {
    doc.x = margin;
    doc.font(fontName(EXPORT_STYLE.title.weight)).fontSize(EXPORT_STYLE.title.size).fillColor(EXPORT_STYLE.title.color)
      .text(block.text, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.title.size) });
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
      || nextKind === "body" || nextKind === "source" || nextKind === "cardHeading" || nextKind === "card";
    if (keep) {
      const headingH = EXPORT_STYLE.section.size * EXPORT_STYLE.body.lineHeight
        + EXPORT_STYLE.section.spaceBefore + EXPORT_STYLE.section.spaceAfter;
      const follow = nextKind === "summary" || nextKind === "howToRead"
        ? EXPORT_STYLE.body.size * 6
        : EXPORT_STYLE.body.size * 3;
      ensureRoom(doc, margin, headingH + follow);
    }
    doc.moveDown(EXPORT_STYLE.section.spaceBefore / EXPORT_STYLE.body.size);
    doc.x = margin;
    doc.font(fontName(EXPORT_STYLE.section.weight)).fontSize(EXPORT_STYLE.section.size).fillColor(EXPORT_STYLE.section.color)
      .text(block.text, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.section.size) });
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
      : [
        block.title,
        ...(block.labels || []),
        block.disclaimer,
      ].filter(Boolean);
    const pairIndent = indentPt();
    if (block.kind === "howToRead") {
      const keepRows = rows.slice(0, 4);
      const keepH = keepRows.reduce((sum, row, index) => {
        const size = EXPORT_STYLE.body.size;
        return sum + doc.font(index === 0 ? fontName(EXPORT_STYLE.summary.labelWeight) : fontName("regular"))
          .fontSize(size)
          .heightOfString(row, { width, lineGap: gap(size) });
      }, EXPORT_STYLE.howToReadShade.padPt * 2 + 10);
      if (doc.y + keepH > contentBottom(doc, margin)) doc.addPage();
      doc.moveDown(0.4);
      doc.moveTo(margin, doc.y).lineTo(margin + width, doc.y)
        .strokeColor(EXPORT_STYLE.card.outline).lineWidth(0.6).stroke();
      doc.moveDown(0.5);
      const shadeTop = doc.y;
      const shadePad = EXPORT_STYLE.howToReadShade.padPt;
      const shadeH = rows.reduce((sum, row, index) => {
        const italic = index === rows.length - 1;
        const size = italic ? EXPORT_STYLE.disclaimer.size : EXPORT_STYLE.body.size;
        const bullet = index > 0 && index < rows.length - 1;
        const painted = bullet ? `${EXPORT_STYLE.bullet} ${row}` : row;
        const textWidth = bullet ? width - shadePad * 2 - pairIndent : width - shadePad * 2;
        return sum + doc.font(index === 0 ? fontName(EXPORT_STYLE.summary.labelWeight) : fontName("regular", italic))
          .fontSize(size)
          .heightOfString(painted, { width: textWidth, lineGap: gap(size) });
      }, shadePad * 2);
      const maxShade = Math.max(24, contentBottom(doc, margin) - shadeTop);
      doc.save();
      doc.roundedRect(margin, shadeTop, width, Math.min(shadeH, maxShade), 4).fill(EXPORT_STYLE.howToReadShade.fill);
      doc.restore();
      doc.y = shadeTop + shadePad;
      rows.forEach((row, index) => {
        const italic = index === rows.length - 1;
        const size = italic ? EXPORT_STYLE.disclaimer.size : EXPORT_STYLE.body.size;
        const bullet = index > 0 && index < rows.length - 1;
        const textX = margin + shadePad + (bullet ? pairIndent : 0);
        const textWidth = width - shadePad * 2 - (bullet ? pairIndent : 0);
        const painted = bullet ? `${EXPORT_STYLE.bullet} ${row}` : row;
        const needed = doc.font(fontName("regular")).fontSize(size).heightOfString(painted, { width: textWidth, lineGap: gap(size) });
        ensureRoom(doc, margin, needed);
        if (bullet) {
          doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
            .text(painted, textX, doc.y, { width: textWidth, lineGap: gap(size) });
        } else {
          doc.font(index === 0 ? fontName(EXPORT_STYLE.summary.labelWeight) : fontName("regular", italic))
            .fontSize(size)
            .fillColor(italic ? EXPORT_STYLE.disclaimer.color : EXPORT_STYLE.body.color)
            .text(row, margin + shadePad, doc.y, { width: width - shadePad * 2, lineGap: gap(size) });
        }
      });
      doc.y += shadePad;
      doc.moveDown(0.4);
      return;
    }
    rows.forEach((row, index) => {
      const italic = false;
      const size = EXPORT_STYLE.body.size;
      const pair = /^•\s/.test(row);
      const body = pair ? row.replace(/^•\s/, "") : row;
      const mark = pair ? "" : summaryCountMark(row, block.summary);
      const textWidth = pair ? width - pairIndent - 10 : width;
      const painted = pair ? plainWasText(body) : body;
      const needed = doc.font(fontName("regular")).fontSize(size).heightOfString(painted, { width: textWidth, lineGap: gap(size) });
      ensureRoom(doc, margin, needed + 2);
      if (pair) {
        const resolved = /resolved by the accepted change/i.test(painted) || /: resolved\./i.test(painted);
        const y = doc.y;
        if (resolved) drawTick(doc, margin + pairIndent, y + 1);
        else {
          doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
            .text(EXPORT_STYLE.bullet, margin + pairIndent, y, { width: 10, lineGap: gap(size) });
        }
        paintWasText(doc, body, null, margin + pairIndent + 10, y, textWidth, size);
      } else if (mark) {
        const y = doc.y;
        drawSummaryMark(doc, mark, margin, y);
        doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
          .text(row, margin, y, { width: textWidth, lineGap: gap(size) });
      } else {
        doc.font(fontName("regular", italic))
          .fontSize(size)
          .fillColor(EXPORT_STYLE.body.color)
          .text(row, margin, doc.y, { width, lineGap: gap(size) });
      }
      doc.y += 2;
    });
    doc.moveDown(0.4);
    return;
  }
  if (block.kind === "draft") {
    const events = draftFlow(block.sentences, block.fullDraft || "");
    const lineGap = gap(EXPORT_STYLE.body.size);
    const marginX = mmToPt(EXPORT_STYLE.page.marginMm);
    const startX = marginX;
    doc.x = marginX;
    const size = EXPORT_STYLE.body.size;
    const draftText = typeof block.fullDraft === "string"
      ? block.fullDraft
      : (Array.isArray(block.sentences) ? block.sentences.map((row) => row?.text || "").join("") : "");
    void draftText;
    const textWidthForDraft = doc.page.width - marginX * 2;
    const shadeH = Math.min(
      draftPaintHeight(doc, events, textWidthForDraft, size, lineGap) + 6,
      contentBottom(doc, margin) - doc.y,
    );
    if (shadeH > 8) {
      doc.save();
      doc.rect(marginX, doc.y, textWidthForDraft, shadeH).fill(EXPORT_STYLE.draftShade.fill);
      doc.restore();
    }
    let pending = [];
    let pendingBreaks = 0;
    const paintSeg = (seg, continued) => {
      if (seg.kind === "marker") {
        const bodyLine = doc.font(fontName("regular")).fontSize(size).currentLineHeight(true) + lineGap;
        const markerLine = doc.fontSize(EXPORT_STYLE.superscript.size).currentLineHeight(true);
        doc.fillColor(EXPORT_STYLE.superscript.color)
          .text(` ${seg.text}`, { continued, lineGap: Math.max(0, bodyLine - markerLine) });
        return;
      }
      doc.font(fontName("regular")).fontSize(size).fillColor(EXPORT_STYLE.body.color)
        .text(seg.text || " ", { continued, lineGap });
    };
    const flushLine = () => {
      if (!pending.length) return;
      const yBefore = doc.y;
      pending.forEach((seg, index) => paintSeg(seg, index < pending.length - 1));
      doc.x = startX;
      const minAdvance = size * 1.15;
      if (doc.y < yBefore + minAdvance) doc.y = yBefore + minAdvance;
      pending = [];
    };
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
    const indent = indentPt();
    const badge = block.number != null && String(block.number).trim() !== "" ? `[${block.number}] ` : "";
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
    const status = sourceDetail(block);
    doc.x = margin;
    doc.font(fontName("bold")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.body.color)
      .text(`${badge}${block.name}`, margin, doc.y, {
        continued: Boolean(status),
        width,
        lineGap: gap(EXPORT_STYLE.body.size),
      });
    if (status) {
      doc.font(fontName("regular")).fillColor(EXPORT_STYLE.body.color)
        .text(` · ${status}`, { width, lineGap: gap(EXPORT_STYLE.body.size) });
    }
    if (block.summary) {
      doc.font(fontName("regular")).fontSize(EXPORT_STYLE.body.size).fillColor(EXPORT_STYLE.lineRef.color)
        .text(block.summary, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.body.size) });
    }
    if (block.description) {
      doc.font(fontName("regular")).fillColor(EXPORT_STYLE.body.color)
        .text(`Description: ${block.description}`, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.body.size) });
    }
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
    .text(block.text, margin, doc.y, { width, lineGap: gap(EXPORT_STYLE.body.size) });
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
    pending += event.kind === "marker" ? ` ${event.text || ""}` : (event.text || "");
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
