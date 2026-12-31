/**
 * afrorama: subscribe-alerts Edge Function (public, used by job-alerts.html
 * and the footer sign-up on every page)
 *
 *   { action: 'subscribe', email, types, regions, countries, sectors, frequency }
 *     Saves the choices and emails a "confirm your alerts" link.
 *     If the person is signed in with that same, verified email, the
 *     choices apply straight away (no email needed).
 *     The answer is the same whether or not the email is already on the
 *     list, so nobody can use this to check who has signed up.
 *
 *   { action: 'confirm', token }
 *     Called by job-alerts.html when someone clicks the link in the email.
 *
 * Needs supabase/job-alerts-confirm.sql.
 * Deploy: supabase functions deploy subscribe-alerts --no-verify-jwt
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendEmail, clean, isEmail, escHtml, SITE } from '../_shared/sponsor.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

const TYPES   = ['jobs', 'internship', 'consultancy', 'capacity'];
const REGIONS = ['East Africa', 'West Africa', 'Southern Africa', 'North Africa', 'Central Africa'];
const SECTORS = [
  'Agriculture & Food Security', 'Climate & Environment', 'Education', 'Finance & Economics',
  'Gender & Social Inclusion', 'Governance & Public Policy', 'Health', 'Human Rights',
  'Humanitarian Response', 'Infrastructure & Urban Development', 'Innovation & Technology',
  'Peacebuilding', 'Private Sector Development', 'Youth & Employment',
];
const COUNTRIES = 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'.split(' ');
const COOLDOWN_MS = 10 * 60 * 1000;          // at most one confirm email per address every 10 minutes
const TOKEN_DAYS  = 7;                       // confirm links work for 7 days

/** Keeps only known values. All of them (or none) means "everything", stored as []. */
function pick(input: unknown, allowed: string[]): string[] {
  const list = Array.isArray(input) ? input.map(clean).filter(v => allowed.includes(v)) : [];
  const unique = [...new Set(list)];
  return unique.length === allowed.length ? [] : unique;
}

function confirmEmail(link: string) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#FAFAF7;font-family:Inter,Arial,sans-serif;color:#1C1D1C;">
<div style="max-width:520px;margin:0 auto;padding:32px 20px;">
  <p style="font-weight:800;font-size:20px;margin:0 0 24px;">afrorama</p>
  <div style="background:#fff;border:1px solid #E6E4DD;border-radius:16px;padding:28px;">
    <h1 style="font-size:22px;line-height:1.25;margin:0 0 12px;">Confirm your job alerts</h1>
    <p style="font-size:15px;line-height:1.6;margin:0 0 24px;">Someone, hopefully you, asked for afrorama job alerts at this address. Press the button to start getting them.</p>
    <a href="${escHtml(link)}" style="display:inline-block;background:#FFE400;color:#1C1D1C;font-weight:700;font-size:15px;padding:13px 26px;border-radius:999px;text-decoration:none;">Confirm my alerts</a>
    <p style="font-size:13px;line-height:1.6;color:#55534E;margin:24px 0 0;">The link works for ${TOKEN_DAYS} days. If you didn't ask for this, ignore this email and you won't hear from us.</p>
  </div>
</div></body></html>`;
}

/** The signed-in user's verified email, if the request carries their session. */
async function verifiedEmail(req: Request): Promise<string | null> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token || token.startsWith('sb_')) return null;   // the public key, not a user session
  const { data } = await supabase.auth.getUser(token);
  const u = data?.user;
  return u?.email && u.email_confirmed_at ? u.email.toLowerCase() : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }

  /* ---------- confirm ---------- */
  if (b.action === 'confirm') {
    const token = clean(b.token);
    if (!/^[0-9a-f-]{36}$/i.test(token)) return reply({ error: 'This link is not valid.' }, 400);
    const { data: row } = await supabase.from('job_alert_subscriptions')
      .select('id, pending_prefs, confirm_sent_at, frequency').eq('confirm_token', token).maybeSingle();
    const fresh = row?.confirm_sent_at && Date.now() - new Date(row.confirm_sent_at).getTime() < TOKEN_DAYS * 864e5;
    if (!row || !fresh) return reply({ error: 'This link has expired or was already used. Sign up again and we will send a new one.' }, 410);

    const prefs = (row.pending_prefs || {}) as Record<string, unknown>;
    const update: Record<string, unknown> = {
      confirmed: true, active: true, confirmed_at: new Date().toISOString(),
      confirm_token: crypto.randomUUID(), pending_prefs: null,
    };
    for (const k of ['types', 'regions', 'countries', 'sectors', 'frequency']) if (k in prefs) update[k] = prefs[k];
    const { error } = await supabase.from('job_alert_subscriptions').update(update).eq('id', row.id);
    if (error) { console.error('[subscribe-alerts] confirm', error.message); return reply({ error: 'Something went wrong. Please try again.' }, 500); }
    return reply({ ok: true, frequency: update.frequency || row.frequency });
  }

  /* ---------- subscribe ---------- */
  if (b.action !== 'subscribe') return reply({ error: 'Unknown action' }, 400);
  if (clean(b.website)) return reply({ ok: true, status: 'check_email' });   // hidden field only bots fill in

  const email = clean(b.email).toLowerCase().slice(0, 200);
  if (!isEmail(email)) return reply({ error: 'Please enter a valid email address.' }, 422);

  const prefs = {
    types:     pick(b.types, TYPES),
    regions:   pick(b.regions, REGIONS),
    countries: Array.isArray(b.countries) ? [...new Set(b.countries.map(c => clean(c).toUpperCase()).filter(c => COUNTRIES.includes(c)))].slice(0, 20) : [],
    sectors:   pick(b.sectors, SECTORS),
    frequency: b.frequency === 'daily' ? 'daily' : 'weekly',
  };

  const { data: existing } = await supabase.from('job_alert_subscriptions')
    .select('id, confirm_sent_at').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();

  // Signed in with this same verified email: no need to confirm by email
  if ((await verifiedEmail(req)) === email) {
    const row = { ...prefs, email, confirmed: true, active: true, confirmed_at: new Date().toISOString(), pending_prefs: null };
    const { error } = existing
      ? await supabase.from('job_alert_subscriptions').update(row).eq('id', existing.id)
      : await supabase.from('job_alert_subscriptions').insert(row);
    if (error) { console.error('[subscribe-alerts] direct', error.message); return reply({ error: 'Something went wrong. Please try again.' }, 500); }
    return reply({ ok: true, status: 'subscribed' });
  }

  // Everyone else gets a confirm email (but not more than one every 10 minutes)
  if (existing?.confirm_sent_at && Date.now() - new Date(existing.confirm_sent_at).getTime() < COOLDOWN_MS) {
    // No second email, but keep their latest choices: the link already sent applies them
    await supabase.from('job_alert_subscriptions').update({ pending_prefs: prefs }).eq('id', existing.id);
    return reply({ ok: true, status: 'check_email' });
  }
  const token = crypto.randomUUID();
  const stamp = { confirm_token: token, confirm_sent_at: new Date().toISOString(), pending_prefs: prefs };
  const { error } = existing
    ? await supabase.from('job_alert_subscriptions').update(stamp).eq('id', existing.id)
    : await supabase.from('job_alert_subscriptions').insert({ email, ...prefs, ...stamp, confirmed: false, active: false });
  if (error) { console.error('[subscribe-alerts] save', error.message); return reply({ error: 'Something went wrong. Please try again.' }, 500); }

  await sendEmail(email, 'Confirm your afrorama job alerts', confirmEmail(`${SITE}/job-alerts?confirm=${token}`));
  return reply({ ok: true, status: 'check_email' });
});
