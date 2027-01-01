/**
 * Save a scraped listing without clobbering live data: new listings are
 * inserted with zeroed counters; existing ones are refreshed but keep their
 * posted date, views and apply_clicks.
 */
import { trySubmitSalary } from './currency.ts';

export interface ScrapedListing {
  id: string; title: string; organisation: string; type: string; sector: string;
  location: string; country: string | null; deadline: string | null; posted: string;
  salary: string; description: string; apply_url: string; org_domain: string; source: string;
}

// deno-lint-ignore no-explicit-any
export async function saveListing(supabase: any, l: ScrapedListing, opts: { submitSalary: boolean }): Promise<'inserted' | 'updated' | 'error'> {
  const { data: existing } = await supabase.from('listings').select('id').eq('id', l.id).maybeSingle();
  if (existing) {
    const { posted: _posted, ...fresh } = l;
    const { error } = await supabase.from('listings').update(fresh).eq('id', l.id);
    if (error) { console.error(`[saveListing] update ${l.id}: ${error.message}`); return 'error'; }
    return 'updated';
  }
  const { error } = await supabase.from('listings').insert({
    ...l, experience: null, views: 0, apply_clicks: 0, paid_listing: false,
  });
  if (error) { console.error(`[saveListing] insert ${l.id}: ${error.message}`); return 'error'; }
  // Salary Intelligence: once per listing, and only for Africa-based pay
  if (opts.submitSalary && l.country) {
    await trySubmitSalary(supabase, {
      company: l.organisation, position: l.title, salaryText: l.salary,
      experienceText: null, sector: l.sector, country: l.country,
    });
  }
  return 'inserted';
}

/**
 * Close roles that have disappeared from an employer's job board.
 * For boards without closing dates (Jobvite, some Workday and Oracle roles):
 * a saved role with the given id prefix that is no longer on the board gets
 * yesterday as its deadline, so it leaves the site. Safety check: nothing is
 * closed if the board looks broken (empty, or most saved roles missing at once).
 */
// deno-lint-ignore no-explicit-any
export async function closeMissing(supabase: any, prefix: string, onBoard: Set<string>): Promise<number> {
  if (onBoard.size === 0) return 0;
  const { data } = await supabase.from('listings').select('id, deadline').like('id', `${prefix}%`);
  const today = new Date().toISOString().slice(0, 10);
  const open = (data || []).filter((r: { deadline: string | null }) => !r.deadline || r.deadline >= today);
  const gone = open.filter((r: { id: string }) => !onBoard.has(r.id));
  if (open.length >= 5 && gone.length > open.length * 0.6) {
    console.warn(`[closeMissing] ${prefix}: ${gone.length} of ${open.length} missing, not closing (board may be down)`);
    return 0;
  }
  if (!gone.length) return 0;
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const { error } = await supabase.from('listings').update({ deadline: yesterday }).in('id', gone.map((r: { id: string }) => r.id));
  if (error) { console.error(`[closeMissing] ${prefix}: ${error.message}`); return 0; }
  return gone.length;
}
