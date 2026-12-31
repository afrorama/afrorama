-- afrorama: self-serve ads and free posts for small NGOs
-- Run once in Supabase (SQL Editor > New query > paste > Run),
-- AFTER supabase/sponsors.sql. Safe to run again.
--
-- 1. Sponsors can now come from the public /advertise page.
--    A booking moves through: awaiting_payment > pending_review > approved (or rejected).
--    Only approved bookings ever show on the site. Ones you add in the admin page are approved straight away.
-- 2. Free posts for small NGOs: the listing is saved hidden, with the
--    organisation's answers in free_listing_requests, until you approve it.

alter table public.sponsors add column if not exists status text not null default 'approved';
alter table public.sponsors add column if not exists contact_email text;
alter table public.sponsors add column if not exists paid boolean not null default false;
alter table public.sponsors add column if not exists from_public boolean not null default false;
do $$ begin
  alter table public.sponsors add constraint sponsors_status
    check (status in ('awaiting_payment', 'pending_review', 'approved', 'rejected'));
exception when duplicate_object then null; end $$;

-- Only approved bookings show
create or replace function public.get_live_sponsor()
returns table (id uuid, name text, logo_url text, headline text, body text, button_label text, link text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.logo_url, s.headline, s.body, s.button_label, s.link
  from public.sponsors s
  where s.status = 'approved'
    and not s.paused
    and s.starts_on <= current_date
    and s.ends_on   >= current_date
  order by s.starts_on desc, s.created_at desc
  limit 1;
$$;
revoke all on function public.get_live_sponsor() from public;
grant execute on function public.get_live_sponsor() to anon, authenticated;

-- Free posts for small NGOs
create table if not exists public.free_listing_requests (
  listing_id   text primary key references public.listings(id) on delete cascade,
  org_country  text,
  org_size     text,
  org_budget   text,
  org_website  text,
  why          text,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);
alter table public.free_listing_requests enable row level security;

-- Check
select 'sponsors waiting for review' as what, count(*) from public.sponsors where status = 'pending_review'
union all
select 'free posts waiting for review', count(*) from public.free_listing_requests where status = 'pending';
