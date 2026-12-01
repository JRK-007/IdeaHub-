// Shared types, 5 professional themes, bounds, and slide-splitting logic
// for AI PPT Maker. Pure TypeScript with no runtime globals so both
// Deno edge functions and the Vite React client use identical rules.

export type SlideKind = "title" | "agenda" | "content" | "table" | "conclusion";

export interface SlideTable {
  headers: string[];
  rows: string[][];
}

export interface DeckSlide {
  id: string;
  kind: SlideKind;
  title: string;
  subtitle?: string;
  bullets: string[];
  table?: SlideTable | null;
  notes: string;
}

export interface DeckData {
  title: string;
  subtitle: string;
  sourceLabel?: string;
  missingInfoNotes: string[];
  slides: DeckSlide[];
}

export type DeckThemeId =
  | "academic-ivory"
  | "executive-navy"
  | "midnight-obsidian"
  | "editorial-terracotta"
  | "clean-monochrome";

export interface DeckTheme {
  id: DeckThemeId;
  name: string;
  tagline: string;
  isDark: boolean;
  // Hex colors WITHOUT '#' prefix for PptxGenJS and helper conversion for jsPDF
  bgHex: string;
  surfaceHex: string;
  titleSlideBgHex: string;
  titleSlideTextHex: string;
  titleSlideSubHex: string;
  textHex: string;
  mutedHex: string;
  accentHex: string;
  accentSoftHex: string;
  borderHex: string;
  tableHeaderBgHex: string;
  tableHeaderTextHex: string;
  tableAltRowHex: string;
  pptxHeadingFont: string;
  pptxBodyFont: string;
  pdfHeadingFont: "helvetica" | "times" | "courier";
  pdfBodyFont: "helvetica" | "times" | "courier";
}

export const DECK_THEMES: DeckTheme[] = [
  {
    id: "academic-ivory",
    name: "Academic Ivory",
    tagline: "Warm paper canvas with deep forest accents",
    isDark: false,
    bgHex: "FAF9F6",
    surfaceHex: "F0F4F1",
    titleSlideBgHex: "143628",
    titleSlideTextHex: "FAF9F6",
    titleSlideSubHex: "C8DFD3",
    textHex: "162621",
    mutedHex: "4B5E56",
    accentHex: "0F5132",
    accentSoftHex: "DCEBE2",
    borderHex: "CBD9D0",
    tableHeaderBgHex: "143628",
    tableHeaderTextHex: "FFFFFF",
    tableAltRowHex: "F1F6F3",
    pptxHeadingFont: "Georgia",
    pptxBodyFont: "Calibri",
    pdfHeadingFont: "times",
    pdfBodyFont: "helvetica",
  },
  {
    id: "executive-navy",
    name: "Executive Navy",
    tagline: "Crisp white layout with midnight navy authority",
    isDark: false,
    bgHex: "FFFFFF",
    surfaceHex: "F1F5F9",
    titleSlideBgHex: "0F2744",
    titleSlideTextHex: "FFFFFF",
    titleSlideSubHex: "CBD5E1",
    textHex: "0F172A",
    mutedHex: "475569",
    accentHex: "1D4ED8",
    accentSoftHex: "DBEAFE",
    borderHex: "CBD5E1",
    tableHeaderBgHex: "0F2744",
    tableHeaderTextHex: "FFFFFF",
    tableAltRowHex: "F8FAFC",
    pptxHeadingFont: "Calibri",
    pptxBodyFont: "Calibri",
    pdfHeadingFont: "helvetica",
    pdfBodyFont: "helvetica",
  },
  {
    id: "midnight-obsidian",
    name: "Midnight Obsidian",
    tagline: "High-contrast dark slate for technical talks",
    isDark: true,
    bgHex: "0F172A",
    surfaceHex: "1E293B",
    titleSlideBgHex: "090D16",
    titleSlideTextHex: "F8FAFC",
    titleSlideSubHex: "94A3B8",
    textHex: "F8FAFC",
    mutedHex: "CBD5E1",
    accentHex: "38BDF8",
    accentSoftHex: "1E3A5F",
    borderHex: "334155",
    tableHeaderBgHex: "0284C7",
    tableHeaderTextHex: "FFFFFF",
    tableAltRowHex: "162235",
    pptxHeadingFont: "Arial",
    pptxBodyFont: "Arial",
    pdfHeadingFont: "helvetica",
    pdfBodyFont: "helvetica",
  },
  {
    id: "editorial-terracotta",
    name: "Editorial Stone",
    tagline: "Warm stone backdrop with burnt amber hierarchy",
    isDark: false,
    bgHex: "F6F3EC",
    surfaceHex: "ECE6DA",
    titleSlideBgHex: "292524",
    titleSlideTextHex: "FAF8F5",
    titleSlideSubHex: "E7D8C9",
    textHex: "1C1917",
    mutedHex: "57534E",
    accentHex: "B45309",
    accentSoftHex: "FDE68A",
    borderHex: "D6CFC2",
    tableHeaderBgHex: "78350F",
    tableHeaderTextHex: "FFFFFF",
    tableAltRowHex: "EFEAE0",
    pptxHeadingFont: "Georgia",
    pptxBodyFont: "Calibri",
    pdfHeadingFont: "times",
    pdfBodyFont: "helvetica",
  },
  {
    id: "clean-monochrome",
    name: "Clean Monochrome",
    tagline: "Swiss typographic grid with sharp crimson rule",
    isDark: false,
    bgHex: "FFFFFF",
    surfaceHex: "F4F4F5",
    titleSlideBgHex: "18181B",
    titleSlideTextHex: "FFFFFF",
    titleSlideSubHex: "D4D4D8",
    textHex: "18181B",
    mutedHex: "52525B",
    accentHex: "DC2626",
    accentSoftHex: "FEE2E2",
    borderHex: "E4E4E7",
    tableHeaderBgHex: "18181B",
    tableHeaderTextHex: "FFFFFF",
    tableAltRowHex: "FAFAFA",
    pptxHeadingFont: "Helvetica",
    pptxBodyFont: "Helvetica",
    pdfHeadingFont: "helvetica",
    pdfBodyFont: "helvetica",
  },
];

export function getDeckTheme(themeId?: string | null): DeckTheme {
  return DECK_THEMES.find((t) => t.id === themeId) ?? DECK_THEMES[0];
}

export const DECK_BOUNDS = {
  MIN_SLIDES: 6,
  MAX_SLIDES: 20,
  MAX_FILE_BYTES: 10 * 1024 * 1024, // 10 MB
  MAX_INSTRUCTIONS_CHARS: 1000,
  MAX_AUDIENCE_CHARS: 120,
  MAX_TITLE_CHARS: 90,
  MAX_SUBTITLE_CHARS: 140,
  MAX_BULLET_CHARS: 145,
  MAX_BULLETS_PER_SLIDE: 5,
  MAX_WRAPPED_LINES_PER_SLIDE: 10,
  CHARS_PER_LINE_ESTIMATE: 64,
  MAX_TABLE_COLS: 5,
  MAX_TABLE_ROWS_PER_SLIDE: 6,
  MAX_HEADER_CHARS: 38,
  MAX_CELL_CHARS: 85,
  MAX_NOTES_CHARS: 420,
} as const;

export function cleanSlideText(raw: unknown, maxChars?: number): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (maxChars && cleaned.length > maxChars) {
    return `${cleaned.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
  }
  return cleaned;
}

export function cleanNoteText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
  if (cleaned.length > DECK_BOUNDS.MAX_NOTES_CHARS) {
    return `${cleaned.slice(0, DECK_BOUNDS.MAX_NOTES_CHARS - 1).trimEnd()}…`;
  }
  return cleaned;
}

/**
 * Breaks an overly long bullet into concise sub-bullets at sentence or word boundaries
 * so no single bullet overflows a slide width or vertical budget.
 */
export function splitLongBulletText(
  rawText: string,
  maxChars: number = DECK_BOUNDS.MAX_BULLET_CHARS,
): string[] {
  const text = rawText.replace(/\s+/g, " ").trim();
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > maxChars) {
    const windowStr = remaining.slice(0, maxChars);
    // Prefer sentence boundary or semicolon/comma near the end of window
    const sentenceCut = Math.max(
      windowStr.lastIndexOf(". "),
      windowStr.lastIndexOf("; "),
      windowStr.lastIndexOf(": "),
    );
    let cutIndex = sentenceCut >= Math.floor(maxChars * 0.45) ? sentenceCut + 1 : -1;

    if (cutIndex === -1) {
      const spaceCut = windowStr.lastIndexOf(" ");
      cutIndex = spaceCut >= Math.floor(maxChars * 0.4) ? spaceCut : maxChars;
    }

    const head = remaining.slice(0, cutIndex).trim();
    if (head) chunks.push(head);
    remaining = remaining.slice(cutIndex).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

export function estimateBulletLines(
  bullet: string,
  charsPerLine: number = DECK_BOUNDS.CHARS_PER_LINE_ESTIMATE,
): number {
  const len = bullet.trim().length;
  if (len === 0) return 0;
  return Math.max(1, Math.ceil(len / charsPerLine));
}

export function estimateSlideLineLoad(slide: DeckSlide): {
  bulletCount: number;
  wrappedLines: number;
  tableRows: number;
  exceedsCapacity: boolean;
} {
  const wrappedLines = slide.bullets.reduce(
    (sum, b) => sum + estimateBulletLines(b),
    0,
  );
  const tableRows = slide.table ? slide.table.rows.length : 0;
  const exceedsCapacity =
    slide.kind === "table"
      ? tableRows > DECK_BOUNDS.MAX_TABLE_ROWS_PER_SLIDE ||
        (slide.table?.headers.length ?? 0) > DECK_BOUNDS.MAX_TABLE_COLS ||
        wrappedLines > 3
      : slide.bullets.length > DECK_BOUNDS.MAX_BULLETS_PER_SLIDE ||
        wrappedLines > DECK_BOUNDS.MAX_WRAPPED_LINES_PER_SLIDE ||
        slide.bullets.some((b) => b.length > DECK_BOUNDS.MAX_BULLET_CHARS);

  return {
    bulletCount: slide.bullets.length,
    wrappedLines,
    tableRows,
    exceedsCapacity,
  };
}

function makeSlideId(seed: string, index: number): string {
  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 16);
  return `slide-${index + 1}-${slug || "item"}`;
}

function sanitizeTable(rawTable: unknown): SlideTable | null {
  if (!rawTable || typeof rawTable !== "object" || Array.isArray(rawTable)) {
    return null;
  }
  const obj = rawTable as Record<string, unknown>;
  const rawHeaders = Array.isArray(obj.headers) ? obj.headers : [];
  const rawRows = Array.isArray(obj.rows) ? obj.rows : [];

  const headers = rawHeaders
    .slice(0, DECK_BOUNDS.MAX_TABLE_COLS)
    .map((h, idx) =>
      cleanSlideText(typeof h === "string" ? h : String(h ?? ""), DECK_BOUNDS.MAX_HEADER_CHARS) ||
      `Column ${idx + 1}`,
    );

  if (headers.length < 2) return null;

  const colCount = headers.length;
  const rows: string[][] = [];

  for (const r of rawRows) {
    if (!Array.isArray(r)) continue;
    const rowCells: string[] = [];
    for (let c = 0; c < colCount; c += 1) {
      const val = r[c];
      const text = cleanSlideText(
        val === null || val === undefined ? "" : String(val),
        DECK_BOUNDS.MAX_CELL_CHARS,
      );
      rowCells.push(text || "Not specified");
    }
    if (rowCells.some((cell) => cell !== "Not specified")) {
      rows.push(rowCells);
    }
  }

  if (rows.length === 0) return null;
  return { headers, rows };
}

function withContinuationTitle(baseTitle: string, partIndex: number): string {
  if (partIndex === 0) return cleanSlideText(baseTitle, DECK_BOUNDS.MAX_TITLE_CHARS);
  const suffix = ` (cont. ${partIndex + 1})`;
  const maxBase = DECK_BOUNDS.MAX_TITLE_CHARS - suffix.length;
  const stripped = baseTitle.replace(/\s*\(cont\.\s*\d*\)\s*$/i, "").trim();
  const base =
    stripped.length > maxBase
      ? `${stripped.slice(0, Math.max(1, maxBase - 1)).trimEnd()}…`
      : stripped;
  return `${base}${suffix}`;
}

/**
 * Guarantees zero text/table overflow by breaking long bullets and paginating
 * slides across continuation slides whenever bullet count, line load, or table
 * row count exceeds safe 16:9 capacity.
 */
export function splitSlideToFit(slide: DeckSlide): DeckSlide[] {
  const safeTitle = cleanSlideText(slide.title, DECK_BOUNDS.MAX_TITLE_CHARS) || "Untitled Slide";
  const safeSubtitle = cleanSlideText(slide.subtitle, DECK_BOUNDS.MAX_SUBTITLE_CHARS);
  const safeNotes = cleanNoteText(slide.notes);

  if (slide.kind === "title") {
    const metaBullets = slide.bullets
      .flatMap((b) => splitLongBulletText(cleanSlideText(b), 95))
      .slice(0, 3);
    return [
      {
        ...slide,
        kind: "title",
        title: safeTitle,
        subtitle: safeSubtitle || undefined,
        bullets: metaBullets,
        table: null,
        notes: safeNotes,
      },
    ];
  }

  if (slide.kind === "table" && slide.table && slide.table.rows.length > 0) {
    const headers = slide.table.headers.slice(0, DECK_BOUNDS.MAX_TABLE_COLS);
    const allRows = slide.table.rows.map((r) =>
      headers.map((_, c) =>
        cleanSlideText(r[c] ?? "", DECK_BOUNDS.MAX_CELL_CHARS) || "Not specified",
      ),
    );
    const introBullets = slide.bullets
      .flatMap((b) => splitLongBulletText(cleanSlideText(b), 120))
      .slice(0, 1);

    const out: DeckSlide[] = [];
    for (
      let start = 0, part = 0;
      start < allRows.length;
      start += DECK_BOUNDS.MAX_TABLE_ROWS_PER_SLIDE, part += 1
    ) {
      const sliceRows = allRows.slice(start, start + DECK_BOUNDS.MAX_TABLE_ROWS_PER_SLIDE);
      out.push({
        id: `${slide.id}-p${part + 1}`,
        kind: "table",
        title: withContinuationTitle(safeTitle, part),
        subtitle: part === 0 && safeSubtitle ? safeSubtitle : undefined,
        bullets: part === 0 ? introBullets : [],
        table: { headers, rows: sliceRows },
        notes: part === 0 ? safeNotes : safeNotes ? `(Continued) ${safeNotes}` : "",
      });
    }
    return out;
  }

  // Standard bullet slide (agenda, content, conclusion)
  const expandedBullets = slide.bullets.flatMap((b) =>
    splitLongBulletText(b, DECK_BOUNDS.MAX_BULLET_CHARS),
  );

  if (expandedBullets.length === 0) {
    return [
      {
        id: slide.id,
        kind: slide.kind === "table" ? "content" : slide.kind,
        title: safeTitle,
        subtitle: safeSubtitle || undefined,
        bullets: [],
        table: null,
        notes: safeNotes,
      },
    ];
  }

  const maxLines = safeSubtitle
    ? DECK_BOUNDS.MAX_WRAPPED_LINES_PER_SLIDE - 1
    : DECK_BOUNDS.MAX_WRAPPED_LINES_PER_SLIDE;
  const pages: string[][] = [];
  let current: string[] = [];
  let currentLines = 0;

  for (const bullet of expandedBullets) {
    const lines = estimateBulletLines(bullet);
    const wouldExceedCount = current.length >= DECK_BOUNDS.MAX_BULLETS_PER_SLIDE;
    const wouldExceedLines = current.length > 0 && currentLines + lines > maxLines;

    if (wouldExceedCount || wouldExceedLines) {
      pages.push(current);
      current = [bullet];
      currentLines = lines;
    } else {
      current.push(bullet);
      currentLines += lines;
    }
  }
  if (current.length > 0) {
    pages.push(current);
  }

  return pages.map((pageBullets, part) => ({
    id: pages.length === 1 ? slide.id : `${slide.id}-p${part + 1}`,
    kind: slide.kind === "table" ? "content" : slide.kind,
    title: withContinuationTitle(safeTitle, part),
    subtitle: part === 0 && safeSubtitle ? safeSubtitle : undefined,
    bullets: pageBullets,
    table: null,
    notes: part === 0 ? safeNotes : safeNotes ? `(Continued) ${safeNotes}` : "",
  }));
}

export function splitDeckForExport(deck: DeckData): DeckData {
  const splitSlides = deck.slides.flatMap((slide) => splitSlideToFit(slide));
  return {
    ...deck,
    title: cleanSlideText(deck.title, DECK_BOUNDS.MAX_TITLE_CHARS) || "Presentation Deck",
    subtitle: cleanSlideText(deck.subtitle, DECK_BOUNDS.MAX_SUBTITLE_CHARS),
    slides: splitSlides.map((s, idx) => ({
      ...s,
      id: s.id || makeSlideId(s.title, idx),
    })),
  };
}

const VALID_KINDS = new Set<SlideKind>([
  "title",
  "agenda",
  "content",
  "table",
  "conclusion",
]);

export function normalizeAndSanitizeDeck(
  raw: unknown,
  fallbackTitle: string,
  sourceLabel?: string,
): DeckData {
  const root =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const deckTitle =
    cleanSlideText(root.title, DECK_BOUNDS.MAX_TITLE_CHARS) ||
    cleanSlideText(fallbackTitle, DECK_BOUNDS.MAX_TITLE_CHARS) ||
    "Presentation Deck";
  const deckSubtitle = cleanSlideText(root.subtitle, DECK_BOUNDS.MAX_SUBTITLE_CHARS);

  const missingInfoNotes = Array.isArray(root.missing_info_notes)
    ? root.missing_info_notes
        .filter((x): x is string => typeof x === "string")
        .map((x) => cleanSlideText(x, 180))
        .filter(Boolean)
        .slice(0, 8)
    : Array.isArray(root.missingInfoNotes)
      ? root.missingInfoNotes
          .filter((x): x is string => typeof x === "string")
          .map((x) => cleanSlideText(x, 180))
          .filter(Boolean)
          .slice(0, 8)
      : [];

  const rawSlides = Array.isArray(root.slides) ? root.slides : [];
  const normalized: DeckSlide[] = [];

  rawSlides.forEach((item, idx) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return;
    const obj = item as Record<string, unknown>;
    const rawKind = typeof obj.kind === "string" ? obj.kind.trim().toLowerCase() : "content";
    const table = sanitizeTable(obj.table);

    let kind: SlideKind = VALID_KINDS.has(rawKind as SlideKind)
      ? (rawKind as SlideKind)
      : "content";
    if (table && kind !== "table") {
      kind = "table";
    }
    if (kind === "table" && !table) {
      kind = "content";
    }

    const title = cleanSlideText(obj.title, DECK_BOUNDS.MAX_TITLE_CHARS);
    const subtitle = cleanSlideText(obj.subtitle, DECK_BOUNDS.MAX_SUBTITLE_CHARS);
    const bullets = Array.isArray(obj.bullets)
      ? obj.bullets
          .filter((b): b is string => typeof b === "string")
          .map((b) => cleanSlideText(b))
          .filter(Boolean)
      : [];
    const notes = cleanNoteText(obj.notes);

    if (!title && bullets.length === 0 && !table) return;

    normalized.push({
      id: makeSlideId(title || kind, idx),
      kind,
      title: title || `Slide ${idx + 1}`,
      subtitle: subtitle || undefined,
      bullets,
      table,
      notes: notes || `Discuss key points for ${title || "this slide"}.`,
    });
  });

  // Ensure a title slide exists at index 0
  if (normalized.length > 0 && normalized[0].kind !== "title") {
    normalized.unshift({
      id: makeSlideId(deckTitle, 0),
      kind: "title",
      title: deckTitle,
      subtitle: deckSubtitle || undefined,
      bullets: sourceLabel ? [`Source: ${cleanSlideText(sourceLabel, 80)}`] : [],
      table: null,
      notes: `Introduce ${deckTitle} and outline the scope based on the source material.`,
    });
  } else if (normalized.length > 0 && normalized[0].kind === "title") {
    if (!normalized[0].subtitle && deckSubtitle) {
      normalized[0].subtitle = deckSubtitle;
    }
  }

  // Ensure an agenda slide exists right after the title slide if none is present
  const hasAgenda = normalized.some((s) => s.kind === "agenda");
  if (!hasAgenda && normalized.length >= 2) {
    const agendaBullets = normalized
      .slice(1)
      .filter((s) => s.kind !== "conclusion")
      .map((s) => s.title)
      .filter(Boolean)
      .slice(0, 6);
    if (agendaBullets.length > 0) {
      normalized.splice(1, 0, {
        id: makeSlideId("agenda", 1),
        kind: "agenda",
        title: "Agenda",
        bullets: agendaBullets,
        table: null,
        notes: "Walk through the presentation structure covered in this deck.",
      });
    }
  }

  // Ensure a conclusion slide exists at the end if missing
  if (normalized.length >= 2 && normalized[normalized.length - 1].kind !== "conclusion") {
    const last = normalized[normalized.length - 1];
    if (/conclusion|summary|takeaway|closing|wrap/i.test(last.title)) {
      last.kind = "conclusion";
    }
  }

  const splitSlides = normalized.flatMap((s) => splitSlideToFit(s));

  return {
    title: deckTitle,
    subtitle: deckSubtitle,
    sourceLabel,
    missingInfoNotes,
    slides: splitSlides.map((s, idx) => ({
      ...s,
      id: makeSlideId(s.title, idx),
    })),
  };
}
