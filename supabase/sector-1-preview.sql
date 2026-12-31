-- ============================================================
-- afrorama: give every listing a real sector (2026-12-30)
--
-- 88% of listings were tagged "Governance & Public Policy". It was
-- every scraper's fallback, and ReliefWeb's job-function categories
-- (programme management, M&E, communications, research) all mapped to it.
--
-- classify_sector() reads the title (weighted x4) and the description,
-- and picks the sector with the most matches. If nothing scores at least
-- 3, it returns NULL: no sector is better than a wrong one.
-- When the job itself gives no clue (support roles such as logistics, HR or
-- operations), org_sector() uses the organisation's usual sector: a
-- logistician at MSF works in health. It only does this when the
-- organisation has at least 3 tagged jobs and 60% of them share one sector.
-- A trigger applies both on every save, whichever scraper saved the job.
-- It only replaces an empty or "Governance" sector, and never touches
-- employer-posted (paid) or admin listings.
--
-- Two files, run in the Supabase SQL Editor in this order:
--   1. this file, sector-1-preview.sql: creates the helper functions and
--      shows the new sector counts. No job is changed.
--   2. sector-2-apply.sql: if the numbers look sensible, fixes the jobs
--      and adds the rule for new ones.
-- Both are safe to run more than once.
-- ============================================================

CREATE OR REPLACE FUNCTION public.classify_sector(p_title text, p_description text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $fn$
DECLARE
  t  text := coalesce(p_title, '');
  d  text := left(coalesce(p_description, ''), 6000);
  r  record;
  sc int;
  best text := NULL;
  best_sc int := 0;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('Health',
     $t$health|medical|medic\y|nurs(e|ing)|clinic|hospital|hiv|aids\y|malaria|tubercul|\ytb\y|vaccin|immuni[sz]|maternal|epidemi|pharmac|doctor|physician|midwi|santé|sanitaire|médic|infirmi|nutrition$t$,
     $d$public health|health (system|facilit|service|worker|programme|program|care)|primary care|hiv|malaria|tubercul|vaccin|immuni[sz]ation|maternal|newborn|epidemi|disease|clinical|patients?\y|nutrition|santé|malnutrition$d$),
    ('Agriculture & Food Security',
     $t$agri|farm|food|livestock|crop|seed|agronom|fisher|irrigation|pastoral|value chain|sécurité alimentaire|agricole|élevage$t$,
     $d$agricultur|farmers?\y|smallholder|food security|food systems?|livestock|crops?\y|agronom|value chains?|irrigation|pastoral|cash crops|seed systems$d$),
    ('Education',
     $t$educat|school|teach|literacy|curricul|early childhood|\yecd\y|pedagog|enseign|éducation|scolaire|tvet$t$,
     $d$education (programme|program|sector|system|project)|schools?\y|teachers?\y|learners?\y|literacy|numeracy|curricul|early childhood|classroom|pupils?|students' learning$d$),
    ('Climate & Environment',
     $t$climat|environment|conservation|biodiversit|wildlife|forest|renewable|solar|energy|carbon|emission|ecosystem|marine|ocean|sustainab|natural resource|resilien|\ydrr\y|disaster risk|environnement$t$,
     $d$climate|conservation|biodiversity|wildlife|forest|renewable|solar|clean energy|carbon|emissions|ecosystems?|marine|natural resources|disaster risk|adaptation|mitigation$d$),
    ('Human Rights',
     $t$human rights|protection|legal|lawyer|justice|refugee|asylum|migra|displace|\yidps?\y|durable solution|child safeguarding|droits|juridique|réfugi$t$,
     $d$human rights|protection (programme|program|services|cluster|monitoring)|child protection|legal aid|access to justice|refugees?|asylum|displaced|displacement|\yidps?\y|statelessness|rule of law$d$),
    ('Gender & Social Inclusion',
     $t$gender|women|girls|\ygbv\y|\ysgbv\y|gender-based|inclusion|disabilit|lgbt|feminis|genre|femmes$t$,
     $d$gender equality|gender-based violence|\ygbv\y|\ysgbv\y|women'?s (rights|empowerment|economic)|adolescent girls|disabilit|social inclusion|feminist|\ypsea\y$d$),
    ('Peacebuilding',
     $t$peace|conflict|social cohesion|stabili[sz]ation|mediation|reconcil|violent extremism|\ypcve\y|\yddr\y|paix$t$,
     $d$peacebuilding|peace ?building|conflict (prevention|resolution|sensitiv)|social cohesion|stabili[sz]ation|mediation|reconciliation|violent extremism$d$),
    ('Infrastructure & Urban Development',
     $t$\ywash\y|water|sanitation|hygiene|shelter|infrastructure|civil engineer|construction|urban|housing|transport|\yeau\y|assainissement$t$,
     $d$\ywash\y|water supply|sanitation|hygiene|shelter|infrastructure|construction|urban|housing|roads?\y|boreholes?$d$),
    ('Innovation & Technology',
     $t$software|developer|engineer(ing)? \(?(software|data|ml|backend|frontend|full)|data scien|data engineer|digital|\yict\y|\yit\y|technolog|\ytech\y|product (manager|designer|owner)|machine learning|\yai\y|cyber|devops|full[- ]stack|front[- ]?end|back[- ]?end|ux|ui designer|informati$t$,
     $d$software|machine learning|artificial intelligence|digital (platform|product|tools|solutions|transformation)|cloud|python|javascript|react|api\y|product roadmap|data pipelines?|fintech|edtech|healthtech|agritech$d$),
    ('Private Sector Development',
     $t$private sector|enterprise|entrepreneur|\ys?mes?\y|msme|market systems|trade|invest|start-?up|incubat|accelerat|business development|commercial|sales|entreprise$t$,
     $d$private sector|entrepreneurs?|\ys?mes\y|msmes?|market systems|small businesses|start-?ups|incubat|accelerator|impact invest|investees|portfolio companies|trade$d$),
    ('Youth & Employment',
     $t$youth|young people|employ|livelihood|skills development|vocational|jeunes|emploi$t$,
     $d$youth|young people|employability|job creation|livelihoods?|skills development|vocational|apprenticeship|decent work$d$),
    ('Finance & Economics',
     $t$financ|accountant|accounting|audit|treasur|economist|economic|payroll|grants? (manage|officer|accountant|compliance)|comptab|microfinance|fiscal$t$,
     $d$financial inclusion|microfinance|economic (growth|development|policy|analysis)|macroeconom|public financial management|financial reporting|accounts payable|reconciliations|ifrs|audit$d$),
    ('Humanitarian Response',
     $t$humanitarian|emergency|crisis|relief|\ycluster\y|cccm|camp (management|coordinat)|cash (transfer|assistance|and voucher)|\ycva\y|\ynfi\y|response (manager|coordinator|lead)|urgence|humanitaire|ebola|cholera$t$,
     $d$humanitarian (response|action|assistance|aid|crisis|operations|programmes?|context)|emergency response|crisis-affected|affected populations|\ycluster\y|camp management|cash (transfers?|assistance)|\ynfi\y|rapid response|ebola|cholera$d$),
    ('Governance & Public Policy',
     $t$governance|policy|public sector|government|democra|election|parliament|accountability|corruption|decentrali|advocacy|public administration|gouvernance|politique$t$,
     $d$governance|public policy|policy (dialogue|reform|research|analysis|advocacy)|government (partners|counterparts|ministries)|ministr(y|ies)|democra|elections|parliament|accountability|anti-corruption|decentrali|civil society$d$)
  ) AS rules(sector, title_re, desc_re)
  LOOP
    sc := 4 * (SELECT count(*) FROM regexp_matches(t, r.title_re, 'gi'))
        + 1 * (SELECT count(*) FROM regexp_matches(d, r.desc_re, 'gi'));
    IF sc > best_sc THEN best := r.sector; best_sc := sc; END IF;
  END LOOP;
  RETURN CASE WHEN best_sc >= 3 THEN best END;
END $fn$;


-- The sector an organisation clearly works in, from its other tagged jobs:
-- at least 3 of them, and 60% or more in one sector. NULL otherwise
-- (UNICEF or IRC work across many sectors, so they get none).
CREATE INDEX IF NOT EXISTS listings_org_lower_idx ON public.listings (lower(trim(organisation)));

CREATE OR REPLACE FUNCTION public.org_sector(p_org text)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  WITH counts AS (
    SELECT sector, count(*) AS n, sum(count(*)) OVER () AS total
    FROM public.listings
    WHERE lower(trim(organisation)) = lower(trim(p_org)) AND sector IS NOT NULL
    GROUP BY sector
  )
  SELECT sector FROM counts
  WHERE n >= 3 AND n >= 0.6 * total
  ORDER BY n DESC LIMIT 1
$$;


-- ── STEP 1: preview (changes nothing) ───────────────────────
-- Sector counts after the change: from the job itself, then from its
-- organisation, then what stays empty.
WITH classified AS (
  SELECT organisation,
         CASE
           WHEN (sector IS NULL OR sector = 'Governance & Public Policy')
                AND NOT coalesce(paid_listing, false) AND coalesce(source, '') <> 'Admin'
           THEN public.classify_sector(title, description)
           ELSE sector END AS new_sector
  FROM public.listings
),
org_top AS (
  SELECT org, sector FROM (
    SELECT lower(trim(organisation)) AS org, new_sector AS sector, count(*) AS n,
           sum(count(*)) OVER (PARTITION BY lower(trim(organisation))) AS total,
           row_number() OVER (PARTITION BY lower(trim(organisation)) ORDER BY count(*) DESC) AS rn
    FROM classified WHERE new_sector IS NOT NULL
    GROUP BY 1, 2
  ) x WHERE rn = 1 AND n >= 3 AND n >= 0.6 * total
)
SELECT CASE WHEN c.new_sector IS NOT NULL THEN '1. from the job'
            WHEN o.sector IS NOT NULL THEN '2. from the organisation'
            ELSE '3. no sector' END AS how,
       coalesce(c.new_sector, o.sector, '(no sector)') AS sector,
       count(*)
FROM classified c
LEFT JOIN org_top o ON o.org = lower(trim(c.organisation))
GROUP BY 1, 2
ORDER BY 1, 3 DESC;


