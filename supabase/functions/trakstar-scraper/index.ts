/**
 * Afrorama — trakstar-scraper Edge Function
 *
 * Trakstar Hire career pages ({company}.hire.trakstar.com). The list page has
 * each opening's title and location; an opening in Africa is opened for the
 * full advert in its schema.org JobPosting data.
 *
 * Deploy: supabase functions deploy trakstar-scraper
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

const ORGS: { company: string; name: string; domain: string; sector?: string }[] = [
  { company: 'bracinternational', name: 'BRAC International', domain: 'bracinternational.org' },
  { company: 'lutheranworld', name: 'The Lutheran World Federation', domain: 'lutheranworld.org' },
  { company: 'trickleup', name: 'Trickle Up', domain: 'trickleup.org', sector: 'Finance & Economics' },
];

// The job page's schema.org JobPosting (title, dates, place, full advert)
interface JobLd { title?: string; description?: string; datePosted?: string; validThrough?: string;
  jobLocation?: { address?: { addressLocality?: string; addressRegion?: string; addressCountry?: string | { name?: string } } } | { address?: { addressLocality?: string; addressCountry?: string | { name?: string } } }[] }
async function jobLd(url: string): Promise<JobLd | null> {
  const html = await (await fetch(url, { headers: UA })).text();
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      // Some boards leave raw line breaks inside strings: make them valid JSON first
      const d = JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, " "));
      if (d?.["@type"] === "JobPosting") return d;
    } catch { /* try the next block */ }
  }
  return null;
}
const ldPlace = (d: JobLd) => (Array.isArray(d.jobLocation) ? d.jobLocation : [d.jobLocation]).filter(Boolean)
  .map(l => { const a = l!.address || {}; const c = typeof a.addressCountry === "string" ? a.addressCountry : a.addressCountry?.name; return [a.addressLocality, c].filter(Boolean).join(", "); }).join("; ");

Deno.serve(async (req: Request) => {
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0;

  for (const org of ORGS) {
    try {
      const base = `https://${org.company}.hire.trakstar.com`;
      const res = await fetch(`${base}/`, { headers: UA });
      if (!res.ok) { console.warn(`[trakstar-scraper] ${org.name}: HTTP ${res.status}`); continue; }
      const page = await res.text();
      const byId = new Map<string, { id: string; title: string; where: string }>();
      for (const m of page.matchAll(/data-href="\/jobs\/([A-Za-z0-9]+)\/"[\s\S]*?js-job-list-opening-name[^>]*title="([^"]*)"[\s\S]*?js-job-list-opening-loc[^>]*title="([^"]*)"/g)) {
        byId.set(m[1], { id: m[1], title: stripHtml(m[2]), where: stripHtml(m[3]) });
      }
      const roles = [...byId.values()];
      console.log(`[trakstar-scraper] ${org.name}: ${roles.length} open roles`);
      if (!roles.length) continue;
      const prefix = `tk-${org.company}-`;
      closed += await closeMissing(supabase, prefix, new Set(roles.map(r => prefix + r.id)));
      const { data: have } = await supabase.from('listings').select('id').like('id', `${prefix}%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        const iso = africanIsoIn(`${r.where} ${r.title}`);
        if (!iso) { skipped++; continue; }
        const id = prefix + r.id;
        if (saved.has(id)) { known++; continue; }
        const url = `${base}/jobs/${r.id}/`;
        const d = await jobLd(url);
        // Trakstar escapes the advert's HTML twice
        const bodyText = d ? stripHtml(stripHtml(d.description || '')) : '';
        if (!bodyText) { errors++; continue; }
        const title = r.title.length > 3 && r.title === r.title.toUpperCase() ? r.title.charAt(0) + r.title.slice(1).toLowerCase() : r.title;
        const { description, salary } = await summariseJob(title, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title, organisation: org.name, type: mapType(title),
          sector: org.sector || mapSector(`${title} ${bodyText.slice(0, 800)}`),
          location: r.where || iso, country: iso, deadline: day(d?.validThrough), posted: day(d?.datePosted) || today(),
          salary, description, apply_url: url, org_domain: org.domain, source: 'Trakstar',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) { console.warn(`[trakstar-scraper] ${org.name} failed:`, (err as Error).message); }
  }
  console.log(`[trakstar-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
