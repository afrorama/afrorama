/**
 * afrorama — server-rendered NGO jobs landing pages
 *
 * GET /ngo-jobs-:slug            (country or city, e.g. /ngo-jobs-kenya)
 * GET /social-impact-jobs-:slug  (sector, e.g. /social-impact-jobs-health)
 *
 * Serves ngo-jobs.html with the right title, description, canonical, heading
 * and a crawlable list of live roles already in the HTML, so search engines
 * see each page as its own page without running JavaScript. The page's own
 * script then takes over as before.
 *
 * The country, city and sector lists are read from ngo-jobs.html itself, so
 * there is only one place to edit them.
 */
const fs = require('fs');
const path = require('path');
const { SITE_URL, supa, jobPath, esc, isAfricaRole } = require('./_shared');
const { send } = require('./_layout');

const TEMPLATE = fs.readFileSync(path.join(__dirname, '..', 'ngo-jobs.html'), 'utf8');

function readConfig(name) {
  const m = TEMPLATE.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\n  \\});`));
  return m ? new Function(`return ${m[1]}`)() : {};
}
const COUNTRIES = readConfig('COUNTRIES');
const CITIES = readConfig('CITIES');
const SECTORS = readConfig('SECTORS');

const setAttr = (html, id, attr, value) =>
  html.replace(new RegExp(`(<[^>]*id="${id}"[^>]*?${attr}=")[^"]*(")`), `$1${esc(value)}$2`)
      .replace(new RegExp(`(<[^>]*${attr}=")[^"]*("[^>]*id="${id}")`), `$1${esc(value)}$2`);
const setText = (html, id, inner) =>
  html.replace(new RegExp(`(<([a-z0-9]+)[^>]*id="${id}"[^>]*>)[\\s\\S]*?(</\\2>)`), `$1${inner}$3`);

module.exports = async (req, res) => {
  const { kind, slug } = req.query || {};
  const cfg = kind === 'sector' ? SECTORS[slug] : (COUNTRIES[slug] || CITIES[slug]);
  if (!cfg) {
    res.statusCode = 404;
    return send(res, 404, TEMPLATE.replace('content="index, follow"', 'content="noindex"'), 'public, max-age=300');
  }

  const year = new Date().getUTCFullYear();
  let title, desc, h1, canonical, filter;
  if (kind === 'sector') {
    title = `${cfg.name} Jobs in Africa (${year}) | afrorama`;
    desc = `Live ${cfg.name.toLowerCase()} jobs across Africa: NGO, UN, foundation and social enterprise roles, updated daily. Free to apply on afrorama.`;
    h1 = `<span class="hl">${esc(cfg.name)}</span> jobs in Africa`;
    canonical = `${SITE_URL}/social-impact-jobs-${slug}`;
    filter = `sector=eq.${encodeURIComponent(cfg.name)}`;
  } else {
    const place = cfg.country ? `${cfg.name}, ${cfg.country}` : cfg.name;
    title = `NGO Jobs in ${place} (${year}) | afrorama`;
    desc = `Live NGO and social impact jobs in ${cfg.name}: development, humanitarian, UN and social enterprise roles, updated daily. Free to apply on afrorama.`;
    h1 = `NGO jobs in <span class="hl">${esc(cfg.name)}</span>`;
    canonical = `${SITE_URL}/ngo-jobs-${slug}`;
    filter = `country=eq.${cfg.iso}` + (cfg.country ? `&location=ilike.*${encodeURIComponent(cfg.name)}*` : '');
  }

  let jobs = [];
  try {
    jobs = (await supa(`rpc/get_active_listings?select=id,title,organisation,location,country,deadline,created_at&${filter}&order=created_at.desc&limit=40`))
      .filter(isAfricaRole).slice(0, 20);
  } catch (e) { console.error('[landing]', e.message); }

  const list = jobs.length
    ? `<ul class="seo-joblist">${jobs.map(j => `<li><a href="${esc(jobPath(j))}">${esc(j.title)}</a> · ${esc(j.organisation || '')}${j.location ? ` · ${esc(j.location)}` : ''}</li>`).join('')}</ul>`
    : '';
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'CollectionPage', name: title, url: canonical, description: desc, isPartOf: { '@id': `${SITE_URL}/#website` } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'afrorama', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Opportunities', item: `${SITE_URL}/opportunities` },
        { '@type': 'ListItem', position: 3, name: kind === 'sector' ? cfg.name : `NGO jobs in ${cfg.name}`, item: canonical },
      ] },
      { '@type': 'ItemList', itemListElement: jobs.map((j, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE_URL + jobPath(j) })) },
    ],
  }).replace(/</g, '\\u003c');

  let html = TEMPLATE;
  html = setText(html, 'meta-title', esc(title));
  html = setAttr(html, 'meta-desc', 'content', desc);
  html = setAttr(html, 'meta-canonical', 'href', canonical);
  html = setAttr(html, 'og-title', 'content', title);
  html = setAttr(html, 'og-desc', 'content', desc);
  html = setText(html, 'page-h1', h1);
  html = setText(html, 'page-desc', esc(cfg.desc || ''));
  html = setText(html, 'jobs-grid', list);
  html = html.replace('</head>', `  <meta property="og:url" content="${esc(canonical)}">\n  <script type="application/ld+json">${ld}</script>\n</head>`);
  send(res, 200, html, 'public, s-maxage=3600, stale-while-revalidate=86400');
};
