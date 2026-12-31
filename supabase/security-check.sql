-- ============================================================
-- afrorama: security check (READ ONLY: changes nothing)
--
-- Run in the Supabase SQL Editor and send Claude the results.
-- It lists, in one table, anything a stranger with the public key
-- (role "anon") or any signed-in person ("authenticated") could
-- write, plus tables without row level security.
-- ============================================================

-- 1. Tables with row level security switched OFF (should be none)
SELECT 'RLS off' AS finding, c.relname AS name, '' AS detail
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity

UNION ALL
-- 2. Who may add, change or delete rows in each table
SELECT 'can write', table_name, grantee || ': ' || string_agg(privilege_type, ', ' ORDER BY privilege_type)
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
  AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
GROUP BY table_name, grantee

UNION ALL
-- 3. The rules (policies) that let those writes through
SELECT 'policy', tablename, policyname || ' | ' || cmd || ' | ' || array_to_string(roles, ',') ||
       ' | using: ' || coalesce(qual, '-') || ' | check: ' || coalesce(with_check, '-')
FROM pg_policies WHERE schemaname = 'public'

UNION ALL
-- 4. Database functions anyone may call that run with full rights
SELECT 'open function', p.proname, pg_get_function_identity_arguments(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef
  AND has_function_privilege('anon', p.oid, 'EXECUTE')

UNION ALL
-- 5. Storage buckets and whether they are public
SELECT 'bucket', name, CASE WHEN public THEN 'PUBLIC' ELSE 'private' END
FROM storage.buckets

ORDER BY 1, 2, 3;
