/**
 * Afrorama — workday-scraper Edge Function
 *
 * Workday career sites ({tenant}.wdN.myworkdayjobs.com/{site}) through
 * Workday's public JSON endpoints:
 *   POST /wday/cxs/{tenant}/{site}/jobs        → job list (paged)
 *   GET  /wday/cxs/{tenant}/{site}{externalPath} → job detail
 *
 * A role is imported if its main or any additional location is in Africa
 * (and remote roles, for orgs with a remoteCountry set).
 *
 * Built for big employers (IRC, World Vision: hundreds of roles worldwide):
 *   - the job list's location text is checked first, so a role listed as
 *     "Islamabad, Pakistan" is never opened
 *   - roles already saved are not opened or summarised again
 *   - each run stops after ~110 seconds; the next run carries on, and the
 *     organisations take turns going first
 *   - ?org=<tenant> runs a single organisation
 *
 * Deploy: supabase functions deploy workday-scraper
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { africanIsoIn } from '../_shared/africa.ts';
import { AFRICA_TEXT_ISO } from '../_shared/reliefweb.ts';
import { stripHtml, summariseJob, mapSector, mapType } from '../_shared/summarise.ts';
import { saveListing, closeMissing } from '../_shared/listings.ts';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

// host + tenant + site come from the careers URL:
//   https://{host}/{site}/job/...   and the tenant is the host's first label
//   (for *.myworkdaysite.com: https://{host}/recruiting/{tenant}/{site}/job/...)
type Org = { host: string; tenant: string; site: string; name: string; sector?: string; remoteCountry: string | null; applyBase?: string };
const ORGS: Org[] = [
  { host: 'osfglobal.wd5.myworkdayjobs.com', tenant: 'osfglobal', site: 'OSF', name: 'Open Society Foundations', remoteCountry: null },
  { host: 'theirc.wd1.myworkdayjobs.com', tenant: 'theirc', site: 'External_Careers', name: 'International Rescue Committee', remoteCountry: null },
  { host: 'worldvision.wd1.myworkdayjobs.com', tenant: 'worldvision', site: 'WorldVisionInternational', name: 'World Vision', remoteCountry: null },
  { host: 'habitat.wd12.myworkdayjobs.com', tenant: 'habitat', site: 'External', name: 'Habitat for Humanity', sector: 'Infrastructure & Urban Development', remoteCountry: null },
  { host: 'ipas.wd5.myworkdayjobs.com', tenant: 'ipas', site: 'Ipas', name: 'Ipas', sector: 'Health', remoteCountry: null },
  { host: 'fhi.wd1.myworkdayjobs.com', tenant: 'fhi', site: 'FHI_360_External_Career_Portal', name: 'FHI 360', sector: 'Health', remoteCountry: null },
  { host: 'nature.wd108.myworkdayjobs.com', tenant: 'nature', site: 'ExternalCareers', name: 'The Nature Conservancy', sector: 'Climate & Environment', remoteCountry: null },
  { host: 'msfoca.wd103.myworkdayjobs.com', tenant: 'msfoca', site: 'artsen_zonder_grenzen', name: 'Médecins Sans Frontières', sector: 'Health', remoteCountry: null },
  { host: 'wd3.myworkdaysite.com', tenant: 'wfp', site: 'job_openings', name: 'World Food Programme', remoteCountry: null, applyBase: 'https://wd3.myworkdaysite.com/recruiting/wfp/job_openings' },
];

const AFRICA_ISO = new Set(Object.values(AFRICA_TEXT_ISO));
const HEADERS = { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };
const BUDGET_MS = 110_000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Workday slows callers down with 429: wait and try again, a few times
async function wdFetch(url: string, init: RequestInit = {}): Promise<Response> {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { ...init, headers: HEADERS });
    if (res.status !== 429 || i >= 3) return res;
    await sleep(2000 * (i + 1));
  }
}

// From the job list alone: worth opening? Unclear text ("3 Locations",
// "Global Roving", empty) is opened; a clearly non-African place is not.
function mightBeAfrica(p: { locationsText?: string; externalPath?: string; title?: string }, org: Org): boolean {
  const loc = String(p.locationsText || '');
  if (africanIsoIn(`${loc} ${(p.externalPath || '').replace(/[-/]/g, ' ')} ${p.title || ''}`)) return true;
  if (!loc || /\d+\s+locations?|global|roving|multiple|various|remote|anywhere/i.test(loc)) return true;
  return !!org.remoteCountry && /remote/i.test(loc);
}

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0, outOfTime = false;

  const only = new URL(req.url).searchParams.get('org');
  // Take turns going first, one organisation further each day
  const day = Math.floor(Date.now() / 86_400_000);
  const orgs = only ? ORGS.filter(o => o.tenant === only)
    : ORGS.map((_, i) => ORGS[(i + day) % ORGS.length]);

  for (const org of orgs) {
    if (Date.now() - started > BUDGET_MS) { outOfTime = true; break; }
    const api = `https://${org.host}/wday/cxs/${org.tenant}/${org.site}`;
    try {
      // Roles already saved for this organisation are not opened again
      const { data: have } = await supabase.from('listings').select('id').like('id', `wd-${org.tenant}-%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      // deno-lint-ignore no-explicit-any
      const postings: any[] = [];
      let total = 0, listOk = true; // Workday gives the total on the first page only
      for (let offset = 0; offset < 2000; offset += 20) {
        const res = await wdFetch(`${api}/jobs`, {
          method: 'POST',
          body: JSON.stringify({ limit: 20, offset, searchText: '', appliedFacets: {} }),
        });
        if (!res.ok) { console.warn(`[workday-scraper] ${org.name}: list HTTP ${res.status}`); listOk = false; break; }
        const page = await res.json();
        postings.push(...(page.jobPostings || []));
        if (offset === 0) total = page.total ?? 0;
        if (!page.jobPostings?.length || postings.length >= total) break;
        await sleep(200);
      }
      // Close saved roles no longer on the board (ids end with the path's requisition number)
      if (listOk && postings.length >= total) {
        const onBoard = new Set(postings.map(p => `wd-${org.tenant}-${String(p.externalPath || '').match(/_([A-Za-z0-9-]+)$/)?.[1]}`));
        closed += await closeMissing(supabase, `wd-${org.tenant}-`, onBoard);
      }
      const candidates = postings.filter(p => {
        if (!mightBeAfrica(p, org)) { skipped++; return false; }
        const req = String(p.externalPath || '').match(/_([A-Za-z0-9-]+)$/)?.[1];
        if (req && saved.has(`wd-${org.tenant}-${req}`)) { known++; return false; }
        return true;
      });
      console.log(`[workday-scraper] ${org.name}: ${postings.length} open roles, ${candidates.length} to check`);

      for (const p of candidates) {
        if (Date.now() - started > BUDGET_MS) { outOfTime = true; break; }
        await sleep(300);
        const dr = await wdFetch(`${api}${p.externalPath}`);
        if (!dr.ok) { console.warn(`[workday-scraper] ${org.name} ${p.externalPath}: HTTP ${dr.status}`); continue; }
        const info = (await dr.json()).jobPostingInfo;
        if (!info) continue;

        const places: string[] = [info.location, ...(info.additionalLocations || [])].filter(Boolean);
        const mainIso = info.jobRequisitionLocation?.country?.alpha2Code;
        const africanIso = (mainIso && AFRICA_ISO.has(mainIso)) ? mainIso : africanIsoIn(`${places.join(' / ')} ${info.title}`);
        const isRemote = /remote/i.test(places.join(' ')) || /remote/i.test(info.remoteType || '');
        let iso: string, location: string;
        if (africanIso) { iso = africanIso; location = places.join(' / ') || iso; }
        else if (isRemote && org.remoteCountry) { iso = org.remoteCountry; location = 'Remote'; }
        else { skipped++; continue; }

        const deadline = info.endDate ? String(info.endDate).slice(0, 10) : null;
        if (deadline && deadline < today) { skipped++; continue; }

        const title = String(info.title || p.title).trim();
        const bodyText = stripHtml(info.jobDescription || '');
        const { description, salary } = await summariseJob(title, org.name, bodyText);
        const result = await saveListing(supabase, {
          // Same number as the job list's path, so saved roles can be matched to the board
          id: `wd-${org.tenant}-${String(p.externalPath || '').match(/_([A-Za-z0-9-]+)$/)?.[1] || info.jobReqId || info.id}`,
          title,
          organisation: org.name,
          type: mapType(title, info.timeType || ''),
          sector: org.sector || mapSector(`${title} ${bodyText.slice(0, 800)}`),
          location, country: iso, deadline,
          posted: info.startDate ? String(info.startDate).slice(0, 10) : today,
          salary, description,
          apply_url: info.externalUrl || `${org.applyBase || `https://${org.host}/${org.site}`}${p.externalPath}`,
          org_domain: org.host,
          source: 'Workday',
        }, { submitSalary: !!africanIso });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) {
      console.warn(`[workday-scraper] ${org.name} failed:`, (err as Error).message);
    }
  }

  console.log(`[workday-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}${outOfTime ? ' (stopped for time; next run carries on)' : ''}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors, outOfTime });
});
