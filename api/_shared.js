/**
 * Shared helpers for the server-rendered job pages (api/job.js) and the
 * job sitemap (api/sitemap-jobs.js). Files starting with _ are not routes.
 */

const SUPABASE_URL = 'https://vqchwioyhyiuunpyildz.supabase.co';
// Public (publishable) key — same one the website uses; only public columns are readable
const ANON_KEY = 'sb_publishable_HeGZfQZEDI_IR46a2Ezp-Q_tIUdhF6_';
const SITE_URL = 'https://www.afrorama.org';

const PUBLIC_COLUMNS =
  'id,title,organisation,type,sector,location,country,deadline,posted,salary,description,' +
  'requirements,apply_url,source,paid_listing,payment_confirmed,created_at,org_domain';

async function supa(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.json();
}

function slugify(s) {
  return String(s || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80).replace(/-+$/g, '') || 'job';
}

function jobPath(job) {
  return `/jobs/${encodeURIComponent(job.id)}/${slugify(`${job.title} ${job.organisation}`)}`;
}

function todayISO() { return new Date().toISOString().slice(0, 10); }

// Same as is_africa_role() in supabase/africa-only.sql
const AFRICA_ISO = new Set('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH ZZ'.split(' '));
const AFRICA_WORDS = /remote|africa|afrique|algeria|angola|benin|botswana|burkina|burundi|cabo verde|cape verde|cameroon|chad|comoros|congo|kinshasa|ivoire|ivory coast|djibouti|egypt|guinea|eritrea|eswatini|swaziland|ethiopia|gabon|gambia|ghana|kenya|lesotho|liberia|libya|madagascar|malawi|mali|mauritania|mauritius|morocco|mozambique|namibia|niger|nigeria|rwanda|sao tome|senegal|seychelles|sierra leone|somalia|sudan|tanzania|togo|tunisia|uganda|zambia|zimbabwe|sahel|horn of africa/i;
// Rule 5: the title mentions Africa ("Policy Analyst Africa" in Berlin)
const AFRICA_TITLE = /\bafric|\bafriq|\bsahel\b/i;
function isAfricaRole(job) {
  const c = String(job.country || '').toUpperCase();
  return !c || AFRICA_ISO.has(c) || AFRICA_WORDS.test(job.location || '') || AFRICA_TITLE.test(job.title || '');
}

// Same rule as get_active_listings()
function isActive(job) {
  const open = !job.deadline || job.deadline >= todayISO();
  const visible = !job.paid_listing || job.payment_confirmed;
  return open && visible && isAfricaRole(job);
}

let regionNames;
// Plain names where Intl's are awkward ("Congo - Kinshasa")
const COUNTRY_OVERRIDES = { CD: 'DR Congo', CG: 'Republic of the Congo', CI: "Côte d'Ivoire" };

function countryName(iso) {
  if (!iso) return '';
  if (COUNTRY_OVERRIDES[String(iso).toUpperCase()]) return COUNTRY_OVERRIDES[String(iso).toUpperCase()];
  try {
    regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(String(iso).toUpperCase()) || iso;
  } catch { return iso; }
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

module.exports = { isAfricaRole, SUPABASE_URL, ANON_KEY, SITE_URL, PUBLIC_COLUMNS, supa, slugify, jobPath, isActive, countryName, esc, todayISO };
