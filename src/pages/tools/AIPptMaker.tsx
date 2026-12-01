import { useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { usePortalAccess } from "@/hooks/usePortalAccess";
import { portalPersona } from "@/lib/portals";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useAiQuota } from "@/hooks/useAiQuota";
import type { AiQuotaStatus } from "../../../supabase/functions/_shared/aiLimits.ts";
import {
  DECK_BOUNDS,
  DECK_THEMES,
  type DeckData,
  type DeckSlide,
  type DeckThemeId,
  SLIDE_KIND_LABELS,
  THEME_PREVIEW_STYLES,
  estimateSlideLineLoad,
  getDeckTheme,
  splitDeckForExport,
  splitSlideToFit,
} from "@/lib/pptDeck";
import { exportDeckToPdf, exportDeckToPptx } from "@/lib/pptExport";
import { SlidePreviewCanvas } from "@/components/ppt/SlidePreviewCanvas";
import { SlideEditorPanel } from "@/components/ppt/SlideEditorPanel";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Presentation,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  WifiOff,
  X,
} from "lucide-react";

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://zqfbkmabjhckeyjrnprh.supabase.co";
const ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-ppt-maker`;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
  | string
  | undefined;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("Could not read file contents."));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error("Failed to read selected file."));
    reader.readAsDataURL(file);
  });
}

export default function AIPptMaker() {
  const { toast } = useToast();
  const { getToken, isSignedIn } = useAuth();
  const { portalKey, config } = usePortalAccess();
  const isOnline = useOnlineStatus();
  const slidesQuota = useAiQuota("slides");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [instructions, setInstructions] = useState("");
  const [audience, setAudience] = useState("");
  const [slideCount, setSlideCount] = useState<number>(8);
  const [loading, setLoading] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"pptx" | "pdf" | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deck, setDeck] = useState<DeckData | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [selectedThemeId, setSelectedThemeId] =
    useState<DeckThemeId>("academic-ivory");

  const activeTheme = getDeckTheme(selectedThemeId);

  const handleFileChange = (file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lower = file.name.toLowerCase();
    if (lower.endsWith(".doc") && !lower.endsWith(".docx")) {
      setErrorMsg(
        "Legacy .doc format is not supported. Please upload a .pdf or .docx file.",
      );
      setSelectedFile(null);
      return;
    }

    const validExt = lower.endsWith(".pdf") || lower.endsWith(".docx");
    const validMime =
      file.type === "application/pdf" ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    if (!validExt && !validMime) {
      setErrorMsg("Only PDF and DOCX files are supported (max 10 MB).");
      setSelectedFile(null);
      return;
    }

    if (file.size === 0 || file.size > DECK_BOUNDS.MAX_FILE_BYTES) {
      setErrorMsg("File must be between 1 byte and 10 MB.");
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const canGenerate =
    !loading &&
    isOnline &&
    !slidesQuota.isLimitReached &&
    (Boolean(selectedFile) || instructions.trim().length >= 2);

  const generate = async () => {
    if (loading) return;
    if (!selectedFile && instructions.trim().length < 2) {
      setErrorMsg(
        "Upload a PDF or DOCX document (max 10 MB), or enter presentation instructions.",
      );
      return;
    }
    if (!isOnline) {
      setErrorMsg(
        "You are offline. Reconnect to the internet to generate slide decks.",
      );
      return;
    }
    const token = await getToken();
    if (!isSignedIn || !token) {
      toast({
        title: "Sign in required",
        description: "Please sign in to generate slide decks.",
        variant: "destructive",
      });
      return;
    }
    if (slidesQuota.isLimitReached) {
      setErrorMsg(slidesQuota.limitMessage);
      toast({
        title: "Daily limit reached",
        description: slidesQuota.limitMessage,
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };
      if (PUBLISHABLE_KEY) {
        headers.apikey = PUBLISHABLE_KEY;
      }

      const bodyPayload: Record<string, unknown> = {
        instructions: instructions
          .trim()
          .slice(0, DECK_BOUNDS.MAX_INSTRUCTIONS_CHARS),
        slideCount,
        audience: (audience.trim() || config.name).slice(
          0,
          DECK_BOUNDS.MAX_AUDIENCE_CHARS,
        ),
        persona: portalPersona(portalKey).slice(0, 400),
      };

      if (selectedFile) {
        bodyPayload.fileName = selectedFile.name;
        bodyPayload.mimeType = selectedFile.type || undefined;
        bodyPayload.fileBase64 = await readFileAsBase64(selectedFile);
      }

      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        deck?: DeckData;
        error?: string;
        quota?: Partial<AiQuotaStatus>;
      };

      if (payload.quota) {
        slidesQuota.applyServerQuota(payload.quota);
      } else if (res.status === 429) {
        slidesQuota.markLimitReached();
      }

      if (!res.ok || payload.success === false || !payload.deck) {
        const fallback =
          res.status === 401
            ? "Authentication required. Please sign in again."
            : res.status === 429
              ? slidesQuota.limitMessage
              : "Could not generate the deck.";
        throw new Error(payload.error || fallback);
      }

      setDeck(payload.deck);
      setActiveSlideIndex(0);
      toast({
        title: "Presentation ready",
        description: `Created ${payload.deck.slides.length} slides. Edit, theme, and export below.`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Something went wrong.";
      setErrorMsg(message);
      toast({
        title: "AI PPT Maker",
        description: message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateSlideAt = (idx: number, updated: DeckSlide) => {
    setDeck((prev) => {
      if (!prev) return prev;
      const nextSlides = [...prev.slides];
      nextSlides[idx] = updated;
      return {
        ...prev,
        title: idx === 0 && updated.kind === "title" ? updated.title : prev.title,
        slides: nextSlides,
      };
    });
  };

  const moveSlide = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    setDeck((prev) => {
      if (!prev || target < 0 || target >= prev.slides.length) return prev;
      const nextSlides = [...prev.slides];
      const [moved] = nextSlides.splice(idx, 1);
      nextSlides.splice(target, 0, moved);
      return { ...prev, slides: nextSlides };
    });
    setActiveSlideIndex(target);
  };

  const deleteSlide = (idx: number) => {
    setDeck((prev) => {
      if (!prev || prev.slides.length <= 1) return prev;
      const nextSlides = prev.slides.filter((_, i) => i !== idx);
      return { ...prev, slides: nextSlides };
    });
    setActiveSlideIndex((cur) => Math.max(0, Math.min(cur, (deck?.slides.length ?? 2) - 2)));
  };

  const addSlide = () => {
    if (!deck) return;
    const newSlide: DeckSlide = {
      id: `slide-custom-${Date.now()}`,
      kind: "content",
      title: "New Slide",
      bullets: ["Add key point from your source material"],
      table: null,
      notes: "",
    };
    const insertIdx =
      deck.slides[deck.slides.length - 1]?.kind === "conclusion"
        ? deck.slides.length - 1
        : deck.slides.length;
    const nextSlides = [...deck.slides];
    nextSlides.splice(insertIdx, 0, newSlide);
    setDeck({ ...deck, slides: nextSlides });
    setActiveSlideIndex(insertIdx);
  };

  const splitSlideAt = (idx: number) => {
    if (!deck) return;
    const target = deck.slides[idx];
    if (!target) return;
    const replacement = splitSlideToFit(target);
    if (replacement.length <= 1) return;
    const nextSlides = [...deck.slides];
    nextSlides.splice(idx, 1, ...replacement);
    setDeck({ ...deck, slides: nextSlides });
    toast({
      title: "Slide split to prevent overflow",
      description: `Split into ${replacement.length} slides within layout limits.`,
    });
  };

  const autoFitAllSlides = () => {
    if (!deck) return;
    const fitted = splitDeckForExport(deck);
    setDeck(fitted);
    setActiveSlideIndex((cur) => Math.min(cur, Math.max(0, fitted.slides.length - 1)));
    toast({
      title: "All slides checked",
      description: `Deck normalized to ${fitted.slides.length} non-overflowing slides.`,
    });
  };

  const handleExport = async (format: "pptx" | "pdf") => {
    if (!deck || exportingFormat) return;
    setExportingFormat(format);
    try {
      const fileName =
        format === "pptx"
          ? await exportDeckToPptx(deck, activeTheme)
          : await exportDeckToPdf(deck, activeTheme);
      toast({
        title: `Downloaded ${format.toUpperCase()}`,
        description: `Saved ${fileName} with the ${activeTheme.name} theme.`,
      });
    } catch (err) {
      toast({
        title: "Export failed",
        description:
          err instanceof Error ? err.message : "Could not export the deck.",
        variant: "destructive",
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const activeSlide =
    deck && deck.slides.length > 0
      ? deck.slides[Math.min(activeSlideIndex, deck.slides.length - 1)]
      : null;
  const clampedActiveIdx =
    deck && deck.slides.length > 0
      ? Math.min(activeSlideIndex, deck.slides.length - 1)
      : 0;
  const anySlideNeedsSplit =
    deck?.slides.some((sl) => estimateSlideLineLoad(sl).exceedsCapacity) ?? false;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-8">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Presentation className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight break-words">
                AI PPT Maker
              </h1>
              <p className="text-sm text-muted-foreground">
                Turn a PDF or DOCX report (up to 10 MB) or topic instructions into a grounded deck, edit slides with 5 themes, and export PPTX or PDF.
              </p>
            </div>
          </div>
        </header>

        {!isOnline && (
          <Card className="border-amber-500/40 bg-amber-500/10">
            <CardContent className="p-4 flex items-center gap-3 text-sm">
              <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                You are offline. Reconnect to generate new slide decks. Existing generated slides can still be edited and exported.
              </span>
            </CardContent>
          </Card>
        )}

        {errorMsg && (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 text-destructive mt-0.5" />
                <span className="text-destructive break-words">{errorMsg}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void generate()}
                disabled={!canGenerate}
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Source Upload + Instructions Card */}
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-lg">
                Source document and instructions
              </CardTitle>
              <CardDescription>
                Upload a PDF or DOCX up to 10 MB, add optional instructions, and choose 6 to 20 slides.
              </CardDescription>
            </div>
            {isSignedIn && (
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {slidesQuota.remaining} of {slidesQuota.limit} slide decks left today
              </span>
            )}
          </CardHeader>

          <CardContent className="space-y-5">
            {/* File Dropzone */}
            <div className="space-y-2">
              <Label htmlFor="ppt-source-file">
                Upload PDF or DOCX (optional, max 10 MB)
              </Label>
              <input
                ref={fileInputRef}
                id="ppt-source-file"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  handleFileChange(f);
                }}
              />
              {selectedFile ? (
                <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="h-4 w-4 text-primary shrink-0" />
                    <span className="truncate font-medium">
                      {selectedFile.name}
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                      ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={loading}
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    aria-label="Remove uploaded file"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-24 border-dashed flex-col gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <Upload className="h-5 w-5" />
                  <span className="text-xs sm:text-sm font-medium">
                    Choose a PDF or DOCX document (up to 10 MB)
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Tables and numbers from your file are extracted into structured table slides
                  </span>
                </Button>
              )}
            </div>

            {/* Instructions / Topic */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="instructions">
                  {selectedFile
                    ? "Optional instructions (focus areas, sections, emphasis)"
                    : "Topic or presentation brief"}
                </Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {instructions.length}/{DECK_BOUNDS.MAX_INSTRUCTIONS_CHARS}
                </span>
              </div>
              <Textarea
                id="instructions"
                value={instructions}
                onChange={(e) =>
                  setInstructions(
                    e.target.value.slice(0, DECK_BOUNDS.MAX_INSTRUCTIONS_CHARS),
                  )
                }
                maxLength={DECK_BOUNDS.MAX_INSTRUCTIONS_CHARS}
                placeholder={
                  selectedFile
                    ? "Optional: e.g. Focus on methodology, include financial comparison tables, and highlight open gaps."
                    : "e.g. Introduction to Graph Neural Networks for a 2nd-year CS seminar"
                }
                rows={3}
              />
            </div>

            {/* Audience + Slide Count (6-20) */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="audience">Audience (optional)</Label>
                <Input
                  id="audience"
                  value={audience}
                  onChange={(e) =>
                    setAudience(
                      e.target.value.slice(0, DECK_BOUNDS.MAX_AUDIENCE_CHARS),
                    )
                  }
                  maxLength={DECK_BOUNDS.MAX_AUDIENCE_CHARS}
                  placeholder="Faculty review, engineering team, classmates…"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="count">Target slides (6–20)</Label>
                  <span className="text-sm font-semibold tabular-nums">
                    {slideCount} slides
                  </span>
                </div>
                <Slider
                  id="count"
                  min={DECK_BOUNDS.MIN_SLIDES}
                  max={DECK_BOUNDS.MAX_SLIDES}
                  step={1}
                  value={[slideCount]}
                  onValueChange={(v) => setSlideCount(v[0])}
                  className="pt-3"
                />
              </div>
            </div>

            <div className="rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
              Grounded generation: only facts and figures present in your uploaded document are included. Missing data is marked as not specified rather than invented, and dense slides auto-split so text wraps cleanly without overflow.
            </div>

            {isSignedIn ? (
              <div className="space-y-3">
                {slidesQuota.isLimitReached && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                    {slidesQuota.limitMessage}
                  </div>
                )}
                <Button
                  type="button"
                  onClick={() => void generate()}
                  disabled={!canGenerate}
                  className="w-full sm:w-auto gap-2"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {loading ? "Building presentation…" : "Generate presentation"}
                </Button>
              </div>
            ) : (
              <Link to="/sign-in">
                <Button variant="outline" className="w-full sm:w-auto">
                  Sign in to generate decks ({slidesQuota.limit}/day)
                </Button>
              </Link>
            )}
          </CardContent>
        </Card>

        {/* Presentation Editor & Export Studio */}
        {deck && activeSlide && (
          <section className="space-y-6">
            {/* Deck Header & Export Bar */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-border">
              <div className="min-w-0 space-y-1">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight break-words">
                  {deck.title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
                  <span>{deck.slides.length} slides</span>
                  {deck.sourceLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[260px]">
                        Source: {deck.sourceLabel}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>Theme: {activeTheme.name}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {anySlideNeedsSplit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={autoFitAllSlides}
                    className="gap-1.5 whitespace-nowrap"
                  >
                    <Scissors className="w-4 h-4" />
                    Auto-fit slides
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleExport("pdf")}
                  disabled={exportingFormat !== null}
                  className="gap-2 flex-1 sm:flex-none whitespace-nowrap"
                >
                  {exportingFormat === "pdf" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4" />
                  )}
                  Download PDF
                </Button>
                <Button
                  type="button"
                  onClick={() => void handleExport("pptx")}
                  disabled={exportingFormat !== null}
                  className="gap-2 flex-1 sm:flex-none whitespace-nowrap"
                >
                  {exportingFormat === "pptx" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Download PPTX
                </Button>
              </div>
            </div>

            {deck.missingInfoNotes.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Information not found in source document</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-amber-800 dark:text-amber-300">
                  {deck.missingInfoNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 5 Professional Themes Selector */}
            <div className="space-y-2.5">
              <Label className="text-xs font-semibold text-muted-foreground">
                Presentation theme (live preview and export)
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {DECK_THEMES.map((t) => {
                  const selected = t.id === selectedThemeId;
                  const swatch = THEME_PREVIEW_STYLES[t.id].swatchClass;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedThemeId(t.id)}
                      className={`text-left rounded-lg border p-3 transition-colors flex items-start gap-2.5 ${
                        selected
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 h-5 w-5 rounded border border-black/15 shrink-0 flex items-center justify-center ${swatch}`}
                      >
                        {selected && <Check className="h-3.5 w-3.5 text-white" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-foreground truncate">
                          {t.name}
                        </span>
                        <span className="block text-[11px] text-muted-foreground line-clamp-1">
                          {t.tagline}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mobile Horizontal Slide Strip */}
            <div className="lg:hidden space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  Slides ({clampedActiveIdx + 1}/{deck.slides.length})
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addSlide}
                  className="h-8 gap-1 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add slide
                </Button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {deck.slides.map((sl, idx) => {
                  const active = idx === clampedActiveIdx;
                  return (
                    <button
                      key={sl.id}
                      type="button"
                      onClick={() => setActiveSlideIndex(idx)}
                      className={`shrink-0 w-44 rounded-lg border p-2.5 text-left transition-colors ${
                        active
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {String(idx + 1).padStart(2, "0")} · {SLIDE_KIND_LABELS[sl.kind]}
                      </div>
                      <div className="text-xs font-medium text-foreground truncate mt-0.5">
                        {sl.title}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => moveSlide(clampedActiveIdx, -1)}
                  disabled={clampedActiveIdx === 0}
                  className="h-9 flex-1 gap-1 text-xs"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                  Move up
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => moveSlide(clampedActiveIdx, 1)}
                  disabled={clampedActiveIdx >= deck.slides.length - 1}
                  className="h-9 flex-1 gap-1 text-xs"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                  Move down
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => deleteSlide(clampedActiveIdx)}
                  disabled={deck.slides.length <= 1}
                  className="h-9 gap-1 text-xs text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
            </div>

            {/* Desktop Navigator + Preview + Editor Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Desktop Vertical Slide Navigator */}
              <aside className="hidden lg:flex lg:col-span-4 xl:col-span-3 flex-col rounded-lg border border-border bg-card overflow-hidden">
                <div className="px-3.5 py-3 border-b border-border flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground tabular-nums">
                    Slides ({deck.slides.length})
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addSlide}
                    className="h-7 px-2.5 gap-1 text-xs whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>

                <div className="max-h-[720px] overflow-y-auto divide-y divide-border">
                  {deck.slides.map((sl, idx) => {
                    const active = idx === clampedActiveIdx;
                    const needsSplit = estimateSlideLineLoad(sl).exceedsCapacity;
                    return (
                      <div
                        key={sl.id}
                        className={`p-3 transition-colors ${
                          active ? "bg-primary/5" : "hover:bg-muted/40"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveSlideIndex(idx)}
                          className="w-full text-left space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                            <span>
                              {String(idx + 1).padStart(2, "0")} · {SLIDE_KIND_LABELS[sl.kind]}
                            </span>
                            {needsSplit && (
                              <span className="text-amber-600 dark:text-amber-400 font-medium">
                                Long
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-xs font-medium break-words line-clamp-2 ${
                              active ? "text-primary" : "text-foreground"
                            }`}
                          >
                            {sl.title}
                          </div>
                        </button>

                        <div className="mt-2 flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            disabled={idx === 0}
                            onClick={() => moveSlide(idx, -1)}
                            aria-label={`Move slide ${idx + 1} up`}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            disabled={idx >= deck.slides.length - 1}
                            onClick={() => moveSlide(idx, 1)}
                            aria-label={`Move slide ${idx + 1} down`}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            disabled={deck.slides.length <= 1}
                            onClick={() => deleteSlide(idx)}
                            aria-label={`Delete slide ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Live 16:9 Preview + Speaker Notes + Editor */}
              <div className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
                <div className="space-y-2.5">
                  <SlidePreviewCanvas
                    slide={activeSlide}
                    slideIndex={clampedActiveIdx}
                    totalSlides={deck.slides.length}
                    deckTitle={deck.title}
                    theme={activeTheme}
                  />

                  <div className="rounded-lg border border-border bg-muted/20 px-4 py-3 text-xs space-y-1">
                    <span className="font-semibold text-foreground">
                      Speaker notes
                    </span>
                    <p className="text-muted-foreground break-words">
                      {activeSlide.notes || "No speaker notes added for this slide."}
                    </p>
                  </div>
                </div>

                <SlideEditorPanel
                  slide={activeSlide}
                  slideIndex={clampedActiveIdx}
                  onChange={(updated) => updateSlideAt(clampedActiveIdx, updated)}
                  onSplitCurrentSlide={() => splitSlideAt(clampedActiveIdx)}
                />
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
