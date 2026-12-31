/* ===== HOMEPAGE JS ===== */

(function () {
  const { getAllJobs, TYPES, AFRICAN_COUNTRIES, formatDate, daysUntil } = window.AfroramaData;

  /** Collapse listings that share the same title+organisation (same role
   *  re-posted under a new source ID), keeping only the most recent one. */
  function dedupeListings(jobs) {
    const seen = new Map();
    for (const j of jobs) {
      const key      = `${(j.title || '').trim().toLowerCase()}|${(j.organisation || '').trim().toLowerCase()}`;
      const existing = seen.get(key);
      // A paid listing always wins the duplicate, even if a scraper found
      // the same role later — otherwise a customer's paid/featured post
      // silently loses its badge the moment we re-scrape it for free.
      if (!existing) { seen.set(key, j); continue; }
      if (!!existing.paid_listing !== !!j.paid_listing) {
        if (j.paid_listing) seen.set(key, j);
        continue;
      }
      if (new Date(j.created_at) > new Date(existing.created_at)) seen.set(key, j);
    }
    return [...seen.values()];
  }

  async function loadListings() {
    const Supa = window.AfroramaSupabase;
    if (Supa && !Supa.isDemoMode()) {
      const sb       = Supa.getSupabase();
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data } = await sb.rpc('get_active_listings');
      if (data?.length) {
        const live       = data.filter(j => j.deadline || new Date(j.created_at) >= new Date(cutoff));
        const deduped    = dedupeListings(live);
        const dbIds      = new Set(deduped.map(j => j.id));
        const staticOnly = getAllJobs().filter(j => !dbIds.has(j.id));
        return [...deduped, ...staticOnly];
      }
    }
    return getAllJobs();
  }

  /* ================================================================
     TYPING ANIMATION
  ================================================================= */
  function initTyping() {
    const el = document.getElementById('typed-word');
    if (!el) return;
    const words = ['hustlers', 'movers', 'shakers', 'people', 'doers', 'returnees', 'diaspora', 'dreamers', 'hopeful'];
    let wordIdx = 0, charIdx = words[0].length, isDeleting = false;
    el.textContent = words[0];
    // Reserve room for the longest word so the headline doesn't shift while typing
    const box = el.closest('em');
    if (box) {
      const fit = () => {
        box.style.minWidth = '';
        let widest = 0;
        for (const w of words) { el.textContent = w; widest = Math.max(widest, box.getBoundingClientRect().width); }
        el.textContent = words[wordIdx].substring(0, charIdx);
        box.style.minWidth = Math.ceil(widest) + 'px';
      };
      fit();
      document.fonts?.ready.then(fit);
      let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fit, 150); });
    }
    // No typing for people who have asked their device for less motion
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.classList.add('typed-static'); return; }

    function tick() {
      const word = words[wordIdx];
      if (isDeleting) {
        charIdx--;
        el.textContent = word.substring(0, charIdx);
        if (charIdx === 0) {
          isDeleting = false;
          wordIdx = (wordIdx + 1) % words.length;
          setTimeout(tick, 320);
          return;
        }
        setTimeout(tick, 55);
      } else {
        charIdx++;
        el.textContent = words[wordIdx].substring(0, charIdx);
        if (charIdx === words[wordIdx].length) {
          setTimeout(() => { isDeleting = true; tick(); }, 2000);
          return;
        }
        setTimeout(tick, 95);
      }
    }
    setTimeout(() => { isDeleting = true; tick(); }, 2600);
  }
  initTyping();

  /* ================================================================
     MAP SIDEBAR STATS
  ================================================================= */
  function buildMarketStats(jobs, countByCountry, remoteCount, map) {
    const el = document.getElementById('market-stats-list');
    if (!el) return;

    const MARKETS = [
      { id: 'ZA', name: 'South Africa', lat: -28.5, lon: 25.5, href: '/opportunities?country=ZA' },
      { id: 'KE', name: 'Kenya',        lat:  0.2,  lon: 37.8, href: '/opportunities?country=KE' },
      { id: 'SN', name: 'Senegal',      lat: 14.5,  lon:-14.5, href: '/opportunities?country=SN' },
      { id: 'NG', name: 'Nigeria',      lat:  9.0,  lon:  8.0, href: '/opportunities?country=NG' },
      { id: 'remote', name: 'Remote / Pan-African', href: '/opportunities?q=remote' },
    ].map(m => ({
      ...m,
      count: m.id === 'remote' ? remoteCount : (countByCountry[m.id] || 0),
    })).filter(m => m.count > 0).sort((a, b) => b.count - a.count);

    const max = Math.max(...MARKETS.map(m => m.count), 1);

    el.innerHTML = MARKETS.map(m => `
      <div class="market-stat" role="button" tabindex="0" data-href="${m.href}"
           aria-label="${m.name}: ${m.count} opportunit${m.count === 1 ? 'y' : 'ies'}">
        <div class="market-stat-top">
          <span class="market-stat-name">${m.id === 'remote' ? '' : `<img src="https://flagcdn.com/20x15/${m.id.toLowerCase()}.png" width="20" height="15" alt="${m.name}" style="vertical-align:middle;margin-right:4px;border-radius:2px;">`}${m.name}</span>
          <span class="market-stat-count">${m.count}</span>
        </div>
        <div class="market-stat-bar">
          <div class="market-stat-fill" style="width:${Math.round(m.count / max * 100)}%"></div>
        </div>
      </div>`).join('');

    el.querySelectorAll('.market-stat').forEach(card => {
      const go = () => { window.location.href = card.dataset.href; };
      card.addEventListener('click', go);
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }

  /* ================================================================
     LEAFLET INTERACTIVE MAP
  ================================================================= */
  function initLeafletMap(jobs) {
    if (typeof L === 'undefined') return;
    const container = document.getElementById('leaflet-home-map');
    if (!container) return;

    const countByCountry = {};
    jobs.forEach(j => { countByCountry[j.country] = (countByCountry[j.country] || 0) + 1; });

    const remoteCount = jobs.filter(j =>
      j.location.toLowerCase().includes('remote') ||
      j.location.toLowerCase().includes('pan-african') ||
      j.location.toLowerCase().includes('pan african')
    ).length;

    const africanById = Object.fromEntries(AFRICAN_COUNTRIES.map(c => [c.id, c]));
    const totalCountries = Object.keys(countByCountry).filter(id => africanById[id]).length;
    const statEl = document.getElementById('map-stat-text');
    if (statEl) statEl.innerHTML = `<strong>${jobs.length}</strong> live opportunities across <strong>${totalCountries}</strong> countries`;

    const countEl = document.getElementById('live-opp-count');
    if (countEl) countEl.textContent = jobs.length;

    const isDark = document.documentElement.dataset.theme === 'dark';
    container.classList.toggle('leaflet-dark-tiles', isDark);

    // Africa only: plain basemap without place names (the OSM default shows
    // local-script labels and the Middle East / India around the edges)
    const AFRICA = L.latLngBounds([[-37, -26], [38.5, 58]]);
    const map = L.map('leaflet-home-map', {
      minZoom: 2, maxZoom: 8, zoomSnap: 0.25,
      maxBounds: AFRICA.pad(0.15), maxBoundsViscosity: 1,
      zoomControl: true, scrollWheelZoom: false,
    });
    map.fitBounds(AFRICA);

    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles © Esri · Esri, HERE, Garmin, © OpenStreetMap contributors',
      maxZoom: 16,
    }).addTo(map);

    // OSM has no dark style, so fake one with a CSS filter on the tile pane when theme changes
    document.getElementById('theme-toggle')?.addEventListener('click', () => {
      setTimeout(() => {
        const dark = document.documentElement.dataset.theme === 'dark';
        container.classList.toggle('leaflet-dark-tiles', dark);
      }, 100);
    });

    // Build sidebar stats
    buildMarketStats(jobs, countByCountry, remoteCount, map);

    // Dot markers, African countries only
    Object.keys(countByCountry).forEach(countryId => {
      const count = countByCountry[countryId] || 0;
      if (count === 0) return;

      if (!africanById[countryId]) return;
      const c = { id: countryId, ...africanById[countryId] };

      // Grow with the square root so Kenya doesn't swallow its neighbours
      const size = Math.round(Math.max(26, Math.min(46, 22 + Math.sqrt(count) * 2.2)));
      const fs   = size > 40 ? 13 : 11;
      const icon = L.divIcon({
        html: `<div class="lmap-marker" style="width:${size}px;height:${size}px;font-size:${fs}px">${count}</div>`,
        className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
      });
      L.marker([c.lat, c.lon], { icon })
        .addTo(map)
        .bindTooltip(`<strong>${c.name}</strong><br>${count} opportunit${count === 1 ? 'y' : 'ies'}`, { direction: 'top' })
        .on('click', () => { window.location.href = `/opportunities?country=${c.id}`; });
    });
  }

  function orgInitials(name) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }

  const logoCache = new Map();

  // "Sightsavers" = "SightSavers Ltd", but not "Sight Savers America"
  function sameOrgName(a, b) {
    const norm = s => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(the|inc|ltd|limited|llc|plc|gmbh|org)\b/g, ' ').trim().replace(/\s+/g, ' ');
    return norm(a) !== '' && norm(a) === norm(b);
  }

  async function loadOrgLogos(jobs) {
    const uniqueOrgs = [...new Set(jobs.map(j => j.organisation))];
    await Promise.all(uniqueOrgs.map(async org => {
      if (logoCache.has(org)) return;
      try {
        // Checked websites with a sharp logo (js/org-domains.js); "" = none found
        let domain = window.AFRORAMA_ORG_DOMAINS?.[org];
        if (domain === undefined) {
          // New orgs — Clearbit, only when its name matches exactly
          const res  = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(org)}`);
          const data = await res.json();
          domain = data?.find?.(c => sameOrgName(c.name, org))?.domain;
        }
        if (!domain) { logoCache.set(org, null); return; }
        const logo = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=128`;
        logoCache.set(org, logo);
        if (!logo) return;
        document.querySelectorAll(`.home-org-logo-img[data-org="${CSS.escape(org)}"]`).forEach(img => {
          img.src = logo;
          img.style.display = 'block';
          img.nextElementSibling && (img.nextElementSibling.style.display = 'none');
        });
      } catch { logoCache.set(org, null); }
    }));
  }

  /* ================================================================
     SHARED URL HELPERS (same rules as api/_shared.js)
  ================================================================= */
  function slugify(str) {
    return String(str || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      .slice(0, 80).replace(/-+$/g, '') || 'job';
  }
  const jobPath      = j => `/jobs/${encodeURIComponent(j.id)}/${slugify(`${j.title} ${j.organisation}`)}`;
  // Same rule as employerSlug() in api/_employers.js: "ALIMA (…)" → /employers/alima
  const employerPath = org => `/employers/${slugify(String(org).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+[–-]\s+ETS$/i, '').trim())}`;
  const isStatic     = j => !j.created_at; // demo data from data.js has no page

  // "VIA - KINSHASA - CHARGE-E DE PROJETS" → "Via - Kinshasa - Charge-e de projets"
  function tidyTitle(t) {
    t = String(t || '');
    const letters = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (letters.length < 8 || letters !== letters.toUpperCase()) return t;
    return t.toLowerCase().replace(/(^|[-–:(]\s*|\.\s+)([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase());
  }

  function postedAgo(j) {
    const d = new Date(j.created_at || `${j.posted}T12:00:00`);
    const days = Math.floor((Date.now() - d) / 86400000);
    if (isNaN(days)) return '';
    if (days <= 0) return 'Posted today';
    if (days === 1) return 'Posted yesterday';
    if (days < 7) return `Posted ${days} days ago`;
    if (days < 14) return 'Posted last week';
    return `Posted ${formatDate(j.posted || j.created_at)}`;
  }

  /* ================================================================
     HERO NUMBERS + "HIRING THIS MONTH" LOGO STRIP
  ================================================================= */
  function renderStats(jobs) {
    const african = new Set(AFRICAN_COUNTRIES.map(c => c.id));
    const countries = new Set(jobs.map(j => j.country).filter(c => african.has(c)));
    const orgs = new Set(jobs.map(j => (j.organisation || '').trim().toLowerCase()).filter(Boolean));
    const set = (id, n) => { const el = document.getElementById(id); if (el && n) el.textContent = n.toLocaleString('en-GB'); };
    set('stat-roles', jobs.length);
    set('stat-countries', countries.size);
    set('stat-orgs', orgs.size);
  }

  function renderHiring(jobs) {
    const el = document.getElementById('hiring-logos');
    const domains = window.AFRORAMA_ORG_DOMAINS || {};
    if (!el) return;
    const monthAgo = Date.now() - 30 * 86400000;
    const counts = new Map();
    jobs.forEach(j => {
      if (!j.created_at || new Date(j.created_at) < monthAgo) return;
      const domain = domains[j.organisation] || j.org_domain;
      if (!domain) return; // only organisations with a real logo
      const c = counts.get(j.organisation) || { org: j.organisation, domain, n: 0 };
      c.n++; counts.set(j.organisation, c);
    });
    const top = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 12);
    if (top.length < 4) { el.closest('.hiring-strip')?.remove(); return; }
    el.innerHTML = top.map(c => `
      <li><a href="${employerPath(c.org)}" title="${esc(c.org)}: ${c.n} new role${c.n === 1 ? '' : 's'}">
        <img src="https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${esc(c.domain)}&size=64" alt="" loading="lazy" width="22" height="22">
        ${esc(c.org.length > 28 ? c.org.replace(/\s*\([^)]*\)/, '') : c.org)} <small>${c.n}</small>
      </a></li>`).join('');
  }

  /* ================================================================
     LATEST JOB CARDS
  ================================================================= */
  function renderLatest(jobs) {
    const container = document.getElementById('latest-jobs');
    if (!container) return;
    // Featured (paid) listings always pin to the top, same rule as the
    // full opportunities list, otherwise scraped jobs push a paid
    // listing off this teaser within hours.
    jobs = [...jobs].sort((a, b) => {
      if (!!b.paid_listing !== !!a.paid_listing) return b.paid_listing ? 1 : -1;
      return new Date(b.created_at || b.posted) - new Date(a.created_at || a.posted);
    }).slice(0, 6);
    if (!jobs.length) { container.innerHTML = '<p style="color:var(--gray-dark);grid-column:1/-1">No opportunities at the moment.</p>'; return; }
    container.innerHTML = jobs.map(j => {
      const days    = j.deadline ? daysUntil(j.deadline) : null;
      const urgent  = days !== null && days <= 7;
      const t       = TYPES[j.type] || TYPES.jobs;
      const country = AFRICAN_COUNTRIES.find(c => c.id === j.country);
      const inits   = orgInitials(j.organisation);
      const href    = isStatic(j) ? '/opportunities' : jobPath(j);
      const loc     = (j.location || '').trim();
      const place   = country && loc.toLowerCase().includes(country.name.toLowerCase()) ? loc
                    : [loc && loc !== '-' ? loc : '', country?.name].filter(Boolean).join(', ');
      return `
        <a class="job-card-home t-${j.type}" href="${href}">
          <div class="card-badges">
            ${j.paid_listing ? '<span class="badge badge-featured">Featured</span>' : ''}<span class="badge badge-${j.type}">${t.label}</span>
          </div>
          <div class="card-logo-wrap">
            <div class="card-logo" style="overflow:hidden" aria-hidden="true">
              <img class="home-org-logo-img" data-org="${esc(j.organisation)}" alt="" style="display:none;width:100%;height:100%;object-fit:contain;border-radius:5px;background:white" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
              <span style="width:100%;height:100%;display:flex;align-items:center;justify-content:center">${inits}</span>
            </div>
            <div class="card-org" title="${esc(j.organisation)}">${esc(j.organisation)}</div>
          </div>
          <h3>${esc(tidyTitle(j.title))}</h3>
          <div class="card-meta">
            <span class="card-meta-item">
              <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              ${esc(place || 'Africa')}
            </span>
          </div>
          <div class="card-footer">
            <span class="card-fresh">${postedAgo(j)}</span>
            ${days === null ? '' : `<span class="deadline-tag ${urgent ? 'deadline-urgent' : 'deadline-normal'}">${days <= 0 ? 'Closes today' : `${days}d left`}</span>`}
          </div>
        </a>`;
    }).join('');
  }
  /* ================================================================
     HERO SEARCH
  ================================================================= */
  document.getElementById('hero-search-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const kw   = (document.getElementById('search-keyword')?.value || '').trim();
    const type = document.getElementById('search-type')?.value || '';
    const p    = new URLSearchParams();
    if (kw)   p.set('q', kw);
    if (type) p.set('type', type);
    location.href = '/opportunities' + (p.toString() ? '?' + p : '');
  });

  // Load listings then render map + latest cards + logos
  loadListings().then(jobs => {
    renderStats(jobs);
    renderHiring(jobs);
    renderLatest(jobs);
    loadOrgLogos(jobs);
  });

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
  }
})();

/* Section dots on the right: one per screen, the current one in yellow */
(function () {
  const nav = document.getElementById('home-dots');
  const footer = document.querySelector('.footer');
  if (footer && !footer.dataset.dot) footer.dataset.dot = 'Job alerts';
  const sections = [...document.querySelectorAll('[data-dot]')];
  if (!nav || !sections.length || !('IntersectionObserver' in window)) return;
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const buttons = sections.map(sec => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Go to ${sec.dataset.dot}`);
    b.innerHTML = `<span aria-hidden="true">${sec.dataset.dot}</span>`;
    b.addEventListener('click', () => {
      const y = sec === sections[0] ? 0 : sec.getBoundingClientRect().top + scrollY - (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68);
      scrollTo({ top: y, behavior: smooth ? 'smooth' : 'auto' });
    });
    nav.appendChild(b);
    return b;
  });
  const mark = i => buttons.forEach((b, j) => b.setAttribute('aria-current', String(i === j)));
  mark(0);
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) mark(sections.indexOf(e.target)); });
  }, { rootMargin: '-45% 0px -45% 0px' });
  sections.forEach(s => io.observe(s));
})();
