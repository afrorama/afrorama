-- One-off fix: ReliefWeb jobs that were filed under Kenya because the
-- scraper didn't know their country. Safe to run more than once.
-- Run in Supabase: SQL Editor -> New query -> paste -> Run.

update listings set country = v.iso
from (values
  ('Central African Republic','CF'), ('Burundi','BI'), ('Madagascar','MG'),
  ('Benin','BJ'), ('Egypt','EG'), ('Libya','LY'), ('Sierra Leone','SL'),
  ('Tunisia','TN'), ('Gabon','GA'), ('Liberia','LR'), ('Congo','CG'),
  ('Gambia','GM'), ('Algeria','DZ'), ('Angola','AO'),
  ('United Republic of Tanzania','TZ'), ('Guinea-Bissau','GW'), ('Togo','TG'),
  ('Lesotho','LS'), ('Cabo Verde','CV'), ('Mauritania','MR'), ('Comoros','KM'),
  ('Morocco','MA'), ('Djibouti','DJ'), ('Guinea','GN'), ('Mauritius','MU'),
  ('Eritrea','ER'), ('Eswatini','SZ'), ('Equatorial Guinea','GQ'),
  ('Sao Tome and Principe','ST')
) as v(name, iso)
where listings.source = 'ReliefWeb'
  and listings.country = 'KE'
  and listings.location = v.name;

-- Show "Tanzania" rather than ReliefWeb's long name
update listings set location = 'Tanzania'
where source = 'ReliefWeb' and location = 'United Republic of Tanzania';
