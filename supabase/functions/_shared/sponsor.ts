/**
 * Shared by admin-sponsors and submit-sponsor: the word limits, the checks
 * on a sponsored card, the logo upload and a small email helper.
 * The limits must match the ones in supabase/sponsors.sql and on the pages
 * (admin-sponsors.html, advertise.html).
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const LIMITS = { name: 40, headline: 60, body: 140, button_label: 20 };
export const LOGO_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const LOGO_MAX_BYTES = 500 * 1024;

// The site's own inbox (also used by report-listing)
export const AFRORAMA_INBOX = ['hello', 'afrorama.org'].join('@');

export type SponsorIn = {
  id?: string; name?: string; logo_url?: string | null; headline?: string; body?: string;
  button_label?: string; link?: string; starts_on?: string; ends_on?: string;
  paused?: boolean; newsletter?: boolean; price_usd?: number | string | null; notes?: string | null;
  contact_email?: string;
};

export const clean = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
export const escHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Checks the card's words, link and dates. Returns a clean row, or the problems in plain English. */
export function validateCard(s: SponsorIn): { row?: Record<string, unknown>; errors: string[] } {
  const errors: string[] = [];
  const row: Record<string, unknown> = {
    name: clean(s.name), headline: clean(s.headline), body: clean(s.body),
    button_label: clean(s.button_label), link: clean(s.link),
    starts_on: clean(s.starts_on), ends_on: clean(s.ends_on),
    logo_url: s.logo_url ? clean(s.logo_url) : null,
  };
  const label: Record<string, string> = { name: 'Company name', headline: 'Headline', body: 'Sentence', button_label: 'Button label' };
  for (const [k, max] of Object.entries(LIMITS)) {
    const v = row[k] as string;
    if (!v) errors.push(`${label[k]} is missing.`);
    else if (v.length > max) errors.push(`${label[k]} is ${v.length} characters; the limit is ${max}.`);
  }
  try {
    const u = new URL(row.link as string);
    if (u.protocol !== 'https:') errors.push('The link must start with https://');
  } catch { errors.push('The link is not a valid web address.'); }
  const d = /^\d{4}-\d{2}-\d{2}$/;
  if (!d.test(row.starts_on as string)) errors.push('Start date is missing.');
  if (!d.test(row.ends_on as string)) errors.push('End date is missing.');
  if (!errors.length && (row.ends_on as string) < (row.starts_on as string)) errors.push('The end date is before the start date.');
  if (row.logo_url && !/^https:\/\//.test(row.logo_url as string)) errors.push('The logo address must start with https://');
  return errors.length ? { errors } : { row, errors };
}

/** Saves a base64 logo in the public sponsor-logos folder and returns its address. */
export async function uploadLogo(supabase: SupabaseClient, name: string, type: string, data: string) {
  const ext = LOGO_TYPES[type];
  if (!ext) return { error: 'The logo must be a PNG, JPG or WebP image.' };
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0)); } catch { return { error: 'The logo file could not be read.' }; }
  if (bytes.length > LOGO_MAX_BYTES) return { error: 'The logo is too big: keep it under 500 KB.' };
  const slug = clean(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'logo';
  const path = `${slug}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('sponsor-logos').upload(path, bytes, { contentType: type, upsert: false });
  if (error) return { error: error.message };
  const { data: pub } = supabase.storage.from('sponsor-logos').getPublicUrl(path);
  return { url: pub.publicUrl };
}

/** Sends one email through Resend. Logs instead when RESEND_API_KEY is not set. */
export async function sendEmail(to: string, subject: string, html: string) {
  const key = Deno.env.get('RESEND_API_KEY') || '';
  if (!key) { console.log(`[email] RESEND_API_KEY not set; would send "${subject}" to ${to}`); return; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `afrorama <${AFRORAMA_INBOX}>`, to, subject, html }),
  });
  if (!res.ok) console.error('[email] send failed:', await res.text());
}

export const SITE = 'https://www.afrorama.org';
