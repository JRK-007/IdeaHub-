import { useState } from "react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { usePortalAccess } from "@/hooks/usePortalAccess";
import { portalPersona } from "@/lib/portals";
import { Loader2, Presentation, Download, Sparkles } from "lucide-react";

const ENDPOINT = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-ppt-maker`;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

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
  const { portalKey, config } = usePortalAccess();
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [slideCount, setSlideCount] = useState(8);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deck, setDeck] = useState<Deck | null>(null);

  const generate = async () => {
    if (!topic.trim() || loading) return;
    setLoading(true);
    setDeck(null);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${PUBLISHABLE_KEY}`,
          apikey: PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          topic: topic.trim(),
          slideCount,
          audience: audience.trim() || config.name,
          persona: portalPersona(portalKey),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || payload.success === false) {
        throw new Error(payload.error || "Could not generate the deck.");
      }
      setDeck(payload.deck as Deck);
    } catch (err) {
      toast({
        title: "AI PPT Maker",
        description: err instanceof Error ? err.message : "Something went wrong.",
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
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center">
              <Presentation className="w-6 h-6 text-primary" />
            </div>
            <h1 className="text-2xl font-bold">AI PPT Maker</h1>
          </div>
          <p className="text-muted-foreground">
            Generates a deck tuned to your {config.name.toLowerCase()} — then exports a real .pptx file.
          </p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Describe your presentation</CardTitle>
            <CardDescription>Topic, audience and length. Everything else is handled for you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="topic">Topic</Label>
              <Textarea
                id="topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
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
                  onChange={(e) => setAudience(e.target.value)}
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
            <Button onClick={generate} disabled={loading || !topic.trim()} className="gap-2">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? "Building your deck…" : "Generate deck"}
            </Button>
          </CardContent>
        </Card>

        {deck && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">{deck.title}</h2>
                {deck.subtitle && <p className="text-muted-foreground">{deck.subtitle}</p>}
              </div>
              <Button onClick={exportPptx} disabled={exporting} variant="outline" className="gap-2">
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Export .pptx
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {deck.slides.map((s, i) => (
                <Card key={`${s.title}-${i}`} className="border-border/60">
                  <CardHeader className="pb-2">
                    <CardDescription>Slide {i + 1}</CardDescription>
                    <CardTitle className="text-base">{s.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
                      {s.bullets.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                    {s.notes && <p className="text-xs text-muted-foreground/80 italic">Speaker note: {s.notes}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
