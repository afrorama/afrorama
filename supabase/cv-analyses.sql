-- CV booster: server-side usage log + lock down the free-use counter.
-- Safe to run more than once. Run in Supabase: SQL Editor -> New query -> paste -> Run.

-- 1. One row per successful CV analysis (written by the cv-analyser function).
--    Anonymous visitors are counted by a hashed IP, never the IP itself.
create table if not exists public.cv_analyses (
  id         bigserial primary key,
  user_id    uuid references auth.users(id) on delete cascade,
  ip_hash    text,
  score      int,
  kind       text not null,
  created_at timestamptz not null default now()
);
-- If an earlier version of this file was run, bring the table up to date
alter table public.cv_analyses alter column user_id drop not null;
alter table public.cv_analyses add column if not exists ip_hash text;
alter table public.cv_analyses drop constraint if exists cv_analyses_kind_check;
alter table public.cv_analyses add constraint cv_analyses_kind_check
  check (kind in ('anon','free','boost','member'));
create index if not exists cv_analyses_created_at on public.cv_analyses (created_at);
create index if not exists cv_analyses_ip on public.cv_analyses (ip_hash, created_at);
alter table public.cv_analyses enable row level security;
-- No policies: only the server (service role) can read or write it.

-- 2. Users can no longer edit their own CV score or score history from the
--    browser; the cv-analyser function now saves them.
CREATE OR REPLACE FUNCTION public.update_my_profile(fields jsonb)
RETURNS public.profiles
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid     uuid := auth.uid();
  allowed text[] := ARRAY[
    'full_name', 'linkedin_url', 'location', 'is_actively_looking',
    'job_type_prefs', 'sector_prefs', 'email_alerts', 'years_exp'
  ];
  clean   jsonb;
  result  public.profiles;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO clean
  FROM jsonb_each(fields) WHERE key = ANY(allowed);

  INSERT INTO public.profiles (id) VALUES (uid) ON CONFLICT (id) DO NOTHING;

  -- Keys present in `clean` overwrite; everything else keeps its value
  UPDATE public.profiles p SET
    (full_name, linkedin_url, location, is_actively_looking, job_type_prefs,
     sector_prefs, email_alerts, cv_score, cv_score_history, years_exp)
  = (SELECT r.full_name, r.linkedin_url, r.location, r.is_actively_looking, r.job_type_prefs,
            r.sector_prefs, r.email_alerts, r.cv_score, r.cv_score_history, r.years_exp
     FROM jsonb_populate_record(p, clean) r)
  WHERE p.id = uid
  RETURNING p.* INTO result;

  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.update_my_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(jsonb) TO authenticated;
