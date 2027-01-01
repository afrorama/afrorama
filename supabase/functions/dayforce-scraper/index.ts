/**
 * Afrorama — dayforce-scraper Edge Function
 *
 * Dayforce career sites (jobs.dayforcehcm.com/{lang}/{client}/{board}).
 * Opens the board page for its security cookie and token, then reads the
 * job search, which returns every role with its full advert and ISO country.
 * Only roles in Africa are kept; roles that leave the board are closed.
 *
 * Deploy: supabase functions deploy dayforce-scraper
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { africanIsoIn } from '../_shared/africa.ts';
import { stripHtml, summariseJob, mapSector, mapType } from '../_shared/summarise.ts';
import { saveListing, closeMissing } from '../_shared/listings.ts';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };
const BUDGET_MS = 110_000;
const today = () => new Date().toISOString().slice(0, 10);
const day = (s: string | null | undefined) => { const d = s ? new Date(s) : null; return d && !isNaN(+d) ? d.toISOString().slice(0, 10) : null; };

const ORGS: { client: string; board: string; name: string; domain: string; sector?: string }[] = [
  { client: 'aahunger', board: 'CANDIDATEPORTAL', name: 'Action Against Hunger', domain: 'actionagainsthunger.org', sector: 'Agriculture & Food Security' },
];

interface Posting {
  jobPostingId: number; jobTitle: string; jobDescription?: string;
  postingStartTimestampUTC?: string; postingExpiryTimestampUTC?: string | null;
  postingLocations?: { formattedAddress?: string; isoCountryCode?: string; cityName?: string | null }[];
}

Deno.serve(async (req: Request) => {
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0;

  for (const org of ORGS) {
    try {
      const page = `https://jobs.dayforcehcm.com/en-US/${org.client}/${org.board}`;
      const home = await fetch(page, { headers: UA });
      const cookies = (home.headers.getSetCookie?.() || []).map(c => c.split(';')[0]);
      await home.body?.cancel();
      const csrf = decodeURIComponent(cookies.find(c => c.includes('csrf-token='))?.split('=')[1] || '').split('|')[0];
      const roles: Posting[] = [];
      for (let start = 0; start < 1000; start += 25) {
        const res = await fetch(`https://jobs.dayforcehcm.com/api/geo/${org.client}/jobposting/search`, {
          method: 'POST',
          headers: { ...UA, 'Content-Type': 'application/json', Cookie: cookies.join('; '), 'X-CSRF-TOKEN': csrf, Origin: 'https://jobs.dayforcehcm.com', Referer: page },
          body: JSON.stringify({ clientNamespace: org.client, jobBoardCode: org.board, cultureCode: 'en-US', paginationStart: start }),
        });
        if (!res.ok) { console.warn(`[dayforce-scraper] ${org.name}: HTTP ${res.status}`); break; }
        const d = await res.json() as { jobPostings?: Posting[]; maxCount?: number };
        roles.push(...(d.jobPostings || []));
        if (!d.jobPostings?.length || roles.length >= (d.maxCount ?? 0)) break;
      }
      console.log(`[dayforce-scraper] ${org.name}: ${roles.length} open roles`);
      if (!roles.length) continue;
      const prefix = `df-${org.client}-`;
      closed += await closeMissing(supabase, prefix, new Set(roles.map(r => prefix + r.jobPostingId)));
      const { data: have } = await supabase.from('listings').select('id').like('id', `${prefix}%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        const locs = r.postingLocations || [];
        const iso = locs.map(l => africanIsoIn(`${l.isoCountryCode || ''} ${l.formattedAddress || ''}`)).find(Boolean) || africanIsoIn(r.jobTitle);
        if (!iso) { skipped++; continue; }
        const id = prefix + r.jobPostingId;
        if (saved.has(id)) { known++; continue; }
        const bodyText = stripHtml(r.jobDescription || '');
        if (!bodyText) { errors++; continue; }
        const { description, salary } = await summariseJob(r.jobTitle, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title: r.jobTitle, organisation: org.name, type: mapType(r.jobTitle),
          sector: org.sector || mapSector(`${r.jobTitle} ${bodyText.slice(0, 800)}`),
          location: locs.map(l => [l.cityName, l.formattedAddress].filter(Boolean).join(', ')).join('; ') || iso,
          country: iso, deadline: day(r.postingExpiryTimestampUTC), posted: day(r.postingStartTimestampUTC) || today(),
          salary, description, apply_url: `${page}/jobs/${r.jobPostingId}`, org_domain: org.domain, source: 'Dayforce',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) { console.warn(`[dayforce-scraper] ${org.name} failed:`, (err as Error).message); }
  }
  console.log(`[dayforce-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
