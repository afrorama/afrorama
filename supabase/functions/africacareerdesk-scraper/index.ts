/**
 * Afrorama — africacareerdesk-scraper Edge Function
 *
 * Africa Career Desk (africacareerdesk.com) is a curated board of
 * Africa-based finance, investment and development-finance roles. It is a
 * Next.js site: the homepage's page data carries every live job as JSON
 * (title, company, location, deadline, applyUrl …), so one request gets
 * them all.
 *
 * "Apply" on Afrorama goes straight to the job's applyUrl: the employer's
 * own vacancy page behind ACD's "View role and apply" button, never ACD.
 *
 * Roles listed only as "Africa" are saved as "Remote (Africa)" with no country.
 *
 * Only facts are taken. The description is our own summary (Claude, as for
 * every scraper), written once when a job is first seen; later runs only
 * refresh its deadline and apply link, so daily runs cost nothing extra.
 *
 * Deploy: supabase functions deploy africacareerdesk-scraper
 * Test without saving or calling Claude:  GET …/africacareerdesk-scraper?dry=1
 * Schedule daily via pg_cron (supabase/cron-africacareerdesk.sql).
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { summariseJob, mapSector, mapType } from '../_shared/summarise.ts';
import { africanIsoIn } from '../_shared/africa.ts';
import { saveListing } from '../_shared/listings.ts';
import { cronOnly } from '../_shared/cron.ts';

const BASE = 'https://www.africacareerdesk.com';
const SOURCE = 'Africa Career Desk';
// Each new job needs a Claude summary (a few seconds). Stop starting new
// ones after this long so the run ends well inside the Edge Function limit;
// whatever is left is picked up by the next run.
const TIME_BUDGET_MS = 110_000;

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };

// Job-platform hosts: an apply link here doesn't tell us the employer's website
const ATS_HOST = /(workable|greenhouse|lever|ashbyhq|smartrecruiters|bamboohr|myworkdayjobs|talent-soft|erecruit|applytojob|seamlesshiring|join\.com|linkedin|successfactors|oraclecloud|taleo|icims|recruitee|teamtailor|breezy|hr-manager|careers-page)/i;

interface AcdJob {
  id: string; slug: string; title: string; company: string;
  city?: string | null; country?: string | null; locationDisplay?: string | null;
  locations?: { city?: string | null; country?: string | null }[];
  deadlineDate?: string | null; summary?: string; aboutRole?: string;
  responsibilities?: string[]; requirements?: string[]; applicationNotes?: string;
  applyUrl?: string; sourceUrl?: string; sourceType?: string; roleType?: string;
  experienceBucket?: string; region?: string | null; publicationStatus?: string; lifecycleStatus?: string;
}

/** Next.js streams page data as self.__next_f.push([1,"…"]) string chunks. */
function pageData(html: string): string {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try { out += JSON.parse(`"${m[1]}"`); } catch { /* skip a malformed chunk */ }
  }
  return out;
}

/** Every job object ({"id":"ACD…", …, "applyUrl": …}) in the page data. */
function extractJobs(data: string): AcdJob[] {
  const jobs = new Map<string, AcdJob>();
  for (const m of data.matchAll(/\{"id":"ACD/g)) {
    // Walk to the matching closing brace, respecting strings
    let depth = 0, inStr = false, end = -1;
    for (let i = m.index!; i < data.length; i++) {
      const c = data[i];
      if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) { end = i + 1; break; }
    }
    if (end < 0) continue;
    try {
      const job = JSON.parse(data.slice(m.index!, end)) as AcdJob;
      if (job.applyUrl && job.title && job.company) jobs.set(job.id, job);
    } catch { /* not a full job object */ }
  }
  return [...jobs.values()];
}

const clean = (s: unknown) => (typeof s === 'string' && s !== '$undefined' ? s.trim() : '');

function countryOf(j: AcdJob): string | null {
  const places = [j.country, j.locationDisplay, j.city, ...(j.locations || []).flatMap(l => [l.country, l.city])];
  for (const p of places) {
    const iso = africanIsoIn(clean(p));
    if (iso) return iso;
  }
  return null;
}

function bodyOf(j: AcdJob): string {
  const list = (xs?: string[]) => (xs || []).map(x => `• ${x}`).join('\n');
  return [
    clean(j.summary), clean(j.aboutRole),
    j.responsibilities?.length ? `Responsibilities:\n${list(j.responsibilities)}` : '',
    j.requirements?.length ? `Requirements:\n${list(j.requirements)}` : '',
    clean(j.applicationNotes),
  ].filter(Boolean).join('\n\n');
}

function orgDomain(j: AcdJob): string {
  if (j.sourceType !== 'Company website') return '';
  try {
    const host = new URL(j.applyUrl!).hostname.replace(/^(www|jobs|careers?|carrieres|recrutement|talent)\./, '');
    return ATS_HOST.test(host) ? '' : host;
  } catch { return ''; }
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
  const started = Date.now();
  const report = { found: 0, inserted: 0, updated: 0, refreshed: 0, remote: 0, notAfrica: 0, skipped: 0, errors: 0, deferred: 0, unplaced: [] as string[], dryRun: [] as unknown[] };

  try {
    const res = await fetch(`${BASE}/`, { headers: UA });
    if (!res.ok) return Response.json({ error: `Homepage returned ${res.status}` }, { status: 502 });
    const jobs = extractJobs(pageData(await res.text()));
    report.found = jobs.length;
    console.log(`[africacareerdesk-scraper] ${jobs.length} jobs in page data`);
    if (!jobs.length) return Response.json({ error: 'No jobs found: the page layout may have changed', ...report }, { status: 502 });

    // Which ones we already have, so only new jobs are summarised
    const ids = jobs.map(j => `acd-${j.slug}`);
    const known = new Set<string>();
    if (supabase) {
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase.from('listings').select('id').in('id', ids.slice(i, i + 200));
        (data || []).forEach((r: { id: string }) => known.add(r.id));
      }
    }

    for (const j of jobs) {
      const id = `acd-${j.slug}`;
      try {
        if (j.publicationStatus && j.publicationStatus !== 'live') { report.skipped++; continue; }
        if (j.lifecycleStatus && j.lifecycleStatus !== 'active') { report.skipped++; continue; }
        const deadline = /^\d{4}-\d{2}-\d{2}$/.test(clean(j.deadlineDate)) ? clean(j.deadlineDate) : null;
        if (deadline && deadline < today) { report.skipped++; continue; }

        const country = countryOf(j);
        // "Africa" with no country: a pan-African role. Saved as Remote with no
        // country, so it sits under the map's Remote button instead of a wrong pin.
        const panAfrican = !country && /^(africa|pan[- ]african?|multiple african countries)$/i.test(clean(j.locationDisplay) || clean(j.region));
        if (!country && !panAfrican) { report.notAfrica++; report.unplaced.push(`${j.title} @ ${j.company} (${clean(j.locationDisplay) || 'no location'})`); continue; }
        if (panAfrican) report.remote++;

        const title = clean(j.title);
        const organisation = clean(j.company);
        const applyUrl = clean(j.applyUrl);
        const location = panAfrican ? 'Remote (Africa)' : clean(j.locationDisplay) || clean(j.city) || clean(j.country);

        if (known.has(id)) {
          const { error } = await supabase!.from('listings').update({ deadline, apply_url: applyUrl }).eq('id', id);
          if (error) { console.error(`[africacareerdesk-scraper] refresh ${id}: ${error.message}`); report.errors++; }
          else report.refreshed++;
          continue;
        }

        if (!dry && Date.now() - started > TIME_BUDGET_MS) { report.deferred++; continue; }

        const bodyText = bodyOf(j);
        const type = /\b(intern|internship|graduate programme|trainee)\b/i.test(title) ? 'internship' : mapType(title);
        // Title and ACD's category only: their descriptions mention food,
        // legal etc. in passing, which would mis-tag finance roles
        const sector = mapSector(`${title} ${clean(j.roleType)}`, 'Finance & Economics');

        if (dry) {
          report.dryRun.push({ id, title, organisation, location, country, deadline, type, sector, applyUrl, orgDomain: orgDomain(j), bodyChars: bodyText.length });
          continue;
        }

        const { description, salary } = await summariseJob(title, organisation, bodyText);
        const result = await saveListing(supabase, {
          id, title, organisation, type, sector, location, country, deadline,
          posted: today, salary, description, apply_url: applyUrl,
          org_domain: orgDomain(j), source: SOURCE,
        }, { submitSalary: true });
        if (result === 'error') report.errors++; else report[result]++;
        await new Promise(r => setTimeout(r, 400));
      } catch (err) {
        console.error(`[africacareerdesk-scraper] ${id}:`, (err as Error).message);
        report.errors++;
      }
    }

    console.log('[africacareerdesk-scraper] Done', JSON.stringify({ ...report, dryRun: report.dryRun.length }));
    return Response.json(report);
  } catch (err) {
    console.error('[africacareerdesk-scraper] UNCAUGHT:', (err as Error).message);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
});
