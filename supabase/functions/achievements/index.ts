import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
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

  let callerUserId: string;
  try {
    callerUserId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch (e) {
    return jsonResponse(
      { success: false, error: e instanceof Error ? e.message : "Authentication required." },
      401,
      corsHeaders,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration error." }, 500, corsHeaders);
  }

  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  try {
    // 1. Evaluate & award any newly earned badges + bonus coins strictly server-side
    const { data: evalResult, error: evalErr } = await supa.rpc("evaluate_user_badges", {
      p_user_id: callerUserId,
    });
    if (evalErr) throw evalErr;

    const evalObj = (evalResult ?? {}) as {
      newly_awarded?: Array<{ key: string; title: string; bonus_coins: number }>;
      metrics?: Record<string, number>;
    };

    // 2. Fetch authoritative coin ledger balance, streak, unlocked badges, definitions & transactions
    const [latestTxRes, userCoinsRes, definitionsRes, earnedBadgesRes, transactionsRes] =
      await Promise.all([
        supa
          .from("coin_transactions")
          .select("balance_after, created_at")
          .eq("user_id", callerUserId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supa
          .from("user_coins")
          .select("streak, last_claim_date")
          .eq("user_id", callerUserId)
          .maybeSingle(),
        supa
          .from("badge_definitions")
          .select("*")
          .eq("active", true)
          .order("sort_order", { ascending: true }),
        supa
          .from("user_badges")
          .select("badge_key, progress_value, bonus_coins_awarded, awarded_at")
          .eq("user_id", callerUserId),
        supa
          .from("coin_transactions")
          .select("id, amount, type, reward_key, reference_type, balance_after, notes, created_at")
          .eq("user_id", callerUserId)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

    if (latestTxRes.error) throw latestTxRes.error;
    if (definitionsRes.error) throw definitionsRes.error;
    if (earnedBadgesRes.error) throw earnedBadgesRes.error;
    if (transactionsRes.error) throw transactionsRes.error;

    const balance = Number(latestTxRes.data?.balance_after ?? 0);
    const streak = Number(userCoinsRes.data?.streak ?? 0);
    const metrics = evalObj.metrics ?? {};

    const earnedMap = new Map<
      string,
      { progress_value: number; bonus_coins_awarded: number; awarded_at: string }
    >();
    for (const row of earnedBadgesRes.data ?? []) {
      earnedMap.set(row.badge_key as string, {
        progress_value: Number(row.progress_value ?? 0),
        bonus_coins_awarded: Number(row.bonus_coins_awarded ?? 0),
        awarded_at: row.awarded_at as string,
      });
    }

    const badges = (definitionsRes.data ?? []).map((def) => {
      const earned = earnedMap.get(def.key as string) ?? null;
      const metricKey = def.action_metric as string;
      const currentProgress = Number(metrics[metricKey] ?? earned?.progress_value ?? 0);
      return {
        key: def.key,
        title: def.title,
        description: def.description,
        category: def.category,
        threshold: Number(def.threshold),
        bonus_coins: Number(def.bonus_coins),
        current_progress: currentProgress,
        unlocked: Boolean(earned),
        awarded_at: earned?.awarded_at ?? null,
        bonus_coins_awarded: earned?.bonus_coins_awarded ?? 0,
      };
    });

    return jsonResponse(
      {
        success: true,
        coins: balance,
        streak,
        lastClaimDate: userCoinsRes.data?.last_claim_date ?? null,
        newlyAwarded: evalObj.newly_awarded ?? [],
        badges,
        transactions: transactionsRes.data ?? [],
      },
      200,
      corsHeaders,
    );
  } catch (err) {
    console.error("[achievements] Error:", err instanceof Error ? err.message : "Unknown error");
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Could not load achievements.",
      },
      500,
      corsHeaders,
    );
  }
});
