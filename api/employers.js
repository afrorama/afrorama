/**
 * afrorama — employer directory
 *
 *   GET /employers         → every organisation that hires through afrorama
 *   GET /employers/:slug   → one employer: open roles, where and what they hire
 *
 * (both rewritten here by vercel.json)
 *
 * Built entirely from our own listings, so every page has real, current
 * jobs behind it. Employers with fewer than 3 listings ever get a page
 * (job pages link to it) but stay out of Google and out of the directory.
 */

const { SITE_URL, esc, countryName, jobPath, todayISO } = require('./_shared');
const { page, send } = require('./_layout');
const { loadEmployers, loadEmployerListings, logoUrl, initials } = require('./_employers');

const TYPE_LABELS = { jobs: 'Jobs', internship: 'Internships & volunteering', consultancy: 'Consultancies', capacity: 'Fellowships & funding' };
const TYPE_ONE = { jobs: 'Job', internship: 'Internship', consultancy: 'Consultancy', capacity: 'Fellowship' };

const COUNTRY_PAGES = {
  KE: 'kenya', GH: 'ghana', NG: 'nigeria', RW: 'rwanda', UG: 'uganda', ZM: 'zambia', TZ: 'tanzania',
  ET: 'ethiopia', SN: 'senegal', MA: 'morocco', ZA: 'south-africa', CD: 'drc', SD: 'sudan',
  SS: 'south-sudan', TD: 'chad', MZ: 'mozambique', SO: 'somalia', ML: 'mali', CI: 'cote-divoire',
  CM: 'cameroon', BF: 'burkina-faso', MW: 'malawi',
};

const CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400';
const monthYear = iso => new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

function listOf(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function logo(e, size = 56) {
  const src = logoUrl(e.domain, 128);
  return `<span class="emp-logo" style="width:${size}px;height:${size}px">${src
    ? `<img src="${esc(src)}" alt="" loading="lazy" width="${size}" height="${size}" onerror="this.remove()">`
    : ''}<span>${esc(initials(e.name))}</span></span>`;
}

function placeLabel(job) {
  const loc = (job.location || '').trim();
  if (/remote/i.test(loc)) return 'Remote';
  const country = countryName(job.country);
  if (!loc || loc === '-' || /multiple/i.test(loc)) return country || 'Africa';
  return loc.toLowerCase().includes(country.toLowerCase()) ? loc : `${loc}, ${country}`;
}

const SHOW_FIRST = 12;

function postedAgo(j) {
  const days = Math.floor((Date.now() - new Date(j.created_at)) / 86400000);
  if (days <= 0) return 'Posted today';
  if (days === 1) return 'Posted yesterday';
  return `Posted ${days} days ago`;
}

function isLiveJob(j) {
  const today = todayISO();
  if (j.deadline) return j.deadline >= today;
  return new Date(j.created_at) >= new Date(Date.now() - 30 * 86400000);
}

const CSS = `
  .emp-page { padding: 40px 0 80px; }
  .emp-crumbs { font-size: .8rem; color: var(--gray-dark); margin-bottom: 18px; }
  .emp-crumbs a { color: var(--gray-dark); text-decoration: none; }
  .emp-crumbs a:hover { color: var(--dark); text-decoration: underline; }
  .emp-card { background: var(--white); border: 1px solid var(--line); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 28px; }
  .emp-logo { position: relative; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--line); border-radius: 12px; background: var(--gray-light); overflow: hidden; font-weight: 800; font-size: .8rem; color: var(--dark); }
  .emp-logo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #fff; padding: 6px; }
  .emp-h2 { font-family: 'Inter', system-ui, sans-serif; font-weight: 700; letter-spacing: -0.01em; font-size: 1.9rem; line-height: 1.05; margin: 0 0 14px; color: var(--dark); }
  .emp-label { font-size: .6875rem; font-weight: 800; text-transform: none; letter-spacing: 0; color: var(--gray-dark); margin: 0 0 10px; }

  /* Directory */
  .dir-head { background: var(--cream); color: var(--dark); border-radius: var(--radius-lg); padding: 44px 40px; margin-bottom: 28px; }
  .dir-head h1 { font-family: 'Inter', system-ui, sans-serif; font-weight: 700; letter-spacing: -0.01em; font-size: clamp(2.4rem, 5vw, 3.8rem); line-height: 1; margin: 0 0 14px; }
  .dir-head p { color: var(--dark-2); max-width: 620px; line-height: 1.65; margin: 0; }
  .dir-tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 18px; }
  .dir-tools input, .dir-tools select { font: inherit; font-size: .9rem; padding: 10px 14px; border: 1px solid var(--line); border-radius: 100px; background: #fff; color: var(--dark); }
  .dir-tools input { flex: 1; min-width: 220px; }
  .dir-tools label { display: inline-flex; align-items: center; gap: 8px; font-size: .88rem; font-weight: 600; cursor: pointer; }
  .dir-tools input[type=checkbox] { min-width: 0; width: 18px; height: 18px; accent-color: var(--dark); }
  .dir-count { font-size: .85rem; color: var(--gray-dark); margin: 0 0 16px; }
  .dir-grid { list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin: 0; padding: 0; }
  .dir-grid a { display: flex; gap: 14px; align-items: flex-start; height: 100%; background: #fff; border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 18px; text-decoration: none; color: var(--dark); transition: transform .12s, box-shadow .12s; }
  .dir-grid a:hover { transform: translateY(-2px); box-shadow: var(--shadow-hover); }
  .dir-grid strong { display: block; font-family: 'Sora', 'Inter', sans-serif; font-size: .95rem; line-height: 1.3; margin-bottom: 6px; }
  .dir-grid small { display: block; font-size: .78rem; color: var(--gray-dark); line-height: 1.5; }
  .dir-open { display: inline-block; font-size: .72rem; font-weight: 800; padding: 3px 9px; border-radius: 100px; background: var(--yellow); border: 1px solid var(--line); margin-bottom: 6px; }
  .dir-open.none { background: var(--gray-light); border-color: var(--gray-mid); color: var(--gray-dark); }
  .dir-empty { padding: 40px; text-align: center; color: var(--gray-dark); }
  .dir-cta { margin-top: 40px; display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; background: var(--yellow); }
  .dir-cta h2 { margin: 0 0 6px; }
  .dir-cta p { margin: 0; color: var(--dark-2); }

  /* Employer page */
  .emp-hero { display: flex; gap: 22px; align-items: center; margin-bottom: 28px; }
  .emp-hero h1 { font-size: clamp(1.6rem, 3.4vw, 2.4rem); font-weight: 800; letter-spacing: -.02em; line-height: 1.15; margin: 0 0 8px; color: var(--dark); }
  .emp-facts { font-size: .95rem; color: var(--dark-2); line-height: 1.6; margin: 0; }
  .emp-facts a { color: var(--dark); font-weight: 600; }
  .emp-stats { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--line); border-radius: var(--radius-md); margin-bottom: 32px; background: #fff; }
  .emp-stats > div { padding: 14px 18px; }
  .emp-stats > div + div { border-left: 1px solid var(--line); }
  .emp-stats dt { font-size: .6875rem; font-weight: 700; text-transform: none; letter-spacing: 0; color: var(--gray-dark); margin-bottom: 4px; }
  .emp-stats dd { font-family: 'Inter', system-ui, sans-serif; font-size: 2.2rem; line-height: 1; margin: 0; color: var(--dark); font-weight: 700;}
  .emp-layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 28px; align-items: start; }
  .emp-jobs { list-style: none; margin: 0; padding: 0; }
  .emp-jobs li + li { border-top: 1px solid var(--gray-mid); }
  .emp-jobs a { display: flex; justify-content: space-between; gap: 16px; padding: 14px 0; text-decoration: none; color: var(--dark); }
  .emp-jobs a:hover strong { text-decoration: underline; }
  .emp-jobs strong { display: block; font-size: .95rem; line-height: 1.35; }
  .emp-jobs small { display: block; font-size: .8rem; color: var(--gray-dark); margin-top: 3px; }
  .emp-jobs .deadline { flex-shrink: 0; font-size: .75rem; font-weight: 700; color: var(--gray-dark); white-space: nowrap; }
  .emp-jobs .deadline.urgent { color: #c0392b; }
  .emp-more summary { cursor: pointer; font-weight: 700; font-size: .9rem; padding: 14px 0 2px; border-top: 1px solid var(--gray-mid); list-style: none; }
  .emp-more summary::after { content: ' ↓'; }
  .emp-more[open] summary { display: none; }
  .emp-more .emp-jobs li:first-child { border-top: 1px solid var(--gray-mid); }
  .emp-past { columns: 2; column-gap: 28px; list-style: none; margin: 0; padding: 0; }
  .emp-past li { break-inside: avoid; font-size: .86rem; line-height: 1.4; padding: 6px 0; color: var(--dark-2); }
  .emp-past small { color: var(--gray-dark); }
  .emp-chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .emp-chips a, .emp-chips span { font-size: .8rem; font-weight: 600; padding: 5px 12px; border: 1px solid var(--line); border-radius: 100px; color: var(--dark); text-decoration: none; background: #fff; }
  .emp-chips a:hover { background: var(--yellow); }
  .emp-chips b { font-weight: 800; margin-left: 4px; }
  .emp-section + .emp-section { margin-top: 24px; }
  .emp-side { display: flex; flex-direction: column; gap: 20px; position: sticky; top: calc(var(--nav-h) + 16px); }
  .emp-side .emp-card { padding: 22px; box-shadow: var(--shadow-card); }
  .emp-side p { font-size: .88rem; line-height: 1.55; color: #444; margin: 0 0 14px; }
  .emp-side h3 { font-size: .8rem; font-weight: 800; letter-spacing: 0; text-transform: none; margin: 0 0 10px; color: var(--dark); }
  .emp-others { list-style: none; margin: 0; padding: 0; }
  .emp-others li + li { border-top: 1px solid var(--gray-light); }
  .emp-others a { display: flex; justify-content: space-between; gap: 10px; padding: 9px 0; font-size: .86rem; font-weight: 600; color: var(--dark); text-decoration: none; }
  .emp-others a:hover { text-decoration: underline; }
  .emp-others small { color: var(--gray-dark); font-weight: 600; white-space: nowrap; }
  .emp-none { padding: 18px 0 4px; color: var(--dark-2); line-height: 1.6; }

  @media (max-width: 960px) {
    .dir-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .emp-layout { grid-template-columns: 1fr; }
    .emp-side { position: static; }
  }
  @media (max-width: 600px) {
    .dir-head { padding: 30px 22px; }
    .dir-grid { grid-template-columns: 1fr; }
    .emp-card { padding: 20px; }
    .emp-hero { align-items: flex-start; gap: 14px; }
    .emp-stats dd { font-size: 1.7rem; }
    .emp-stats > div { padding: 10px 12px; }
    .emp-past { columns: 1; }
  }
`;

/* ------------------------------------------------------------------ */
/*  /employers                                                         */
/* ------------------------------------------------------------------ */

function directoryPage(employers) {
  const listed = employers.filter(e => e.listed);
  const hiring = listed.filter(e => e.live > 0).length;
  const countryCounts = new Map();
  listed.forEach(e => e.countries.forEach(([c]) => countryCounts.set(c, (countryCounts.get(c) || 0) + 1)));
  const countryOptions = [...countryCounts.entries()]
    .filter(([c]) => countryName(c) !== c)
    .sort((a, b) => countryName(a[0]).localeCompare(countryName(b[0])))
    .map(([c, n]) => `<option value="${esc(c)}">${esc(countryName(c))} (${n})</option>`).join('');

  const cards = listed.map(e => {
    const where = e.countries.slice(0, 3).map(([c]) => countryName(c));
    const more = e.countries.length - where.length;
    const search = [...e.names, e.domain].join(' ').toLowerCase();
    return `<li data-q="${esc(search)}" data-c="${esc(e.countries.map(([c]) => c).join(' '))}" data-live="${e.live}">
      <a href="/employers/${esc(e.slug)}">
        ${logo(e, 48)}
        <span>
          <strong>${esc(e.name)}</strong>
          <span class="dir-open${e.live ? '' : ' none'}">${e.live ? `${plural(e.live, 'open role')}` : 'No open roles'}</span>
          <small>${esc(listOf(where))}${more > 0 ? ` and ${more} more` : ''}</small>
          <small>${plural(e.total, 'role')} posted since ${esc(monthYear(e.first))}</small>
        </span>
      </a>
    </li>`;
  }).join('\n');

  const body = `<nav class="emp-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › Employers</nav>
    <header class="dir-head">
      <h1>Who's hiring in <span class="hl">social impact</span> across Africa</h1>
      <p>afrorama has listed roles from ${plural(listed.length, 'organisation')}, from international NGOs and UN agencies to local nonprofits and social enterprises. ${hiring.toLocaleString('en-GB')} of them are hiring right now. Each page shows their open roles, where they hire and what they usually look for.</p>
    </header>
    <div class="dir-tools" role="search">
      <input type="search" id="dir-q" placeholder="Search by name, e.g. Amref or refugee" aria-label="Search employers" autocomplete="off">
      <select id="dir-country" aria-label="Filter by country"><option value="">All countries</option>${countryOptions}</select>
      <label><input type="checkbox" id="dir-live"> Hiring now</label>
    </div>
    <p class="dir-count" id="dir-count" aria-live="polite">Showing all ${listed.length.toLocaleString('en-GB')} employers, most open roles first.</p>
    <ul class="dir-grid" id="dir-grid">
${cards}
    </ul>
    <p class="dir-empty" id="dir-empty" hidden>No employers match that. Try a shorter name.</p>
    <section class="emp-card dir-cta">
      <div>
        <h2 class="emp-h2">Hiring in Africa?</h2>
        <p>Post a role and it goes to the top of afrorama, into our weekly job alerts and onto your employer page.</p>
      </div>
      <a class="btn btn-dark" href="/post">Post a role</a>
    </section>
    <script>
    (function () {
      var q = document.getElementById('dir-q'), c = document.getElementById('dir-country'), l = document.getElementById('dir-live');
      var items = [].slice.call(document.querySelectorAll('#dir-grid > li'));
      var count = document.getElementById('dir-count'), empty = document.getElementById('dir-empty');
      function run() {
        var term = q.value.trim().toLowerCase(), country = c.value, live = l.checked, n = 0;
        items.forEach(function (li) {
          var ok = (!term || li.dataset.q.indexOf(term) > -1)
            && (!country || (' ' + li.dataset.c + ' ').indexOf(' ' + country + ' ') > -1)
            && (!live || li.dataset.live !== '0');
          li.hidden = !ok; if (ok) n++;
        });
        empty.hidden = n > 0;
        count.textContent = (term || country || live)
          ? n + (n === 1 ? ' employer matches.' : ' employers match.')
          : 'Showing all ' + items.length.toLocaleString('en-GB') + ' employers, most open roles first.';
      }
      q.addEventListener('input', run); c.addEventListener('change', run); l.addEventListener('change', run);
    })();
    </script>
    <div data-to-top hidden></div>`;

  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Social impact employers hiring in Africa',
    url: `${SITE_URL}/employers`,
    isPartOf: { '@id': `${SITE_URL}/#website` },
  }).replace(/</g, '\\u003c');

  return page({
    title: 'Social Impact Employers Hiring in Africa: NGOs, UN Agencies & Social Enterprises | afrorama',
    ogTitle: "Who's hiring in social impact across Africa",
    description: `${listed.length} NGOs, development agencies and social enterprises that hire in Africa, with their open roles, countries and hiring history. ${hiring} are hiring now.`,
    canonical: `${SITE_URL}/employers`,
    robots: 'index, follow',
    body, ld, css: CSS, mainClass: 'emp-page',
  });
}

/* ------------------------------------------------------------------ */
/*  /employers/:slug                                                   */
/* ------------------------------------------------------------------ */

function employerPage(e, listings, employers) {
  const live = listings.filter(isLiveJob).sort((a, b) => (a.paid_listing === b.paid_listing ? 0 : a.paid_listing ? -1 : 1));
  const past = listings.filter(j => !isLiveJob(j));
  const topCountries = e.countries.slice(0, 3).map(([c]) => countryName(c));
  const otherCountries = e.countries.length - topCountries.length;
  const mainType = e.types[0];
  const typeShare = mainType ? Math.round((mainType[1] / e.total) * 100) : 0;
  const site = e.domain ? `<a href="https://${esc(e.domain)}" target="_blank" rel="noopener">${esc(e.domain)}</a>` : '';

  // One plain, factual sentence built from the numbers
  const facts = [
    `${esc(e.name)} has posted ${plural(e.total, 'role')} on afrorama since ${esc(monthYear(e.first))}`,
    topCountries.length ? `, mostly in ${esc(listOf(topCountries))}${otherCountries > 0 ? ` (plus ${plural(otherCountries, 'other country', 'other countries')})` : ''}` : '',
    '.',
    mainType && e.types.length > 1 ? ` ${typeShare}% are ${esc(TYPE_LABELS[mainType[0]].toLowerCase())}.` : '',
  ].join('');

  const jobsHtml = live.length
    ? `<ul class="emp-jobs">${live.map((j, i) => {
        const days = j.deadline ? Math.ceil((new Date(`${j.deadline}T23:59:59Z`) - Date.now()) / 86400000) : null;
        return `${i === SHOW_FIRST && live.length > SHOW_FIRST + 2 ? `</ul><details class="emp-more"><summary>Show all ${live.length} open roles</summary><ul class="emp-jobs">` : ''}<li><a href="${esc(jobPath(j))}">
          <span><strong>${esc(j.title)}${j.paid_listing ? ' <span class="badge badge-featured">Featured</span>' : ''}</strong><small>${esc(TYPE_ONE[j.type] || 'Role')} · ${esc(placeLabel(j))}</small></span>
          <span class="deadline${days !== null && days <= 7 ? ' urgent' : ''}">${days === null ? postedAgo(j) : days <= 0 ? 'Closes today' : `${days} days left`}</span>
        </a></li>`;
      }).join('')}</ul>${live.length > SHOW_FIRST + 2 ? '</details>' : ''}`
    : `<p class="emp-none">No open roles right now. ${esc(e.name)} last posted in ${esc(monthYear(e.last))}. Set up a job alert and we'll email you when similar roles come up.</p>`;

  // Distinct past titles show what they usually hire for
  const seen = new Set();
  const pastTitles = past.filter(j => {
    const k = j.title.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 14);

  const countryChips = e.countries.slice(0, 12).map(([c, n]) => {
    const href = COUNTRY_PAGES[c] ? `/ngo-jobs-${COUNTRY_PAGES[c]}` : `/opportunities?country=${encodeURIComponent(c)}`;
    return `<a href="${href}">${esc(countryName(c))}<b>${n}</b></a>`;
  }).join('');
  const typeChips = e.types.map(([t, n]) => `<span>${esc(TYPE_LABELS[t] || t)}<b>${n}</b></span>`).join('');

  // Others hiring in their main country, for people browsing
  const mainCountry = e.countries[0]?.[0];
  const others = mainCountry
    ? employers.filter(o => o.slug !== e.slug && o.listed && o.live > 0 && o.countries.some(([c]) => c === mainCountry)).slice(0, 6)
    : [];

  const body = `<nav class="emp-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/employers">Employers</a> › ${esc(e.name)}</nav>
    <header class="emp-hero">
      ${logo(e, 80)}
      <div>
        <h1>${esc(e.name)} jobs in <span class="hl">Africa</span></h1>
        <p class="emp-facts">${facts}${site ? ` Website: ${site}` : ''}</p>
      </div>
    </header>
    <dl class="emp-stats">
      <div><dt>Open now</dt><dd>${live.length}</dd></div>
      <div><dt>Posted on afrorama</dt><dd>${e.total.toLocaleString('en-GB')}</dd></div>
      <div><dt>Countries</dt><dd>${e.countries.length}</dd></div>
    </dl>
    <div class="emp-layout">
      <div>
        <section class="emp-card emp-section" aria-labelledby="open-h">
          <h2 class="emp-h2" id="open-h">Open roles${live.length ? ` (${live.length})` : ''}</h2>
          ${jobsHtml}
        </section>
        ${countryChips ? `<section class="emp-card emp-section" aria-labelledby="where-h">
          <h2 class="emp-h2" id="where-h">Where they hire</h2>
          <p class="emp-label">Roles posted on afrorama, by country</p>
          <div class="emp-chips">${countryChips}</div>
          ${typeChips ? `<p class="emp-label" style="margin-top:20px">By type</p><div class="emp-chips">${typeChips}</div>` : ''}
        </section>` : ''}
        ${pastTitles.length ? `<section class="emp-card emp-section" aria-labelledby="past-h">
          <h2 class="emp-h2" id="past-h">Past roles listed on afrorama</h2>
          <p class="emp-label">Recent closed roles, to show what they usually look for</p>
          <ul class="emp-past">${pastTitles.map(j => `<li>${esc(j.title)} <small>· ${esc(countryName(j.country) || 'Africa')}, ${esc(new Date(j.created_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }))}</small></li>`).join('')}</ul>
        </section>` : ''}
      </div>
      <aside class="emp-side">
        <div class="emp-card">
          <h3>Get roles like these</h3>
          <p>A free weekly email with new roles in the countries and areas you pick.</p>
          <a class="btn btn-yellow btn-sm" href="/job-alerts">Set up job alerts</a>
        </div>
        <div class="emp-card">
          <h3>Work at ${esc(e.name)}?</h3>
          <p>Post your next role directly. It's pinned to the top of afrorama and sent to our job alert subscribers.</p>
          <a class="btn btn-outline btn-sm" href="/post">Post a role</a>
        </div>
        ${others.length ? `<div class="emp-card">
          <h3>Also hiring in ${esc(countryName(mainCountry))}</h3>
          <ul class="emp-others">${others.map(o => `<li><a href="/employers/${esc(o.slug)}">${esc(o.name)}<small>${o.live} open</small></a></li>`).join('')}</ul>
        </div>` : ''}
      </aside>
    </div>`;

  const org = { '@context': 'https://schema.org', '@type': 'Organization', name: e.name };
  if (e.domain) { org.url = `https://${e.domain}`; org.logo = logoUrl(e.domain, 128); }
  if (e.names.length > 1) org.alternateName = e.names.slice(1);
  const crumbs = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Employers', item: `${SITE_URL}/employers` },
      { '@type': 'ListItem', position: 3, name: e.name, item: `${SITE_URL}/employers/${e.slug}` },
    ],
  };
  const ldStr = o => JSON.stringify(o).replace(/</g, '\\u003c');

  const where = topCountries.length ? ` in ${listOf(topCountries)}` : ' across Africa';
  return page({
    title: `${e.name} Jobs in Africa${live.length ? `: ${live.length} Open Role${live.length === 1 ? '' : 's'}` : ''} | afrorama`,
    ogTitle: `${e.name} jobs in Africa`,
    description: live.length
      ? `${live.length} open ${live.length === 1 ? 'role' : 'roles'} at ${e.name}${where}. See where they hire, what they hire for and set up free job alerts.`
      : `${e.name} has posted ${e.total} roles on afrorama${where}. See what they hire for and get alerts when they post again.`,
    canonical: `${SITE_URL}/employers/${e.slug}`,
    robots: e.indexable ? 'index, follow' : 'noindex, follow',
    body, ld: [ldStr(org), ldStr(crumbs)], css: CSS, mainClass: 'emp-page',
  });
}

function notFound() {
  return page({
    title: 'Employer not found | afrorama',
    description: 'We could not find this employer on afrorama.',
    robots: 'noindex, follow',
    body: `<div class="emp-card" style="max-width:620px;margin:40px auto;text-align:center">
      <h1 class="emp-h2">We couldn't find that employer</h1>
      <p>They may not have posted on afrorama yet.</p>
      <p><a class="btn btn-yellow" href="/employers">See all employers</a></p>
    </div>`,
    css: CSS, mainClass: 'emp-page',
  });
}

module.exports = async (req, res) => {
  const slug = String(req.query.slug || '').trim().toLowerCase();
  if (slug && !/^[a-z0-9-]{1,80}$/.test(slug)) return send(res, 404, notFound(), 'public, s-maxage=300');

  let employers;
  try {
    employers = await loadEmployers();
  } catch (err) {
    console.error('[employers] load failed:', err.message);
    return send(res, 503, notFound(), 'no-store');
  }

  if (!slug) return send(res, 200, directoryPage(employers), CACHE);

  const e = employers.find(x => x.slug === slug);
  if (!e) return send(res, 404, notFound(), 'public, s-maxage=300');

  let listings = [];
  try {
    listings = await loadEmployerListings(e);
  } catch (err) {
    console.error('[employers] listings failed:', err.message);
    return send(res, 503, notFound(), 'no-store');
  }
  return send(res, 200, employerPage(e, listings, employers), CACHE);
};
