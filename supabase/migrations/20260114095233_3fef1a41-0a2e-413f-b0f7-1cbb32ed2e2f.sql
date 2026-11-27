-- Fix: Add caller validation to deduct_coins_and_join_community
-- This prevents any authenticated user from manipulating another user's coins

CREATE OR REPLACE FUNCTION public.deduct_coins_and_join_community(p_user_id text, p_community_id uuid, p_coin_cost integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_current_coins integer;
  v_caller_id text;
BEGIN
  -- SECURITY: Validate caller identity matches the user_id parameter
  v_caller_id := clerk_user_id();
  
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;
  
  IF v_caller_id != p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot manage other users coins');
  END IF;

  -- Lock row and get current coins
  SELECT total_coins INTO v_current_coins
  FROM user_coins
  WHERE user_id = p_user_id
  FOR UPDATE;  -- Row-level lock prevents concurrent access
  
  -- Validate coin record exists
  IF v_current_coins IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No coin record found');
  END IF;
  
  -- Validate sufficient balance
  IF v_current_coins < p_coin_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient coins');
  END IF;
  
  -- Check if already a member
  IF EXISTS (
    SELECT 1 FROM community_members 
    WHERE user_id = p_user_id AND community_id = p_community_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already a member');
  END IF;
  
  -- Atomic coin deduction
  UPDATE user_coins
  SET total_coins = total_coins - p_coin_cost,
      updated_at = NOW()
  WHERE user_id = p_user_id;
  
  -- Add membership
  INSERT INTO community_members (user_id, community_id, role)
  VALUES (p_user_id, p_community_id, 'member');
  
  RETURN jsonb_build_object('success', true, 'remaining_coins', v_current_coins - p_coin_cost);
END;
$$;