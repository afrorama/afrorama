/**
 * Afrorama — startnetwork-scraper Edge Function
 *
 * Start Network (startnetwork.org) is a global network of humanitarian NGOs.
 * Its jobs page is a server-rendered Drupal list: /about/jobs links to
 * /about/jobs/{slug}, and each detail page has a two-column table
 * (Salary, Location, Contract, Deadline, …) plus an apply button pointing at
 * startnetwork.current-vacancies.com.
 *
 * Start Network is UK-based and hires worldwide, so only roles whose
 * Location names an African country or city are kept. Governance seats
 * ("Committee Member", "Member Representative") are skipped; RFPs and
 * tenders are saved as consultancies.
 *
 * Deploy: supabase functions deploy startnetwork-scraper
 * Test without saving or calling Claude:  GET …/startnetwork-scraper?dry=1
 * Schedule daily via pg_cron.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { stripHtml, summariseJob, mapSector, mapType } from '../_shared/summarise.ts';
import { africanIsoIn } from '../_shared/africa.ts';
import { saveListing } from '../_shared/listings.ts';
import { cronOnly } from '../_shared/cron.ts';

const BASE = 'https://startnetwork.org';
const ORG = 'Start Network';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };

const decode = (s: string) => s
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&rsquo;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&hellip;/g, '…');
const text = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The <td>Label</td><td>Value</td> table at the top of each job page. */
function fields(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<tr[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/g)) {
    const k = text(m[1]).toLowerCase();
    if (k && !(k in out)) out[k] = text(m[2]);
  }
  return out;
}

/** "4th January, 2027. 23.59 (UK time)" → "2027-01-04" */
function parseDeadline(raw: string | undefined): string | null {
  if (!raw) return null;
  const m = raw.replace(/(\d+)(st|nd|rd|th)\b/gi, '$1').match(/(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/);
  if (!m) return null;
  const d = new Date(`${m[1]} ${m[2]} ${m[3]} UTC`);
  return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
}

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  const dry = new URL(req.url).searchParams.get('dry') === '1';
  const supabase = dry ? null : createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const today = new Date().toISOString().split('T')[0];
  const report = { found: 0, inserted: 0, updated: 0, notAfrica: 0, skipped: 0, errors: 0, dryRun: [] as unknown[] };

  try {
    const listRes = await fetch(`${BASE}/about/jobs`, { headers: UA });
    if (!listRes.ok) return Response.json({ error: `Jobs page returned ${listRes.status}` }, { status: 502 });
    const slugs = [...new Set([...(await listRes.text()).matchAll(/href="\/about\/jobs\/([a-z0-9-]+)"/g)].map(m => m[1]))];
    report.found = slugs.length;
    console.log(`[startnetwork-scraper] ${slugs.length} postings`);

    for (const slug of slugs) {
      const url = `${BASE}/about/jobs/${slug}`;
      try {
        const res = await fetch(url, { headers: UA });
        if (!res.ok) { console.warn(`[startnetwork-scraper] ${slug}: HTTP ${res.status}`); report.errors++; continue; }
        const html = await res.text();

        const title = text(html.match(/<h1[^>]*class="[^"]*hero-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/)?.[1]
          || html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || slug);

        if (/committee member|member representative|board member|trustee/i.test(title)) { report.skipped++; continue; }

        const f = fields(html);
        const location = f['location'] || '';
        const country = africanIsoIn(location);
        if (!country) { report.notAfrica++; continue; }

        const deadline = parseDeadline(f['deadline'] || f['closing date']);
        if (deadline && deadline < today) { report.skipped++; continue; }

        const applyUrl = decode(html.match(/href="(https:\/\/startnetwork\.current-vacancies\.com\/[^"]+)"/)?.[1] || url);
        const type = /\brfp\b|request for proposal|tender|\beoi\b|expression of interest/i.test(title) ? 'consultancy' : mapType(title, f['contract'] || '');

        // Job body: everything in the content area after the fields table.
        const content = html.match(/<div class="components">([\s\S]*?)<footer/)?.[1] || html;
        const bodyText = stripHtml(content.replace(/<table[\s\S]*?<\/table>/, ''));
        const sector = mapSector(`${title} ${bodyText.slice(0, 600)}`);

        if (dry) {
          report.dryRun.push({ slug, title, location, country, deadline, type, sector, applyUrl, salaryField: f['salary'] || null, bodyChars: bodyText.length });
          continue;
        }

        const { description, salary } = await summariseJob(title, ORG, bodyText);
        const result = await saveListing(supabase, {
          id: `startnetwork-${slug}`, title, organisation: ORG, type, sector,
          location, country, deadline, posted: today,
          salary, description, apply_url: applyUrl,
          org_domain: 'startnetwork.org', source: ORG,
        }, { submitSalary: true });
        if (result === 'error') report.errors++; else report[result]++;
        await new Promise(r => setTimeout(r, 400));
      } catch (err) {
        console.error(`[startnetwork-scraper] ${slug}:`, (err as Error).message);
        report.errors++;
      }
    }

    console.log('[startnetwork-scraper] Done', JSON.stringify({ ...report, dryRun: report.dryRun.length }));
    return Response.json(report);
  } catch (err) {
    console.error('[startnetwork-scraper] UNCAUGHT:', (err as Error).message);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
});
