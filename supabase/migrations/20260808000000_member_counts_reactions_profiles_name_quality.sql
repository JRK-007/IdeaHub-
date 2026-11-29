BEGIN;

-- 1. Creator is always the admin member (safe to repeat).
INSERT INTO public.community_members (community_id, user_id, role)
SELECT c.id, c.admin_user_id, 'admin'
FROM public.communities c
JOIN public.profiles p ON p.user_id = c.admin_user_id
ON CONFLICT (community_id, user_id) DO UPDATE SET role = 'admin';

-- 2. Member count is recalculated from the member rows at commit time.
CREATE OR REPLACE FUNCTION public.sync_community_member_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.community_id ELSE NEW.community_id END;
BEGIN
  UPDATE public.communities c
     SET member_count = (SELECT count(*) FROM public.community_members m WHERE m.community_id = v_id)
   WHERE c.id = v_id;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_sync_member_count ON public.community_members;
CREATE CONSTRAINT TRIGGER trg_sync_member_count
  AFTER INSERT OR DELETE ON public.community_members
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.sync_community_member_count();

UPDATE public.communities c
   SET member_count = (SELECT count(*) FROM public.community_members m WHERE m.community_id = c.id);

-- 3. Basic quality check for new or renamed communities.
--    Blocks keyboard mashing; it cannot judge meaning.
CREATE OR REPLACE FUNCTION public.community_text_problem(p_name text, p_description text)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  n text := lower(trim(coalesce(p_name, '')));
  d text := lower(trim(coalesce(p_description, '')));
  words text[];
  good int;
BEGIN
  IF length(n) < 4 THEN RETURN 'Community name must be at least 4 characters.'; END IF;
  IF n ~ '(.)\1\1' THEN RETURN 'Community name has repeated characters.'; END IF;
  -- Latin-script checks only, so names in Tamil, Hindi etc. are not rejected.
  IF n ~ '^[[:ascii:]]+$' THEN
    IF n !~ '[aeiou]' OR n ~ '[bcdfghjklmnpqrstvwxz]{6,}' THEN
      RETURN 'Community name does not look like real words.';
    END IF;
  END IF;
  words := regexp_split_to_array(d, '\s+');
  IF coalesce(array_length(words, 1), 0) < 5 THEN
    RETURN 'Description needs at least 5 words.';
  END IF;
  IF d ~ '^[[:ascii:]]+$' THEN
    SELECT count(DISTINCT w) INTO good FROM unnest(words) w
     WHERE w ~ '[aeiouy]' AND w !~ '(.)\1\1' AND w !~ '[bcdfghjklmnpqrstvwxz]{6,}';
    IF good < 4 THEN RETURN 'Description does not look like a meaningful sentence.'; END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_community_text_quality()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE problem text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.name IS NOT DISTINCT FROM OLD.name
     AND NEW.description IS NOT DISTINCT FROM OLD.description THEN
    RETURN NEW;
  END IF;
  problem := public.community_text_problem(NEW.name, NEW.description);
  IF problem IS NOT NULL THEN RAISE EXCEPTION '%', problem USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_community_text_quality ON public.communities;
CREATE TRIGGER trg_community_text_quality
  BEFORE INSERT OR UPDATE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.enforce_community_text_quality();

-- 4. Emoji reactions: one per person per post.
CREATE TABLE IF NOT EXISTS public.post_reactions (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  emoji text NOT NULL CHECK (emoji IN ('👍','❤️','😂','😮','😢','🙏')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_reactions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_reactions TO authenticated;
GRANT ALL ON public.post_reactions TO service_role;

DROP POLICY IF EXISTS "reactions read" ON public.post_reactions;
CREATE POLICY "reactions read" ON public.post_reactions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id));
DROP POLICY IF EXISTS "reactions add" ON public.post_reactions;
CREATE POLICY "reactions add" ON public.post_reactions FOR INSERT TO authenticated
  WITH CHECK (user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id
                AND public.is_community_member(public.clerk_user_id(), p.community_id)));
DROP POLICY IF EXISTS "reactions change" ON public.post_reactions;
CREATE POLICY "reactions change" ON public.post_reactions FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id
                AND public.is_community_member(public.clerk_user_id(), p.community_id)));
DROP POLICY IF EXISTS "reactions remove" ON public.post_reactions;
CREATE POLICY "reactions remove" ON public.post_reactions FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

-- 5. Public profile: name, picture, about and expertise only.
CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT user_id, display_name, avatar_url, about_me, expertise
  FROM public.profiles
  WHERE NOT public.is_blocked_between(public.clerk_user_id(), user_id);
REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_profiles TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
