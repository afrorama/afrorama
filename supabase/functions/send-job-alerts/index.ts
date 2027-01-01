/**
 * Afrorama — send-job-alerts Edge Function
 *
 * Runs daily via pg_cron. For each active subscriber, checks whether it's time
 * to send (daily = every day, weekly = Mondays), fetches matching new
 * listings, and sends a digest email via Resend.
 *
 * Deploy: supabase functions deploy send-job-alerts
 *
 * Schedule (run daily at 8am UTC):
 *   SELECT cron.schedule('send-job-alerts', '0 8 * * *',
 *     $$SELECT net.http_post(
 *       url := 'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/send-job-alerts',
 *       headers := '{"Authorization":"Bearer SERVICE_ROLE_KEY","Content-Type":"application/json"}'::jsonb,
 *       body := '{}'::jsonb,
 *       timeout_milliseconds := 60000
 *     )$$);
 *
 * Requires tables (run once in SQL Editor):
 *   See companion SQL in the project root: sql/job-alerts.sql
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
const FROM_EMAIL     = ['hello', 'afrorama.org'].join('@');
const SITE_URL       = 'https://www.afrorama.org';

const REGION_COUNTRY_IDS: Record<string, string[]> = {
  'East Africa':    ['BI','KM','DJ','ER','ET','KE','MG','MW','MU','MZ','RW','SO','SS','TZ','UG'],
  'West Africa':    ['BJ','BF','CV','CI','GM','GH','GN','GW','LR','ML','MR','NE','NG','SN','SL','TG'],
  'North Africa':   ['DZ','EG','LY','MA','SD','TN'],
  'Central Africa': ['AO','CM','CF','TD','CG','CD','GQ','GA','ST'],
  'Southern Africa':['BW','LS','MW','MZ','NA','ZA','SZ','ZM','ZW'],
};

const TYPE_LABELS: Record<string, string> = {
  jobs:        'Job',
  internship:  'Internship / Volunteering',
  consultancy: 'Consultancy',
  capacity:    'Capacity Building',
};

// Same rule as is_africa_role() in the database and isAfricaRole() in api/_shared.js
const AFRICA_ISO = new Set('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH ZZ'.split(' '));
const AFRICA_WORDS = /remote|africa|afrique|algeria|angola|benin|botswana|burkina|burundi|cabo verde|cape verde|cameroon|chad|comoros|congo|kinshasa|ivoire|ivory coast|djibouti|egypt|guinea|eritrea|eswatini|swaziland|ethiopia|gabon|gambia|ghana|kenya|lesotho|liberia|libya|madagascar|malawi|mali|mauritania|mauritius|morocco|mozambique|namibia|niger|nigeria|rwanda|sao tome|senegal|seychelles|sierra leone|somalia|sudan|tanzania|togo|tunisia|uganda|zambia|zimbabwe|sahel|horn of africa/i;
const AFRICA_TITLE = /\bafric|\bafriq|\bsahel\b/i;
function isAfricaRole(l: { country: string | null; location: string | null; title?: string | null }): boolean {
  const c = String(l.country || '').toUpperCase();
  return !c || AFRICA_ISO.has(c) || AFRICA_WORDS.test(l.location || '') || AFRICA_TITLE.test(l.title || '');
}

const slug = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const jobUrl = (l: Listing) =>
  `${SITE_URL}/jobs/${encodeURIComponent(l.id)}/${slug(l.title + ' ' + l.organisation)}?utm_source=afrorama&utm_medium=email&utm_campaign=job-alerts`;
const prettyDate = (d: string) => new Date(d.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

interface Subscriber {
  id: string;
  email: string;
  name: string | null;
  countries: string[];
  regions: string[];
  sectors: string[];
  types: string[];
  frequency: 'daily' | 'weekly';
  unsubscribe_token: string;
  last_sent_at: string | null;
}

interface Listing {
  id: string;
  title: string;
  organisation: string;
  type: string;
  country: string;
  sector: string;
  location: string | null;
  deadline: string | null;
  created_at: string;
  apply_url: string | null;
  paid_listing: boolean;
}

function shouldSendToday(sub: Subscriber): boolean {
  if (!sub.last_sent_at) return sub.frequency === 'daily' || new Date().getUTCDay() === 1;
  const elapsed = Date.now() - new Date(sub.last_sent_at).getTime();
  if (sub.frequency === 'daily') return elapsed >= 20 * 3600 * 1000;
  // Weekly alerts go out on Mondays, as the sign-up page says
  return new Date().getUTCDay() === 1 && elapsed >= 6 * 24 * 3600 * 1000;
}

function getListingCutoff(sub: Subscriber): Date {
  if (!sub.last_sent_at) {
    const days = sub.frequency === 'daily' ? 1 : 7;
    return new Date(Date.now() - days * 24 * 3600 * 1000);
  }
  return new Date(sub.last_sent_at);
}

function matchesSubscriber(listing: Listing, sub: Subscriber): boolean {
  // Expand regions → country IDs
  const allowed = new Set<string>(sub.countries ?? []);
  for (const r of sub.regions ?? []) {
    for (const c of REGION_COUNTRY_IDS[r] ?? []) allowed.add(c);
  }
  if (allowed.size > 0 && !allowed.has(listing.country)) return false;
  if ((sub.sectors ?? []).length > 0 && !sub.sectors.includes(listing.sector)) return false;
  if ((sub.types   ?? []).length > 0 && !sub.types.includes(listing.type))     return false;
  return true;
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmail(sub: Subscriber, listings: Listing[]): { subject: string; html: string; unsubUrl: string } {
  const firstName = sub.name ? sub.name.trim().split(/\s+/)[0] : null;
  const greeting  = firstName ? `Hi ${esc(firstName)},` : 'Hi,';
  const freq      = sub.frequency === 'daily' ? 'daily' : 'weekly';
  const unsubUrl  = `${SITE_URL}/job-alerts?unsubscribe=${sub.unsubscribe_token}`;
  const total     = listings.length;
  const preview   = listings.slice(0, 20); // featured listings are pinned first, so they always make the cut
  const hasMore   = total > 20;
  const subject   = `${total} opportunit${total === 1 ? 'y' : 'ies'} matching your alerts`;

  const listRows = preview.map(l => {
    const typeLabel = TYPE_LABELS[l.type] || l.type;
    const where     = l.location ? ` &middot; ${esc(l.location)}` : '';
    const deadline  = l.deadline ? ` &middot; Closes ${esc(prettyDate(l.deadline))}` : '';
    const featured  = l.paid_listing
      ? `<span style="display:inline-block;background:#FFE400;color:#1C1D1C;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;margin-right:6px;vertical-align:middle;">Featured</span>`
      : '';
    return `
    <tr><td style="padding:14px 0;border-bottom:1px solid #EEECE6;">
      <a href="${esc(jobUrl(l))}" style="font-size:15px;font-weight:700;color:#1C1D1C;text-decoration:none;display:block;margin-bottom:4px;line-height:1.35;">${featured}${esc(l.title)}</a>
      <div style="font-size:13px;color:#55534E;line-height:1.5;">${esc(l.organisation)}${where} &middot; ${esc(typeLabel)}${deadline}</div>
    </td></tr>`;
  }).join('');

  const moreRow = hasMore ? `
    <tr><td style="padding:16px 0 4px;">
      <a href="${SITE_URL}/opportunities" style="font-size:14px;font-weight:700;color:#1C1D1C;">See ${total - 20} more matching roles on afrorama</a>
    </td></tr>` : '';

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#FAFAF7;font-family:Inter,-apple-system,Arial,sans-serif;color:#1C1D1C;">
<div style="max-width:560px;margin:0 auto;padding:32px 16px;">
  <p style="font-weight:800;font-size:20px;margin:0 0 20px;letter-spacing:-.03em;"><img src="${SITE_URL}/assets/logo-mark-96.png" width="28" height="28" alt="" style="vertical-align:-6px;margin-right:8px;border:0;">afrorama <span style="font-size:12px;font-weight:600;color:#55534E;">${freq} job alerts</span></p>
  <div style="background:#fff;border:1px solid #E6E4DD;border-radius:16px;padding:26px 26px 20px;">
    <p style="margin:0 0 6px;font-size:16px;font-weight:700;">${greeting}</p>
    <p style="margin:0 0 18px;font-size:15px;color:#55534E;line-height:1.6;">
      ${hasMore
        ? `<strong style="color:#1C1D1C;">${total} roles</strong> match your alerts. Here are the first 20.`
        : `<strong style="color:#1C1D1C;">${total} role${total === 1 ? '' : 's'}</strong> match${total === 1 ? 'es' : ''} your alerts.`}
    </p>
    <table role="presentation" style="width:100%;border-collapse:collapse;">${listRows}${moreRow}</table>
    <div style="margin:24px 0 8px;text-align:center;">
      <a href="${SITE_URL}/opportunities" style="display:inline-block;background:#FFE400;color:#1C1D1C;font-weight:700;font-size:15px;padding:13px 28px;border-radius:999px;text-decoration:none;">Browse all opportunities</a>
    </div>
  </div>
  <div style="background:#FFF8C2;border-radius:16px;padding:18px 22px;margin-top:14px;">
    <p style="font-size:14px;font-weight:700;margin:0 0 4px;">Applying for one of these?</p>
    <p style="font-size:13px;color:#3A3935;line-height:1.55;margin:0;">Get free feedback on your CV for a specific role with our <a href="${SITE_URL}/cv-analyser" style="color:#1C1D1C;font-weight:700;">free CV review</a>.</p>
  </div>
  <p style="font-size:12px;color:#55534E;line-height:1.7;text-align:center;margin:20px 0 0;">
    You asked for ${freq} job alerts from <a href="${SITE_URL}" style="color:#55534E;">afrorama</a>.
    <a href="${SITE_URL}/job-alerts" style="color:#55534E;">Change your alerts</a> &middot;
    <a href="${unsubUrl}" style="color:#55534E;">Unsubscribe</a>
  </p>
</div></body></html>`;

  return { subject, html, unsubUrl };
}

async function sendEmail(to: string, subject: string, html: string, unsubUrl: string): Promise<boolean> {
  if (!RESEND_API_KEY) {
    console.log(`[send-job-alerts] RESEND_API_KEY not set — would send to: ${to}`);
    return true;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method:  'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body:    JSON.stringify({ from: `afrorama <${FROM_EMAIL}>`, to, subject, html, headers: { 'List-Unsubscribe': `<${unsubUrl}>` } }),
  });
  if (!res.ok) {
    console.error('[send-job-alerts] Resend error:', await res.text());
    return false;
  }
  return true;
}

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  console.log('[send-job-alerts] Starting...');

  // Fetch listings from the last 8 days (covers both daily and weekly subscribers)
  const globalCutoff = new Date(Date.now() - 8 * 24 * 3600 * 1000);
  const { data: allListings, error: listErr } = await supabase
    .from('listings')
    .select('id, title, organisation, type, country, sector, location, deadline, created_at, apply_url, paid_listing')
    .gte('created_at', globalCutoff.toISOString())
    .or(`deadline.gte.${new Date().toISOString().slice(0, 10)},deadline.is.null`)
    .or('paid_listing.eq.false,payment_confirmed.eq.true')
    .order('created_at', { ascending: false });

  if (listErr) {
    console.error('[send-job-alerts] Listings error:', listErr.message);
    return Response.json({ error: listErr.message }, { status: 500 });
  }

  // Featured (paid) listings must appear in every relevant subscriber's alert
  // for as long as they're live — not just the one send when they were new —
  // so this is fetched independent of the 8-day recency cutoff above.
  const today = new Date().toISOString().split('T')[0];
  const { data: featuredListings, error: featErr } = await supabase
    .from('listings')
    .select('id, title, organisation, type, country, sector, location, deadline, created_at, apply_url, paid_listing')
    .eq('paid_listing', true)
    .eq('payment_confirmed', true)
    .or(`deadline.gte.${today},deadline.is.null`);

  if (featErr) {
    console.error('[send-job-alerts] Featured listings error:', featErr.message);
    return Response.json({ error: featErr.message }, { status: 500 });
  }

  const { data: subscribers, error: subErr } = await supabase
    .from('job_alert_subscriptions')
    .select('*')
    .eq('active', true)
    .eq('confirmed', true);   // only people who confirmed their email

  if (subErr) {
    console.error('[send-job-alerts] Subscribers error:', subErr.message);
    return Response.json({ error: subErr.message }, { status: 500 });
  }

  let sent = 0, skipped = 0, errors = 0;

  for (const sub of (subscribers as Subscriber[]) ?? []) {
    if (!shouldSendToday(sub)) { skipped++; continue; }

    const cutoff  = getListingCutoff(sub);
    const freshMatches = ((allListings as Listing[]) ?? []).filter(l => {
      if (new Date(l.created_at) <= cutoff) return false;
      if (!isAfricaRole(l)) return false;
      return matchesSubscriber(l, sub);
    });
    const featuredMatches = ((featuredListings as Listing[]) ?? []).filter(l => isAfricaRole(l) && matchesSubscriber(l, sub));

    // Featured listings are pinned first (and re-included every send even if
    // not "new"); de-dup in case one is both featured and freshly posted.
    const seenIds = new Set<string>();
    const matching: Listing[] = [];
    for (const l of featuredMatches) { if (!seenIds.has(l.id)) { seenIds.add(l.id); matching.push(l); } }
    for (const l of freshMatches)    { if (!seenIds.has(l.id)) { seenIds.add(l.id); matching.push(l); } }

    if (matching.length === 0) { skipped++; continue; }

    const { subject, html, unsubUrl } = buildEmail(sub, matching);
    const ok = await sendEmail(sub.email, subject, html, unsubUrl);

    if (ok) {
      await supabase
        .from('job_alert_subscriptions')
        .update({ last_sent_at: new Date().toISOString() })
        .eq('id', sub.id);
      sent++;
    } else {
      errors++;
    }
  }

  console.log(`[send-job-alerts] sent=${sent} skipped=${skipped} errors=${errors}`);
  return Response.json({ sent, skipped, errors });
});
