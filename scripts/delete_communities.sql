-- DELETES COMMUNITIES PERMANENTLY, with their members, posts, comments and reactions.
-- STEP 1: run only this query to see what exists.
--   SELECT name, member_count, created_at FROM public.communities ORDER BY created_at;
-- STEP 2: write the names you want to KEEP between the brackets, exactly as shown,
--         for example: ARRAY['Embedded Systems', 'AI Club']
--         Leaving it empty (ARRAY[]) deletes every community.
-- STEP 3: run the whole file.
BEGIN;
WITH keep AS (
  SELECT ARRAY[]::text[] AS names
), removed AS (
  DELETE FROM public.communities c USING keep
  WHERE NOT (c.name = ANY (keep.names))
  RETURNING c.name
)
SELECT count(*) AS deleted, string_agg(name, ', ') AS deleted_names FROM removed;
COMMIT;
