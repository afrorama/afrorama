/**
 * Afrorama — jobvite-scraper Edge Function
 *
 * Jobvite career pages (jobs.jobvite.com/{company}/jobs). The list page has
 * each role's title and location; a role is opened only if that location or
 * title is in Africa, and only if it is not saved already. The advert is the
 * page's "jv-job-detail-description" block.
 *
 * Deploy: supabase functions deploy jobvite-scraper
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { africanIsoIn } from '../_shared/africa.ts';
import { stripHtml, summariseJob, mapSector, mapType } from '../_shared/summarise.ts';
import { saveListing, closeMissing } from '../_shared/listings.ts';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const ORGS: { company: string; name: string; domain: string; sector?: string }[] = [
  { company: 'prosperglobal', name: 'Prosper Global', domain: 'prosperglobal.org' },
  { company: 'heifer', name: 'Heifer International', domain: 'heifer.org', sector: 'Agriculture & Food Security' },
];

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };
const text = (s: string) => stripHtml(s).replace(/\s+/g, ' ').trim();
const BUDGET_MS = 110_000;

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0;

  for (const org of ORGS) {
    try {
      const res = await fetch(`https://jobs.jobvite.com/${org.company}/jobs`, { headers: UA });
      if (!res.ok) { console.warn(`[jobvite-scraper] ${org.name}: HTTP ${res.status}`); continue; }
      const page = await res.text();
      const { data: have } = await supabase.from('listings').select('id').like('id', `jv-${org.company}-%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      // Works for both Jobvite layouts (table rows and list items)
      const re = new RegExp(`href="/${org.company}/job/([A-Za-z0-9]+)"[\\s\\S]{0,400}?jv-job-list-name[^>]*>([\\s\\S]*?)</(?:a|div|td)>[\\s\\S]{0,300}?jv-job-list-location[^>]*>([\\s\\S]*?)</(?:div|td)>`, 'g');
      // Table layout: <td class="jv-job-list-name"><a href="/{company}/job/ID">Title</a></td><td class="jv-job-list-location">…</td>
      const reTable = new RegExp(`jv-job-list-name[^>]*>\\s*<a href="/${org.company}/job/([A-Za-z0-9]+)"[^>]*>([\\s\\S]*?)</a>[\\s\\S]{0,300}?jv-job-list-location[^>]*>([\\s\\S]*?)</td>`, 'g');
      const byId = new Map<string, { id: string; title: string; where: string }>();
      for (const m of [...page.matchAll(re), ...page.matchAll(reTable)]) byId.set(m[1], { id: m[1], title: text(m[2]), where: text(m[3]) });
      const roles = [...byId.values()];
      console.log(`[jobvite-scraper] ${org.name}: ${roles.length} open roles`);
      closed += await closeMissing(supabase, `jv-${org.company}-`, new Set(roles.map(r => `jv-${org.company}-${r.id}`)));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        const iso = africanIsoIn(`${r.where} ${r.title}`);
        if (!iso) { skipped++; continue; }
        const id = `jv-${org.company}-${r.id}`;
        if (saved.has(id)) { known++; continue; }

        const url = `https://jobs.jobvite.com/${org.company}/job/${r.id}`;
        const dr = await fetch(url, { headers: UA });
        if (!dr.ok) { errors++; continue; }
        const html = await dr.text();
        const body = html.match(/class="jv-job-detail-description"[^>]*>([\s\S]*?)<div class="jv-job-detail-bottom-actions/)?.[1] || '';
        const bodyText = stripHtml(body);
        if (!bodyText) { errors++; continue; }
        const { description, salary } = await summariseJob(r.title, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title: r.title,
          organisation: org.name,
          type: mapType(r.title),
          sector: org.sector || mapSector(`${r.title} ${bodyText.slice(0, 800)}`),
          location: r.where || iso, country: iso, deadline: null,
          posted: today,
          salary, description,
          apply_url: url,
          org_domain: org.domain,
          source: 'Jobvite',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
        await new Promise(r => setTimeout(r, 300));
      }
    } catch (err) {
      console.warn(`[jobvite-scraper] ${org.name} failed:`, (err as Error).message);
    }
  }

  console.log(`[jobvite-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
