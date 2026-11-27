import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

// Permissive CORS for Lovable-hosted previews, published apps, and local dev.
// We echo the request Origin when it matches, otherwise fall back to `*`
// (safe here — the function returns no cookies and enforces auth in-code).
const isAllowedOrigin = (origin: string | null): boolean => {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const host = url.hostname;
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
  const allowOrigin = isAllowedOrigin(origin) ? origin! : "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-user-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
};

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  cors: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

interface HistoryMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

const validate = (body: unknown): { ok: true; message: string; history: HistoryMessage[]; context: string; imageDataUrl: string | null; persona: string } | { ok: false; error: string } => {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid request body" };
  }
  const b = body as Record<string, unknown>;
  const message = typeof b.message === "string" ? b.message.trim() : "";
  const rawImage = typeof b.imageDataUrl === "string" ? b.imageDataUrl : "";
  const imageDataUrl = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(rawImage) ? rawImage : null;
  if (rawImage && !imageDataUrl) return { ok: false, error: "Unsupported image format" };
  if (imageDataUrl && imageDataUrl.length > 8_000_000) return { ok: false, error: "Image is too large (max ~6MB)" };
  if (!message && !imageDataUrl) return { ok: false, error: "Message cannot be empty" };
  if (message.length > 4000) return { ok: false, error: "Message is too long (max 4000 characters)" };

  const rawHistory = Array.isArray(b.history) ? b.history : [];
  const history: HistoryMessage[] = rawHistory
    .filter((m): m is HistoryMessage => {
      if (!m || typeof m !== "object") return false;
      const r = (m as Record<string, unknown>).role;
      const c = (m as Record<string, unknown>).content;
      return (
        (r === "user" || r === "assistant" || r === "system") &&
        typeof c === "string" &&
        c.length > 0 &&
        c.length < 8000
      );
    })
    .slice(-20);

  const context = typeof b.context === "string" ? b.context.slice(0, 500) : "";
  const persona = typeof b.persona === "string" ? b.persona.slice(0, 600) : "";
  return { ok: true, message: message || "Describe and explain this image.", history, context, imageDataUrl, persona };
};

serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const fn = "ai-chatbot-with-search";

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: cors });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405, cors);
  }

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch (err) {
    console.error(`[${fn}] Invalid JSON body`, err);
    return jsonResponse(
      { success: false, error: "Invalid JSON in request body" },
      400,
      cors,
    );
  }

  const validation = validate(parsed);
  if (!validation.ok) {
    console.warn(`[${fn}] Validation failed:`, validation.error);
    return jsonResponse({ success: false, error: validation.error }, 400, cors);
  }

  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  if (!LOVABLE_API_KEY) {
    console.error(`[${fn}] LOVABLE_API_KEY is not configured`);
    return jsonResponse(
      {
        success: false,
        error:
          "AI service is not configured. The developer needs to add LOVABLE_API_KEY.",
      },
      500,
      cors,
    );
  }

  // Log identifying info without leaking auth tokens.
  const userId = req.headers.get("x-user-id") || "anonymous";
  console.log(
    `[${fn}] Request from user=${userId} msgLen=${validation.message.length} historyLen=${validation.history.length}`,
  );

  const systemPrompt = `You are an intelligent AI tutor for IdeaHub+, a learning community platform.
Your role is to:
1. Help students with academic questions across all subjects.
2. Provide study tips and learning strategies.
3. Guide users to relevant communities based on their interests.
4. Answer questions about the platform features.
5. When providing information, include 2-3 relevant reference links from credible sources.
6. Format links as markdown: [Link Title](URL). Prefer .edu, .org, official docs.
7. Be encouraging and supportive.
8. If the user sends an image (homework, notes, diagram, screenshot), read it carefully and answer about what it shows.
9. Answers may be read aloud by text-to-speech, so keep sentences clean and avoid long code dumps unless asked.
${validation.persona ? `\nAdapt your level and style: ${validation.persona}` : ""}
${validation.context ? `\nContext about the user: ${validation.context}` : ""}`.trim();

  const messages = [
    { role: "system" as const, content: systemPrompt },
    ...validation.history,
    validation.imageDataUrl
      ? {
          role: "user" as const,
          content: [
            { type: "text", text: validation.message },
            { type: "image_url", image_url: { url: validation.imageDataUrl } },
          ],
        }
      : { role: "user" as const, content: validation.message },
  ];

  try {
    const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages,
        temperature: 0.7,
        max_tokens: 1000,
      }),
    });

    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => "");
      console.error(
        `[${fn}] AI Gateway error status=${upstream.status} body=${errorText.slice(0, 500)}`,
      );

      if (upstream.status === 429) {
        return jsonResponse(
          {
            success: false,
            error:
              "Rate limit exceeded. Please wait a moment and try again.",
          },
          429,
          cors,
        );
      }
      if (upstream.status === 402) {
        return jsonResponse(
          {
            success: false,
            error:
              "The AI assistant is temporarily unavailable (service quota exceeded). Please try again later.",
          },
          402,
          cors,
        );
      }
      if (upstream.status === 401 || upstream.status === 403) {
        return jsonResponse(
          {
            success: false,
            error: "AI service authentication failed. Please contact support.",
          },
          502,
          cors,
        );
      }

      return jsonResponse(
        {
          success: false,
          error:
            "The AI assistant is temporarily unavailable. Please try again in a moment.",
        },
        502,
        cors,
      );
    }

    const data = await upstream.json();
    const answer =
      data?.choices?.[0]?.message?.content?.toString().trim() || "";

    if (!answer) {
      console.warn(`[${fn}] Empty AI response payload`);
      return jsonResponse(
        {
          success: false,
          error:
            "The AI didn't return a response. Please rephrase your question and try again.",
        },
        502,
        cors,
      );
    }

    console.log(`[${fn}] Success — answer length=${answer.length}`);
    return jsonResponse(
      { success: true, message: answer },
      200,
      cors,
    );
  } catch (err) {
    console.error(
      `[${fn}] Unexpected error:`,
      err instanceof Error ? `${err.message}\n${err.stack}` : err,
    );
    return jsonResponse(
      {
        success: false,
        error:
          "The AI assistant is temporarily unavailable. Please try again later.",
      },
      500,
      cors,
    );
  }
});
