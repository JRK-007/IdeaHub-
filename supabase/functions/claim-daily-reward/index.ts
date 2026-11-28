import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";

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

    console.log('Processing daily reward claim for verified user');

    const today = new Date().toISOString().split('T')[0];

    // Get current user coins record (may be null for first login)
    const { data: userCoins } = await supabase
      .from('user_coins')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    const isFirstLogin = !userCoins;
    const rewardAmount = isFirstLogin ? 150 : 5;

    // ATOMIC CLAIM: insert into daily_rewards first. Unique (user_id, claimed_date)
    // constraint guarantees only one concurrent request succeeds; the rest get 23505
    // and are rejected as duplicates — no double-credit possible.
    const { error: ledgerError } = await supabase
      .from('daily_rewards')
      .insert({ user_id: userId, claimed_date: today, coins_earned: rewardAmount });

    if (ledgerError) {
      // Unique violation => already claimed today
      if ((ledgerError as { code?: string }).code === '23505') {
        return new Response(
          JSON.stringify({
            error: 'Already claimed today',
            coins: userCoins?.total_coins ?? 0,
            streak: userCoins?.streak ?? 0,
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      console.error('Ledger insert failed:', ledgerError.message);
      return new Response(
        JSON.stringify({ error: 'Failed to claim reward' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Ledger row acquired — now compute streak and update user_coins
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    const isConsecutive = userCoins?.last_claim_date === yesterdayStr;
    const newStreak = isConsecutive ? (userCoins?.streak || 0) + 1 : 1;
    const newTotalCoins = (userCoins?.total_coins || 0) + rewardAmount;

    if (userCoins) {
      const { error: updateError } = await supabase
        .from('user_coins')
        .update({
          total_coins: newTotalCoins,
          streak: newStreak,
          last_claim_date: today,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);
      if (updateError) {
        console.error('Error updating user coins');
        return new Response(
          JSON.stringify({ error: 'Failed to claim reward' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    } else {
      const { error: insertError } = await supabase
        .from('user_coins')
        .insert({ user_id: userId, total_coins: rewardAmount, streak: 1, last_claim_date: today });
      if (insertError) {
        console.error('Error creating user coins record');
        return new Response(
          JSON.stringify({ error: 'Failed to claim reward' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    console.log(`Daily reward claimed. First login: ${isFirstLogin}, Amount: ${rewardAmount}`);


    return new Response(
      JSON.stringify({
        success: true,
        coins: newTotalCoins,
        streak: newStreak,
        coinsEarned: rewardAmount,
        isFirstLogin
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
