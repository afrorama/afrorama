-- ============================================================
-- afrorama: more employers read straight from their job boards (1 Jan 2027)
--
-- 1. Twenty-one BambooHR job boards (the BambooHR scraper reads this table).
-- 2. The Workday scraper now covers big employers (IRC, World Vision,
--    WFP, Habitat, Ipas, The Nature Conservancy, MSF). Its first runs
--    have a lot to catch up on, so it runs every 3 hours instead of once
--    a day. Once caught up, each run only opens new roles, so this stays
--    cheap.
-- 3. New: oracle-scraper (Norwegian Refugee Council, IOM, Catholic Relief
--    Services, Save the Children, UNFPA, UN Women), also every 3 hours.
-- 4. New: jobvite-scraper (Prosper Global, Heifer International), daily.
-- 5. New: lever-scraper (Ashoka, Tala, World Relief), daily.
-- 6. New, daily: dayforce-scraper (Action Against Hunger), cornerstone-scraper
--    (Première Urgence, Palladium, Project HOPE), ultipro-scraper (Mercy Corps),
--    trakstar-scraper (BRAC, Lutheran World Federation, Trickle Up),
--    taleo-scraper (CARE).
--
-- Run once in the Supabase SQL Editor, after deploying the functions.
-- ============================================================

-- 1. BambooHR boards (added only if not there yet)
INSERT INTO public.bamboohr_orgs (subdomain, name, country, active)
SELECT v.subdomain, v.name, v.country, true
FROM (VALUES
  ('solidaridadnetworkeca', 'Solidaridad East & Central Africa', 'KE'),
  ('wusc',                  'World University Service of Canada', 'GH'),
  ('triggerise',            'Tiko',                               'KE'),
  ('ylabs',                 'YLabs',                              'RW'),
  -- found through the IATI list (data/job-boards-found.csv)
  ('legalactionworldwide',  'Legal Action Worldwide',             'KE'),
  ('restlessdevelopment',   'Restless Development',               'UG'),
  ('equalityfund',          'Equality Fund',                      'KE'),
  ('westafricablue',        'West Africa Blue',                   'SN'),
  ('actionaidinternational','ActionAid International',            'ZA'),
  ('neareast',              'Near East Foundation',               'ML'),
  ('equalitynow',           'Equality Now',                       'KE'),
  ('hivos',                 'Hivos',                              'KE'),
  ('globalinnovationfund',  'Global Innovation Fund',             'KE'),
  ('ifpim',                 'International Fund for Public Interest Media (IFPIM)', 'KE'),
  -- found through the job links in live ReliefWeb adverts
  ('ri',                    'Relief International',               'KE'),
  ('civilians',             'Center for Civilians in Conflict',   'KE'),
  ('sparkmicrogrants',      'Spark Microgrants',                  'RW'),
  ('nonviolentpeaceforce',  'Nonviolent Peaceforce',              'SS'),
  ('catalysteplus',         'Catalyste+',                         'GH'),
  ('seedglobal',            'Seed Global Health',                 'MW'),
  ('lminternational',       'LM International',                   'KE')
) AS v(subdomain, name, country)
WHERE NOT EXISTS (SELECT 1 FROM public.bamboohr_orgs b WHERE b.subdomain = v.subdomain);

-- 2. Workday every 3 hours (same call as before, new timing)
SELECT cron.alter_job(jobid, schedule := '25 */3 * * *') FROM cron.job WHERE jobname = 'workday-daily';

-- 3. Oracle scraper every 3 hours (reuses the key your other scheduled jobs use)
DO $$
DECLARE k text;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  IF k IS NULL THEN RAISE EXCEPTION 'No secret key found in existing cron jobs'; END IF;
  PERFORM cron.schedule('oracle-3h', '40 */3 * * *', format(
    $f$SELECT net.http_post(
         url := %L,
         headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
         body := '{}'::jsonb,
         timeout_milliseconds := 150000
       )$f$,
    'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/oracle-scraper', 'Bearer ' || k));
END $$;

-- 4. Jobvite scraper (Prosper Global, Heifer International), once a day
DO $$
DECLARE k text;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  PERFORM cron.schedule('jobvite-daily', '55 4 * * *', format(
    $f$SELECT net.http_post(
         url := %L,
         headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
         body := '{}'::jsonb,
         timeout_milliseconds := 150000
       )$f$,
    'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/jobvite-scraper', 'Bearer ' || k));
END $$;

-- 5. Lever scraper (Ashoka, Tala, World Relief), once a day
DO $$
DECLARE k text;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  PERFORM cron.schedule('lever-daily', '10 5 * * *', format(
    $f$SELECT net.http_post(
         url := %L,
         headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
         body := '{}'::jsonb,
         timeout_milliseconds := 150000
       )$f$,
    'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/lever-scraper', 'Bearer ' || k));
END $$;

-- 6. Five more scrapers, once a day each, 15 minutes apart
DO $$
DECLARE k text; f record;
BEGIN
  SELECT substring(command from 'sb_secret_[A-Za-z0-9_-]+') INTO k
  FROM cron.job WHERE command LIKE '%sb_secret_%' LIMIT 1;
  FOR f IN SELECT * FROM (VALUES
    ('dayforce-daily', '25 5 * * *', 'dayforce-scraper'),
    ('cornerstone-daily', '40 5 * * *', 'cornerstone-scraper'),
    ('ultipro-daily', '55 5 * * *', 'ultipro-scraper'),
    ('trakstar-daily', '10 6 * * *', 'trakstar-scraper'),
    ('taleo-daily', '25 6 * * *', 'taleo-scraper')) AS v(job, sched, fn)
  LOOP
    PERFORM cron.schedule(f.job, f.sched, format(
      $f$SELECT net.http_post(
           url := %L,
           headers := jsonb_build_object('Authorization', %L, 'Content-Type', 'application/json'),
           body := '{}'::jsonb,
           timeout_milliseconds := 150000
         )$f$,
      'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/' || f.fn, 'Bearer ' || k));
  END LOOP;
END $$;

-- Check
SELECT 'bamboohr boards' AS item, count(*)::text AS value FROM public.bamboohr_orgs
  WHERE subdomain IN ('solidaridadnetworkeca', 'wusc', 'triggerise', 'ylabs', 'legalactionworldwide', 'restlessdevelopment', 'equalityfund', 'westafricablue', 'actionaidinternational', 'neareast', 'equalitynow', 'hivos', 'globalinnovationfund', 'ifpim', 'ri', 'civilians', 'sparkmicrogrants', 'nonviolentpeaceforce', 'catalysteplus', 'seedglobal', 'lminternational')
UNION ALL
SELECT 'workday schedule', schedule FROM cron.job WHERE jobname = 'workday-daily'
UNION ALL
SELECT 'oracle schedule', schedule FROM cron.job WHERE jobname = 'oracle-3h'
UNION ALL
SELECT 'jobvite schedule', schedule FROM cron.job WHERE jobname = 'jobvite-daily'
UNION ALL
SELECT 'lever schedule', schedule FROM cron.job WHERE jobname = 'lever-daily'
UNION ALL
SELECT 'five new daily scrapers', count(*)::text FROM cron.job WHERE jobname IN ('dayforce-daily', 'cornerstone-daily', 'ultipro-daily', 'trakstar-daily', 'taleo-daily');
