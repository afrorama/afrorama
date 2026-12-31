/**
 * afrorama: dalberg-scraper Edge Function
 *
 * Dalberg (Advisors, Implement, Research, Data Insights, Media...) lists its
 * openings on an HRsmart / Deltek TalentManagement board:
 *   https://dalberg.hua.hrsmart.com/hr/ats/JobSearch/viewAll
 * The list gives each posting's id; each posting page has labelled fields
 * (Job Title, Business/Department, Location, Closing Date, Job Description).
 *
 * Imported: postings with at least one location in Africa ("Nairobi, KE").
 * Roles elsewhere (Asia, Europe, Americas) and "Unsolicited Application" are
 * skipped.
 *
 * Deploy: supabase functions deploy dalberg-scraper --project-ref <ref>
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { summariseJob, mapType, mapSector } from '../_shared/summarise.ts';
import { saveListing } from '../_shared/listings.ts';
import { clean, dmy, field, africanLocations, listRows, descriptionText } from './parse.ts';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const BASE = 'https://dalberg.hua.hrsmart.com';
const LIST_URL = `${BASE}/hr/ats/JobSearch/viewAll`;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; afrorama/1.0; +https://www.afrorama.org)' };
Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  const today = new Date().toISOString().slice(0, 10);
  let inserted = 0, updated = 0, errors = 0, skipped = 0;

  try {
    const res = await fetch(LIST_URL, { headers: UA });
    if (!res.ok) throw new Error(`list HTTP ${res.status}`);
    const list = await res.text();

    // One table row per posting: opened date, link + title, ..., region, closing date
    const rows = listRows(list);
    console.log(`[dalberg-scraper] ${rows.length} postings on the board`);

    for (const row of rows) {
      if (/unsolicited/i.test(row.title)) { skipped++; continue; }

      await new Promise(r => setTimeout(r, 300));
      const url = `${BASE}/hr/ats/Posting/view/${row.id}`;
      const pr = await fetch(url, { headers: UA });
      if (!pr.ok) { console.warn(`[dalberg-scraper] ${url}: HTTP ${pr.status}`); errors++; continue; }
      const html = await pr.text();

      const locs = africanLocations(field(html, 'hua_location_id'));
      if (!locs.length) { skipped++; continue; }

      const deadline = dmy(clean(field(html, 'f_closing_date')));
      if (deadline && deadline < today) { skipped++; continue; }

      const title = clean(field(html, 'ats_requisition_title')) || row.title;
      const bodyText = descriptionText(html);

      const { description, salary } = await summariseJob(title, 'Dalberg', bodyText);
      const result = await saveListing(supabase, {
        id: `dalberg-${row.id}`,
        title,
        organisation: 'Dalberg',
        type: mapType(title),
        // First guess; the database sector rule refines it from the full text
        sector: mapSector(`${title} ${bodyText.slice(0, 800)}`),
        location: [...new Set(locs.map(l => l.label))].join('; '),
        country: locs[0].iso,
        deadline,
        posted: row.opened || today,
        salary, description,
        apply_url: url,
        org_domain: 'dalberg.com',
        source: 'Website',
      }, { submitSalary: true });
      if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
    }
  } catch (err) {
    console.error('[dalberg-scraper] failed:', (err as Error).message);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }

  console.log(`[dalberg-scraper] Done. Inserted ${inserted}, updated ${updated}, skipped ${skipped}, errors ${errors}`);
  return Response.json({ inserted, updated, skipped, errors });
});
