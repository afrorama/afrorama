-- ============================================================
-- afrorama: only show roles based in Africa (or remote)
--
-- Why: ReliefWeb tags a job with every country it covers, so a
-- head-office role in Geneva that covers African crises got in.
--
-- Rule (one place, used by the site, job pages, sitemap and emails):
--   keep a listing if ANY of these is true
--     1. its country is an African country (ISO code)
--     2. it has no single country (regional, "Africa (various)" = ZZ)
--     3. its location says remote
--     4. its location names Africa or an African country
--        (for multi-country roles like "India, Kenya, South Africa")
--   otherwise hide it (for example "Switzerland", "Denmark", "Europe").
--
-- Nothing is deleted: hidden roles stay in the table and in admin.
-- Run once in the Supabase SQL Editor. The check at the end lists
-- what is now hidden.
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_africa_role(p_country text, p_location text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT
    upper(coalesce(p_country, '')) = ANY (ARRAY[
      'DZ','AO','BJ','BW','BF','BI','CV','CM','CF','TD','KM','CG','CD','CI','DJ','EG','GQ','ER',
      'SZ','ET','GA','GM','GH','GN','GW','KE','LS','LR','LY','MG','MW','ML','MR','MU','MA','MZ',
      'NA','NE','NG','RW','ST','SN','SC','SL','SO','ZA','SS','SD','TZ','TG','TN','UG','ZM','ZW','EH',
      '', 'ZZ'
    ])
    OR coalesce(p_location, '') ~* (
      'remote|africa|afrique|algeria|angola|benin|botswana|burkina|burundi|cabo verde|cape verde|cameroon|'
      'chad|comoros|congo|kinshasa|ivoire|ivory coast|djibouti|egypt|guinea|eritrea|eswatini|swaziland|'
      'ethiopia|gabon|gambia|ghana|kenya|lesotho|liberia|libya|madagascar|malawi|mali|mauritania|mauritius|'
      'morocco|mozambique|namibia|niger|nigeria|rwanda|sao tome|senegal|seychelles|sierra leone|somalia|'
      'sudan|tanzania|togo|tunisia|uganda|zambia|zimbabwe|sahel|horn of africa'
    );
$$;

-- Same function as fix-get-active-listings.sql, plus the Africa rule.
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
    AND public.is_africa_role(l.country, l.location)
  ORDER BY l.created_at DESC;
$$;

-- Check: open roles that are now hidden
SELECT country, location, organisation, title
FROM public.listings
WHERE (deadline >= CURRENT_DATE OR deadline IS NULL)
  AND NOT public.is_africa_role(country, location)
ORDER BY created_at DESC
LIMIT 50;
