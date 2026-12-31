/**
 * afrorama: admin-free-listings Edge Function (behind admin-free-posts.html)
 *
 * Every request must carry the admin password (x-admin-password).
 * POST JSON
 *   { action: 'list' }               free posts, waiting ones first, with the job details
 *   { action: 'approve', id }        publish it (no "Featured" badge) and email the poster
 *   { action: 'reject', id, reason } keep it hidden and email the poster
 *
 * Deploy: supabase functions deploy admin-free-listings
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { formatDirectPost } from '../_shared/format-direct.ts';
import { isAdmin } from '../_shared/admin.ts';
import { sendEmail, escHtml, SITE } from '../_shared/sponsor.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-admin-password',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  if (!(await isAdmin(req))) return reply({ error: 'Not signed in' }, 401);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }

  try {
    if (b.action === 'list') {
      const { data: reqs, error } = await supabase.from('free_listing_requests').select('*').order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      const ids = (reqs || []).map(r => r.listing_id);
      const { data: jobs } = ids.length
        ? await supabase.from('listings').select('id, title, organisation, type, location, country, deadline, salary, apply_url, description, requirements, contact_email').in('id', ids)
        : { data: [] };
      const byId = new Map((jobs || []).map(j => [j.id, j]));
      const rows = (reqs || []).map(r => ({ ...r, job: byId.get(r.listing_id) || null }))
        .sort((a, z) => (a.status === 'pending' ? 0 : 1) - (z.status === 'pending' ? 0 : 1));
      return reply({ requests: rows });
    }

    // One-off tidy: live posts from post.html that went up as raw text
    if (b.action === 'format_existing') {
      const today = new Date().toISOString().slice(0, 10);
      const { data: jobs, error } = await supabase.from('listings').select('id, description')
        .or('id.like.post-*,id.like.free-*').eq('payment_confirmed', true)
        .or(`deadline.gte.${today},deadline.is.null`).limit(100);
      if (error) throw error;
      const raw = (jobs || []).filter(j => !String(j.description || '').trimStart().startsWith('•'));
      for (const j of raw) await formatDirectPost(supabase, j.id);
      return reply({ formatted: raw.length });
    }

    if (b.action === 'approve' || b.action === 'reject') {
      const id = String(b.id || '');
      const { data: job } = await supabase.from('listings').select('id, title, organisation, contact_email').eq('id', id).maybeSingle();
      if (!job) return reply({ errors: ['Post not found.'] }, 404);
      const now = new Date().toISOString();
      if (b.action === 'approve') {
        // Public, and not shown as "Featured" (that badge is for paid posts)
        const { error } = await supabase.from('listings')
          .update({ paid_listing: false, payment_confirmed: true, payment_confirmed_at: now, live_notified: true }).eq('id', id);
        if (error) return reply({ errors: [error.message] }, 400);
        await formatDirectPost(supabase, id);   // same 5-bullet style as every other role
        await supabase.from('free_listing_requests').update({ status: 'approved', decided_at: now }).eq('listing_id', id);
        if (job.contact_email) await sendEmail(job.contact_email, 'Your job post is live on afrorama',
          `<p>Hello,</p><p>Good news: <strong>${escHtml(job.title)}</strong> is now live on <a href="${SITE}/opportunities">afrorama</a>, free of charge. It comes down on its own after the deadline.</p><p>Good luck with the hiring.</p><p>The afrorama team</p>`);
      } else {
        await supabase.from('free_listing_requests').update({ status: 'rejected', decided_at: now }).eq('listing_id', id);
        const reason = String(b.reason || '').trim();
        if (job.contact_email) await sendEmail(job.contact_email, 'About your free job post on afrorama',
          `<p>Hello,</p><p>Thank you for posting <strong>${escHtml(job.title)}</strong>. Free posts are for small local non-profits, and we can't publish this one for free${reason ? `: ${escHtml(reason)}` : ''}.</p><p>You can still publish it as a standard post for $29 at <a href="${SITE}/post">${SITE.replace('https://', '')}/post</a>.</p><p>The afrorama team</p>`);
      }
      return reply({ ok: true });
    }

    return reply({ error: 'Unknown action' }, 400);
  } catch (e) {
    return reply({ error: (e as Error).message || 'Something went wrong' }, 500);
  }
});
