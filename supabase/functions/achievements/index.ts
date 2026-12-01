import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

const BADGE_KEY_REGEX = /^[a-z0-9_]{2,64}$/;

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

function generateVerificationCode(): string {
  const bytes = new Uint8Array(18); // 144 bits of entropy -> 24 base64url chars
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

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

  let body: Record<string, unknown> = {};
  try {
    const raw = await req.text();
    if (raw.length > 8_192) {
      return jsonResponse({ success: false, error: "Request body too large." }, 413, corsHeaders);
    }
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action.trim() : "sync";

  try {
    // 1. Create or return active verification link for an earned badge
    if (action === "create_verification") {
      const badgeKey = typeof body.badgeKey === "string" ? body.badgeKey.trim() : "";
      if (!BADGE_KEY_REGEX.test(badgeKey)) {
        return jsonResponse({ success: false, error: "Valid badgeKey is required." }, 400, corsHeaders);
      }

      const { data: earnedRow, error: earnedErr } = await supa
        .from("user_badges")
        .select("badge_key, awarded_at")
        .eq("user_id", callerUserId)
        .eq("badge_key", badgeKey)
        .maybeSingle();

      if (earnedErr) throw earnedErr;
      if (!earnedRow) {
        return jsonResponse(
          { success: false, error: "Earn this badge before creating a verification link." },
          403,
          corsHeaders,
        );
      }

      const { data: existingActive, error: activeErr } = await supa
        .from("badge_verifications")
        .select("code, created_at")
        .eq("user_id", callerUserId)
        .eq("badge_key", badgeKey)
        .is("revoked_at", null)
        .maybeSingle();

      if (activeErr) throw activeErr;
      if (existingActive?.code) {
        return jsonResponse(
          {
            success: true,
            badgeKey,
            verificationCode: existingActive.code,
            createdAt: existingActive.created_at,
          },
          200,
          corsHeaders,
        );
      }

      const code = generateVerificationCode();
      const { data: created, error: insErr } = await supa
        .from("badge_verifications")
        .insert({
          user_id: callerUserId,
          badge_key: badgeKey,
          code,
        })
        .select("code, created_at")
        .single();

      if (insErr || !created) {
        throw new Error(insErr?.message || "Could not create verification link.");
      }

      return jsonResponse(
        {
          success: true,
          badgeKey,
          verificationCode: created.code,
          createdAt: created.created_at,
        },
        201,
        corsHeaders,
      );
    }

    // 2. Revoke active verification link for an earned badge
    if (action === "revoke_verification") {
      const badgeKey = typeof body.badgeKey === "string" ? body.badgeKey.trim() : "";
      if (!BADGE_KEY_REGEX.test(badgeKey)) {
        return jsonResponse({ success: false, error: "Valid badgeKey is required." }, 400, corsHeaders);
      }

      const { error: revErr } = await supa
        .from("badge_verifications")
        .update({ revoked_at: new Date().toISOString() })
        .eq("user_id", callerUserId)
        .eq("badge_key", badgeKey)
        .is("revoked_at", null);

      if (revErr) throw revErr;

      return jsonResponse(
        {
          success: true,
          badgeKey,
          revoked: true,
        },
        200,
        corsHeaders,
      );
    }

    if (action !== "sync" && action !== "") {
      return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
    }

    // 3. Default Sync: Evaluate & award any newly earned badges + bonus coins strictly server-side
    const { data: evalResult, error: evalErr } = await supa.rpc("evaluate_user_badges", {
      p_user_id: callerUserId,
    });
    if (evalErr) throw evalErr;

    const evalObj = (evalResult ?? {}) as {
      newly_awarded?: Array<{ key: string; title: string; bonus_coins: number }>;
      metrics?: Record<string, number>;
    };

    // 4. Fetch authoritative coin ledger, streak, badges, definitions, verifications & visibility
    const [
      latestTxRes,
      userCoinsRes,
      definitionsRes,
      earnedBadgesRes,
      transactionsRes,
      verificationsRes,
      profileRes,
    ] = await Promise.all([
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
      supa
        .from("badge_verifications")
        .select("badge_key, code, revoked_at, created_at")
        .eq("user_id", callerUserId)
        .order("created_at", { ascending: false }),
      supa
        .from("profiles")
        .select("visibility")
        .eq("user_id", callerUserId)
        .maybeSingle(),
    ]);

    if (latestTxRes.error) throw latestTxRes.error;
    if (definitionsRes.error) throw definitionsRes.error;
    if (earnedBadgesRes.error) throw earnedBadgesRes.error;
    if (transactionsRes.error) throw transactionsRes.error;
    if (verificationsRes.error) throw verificationsRes.error;

    const balance = Number(latestTxRes.data?.balance_after ?? 0);
    const streak = Number(userCoinsRes.data?.streak ?? 0);
    const metrics = evalObj.metrics ?? {};

    const visibilityObj = (profileRes.data?.visibility ?? {}) as Record<string, unknown>;
    const badgesVisible = visibilityObj.badges !== false;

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

    const activeVerificationByBadge = new Map<string, string>();
    const hasAnyVerificationHistory = new Set<string>();
    for (const row of verificationsRes.data ?? []) {
      const bKey = row.badge_key as string;
      hasAnyVerificationHistory.add(bKey);
      if (row.revoked_at === null && !activeVerificationByBadge.has(bKey)) {
        activeVerificationByBadge.set(bKey, row.code as string);
      }
    }

    // Issue an initial verification code for earned badges that have never had a link created or revoked yet
    const missingInitialCodes: Array<{ user_id: string; badge_key: string; code: string }> = [];
    for (const [bKey] of earnedMap.entries()) {
      if (!hasAnyVerificationHistory.has(bKey)) {
        const code = generateVerificationCode();
        missingInitialCodes.push({ user_id: callerUserId, badge_key: bKey, code });
        activeVerificationByBadge.set(bKey, code);
      }
    }
    if (missingInitialCodes.length > 0) {
      await supa
        .from("badge_verifications")
        .upsert(missingInitialCodes, { onConflict: "code", ignoreDuplicates: true });
    }

    const badges = (definitionsRes.data ?? []).map((def) => {
      const earned = earnedMap.get(def.key as string) ?? null;
      const metricKey = def.action_metric as string;
      const currentProgress = Number(metrics[metricKey] ?? earned?.progress_value ?? 0);
      const activeCode = activeVerificationByBadge.get(def.key as string) ?? null;
      const wasRevoked =
        Boolean(earned) &&
        !activeCode &&
        hasAnyVerificationHistory.has(def.key as string);

      return {
        key: def.key,
        title: def.title,
        description: def.description,
        category: def.category,
        action_metric: def.action_metric,
        threshold: Number(def.threshold),
        bonus_coins: Number(def.bonus_coins),
        recognises: def.recognises ?? null,
        why_it_matters: def.why_it_matters ?? null,
        skill_shown: def.skill_shown ?? null,
        how_to_earn: def.how_to_earn ?? null,
        current_progress: currentProgress,
        unlocked: Boolean(earned),
        awarded_at: earned?.awarded_at ?? null,
        bonus_coins_awarded: earned?.bonus_coins_awarded ?? 0,
        verification_code: earned ? activeCode : null,
        verification_revoked: wasRevoked,
      };
    });

    return jsonResponse(
      {
        success: true,
        coins: balance,
        streak,
        lastClaimDate: userCoinsRes.data?.last_claim_date ?? null,
        badgesVisible,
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
