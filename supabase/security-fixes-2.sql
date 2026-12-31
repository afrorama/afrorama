-- ============================================================
-- afrorama: security fixes, part 2 (run once in the Supabase SQL Editor)
-- Based on the results of security-check.sql on 1 Jan 2027.
-- Keeps all your data: it only takes away rights nobody outside needs.
-- ============================================================

-- 1. "Empty a whole table" (TRUNCATE) was allowed for the public key on
--    every table. The website never needs it.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('REVOKE TRUNCATE ON public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;

-- 2. Anyone could use up another person's paid CV reviews.
--    Only the CV review function (running on the server) may do this now.
REVOKE EXECUTE ON FUNCTION public.decrement_cv_boosts(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.decrement_cv_boosts(uuid) TO service_role;

-- 3. Anyone could list the names of everyone with an account.
--    Now people can only see their own profile.
DROP POLICY IF EXISTS "Profiles are publicly readable" ON public.profiles;
REVOKE SELECT ON public.profiles FROM anon;

-- 4. Old features no longer on the site: close them to outsiders
--    (community, polls, click log). The data is kept.
DROP POLICY IF EXISTS "Admins see all responses"         ON public.poll_responses;
DROP POLICY IF EXISTS "Anyone can insert poll responses" ON public.poll_responses;
DROP POLICY IF EXISTS "Public read"                      ON public.click_events;
DROP POLICY IF EXISTS "Anyone reads comments"            ON public.community_comments;
DROP POLICY IF EXISTS "Auth users comment"               ON public.community_comments;
DROP POLICY IF EXISTS "Anyone reads posts"               ON public.community_posts;
DROP POLICY IF EXISTS "Auth users post"                  ON public.community_posts;
DROP POLICY IF EXISTS "Author deletes post"              ON public.community_posts;
DROP POLICY IF EXISTS "Upvote visibility"                ON public.post_upvotes;
DROP POLICY IF EXISTS "Auth users upvote"                ON public.post_upvotes;
DROP POLICY IF EXISTS "Auth users remove upvote"         ON public.post_upvotes;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['poll_responses', 'click_events', 'community_posts', 'community_comments', 'post_upvotes'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

-- 5. Signed-in people could be allowed to add short links (the rules
--    already blocked it, this removes the permission too).
REVOKE INSERT, UPDATE, DELETE ON public.opportunity_links FROM anon, authenticated;

-- Check: two things to read back to Claude
SELECT 'posts start unpaid' AS check_name,
       CASE WHEN pg_get_functiondef('public.submit_listing(text,text,text,text,text,text,text,date,text,text,text,text,text,boolean)'::regprocedure)
                 LIKE '%''Direct'', true, false%' THEN 'yes' ELSE 'NO: tell Claude' END AS result
UNION ALL
SELECT 'file upload rule: ' || policyname, cmd || ' | ' || array_to_string(roles, ',')
FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects';
