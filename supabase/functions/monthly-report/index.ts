/**
 * Afrorama — monthly-report Edge Function
 *
 * Runs on the 1st of each month. Emails hello@afrorama.org a summary of
 * the previous calendar month: new listings posted, paid listings +
 * revenue, apply-click growth, sponsored cards (views, clicks, revenue)
 * and free posts from small NGOs.
 *
 * "Views" is intentionally not included — it is not tracked anywhere
 * server-side (only a stale localStorage field in an old admin page), so
 * reporting it would mean inventing a number. apply_clicks is a running
 * counter with no per-event timestamp, so click growth is measured by
 * diffing against the previous month's snapshot in analytics_snapshots.
 *
 * Deploy: supabase functions deploy monthly-report
 *
 * Schedule (1st of each month, 9am UTC — covers the month that just ended):
 *   SELECT cron.schedule('monthly-report', '0 9 1 * *',
 *     $$SELECT net.http_post(
 *       url := 'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/monthly-report',
 *       headers := '{"Authorization":"Bearer SERVICE_ROLE_KEY","Content-Type":"application/json"}'::jsonb,
 *       body := '{}'::jsonb,
 *       timeout_milliseconds := 30000
 *     )$$);
 *
 * Requires one table (run once in SQL Editor):
 *   CREATE TABLE IF NOT EXISTS public.analytics_snapshots (
 *     id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
 *     captured_at TIMESTAMPTZ DEFAULT NOW(),
 *     total_apply_clicks BIGINT NOT NULL
 *   );
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const RESEND_API_KEY  = Deno.env.get('RESEND_API_KEY') || '';
const FROM_EMAIL       = 'hello@afrorama.org';
const TO_EMAIL         = 'hello@afrorama.org';
const SITE_URL         = 'https://www.afrorama.org';
const JOB_LISTING_PRICE = 29;

function buildCsv(listings: { id: string; title: string; organisation: string; type: string; country: string; location: string; deadline: string; paid_listing: boolean; payment_confirmed: boolean; apply_clicks: number; created_at: string }[]): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Title','Organisation','Type','Country','Location','Deadline','Paid','Revenue Confirmed','Free (small NGO)','Apply Clicks','Posted'];
  const rows = listings.map(l => [
    esc(l.title), esc(l.organisation), esc(l.type), esc(l.country), esc(l.location),
    esc(l.deadline), esc(l.paid_listing ? 'Yes' : 'No'), esc(l.payment_confirmed ? 'Yes' : 'No'), esc(String(l.id).startsWith('free-') ? 'Yes' : 'No'),
    esc(l.apply_clicks), esc(l.created_at?.slice(0, 10)),
  ]);
  return [header.join(','), ...rows.map(r => r.join(','))].join('\n');
}

async function sendEmail(subject: string, html: string, csvContent: string, csvFilename: string) {
  if (!RESEND_API_KEY) {
    console.log(`[monthly-report] RESEND_API_KEY not set — would send: ${subject}`);
    return true;
  }
  const csvBase64 = btoa(unescape(encodeURIComponent(csvContent)));
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `afrorama <${FROM_EMAIL}>`, to: TO_EMAIL, subject, html,
      attachments: [{ filename: csvFilename, content: csvBase64 }],
    }),
  });
  if (!res.ok) {
    console.error('[monthly-report] Email send failed:', await res.text());
    return false;
  }
  return true;
}

type SponsorLine = { name: string; views: number; clicks: number };
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function monthLabel(d: Date): string {
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function emailHTML(opts: {
  label: string; newListings: number; paidListings: number; revenue: number;
  clickGrowth: number | null; topListings: { title: string; organisation: string; apply_clicks: number }[];
  sponsors: SponsorLine[]; sponsorRevenue: number; sponsorsBooked: number; sponsorsWaiting: number;
  free: { received: number; approved: number; rejected: number; waiting: number };
}): string {
  const { label, newListings, paidListings, revenue, clickGrowth, topListings, sponsors, sponsorRevenue, sponsorsBooked, sponsorsWaiting, free } = opts;
  const td = 'padding:8px 6px;font-size:.88rem;color:#1a1a1a;border-bottom:1px solid #eee;';
  const sponsorRows = sponsors.length
    ? sponsors.map(sp => `<tr><td style="${td}">${esc(sp.name)}</td><td style="${td}text-align:right;">${sp.views}</td><td style="${td}text-align:right;">${sp.clicks}</td><td style="${td}text-align:right;font-weight:700;">${sp.views ? (sp.clicks / sp.views * 100).toFixed(1) + '%' : '-'}</td></tr>`).join('')
    : `<tr><td colspan="4" style="${td}color:#888;">No sponsored card ran this month.</td></tr>`;
  const topRows = topListings.length
    ? topListings.map((l, i) => `
      <tr>
        <td style="padding:8px 0;color:#1a1a1a;font-size:.9rem;">${i + 1}. ${esc(l.title)}, <span style="color:#888;">${esc(l.organisation)}</span></td>
        <td style="padding:8px 0;text-align:right;color:#1a1a1a;font-size:.9rem;font-weight:700;">${l.apply_clicks} clicks</td>
      </tr>`).join('')
    : `<tr><td colspan="2" style="padding:8px 0;color:#888;font-size:.9rem;">No listings posted this month.</td></tr>`;

  return `
<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="font-family:Inter,Arial,sans-serif;background:#F6F5F2;padding:40px 20px;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:2.5px solid #1a1a1a;border-radius:16px;padding:36px;">
    <p style="font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;color:#888;margin:0 0 6px;">Monthly report</p>
    <h1 style="font-size:1.4rem;margin:0 0 18px;color:#1a1a1a;">afrorama: ${label}</h1>

    <div style="display:flex;gap:16px;margin:24px 0;">
      <div style="flex:1;background:#F6F5F2;border-radius:10px;padding:16px;text-align:center;">
        <div style="font-size:1.6rem;font-weight:800;color:#1a1a1a;">${newListings}</div>
        <div style="font-size:.74rem;color:#888;">New listings</div>
      </div>
      <div style="flex:1;background:#F6F5F2;border-radius:10px;padding:16px;text-align:center;">
        <div style="font-size:1.6rem;font-weight:800;color:#1a1a1a;">${paidListings}</div>
        <div style="font-size:.74rem;color:#888;">Paid listings</div>
      </div>
      <div style="flex:1;background:#F6F5F2;border-radius:10px;padding:16px;text-align:center;">
        <div style="font-size:1.6rem;font-weight:800;color:#1a1a1a;">$${revenue}</div>
        <div style="font-size:.74rem;color:#888;">Job post revenue</div>
      </div>
    </div>

    <p style="color:#333;line-height:1.6;font-size:.95rem;">
      ${clickGrowth === null
        ? 'This is the first report: apply-click growth will be tracked from next month.'
        : `Apply clicks across the platform grew by <strong>${clickGrowth}</strong> this month.`}
    </p>

    <h2 style="font-size:1rem;color:#1a1a1a;margin:24px 0 8px;">Top listings posted this month</h2>
    <table style="width:100%;border-collapse:collapse;">${topRows}</table>

    <h2 style="font-size:1rem;color:#1a1a1a;margin:28px 0 4px;">Sponsored cards</h2>
    <p style="color:#555;font-size:.85rem;margin:0 0 8px;">A view is one visitor seeing the card on screen; a click is one press of its button.</p>
    <table style="width:100%;border-collapse:collapse;">
      <tr><th style="${td}text-align:left;color:#888;font-weight:600;">Sponsor</th><th style="${td}text-align:right;color:#888;font-weight:600;">Views</th><th style="${td}text-align:right;color:#888;font-weight:600;">Clicks</th><th style="${td}text-align:right;color:#888;font-weight:600;">Click rate</th></tr>
      ${sponsorRows}
    </table>
    <p style="color:#333;font-size:.9rem;line-height:1.6;margin:10px 0 0;">
      New bookings paid this month: <strong>${sponsorsBooked}</strong> ($${sponsorRevenue}).
      ${sponsorsWaiting ? `<strong>${sponsorsWaiting}</strong> waiting for your approval: <a href="${SITE_URL}/admin-sponsors">review them</a>.` : 'None waiting for approval.'}
    </p>

    <h2 style="font-size:1rem;color:#1a1a1a;margin:28px 0 8px;">Free posts from small NGOs</h2>
    <p style="color:#333;font-size:.9rem;line-height:1.6;margin:0;">
      Received: <strong>${free.received}</strong> &middot; approved: <strong>${free.approved}</strong> &middot; rejected: <strong>${free.rejected}</strong>.
      ${free.waiting ? `<strong>${free.waiting}</strong> waiting for you: <a href="${SITE_URL}/admin-free-posts">review them</a>.` : 'None waiting.'}
    </p>

    <p style="color:#333;font-size:.95rem;line-height:1.6;margin:24px 0 0;">Total revenue this month: <strong>$${revenue + sponsorRevenue}</strong></p>

    <div style="margin:28px 0;text-align:center;">
      <a href="${SITE_URL}/opportunities.html" style="display:inline-block;background:#FFE400;color:#1a1a1a;font-weight:800;padding:12px 28px;border-radius:100px;border:2px solid #1a1a1a;text-decoration:none;">View live board</a>
    </div>
  </div>
</body></html>`;
}

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  console.log('[monthly-report] Starting...');

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const label = monthLabel(lastMonthStart);

  const { data: monthListings, error: listErr } = await supabase
    .from('listings')
    .select('id, title, organisation, type, country, location, deadline, paid_listing, payment_confirmed, apply_clicks, created_at')
    .gte('created_at', lastMonthStart.toISOString())
    .lt('created_at', thisMonthStart.toISOString())
    .order('created_at', { ascending: true });

  if (listErr) {
    console.error('[monthly-report] Listings query failed:', listErr.message);
    return Response.json({ error: listErr.message }, { status: 500 });
  }

  const newListings  = monthListings?.length || 0;
  const paidListings = (monthListings || []).filter(l => l.paid_listing && l.payment_confirmed).length;
  const revenue       = paidListings * JOB_LISTING_PRICE;

  const topListings = [...(monthListings || [])]
    .sort((a, b) => (b.apply_clicks || 0) - (a.apply_clicks || 0))
    .slice(0, 5)
    .map(l => ({ title: l.title, organisation: l.organisation, apply_clicks: l.apply_clicks || 0 }));

  // Click growth = diff against the last snapshot's total.
  const { data: allListings, error: clicksErr } = await supabase
    .from('listings')
    .select('apply_clicks');
  if (clicksErr) {
    console.error('[monthly-report] Click totals query failed:', clicksErr.message);
    return Response.json({ error: clicksErr.message }, { status: 500 });
  }
  const totalApplyClicksNow = (allListings || []).reduce((sum, l) => sum + (l.apply_clicks || 0), 0);

  const { data: lastSnapshot } = await supabase
    .from('analytics_snapshots')
    .select('total_apply_clicks')
    .order('captured_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const clickGrowth = lastSnapshot ? totalApplyClicksNow - lastSnapshot.total_apply_clicks : null;

  await supabase.from('analytics_snapshots').insert({ total_apply_clicks: totalApplyClicksNow });

  // Sponsored cards: views and clicks per sponsor for last month's days
  const from = isoDay(lastMonthStart), to = isoDay(new Date(thisMonthStart.getTime() - 86400000));
  const { data: stats } = await supabase.from('sponsor_stats')
    .select('sponsor_id, views, clicks, sponsors(name)').gte('day', from).lte('day', to);
  const bySponsor = new Map<string, SponsorLine>();
  for (const r of (stats || []) as unknown as { sponsor_id: string; views: number; clicks: number; sponsors: { name: string } | { name: string }[] | null }[]) {
    const sp = Array.isArray(r.sponsors) ? r.sponsors[0] : r.sponsors;
    const line = bySponsor.get(r.sponsor_id) || { name: sp?.name || 'Unknown', views: 0, clicks: 0 };
    line.views += r.views || 0; line.clicks += r.clicks || 0;
    bySponsor.set(r.sponsor_id, line);
  }
  const sponsors = [...bySponsor.values()].sort((a, b) => b.views - a.views);

  const { data: booked } = await supabase.from('sponsors').select('price_usd')
    .eq('paid', true).gte('created_at', lastMonthStart.toISOString()).lt('created_at', thisMonthStart.toISOString());
  const sponsorsBooked = booked?.length || 0;
  const sponsorRevenue = (booked || []).reduce((sum, b) => sum + Number(b.price_usd || 0), 0);
  const { count: sponsorsWaiting } = await supabase.from('sponsors').select('id', { count: 'exact', head: true }).eq('status', 'pending_review');

  // Free posts from small NGOs
  const { data: freeReqs } = await supabase.from('free_listing_requests').select('status')
    .gte('created_at', lastMonthStart.toISOString()).lt('created_at', thisMonthStart.toISOString());
  const { count: freeWaiting } = await supabase.from('free_listing_requests').select('listing_id', { count: 'exact', head: true }).eq('status', 'pending');
  const free = {
    received: freeReqs?.length || 0,
    approved: (freeReqs || []).filter(r => r.status === 'approved').length,
    rejected: (freeReqs || []).filter(r => r.status === 'rejected').length,
    waiting: freeWaiting || 0,
  };

  const csvFilename = `afrorama-${lastMonthStart.toISOString().slice(0, 7)}.csv`;
  const csvContent  = buildCsv(monthListings || []);

  const ok = await sendEmail(
    `afrorama: ${label} report`,
    emailHTML({ label, newListings, paidListings, revenue, clickGrowth, topListings, sponsors, sponsorRevenue, sponsorsBooked, sponsorsWaiting: sponsorsWaiting || 0, free }),
    csvContent,
    csvFilename,
  );

  console.log(`[monthly-report] Done. Sent: ${ok}, newListings: ${newListings}, paidListings: ${paidListings}`);
  return Response.json({ sent: ok, newListings, paidListings, revenue, clickGrowth, sponsors: sponsors.length, sponsorRevenue, free });
});
