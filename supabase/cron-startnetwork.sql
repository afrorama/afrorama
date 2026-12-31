-- ============================================================
-- AFRORAMA — daily schedule for the startnetwork scraper
-- Run once in the Supabase SQL Editor, after deploying the function.
-- Reuses the secret key your existing cron jobs already use, so no
-- key needs pasting. Time is UTC (04:45, after the other scrapers).
-- ============================================================
DO $$
DECLARE
  k text;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  IF k IS NULL THEN RAISE EXCEPTION 'No secret key found in existing cron jobs'; END IF;

  PERFORM cron.schedule('startnetwork-daily', '45 4 * * *', format(
    $f$SELECT net.http_post(
         url := %L,
         headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
         body := '{}'::jsonb,
         timeout_milliseconds := 150000
       )$f$,
    'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/startnetwork-scraper', 'Bearer ' || k));
END $$;

-- Check:
-- SELECT jobname, schedule FROM cron.job WHERE jobname = 'startnetwork-daily';
