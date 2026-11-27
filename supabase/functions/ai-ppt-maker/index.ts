import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const isAllowedOrigin = (origin: string | null): boolean => {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".lovable.app") ||
      host.endsWith(".lovable.dev") ||
      host.endsWith(".lovableproject.com") ||
      host.endsWith(".sandbox.lovable.dev")
    );
  } catch {
    return false;
  }
};

const buildCorsHeaders = (req: Request): Record<string, string> => {
  const origin = req.headers.get("origin");
  return {
    "Access-Control-Allow-Origin": isAllowedOrigin(origin) ? origin! : "*",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-user-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
};

const json = (body: Record<string, unknown>, status: number, cors: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const fn = "ai-ppt-maker";
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405, cors);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "Invalid JSON body" }, 400, cors);
  }

  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  if (!topic) return json({ success: false, error: "Topic is required" }, 400, cors);
  if (topic.length > 500) return json({ success: false, error: "Topic is too long (max 500 characters)" }, 400, cors);

  const slideCount = Math.min(Math.max(Number(body.slideCount) || 8, 3), 20);
  const audience = typeof body.audience === "string" ? body.audience.slice(0, 120) : "students";
  const tone = typeof body.tone === "string" ? body.tone.slice(0, 60) : "clear and engaging";
  const persona = typeof body.persona === "string" ? body.persona.slice(0, 400) : "";

  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  if (!LOVABLE_API_KEY) {
    return json({ success: false, error: "AI service is not configured." }, 500, cors);
  }

  const systemPrompt = `You are a presentation designer for IdeaHub+.
Return ONLY valid JSON, no markdown fences, matching exactly:
{"title":string,"subtitle":string,"slides":[{"title":string,"bullets":[string],"notes":string}]}
Rules:
- Produce exactly ${slideCount} slides including an agenda slide and a closing/summary slide.
- 3 to 5 bullets per slide, each under 140 characters, no markdown symbols.
- "notes" is a 1-2 sentence speaker note.
- Audience: ${audience}. Tone: ${tone}.
${persona ? `- Audience context: ${persona}` : ""}`;

  try {
    const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Create a presentation about: ${topic}` },
        ],
        temperature: 0.6,
        max_tokens: 3000,
      }),
    });

    if (!upstream.ok) {
      const text = await upstream.text().catch(() => "");
      console.error(`[${fn}] gateway error ${upstream.status} ${text.slice(0, 300)}`);
      if (upstream.status === 429) return json({ success: false, error: "Rate limit exceeded. Try again shortly." }, 429, cors);
      if (upstream.status === 402) return json({ success: false, error: "AI credits exhausted. Try again later." }, 402, cors);
      return json({ success: false, error: "The slide generator is temporarily unavailable." }, 502, cors);
    }

    const data = await upstream.json();
    const raw = data?.choices?.[0]?.message?.content?.toString() ?? "";
    const cleaned = raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();

    let deck: unknown;
    try {
      deck = JSON.parse(cleaned);
    } catch {
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start === -1 || end === -1) {
        console.error(`[${fn}] unparseable model output: ${cleaned.slice(0, 300)}`);
        return json({ success: false, error: "The AI returned an unreadable deck. Try again." }, 502, cors);
      }
      try {
        deck = JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return json({ success: false, error: "The AI returned an unreadable deck. Try again." }, 502, cors);
      }
    }

    const d = deck as { title?: unknown; subtitle?: unknown; slides?: unknown };
    const slides = Array.isArray(d.slides)
      ? d.slides
          .map((s) => {
            const o = s as Record<string, unknown>;
            return {
              title: typeof o.title === "string" ? o.title : "",
              bullets: Array.isArray(o.bullets) ? o.bullets.filter((b): b is string => typeof b === "string") : [],
              notes: typeof o.notes === "string" ? o.notes : "",
            };
          })
          .filter((s) => s.title || s.bullets.length)
      : [];

    if (!slides.length) return json({ success: false, error: "The AI produced no slides. Try a more specific topic." }, 502, cors);

    return json(
      {
        success: true,
        deck: {
          title: typeof d.title === "string" && d.title ? d.title : topic,
          subtitle: typeof d.subtitle === "string" ? d.subtitle : "",
          slides,
        },
      },
      200,
      cors,
    );
  } catch (err) {
    console.error(`[${fn}] unexpected`, err instanceof Error ? err.message : err);
    return json({ success: false, error: "The slide generator failed. Please try again." }, 500, cors);
  }
});
