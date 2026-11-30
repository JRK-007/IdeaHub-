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

    console.log('Fetching coins for verified user');

    const today = new Date().toISOString().split('T')[0];

    const [wallet, claims, welcome] = await Promise.all([
      supabase.from('user_coins').select('total_coins, streak, last_claim_date')
        .eq('user_id', userId).maybeSingle(),
      supabase.from('daily_rewards').select('claimed_date')
        .eq('user_id', userId).order('claimed_date', { ascending: false }).limit(1),
      supabase.from('reward_claims').select('id')
        .eq('user_id', userId).eq('reward_key', 'first_login').maybeSingle(),
    ]);

    if (wallet.error || claims.error || welcome.error) {
      console.error('Error fetching coins');
      return new Response(
        JSON.stringify({ error: 'Failed to fetch coins' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userCoins = wallet.data;
    const balance = Number(userCoins?.total_coins ?? 0);
    const lastClaim = claims.data?.[0]?.claimed_date;
    const canClaim = lastClaim !== today;
    const isFirstLogin = !welcome.data && !lastClaim;

    return new Response(
      JSON.stringify({
        coins: balance,
        streak: userCoins?.streak || 0,
        lastClaimDate: userCoins?.last_claim_date,
        canClaim,
        isFirstLogin
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Unexpected error in get-user-coins');
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
