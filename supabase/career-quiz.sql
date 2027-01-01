-- ============================================================
-- afrorama: save career explorer ("changemaker") results (1 Jan 2027)
--
-- * career_quiz_results: one row per finished quiz (profile, career
--   stage, whether they were signed in). No names or emails.
-- * profiles.changemaker: the latest result of a signed-in person.
--   It becomes their profile picture on the site.
-- * record_quiz_result(): the quiz page calls this when someone finishes.
-- * set_my_changemaker(): sets the picture for someone who took the
--   quiz before signing in (without counting the quiz twice).
-- * career_quiz_stats(): counts for the admin analytics page.
--
-- Run once in the Supabase SQL Editor. Safe to run again.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.career_quiz_results (
  id         bigserial   PRIMARY KEY,
  result     text        NOT NULL,
  stage      text,
  signed_in  boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS career_quiz_results_created ON public.career_quiz_results (created_at);
ALTER TABLE public.career_quiz_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.career_quiz_results FROM anon, authenticated;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS changemaker text;

CREATE OR REPLACE FUNCTION public.is_changemaker(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p = ANY (ARRAY['programme','field','evidence','money','builder','story','health','earth','rights','education']);
$$;

CREATE OR REPLACE FUNCTION public.record_quiz_result(p_result text, p_stage text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_changemaker(p_result) THEN RETURN; END IF;
  IF p_stage IS NOT NULL AND p_stage NOT IN ('student', 'early', 'switcher', 'insider') THEN p_stage := NULL; END IF;
  INSERT INTO public.career_quiz_results (result, stage, signed_in)
  VALUES (p_result, p_stage, auth.uid() IS NOT NULL);
  IF auth.uid() IS NOT NULL THEN
    UPDATE public.profiles SET changemaker = p_result WHERE id = auth.uid();
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_quiz_result(text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.record_quiz_result(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_my_changemaker(p_result text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.profiles SET changemaker = p_result
  WHERE id = auth.uid() AND public.is_changemaker(p_result);
$$;
REVOKE EXECUTE ON FUNCTION public.set_my_changemaker(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.set_my_changemaker(text) TO authenticated;

-- Counts only (no personal data), so the admin page can read them
CREATE OR REPLACE FUNCTION public.career_quiz_stats(p_days integer DEFAULT 3650)
RETURNS TABLE (result text, stage text, people bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT result, coalesce(stage, 'unknown'), count(*)
  FROM public.career_quiz_results
  WHERE created_at >= now() - make_interval(days => p_days)
  GROUP BY 1, 2
  ORDER BY 3 DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.career_quiz_stats(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.career_quiz_stats(integer) TO anon, authenticated;

-- Check: should say "ready" and 0 the first time
SELECT 'ready' AS status, count(*) AS results_saved FROM public.career_quiz_results;
