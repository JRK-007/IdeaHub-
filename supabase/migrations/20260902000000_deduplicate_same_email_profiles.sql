-- Detect and remove duplicate profiles that share the same verified email ID.
CREATE OR REPLACE FUNCTION public.delete_duplicate_profiles_by_email()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller text;
  v_email text;
  v_verified boolean;
  v_dup record;
  v_found int := 0;
  v_deleted int := 0;
  v_deleted_ids text[] := ARRAY[]::text[];
BEGIN
  v_caller := public.clerk_user_id();
  IF v_caller IS NULL OR length(trim(v_caller)) = 0 THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT lower(trim(email)), coalesce(email_verified, false)
    INTO v_email, v_verified
    FROM public.profiles
   WHERE user_id = v_caller;

  IF v_email IS NULL OR length(v_email) = 0 OR NOT v_verified THEN
    RETURN jsonb_build_object(
      'found', 0,
      'deleted', 0,
      'deleted_user_ids', to_jsonb(ARRAY[]::text[])
    );
  END IF;

  FOR v_dup IN
    SELECT user_id
      FROM public.profiles
     WHERE lower(trim(email)) = v_email
       AND user_id <> v_caller
  LOOP
    v_found := v_found + 1;

    -- Reassign administered communities to caller so FK constraints stay valid.
    IF to_regclass('public.communities') IS NOT NULL THEN
      UPDATE public.communities
         SET admin_user_id = v_caller
       WHERE admin_user_id = v_dup.user_id;
    END IF;

    -- Remove dependent rows for the duplicate profile.
    IF to_regclass('public.community_posts') IS NOT NULL THEN
      DELETE FROM public.community_posts WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.community_members') IS NOT NULL THEN
      DELETE FROM public.community_members WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.goal_progress') IS NOT NULL AND to_regclass('public.goals') IS NOT NULL THEN
      DELETE FROM public.goal_progress
       WHERE goal_id IN (SELECT id FROM public.goals WHERE user_id = v_dup.user_id);
    END IF;
    IF to_regclass('public.goal_completions') IS NOT NULL THEN
      DELETE FROM public.goal_completions WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.goals') IS NOT NULL THEN
      DELETE FROM public.goals WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.notifications') IS NOT NULL THEN
      DELETE FROM public.notifications WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.user_follows') IS NOT NULL THEN
      DELETE FROM public.user_follows
       WHERE follower_id = v_dup.user_id OR following_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.direct_messages') IS NOT NULL THEN
      DELETE FROM public.direct_messages
       WHERE sender_id = v_dup.user_id OR recipient_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.direct_conversations') IS NOT NULL THEN
      DELETE FROM public.direct_conversations
       WHERE participant_a = v_dup.user_id OR participant_b = v_dup.user_id;
    END IF;
    IF to_regclass('public.portal_access') IS NOT NULL THEN
      DELETE FROM public.portal_access WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.user_verifications') IS NOT NULL THEN
      DELETE FROM public.user_verifications WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.user_education') IS NOT NULL THEN
      DELETE FROM public.user_education WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.professional_profile') IS NOT NULL THEN
      DELETE FROM public.professional_profile WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.resume_import_history') IS NOT NULL THEN
      DELETE FROM public.resume_import_history WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.resume_reports') IS NOT NULL THEN
      DELETE FROM public.resume_reports WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.user_appearance_settings') IS NOT NULL THEN
      DELETE FROM public.user_appearance_settings WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.user_coins') IS NOT NULL THEN
      DELETE FROM public.user_coins WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.daily_rewards') IS NOT NULL THEN
      DELETE FROM public.daily_rewards WHERE user_id = v_dup.user_id;
    END IF;
    IF to_regclass('public.coin_transactions') IS NOT NULL THEN
      DELETE FROM public.coin_transactions WHERE user_id = v_dup.user_id;
    END IF;

    DELETE FROM public.profiles WHERE user_id = v_dup.user_id;
    v_deleted := v_deleted + 1;
    v_deleted_ids := array_append(v_deleted_ids, v_dup.user_id);
  END LOOP;

  RETURN jsonb_build_object(
    'found', v_found,
    'deleted', v_deleted,
    'deleted_user_ids', to_jsonb(v_deleted_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_duplicate_profiles_by_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_duplicate_profiles_by_email() TO authenticated;
