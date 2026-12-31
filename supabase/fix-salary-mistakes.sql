-- ============================================================
-- afrorama: remove 18 salary entries that were saved wrongly (2026-12-30)
--
-- Each one was checked against the original job advert. They were saved
-- by the old salary converter, before the fix in
-- supabase/functions/_shared/currency.ts (the new one reads every one of
-- these adverts correctly). The correct entry for the same role is kept
-- where there is one.
--
-- Safe to run as a whole: it only deletes these exact rows (matched on
-- id AND amount), and lists what it deleted. Expect 18 rows.
-- ============================================================

DELETE FROM public.salary_submissions s
USING (VALUES
  -- Delta40, GreenBay Supply Chain Lead: advert says USD 2,000-3,000 a month.
  -- Keeps the correct $30,000 entry.
  ('3ed08f00-fede-46bb-8e76-a53c45c75c0c', 1620),

  -- Together for Girls, Brave Movement consultancy: fixed price per
  -- deliverable, no salary given.
  ('40a3739c-37a1-467c-b8b9-7b4131a53e8a', 26270),
  ('657a42e3-b33a-4448-a9d9-c62afb91ab48', 2189),

  -- IFRC, two roles: four pay scales for Lebanon, Jordan, Egypt and Morocco
  -- mixed together, and saved as Kenya.
  ('070f018e-ae18-44a1-ac5e-96b76662e262', 48612),
  ('bbb15d43-e821-4bc1-99e1-b101b8499cbf', 4051),
  ('1f0a7538-3d45-4842-9a52-f2adf91fbc0c', 4051),
  ('033f5fc7-d8a2-4fae-ad57-e39b01ea2afd', 48612),

  -- WUSC, Gender in Education consultancy: advert says USD 12,500 a year.
  -- Keeps the correct $12,500 entry.
  ('2554d3ec-7b5a-42b3-a2d2-466a55833f6f', 31250),

  -- WUSC, Local Partner EOI: USD 170,000-200,000 is a two-year partnership
  -- grant, not a salary.
  ('1963d053-356c-475f-a48c-78b1d08a3ff2', 185000),

  -- BirdLife, Senior E&S Safeguards Officer: KES 300,000 a month is about
  -- $27,700 a year. Keeps the correct $27,720 entry.
  ('217f0ce6-caa9-4311-b122-b167f0613226', 194400),

  -- C40 Cities, Senior Finance Manager: KSH 6.3m / ZAR 1.07m a year is about
  -- $49,000-58,000, not $170,184.
  ('40401bec-4375-4645-9452-7d20e8140f6e', 170184),

  -- Danish Refugee Council, Supply Chain Coordinator (Sudan): no advert
  -- behind it and not a realistic figure for the role.
  ('17c03e35-d954-427b-953e-1be4d2cc3ad0', 216000),

  -- Cultural Survival internships: unpaid, with a one-off $500 stipend.
  -- The old converter read it as $500 a month. Keeps the "unpaid" entries.
  ('5b689cbf-ccfe-4dce-8152-e85556497b82', 6000),
  ('584a780b-e7db-4609-b0a8-b0ea24999ccb', 26000),
  ('df648359-d1f8-4edb-8ea6-68163e8ad044', 6000),
  ('5b148d33-926c-479f-a9c2-d959179783f3', 6000),
  ('6b1e21c2-72ae-4eab-afff-e0f1ab74d741', 6000),
  ('40c31e89-760d-4362-953d-016c3be5793c', 6000)
) AS bad(id, salary)
WHERE s.id::text = bad.id AND s.salary = bad.salary
RETURNING s.company, s.position, s.salary, s.country;
