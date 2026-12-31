-- ============================================================
-- AFRORAMA — daily schedule for the Africa Career Desk scraper
-- Run once in the Supabase SQL Editor, after deploying the function.
-- Reuses the secret key your existing cron jobs already use, so no
-- key needs pasting. Runs at 05:00, 05:30, 06:00 and 06:30 UTC: each run summarises
-- up to ~25 new jobs, so the first morning loads the whole board and
-- later runs only refresh deadlines (no Claude calls).
-- ============================================================
DO $$
DECLARE
  k text;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  IF k IS NULL THEN RAISE EXCEPTION 'No secret key found in existing cron jobs'; END IF;

  PERFORM cron.schedule('africacareerdesk-daily', '*/30 5-6 * * *', format(
    $f$SELECT net.http_post(
         url := %L,
         headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
         body := '{}'::jsonb,
         timeout_milliseconds := 150000
       )$f$,
    'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/africacareerdesk-scraper', 'Bearer ' || k));
END $$;

-- Check:
-- SELECT jobname, schedule FROM cron.job WHERE jobname = 'africacareerdesk-daily';
