/**
 * afrorama: admin-sponsors Edge Function
 *
 * Behind admin-sponsors.html. Every request must carry the admin password
 * (x-admin-password), checked server-side in _shared/admin.ts.
 *
 * POST JSON { action, ... }
 *   list                      all sponsors, newest first, with view and click totals
 *   save    { sponsor }       add (no id) or update (with id) a sponsor
 *   delete  { id }            remove a sponsor and its numbers
 *   logo    { name, type, data }  upload a logo (base64), returns its public URL
 *   approve { id }            a booking from /advertise goes live on its start date
 *   reject  { id, reason }    a booking from /advertise is turned down (refund it in Stripe)
 *
 * Needs supabase/sponsors.sql to have been run first.
 * Deploy: supabase functions deploy admin-sponsors
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAdmin } from '../_shared/admin.ts';
import { validateCard, uploadLogo, sendEmail, escHtml, SITE, type SponsorIn } from '../_shared/sponsor.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-admin-password',
};

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

// The card checks are shared with the public /advertise page; the admin page adds a few private fields
function validate(s: SponsorIn): { row?: Record<string, unknown>; errors: string[] } {
  const { row, errors } = validateCard(s);
  const price = s.price_usd === '' || s.price_usd == null ? null : Number(s.price_usd);
  if (price !== null && !(Number.isFinite(price) && price >= 0)) errors.push('Price must be a number.');
  if (!row || errors.length) return { errors };
  return { errors, row: { ...row,
    paused: !!s.paused, newsletter: !!s.newsletter, price_usd: price,
    notes: s.notes ? String(s.notes).trim().slice(0, 1000) : null } };
}

function monthStart(offset = 0): string {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + offset, 1)).toISOString().slice(0, 10);
}

async function list() {
  const { data: sponsors, error } = await supabase.from('sponsors').select('*').order('starts_on', { ascending: false });
  if (error) throw error;
  const { data: stats, error: e2 } = await supabase.from('sponsor_stats').select('sponsor_id, day, views, clicks');
  if (e2) throw e2;
  const thisMonth = monthStart(0), lastMonth = monthStart(-1);
  const sum = (id: string, from?: string, to?: string) => (stats || [])
    .filter(r => r.sponsor_id === id && (!from || r.day >= from) && (!to || r.day < to))
    .reduce((a, r) => ({ views: a.views + r.views, clicks: a.clicks + r.clicks }), { views: 0, clicks: 0 });
  return (sponsors || []).map(s => ({
    ...s,
    stats: { all: sum(s.id), this_month: sum(s.id, thisMonth), last_month: sum(s.id, lastMonth, thisMonth) },
  }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  if (!(await isAdmin(req))) return reply({ error: 'Not signed in' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }

  try {
    switch (body.action) {
      case 'list':
        return reply({ sponsors: await list() });

      case 'save': {
        const s = (body.sponsor || {}) as SponsorIn;
        const { row, errors } = validate(s);
        if (!row) return reply({ errors }, 422);
        const q = s.id
          ? supabase.from('sponsors').update(row).eq('id', s.id).select().single()
          : supabase.from('sponsors').insert(row).select().single();
        const { data, error } = await q;
        if (error) return reply({ errors: [error.message] }, 400);
        // Warn (not block) when the dates overlap another live booking
        const { data: clash } = await supabase.from('sponsors').select('name')
          .neq('id', data.id).eq('paused', false)
          .lte('starts_on', row.ends_on as string).gte('ends_on', row.starts_on as string);
        return reply({ sponsor: data, overlaps: (clash || []).map(c => c.name) });
      }

      case 'delete': {
        const { error } = await supabase.from('sponsors').delete().eq('id', String(body.id || ''));
        if (error) return reply({ errors: [error.message] }, 400);
        return reply({ ok: true });
      }

      case 'logo': {
        const r = await uploadLogo(supabase, String(body.name || ''), String(body.type || ''), String(body.data || ''));
        return reply(r, r.error ? 422 : 200);
      }

      case 'approve':
      case 'reject': {
        const id = String(body.id || '');
        const { data: sp, error } = await supabase.from('sponsors')
          .update({ status: body.action === 'approve' ? 'approved' : 'rejected' }).eq('id', id).select().single();
        if (error || !sp) return reply({ errors: [error?.message || 'Booking not found.'] }, 400);
        if (sp.contact_email) {
          const when = new Date(sp.starts_on + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
          if (body.action === 'approve') {
            await sendEmail(sp.contact_email, 'Your sponsored card on afrorama is approved',
              `<p>Hello,</p><p>Thank you for booking a sponsored card on afrorama. We've checked it and it's approved: it will appear on the <a href="${SITE}/opportunities">job list</a> from ${escHtml(when)}.</p><p><strong>${escHtml(sp.headline)}</strong><br>${escHtml(sp.body)}</p><p>At the end of the month we'll send you how many people saw it and clicked.</p><p>The afrorama team</p>`);
          } else {
            const reason = String(body.reason || '').trim();
            await sendEmail(sp.contact_email, 'About your sponsored card on afrorama',
              `<p>Hello,</p><p>Thank you for wanting to sponsor afrorama. We're sorry, but we can't run this card${reason ? `: ${escHtml(reason)}` : ''}.</p><p>We'll refund your payment in full within a few days. If you'd like to change the card and try again, reply to this email.</p><p>The afrorama team</p>`);
          }
        }
        return reply({ sponsor: sp });
      }

      default:
        return reply({ error: 'Unknown action' }, 400);
    }
  } catch (e) {
    return reply({ error: (e as Error).message || 'Something went wrong' }, 500);
  }
});
