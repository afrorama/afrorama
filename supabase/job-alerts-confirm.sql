-- ============================================================
-- afrorama: job alerts need a confirmed email
--
-- Before: the browser wrote sign-ups straight into the table, so
-- anyone could sign up someone else's email address.
-- After: sign-ups go through the subscribe-alerts function, which
-- emails a "confirm your alerts" link. Alerts only go to confirmed
-- addresses.
--
-- People already on the list stay on it (they are marked confirmed).
-- Run once in the Supabase SQL Editor, then straight away deploy the
-- functions and push the website (the old sign-up stops working after this).
-- ============================================================

ALTER TABLE public.job_alert_subscriptions
  ADD COLUMN IF NOT EXISTS confirmed        boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS confirm_token    uuid        DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS confirm_sent_at  timestamptz,
  ADD COLUMN IF NOT EXISTS pending_prefs    jsonb,
  ADD COLUMN IF NOT EXISTS confirmed_at     timestamptz;

-- Everyone who signed up before today keeps getting alerts
UPDATE public.job_alert_subscriptions
SET confirmed = true, confirmed_at = coalesce(confirmed_at, created_at)
WHERE confirmed = false AND confirm_sent_at IS NULL;

-- The browser can no longer write to the table directly
DROP POLICY IF EXISTS "anyone_can_subscribe" ON public.job_alert_subscriptions;
REVOKE INSERT, UPDATE, DELETE ON public.job_alert_subscriptions FROM anon, authenticated;

-- Check: how many people are on the list
SELECT
  count(*) FILTER (WHERE active AND confirmed) AS getting_alerts,
  count(*) FILTER (WHERE NOT confirmed)        AS waiting_to_confirm,
  count(*) FILTER (WHERE NOT active)           AS unsubscribed
FROM public.job_alert_subscriptions;
