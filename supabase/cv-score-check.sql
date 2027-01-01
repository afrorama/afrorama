-- ============================================================
-- afrorama: why isn't my CV score saving? (read-only check, part 2)
--
-- Counts every CV review the server has logged, split into signed-in
-- reviews and visitor reviews, with the latest of each. Changes nothing.
--
-- Run in the Supabase SQL Editor and send back what it shows.
-- ============================================================

select kind,
       user_id is not null as signed_in,
       count(*) as reviews,
       max(created_at) as latest
from public.cv_analyses
group by 1, 2
order by latest desc;
