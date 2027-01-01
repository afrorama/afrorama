/**
 * Afrorama — oracle-scraper Edge Function
 *
 * Oracle Recruiting Cloud career sites ({host}/hcmUI/CandidateExperience/en/sites/{site})
 * through Oracle's public JSON endpoints (the ones the career site itself uses):
 *   recruitingCEJobRequisitions        → job list (paged), with each job's country code
 *   recruitingCEJobRequisitionDetails  → full advert
 *
 * Only roles whose main country is in Africa are opened. Roles already saved
 * are not opened or summarised again. Each run stops after ~110 seconds; the
 * next run carries on, and the organisations take turns going first.
 * ?org=<key> runs a single organisation.
 *
 * (UNDP has its own older scraper, undp-scraper.)
 *
 * Deploy: supabase functions deploy oracle-scraper
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { AFRICA_TEXT_ISO } from '../_shared/reliefweb.ts';
import { stripHtml, summariseJob, mapSector, mapType } from '../_shared/summarise.ts';
import { saveListing, closeMissing } from '../_shared/listings.ts';
import { cronOnly } from '../_shared/cron.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

// host + site come from the careers URL: https://{host}/hcmUI/CandidateExperience/en/sites/{site}/job/123
type Org = { key: string; host: string; site: string; name: string; domain: string; sector?: string };
const ORGS: Org[] = [
  { key: 'nrc', host: 'ekum.fa.em2.oraclecloud.com', site: 'CX_2019', name: 'Norwegian Refugee Council', domain: 'nrc.no', sector: 'Humanitarian Response' },
  { key: 'iom', host: 'fa-evlj-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1001', name: 'International Organization for Migration', domain: 'iom.int' },
  { key: 'crs', host: 'eipn.fa.us2.oraclecloud.com', site: 'CX_1', name: 'Catholic Relief Services', domain: 'crs.org' },
  { key: 'stc', host: 'hcri.fa.em2.oraclecloud.com', site: 'CX_1', name: 'Save the Children', domain: 'savethechildren.net' },
  { key: 'unfpa', host: 'estm.fa.em2.oraclecloud.com', site: 'CX_2003', name: 'United Nations Population Fund (UNFPA)', domain: 'unfpa.org', sector: 'Health' },
  { key: 'unwomen', host: 'estm.fa.em2.oraclecloud.com', site: 'CX_1001', name: 'UN Women', domain: 'unwomen.org', sector: 'Gender & Social Inclusion' },
];

const AFRICA_ISO = new Set(Object.values(AFRICA_TEXT_ISO));
const HEADERS = { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; Afrorama/1.0; +https://www.afrorama.org)' };
const PAGE = 25;
const BUDGET_MS = 110_000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  const started = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let inserted = 0, updated = 0, errors = 0, skipped = 0, known = 0, closed = 0, outOfTime = false;

  const only = new URL(req.url).searchParams.get('org');
  const day = Math.floor(Date.now() / 86_400_000);
  const orgs = only ? ORGS.filter(o => o.key === only) : ORGS.map((_, i) => ORGS[(i + day) % ORGS.length]);

  for (const org of orgs) {
    if (Date.now() - started > BUDGET_MS) { outOfTime = true; break; }
    const api = `https://${org.host}/hcmRestApi/resources/latest`;
    try {
      const { data: have } = await supabase.from('listings').select('id').like('id', `orc-${org.key}-%`);
      const saved = new Set((have || []).map((r: { id: string }) => r.id));

      // deno-lint-ignore no-explicit-any
      const african: any[] = [];
      const onBoard = new Set<string>();
      let total = 0, listOk = true;
      for (let offset = 0; offset < 3000; offset += PAGE) {
        const url = `${api}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList&finder=findReqs;siteNumber=${org.site},facetsList=NONE,limit=${PAGE},sortBy=POSTING_DATES_DESC,offset=${offset}`;
        const res = await fetch(url, { headers: HEADERS });
        if (!res.ok) { console.warn(`[oracle-scraper] ${org.name}: list HTTP ${res.status}`); listOk = false; break; }
        const item = (await res.json())?.items?.[0];
        if (offset === 0) total = item?.TotalJobsCount ?? 0;
        const reqs = item?.requisitionList ?? [];
        for (const r of reqs) {
          onBoard.add(`orc-${org.key}-${r.Id}`);
          if (!AFRICA_ISO.has(r.PrimaryLocationCountry)) { skipped++; continue; }
          if (saved.has(`orc-${org.key}-${r.Id}`)) { known++; continue; }
          african.push(r);
        }
        if (reqs.length < PAGE || offset + PAGE >= total) break;
        await sleep(200);
      }
      console.log(`[oracle-scraper] ${org.name}: ${total} open roles, ${african.length} new in Africa`);
      if (listOk && onBoard.size >= total) closed += await closeMissing(supabase, `orc-${org.key}-`, onBoard);

      for (const r of african) {
        if (Date.now() - started > BUDGET_MS) { outOfTime = true; break; }
        await sleep(250);
        const dr = await fetch(`${api}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${r.Id}%22,siteNumber=${org.site}`, { headers: HEADERS });
        if (!dr.ok) { console.warn(`[oracle-scraper] ${org.name} ${r.Id}: HTTP ${dr.status}`); errors++; continue; }
        const d = (await dr.json())?.items?.[0];
        if (!d) { errors++; continue; }

        const deadline = d.ExternalPostedEndDate ? String(d.ExternalPostedEndDate).slice(0, 10) : null;
        if (deadline && deadline < today) { skipped++; continue; }

        const title = String(d.Title || r.Title || '').trim();
        const bodyText = stripHtml([d.ExternalDescriptionStr, d.ExternalResponsibilitiesStr, d.ExternalQualificationsStr].filter(Boolean).join('\n\n'));
        const { description, salary } = await summariseJob(title, org.name, bodyText);
        const result = await saveListing(supabase, {
          id: `orc-${org.key}-${r.Id}`,
          title,
          organisation: org.name,
          type: mapType(title, `${d.JobSchedule || ''} ${d.ContractType || ''} ${d.WorkerType || ''}`),
          sector: org.sector || mapSector(`${title} ${bodyText.slice(0, 800)}`),
          location: r.PrimaryLocation || d.PrimaryLocation || r.PrimaryLocationCountry,
          country: r.PrimaryLocationCountry,
          deadline,
          posted: d.ExternalPostedStartDate ? String(d.ExternalPostedStartDate).slice(0, 10) : today,
          salary, description,
          apply_url: `https://${org.host}/hcmUI/CandidateExperience/en/sites/${org.site}/job/${r.Id}`,
          org_domain: org.domain,
          source: 'Oracle',
        }, { submitSalary: true });
        if (result === 'inserted') inserted++; else if (result === 'updated') updated++; else errors++;
      }
    } catch (err) {
      console.warn(`[oracle-scraper] ${org.name} failed:`, (err as Error).message);
    }
  }

  console.log(`[oracle-scraper] Done. Inserted ${inserted}, updated ${updated}, already saved ${known}, closed ${closed}, skipped ${skipped}, errors ${errors}${outOfTime ? ' (stopped for time; next run carries on)' : ''}`);
  return Response.json({ inserted, updated, known, closed, skipped, errors, outOfTime });
});
