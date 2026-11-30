import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  AI_DAILY_LIMITS,
  type AiFeatureKey,
  type AiQuotaStatus,
  formatAiLimitReachedMessage,
} from "./aiLimits.ts";

export type ConsumeAiQuotaResult =
  | { ok: true; quota: AiQuotaStatus }
  | {
      ok: false;
      status: 429 | 500;
      error: string;
      quota?: AiQuotaStatus;
    };

export async function consumeAiQuota(
  supa: SupabaseClient,
  userId: string,
  feature: AiFeatureKey,
): Promise<ConsumeAiQuotaResult> {
  const limit = AI_DAILY_LIMITS[feature];

  const { data, error } = await supa.rpc("consume_ai_daily_quota", {
    p_user_id: userId,
    p_feature: feature,
    p_limit: limit,
  });

  if (error) {
    console.error(`[aiQuota:${feature}] RPC error:`, error.message);
    return {
      ok: false,
      status: 500,
      error: "Could not verify usage limit. Please try again.",
    };
  }

  const row = data as {
    allowed?: boolean;
    used?: number;
    limit?: number;
    remaining?: number;
    reset_at?: string;
  } | null;

  const used = typeof row?.used === "number" ? row.used : limit;
  const resolvedLimit = typeof row?.limit === "number" ? row.limit : limit;
  const remaining =
    typeof row?.remaining === "number"
      ? row.remaining
      : Math.max(resolvedLimit - used, 0);

  const quota: AiQuotaStatus = {
    feature,
    used,
    limit: resolvedLimit,
    remaining,
    resetAt: row?.reset_at ?? null,
  };

  if (!row?.allowed) {
    return {
      ok: false,
      status: 429,
      error: formatAiLimitReachedMessage(feature),
      quota: { ...quota, remaining: 0 },
    };
  }

  return { ok: true, quota };
}
