/**
 * afrorama newsletter agent, part 1: pick the 10 roles.
 *
 * Plain code, no AI. Rules (agreed 31 Dec 2026):
 *   - only open roles, based in Africa or remote (same rule as the website)
 *   - posted in the last 14 days
 *   - featured (paid) roles always go in first
 *   - then the most apply clicks, then the most page views, then the newest
 *   - at most 2 roles per organisation and 3 per country
 *   - nothing that closes within 2 days of the Wednesday the newsletter goes out
 *   - no repeats from the last 4 editions (featured roles excepted)
 *   - each apply link is checked; a link that's gone is swapped for the next role
 */

const { SUPABASE_URL, ANON_KEY, SITE_URL, jobPath, isAfricaRole, countryName } = require('../api/_shared.js');

const HOW_MANY      = 10;
const RECENT_DAYS   = 14;
const MAX_PER_ORG   = 2;
const MAX_PER_PLACE = 3;
const DAYS_TO_APPLY = 2;   // after the newsletter goes out

const TYPE_HEADINGS = {
  jobs:        'Jobs',
  internship:  'Internships & Volunteering',
  consultancy: 'Consultancies',
  capacity:    'Fellowships & Funding',
};

const isoDate = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);

/** The Wednesday this edition goes out (the run is on Monday). */
function publishDate(now = new Date()) {
  const day = now.getUTCDay();                       // 0 Sunday … 3 Wednesday
  return addDays(now, ((3 - day) + 7) % 7);
}

async function fetchCandidates(now) {
  const since = isoDate(addDays(now, -RECENT_DAYS));
  const cols = 'id,title,organisation,type,country,location,deadline,created_at,apply_url,paid_listing,payment_confirmed,views,apply_clicks';
  const url = `${SUPABASE_URL}/rest/v1/rpc/get_active_listings?select=${cols}&created_at=gte.${since}`;
  const res = await fetch(url, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } });
  if (!res.ok) throw new Error(`Could not read the jobs (Supabase ${res.status}): ${await res.text()}`);
  return res.json();
}

/** Where the role is, as shown in the post: "Kenya", "Remote" or the location text. */
function place(job) {
  if (/\bremote\b/i.test(job.location || '')) return 'Remote';
  const c = String(job.country || '').toUpperCase();
  if (c && c !== 'ZZ') return countryName(c);
  return (job.location || 'Africa (various)').split(/[;,]/)[0].trim();
}

/** Tidies stray brackets and spaces, e.g. "Agence Française de Développement )". */
function cleanName(s) {
  let t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t.includes('(')) t = t.replace(/\s*\)+\s*$/, '');
  if (!t.includes(')')) t = t.replace(/\s*\(+\s*$/, '');
  return t.replace(/\s*[-–|,]\s*$/, '').trim();
}

const orgKey = s => cleanName(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

/** Checks an apply link. 'gone' = 404/410, 'ok', or 'unchecked' (site blocks checks, timeout…). */
async function checkLink(url) {
  if (!url) return { status: 'gone', note: 'no apply link' };
  if (/^mailto:|@/.test(url) && !/^https?:/i.test(url)) return { status: 'ok', note: 'email application' };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(url, {
      method: 'GET', redirect: 'follow', signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; afrorama-link-check)' },
    });
    clearTimeout(timer);
    res.body?.cancel?.();
    if (res.status === 404 || res.status === 410) return { status: 'gone', note: `apply page returns ${res.status}` };
    if (res.ok) return { status: 'ok' };
    return { status: 'unchecked', note: `apply site answered ${res.status}, so it couldn't be checked` };
  } catch (e) {
    return { status: 'unchecked', note: e.name === 'AbortError' ? 'apply site too slow to check' : 'apply site could not be reached' };
  }
}

/**
 * @param {object}   opts
 * @param {Date}     [opts.now]
 * @param {string[]} [opts.recentIds]  role ids used in the last 4 editions
 * @param {boolean}  [opts.checkLinks]
 */
async function pickRoles({ now = new Date(), recentIds = [], checkLinks = true } = {}) {
  const pub = publishDate(now);
  const lastDay = isoDate(addDays(pub, DAYS_TO_APPLY));
  const used = new Set(recentIds);
  const notes = [];

  const all = await fetchCandidates(now);
  const featured = j => j.paid_listing && j.payment_confirmed;
  const pool = all
    .filter(isAfricaRole)
    .filter(j => !j.deadline || j.deadline >= lastDay)
    .filter(j => featured(j) || !used.has(j.id))
    .sort((a, b) =>
      (featured(b) - featured(a)) ||
      ((b.apply_clicks || 0) - (a.apply_clicks || 0)) ||
      ((b.views || 0) - (a.views || 0)) ||
      String(b.created_at).localeCompare(String(a.created_at)));

  const picked = [], perOrg = {}, perPlace = {};
  for (const job of pool) {
    if (picked.length >= HOW_MANY) break;
    const o = orgKey(job.organisation), p = place(job);
    if (!featured(job) && ((perOrg[o] || 0) >= MAX_PER_ORG || (perPlace[p] || 0) >= MAX_PER_PLACE)) continue;

    if (checkLinks) {
      const link = await checkLink(job.apply_url);
      if (link.status === 'gone') { notes.push(`Left out "${cleanName(job.title)}" (${cleanName(job.organisation)}): ${link.note}.`); continue; }
      if (link.status === 'unchecked') notes.push(`Check the apply link for "${cleanName(job.title)}" (${cleanName(job.organisation)}): ${link.note}.`);
    }
    if (job.deadline && job.deadline <= isoDate(addDays(pub, 7))) {
      notes.push(`"${cleanName(job.title)}" closes soon, on ${new Date(job.deadline + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`);
    }
    const letters = cleanName(job.title).replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (letters.length > 8 && letters === letters.toUpperCase()) {
      notes.push(`"${cleanName(job.title)}" is written in capitals. You may want to retype it.`);
    }
    perOrg[o] = (perOrg[o] || 0) + 1; perPlace[p] = (perPlace[p] || 0) + 1;
    picked.push({ ...job, place: p, featured: featured(job) });
  }

  if (picked.length < HOW_MANY) notes.push(`Only ${picked.length} roles met the rules this week (fewer new roles than usual).`);
  const stats = { recentOpen: all.length, afterRules: pool.length, publish: isoDate(pub) };
  return { roles: picked, notes, stats };
}

/** The roles in Chloé's LinkedIn format, grouped by type. */
function formatRoles(roles, publish) {
  const utm = `?utm_source=afrorama&utm_medium=newsletter&utm_campaign=newsletter-${publish}`;
  const blocks = [];
  for (const [type, heading] of Object.entries(TYPE_HEADINGS)) {
    const group = roles.filter(r => (TYPE_HEADINGS[r.type] ? r.type : 'jobs') === type);
    if (!group.length) continue;
    blocks.push(heading + '\n' + group.map(r =>
      `🌍 ${r.place} | ${cleanName(r.organisation)} | ${cleanName(r.title)}: ${SITE_URL}${jobPath(r)}${utm}`
    ).join('\n\n'));
  }
  return blocks.join('\n\n\n\n');
}

module.exports = { pickRoles, formatRoles, publishDate, cleanName, place, HOW_MANY };
