-- =========================================================================
-- Per-user daily usage tracking & atomic quota enforcement for AI endpoints
-- Limits: chat = 20 / UTC day, slides = 3 / UTC day
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.ai_daily_usage (
  user_id text NOT NULL,
  feature text NOT NULL CHECK (feature IN ('chat', 'slides')),
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, feature, usage_date)
);

REVOKE ALL ON public.ai_daily_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_daily_usage TO authenticated;
GRANT ALL ON public.ai_daily_usage TO service_role;

ALTER TABLE public.ai_daily_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_daily_usage owner read" ON public.ai_daily_usage;
CREATE POLICY "ai_daily_usage owner read" ON public.ai_daily_usage
  FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

DROP TRIGGER IF EXISTS trg_ai_daily_usage_updated ON public.ai_daily_usage;
CREATE TRIGGER trg_ai_daily_usage_updated
  BEFORE UPDATE ON public.ai_daily_usage
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Atomically checks and increments daily quota for a verified user_id.
-- Callable ONLY by service_role edge functions.
CREATE OR REPLACE FUNCTION public.consume_ai_daily_quota(
  p_user_id text,
  p_feature text,
  p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_count integer;
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RETURN jsonb_build_object('allowed', false, 'error', 'Invalid user');
  END IF;

  IF p_feature NOT IN ('chat', 'slides') OR p_limit IS NULL OR p_limit <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'error', 'Invalid quota parameters');
  END IF;

  INSERT INTO public.ai_daily_usage (user_id, feature, usage_date, request_count)
  VALUES (p_user_id, p_feature, v_today, 0)
  ON CONFLICT (user_id, feature, usage_date) DO NOTHING;

  UPDATE public.ai_daily_usage
  SET request_count = request_count + 1,
      updated_at = now()
  WHERE user_id = p_user_id
    AND feature = p_feature
    AND usage_date = v_today
    AND request_count < p_limit
  RETURNING request_count INTO v_count;

  IF NOT FOUND THEN
    SELECT request_count INTO v_count
    FROM public.ai_daily_usage
    WHERE user_id = p_user_id
      AND feature = p_feature
      AND usage_date = v_today;

    RETURN jsonb_build_object(
      'allowed', false,
      'used', COALESCE(v_count, p_limit),
      'limit', p_limit,
      'remaining', 0,
      'reset_at', ((v_today + 1)::timestamp AT TIME ZONE 'utc')
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'used', v_count,
    'limit', p_limit,
    'remaining', GREATEST(p_limit - v_count, 0),
    'reset_at', ((v_today + 1)::timestamp AT TIME ZONE 'utc')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_daily_quota(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_daily_quota(text, text, integer) TO service_role;
