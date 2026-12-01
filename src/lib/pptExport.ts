import {
  type DeckData,
  type DeckSlide,
  type DeckTheme,
  splitDeckForExport,
} from "./pptDeck";

// 16:9 layout geometry in inches (identical in PptxGenJS LAYOUT_16x9 and jsPDF)
const SLIDE_W = 10.0;
const SLIDE_H = 5.625;
const MARGIN_X = 0.6;
const CONTENT_W = SLIDE_W - MARGIN_X * 2; // 8.8"
const FOOTER_Y = 5.22;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const num = Number.parseInt(clean, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Standard Type1 PDF fonts (Helvetica, Times) only reliably encode WinAnsi/Latin-1.
 * Normalize punctuation & symbols so PDF text wraps and renders cleanly without mojibake.
 */
export function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "-")
    .replace(/[\u2192\u2794]/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u2260/g, "!=")
    .replace(/\u00A0/g, " ")
    // Replace remaining characters outside printable ASCII + Latin-1 supplement cleanly
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function makeFileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 56);
  return slug || "ideahub-presentation";
}

function addFooterMeta(
  slideNumber: number,
  totalSlides: number,
  deckTitle: string,
): string {
  const shortTitle = deckTitle.length > 52 ? `${deckTitle.slice(0, 49).trimEnd()}...` : deckTitle;
  return `${shortTitle}   |   ${slideNumber} / ${totalSlides}`;
}

export async function buildPptxInstance(rawDeck: DeckData, theme: DeckTheme) {
  const deck = splitDeckForExport(rawDeck);
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_16x9";
  pptx.title = deck.title;
  if (deck.subtitle) pptx.subject = deck.subtitle;

  const total = deck.slides.length;

  deck.slides.forEach((s: DeckSlide, idx: number) => {
    const slide = pptx.addSlide();

    if (s.kind === "title") {
      slide.background = { color: theme.titleSlideBgHex };
      // Subtle top & left structural rule
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: SLIDE_W,
        h: 0.12,
        fill: { color: theme.accentHex },
        line: { color: theme.accentHex },
      });

      slide.addText(s.title, {
        x: MARGIN_X,
        y: 1.35,
        w: CONTENT_W,
        h: 1.5,
        fontFace: theme.pptxHeadingFont,
        fontSize: 30,
        bold: true,
        color: theme.titleSlideTextHex,
        valign: "top",
        wrap: true,
      });

      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x: MARGIN_X,
          y: 2.95,
          w: CONTENT_W,
          h: 0.9,
          fontFace: theme.pptxBodyFont,
          fontSize: 16,
          color: theme.titleSlideSubHex,
          valign: "top",
          wrap: true,
        });
      }

      if (s.bullets.length > 0) {
        slide.addText(
          s.bullets.map((b) => ({
            text: b,
            options: { breakLine: true },
          })),
          {
            x: MARGIN_X,
            y: 4.0,
            w: CONTENT_W,
            h: 1.0,
            fontFace: theme.pptxBodyFont,
            fontSize: 12,
            color: theme.titleSlideSubHex,
            lineSpacingMultiple: 1.25,
            valign: "top",
            wrap: true,
          },
        );
      }

      slide.addText(addFooterMeta(idx + 1, total, deck.title), {
        x: MARGIN_X,
        y: FOOTER_Y,
        w: CONTENT_W,
        h: 0.25,
        fontFace: theme.pptxBodyFont,
        fontSize: 9,
        color: theme.titleSlideSubHex,
        align: "right",
      });
    } else {
      slide.background = { color: theme.bgHex };

      // Clean top accent band
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: SLIDE_W,
        h: 0.08,
        fill: { color: theme.accentHex },
        line: { color: theme.accentHex },
      });

      // Slide title (bounded height)
      slide.addText(s.title, {
        x: MARGIN_X,
        y: 0.3,
        w: CONTENT_W,
        h: 0.78,
        fontFace: theme.pptxHeadingFont,
        fontSize: 22,
        bold: true,
        color: theme.textHex,
        valign: "top",
        wrap: true,
      });

      let bodyStartY = 1.22;
      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x: MARGIN_X,
          y: 1.06,
          w: CONTENT_W,
          h: 0.36,
          fontFace: theme.pptxBodyFont,
          fontSize: 12,
          color: theme.mutedHex,
          valign: "top",
          wrap: true,
        });
        bodyStartY = 1.5;
      }

      // Hairline divider
      slide.addShape(pptx.ShapeType.line, {
        x: MARGIN_X,
        y: bodyStartY - 0.1,
        w: CONTENT_W,
        h: 0,
        line: { color: theme.borderHex, width: 1 },
      });

      if (s.kind === "table" && s.table && s.table.headers.length >= 2) {
        let tableY = bodyStartY + 0.04;
        if (s.bullets.length > 0) {
          slide.addText(s.bullets[0], {
            x: MARGIN_X,
            y: bodyStartY + 0.02,
            w: CONTENT_W,
            h: 0.38,
            fontFace: theme.pptxBodyFont,
            fontSize: 12,
            color: theme.mutedHex,
            wrap: true,
          });
          tableY = bodyStartY + 0.46;
        }

        const colCount = s.table.headers.length;
        const colW = CONTENT_W / colCount;
        const tableRows = [
          s.table.headers.map((h) => ({
            text: h,
            options: {
              bold: true,
              fill: { color: theme.tableHeaderBgHex },
              color: theme.tableHeaderTextHex,
              fontSize: 11,
              fontFace: theme.pptxBodyFont,
              valign: "middle" as const,
            },
          })),
          ...s.table.rows.map((row, rowIdx) =>
            row.map((cell) => ({
              text: cell,
              options: {
                fill: { color: rowIdx % 2 === 1 ? theme.tableAltRowHex : theme.bgHex },
                color: theme.textHex,
                fontSize: 10.5,
                fontFace: theme.pptxBodyFont,
                valign: "middle" as const,
              },
            })),
          ),
        ];

        slide.addTable(tableRows, {
          x: MARGIN_X,
          y: tableY,
          w: CONTENT_W,
          colW: Array.from({ length: colCount }, () => colW),
          border: { type: "solid", color: theme.borderHex, pt: 0.75 },
          margin: [0.06, 0.08, 0.06, 0.08],
          autoPage: false,
        });
      } else if (s.bullets.length > 0) {
        const bodyH = SLIDE_H - 0.55 - bodyStartY;
        const isAgenda = s.kind === "agenda";
        slide.addText(
          s.bullets.map((b, bIdx) => ({
            text: isAgenda ? `${String(bIdx + 1).padStart(2, "0")}.  ${b}` : b,
            options: {
              bullet: isAgenda ? false : { code: "2022" },
              breakLine: true,
              paraSpaceAfter: 9,
            },
          })),
          {
            x: isAgenda ? MARGIN_X : MARGIN_X + 0.08,
            y: bodyStartY + 0.06,
            w: isAgenda ? CONTENT_W : CONTENT_W - 0.12,
            h: bodyH,
            fontFace: theme.pptxBodyFont,
            fontSize: 14,
            color: theme.textHex,
            lineSpacingMultiple: 1.25,
            valign: "top",
            wrap: true,
          },
        );
      }

      slide.addText(addFooterMeta(idx + 1, total, deck.title), {
        x: MARGIN_X,
        y: FOOTER_Y,
        w: CONTENT_W,
        h: 0.25,
        fontFace: theme.pptxBodyFont,
        fontSize: 9,
        color: theme.mutedHex,
        align: "right",
      });
    }

    if (s.notes) {
      slide.addNotes(s.notes);
    }
  });

  return { pptx, deck };
}

export async function exportDeckToPptx(rawDeck: DeckData, theme: DeckTheme): Promise<string> {
  const { pptx, deck } = await buildPptxInstance(rawDeck, theme);
  const fileName = `${makeFileSlug(deck.title)}.pptx`;
  await pptx.writeFile({ fileName });
  return fileName;
}

export async function buildPdfDocument(rawDeck: DeckData, theme: DeckTheme) {
  const deck = splitDeckForExport(rawDeck);
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "in",
    format: [SLIDE_W, SLIDE_H],
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 0.6;
  const contentW = pageW - marginX * 2;
  const footerY = pageH - 0.34;
  const maxBodyBottomY = footerY - 0.2;

  const paintPageBackground = (hex: string) => {
    const [r, g, b] = hexToRgb(hex);
    doc.setFillColor(r, g, b);
    doc.rect(0, 0, pageW, pageH, "F");
  };

  const paintTopBar = (heightIn: number) => {
    const [r, g, b] = hexToRgb(theme.accentHex);
    doc.setFillColor(r, g, b);
    doc.rect(0, 0, pageW, heightIn, "F");
  };

  const drawFooter = (pageNum: number, totalPagesEstimate: number, isDarkSlide: boolean) => {
    const [r, g, b] = hexToRgb(isDarkSlide ? theme.titleSlideSubHex : theme.mutedHex);
    doc.setFont(theme.pdfBodyFont, "normal");
    doc.setFontSize(9);
    doc.setTextColor(r, g, b);
    const label = sanitizePdfText(addFooterMeta(pageNum, totalPagesEstimate, deck.title));
    doc.text(label, pageW - marginX, footerY, { align: "right" });
  };

  const totalSlides = deck.slides.length;

  deck.slides.forEach((s, idx) => {
    if (idx > 0) {
      doc.addPage([SLIDE_W, SLIDE_H], "landscape");
    }

    if (s.kind === "title") {
      paintPageBackground(theme.titleSlideBgHex);
      paintTopBar(0.12);

      const [tr, tg, tb] = hexToRgb(theme.titleSlideTextHex);
      doc.setFont(theme.pdfHeadingFont, "bold");
      doc.setFontSize(28);
      doc.setTextColor(tr, tg, tb);
      const titleLines = doc.splitTextToSize(sanitizePdfText(s.title), contentW) as string[];
      let cursorY = 1.65;
      titleLines.slice(0, 3).forEach((line) => {
        doc.text(line, marginX, cursorY);
        cursorY += 0.44;
      });

      const [sr, sg, sb] = hexToRgb(theme.titleSlideSubHex);
      if (s.subtitle) {
        cursorY = Math.max(cursorY + 0.14, 2.95);
        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(15);
        doc.setTextColor(sr, sg, sb);
        const subLines = doc.splitTextToSize(sanitizePdfText(s.subtitle), contentW) as string[];
        subLines.slice(0, 3).forEach((line) => {
          if (cursorY < maxBodyBottomY - 0.8) {
            doc.text(line, marginX, cursorY);
            cursorY += 0.27;
          }
        });
      }

      if (s.bullets.length > 0) {
        let metaY = Math.max(cursorY + 0.28, 4.05);
        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(11.5);
        doc.setTextColor(sr, sg, sb);
        s.bullets.forEach((b) => {
          const lines = doc.splitTextToSize(sanitizePdfText(b), contentW) as string[];
          lines.forEach((line) => {
            if (metaY <= maxBodyBottomY) {
              doc.text(line, marginX, metaY);
              metaY += 0.21;
            }
          });
        });
      }

      drawFooter(idx + 1, totalSlides, true);
      return;
    }

    const drawContentHeader = (titleText: string, subtitleText?: string): number => {
      paintPageBackground(theme.bgHex);
      paintTopBar(0.08);

      const [tr, tg, tb] = hexToRgb(theme.textHex);
      doc.setFont(theme.pdfHeadingFont, "bold");
      doc.setFontSize(20);
      doc.setTextColor(tr, tg, tb);
      const titleLines = (
        doc.splitTextToSize(sanitizePdfText(titleText), contentW) as string[]
      ).slice(0, 2);

      let y = 0.56;
      titleLines.forEach((line) => {
        doc.text(line, marginX, y);
        y += 0.32;
      });

      if (subtitleText) {
        const [mr, mg, mb] = hexToRgb(theme.mutedHex);
        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(11.5);
        doc.setTextColor(mr, mg, mb);
        const subLines = (
          doc.splitTextToSize(sanitizePdfText(subtitleText), contentW) as string[]
        ).slice(0, 2);
        subLines.forEach((line) => {
          doc.text(line, marginX, y + 0.04);
          y += 0.21;
        });
      }

      const dividerY = y + 0.04;
      const [br, bg, bb] = hexToRgb(theme.borderHex);
      doc.setDrawColor(br, bg, bb);
      doc.setLineWidth(0.012);
      doc.line(marginX, dividerY, pageW - marginX, dividerY);

      return dividerY + 0.26;
    };

    let cursorY = drawContentHeader(s.title, s.subtitle);

    if (s.kind === "table" && s.table && s.table.headers.length >= 2) {
      if (s.bullets.length > 0) {
        const [mr, mg, mb] = hexToRgb(theme.mutedHex);
        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(11.5);
        doc.setTextColor(mr, mg, mb);
        const introLines = (
          doc.splitTextToSize(sanitizePdfText(s.bullets[0]), contentW) as string[]
        ).slice(0, 2);
        introLines.forEach((line) => {
          doc.text(line, marginX, cursorY);
          cursorY += 0.2;
        });
        cursorY += 0.08;
      }

      const headers = s.table.headers;
      const colCount = headers.length;
      const colW = contentW / colCount;
      const cellPadX = 0.08;
      const lineH = 0.185;
      const cellPadY = 0.08;

      const drawTableHeaderRow = (startY: number): number => {
        doc.setFont(theme.pdfBodyFont, "bold");
        doc.setFontSize(10.5);
        const headerWrapped = headers.map(
          (h) => doc.splitTextToSize(sanitizePdfText(h), colW - cellPadX * 2) as string[],
        );
        const maxLines = Math.max(1, ...headerWrapped.map((l) => l.length));
        const rowH = maxLines * lineH + cellPadY * 2;

        const [hr, hg, hb] = hexToRgb(theme.tableHeaderBgHex);
        const [htr, htg, htb] = hexToRgb(theme.tableHeaderTextHex);
        const [br, bg, bb] = hexToRgb(theme.borderHex);

        doc.setFillColor(hr, hg, hb);
        doc.setDrawColor(br, bg, bb);
        doc.setLineWidth(0.01);
        doc.rect(marginX, startY, contentW, rowH, "FD");

        doc.setTextColor(htr, htg, htb);
        headerWrapped.forEach((lines, cIdx) => {
          const cellX = marginX + cIdx * colW;
          if (cIdx > 0) {
            doc.line(cellX, startY, cellX, startY + rowH);
          }
          lines.forEach((line, lIdx) => {
            doc.text(line, cellX + cellPadX, startY + cellPadY + 0.13 + lIdx * lineH);
          });
        });

        return startY + rowH;
      };

      cursorY = drawTableHeaderRow(cursorY);

      s.table.rows.forEach((row, rIdx) => {
        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(10);
        const wrappedCells = headers.map((_, cIdx) => {
          const text = sanitizePdfText(row[cIdx] ?? "Not specified");
          return doc.splitTextToSize(text, colW - cellPadX * 2) as string[];
        });
        const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
        const rowH = maxLines * lineH + cellPadY * 2;

        // Safety page break inside jsPDF if a manually edited row would ever approach footer
        if (cursorY + rowH > maxBodyBottomY) {
          drawFooter(idx + 1, totalSlides, theme.isDark);
          doc.addPage([SLIDE_W, SLIDE_H], "landscape");
          cursorY = drawContentHeader(`${s.title} (cont.)`);
          cursorY = drawTableHeaderRow(cursorY);
        }

        const bgHex = rIdx % 2 === 1 ? theme.tableAltRowHex : theme.bgHex;
        const [rr, rg, rb] = hexToRgb(bgHex);
        const [br, bg, bb] = hexToRgb(theme.borderHex);
        const [tr, tg, tb] = hexToRgb(theme.textHex);

        doc.setFillColor(rr, rg, rb);
        doc.setDrawColor(br, bg, bb);
        doc.setLineWidth(0.008);
        doc.rect(marginX, cursorY, contentW, rowH, "FD");

        doc.setTextColor(tr, tg, tb);
        wrappedCells.forEach((lines, cIdx) => {
          const cellX = marginX + cIdx * colW;
          if (cIdx > 0) {
            doc.line(cellX, cursorY, cellX, cursorY + rowH);
          }
          lines.forEach((line, lIdx) => {
            doc.text(line, cellX + cellPadX, cursorY + cellPadY + 0.125 + lIdx * lineH);
          });
        });

        cursorY += rowH;
      });
    } else if (s.bullets.length > 0) {
      const isAgenda = s.kind === "agenda";
      const bulletIndent = isAgenda ? 0.42 : 0.24;
      const textWidth = contentW - bulletIndent;
      const lineH = 0.245;
      const paraGap = 0.12;

      const [tr, tg, tb] = hexToRgb(theme.textHex);
      const [ar, ag, ab] = hexToRgb(theme.accentHex);

      s.bullets.forEach((b, bIdx) => {
        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(13.5);
        const lines = doc.splitTextToSize(sanitizePdfText(b), textWidth) as string[];
        const blockH = lines.length * lineH + paraGap;

        if (cursorY + blockH > maxBodyBottomY) {
          drawFooter(idx + 1, totalSlides, theme.isDark);
          doc.addPage([SLIDE_W, SLIDE_H], "landscape");
          cursorY = drawContentHeader(`${s.title} (cont.)`);
        }

        // Draw prefix marker (numbered item for Agenda, crisp circle dot for bullets)
        if (isAgenda) {
          doc.setFont(theme.pdfBodyFont, "bold");
          doc.setFontSize(12.5);
          doc.setTextColor(ar, ag, ab);
          doc.text(`${String(bIdx + 1).padStart(2, "0")}.`, marginX, cursorY);
        } else {
          doc.setFillColor(ar, ag, ab);
          doc.circle(marginX + 0.08, cursorY - 0.055, 0.036, "F");
        }

        doc.setFont(theme.pdfBodyFont, "normal");
        doc.setFontSize(13.5);
        doc.setTextColor(tr, tg, tb);
        lines.forEach((line, lIdx) => {
          doc.text(line, marginX + bulletIndent, cursorY + lIdx * lineH);
        });

        cursorY += blockH;
      });
    }

    drawFooter(idx + 1, totalSlides, theme.isDark);
  });

  return { doc, deck };
}

export async function exportDeckToPdf(rawDeck: DeckData, theme: DeckTheme): Promise<string> {
  const { doc, deck } = await buildPdfDocument(rawDeck, theme);
  const fileName = `${makeFileSlug(deck.title)}.pdf`;
  doc.save(fileName);
  return fileName;
}
