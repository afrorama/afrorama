-- afrorama: sponsored spots
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run again: it only creates what is missing.
--
-- What it sets up:
--   sponsors        one row per booking (who, what the card says, which dates)
--   sponsor_stats   views and clicks per sponsor per day, for the monthly report
--   get_live_sponsor()  the only way the public site can read a sponsor:
--                       it returns today's live booking and nothing else
--   count_sponsor()     adds one view or one click
--   a public storage folder for sponsor logos
-- Sponsors are added and edited only through the admin page, which goes
-- through the admin-sponsors Edge Function (password checked on the server).

create table if not exists public.sponsors (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 40),
  logo_url      text,
  headline      text not null check (char_length(headline) between 1 and 60),
  body          text not null check (char_length(body) between 1 and 140),
  button_label  text not null check (char_length(button_label) between 1 and 20),
  link          text not null check (link ~ '^https://'),
  starts_on     date not null,
  ends_on       date not null,
  paused        boolean not null default false,
  newsletter    boolean not null default false,
  price_usd     numeric,
  notes         text,
  created_at    timestamptz not null default now(),
  constraint sponsors_dates check (ends_on >= starts_on)
);

create table if not exists public.sponsor_stats (
  sponsor_id  uuid not null references public.sponsors(id) on delete cascade,
  day         date not null default current_date,
  views       integer not null default 0,
  clicks      integer not null default 0,
  primary key (sponsor_id, day)
);

-- No direct public access to either table
alter table public.sponsors      enable row level security;
alter table public.sponsor_stats enable row level security;

-- Today's live sponsor (not paused, today between its start and end dates)
create or replace function public.get_live_sponsor()
returns table (id uuid, name text, logo_url text, headline text, body text, button_label text, link text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.logo_url, s.headline, s.body, s.button_label, s.link
  from public.sponsors s
  where not s.paused
    and s.starts_on <= current_date
    and s.ends_on   >= current_date
  order by s.starts_on desc, s.created_at desc
  limit 1;
$$;

-- One view or one click, added to today's count
create or replace function public.count_sponsor(p_id uuid, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('view', 'click') then return; end if;
  if not exists (select 1 from public.sponsors where id = p_id) then return; end if;
  insert into public.sponsor_stats (sponsor_id, day, views, clicks)
  values (p_id, current_date, (p_kind = 'view')::int, (p_kind = 'click')::int)
  on conflict (sponsor_id, day) do update
    set views  = public.sponsor_stats.views  + excluded.views,
        clicks = public.sponsor_stats.clicks + excluded.clicks;
end;
$$;

revoke all on function public.get_live_sponsor()          from public;
revoke all on function public.count_sponsor(uuid, text)   from public;
grant execute on function public.get_live_sponsor()        to anon, authenticated;
grant execute on function public.count_sponsor(uuid, text) to anon, authenticated;

-- Public folder for sponsor logos (anyone can view; only the admin function uploads)
insert into storage.buckets (id, name, public)
values ('sponsor-logos', 'sponsor-logos', true)
on conflict (id) do nothing;

-- Check: should show both tables with 0 rows the first time
select 'sponsors' as table_name, count(*) from public.sponsors
union all
select 'sponsor_stats', count(*) from public.sponsor_stats;
