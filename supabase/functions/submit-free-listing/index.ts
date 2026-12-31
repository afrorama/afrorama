/**
 * afrorama: submit-free-listing Edge Function (public, used by post.html)
 *
 * A small local NGO posts a job for free. The listing is saved hidden
 * (paid_listing true, payment_confirmed false, like an unpaid post) with the
 * organisation's answers in free_listing_requests, and you get an email.
 * It goes live only when you approve it on admin-free-posts.html.
 *
 * Needs supabase/ads-and-free-posts.sql.
 * Deploy: supabase functions deploy submit-free-listing --no-verify-jwt
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendEmail, escHtml, clean, isEmail, AFRORAMA_INBOX, SITE } from '../_shared/sponsor.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const TYPES = new Set(['jobs', 'internship', 'consultancy', 'capacity']);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }
  const job = (b.job || {}) as Record<string, string>;
  const org = (b.org || {}) as Record<string, string>;

  const email = clean(b.contact_email).toLowerCase();
  const errors: string[] = [];
  const title = clean(job.title).slice(0, 200), organisation = clean(job.organisation).slice(0, 200);
  if (!title) errors.push('The job title is missing.');
  if (!organisation) errors.push('The organisation name is missing.');
  if (!isEmail(email)) errors.push('Please give a contact email.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean(job.deadline))) errors.push('The deadline is missing.');
  try { if (new URL(clean(job.apply_url)).protocol !== 'https:' && new URL(clean(job.apply_url)).protocol !== 'http:') throw 0; }
  catch { if (!isEmail(clean(job.apply_url))) errors.push('The application link must be a web address or an email.'); }
  if (!clean(org.country)) errors.push('Tell us which country the organisation is based in.');
  if (!clean(org.size)) errors.push('Tell us how many people work at the organisation.');
  if (!clean(org.budget)) errors.push("Tell us the organisation's yearly budget.");
  if (b.confirm !== true) errors.push('Please confirm the organisation is a small local non-profit.');
  if (errors.length) return reply({ errors }, 422);

  // Light protection: 3 free requests per email per week
  const week = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const { count } = await supabase.from('listings').select('id', { count: 'exact', head: true })
    .eq('contact_email', email).like('id', 'free-%').gte('created_at', week);
  if ((count || 0) >= 3) return reply({ errors: ['You have sent 3 free posts this week. Write to us if you need more.'] }, 429);

  const id = 'free-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('listings').insert({
    id, title, organisation,
    type: TYPES.has(job.type) ? job.type : 'jobs',
    sector: clean(job.sector).slice(0, 100), location: clean(job.location).slice(0, 200), country: clean(job.country).slice(0, 2),
    deadline: clean(job.deadline), salary: clean(job.salary).slice(0, 200) || 'Not specified',
    apply_url: clean(job.apply_url).slice(0, 1000),
    description: String(job.description || '').slice(0, 20000), requirements: String(job.requirements || '').slice(0, 20000),
    contact_email: email, posted: new Date().toISOString().slice(0, 10), source: 'Direct',
    // Hidden until approved. abandoned_notified stops the "you didn't pay" reminder.
    paid_listing: true, payment_confirmed: false, abandoned_notified: true, views: 0, apply_clicks: 0,
  });
  if (error) return reply({ errors: ['Could not save the post. Please try again.'] }, 400);

  await supabase.from('free_listing_requests').insert({
    listing_id: id, org_country: clean(org.country).slice(0, 100), org_size: clean(org.size).slice(0, 50),
    org_budget: clean(org.budget).slice(0, 50), org_website: clean(org.website).slice(0, 300), why: String(org.why || '').trim().slice(0, 1000),
  });

  await sendEmail(AFRORAMA_INBOX, `Free post to check: ${title} at ${organisation}`,
    `<p><strong>${escHtml(organisation)}</strong> asked to post <strong>${escHtml(title)}</strong> for free.</p>` +
    `<p>Based in: ${escHtml(org.country)}<br>Staff: ${escHtml(org.size)}<br>Yearly budget: ${escHtml(org.budget)}<br>Website: ${escHtml(org.website || 'none given')}<br>Note: ${escHtml(org.why || 'none')}</p>` +
    `<p>Contact: ${escHtml(email)}</p><p><a href="${SITE}/admin-free-posts">Approve or reject it</a>. It stays hidden until you approve.</p>`);
  await sendEmail(email, 'We have your free job post',
    `<p>Hello,</p><p>Thank you for posting <strong>${escHtml(title)}</strong> on afrorama. Free posts for small local organisations are checked by hand, usually within one working day. We'll email you as soon as it's live.</p><p>The afrorama team</p>`);

  return reply({ id });
});
