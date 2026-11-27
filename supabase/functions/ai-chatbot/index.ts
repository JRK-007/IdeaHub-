import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

// Allowed origins for CORS
const ALLOWED_ORIGINS = [
  'https://oujhkwyquwbuwwextzhx.lovableproject.com',
  'https://ideahub.lovable.app',
  // Development origins
  'http://localhost:5173',
  'http://localhost:8080',
  'http://localhost:8888',
];

const getCorsHeaders = (req: Request): Record<string, string> => {
  const origin = req.headers.get('origin');
  
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Credentials': 'true',
      'Vary': 'Origin',
    };
  }
  
  // Return empty CORS headers for disallowed origins
  return {};
};

// Server-side input validation
const validateMessage = (message: unknown): { valid: boolean; error?: string; value?: string } => {
  if (typeof message !== 'string') {
    return { valid: false, error: 'Message must be a string' };
  }
  
  const trimmed = message.trim();
  
  if (trimmed.length === 0) {
    return { valid: false, error: 'Message cannot be empty' };
  }
  
  if (trimmed.length > 1000) {
    return { valid: false, error: 'Message must be less than 1000 characters' };
  }
  
  return { valid: true, value: trimmed };
};

const validateContext = (context: unknown): { valid: boolean; value?: string } => {
  if (context === undefined || context === null) {
    return { valid: true, value: undefined };
  }
  
  if (typeof context !== 'string') {
    return { valid: true, value: undefined }; // Ignore invalid context
  }
  
  // Limit context length
  const trimmed = context.trim().slice(0, 500);
  return { valid: true, value: trimmed };
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    
    // Validate message input
    const messageValidation = validateMessage(body.message);
    if (!messageValidation.valid) {
      console.log('Validation failed:', messageValidation.error);
      return new Response(
        JSON.stringify({ error: messageValidation.error, success: false }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    const message = messageValidation.value!;
    const contextValidation = validateContext(body.context);
    const context = contextValidation.value;
    
    const lovableApiKey = Deno.env.get('LOVABLE_API_KEY');

    if (!lovableApiKey) {
      throw new Error('Lovable AI key not configured');
    }

    const systemPrompt = `You are IdeaHub+ AI Assistant, a powerful and knowledgeable chatbot for a learning community platform. You help users with:

1. Academic questions in any subject (science, technology, mathematics, arts, languages, etc.)
2. Study tips and learning strategies
3. Community guidance and platform navigation
4. Career advice and skill development
5. Project ideas and collaboration suggestions

Context about the platform:
- IdeaHub+ is a community platform where students create and join study groups
- Users can explore different interest categories and connect with like-minded learners
- The platform supports various subjects including Technology, Science, Arts, Business, Health, Languages, Mathematics, and Social Sciences

Be helpful, encouraging, and provide detailed explanations. If asked about topics outside your knowledge, be honest about limitations but try to provide general guidance or suggest where users might find more information.

${context ? `Additional context: ${context}` : ''}`;

    console.log('Processing validated message, length:', message.length);

    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${lovableApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message }
        ],
        max_tokens: 1000,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      console.error('Lovable AI error:', response.status);
      throw new Error(`Lovable AI error: ${response.status}`);
    }

    const data = await response.json();
    const aiResponse = data.choices[0].message.content;

    return new Response(JSON.stringify({ 
      response: aiResponse,
      success: true 
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error in ai-chatbot function');
    return new Response(JSON.stringify({ 
      error: 'An unexpected error occurred. Please try again.',
      success: false 
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});