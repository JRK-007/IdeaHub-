import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { verifyClerkToken } from "../_shared/auth.ts";

const ALLOWED_ORIGINS = [
  'https://oujhkwyquwbuwwextzhx.lovableproject.com',
  'https://ideahub.lovable.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173'
];

function getCorsHeaders(origin: string | null) {
  const allowedOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

serve(async (req) => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get authorization header and verify the token
    const authHeader = req.headers.get('Authorization');
    
    // Securely verify the Clerk JWT token with signature validation
    try {
      await verifyClerkToken(authHeader);
    } catch (error) {
      console.log('Authentication failed:', error instanceof Error ? error.message : 'Unknown error');
      return new Response(
        JSON.stringify({ error: 'Authentication failed' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { background } = await req.json();

    // Input validation
    if (!background || typeof background !== 'string') {
      return new Response(
        JSON.stringify({ error: 'Background text is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (background.length > 1000) {
      return new Response(
        JSON.stringify({ error: 'Background text too long (max 1000 characters)' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY not configured");
      return new Response(
        JSON.stringify({ error: 'AI service not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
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

    return new Response(
      JSON.stringify({ suggestions }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error("detect-expertise error");
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
