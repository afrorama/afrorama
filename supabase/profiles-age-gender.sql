-- ============================================================
-- AFRORAMA — optional age range and gender on profiles (2027-01-02)
-- Both are optional. Used only in totals (for example "40% of
-- members are women aged 25 to 34"), never shown on a profile.
-- Run once in the Supabase SQL Editor: + New query, paste, Run.
-- ============================================================

-- 1. The two new columns, limited to the answers the site offers
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS age_range text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS gender text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_age_range_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_age_range_check
  CHECK (age_range IS NULL OR age_range IN ('18-24','25-34','35-44','45-54','55+','prefer-not'));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_gender_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_gender_check
  CHECK (gender IS NULL OR gender IN ('woman','man','another','prefer-not'));

-- 2. Let people save them through update_my_profile()
CREATE OR REPLACE FUNCTION public.update_my_profile(fields jsonb)
RETURNS public.profiles
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid     uuid := auth.uid();
  allowed text[] := ARRAY[
    'full_name', 'linkedin_url', 'location', 'is_actively_looking',
    'job_type_prefs', 'sector_prefs', 'email_alerts', 'cv_score',
    'cv_score_history', 'years_exp', 'age_range', 'gender'
  ];
  clean   jsonb;
  result  public.profiles;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT COALESCE(jsonb_object_agg(key, CASE WHEN key IN ('age_range','gender') AND value = '""'::jsonb THEN 'null'::jsonb ELSE value END), '{}'::jsonb) INTO clean
  FROM jsonb_each(fields) WHERE key = ANY(allowed);

  INSERT INTO public.profiles (id) VALUES (uid) ON CONFLICT (id) DO NOTHING;

  UPDATE public.profiles p SET
    (full_name, linkedin_url, location, is_actively_looking, job_type_prefs,
     sector_prefs, email_alerts, cv_score, cv_score_history, years_exp, age_range, gender)
  = (SELECT r.full_name, r.linkedin_url, r.location, r.is_actively_looking, r.job_type_prefs,
            r.sector_prefs, r.email_alerts, r.cv_score, r.cv_score_history, r.years_exp, r.age_range, r.gender
     FROM jsonb_populate_record(p, clean) r)
  WHERE p.id = uid
  RETURNING p.* INTO result;

  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.update_my_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(jsonb) TO authenticated;

-- 3. Check: should show both columns
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name IN ('age_range','gender');

-- 4. Later, to see the totals (run any time):
-- SELECT age_range, gender, count(*) FROM public.profiles
-- WHERE age_range IS NOT NULL OR gender IS NOT NULL GROUP BY 1, 2 ORDER BY 3 DESC;
