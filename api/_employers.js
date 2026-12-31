/**
 * Employer directory data: every organisation that has posted on afrorama,
 * built from the listings table (public columns only).
 *
 * Name variants are grouped under one slug: "ALIMA" and "ALIMA (The Alliance
 * for International Medical Action)" are the same employer. The page shows
 * the most-used spelling.
 */

const fs = require('fs');
const path = require('path');
const { supa, slugify, todayISO } = require('./_shared');

const PAGE = 1000;
const MIN_LISTINGS = 3;        // fewer than this: page exists but is not indexed or listed
const CACHE_MS = 60 * 60 * 1000;

// Job-platform hosts: an org_domain on one of these is not the employer's own site
const ATS_HOST = /(workable|greenhouse|lever|ashbyhq|smartrecruiters|bamboohr|myworkdayjobs|workday|oraclecloud|successfactors|jobvite|hrmanager|current-vacancies|recruitee|teamtailor|breezy|applytojob|80000hours|reliefweb|linkedin|icims|taleo)\./i;

// Checked organisation → website list the homepage uses for logos
let ORG_DOMAINS = {};
try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'org-domains.js'), 'utf8');
  ORG_DOMAINS = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1).replace(/,\s*}$/, '}'));
} catch (err) {
  console.error('[employers] could not read org-domains.js:', err.message);
}

// "ALIMA (The Alliance …)" → "alima"; "Plan International Kenya" stays its own employer
function employerSlug(name) {
  const base = String(name || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+[–-]\s+ETS$/i, '').trim();
  return slugify(base || name);
}

function domainFor(names, rowDomains) {
  for (const n of names) if (ORG_DOMAINS[n]) return ORG_DOMAINS[n];
  for (const d of rowDomains) {
    const host = String(d || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();
    if (host && !ATS_HOST.test(host)) return host.replace(/^www\./, '');
  }
  return '';
}

let cache = null;

async function loadEmployers() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;

  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const page = await supa(
      'listings?select=organisation,title,country,type,created_at,deadline,org_domain' +
      '&or=(paid_listing.eq.false,payment_confirmed.eq.true)' +
      `&order=created_at.desc&offset=${from}&limit=${PAGE}`
    );
    rows.push(...page);
    if (page.length < PAGE) break;
  }

  // The site treats a listing without a deadline as live for 30 days
  const today = todayISO();
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString();
  const bySlug = new Map();
  for (const r of rows) {
    const name = (r.organisation || '').trim();
    if (!name || name.length > 90 || /^(confidential|anonymous|n\/a|-)$/i.test(name)) continue;
    const slug = employerSlug(name);
    let e = bySlug.get(slug);
    if (!e) {
      e = { slug, names: new Map(), domains: new Set(), roles: new Set(), total: 0, live: 0, countries: new Map(), types: new Map(), first: r.created_at, last: r.created_at };
      bySlug.set(slug, e);
    }
    e.names.set(name, (e.names.get(name) || 0) + 1);
    if (r.org_domain) e.domains.add(r.org_domain);
    // The same role re-posted (or posted under two spellings) counts once
    const roleKey = `${(r.title || '').trim().toLowerCase()}|${r.country || ''}`;
    if (e.roles.has(roleKey)) continue;
    e.roles.add(roleKey);
    e.total++;
    const live = r.deadline ? r.deadline >= today : r.created_at >= monthAgo;
    if (live) e.live++;
    if (r.country) e.countries.set(r.country, (e.countries.get(r.country) || 0) + 1);
    if (r.type) e.types.set(r.type, (e.types.get(r.type) || 0) + 1);
    if (r.created_at < e.first) e.first = r.created_at;
    if (r.created_at > e.last) e.last = r.created_at;
  }

  const employers = [...bySlug.values()].map(e => {
    const names = [...e.names.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    return {
      slug: e.slug,
      name: names[0],
      names,
      domain: domainFor(names, e.domains),
      total: e.total,
      live: e.live,
      countries: [...e.countries.entries()].sort((a, b) => b[1] - a[1]),
      types: [...e.types.entries()].sort((a, b) => b[1] - a[1]),
      first: e.first,
      last: e.last,
      listed: e.total >= MIN_LISTINGS || e.live > 0,
      indexable: e.total >= MIN_LISTINGS,
    };
  }).sort((a, b) => b.live - a.live || b.total - a.total || a.name.localeCompare(b.name));

  cache = { at: Date.now(), data: employers };
  return employers;
}

const LISTING_COLUMNS = 'id,title,organisation,type,location,country,deadline,posted,created_at,paid_listing';

// Every listing for one employer (all name variants), newest first
async function loadEmployerListings(employer) {
  const rows = await fetchEmployerListings(employer);
  const seen = new Set();
  return rows.filter(j => {
    const k = `${(j.title || '').trim().toLowerCase()}|${j.country || ''}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}

async function fetchEmployerListings(employer) {
  const names = employer.names.map(n => `"${n.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',');
  return supa(
    `listings?select=${LISTING_COLUMNS}&organisation=in.(${encodeURIComponent(names)})` +
    '&or=(paid_listing.eq.false,payment_confirmed.eq.true)&order=created_at.desc&limit=500'
  );
}

function logoUrl(domain, size = 128) {
  return domain
    ? `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${encodeURIComponent(domain)}&size=${size}`
    : '';
}

function initials(name) {
  return String(name || '').replace(/\([^)]*\)/g, '').split(/\s+/).filter(w => /^[A-Za-zÀ-ÿ]/.test(w))
    .slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
}

module.exports = { loadEmployers, loadEmployerListings, employerSlug, logoUrl, initials, MIN_LISTINGS };
