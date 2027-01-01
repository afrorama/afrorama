/**
 * Afrorama — lever-scraper Edge Function
 *
 * Lever job boards (jobs.lever.co/{company}), read through Lever's public
 * postings API, which returns every role with its full advert in one call.
 * A role is kept only if it is in Africa (Lever's country code, location or
 * title), and summarised only if it is not saved already. Roles that leave
 * the board are closed.
 *
 * To add an employer: find its board at jobs.lever.co/{company} (or
 * jobs.eu.lever.co/{company}, then set eu: true) and add a line to ORGS.
 *
 * Deploy: supabase functions deploy lever-scraper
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

const ORGS: { company: string; name: string; domain: string; eu?: boolean; sector?: string }[] = [
  { company: 'ashoka', name: 'Ashoka', domain: 'ashoka.org' },
  { company: 'tala', name: 'Tala', domain: 'tala.co', sector: 'Finance & Economics' },
  { company: 'wr', name: 'World Relief', domain: 'worldrelief.org' },
];

interface Posting {
  id: string; text: string; hostedUrl: string; country?: string; workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string; team?: string };
  descriptionPlain?: string; additionalPlain?: string;
  lists?: { text: string; content: string }[];
}

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };
const BUDGET_MS = 110_000;

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0;

  for (const org of ORGS) {
    try {
      const host = org.eu ? 'api.eu.lever.co' : 'api.lever.co';
      const res = await fetch(`https://${host}/v0/postings/${org.company}?mode=json`, { headers: UA });
      if (!res.ok) { console.warn(`[lever-scraper] ${org.name}: HTTP ${res.status}`); continue; }
      const roles = await res.json() as Posting[];
      if (!Array.isArray(roles)) continue;
      console.log(`[lever-scraper] ${org.name}: ${roles.length} open roles`);
      const prefix = `lv-${org.company}-`;
      closed += await closeMissing(supabase, prefix, new Set(roles.map(r => prefix + r.id)));
      const { data: have } = await supabase.from('listings').select('id').like('id', `${prefix}%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        const where = [r.categories?.location, ...(r.categories?.allLocations || [])].filter(Boolean).join(', ');
        const iso = africanIsoIn(`${r.country || ''} ${where} ${r.text}`);
        if (!iso) { skipped++; continue; }
        const id = prefix + r.id;
        if (saved.has(id)) { known++; continue; }

        const bodyText = [
          r.descriptionPlain,
          ...(r.lists || []).map(l => `${l.text}\n${stripHtml(l.content)}`),
          r.additionalPlain,
        ].filter(Boolean).join('\n\n').trim();
        if (!bodyText) { errors++; continue; }
        const { description, salary } = await summariseJob(r.text, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title: r.text,
          organisation: org.name,
          type: mapType(r.text, r.categories?.commitment || ''),
          sector: org.sector || mapSector(`${r.text} ${bodyText.slice(0, 800)}`),
          location: where || iso, country: iso, deadline: null,
          posted: today,
          salary, description,
          apply_url: r.hostedUrl,
          org_domain: org.domain,
          source: 'Lever',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) {
      console.warn(`[lever-scraper] ${org.name} failed:`, (err as Error).message);
    }
  }

  console.log(`[lever-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
