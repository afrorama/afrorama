/**
 * Afrorama — ultipro-scraper Edge Function
 *
 * UKG / UltiPro job boards (recruitingN.ultipro.com/{tenant}/JobBoard/{id}).
 * The board's search gives each role's title and address; a role in Africa
 * is opened for its full advert (the "Description" in the detail page).
 *
 * Deploy: supabase functions deploy ultipro-scraper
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

const ORGS: { board: string; key: string; name: string; domain: string; sector?: string }[] = [
  { board: 'https://recruiting2.ultipro.com/MER1024MERCY/JobBoard/37f6929f-9b61-486b-94c1-2ca23179877f', key: 'mercycorps', name: 'Mercy Corps', domain: 'mercycorps.org' },
];

interface Opp { Id: string; Title: string; PostedDate?: string; Locations?: { LocalizedDescription?: string; Address?: { City?: string; Country?: { Code?: string; Name?: string } } }[] }

Deno.serve(async (req: Request) => {
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0;

  for (const org of ORGS) {
    try {
      const roles: Opp[] = [];
      for (let skip = 0; skip < 1000; skip += 50) {
        const res = await fetch(`${org.board}/JobBoardView/LoadSearchResults`, {
          method: 'POST', headers: { ...UA, 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ opportunitySearch: { Top: 50, Skip: skip, QueryString: '', OrderBy: [{ Value: 'postedDateDesc', PropertyName: 'PostedDate', Ascending: false }], Filters: [] },
            matchCriteria: { PreferredJobs: [], Educations: [], LicenseAndCertifications: [], Skills: [], hasNoLicenses: false, SkippedSkills: [] } }),
        });
        if (!res.ok) { console.warn(`[ultipro-scraper] ${org.name}: HTTP ${res.status}`); break; }
        const d = await res.json() as { opportunities?: Opp[]; totalCount?: number };
        roles.push(...(d.opportunities || []));
        if (!d.opportunities?.length || roles.length >= (d.totalCount ?? 0)) break;
      }
      console.log(`[ultipro-scraper] ${org.name}: ${roles.length} open roles`);
      if (!roles.length) continue;
      const prefix = `up-${org.key}-`;
      closed += await closeMissing(supabase, prefix, new Set(roles.map(r => prefix + r.Id)));
      const { data: have } = await supabase.from('listings').select('id').like('id', `${prefix}%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        const locs = r.Locations || [];
        const where = locs.map(l => [l.Address?.City || l.LocalizedDescription, l.Address?.Country?.Name].filter(Boolean).join(', ')).join('; ');
        const iso = africanIsoIn(`${where} ${r.Title}`);
        if (!iso) { skipped++; continue; }
        const id = prefix + r.Id;
        if (saved.has(id)) { known++; continue; }
        const url = `${org.board}/OpportunityDetail?opportunityId=${r.Id}`;
        const html = await (await fetch(url, { headers: UA })).text();
        const raw = html.match(/"Description":"((?:\\.|[^"\\])*)"/)?.[1];
        let bodyText = '';
        try { bodyText = raw ? stripHtml(JSON.parse(`"${raw}"`)) : ''; } catch { /* leave empty */ }
        if (!bodyText) { errors++; continue; }
        const { description, salary } = await summariseJob(r.Title, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title: r.Title, organisation: org.name, type: mapType(r.Title),
          sector: org.sector || mapSector(`${r.Title} ${bodyText.slice(0, 800)}`),
          location: where || iso, country: iso, deadline: null, posted: day(r.PostedDate) || today(),
          salary, description, apply_url: url, org_domain: org.domain, source: 'UltiPro',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) { console.warn(`[ultipro-scraper] ${org.name} failed:`, (err as Error).message); }
  }
  console.log(`[ultipro-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
