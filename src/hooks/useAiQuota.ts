import { useCallback, useEffect, useState } from 'react';
import { useUser } from '@clerk/react';
import { supabase } from '@/integrations/supabase/client';
import {
  AI_DAILY_LIMITS,
  AI_FEATURE_LABELS,
  type AiFeatureKey,
  type AiQuotaStatus,
  formatAiLimitReachedMessage,
} from '../../supabase/functions/_shared/aiLimits.ts';

function utcTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function useAiQuota(feature: AiFeatureKey) {
  const { user, isSignedIn } = useUser();
  const limit = AI_DAILY_LIMITS[feature];
  const [used, setUsed] = useState(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSignedIn || !user?.id) {
      setUsed(0);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('ai_daily_usage')
        .select('request_count')
        .eq('user_id', user.id)
        .eq('feature', feature)
        .eq('usage_date', utcTodayDateString())
        .maybeSingle();

      if (!error) {
        const count = typeof data?.request_count === 'number' ? data.request_count : 0;
        setUsed(Math.max(0, count));
      }
    } catch {
      // Keep current client estimate; server remains authoritative.
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, user?.id, feature]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyServerQuota = useCallback(
    (quota?: Partial<AiQuotaStatus> | null) => {
      if (!quota || typeof quota.used !== 'number') return;
      setUsed(Math.max(0, quota.used));
    },
    [],
  );

  const markLimitReached = useCallback(() => {
    setUsed(limit);
  }, [limit]);

  const remaining = Math.max(limit - used, 0);
  const isLimitReached = remaining <= 0;

  return {
    feature,
    label: AI_FEATURE_LABELS[feature],
    used,
    limit,
    remaining,
    isLimitReached,
    loading,
    limitMessage: formatAiLimitReachedMessage(feature),
    applyServerQuota,
    markLimitReached,
    refresh,
  };
}
