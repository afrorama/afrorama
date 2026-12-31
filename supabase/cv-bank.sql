-- ============================================================
-- afrorama: CV Bank (people who choose to be put forward)
--
-- Run once in the Supabase SQL Editor, after update-my-profile.sql
-- and profiles-years-exp.sql.
--
-- What it adds
--   * profiles.cv_bank_file / cv_bank_file_name / cv_bank_updated_at:
--     where the person's CV Bank copy is kept, if they uploaded one
--   * a PRIVATE storage folder "cv-bank". Each person can add, replace
--     or delete only their own file (cv-bank/<their id>/...). Nobody
--     else can read it: the admin page opens files through the
--     admin-cv-bank function, which checks the admin password and
--     hands out a link that works for 10 minutes.
--   * update_my_profile() now also accepts the three new fields.
--
-- The CV review still never keeps CVs. Only a file someone uploads to
-- the CV Bank on their profile page is kept, and they can remove it.
-- ============================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cv_bank_file       TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cv_bank_file_name  TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cv_bank_updated_at TIMESTAMPTZ;

-- Private bucket: 5 MB, PDF or Word only
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cv-bank', 'cv-bank', false, 5242880,
        ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
                               allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "cv-bank own insert" ON storage.objects;
DROP POLICY IF EXISTS "cv-bank own update" ON storage.objects;
DROP POLICY IF EXISTS "cv-bank own delete" ON storage.objects;
DROP POLICY IF EXISTS "cv-bank own read"   ON storage.objects;

CREATE POLICY "cv-bank own insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'cv-bank' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "cv-bank own update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'cv-bank' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "cv-bank own delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cv-bank' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "cv-bank own read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'cv-bank' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Same as update-my-profile.sql, plus the CV Bank fields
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
    'cv_score_history', 'years_exp',
    'cv_bank_file', 'cv_bank_file_name', 'cv_bank_updated_at'
  ];
  clean   jsonb;
  result  public.profiles;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO clean
  FROM jsonb_each(fields) WHERE key = ANY(allowed);

  -- A CV Bank file must be in the person's own folder
  IF clean ? 'cv_bank_file' AND clean->>'cv_bank_file' IS NOT NULL
     AND split_part(clean->>'cv_bank_file', '/', 1) <> uid::text THEN
    RAISE EXCEPTION 'Wrong file';
  END IF;

  INSERT INTO public.profiles (id) VALUES (uid) ON CONFLICT (id) DO NOTHING;

  UPDATE public.profiles p SET
    (full_name, linkedin_url, location, is_actively_looking, job_type_prefs,
     sector_prefs, email_alerts, cv_score, cv_score_history, years_exp,
     cv_bank_file, cv_bank_file_name, cv_bank_updated_at)
  = (SELECT r.full_name, r.linkedin_url, r.location, r.is_actively_looking, r.job_type_prefs,
            r.sector_prefs, r.email_alerts, r.cv_score, r.cv_score_history, r.years_exp,
            r.cv_bank_file, r.cv_bank_file_name, r.cv_bank_updated_at
     FROM jsonb_populate_record(p, clean) r)
  WHERE p.id = uid
  RETURNING p.* INTO result;

  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.update_my_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(jsonb) TO authenticated;

-- Check
SELECT count(*) FILTER (WHERE is_actively_looking) AS in_cv_bank,
       count(*) FILTER (WHERE cv_bank_file IS NOT NULL) AS with_a_cv
FROM public.profiles;
