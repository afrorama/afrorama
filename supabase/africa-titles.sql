-- ============================================================
-- afrorama: keep roles whose TITLE mentions Africa (1 Jan 2027)
--
-- africa-only.sql hid roles based outside Africa. But a role such as
-- "Policy Analyst Africa" at a Berlin think tank is clearly about Africa.
-- New rule 5: keep the role if its title mentions Africa, African,
-- Afrique, africain(e) or the Sahel, wherever it is based.
--
-- Run once in the Supabase SQL Editor, after africa-only.sql.
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_africa_role(p_country text, p_location text, p_title text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT public.is_africa_role(p_country, p_location)
      OR coalesce(p_title, '') ~* '\mafric|\mafriq|\msahel\M';
$$;

-- Same as africa-only.sql, now also checking the title.
-- Column order must match the listings table (it did on 31 Dec 2026).
CREATE OR REPLACE FUNCTION public.get_active_listings()
RETURNS SETOF public.listings
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.id, l.title, l.organisation, l.type, l.sector, l.location, l.country,
    l.deadline, l.posted, l.salary, l.description, l.requirements, l.apply_url,
    l.bitly_url, l.utm_url, l.source, l.views, l.apply_clicks, l.paid_listing,
    l.created_at, l.org_domain, l.experience, l.payment_confirmed,
    (NULL::public.listings).contact_email,
    (NULL::public.listings).expiry_notified,
    (NULL::public.listings).live_notified,
    (NULL::public.listings).abandoned_notified,
    (NULL::public.listings).payment_confirmed_at
  FROM public.listings l
  WHERE (l.deadline >= CURRENT_DATE OR l.deadline IS NULL)
    AND (l.paid_listing = false OR l.payment_confirmed = true)
    AND public.is_africa_role(l.country, l.location, l.title)
  ORDER BY l.created_at DESC;
$$;

-- Check 1: roles that are back because of their title
SELECT country, location, organisation, title
FROM public.listings
WHERE (deadline >= CURRENT_DATE OR deadline IS NULL)
  AND NOT public.is_africa_role(country, location)
  AND public.is_africa_role(country, location, title)
ORDER BY created_at DESC
LIMIT 50;
