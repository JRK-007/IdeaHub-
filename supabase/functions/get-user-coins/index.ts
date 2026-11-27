import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";

// Allowed origins for CORS
const ALLOWED_ORIGINS = [
  'https://id-preview--b94c0cdd-1e24-4207-9e30-d64902962004.lovable.app',
  'https://idea-hub-plus.lovable.app',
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

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  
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

    // Read balance from the ledger — the latest coin_transactions.balance_after
    // is the authoritative current balance. We no longer trust the denormalized
    // user_coins.total_coins field for display.
    const { data: latestTx, error: txError } = await supabase
      .from('coin_transactions')
      .select('balance_after, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (txError) {
      console.error('Error fetching coin ledger');
      return new Response(
        JSON.stringify({ error: 'Failed to fetch coins' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const balance = Number(latestTx?.balance_after ?? 0);

    // Read streak from the denormalized user_coins row (still useful for streak counter)
    const { data: userCoins } = await supabase
      .from('user_coins')
      .select('streak, last_claim_date')
      .eq('user_id', userId)
      .maybeSingle();

    const today = new Date().toISOString().split('T')[0];

    // canClaim: no daily_login transaction today
    const startOfDay = `${today}T00:00:00.000Z`;
    const { data: todaysDaily } = await supabase
      .from('coin_transactions')
      .select('id')
      .eq('user_id', userId)
      .eq('reward_key', 'daily_login')
      .gte('created_at', startOfDay)
      .limit(1);

    const canClaim = !(todaysDaily && todaysDaily.length > 0);

    // isFirstLogin: no first_login claim yet
    const { data: firstLoginClaim } = await supabase
      .from('reward_claims')
      .select('id')
      .eq('user_id', userId)
      .eq('reward_key', 'first_login')
      .maybeSingle();

    const isFirstLogin = !firstLoginClaim;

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
