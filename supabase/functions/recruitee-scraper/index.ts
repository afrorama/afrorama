/**
 * Afrorama — recruitee-scraper Edge Function
 * Handles: Recruitee (api/offers) + Pinpoint HQ (jobs.json)
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { trySubmitSalary } from '../_shared/currency.ts';
import { cronOnly } from '../_shared/cron.ts';
import { closeMissing } from '../_shared/listings.ts';
import { africanIsoIn } from '../_shared/africa.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const DISCLAIMER = '\n\n─────────────────────────────────────\nThis summary is automatically generated for quick reference. For the complete and authoritative job description, please view the original posting.';

// Recruitee orgs — subdomain.recruitee.com
const RECRUITEE_ORGS: { subdomain: string; name: string; country: string }[] = [
  { subdomain: 'adamsmithinternational1', name: 'Adam Smith International', country: 'KE' },
  { subdomain: 'medecinssansfrontiereswaca', name: 'Médecins Sans Frontières', country: 'CI' },
  { subdomain: 'msf', name: 'Médecins Sans Frontières', country: 'CH' },
  { subdomain: 'europeanforestinstitute', name: 'European Forest Institute', country: 'KE' },
  { subdomain: 'crisisgroup', name: 'International Crisis Group', country: 'KE' },
];

// Pinpoint HQ orgs — subdomain.pinpointhq.com
// country:       fallback ISO for African-located roles with no clearer country
// remoteCountry: ISO stored for fully remote roles (the org's hiring base), or
//                null to skip remote roles. Remote roles are imported as "Remote".
// sector:        overrides the department-based sector guess
const PINPOINT_ORGS: { subdomain: string; name: string; country: string; remoteCountry: string | null; sector?: string }[] = [
  { subdomain: 'medic', name: 'Medic', country: 'KE', remoteCountry: 'KE' },
  { subdomain: 'impactassets', name: 'ImpactAssets', country: 'US', remoteCountry: 'US', sector: 'Finance & Economics' },
];

const AFRICA_ISO = new Set([
  'KE','ZA','NG','SN','ET','GH','TZ','UG','RW','ZM','MZ','MW','ZW','BW','NA',
  'CM','CI','BF','ML','NE','TD','SD','SS','SO','CD','CG','AO','BJ','BI','CV',
  'CF','KM','DJ','EG','GQ','ER','SZ','GA','GM','GN','GW','LS','LR','LY','MG',
  'MR','MU','MA','ST','SL','TG','TN',
]);

const AFRICA_NAMES_LOWER = new Set([
  'kenya','south africa','nigeria','senegal','ethiopia','ghana','tanzania',
  'uganda','rwanda','zambia','mozambique','malawi','zimbabwe','botswana',
  'namibia','cameroon',"côte d'ivoire",'ivory coast','burkina faso','mali',
  'niger','chad','sudan','south sudan','somalia',
  'democratic republic of the congo','dr congo','congo','angola','benin',
  'burundi','cabo verde','cape verde','central african republic','comoros',
  'djibouti','egypt','equatorial guinea','eritrea','eswatini','gabon',
  'gambia','guinea','guinea-bissau','lesotho','liberia','libya','madagascar',
  'mauritania','mauritius','morocco','sierra leone','togo','tunisia','africa',
]);

function isAfrican(countryCode: string, countryName: string, location: string, fallback: string): string | null {
  // ISO2 check (Recruitee uses country_code)
  if (countryCode && AFRICA_ISO.has(countryCode.toUpperCase())) return countryCode.toUpperCase();
  // Name check
  const text = [countryName, location].join(' ').toLowerCase();
  for (const name of AFRICA_NAMES_LOWER) {
    // The real country when it can be read, else the organisation's own
    if (text.includes(name)) return africanIsoIn(text) || fallback;
  }
  return null;
}

const SECTOR_MAP: Record<string, string> = {
  'engineering':'Innovation & Technology','technology':'Innovation & Technology',
  'software':'Innovation & Technology','data':'Innovation & Technology',
  'finance':'Finance & Economics','accounting':'Finance & Economics',
  'health':'Health','medical':'Health',
  'education':'Education',
  'program':'Governance & Public Policy','programme':'Governance & Public Policy',
  'policy':'Governance & Public Policy','research':'Governance & Public Policy',
  'communications':'Governance & Public Policy','marketing':'Governance & Public Policy',
  'operations':'Governance & Public Policy',
  'agriculture':'Agriculture & Food Security','food':'Agriculture & Food Security',
  'environment':'Climate & Environment','climate':'Climate & Environment',
  'gender':'Gender & Social Inclusion',
  'legal':'Human Rights','human rights':'Human Rights',
};

function mapSector(dept: string): string {
  if (!dept) return 'Governance & Public Policy';
  const lower = dept.toLowerCase();
  for (const [key, val] of Object.entries(SECTOR_MAP)) { if (lower.includes(key)) return val; }
  return 'Governance & Public Policy';
}

function stripHtml(html: string): string {
  return (html || '')
    .replace(/<\/?(li|p|br|h[1-6]|div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

// Uses real lines from the actual posting rather than fabricated, generic
// "responsibilities" — when AI summarisation isn't available, it's more
// honest to show less than to invent content that didn't come from the org.
function fallbackDesc(bodyText: string, org: string): string {
  const lines = (bodyText || '')
    .split('\n')
    .map(l => l.trim().replace(/^[-•*–·]\s*/, ''))
    .filter(l => l.length > 30)
    .slice(0, 3);
  if (lines.length === 0) {
    return `${org} has posted this opportunity, but the description could not be automatically summarised. Please view the original posting for full details.${DISCLAIMER}`;
  }
  return lines.map(l => `• ${l.charAt(0).toUpperCase() + l.slice(1)}`).join('\n') + DISCLAIMER;
}

async function formatWithClaude(title: string, org: string, description: string): Promise<{ description: string; salary: string }> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey || !description || description.length < 80) return { description: fallbackDesc(description, org), salary: 'See listing' };
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001', max_tokens: 400,
        messages: [{ role: 'user', content: `You are writing a job summary for afrorama, Africa's social impact job board. Format the job description below in British English.\n\nTask 1 — Write exactly 5 bullet points:\n- Bullet 1 must be drawn directly from the opening or overview\n- Bullets 2–5 begin with a strong imperative verb\n- Concise and action-oriented, British English spelling\n\nTask 2 — Extract salary or compensation (be thorough): look for ANY clue — explicit figures, UN/NGO grades (P3, G5, Band C), qualitative terms (Competitive, Market-related, Commensurate with experience), allowances or stipends. Only write none if there is absolutely zero mention of pay, salary, grade, or compensation\n\nJob: ${title} at ${org}\n\nDescription:\n${description.slice(0, 2000)}\n\nReturn:\nBULLETS:\n• [bullet 1]\n• [bullet 2]\n• [bullet 3]\n• [bullet 4]\n• [bullet 5]\nSALARY: [salary or none]` }],
      }),
    });
    if (!res.ok) return { description: fallbackDesc(description, org), salary: 'See listing' };
    const data = await res.json() as { content: { text: string }[] };
    const raw = data.content?.[0]?.text?.trim() || '';
    const bullets = raw.match(/BULLETS:\s*([\s\S]*?)(?=SALARY:|$)/i)?.[1]?.trim() || fallbackDesc(description, org);
    const salaryRaw = raw.match(/SALARY:\s*(.+)/i)?.[1]?.trim() || 'none';
    return { description: bullets + DISCLAIMER, salary: salaryRaw.toLowerCase() === 'none' ? 'See listing' : salaryRaw };
  } catch { return { description: fallbackDesc(description, org), salary: 'See listing' }; }
}

Deno.serve(async (req: Request) => {
  // Only your scheduled jobs may run this (see _shared/cron.ts)
  const denied = await cronOnly(req); if (denied) return denied;
  console.log('[recruitee-scraper] Starting...');

  try {
  let totalImported = 0, totalSkipped = 0, totalClosed = 0;

  // ── Recruitee ────────────────────────────────────────────────────
  for (const org of RECRUITEE_ORGS) {
    await new Promise(r => setTimeout(r, 300));
    try {
      const res = await fetch(`https://${org.subdomain}.recruitee.com/api/offers`, {
        headers: { 'Accept': 'application/json', 'User-Agent': 'Afrorama/1.0' },
      });
      if (!res.ok) { console.warn(`[recruitee-scraper] ${org.name}: HTTP ${res.status}`); continue; }

      const json = await res.json() as any;
      const offers: any[] = json?.offers || [];
      console.log(`[recruitee-scraper] ${org.name}: ${offers.length} offers`);
      // The list shows every open job, so roles we saved that are no longer on it have closed.
      if (Array.isArray(json?.offers)) {
        totalClosed += await closeMissing(supabase, `rt-${org.subdomain}-`,
          new Set(offers.map((o: any) => `rt-${org.subdomain}-${o.id ? String(o.id) : o.guid || ''}`)));
      }

      for (const offer of offers) {
        const iso = isAfrican(offer.country_code || '', offer.country || '', offer.location || '', org.country);
        if (!iso) continue;

        const jobId   = offer.id ? String(offer.id) : offer.guid || '';
        if (!jobId) continue;

        const title    = offer.title || 'Untitled';
        const dept     = offer.department || offer.category_code || '';
        const applyUrl = offer.careers_apply_url || offer.careers_url || `https://${org.subdomain}.recruitee.com/o/${offer.slug}`;
        const posted   = offer.published_at?.slice(0, 10) || new Date().toISOString().split('T')[0];
        const deadline = offer.close_at?.slice(0, 10) || null;
        if (deadline && new Date(deadline) < new Date()) {
          console.log(`[recruitee-scraper] ${org.name} job ${jobId}: skipping expired posting (closed ${deadline})`);
          continue;
        }
        const bodyText = stripHtml(offer.description || '');
        const { description, salary } = await formatWithClaude(title, org.name, bodyText);

        const result = await supabase.from('listings').upsert({
          id: `rt-${org.subdomain}-${jobId}`, title, organisation: org.name, type: 'jobs',
          sector: mapSector(dept), location: offer.city || offer.location || iso,
          country: iso, deadline, posted, salary, description, apply_url: applyUrl,
          experience: offer.experience_code || null, org_domain: `${org.subdomain}.recruitee.com`,
          source: 'Recruitee', views: 0, apply_clicks: 0, paid_listing: false,
        }, { onConflict: 'id', ignoreDuplicates: false });

        if (result?.error) { console.error(`[recruitee-scraper] Upsert error: ${result.error.message}`); totalSkipped++; }
        else totalImported++;

        await trySubmitSalary(supabase, {
          company: org.name, position: title, salaryText: salary,
          experienceText: offer.experience_code || null, sector: mapSector(dept), country: iso,
        });

        await new Promise(r => setTimeout(r, 150));
      }
    } catch (err) { console.warn(`[recruitee-scraper] ${org.name} failed:`, (err as Error).message); }
  }

  // ── Pinpoint HQ ──────────────────────────────────────────────────
  for (const org of PINPOINT_ORGS) {
    await new Promise(r => setTimeout(r, 300));
    try {
      const res = await fetch(`https://${org.subdomain}.pinpointhq.com/jobs.json`, {
        headers: { 'Accept': 'application/json', 'User-Agent': 'Afrorama/1.0' },
      });
      if (!res.ok) { console.warn(`[recruitee-scraper] Pinpoint ${org.name}: HTTP ${res.status}`); continue; }

      const json = await res.json() as any;
      const jobs: any[] = json?.data || json?.jobs || (Array.isArray(json) ? json : []);
      console.log(`[recruitee-scraper] Pinpoint ${org.name}: ${jobs.length} jobs`);
      if (jobs.length) {
        totalClosed += await closeMissing(supabase, `pp-${org.subdomain}-`,
          new Set(jobs.map((j: any) => `pp-${org.subdomain}-${j.id}`)));
      }
      if (jobs[0]) console.log(`[recruitee-scraper] Pinpoint first item keys:`, Object.keys(jobs[0]).join(', '));

      for (const job of jobs) {
        const locRaw   = String(job.location?.name || job.location?.city || '').trim();
        const isRemote = job.workplace_type === 'remote' || /remote/i.test(locRaw);
        const africanIso = isAfrican('', '', `${locRaw} ${job.title || ''}`, org.country);
        let iso: string, location: string;
        if (africanIso) { iso = africanIso; location = locRaw || iso; }
        else if (isRemote && org.remoteCountry) { iso = org.remoteCountry; location = 'Remote'; }
        else continue; // not Africa-based and not remote — skip

        const jobId  = String(job.id || '');
        if (!jobId) continue;

        const deadline = job.deadline_at ? String(job.deadline_at).slice(0, 10) : null;
        if (deadline && deadline < new Date().toISOString().slice(0, 10)) continue;

        const title    = String(job.title || 'Untitled').trim();
        const applyUrl = job.url || `https://${org.subdomain}.pinpointhq.com/en/jobs/${jobId}`;
        // Pinpoint splits the posting into sections; salary is often only in benefits
        const bodyText = stripHtml([
          job.description,
          job.key_responsibilities && `${job.key_responsibilities_header || 'Key responsibilities'}\n${job.key_responsibilities}`,
          job.skills_knowledge_expertise && `${job.skills_knowledge_expertise_header || 'Requirements'}\n${job.skills_knowledge_expertise}`,
          job.benefits && `${job.benefits_header || 'Benefits'}\n${job.benefits}`,
        ].filter(Boolean).join('\n'));
        // The summariser only reads the first ~2,000 chars and pay usually sits at
        // the end (benefits), so carry the pay line into that window
        const payLine = bodyText.split('\n').find(l =>
          /salary|compensation|\bpay\b|stipend|remuneration/i.test(l) &&
          /(?:[$€£]|\b(?:USD|EUR|GBP|KES|ZAR|NGN|GHS|UGX|TZS|RWF)\s?)\d[\d,.]*/i.test(l));
        const summaryText = payLine && !bodyText.slice(0, 1700).includes(payLine)
          ? `${bodyText.slice(0, 1700)}\n\nCompensation: ${payLine.trim()}`
          : bodyText;
        const { description, salary: summarySalary } = await formatWithClaude(title, org.name, summaryText);
        const salary = job.compensation_visible && job.compensation_minimum
          ? `${job.compensation_currency || ''} ${job.compensation_minimum}${job.compensation_maximum ? `–${job.compensation_maximum}` : ''}${job.compensation_frequency ? ` / ${job.compensation_frequency}` : ''}`.trim()
          : payLine ? payLine.trim() : summarySalary; // employer's own wording — the summariser can mangle currencies
        const dept   = typeof job.department === 'string' ? job.department : (job.department?.name || '');
        const sector = org.sector || mapSector(`${dept} ${title}`);
        const t      = `${title} ${job.employment_type_text || ''}`.toLowerCase();
        const type   = /intern|trainee/.test(t) ? 'internship' : /fellow/.test(t) ? 'capacity' : /consultan|contractor/.test(t) ? 'consultancy' : 'jobs';

        const result = await supabase.from('listings').upsert({
          id: `pp-${org.subdomain}-${jobId}`, title, organisation: org.name, type,
          sector, location, country: iso, deadline,
          posted: job.published_at?.slice(0, 10) || new Date().toISOString().split('T')[0],
          salary, description, apply_url: applyUrl,
          experience: null, org_domain: `${org.subdomain}.pinpointhq.com`,
          source: 'Pinpoint', views: 0, apply_clicks: 0, paid_listing: false,
        }, { onConflict: 'id', ignoreDuplicates: false });

        if (result?.error) { console.error(`[recruitee-scraper] Upsert error: ${result.error.message}`); totalSkipped++; }
        else totalImported++;

        // Salary Intelligence is Africa pay data — skip remote roles hired from elsewhere
        if (africanIso) {
          await trySubmitSalary(supabase, {
            company: org.name, position: title, salaryText: salary,
            experienceText: null, sector, country: iso,
          });
        }

        await new Promise(r => setTimeout(r, 150));
      }
    } catch (err) { console.warn(`[recruitee-scraper] Pinpoint ${org.name} failed:`, (err as Error).message); }
  }

  console.log(`[recruitee-scraper] Done. Imported: ${totalImported}, Skipped: ${totalSkipped}`);
  console.log(`[recruitee-scraper] Closed: ${totalClosed}`);
  return Response.json({ imported: totalImported, skipped: totalSkipped, closed: totalClosed });

  } catch (topErr) {
    console.error('[recruitee-scraper] UNCAUGHT:', (topErr as Error).message, (topErr as Error).stack);
    return Response.json({ error: (topErr as Error).message }, { status: 500 });
  }
});
