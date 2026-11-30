import { useState } from "react";
import { useAuth } from "@clerk/react";
import { Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { usePortalAccess } from "@/hooks/usePortalAccess";
import { portalPersona } from "@/lib/portals";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useAiQuota } from "@/hooks/useAiQuota";
import type { AiQuotaStatus } from "../../../supabase/functions/_shared/aiLimits.ts";
import { Loader2, Presentation, Download, Sparkles, WifiOff, AlertCircle } from "lucide-react";

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://zqfbkmabjhckeyjrnprh.supabase.co";
const ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-ppt-maker`;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

interface Slide {
  title: string;
  bullets: string[];
  notes: string;
}
interface Deck {
  title: string;
  subtitle: string;
  slides: Slide[];
}

export default function AIPptMaker() {
  const { toast } = useToast();
  const { getToken, isSignedIn } = useAuth();
  const { portalKey, config } = usePortalAccess();
  const isOnline = useOnlineStatus();
  const slidesQuota = useAiQuota("slides");
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [slideCount, setSlideCount] = useState(8);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);

  const generate = async () => {
    if (!topic.trim() || loading) return;
    if (!isOnline) {
      setErrorMsg("You are offline. Reconnect to the internet to generate slide decks.");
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
    setDeck(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };
      if (PUBLISHABLE_KEY) {
        headers.apikey = PUBLISHABLE_KEY;
      }

      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify({
          topic: topic.trim().slice(0, 500),
          slideCount,
          audience: (audience.trim() || config.name).slice(0, 120),
          persona: portalPersona(portalKey).slice(0, 400),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        deck?: Deck;
        error?: string;
        quota?: Partial<AiQuotaStatus>;
      };
      if (payload.quota) {
        slidesQuota.applyServerQuota(payload.quota);
      } else if (res.status === 429) {
        slidesQuota.markLimitReached();
      }
      if (!res.ok || payload.success === false) {
        const fallback =
          res.status === 401
            ? "Authentication required. Please sign in again."
            : res.status === 429
              ? slidesQuota.limitMessage
              : "Could not generate the deck.";
        throw new Error(payload.error || fallback);
      }
      setDeck(payload.deck as Deck);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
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

  const exportPptx = async () => {
    if (!deck) return;
    setExporting(true);
    try {
      const { default: PptxGenJS } = await import("pptxgenjs");
      const pptx = new PptxGenJS();
      pptx.layout = "LAYOUT_16x9";

      const cover = pptx.addSlide();
      cover.background = { color: "0B1220" };
      cover.addText(deck.title, { x: 0.6, y: 2.0, w: 8.8, fontSize: 36, bold: true, color: "FFFFFF" });
      if (deck.subtitle) {
        cover.addText(deck.subtitle, { x: 0.6, y: 3.1, w: 8.8, fontSize: 18, color: "9CB3D9" });
      }

      deck.slides.forEach((s) => {
        const slide = pptx.addSlide();
        slide.background = { color: "FFFFFF" };
        slide.addText(s.title, { x: 0.6, y: 0.5, w: 8.8, fontSize: 26, bold: true, color: "111827" });
        if (s.bullets.length) {
          slide.addText(
            s.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
            { x: 0.8, y: 1.4, w: 8.4, h: 3.6, fontSize: 16, color: "1F2937", lineSpacingMultiple: 1.3 },
          );
        }
        if (s.notes) slide.addNotes(s.notes);
      });

      await pptx.writeFile({ fileName: `${deck.title.slice(0, 60) || "ideahub-deck"}.pptx` });
    } catch (err) {
      toast({
        title: "Export failed",
        description: err instanceof Error ? err.message : "Could not export the deck.",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8 max-w-5xl space-y-8">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Presentation className="w-6 h-6 text-primary" />
            </div>
            <h1 className="text-2xl font-bold break-words">AI PPT Maker</h1>
          </div>
          <p className="text-muted-foreground">
            Generates a deck tuned to your {config.name.toLowerCase()} — then exports a real .pptx file.
          </p>
        </header>

        {!isOnline && (
          <Card className="border-amber-500/40 bg-amber-500/10">
            <CardContent className="p-4 flex items-center gap-3 text-sm">
              <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>You are offline. Reconnect to generate new slide decks.</span>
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
              <Button variant="outline" size="sm" onClick={() => void generate()} disabled={!isOnline || loading || !topic.trim()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-lg">Describe your presentation</CardTitle>
              <CardDescription>Topic, audience and length. Everything else is handled for you.</CardDescription>
            </div>
            {isSignedIn && (
              <span className="text-xs font-medium text-muted-foreground">
                {slidesQuota.remaining} of {slidesQuota.limit} slide decks left today
              </span>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="topic">Topic</Label>
              <Textarea
                id="topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value.slice(0, 500))}
                maxLength={500}
                placeholder="e.g. Introduction to Graph Neural Networks for a 2nd-year CS class"
                rows={3}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="audience">Audience (optional)</Label>
                <Input
                  id="audience"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value.slice(0, 120))}
                  maxLength={120}
                  placeholder="Final-year students, faculty panel, investors…"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="count">Slides: {slideCount}</Label>
                <Slider
                  id="count"
                  min={3}
                  max={20}
                  step={1}
                  value={[slideCount]}
                  onValueChange={(v) => setSlideCount(v[0])}
                  className="pt-3"
                />
              </div>
            </div>
            {isSignedIn ? (
              <div className="space-y-3">
                {slidesQuota.isLimitReached && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
                    {slidesQuota.limitMessage}
                  </div>
                )}
                <Button
                  onClick={generate}
                  disabled={loading || !topic.trim() || !isOnline || slidesQuota.isLimitReached}
                  className="w-full sm:w-auto gap-2"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {loading ? "Building your deck…" : "Generate deck"}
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

        {deck && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold break-words">{deck.title}</h2>
                {deck.subtitle && <p className="text-muted-foreground break-words">{deck.subtitle}</p>}
              </div>
              <Button onClick={exportPptx} disabled={exporting} variant="outline" className="gap-2 w-full sm:w-auto">
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Export .pptx
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {deck.slides.map((s, i) => (
                <Card key={`${s.title}-${i}`} className="border-border/60 min-w-0">
                  <CardHeader className="pb-2">
                    <CardDescription>Slide {i + 1}</CardDescription>
                    <CardTitle className="text-base break-words">{s.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground break-words">
                      {s.bullets.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                    {s.notes && <p className="text-xs text-muted-foreground/80 italic break-words">Speaker note: {s.notes}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
