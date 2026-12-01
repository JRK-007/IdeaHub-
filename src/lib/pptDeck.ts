export * from "../../supabase/functions/_shared/pptDeck.ts";
import type { DeckThemeId, SlideKind } from "../../supabase/functions/_shared/pptDeck.ts";

export interface ThemePreviewStyle {
  canvasClass: string;
  titleSlideCanvasClass: string;
  titleSlideTextClass: string;
  titleSlideSubClass: string;
  textClass: string;
  mutedClass: string;
  accentBarClass: string;
  accentTextClass: string;
  accentSoftClass: string;
  surfaceClass: string;
  borderClass: string;
  tableHeaderClass: string;
  tableAltRowClass: string;
  headingFontClass: string;
  swatchClass: string;
}

export const THEME_PREVIEW_STYLES: Record<DeckThemeId, ThemePreviewStyle> = {
  "academic-ivory": {
    canvasClass: "bg-[#FAF9F6]",
    titleSlideCanvasClass: "bg-[#143628]",
    titleSlideTextClass: "text-[#FAF9F6]",
    titleSlideSubClass: "text-[#C8DFD3]",
    textClass: "text-[#162621]",
    mutedClass: "text-[#4B5E56]",
    accentBarClass: "bg-[#0F5132]",
    accentTextClass: "text-[#0F5132]",
    accentSoftClass: "bg-[#DCEBE2]",
    surfaceClass: "bg-[#F0F4F1]",
    borderClass: "border-[#CBD9D0]",
    tableHeaderClass: "bg-[#143628] text-white",
    tableAltRowClass: "bg-[#F1F6F3]",
    headingFontClass: "font-serif",
    swatchClass: "bg-[#143628]",
  },
  "executive-navy": {
    canvasClass: "bg-white",
    titleSlideCanvasClass: "bg-[#0F2744]",
    titleSlideTextClass: "text-white",
    titleSlideSubClass: "text-[#CBD5E1]",
    textClass: "text-[#0F172A]",
    mutedClass: "text-[#475569]",
    accentBarClass: "bg-[#1D4ED8]",
    accentTextClass: "text-[#1D4ED8]",
    accentSoftClass: "bg-[#DBEAFE]",
    surfaceClass: "bg-[#F1F5F9]",
    borderClass: "border-[#CBD5E1]",
    tableHeaderClass: "bg-[#0F2744] text-white",
    tableAltRowClass: "bg-[#F8FAFC]",
    headingFontClass: "font-sans",
    swatchClass: "bg-[#0F2744]",
  },
  "midnight-obsidian": {
    canvasClass: "bg-[#0F172A]",
    titleSlideCanvasClass: "bg-[#090D16]",
    titleSlideTextClass: "text-[#F8FAFC]",
    titleSlideSubClass: "text-[#94A3B8]",
    textClass: "text-[#F8FAFC]",
    mutedClass: "text-[#CBD5E1]",
    accentBarClass: "bg-[#38BDF8]",
    accentTextClass: "text-[#38BDF8]",
    accentSoftClass: "bg-[#1E3A5F]",
    surfaceClass: "bg-[#1E293B]",
    borderClass: "border-[#334155]",
    tableHeaderClass: "bg-[#0284C7] text-white",
    tableAltRowClass: "bg-[#162235]",
    headingFontClass: "font-sans",
    swatchClass: "bg-[#0F172A]",
  },
  "editorial-terracotta": {
    canvasClass: "bg-[#F6F3EC]",
    titleSlideCanvasClass: "bg-[#292524]",
    titleSlideTextClass: "text-[#FAF8F5]",
    titleSlideSubClass: "text-[#E7D8C9]",
    textClass: "text-[#1C1917]",
    mutedClass: "text-[#57534E]",
    accentBarClass: "bg-[#B45309]",
    accentTextClass: "text-[#B45309]",
    accentSoftClass: "bg-[#FDE68A]",
    surfaceClass: "bg-[#ECE6DA]",
    borderClass: "border-[#D6CFC2]",
    tableHeaderClass: "bg-[#78350F] text-white",
    tableAltRowClass: "bg-[#EFEAE0]",
    headingFontClass: "font-serif",
    swatchClass: "bg-[#B45309]",
  },
  "clean-monochrome": {
    canvasClass: "bg-white",
    titleSlideCanvasClass: "bg-[#18181B]",
    titleSlideTextClass: "text-white",
    titleSlideSubClass: "text-[#D4D4D8]",
    textClass: "text-[#18181B]",
    mutedClass: "text-[#52525B]",
    accentBarClass: "bg-[#DC2626]",
    accentTextClass: "text-[#DC2626]",
    accentSoftClass: "bg-[#FEE2E2]",
    surfaceClass: "bg-[#F4F4F5]",
    borderClass: "border-[#E4E4E7]",
    tableHeaderClass: "bg-[#18181B] text-white",
    tableAltRowClass: "bg-[#FAFAFA]",
    headingFontClass: "font-sans",
    swatchClass: "bg-[#DC2626]",
  },
};

export const SLIDE_KIND_LABELS: Record<SlideKind, string> = {
  title: "Title slide",
  agenda: "Agenda",
  content: "Content",
  table: "Data table",
  conclusion: "Conclusion",
};
