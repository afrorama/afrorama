/**
 * afrorama: submit-sponsor Edge Function (public, used by advertise.html)
 *
 * POST JSON
 *   { action: 'logo', name, type, data }   upload a logo (base64), returns its address
 *   { action: 'submit', sponsor }          save a booking as awaiting_payment, returns its id
 *
 * The booking only becomes pending_review once Stripe confirms payment
 * (stripe-webhook, type sponsor_month), and only shows on the site after
 * you approve it on admin-sponsors.html. A booking lasts one month from
 * the chosen start date.
 *
 * Deploy: supabase functions deploy submit-sponsor --no-verify-jwt
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { validateCard, uploadLogo, clean, isEmail, type SponsorIn } from '../_shared/sponsor.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

/** One month from the start date, ending the day before (1 Feb > 28 Feb). */
export function monthEnd(start: string): string {
  const d = new Date(start + 'T00:00:00Z');
  const e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate() - 1));
  return e.toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }

  try {
    if (body.action === 'logo') {
      const r = await uploadLogo(supabase, String(body.name || ''), String(body.type || ''), String(body.data || ''));
      return reply(r, r.error ? 422 : 200);
    }

    if (body.action === 'submit') {
      const s = (body.sponsor || {}) as SponsorIn;
      const email = clean(s.contact_email).toLowerCase();
      const start = clean(s.starts_on);
      const today = new Date().toISOString().slice(0, 10);
      const errors: string[] = [];
      if (!isEmail(email)) errors.push('Please give an email address we can reach you on.');
      if (/^\d{4}-\d{2}-\d{2}$/.test(start) && start < today) errors.push('The start date is in the past.');
      if (s.logo_url && !String(s.logo_url).includes('/storage/v1/object/public/sponsor-logos/')) errors.push('Please upload the logo again.');
      const { row, errors: cardErrors } = validateCard({ ...s, ends_on: /^\d{4}-\d{2}-\d{2}$/.test(start) ? monthEnd(start) : '' });
      errors.push(...cardErrors);
      if (!row || errors.length) return reply({ errors }, 422);

      // Light protection against someone filling the table: 5 unpaid bookings per email per day
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count } = await supabase.from('sponsors').select('id', { count: 'exact', head: true })
        .eq('contact_email', email).eq('status', 'awaiting_payment').gte('created_at', since);
      if ((count || 0) >= 5) return reply({ errors: ['Too many unpaid bookings today. Please finish the payment for one of them, or write to us.'] }, 429);

      const { data, error } = await supabase.from('sponsors').insert({
        ...row, contact_email: email, status: 'awaiting_payment', paid: false, from_public: true,
        newsletter: true, notes: 'Booked on /advertise',
      }).select('id, starts_on, ends_on').single();
      if (error) return reply({ errors: [error.message] }, 400);
      return reply({ id: data.id, starts_on: data.starts_on, ends_on: data.ends_on });
    }

    return reply({ error: 'Unknown action' }, 400);
  } catch (e) {
    return reply({ error: (e as Error).message || 'Something went wrong' }, 500);
  }
});
