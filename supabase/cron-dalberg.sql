-- ============================================================
-- afrorama: daily schedule for the Dalberg scraper (2026-12-30)
-- Run once in the Supabase SQL Editor, after deploying dalberg-scraper.
-- Reuses the secret key your existing cron jobs already use, so no key
-- needs pasting. Time is UTC (04:50, after the other scrapers).
-- ============================================================
DO $$
DECLARE
  k text;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  IF k IS NULL THEN RAISE EXCEPTION 'No secret key found in existing cron jobs'; END IF;

  PERFORM cron.schedule('dalberg-daily', '50 4 * * *', format(
    $f$SELECT net.http_post(
         url := %L,
         headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
         body := '{}'::jsonb,
         timeout_milliseconds := 150000
       )$f$,
    'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/dalberg-scraper', 'Bearer ' || k));
END $$;

-- Dalberg no longer uses BambooHR (its old board redirects away), so stop
-- the BambooHR scraper checking it every day.
DELETE FROM bamboohr_orgs WHERE subdomain = 'dalberg';

-- Check (should show one row):
SELECT jobname, schedule FROM cron.job WHERE jobname = 'dalberg-daily';
