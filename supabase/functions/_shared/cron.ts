/**
 * Only your own scheduled jobs (pg_cron) may run this function.
 *
 * The "verify JWT" deploy setting is not enough on its own: the public key
 * printed in the website's code passes it, so anyone could start a scraper
 * (spending AI credit), the job alert sender (emailing every subscriber) or
 * the monthly report. This checks the caller holds a secret key.
 *
 * Accepted: the service role key (old "eyJ…" style) or any "sb_secret_…" key,
 * which is how the cron jobs call. A secret key is recognised by asking
 * Supabase Auth to do something only secret keys can do (list one user).
 */

const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const known = new Map<string, boolean>();

export async function isServiceCaller(req: Request): Promise<boolean> {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
    || (req.headers.get('apikey') || '').trim();
  if (!token || token.startsWith('sb_publishable_')) return false;
  if (token === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) return true;
  if (known.has(token)) return known.get(token)!;
  let ok = false;
  try {
    const res = await fetch(`${URL_BASE}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: token.startsWith('sb_secret_') ? { apikey: token } : { apikey: token, Authorization: `Bearer ${token}` },
    });
    ok = res.ok;
    await res.body?.cancel();
  } catch { ok = false; }
  known.set(token, ok);
  return ok;
}

/** Use at the top of a handler: `const denied = await cronOnly(req); if (denied) return denied;` */
export async function cronOnly(req: Request): Promise<Response | null> {
  if (req.method === 'OPTIONS') return null;
  return (await isServiceCaller(req)) ? null : Response.json({ error: 'Not allowed' }, { status: 401 });
}
