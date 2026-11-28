import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

const CHAT_DAILY_LIMIT = 20;
const MAX_BODY_BYTES = 7_500_000;
const MAX_MESSAGE_CHARS = 2000;
const MAX_CONTEXT_CHARS = 500;
const MAX_PERSONA_CHARS = 500;
const MAX_HISTORY_ITEMS = 10;
const MAX_HISTORY_MSG_CHARS = 2000;
const MAX_HISTORY_TOTAL_CHARS = 10_000;
const MAX_IMAGE_DATA_URL_CHARS = 7_000_000;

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
  role: "user" | "assistant";
  content: string;
}

const validate = (
  body: unknown,
):
  | {
      ok: true;
      message: string;
      history: HistoryMessage[];
      context: string;
      imageDataUrl: string | null;
      persona: string;
    }
  | { ok: false; error: string } => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body." };
  }
  const b = body as Record<string, unknown>;

  if (b.message !== undefined && typeof b.message !== "string") {
    return { ok: false, error: "Message must be a string." };
  }
  const message = typeof b.message === "string" ? b.message.trim() : "";

  if (b.imageDataUrl !== undefined && b.imageDataUrl !== null && typeof b.imageDataUrl !== "string") {
    return { ok: false, error: "Invalid image attachment." };
  }
  const rawImage = typeof b.imageDataUrl === "string" ? b.imageDataUrl : "";
  const imageDataUrl = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(rawImage)
    ? rawImage
    : null;
  if (rawImage && !imageDataUrl) {
    return { ok: false, error: "Unsupported image format." };
  }
  if (imageDataUrl && imageDataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
    return { ok: false, error: "Image is too large (max ~5MB)." };
  }
  if (!message && !imageDataUrl) {
    return { ok: false, error: "Message cannot be empty." };
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return { ok: false, error: `Message is too long (max ${MAX_MESSAGE_CHARS} characters).` };
  }

  if (b.history !== undefined && b.history !== null && !Array.isArray(b.history)) {
    return { ok: false, error: "History must be an array." };
  }
  const rawHistory = Array.isArray(b.history) ? b.history : [];
  if (rawHistory.length > 50) {
    return { ok: false, error: "Conversation history is too large." };
  }

  const history: HistoryMessage[] = [];
  let totalHistoryChars = 0;
  for (const m of rawHistory.slice(-MAX_HISTORY_ITEMS)) {
    if (!m || typeof m !== "object") continue;
    const r = (m as Record<string, unknown>).role;
    const c = (m as Record<string, unknown>).content;
    // Never accept client-injected 'system' role in history
    if ((r !== "user" && r !== "assistant") || typeof c !== "string") {
      continue;
    }
    const trimmed = c.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_HISTORY_MSG_CHARS) {
      return {
        ok: false,
        error: `History message exceeds ${MAX_HISTORY_MSG_CHARS} characters.`,
      };
    }
    totalHistoryChars += trimmed.length;
    if (totalHistoryChars > MAX_HISTORY_TOTAL_CHARS) {
      return {
        ok: false,
        error: `Conversation history exceeds ${MAX_HISTORY_TOTAL_CHARS} characters.`,
      };
    }
    history.push({ role: r, content: trimmed });
  }

  const context = typeof b.context === "string" ? b.context.trim().slice(0, MAX_CONTEXT_CHARS) : "";
  const persona = typeof b.persona === "string" ? b.persona.trim().slice(0, MAX_PERSONA_CHARS) : "";

  return {
    ok: true,
    message: message || "Describe and explain this image.",
    history,
    context,
    imageDataUrl,
    persona,
  };
};

serve(async (req) => {
  const fn = "ai-chatbot-with-search";
  const { allowed: originAllowed, headers: cors } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: cors });
  }

  if (!originAllowed) {
    return jsonResponse({ success: false, error: "Origin not allowed." }, 403, cors);
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed." }, 405, cors);
  }

  // Verify Clerk JWT server-side; ignore any x-user-id header
  let userId: string;
  try {
    userId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch {
    return jsonResponse(
      {
        success: false,
        error: "Authentication required. Please sign in to use the AI assistant.",
      },
      401,
      cors,
    );
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ success: false, error: "Request payload is too large." }, 413, cors);
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return jsonResponse({ success: false, error: "Failed to read request body." }, 400, cors);
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return jsonResponse({ success: false, error: "Request payload is too large." }, 413, cors);
  }

  let parsed: unknown;
  try {
    parsed = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return jsonResponse(
      { success: false, error: "Invalid JSON in request body." },
      400,
      cors,
    );
  }

  const validation = validate(parsed);
  if (!validation.ok) {
    return jsonResponse({ success: false, error: validation.error }, 400, cors);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

  if (!supabaseUrl || !serviceRoleKey || !LOVABLE_API_KEY) {
    console.error(`[${fn}] Missing required server configuration`);
    return jsonResponse(
      { success: false, error: "AI service is not configured." },
      500,
      cors,
    );
  }

  // Enforce per-user daily chat limit (20/day) in database
  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const { data: quota, error: quotaError } = await supa.rpc("consume_ai_daily_quota", {
    p_user_id: userId,
    p_feature: "chat",
    p_limit: CHAT_DAILY_LIMIT,
  });

  if (quotaError) {
    console.error(`[${fn}] Quota check error:`, quotaError.message);
    return jsonResponse(
      { success: false, error: "Could not verify usage limit. Please try again." },
      500,
      cors,
    );
  }

  const quotaResult = quota as { allowed?: boolean; reset_at?: string } | null;
  if (!quotaResult?.allowed) {
    return jsonResponse(
      {
        success: false,
        error: `Daily chat limit reached (${CHAT_DAILY_LIMIT}/${CHAT_DAILY_LIMIT} messages used today). Your limit resets tomorrow.`,
        limit: CHAT_DAILY_LIMIT,
        remaining: 0,
        resetAt: quotaResult?.reset_at ?? null,
      },
      429,
      cors,
    );
  }

  console.log(
    `[${fn}] Verified user request msgLen=${validation.message.length} historyLen=${validation.history.length}`,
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
            error: "AI service is busy right now. Please wait a moment and try again.",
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
    const answer = data?.choices?.[0]?.message?.content?.toString().trim() || "";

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

    return jsonResponse({ success: true, message: answer }, 200, cors);
  } catch (err) {
    console.error(
      `[${fn}] Unexpected error:`,
      err instanceof Error ? err.message : err,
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
