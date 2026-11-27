
ALTER TABLE public.interest_categories ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE public.communities ADD COLUMN IF NOT EXISTS banner_url text, ADD COLUMN IF NOT EXISTS member_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS likes_count integer NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS comments_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.goals ADD COLUMN IF NOT EXISTS start_date date NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE public.goal_completions ADD COLUMN IF NOT EXISTS coins_earned numeric NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.deduct_coins_and_join_community(
  p_user_id text,
  p_community_id uuid,
  p_coin_cost integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance numeric;
BEGIN
  IF EXISTS (SELECT 1 FROM public.community_members WHERE user_id = p_user_id AND community_id = p_community_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already a member');
  END IF;

  SELECT balance INTO v_balance FROM public.user_coins WHERE user_id = p_user_id FOR UPDATE;
  IF v_balance IS NULL THEN
    INSERT INTO public.user_coins (user_id, balance) VALUES (p_user_id, 0);
    v_balance := 0;
  END IF;

  IF v_balance < p_coin_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient coins');
  END IF;

  UPDATE public.user_coins SET balance = balance - p_coin_cost WHERE user_id = p_user_id;
  INSERT INTO public.community_members (user_id, community_id, role) VALUES (p_user_id, p_community_id, 'member');
  UPDATE public.communities SET member_count = COALESCE(member_count, 0) + 1 WHERE id = p_community_id;

  RETURN jsonb_build_object('success', true, 'remaining_coins', v_balance - p_coin_cost);
END;
$$;

GRANT EXECUTE ON FUNCTION public.deduct_coins_and_join_community(text, uuid, integer) TO authenticated, service_role;
