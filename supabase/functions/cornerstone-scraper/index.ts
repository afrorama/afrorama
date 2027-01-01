/**
 * Afrorama — cornerstone-scraper Edge Function
 *
 * Cornerstone OnDemand career sites ({corp}.csod.com/ux/ats/careersite/{site}).
 * The career site page carries a short-lived public token and the API host;
 * the job search gives title, country and dates, and each role in Africa is
 * opened for its full advert. Draft roles with placeholder titles are skipped.
 *
 * Deploy: supabase functions deploy cornerstone-scraper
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

const ORGS: { corp: string; site: number; name: string; domain: string; sector?: string }[] = [
  { corp: 'premiere-urgence', site: 4, name: 'Première Urgence Internationale', domain: 'premiere-urgence.org' },
  { corp: 'palladium', site: 2, name: 'Palladium', domain: 'thepalladiumgroup.com' },
  { corp: 'projecthope', site: 2, name: 'Project HOPE', domain: 'projecthope.org', sector: 'Health' },
];

interface Req { requisitionId: number; displayJobTitle: string; postingEffectiveDate?: string; postingExpirationDate?: string; locations?: { city?: string; country?: string }[] }
// Cornerstone dates are M/D/YYYY, or "-" for none
const usDate = (s?: string) => { const m = (s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };

Deno.serve(async (req: Request) => {
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0;

  for (const org of ORGS) {
    try {
      const siteUrl = `https://${org.corp}.csod.com/ux/ats/careersite/${org.site}/home?c=${org.corp}`;
      const html = await (await fetch(siteUrl, { headers: UA })).text();
      const token = html.match(/"token":"([^"]+)"/)?.[1];
      const cloud = html.match(/"cloud":"([^"]+)"/)?.[1];
      if (!token || !cloud) { console.warn(`[cornerstone-scraper] ${org.name}: no token on career page`); continue; }
      const auth = { ...UA, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const roles: Req[] = [];
      for (let p = 1; p <= 20; p++) {
        const res = await fetch(`${cloud}rec-job-search/external/jobs`, { method: 'POST', headers: auth, body: JSON.stringify({
          careerSiteId: org.site, careerSitePageId: org.site, pageNumber: p, pageSize: 100, cultureId: 1, searchText: '', cultureName: 'en-US',
          states: [], countryCodes: [], cities: [], placeID: '', radius: null, postingsWithinDays: null,
          customFieldCheckboxKeys: [], customFieldDropdowns: [], customFieldRadios: [] }) });
        if (!res.ok) { console.warn(`[cornerstone-scraper] ${org.name}: HTTP ${res.status}`); break; }
        const d = await res.json() as { data?: { totalCount?: number; requisitions?: Req[] } };
        roles.push(...(d.data?.requisitions || []));
        if (!d.data?.requisitions?.length || roles.length >= (d.data.totalCount ?? 0)) break;
      }
      console.log(`[cornerstone-scraper] ${org.name}: ${roles.length} open roles`);
      if (!roles.length) continue;
      const prefix = `cs-${org.corp}-`;
      closed += await closeMissing(supabase, prefix, new Set(roles.map(r => prefix + r.requisitionId)));
      const { data: have } = await supabase.from('listings').select('id').like('id', `${prefix}%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        const title = stripHtml(r.displayJobTitle || '');
        if (!title || title.includes('<<') || /ENTER DISPLAY/i.test(title)) { skipped++; continue; }
        const locs = r.locations || [];
        const iso = locs.map(l => africanIsoIn(`${l.country || ''} ${l.city || ''}`)).find(Boolean) || africanIsoIn(title);
        if (!iso) { skipped++; continue; }
        const id = prefix + r.requisitionId;
        if (saved.has(id)) { known++; continue; }
        const dr = await fetch(`https://${org.corp}.csod.com/services/x/job-requisition/v2/requisitions/${r.requisitionId}/jobDetails?cultureId=1`, { headers: auth });
        if (!dr.ok) { errors++; continue; }
        const det = await dr.json() as { data?: { externalDescription?: string; jobAd?: string; primaryLocation?: { title?: string; city?: string } } };
        const bodyText = stripHtml(det.data?.externalDescription || det.data?.jobAd || '');
        if (!bodyText) { errors++; continue; }
        const { description, salary } = await summariseJob(title, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title, organisation: org.name, type: mapType(title),
          sector: org.sector || mapSector(`${title} ${bodyText.slice(0, 800)}`),
          location: det.data?.primaryLocation?.city || locs.map(l => l.city).filter(Boolean).join(', ') || iso,
          country: iso, deadline: usDate(r.postingExpirationDate), posted: usDate(r.postingEffectiveDate) || today(),
          salary, description,
          apply_url: `https://${org.corp}.csod.com/ux/ats/careersite/${org.site}/home/requisition/${r.requisitionId}?c=${org.corp}`,
          org_domain: org.domain, source: 'Cornerstone',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) { console.warn(`[cornerstone-scraper] ${org.name} failed:`, (err as Error).message); }
  }
  console.log(`[cornerstone-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
