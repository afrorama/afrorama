/**
 * afrorama: delete-my-account Edge Function (the "Delete my account" button on /profile)
 *
 * The signed-in person's own session token proves who they are; nobody can
 * delete someone else's account. Removes, in this order:
 *   1. their CV Bank file(s) in the private cv-bank storage folder
 *   2. their saved jobs
 *   3. their sign-in (auth.users), which also deletes their profile row
 *      (profiles.id references auth.users ON DELETE CASCADE)
 *
 * Deploy: supabase functions deploy delete-my-account --no-verify-jwt
 * (it checks the token itself, below)
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !who?.user) return reply({ error: 'Please sign in again.' }, 401);
  const uid = who.user.id;

  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty body */ }
  if (b.confirm !== 'DELETE') return reply({ error: 'Please confirm.' }, 400);

  try {
    const { data: files } = await admin.storage.from('cv-bank').list(uid, { limit: 100 });
    if (files?.length) await admin.storage.from('cv-bank').remove(files.map(f => `${uid}/${f.name}`));

    await admin.from('saved_jobs').delete().eq('user_id', uid);

    const { error } = await admin.auth.admin.deleteUser(uid);
    if (error) throw error;
    console.log(`[delete-my-account] deleted ${uid}`);
    return reply({ ok: true });
  } catch (e) {
    console.error('[delete-my-account]', (e as Error).message);
    return reply({ error: 'Something went wrong. Please try again, or write to us and we will delete it for you.' }, 500);
  }
});
