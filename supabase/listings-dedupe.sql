-- ============================================================
-- afrorama: show each job once (1 Jan 2027)
--
-- About 770 of 5,000 live jobs were extra copies: the same employer,
-- title and country, posted twice on ReliefWeb or arriving both from
-- ReliefWeb and from the employer's own job system.
--
-- get_active_listings() now keeps one copy of each, choosing in order:
--   1. a paid post (never hidden)
--   2. the employer's own job system over ReliefWeb and other job boards
--   3. the newest
-- Nothing is deleted: the other copies stay in the table, and their job
-- pages keep working for anyone who has the link.
--
-- Run once in the Supabase SQL Editor, after africa-titles.sql.
-- ============================================================

CREATE OR REPLACE FUNCTION public.listing_dupe_key(p_org text, p_title text, p_country text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT left(regexp_replace(lower(coalesce(p_org, '')), '[^a-z0-9]', '', 'g'), 20) || '|' ||
         regexp_replace(lower(coalesce(p_title, '')), '[^a-z0-9]', '', 'g') || '|' || coalesce(p_country, '');
$$;

CREATE OR REPLACE FUNCTION public.get_active_listings()
RETURNS SETOF public.listings
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM (
    SELECT DISTINCT ON (public.listing_dupe_key(l.organisation, l.title, l.country))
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
    ORDER BY public.listing_dupe_key(l.organisation, l.title, l.country),
             coalesce(l.paid_listing AND l.payment_confirmed, false) DESC,
             (l.source IN ('ReliefWeb', 'Africa Career Desk', 'JobsToApply', 'Shortlist Africa', '80,000 Hours', 'IETP')) ASC,
             l.created_at DESC
  ) one_each
  ORDER BY created_at DESC;
$$;

-- Check: live jobs before and after
SELECT
  (SELECT count(*) FROM public.listings l
    WHERE (l.deadline >= CURRENT_DATE OR l.deadline IS NULL)
      AND (l.paid_listing = false OR l.payment_confirmed = true)
      AND public.is_africa_role(l.country, l.location, l.title)) AS live_with_copies,
  (SELECT count(*) FROM public.get_active_listings()) AS live_now;
