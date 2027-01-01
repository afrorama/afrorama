/**
 * Afrorama — taleo-scraper Edge Function
 *
 * Taleo Business Edition career sites ({host}/{dc}/ats/careers/v2/searchResults
 * ?org={org}&cws={site}), read 10 at a time with rowFrom. Each row has title
 * and countries; a role in Africa is opened for its schema.org JobPosting.
 *
 * Deploy: supabase functions deploy taleo-scraper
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

const ORGS: { base: string; org: string; cws: number; name: string; domain: string; sector?: string }[] = [
  { base: 'https://phg.tbe.taleo.net/phg02/ats/careers/v2', org: 'CAREUSA', cws: 52, name: 'CARE', domain: 'care.org' },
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
      const byId = new Map<string, { id: string; title: string; where: string }>();
      for (let from = 0; from < 500; from += 10) {
        const res = await fetch(`${org.base}/searchResults?org=${org.org}&cws=${org.cws}&rowFrom=${from}&act=null&sortColumn=null&sortOrder=null`, { headers: UA });
        if (!res.ok) { console.warn(`[taleo-scraper] ${org.name}: HTTP ${res.status}`); break; }
        const page = await res.text();
        const before = byId.size;
        for (const m of page.matchAll(/rid=(\d+)" class="viewJobLink">([^<]+)<\/a><\/h4>\s*<div[^>]*>[^<]*<\/div>\s*<div[^>]*>([^<]*)<\/div>\s*<div[^>]*>([^<]*)<\/div>/g)) {
          byId.set(m[1], { id: m[1], title: stripHtml(m[2]), where: stripHtml(`${m[3]}, ${m[4]}`) });
        }
        if (byId.size === before) break;
      }
      const roles = [...byId.values()];
      console.log(`[taleo-scraper] ${org.name}: ${roles.length} open roles`);
      if (!roles.length) continue;
      const prefix = `tl-${org.org.toLowerCase()}-`;
      closed += await closeMissing(supabase, prefix, new Set(roles.map(r => prefix + r.id)));
      const { data: have } = await supabase.from('listings').select('id').like('id', `${prefix}%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      for (const r of roles) {
        if (Date.now() - started > BUDGET_MS) break;
        // Rows can list several countries ("Kenya, Nepal, United States"): the first African one
        const iso = africanIsoIn(`${r.where} ${r.title}`);
        if (!iso) { skipped++; continue; }
        const id = prefix + r.id;
        if (saved.has(id)) { known++; continue; }
        const url = `${org.base}/viewRequisition?org=${org.org}&cws=${org.cws}&rid=${r.id}`;
        const d = await jobLd(url);
        const bodyText = d ? stripHtml(d.description || '') : '';
        if (!bodyText) { errors++; continue; }
        const title = r.title === r.title.toUpperCase() ? r.title.charAt(0) + r.title.slice(1).toLowerCase() : r.title;
        const { description, salary } = await summariseJob(title, org.name, bodyText);
        const result = await saveListing(supabase, {
          id, title, organisation: org.name, type: mapType(title),
          sector: org.sector || mapSector(`${title} ${bodyText.slice(0, 800)}`),
          location: (d && ldPlace(d)) || r.where || iso, country: iso, deadline: day(d?.validThrough), posted: day(d?.datePosted?.replace(' ', 'T')) || today(),
          salary, description, apply_url: url, org_domain: org.domain, source: 'Taleo',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) { console.warn(`[taleo-scraper] ${org.name} failed:`, (err as Error).message); }
  }
  console.log(`[taleo-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors });
});
