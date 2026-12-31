-- ============================================================
-- afrorama: security fixes (run once in the Supabase SQL Editor,
-- before deploying the functions)
-- ============================================================

-- 1. Admin password lockout: wrong passwords are recorded here.
--    After 10 wrong tries from one internet address in 15 minutes,
--    that address is refused (see supabase/functions/_shared/admin.ts).
CREATE TABLE IF NOT EXISTS public.admin_auth_failures (
  id  bigserial   PRIMARY KEY,
  ip  text        NOT NULL,
  at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_auth_failures_ip_at ON public.admin_auth_failures (ip, at);
ALTER TABLE public.admin_auth_failures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_auth_failures FROM anon, authenticated;

-- Keep it small: forget attempts older than a day (runs every night)
SELECT cron.schedule('admin-auth-failures-cleanup', '30 3 * * *',
  $$DELETE FROM public.admin_auth_failures WHERE at < now() - interval '1 day'$$);

-- 2. The community pages were removed: nobody outside should be able to
--    write to their old tables any more (the tables and data are kept).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['community_posts', 'community_comments', 'post_upvotes'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

-- 3. Bitly was removed: stop any daily Bitly job (does nothing if there isn't one)
SELECT cron.unschedule(jobname) FROM cron.job WHERE command ILIKE '%bitly%';

-- Check
SELECT 'admin lockout table ready' AS status, count(*) AS wrong_passwords_recorded FROM public.admin_auth_failures;
