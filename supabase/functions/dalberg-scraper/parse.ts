/** Page-reading helpers for dalberg-scraper (kept apart so they can be tested) */
import { africanIsoIn } from '../_shared/africa.ts';
import { AFRICA_TEXT_ISO } from '../_shared/reliefweb.ts';
import { stripHtml } from '../_shared/summarise.ts';

export const AFRICAN_ISO = new Set(Object.values(AFRICA_TEXT_ISO));

export const clean = (s: string) => stripHtml(s).replace(/\s+/g, ' ').trim();

/** "5/1/2027" (day/month/year) to "2027-01-05" */
export function dmy(s: string | undefined): string | null {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** Raw inner HTML of a posting field, by the id HRsmart gives its value div */
export function field(html: string, idPart: string): string {
  const re = new RegExp(`<div[^>]+id="job_details_${idPart}[^"]*"[^>]*>([\\s\\S]*?)</div>\\s*</div>`, 'i');
  return html.match(re)?.[1] || '';
}

/** Location lines like "Nairobi, KE (multi-location)" that are in Africa */
export function africanLocations(locHtml: string): { label: string; iso: string }[] {
  return locHtml.split(/<br\s*\/?>/i).map(clean).filter(Boolean).flatMap(line => {
    const cc = line.match(/,\s*([A-Z]{2})\b/)?.[1];
    const iso = cc && AFRICAN_ISO.has(cc) ? cc : africanIsoIn(line);
    if (!iso) return [];
    return [{ label: line.replace(/\s*\(multi-location\)\s*/i, '').trim(), iso }];
  });
}


/** Rows of the openings table: opened date, posting id, title */
export function listRows(list: string): { opened: string | null; id: string; title: string }[] {
  return [...list.matchAll(/<tr>\s*<td>([^<]*)<\/td>[\s\S]*?href="\/hr\/ats\/Posting\/view\/(\d+)"[^>]*>\s*<span>([^<]*)<\/span>[\s\S]*?<\/tr>/gi)]
    .map(m => ({ opened: dmy(m[1]), id: m[2], title: clean(m[3]) }));
}

/** Plain text of the Job Description field (the last field of the form) */
export function descriptionText(html: string): string {
  const start = html.search(/id="job_details_ats_requisition_description"/i);
  if (start < 0) return '';
  const end = html.indexOf('</fieldset>', start);
  const part = html.slice(start, end > 0 ? end : undefined).replace(/^[^>]*>/, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  return stripHtml(part);
}
