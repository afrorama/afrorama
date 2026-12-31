-- ============================================================
-- afrorama: give every listing a real sector, part 2 of 2 (2026-12-30)
-- Run sector-1-preview.sql first: it creates the functions this uses.
-- ============================================================

-- ── STEP 2: fix existing rows and add the rule ──────────────
BEGIN;

-- a) from the job's own title and description
UPDATE public.listings
SET sector = public.classify_sector(title, description)
WHERE (sector IS NULL OR sector = 'Governance & Public Policy')
  AND NOT coalesce(paid_listing, false) AND coalesce(source, '') <> 'Admin'
  AND public.classify_sector(title, description) IS DISTINCT FROM sector;

-- b) still empty: the organisation's usual sector (worked out once, from step a)
WITH org_top AS (
  SELECT org, sector FROM (
    SELECT lower(trim(organisation)) AS org, sector, count(*) AS n,
           sum(count(*)) OVER (PARTITION BY lower(trim(organisation))) AS total,
           row_number() OVER (PARTITION BY lower(trim(organisation)) ORDER BY count(*) DESC) AS rn
    FROM public.listings WHERE sector IS NOT NULL
    GROUP BY 1, 2
  ) x WHERE rn = 1 AND n >= 3 AND n >= 0.6 * total
)
UPDATE public.listings l
SET sector = o.sector
FROM org_top o
WHERE l.sector IS NULL
  AND lower(trim(l.organisation)) = o.org
  AND NOT coalesce(l.paid_listing, false) AND coalesce(l.source, '') <> 'Admin';

-- c) salary entries: from the job title
UPDATE public.salary_submissions
SET sector = public.classify_sector(position, NULL)
WHERE (sector IS NULL OR sector = 'Governance & Public Policy')
  AND public.classify_sector(position, NULL) IS NOT NULL
  AND public.classify_sector(position, NULL) IS DISTINCT FROM sector;

-- d) the rule for every new or edited job
CREATE OR REPLACE FUNCTION public.set_listing_sector()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.sector IS NULL OR NEW.sector = 'Governance & Public Policy')
     AND NOT coalesce(NEW.paid_listing, false) AND coalesce(NEW.source, '') <> 'Admin' THEN
    NEW.sector := coalesce(public.classify_sector(NEW.title, NEW.description),
                           public.org_sector(NEW.organisation));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS listings_set_sector ON public.listings;
CREATE TRIGGER listings_set_sector
  BEFORE INSERT OR UPDATE OF title, description, sector ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.set_listing_sector();

CREATE OR REPLACE FUNCTION public.set_salary_sector()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.sector IS NULL OR NEW.sector = 'Governance & Public Policy' THEN
    -- keep what was sent when nothing matches (salary sector may be required)
    NEW.sector := coalesce(public.classify_sector(NEW.position, NULL),
                           public.org_sector(NEW.company),
                           NEW.sector);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS salary_set_sector ON public.salary_submissions;
CREATE TRIGGER salary_set_sector
  BEFORE INSERT OR UPDATE OF position, sector ON public.salary_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_salary_sector();

COMMIT;
