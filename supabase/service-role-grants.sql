-- ============================================================
-- afrorama: give the server key back its access (1 Jan 2027)
--
-- The CV review log showed "permission denied for table profiles" and
-- "permission denied for table cv_analyses". Those errors came from the
-- server's own key (service_role), which your edge functions use and the
-- website never sees. Without it, CV scores and the free-review count
-- could not be saved.
--
-- This gives service_role full access to every table, sequence and
-- function in the public schema, now and for tables made later.
-- Visitors' and signed-in users' access (anon, authenticated) is not
-- changed.
--
-- Run once in the Supabase SQL Editor.
-- ============================================================

-- 1. Which tables the server key could not write to (before the fix)
SELECT c.relname AS table_missing_server_access
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  AND NOT (has_table_privilege('service_role', c.oid, 'INSERT')
       AND has_table_privilege('service_role', c.oid, 'UPDATE')
       AND has_table_privilege('service_role', c.oid, 'SELECT'))
ORDER BY 1;

-- 2. The fix
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES    IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES    TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;

-- 3. Check: should say 0
SELECT count(*) AS tables_still_missing_server_access
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  AND NOT (has_table_privilege('service_role', c.oid, 'INSERT')
       AND has_table_privilege('service_role', c.oid, 'UPDATE')
       AND has_table_privilege('service_role', c.oid, 'SELECT'));
