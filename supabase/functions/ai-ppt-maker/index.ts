import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

const SLIDES_DAILY_LIMIT = 3;
const MAX_BODY_BYTES = 16_384;
const MAX_TOPIC_CHARS = 500;
const MAX_AUDIENCE_CHARS = 120;
const MAX_TONE_CHARS = 60;
const MAX_PERSONA_CHARS = 400;

const json = (
  body: Record<string, unknown>,
  status: number,
  cors: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

serve(async (req) => {
  const fn = "ai-ppt-maker";
  const { allowed: originAllowed, headers: cors } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: cors });
  }
  if (!originAllowed) {
    return json({ success: false, error: "Origin not allowed." }, 403, cors);
  }
  if (req.method !== "POST") {
    return json({ success: false, error: "Method not allowed." }, 405, cors);
  }

  // Verify Clerk JWT server-side; ignore any x-user-id header
  let userId: string;
  try {
    userId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch {
    return json(
      {
        success: false,
        error: "Authentication required. Please sign in to generate slide decks.",
      },
      401,
      cors,
    );
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return json({ success: false, error: "Request payload is too large." }, 413, cors);
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return json({ success: false, error: "Failed to read request body." }, 400, cors);
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json({ success: false, error: "Request payload is too large." }, 413, cors);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = rawBody ? JSON.parse(rawBody) : null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ success: false, error: "Invalid JSON body." }, 400, cors);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ success: false, error: "Invalid JSON body." }, 400, cors);
  }

  if (typeof body.topic !== "string") {
    return json({ success: false, error: "Topic is required." }, 400, cors);
  }
  const topic = body.topic.trim();
  if (!topic) return json({ success: false, error: "Topic is required." }, 400, cors);
  if (topic.length > MAX_TOPIC_CHARS) {
    return json(
      { success: false, error: `Topic is too long (max ${MAX_TOPIC_CHARS} characters).` },
      400,
      cors,
    );
  }

  const slideCount = Math.min(Math.max(Math.round(Number(body.slideCount) || 8), 3), 20);
  const audience =
    typeof body.audience === "string" && body.audience.trim()
      ? body.audience.trim().slice(0, MAX_AUDIENCE_CHARS)
      : "students";
  const tone =
    typeof body.tone === "string" && body.tone.trim()
      ? body.tone.trim().slice(0, MAX_TONE_CHARS)
      : "clear and engaging";
  const persona =
    typeof body.persona === "string" ? body.persona.trim().slice(0, MAX_PERSONA_CHARS) : "";

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  if (!supabaseUrl || !serviceRoleKey || !LOVABLE_API_KEY) {
    return json({ success: false, error: "AI service is not configured." }, 500, cors);
  }

  // Enforce per-user daily slide deck limit (3/day) in database
  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const { data: quota, error: quotaError } = await supa.rpc("consume_ai_daily_quota", {
    p_user_id: userId,
    p_feature: "slides",
    p_limit: SLIDES_DAILY_LIMIT,
  });

  if (quotaError) {
    console.error(`[${fn}] Quota check error:`, quotaError.message);
    return json(
      { success: false, error: "Could not verify usage limit. Please try again." },
      500,
      cors,
    );
  }

  const quotaResult = quota as { allowed?: boolean; reset_at?: string } | null;
  if (!quotaResult?.allowed) {
    return json(
      {
        success: false,
        error: `Daily slide deck limit reached (${SLIDES_DAILY_LIMIT}/${SLIDES_DAILY_LIMIT} decks generated today). Your limit resets tomorrow.`,
        limit: SLIDES_DAILY_LIMIT,
        remaining: 0,
        resetAt: quotaResult?.reset_at ?? null,
      },
      429,
      cors,
    );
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
      if (upstream.status === 429) {
        return json({ success: false, error: "AI service is busy right now. Try again shortly." }, 429, cors);
      }
      if (upstream.status === 402) {
        return json({ success: false, error: "AI credits exhausted. Try again later." }, 402, cors);
      }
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

    if (!slides.length) {
      return json({ success: false, error: "The AI produced no slides. Try a more specific topic." }, 502, cors);
    }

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
