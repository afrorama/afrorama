/**
 * afrorama: admin-cv-bank Edge Function (behind admin-cv-bank.html)
 *
 * Every request must carry the admin password (x-admin-password).
 * POST JSON
 *   { action: 'list' }      everyone who said yes to the CV Bank, with their email
 *   { action: 'cv', id }    a 10-minute link to that person's CV Bank file
 *
 * Only people with is_actively_looking = true are ever returned, so
 * someone who leaves the CV Bank disappears from the admin page.
 *
 * Deploy: supabase functions deploy admin-cv-bank
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { isAdmin } from '../_shared/admin.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-admin-password',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

type Profile = {
  id: string; full_name: string | null; location: string | null; linkedin_url: string | null;
  years_exp: string | null; sector_prefs: string[] | null; job_type_prefs: string[] | null;
  cv_score: number | null; cv_score_history: { score: number; date: string }[] | null;
  cv_bank_file: string | null; cv_bank_file_name: string | null; cv_bank_updated_at: string | null;
  created_at: string;
};

async function emailsFor(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want = new Set(ids);
  // listUsers is paged; stop as soon as we have everyone we need
  for (let page = 1; page <= 50 && out.size < want.size; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) if (want.has(u.id) && u.email) out.set(u.id, u.email);
    if (data.users.length < 1000) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  if (!(await isAdmin(req))) return reply({ error: 'Not signed in' }, 401);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ error: 'Bad request' }, 400); }

  try {
    if (b.action === 'list') {
      const { data, error } = await supabase.from('profiles')
        .select('id, full_name, location, linkedin_url, years_exp, sector_prefs, job_type_prefs, cv_score, cv_score_history, cv_bank_file, cv_bank_file_name, cv_bank_updated_at, created_at')
        .eq('is_actively_looking', true)
        .order('cv_bank_updated_at', { ascending: false, nullsFirst: false })
        .limit(2000);
      if (error) throw error;
      const rows = (data || []) as Profile[];
      const emails = await emailsFor(rows.map(r => r.id));
      return reply({
        people: rows.map(r => {
          const hist = Array.isArray(r.cv_score_history) ? r.cv_score_history : [];
          return {
            id: r.id, name: r.full_name, email: emails.get(r.id) || null, location: r.location,
            linkedin: r.linkedin_url, years: r.years_exp, sectors: r.sector_prefs || [], types: r.job_type_prefs || [],
            score: r.cv_score, last_review: hist.length ? hist[hist.length - 1].date : null,
            has_cv: !!r.cv_bank_file, cv_name: r.cv_bank_file_name, cv_updated: r.cv_bank_updated_at, joined: r.created_at,
          };
        }),
      });
    }

    if (b.action === 'cv') {
      const id = String(b.id || '');
      const { data: p, error } = await supabase.from('profiles').select('cv_bank_file, is_actively_looking').eq('id', id).maybeSingle();
      if (error) throw error;
      if (!p?.is_actively_looking || !p.cv_bank_file) return reply({ error: 'No CV for this person' }, 404);
      const { data: link, error: e2 } = await supabase.storage.from('cv-bank').createSignedUrl(p.cv_bank_file, 600);
      if (e2 || !link) throw e2 || new Error('Could not open the file');
      return reply({ url: link.signedUrl });
    }

    return reply({ error: 'Unknown action' }, 400);
  } catch (e) {
    return reply({ error: (e as Error).message || 'Something went wrong' }, 500);
  }
});
