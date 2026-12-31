-- ============================================================
-- afrorama: remove salary entries that are conversion mistakes (2026-12-30)
--
-- Before the converter fix (supabase/functions/_shared/currency.ts), some
-- scraped salaries were saved wrongly: "USD 20,000 annually, plus USD 60
-- monthly insurance" was read as monthly (x12), "R70006,61" lost its decimal
-- comma, and multi-country pay scales were mixed together. The converter now
-- caps scraped salaries at $250,000 a year, so anything above that is a
-- mis-read.
--
-- Run STEP 1 first and read the list. Only run STEP 2 if every row looks wrong.
-- ============================================================

-- ── STEP 1: preview (changes nothing) ───────────────────────
SELECT id, salary, company, position, country, year, created_at
FROM public.salary_submissions
WHERE salary > 250000
ORDER BY salary DESC;


-- ── STEP 2: delete them ─────────────────────────────────────
DELETE FROM public.salary_submissions
WHERE salary > 250000;
