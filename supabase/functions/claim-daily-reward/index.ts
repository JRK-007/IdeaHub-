import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

serve(async (req) => {
  const corsHeaders = buildAppCorsHeaders(req).headers;
  
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    
    // Securely verify the Clerk JWT token with signature validation
    let userId: string;
    try {
      userId = await verifyClerkToken(authHeader);
    } catch (error) {
      console.log('Authentication failed:', error instanceof Error ? error.message : 'Unknown error');
      return new Response(
        JSON.stringify({ error: 'Authentication failed' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log('Processing daily reward claim for verified user');

    // The database records the claim and credits the coins in one transaction.
    const { data: result, error: claimError } = await supabase
      .rpc('claim_daily_reward', { p_user_id: userId });

    if (claimError) {
      console.error('Claim failed:', claimError.message);
      return new Response(
        JSON.stringify({ error: 'Failed to claim reward' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!result?.success) {
      return new Response(
        JSON.stringify({ error: 'Already claimed today', coins: result?.coins, streak: result?.streak }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        coins: Number(result.coins),
        streak: result.streak,
        coinsEarned: Number(result.coins_earned),
        isFirstLogin: result.first_login
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Unexpected error in claim-daily-reward');
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
