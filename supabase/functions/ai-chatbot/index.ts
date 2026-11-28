import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

const CHAT_DAILY_LIMIT = 20;
const MAX_BODY_BYTES = 32_768;
const MAX_MESSAGE_CHARS = 1000;
const MAX_CONTEXT_CHARS = 500;
const MAX_HISTORY_ITEMS = 10;
const MAX_HISTORY_MSG_CHARS = 1000;
const MAX_HISTORY_TOTAL_CHARS = 6000;

interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

const validatePayload = (
  body: unknown,
):
  | { ok: true; message: string; context?: string; history: HistoryMessage[] }
  | { ok: false; error: string } => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body." };
  }

  const b = body as Record<string, unknown>;
  if (typeof b.message !== "string") {
    return { ok: false, error: "Message must be a string." };
  }
  const message = b.message.trim();
  if (!message) {
    return { ok: false, error: "Message cannot be empty." };
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return { ok: false, error: `Message must be at most ${MAX_MESSAGE_CHARS} characters.` };
  }

  let context: string | undefined;
  if (b.context !== undefined && b.context !== null) {
    if (typeof b.context !== "string") {
      return { ok: false, error: "Context must be a string." };
    }
    if (b.context.trim().length > MAX_CONTEXT_CHARS) {
      return { ok: false, error: `Context must be at most ${MAX_CONTEXT_CHARS} characters.` };
    }
    context = b.context.trim() || undefined;
  }

  const history: HistoryMessage[] = [];
  if (b.history !== undefined && b.history !== null) {
    if (!Array.isArray(b.history)) {
      return { ok: false, error: "History must be an array." };
    }
    if (b.history.length > 50) {
      return { ok: false, error: "History has too many messages." };
    }
    let totalChars = 0;
    const recent = b.history.slice(-MAX_HISTORY_ITEMS);
    for (const item of recent) {
      if (!item || typeof item !== "object") continue;
      const role = (item as Record<string, unknown>).role;
      const content = (item as Record<string, unknown>).content;
      if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
        continue;
      }
      const trimmed = content.trim();
      if (!trimmed || trimmed.length > MAX_HISTORY_MSG_CHARS) {
        return {
          ok: false,
          error: `Each history message must be between 1 and ${MAX_HISTORY_MSG_CHARS} characters.`,
        };
      }
      totalChars += trimmed.length;
      if (totalChars > MAX_HISTORY_TOTAL_CHARS) {
        return {
          ok: false,
          error: `Conversation history exceeds ${MAX_HISTORY_TOTAL_CHARS} characters.`,
        };
      }
      history.push({ role, content: trimmed });
    }
  }

  return { ok: true, message, context, history };
};

serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }

  if (!originAllowed) {
    return jsonResponse({ success: false, error: "Origin not allowed." }, 403, corsHeaders);
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed." }, 405, corsHeaders);
  }

  // Require valid Clerk JWT verified server-side (ignore any x-user-id header)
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
      corsHeaders,
    );
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ success: false, error: "Request payload is too large." }, 413, corsHeaders);
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return jsonResponse({ success: false, error: "Failed to read request body." }, 400, corsHeaders);
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return jsonResponse({ success: false, error: "Request payload is too large." }, 413, corsHeaders);
  }

  let parsedBody: unknown;
  try {
    parsedBody = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON in request body." }, 400, corsHeaders);
  }

  const validation = validatePayload(parsedBody);
  if (!validation.ok) {
    return jsonResponse({ success: false, error: validation.error }, 400, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");

  if (!supabaseUrl || !serviceRoleKey || !lovableApiKey) {
    console.error("[ai-chatbot] Missing required server configuration");
    return jsonResponse(
      { success: false, error: "AI service is not configured." },
      500,
      corsHeaders,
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
    console.error("[ai-chatbot] Quota check error:", quotaError.message);
    return jsonResponse(
      { success: false, error: "Could not verify usage limit. Please try again." },
      500,
      corsHeaders,
    );
  }

  const quotaResult = quota as { allowed?: boolean; limit?: number; reset_at?: string } | null;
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
      corsHeaders,
    );
  }

  try {
    const systemPrompt = `You are IdeaHub+ AI Assistant, a helpful and knowledgeable chatbot for a learning community platform. You help users with:

1. Academic questions in any subject (science, technology, mathematics, arts, languages, etc.)
2. Study tips and learning strategies
3. Community guidance and platform navigation
4. Career advice and skill development
5. Project ideas and collaboration suggestions

${validation.context ? `Additional context: ${validation.context}` : ""}`.trim();

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          ...validation.history,
          { role: "user", content: validation.message },
        ],
        max_tokens: 1000,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      console.error("[ai-chatbot] Upstream AI error:", response.status);
      if (response.status === 429) {
        return jsonResponse(
          { success: false, error: "AI service is busy right now. Please try again in a moment." },
          429,
          corsHeaders,
        );
      }
      return jsonResponse(
        { success: false, error: "The AI assistant is temporarily unavailable." },
        502,
        corsHeaders,
      );
    }

    const data = await response.json();
    const aiResponse = data?.choices?.[0]?.message?.content?.toString().trim() || "";
    if (!aiResponse) {
      return jsonResponse(
        { success: false, error: "The AI did not return a response. Please try again." },
        502,
        corsHeaders,
      );
    }

    return jsonResponse({ response: aiResponse, success: true }, 200, corsHeaders);
  } catch (err) {
    console.error("[ai-chatbot] Unexpected error:", err instanceof Error ? err.message : err);
    return jsonResponse(
      { success: false, error: "An unexpected error occurred. Please try again." },
      500,
      corsHeaders,
    );
  }
});