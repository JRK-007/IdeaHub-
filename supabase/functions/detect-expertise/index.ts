import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import { consumeAiQuota } from "../_shared/aiQuota.ts";
import { getAiKey } from "../_shared/aiProvider.ts";

const json = (
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }

  if (!originAllowed) {
    return json({ success: false, error: 'Origin not allowed.' }, 403, corsHeaders);
  }

  if (req.method !== 'POST') {
    return json({ success: false, error: 'Method not allowed.' }, 405, corsHeaders);
  }

  try {
    // Securely verify the Clerk JWT token with signature validation
    let userId: string;
    try {
      userId = await verifyClerkToken(req.headers.get('Authorization'));
    } catch (error) {
      console.log('Authentication failed:', error instanceof Error ? error.message : 'Unknown error');
      return json(
        { success: false, error: 'Authentication required. Please sign in.' },
        401,
        corsHeaders,
      );
    }

    let body: Record<string, unknown> | null = null;
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return json({ success: false, error: 'Invalid JSON body.' }, 400, corsHeaders);
    }

    const background = body?.background;

    // Input validation
    if (!background || typeof background !== 'string' || !background.trim()) {
      return json({ success: false, error: 'Background text is required' }, 400, corsHeaders);
    }

    if (background.length > 1000) {
      return json(
        { success: false, error: 'Background text too long (max 1000 characters)' },
        400,
        corsHeaders,
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const LOVABLE_API_KEY = getAiKey();
    if (!supabaseUrl || !serviceRoleKey || !LOVABLE_API_KEY) {
      console.error("detect-expertise missing required server configuration");
      return json({ success: false, error: 'AI service not configured' }, 500, corsHeaders);
    }

    const supa = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
    const quotaCheck = await consumeAiQuota(supa, userId, 'expertise');
    if (!quotaCheck.ok) {
      return json(
        {
          success: false,
          error: quotaCheck.error,
          ...(quotaCheck.quota
            ? {
                quota: quotaCheck.quota,
                limit: quotaCheck.quota.limit,
                remaining: quotaCheck.quota.remaining,
                resetAt: quotaCheck.quota.resetAt,
              }
            : {}),
        },
        quotaCheck.status,
        corsHeaders,
      );
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          {
            role: "system",
            content: `You are an expert at analyzing professional and educational backgrounds to suggest relevant tools, technologies, and areas of expertise. Based on the user's background, suggest 5-10 relevant skills, tools, or areas of expertise they likely use or should learn. Return ONLY a JSON array of strings with the suggestions. No explanation, just the JSON array.

Examples:
- For a "Computer Science student": ["Python", "JavaScript", "Data Structures", "Algorithms", "Git", "Machine Learning", "Web Development"]
- For an "Electrical Engineer at Tesla": ["AutoCAD", "MATLAB", "Circuit Design", "Power Systems", "Control Systems", "Embedded Systems"]
- For a "Marketing Professional": ["Google Analytics", "SEO", "Content Marketing", "Social Media Marketing", "Email Marketing", "A/B Testing"]`
          },
          {
            role: "user",
            content: `Analyze this background and suggest relevant tools/expertise: "${background}"`
          }
        ],
        temperature: 0.7,
        max_tokens: 500,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: 'Rate limit exceeded. Please try again later.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: 'AI service credits exhausted.' }),
          { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      console.error("AI gateway error:", response.status);
      return new Response(
        JSON.stringify({ error: 'AI service error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "[]";
    
    // Parse the JSON array from the response
    let suggestions: string[] = [];
    try {
      // Try to extract JSON array from the response
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        suggestions = JSON.parse(jsonMatch[0]);
      }
    } catch {
      console.error("Failed to parse AI response");
      suggestions = [];
    }

    // Ensure we only return strings and limit to 10
    suggestions = suggestions
      .filter((s: unknown) => typeof s === 'string')
      .slice(0, 10);

    return json(
      { success: true, suggestions, quota: quotaCheck.quota },
      200,
      corsHeaders,
    );
  } catch (error) {
    console.error("detect-expertise error:", error instanceof Error ? error.message : error);
    return json({ success: false, error: 'Internal server error' }, 500, corsHeaders);
  }
});
