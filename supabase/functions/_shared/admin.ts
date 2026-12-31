/**
 * Shared admin check for Edge Functions behind the admin pages.
 *
 * The admin pages send the password the admin typed in the
 * `x-admin-password` header; it is compared here against the
 * ADMIN_PASSWORD secret, so the real password never ships in page code.
 *
 *   supabase secrets set ADMIN_PASSWORD=...
 *
 * Guessing protection: every wrong password is recorded with the caller's
 * internet address (table admin_auth_failures, see supabase/security-fixes.sql).
 * After 10 wrong tries from one address in 15 minutes, that address is
 * refused, even with the right password, until the 15 minutes have passed.
 * If the table is missing, the check still works, without the lockout.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const MAX_FAILS = 10;
const WINDOW_MIN = 15;
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

function passwordMatches(given: string): boolean {
  const expected = Deno.env.get('ADMIN_PASSWORD') || '';
  if (!expected || given.length !== expected.length) return false;
  // Constant-time compare
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

const callerIp = (req: Request) =>
  (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown').split(',')[0].trim().slice(0, 64);

export async function isAdmin(req: Request): Promise<boolean> {
  const given = req.headers.get('x-admin-password') || '';
  if (!given) return false;
  const ip = callerIp(req);
  const since = new Date(Date.now() - WINDOW_MIN * 60 * 1000).toISOString();

  const { count, error } = await db.from('admin_auth_failures')
    .select('ip', { count: 'exact', head: true }).eq('ip', ip).gte('at', since);
  if (!error && (count || 0) >= MAX_FAILS) {
    console.warn(`[admin] locked out ${ip}: ${count} wrong passwords in ${WINDOW_MIN} minutes`);
    return false;
  }

  if (passwordMatches(given)) return true;
  if (!error) await db.from('admin_auth_failures').insert({ ip });
  return false;
}
