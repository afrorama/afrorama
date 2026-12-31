/* ===== OPPORTUNITIES PAGE JS ===== */

(function () {
  const { getAllJobs, TYPES, AFRICAN_COUNTRIES, formatDate, daysUntil } = window.AfroramaData;
  const Auth = window.AfroramaAuth;

  let activeCountry   = null;
  let allJobs         = [];
  let oppMap          = null;
  let mapMarkerLayer  = null;   // Layer group so we can redraw markers on filter
  let currentUser     = null;

  /* ---- Supabase listings loader (falls back to static data.js) ---- */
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
      const sb          = Supa.getSupabase();
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data } = await sb.rpc('get_active_listings');
      if (data?.length) {
        const live    = data.filter(j => j.deadline || new Date(j.created_at) >= new Date(cutoff));
        const deduped = dedupeListings(live);
        const dbIds      = new Set(deduped.map(j => j.id));
        const staticOnly = getAllJobs().filter(j => !dbIds.has(j.id));
        return [...deduped, ...staticOnly];
      }
    }
    return getAllJobs();
  }

  /* ---- Org logo helpers ---- */
  const ORG_COLOURS = ['#8A5F0F','#00698A','#B3400B','#3F7E44','#B0105A','#00689D','#A21942','#2F6B22','#B71C2E','#19486A']; // all 4.5:1+ with white initials
  function orgColour(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
    return ORG_COLOURS[Math.abs(h) % ORG_COLOURS.length];
  }
  function orgInitials(name) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }

  /* ---- Logo fetching — manual domain map + Clearbit fallback ---- */
  const ORG_DOMAIN_MAP = {
    // Greenhouse orgs
    'Human Rights Watch':                       'hrw.org',
    'Wikimedia Foundation':                     'wikimedia.org',
    'One Earth Future':                         'oneearthfuture.org',
    'GiveDirectly':                             'givedirectly.org',
    'Girl Effect':                              'girleffect.org',
    'Acumen':                                   'acumen.org',
    'Global Energy Alliance for People and Planet': 'energyalliance.org',
    'The Economist Group':                      'economist.com',
    'African Leadership University':            'alueducation.com',
    'Imagine Worldwide':                        'imagineworldwide.org',
    'Semafor':                                  'semafor.com',
    'Instiglio':                                'instiglio.org',
    'Educate!':                                 'educate.org',
    'One Acre Fund Zambia':                     'oneacrefund.org',
    'One Acre Fund Kenya':                      'oneacrefund.org',
    'One Acre Fund Malawi':                     'oneacrefund.org',
    'One Acre Fund Uganda':                     'oneacrefund.org',
    'The New York Times':                       'nytimes.com',
    'Tilting Futures':                          'tiltingfutures.org',
    'Delivery Associates':                      'deliveryassociates.com',
    'Mastercard Foundation':                    'mastercardfdn.org',
    '350.org':                                  '350.org',
    'Global Citizen Year':                      'globalcitizenyear.org',
    '60 Decibels':                              '60decibels.com',
    'Financial Times':                          'ft.com',
    'Room to Read':                             'roomtoread.org',
    'Partners in Health':                       'pih.org',
    'Innovations for Poverty Action':           'poverty-action.org',
    'Clinton Health Access Initiative':         'clintonhealthaccess.org',
    'VillageReach':                             'villagereach.org',
    'Center for Global Development':            'cgdev.org',
    'Palladium':                                'thepalladiumgroup.com',
    'Pact':                                     'pactworld.org',
    'Wildlife Conservation Society':            'wcs.org',
    'Pathfinder International':                 'pathfinder.org',
    'Living Goods':                             'livinggoods.org',
    'IDinsight':                                'idinsight.org',
    'Remitly':                                  'remitly.com',
    'Terraformation':                           'terraformation.com',
    'Stanford Social Innovation Review':        'ssir.org',
    'Population Reference Bureau':              'prb.org',
    'Teach For All':                            'teachforall.org',
    'J-PAL':                                    'povertyactionlab.org',
    '3ie':                                      '3ieimpact.org',
    'GiveWell':                                 'givewell.org',
    'Open Philanthropy':                        'openphilanthropy.org',
    'Convergence Blended Finance':              'convergencefinance.org',
    'Global Development Incubator':             'globaldevincubator.org',
    'Catholic Relief Services':                 'crs.org',
    'FHI 360':                                  'fhi360.org',
    'United Purpose':                           'united-purpose.org',
    'Nutrition International':                  'nutritionintl.org',
    'International Planned Parenthood Federation': 'ippf.org',
    'World Food Programme USA':                 'wfpusa.org',
    'The Nature Conservancy':                   'nature.org',
    'Conservation International':               'conservation.org',
    'WWF':                                      'wwf.org',
    'International Rescue Committee':           'rescue.org',
    'World Vision':                             'worldvision.org',
    // Workable orgs
    'Evidence Action':                          'evidenceaction.org',
    "Children's Investment Fund Foundation":    'ciff.org',
    'Inkomoko':                                 'inkomoko.com',
    'Partech Partners':                         'partechpartners.com',
    'Trócaire':                                 'trocaire.org',
    'Handicap International':                   'hi.org',
    'WorldFish':                                'worldfishcenter.org',
    'Action Against Hunger':                    'actionagainsthunger.org',
    'WaterAid':                                 'wateraid.org',
    'Médecins du Monde':                        'medecinsdumonde.net',
    'ThinkWell':                                'thinkwell.global',
    'ICARDA':                                   'icarda.org',
    'Street Child':                             'street-child.co.uk',
    'OpenFn':                                   'openfn.org',
    'iDE Global':                               'ideglobal.org',
    'Zinc Network':                             'zincnetwork.com',
    'WaterEquity':                              'waterequity.org',
    'ClimateWorks Foundation':                  'climateworks.org',
    'International Water Management Institute': 'iwmi.cgiar.org',
    'Rising Academies':                         'rising-academies.org',
    'Centre for Information Resilience':        'info-res.org',
    'The HALO Trust':                           'halotrust.org',
    'Control Risks':                            'controlrisks.com',
    'BRAC International':                       'brac.net',
    'Abt Associates':                           'abtglobal.com',
    'Concern Worldwide':                        'concern.net',
    'Population Services International':        'psi.org',
    'Tearfund':                                 'tearfund.org',
    'International Alert':                      'international-alert.org',
    'Norwegian Refugee Council':                'nrc.no',
    'Oxfam GB':                                 'oxfam.org.uk',
    'Africa Soil Information Service':          'africasoils.net',
    'Kenya Climate Innovation Centre':          'kenyacic.org',
    'Komaza':                                   'komaza.com',
    'SunCulture':                               'sunculture.com',
    'Twiga Foods':                              'twigafoods.com',
    'Asante Africa Foundation':                 'asanteafrica.org',
    'Sightsavers':                              'sightsavers.org',
    'Helen Keller International':               'hki.org',
    'Medair':                                   'medair.org',
    'GOAL':                                     'goalglobal.org',
    'Lutheran World Federation':                'lutheranworld.org',
    'Stockholm Environment Institute':          'sei.org',
    'IIED':                                     'iied.org',
    'Tetra Tech':                               'tetratech.com',
    // TeamTailor orgs
    'Bamboo':                                   'bamboofinance.com',
    'Katapult':                                 'katapultfuture.com',
    'CDP Worldwide':                            'cdp.net',
    'BirdLife International':                   'birdlife.org',
    // Common additional orgs
    'UNHCR':                                    'unhcr.org',
    'UNICEF':                                   'unicef.org',
    'UNDP':                                     'undp.org',
    'UN Women':                                 'unwomen.org',
    'IOM':                                      'iom.int',
    'WHO':                                      'who.int',
    'FAO':                                      'fao.org',
    'IFRC':                                     'ifrc.org',
    'Red Cross':                                'redcross.org',
    'Save the Children':                        'savethechildren.org',
    'Plan International':                       'plan-international.org',
    'MSF':                                      'msf.org',
    'Médecins Sans Frontières':                 'msf.org',
    'Mercy Corps':                              'mercycorps.org',
    'IRC':                                      'rescue.org',
    'CARE International':                       'care-international.org',
    'World Bank':                               'worldbank.org',
    'African Development Bank':                 'afdb.org',
    'Tony Elumelu Foundation':                  'tonyelumelufoundation.org',
    'Ashoka':                                   'ashoka.org',
    'Aga Khan Foundation':                      'akdn.org',
    'Oxfam':                                    'oxfam.org',
    'ActionAid':                                'actionaid.org',
    'USAID':                                    'usaid.gov',
    'DAI':                                      'dai.com',
    'Chemonics':                                'chemonics.com',
    'RTI International':                        'rti.org',
    'Management Systems International':         'msiworldwide.com',
    'International Development Law Organization': 'idlo.int',
    'Aga Khan Development Network':             'akdn.org',
    // Large employers the automatic lookup misses or gets wrong
    'International Rescue Committee':           'rescue.org',
    'SNV':                                      'snv.org',
    'ALIMA':                                    'alima.ngo',
    'Action contre la Faim France':             'actioncontrelafaim.org',
    'International Organization for Migration': 'iom.int',
    'Plan International':                       'plan-international.org',
    'Triggerise':                               'triggerise.org',
    'CTG (Committed To Good)':                  'ctg.org',
    'Expertise France':                         'expertisefrance.fr',
    'Handicap International':                   'hi.org',
    'Handicap International Belgium':           'hi.org',
    'Humanity & Inclusion':                     'hi.org',
    'International Union for Conservation of Nature': 'iucn.org',
    'IMPACT Initiatives':                       'impact-initiatives.org',
    'Médecins Sans Frontières SA':              'msf.org.za',
    'DAI Global':                               'dai.com',
    'Agency for Technical Cooperation and Development': 'acted.org',
    'Educate!':                                 'experienceeducate.org',
    'Christian Blind Mission':                  'cbm.org',
    'United Nations Development Programme (UNDP)': 'undp.org',
    'UNDP':                                     'undp.org',
    'COOPI - Cooperazione Internazionale':      'coopi.org',
    'ZOA':                                      'zoa-international.com',
    'Global Initiative Against Transnational Organized Crime': 'globalinitiative.net',
    'Blue Ventures':                            'blueventures.org',
    'Johanniter-Unfall-Hilfe':                  'johanniter.de',
    'World University Service of Canada':       'wusc.ca',
    'UN Office for the Coordination of Humanitarian Affairs': 'unocha.org',
    'Tearfund':                                 'tearfund.org',
    "UN Children's Fund":                       'unicef.org',
    'Helen Keller International':               'hki.org',
    "SOS Children's Villages International":    'sos-childrensvillages.org',
    'Oxfam America':                            'oxfamamerica.org',
    'Habitat for Humanity':                     'habitat.org',
    'Norwegian Church Aid':                     'kirkensnodhjelp.no',
    'AVSI Foundation – ETS':                    'avsi.org',
    'EMERGENCY':                                'emergency.it',
    'GOAL':                                     'goalglobal.org',
    'Concern Worldwide':                        'concern.net',
    'France Volontaires La Réunion':            'france-volontaires.org',
  };

  const logoCache = new Map();

  // "Sightsavers" = "SightSavers Ltd", but not "Sight Savers America"
  function sameOrgName(a, b) {
    const norm = s => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(the|inc|ltd|limited|llc|plc|gmbh|org)\b/g, ' ').trim().replace(/\s+/g, ' ');
    return norm(a) !== '' && norm(a) === norm(b);
  }

  async function fetchOrgLogo(orgName) {
    if (logoCache.has(orgName)) return logoCache.get(orgName);
    // Known orgs — skip network lookup entirely
    const knownDomain = ORG_DOMAIN_MAP[orgName];
    if (knownDomain) {
      const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${knownDomain}&size=256`;
      logoCache.set(orgName, url);
      return url;
    }
    // Checked websites with a sharp logo (js/org-domains.js); "" = none found
    const listed = window.AFRORAMA_ORG_DOMAINS?.[orgName];
    if (listed !== undefined) {
      const url = listed ? `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${listed}&size=128` : null;
      logoCache.set(orgName, url);
      return url;
    }
    // New orgs — Clearbit, only when its name matches exactly
    try {
      const res    = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(orgName)}`);
      const data   = await res.json();
      const domain = data?.find?.(c => sameOrgName(c.name, orgName))?.domain;
      if (!domain) { logoCache.set(orgName, null); return null; }
      const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=256`;
      logoCache.set(orgName, url);
      return url;
    } catch {
      logoCache.set(orgName, null);
      return null;
    }
  }

  async function loadOrgLogos(jobs) {
    const uniqueOrgs = [...new Set(jobs.filter(j => !j.logo_url).map(j => j.organisation))];
    await Promise.all(uniqueOrgs.map(async org => {
      const logo = await fetchOrgLogo(org);
      if (!logo) return;
      document.querySelectorAll(`.org-logo-img[data-org="${CSS.escape(org)}"]`).forEach(img => {
        img.src = logo;
        img.style.display = 'block';
        img.closest('.job-card-logo')?.classList.remove('logo-fallback');
      });
    }));
  }

  /* ================================================================
     LEAFLET MAP — markers update as filters are applied
  ================================================================= */
  let OPP_AFRICA;
  function buildLeafletMap() {
    if (typeof L === 'undefined') return;
    OPP_AFRICA = L.latLngBounds([[-37, -26], [38.5, 58]]);
    const container = document.getElementById('opp-leaflet-map');
    if (!container) return;

    sizeOppMap(container);

    oppMap = L.map('opp-leaflet-map', {
      minZoom: 1.5, maxZoom: 10, zoomSnap: 0.25,
      maxBounds: OPP_AFRICA.pad(0.15), maxBoundsViscosity: 1,
      zoomControl: true, scrollWheelZoom: false,
    });
    oppMap.fitBounds(OPP_AFRICA);

    // Same plain grey basemap as the homepage map
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles © Esri · Esri, HERE, Garmin, © OpenStreetMap contributors',
      maxZoom: 16,
    }).addTo(oppMap);

    mapMarkerLayer = L.layerGroup().addTo(oppMap);

    // Re-measure once fonts have loaded and when the window changes size
    let t;
    const refit = () => { if (sizeOppMap(container)) { oppMap.invalidateSize(); if (lastMapFit) lastMapFit(); } };
    document.fonts?.ready.then(refit);
    window.addEventListener('load', refit);
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(refit, 150); });
  }

  // Laptops: keep the whole map on the first screen. Short windows get a
  // shorter map (Africa still fits whole); tall ones keep the full 340px.
  // Returns true if the height changed.
  function sizeOppMap(container) {
    if (window.innerWidth <= 760) return false;
    const top = container.getBoundingClientRect().top + window.scrollY;
    const h = Math.max(230, Math.min(340, Math.floor(window.innerHeight - top - 16))) + 'px';
    if (container.style.height === h) return false;
    container.style.height = h;
    return true;
  }
  let lastMapFit = null;

  /** "Remote · N" button on the map — toggles the Remote only filter */
  let remoteControlEl = null;
  function updateRemoteControl(count) {
    if (!oppMap) return;
    if (!remoteControlEl) {
      const RemoteControl = L.Control.extend({
        options: { position: 'topright' },
        onAdd() {
          const btn = L.DomUtil.create('button', 'lmap-remote-btn');
          btn.type = 'button';
          L.DomEvent.disableClickPropagation(btn);
          btn.addEventListener('click', () => {
            state.remoteOnly = !state.remoteOnly;
            const cb = document.getElementById('filter-remote-only');
            if (cb) cb.checked = state.remoteOnly;
            applyFilters();
            document.getElementById('jobs-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
          return btn;
        },
      });
      remoteControlEl = new RemoteControl().addTo(oppMap).getContainer();
    }
    remoteControlEl.style.display = count ? '' : 'none';
    remoteControlEl.classList.toggle('active', state.remoteOnly);
    remoteControlEl.innerHTML = `Remote · ${count}`;
    remoteControlEl.title = state.remoteOnly ? 'Show all locations' : 'Show remote roles only';
  }

  /** Rebuild map markers to match the CURRENTLY filtered job set */
  function updateMapMarkers(filteredJobs) {
    if (!oppMap || !mapMarkerLayer) return;
    mapMarkerLayer.clearLayers();

    // Remote roles aren't pinned to a country (they're stored under the
    // employer's hiring country, e.g. US) — they get a "Remote" map button instead
    const isRemoteJob = j => /^\W*remote\b/i.test((j.location || '').trim());
    const remoteCount = filteredJobs.filter(isRemoteJob).length;
    updateRemoteControl(remoteCount);

    const countByCountry = {};
    filteredJobs.filter(j => !isRemoteJob(j)).forEach(j => { jobCountryIds(j).forEach(id => { countByCountry[id] = (countByCountry[id] || 0) + 1; }); });

    const markerLatLngs = [];

    // African countries only, like the homepage map. Roles based outside
    // Africa (e.g. HQ posts in Paris) stay in the list but get no pin.
    const africanById = Object.fromEntries(AFRICAN_COUNTRIES.map(c => [c.id, c]));

    Object.keys(countByCountry).forEach(countryId => {
      const count = countByCountry[countryId] || 0;
      if (count === 0) return;

      if (!africanById[countryId]) return;
      const c = { id: countryId, ...africanById[countryId] };

      // Grow with the square root so big markets don't cover their neighbours
      const size = Math.round(Math.max(26, Math.min(46, 22 + Math.sqrt(count) * 2.2)));
      const fs   = size > 38 ? 13 : 11;
      const icon = L.divIcon({
        html: `<div class="lmap-marker" style="width:${size}px;height:${size}px;font-size:${fs}px">${count}</div>`,
        className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
      });

      markerLatLngs.push([c.lat, c.lon]);

      L.marker([c.lat, c.lon], { icon, keyboard: true, title: `${c.name}, ${count} opportunit${count === 1 ? 'y' : 'ies'}`, alt: `${c.name}, ${count} opportunit${count === 1 ? 'y' : 'ies'}` })
        .addTo(mapMarkerLayer)
        .bindTooltip(`<strong>${c.name}</strong><br>${count} opportunit${count === 1 ? 'y' : 'ies'}`, { direction: 'top' })
        .on('click', () => {
          if (activeCountry === c.id) {
            activeCountry = null;
            document.getElementById('map-reset-btn').style.display = 'none';
          } else {
            activeCountry = c.id;
            document.getElementById('map-reset-btn').style.display = 'inline-flex';
          }
          applyFilters();
          document.getElementById('jobs-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });

    // Auto-zoom to show all filtered markers (with slight padding)
    if (markerLatLngs.length === 1) {
      lastMapFit = () => oppMap.setView(markerLatLngs[0], 5, { animate: true });
    } else if (markerLatLngs.length > 1) {
      lastMapFit = () => oppMap.fitBounds(L.latLngBounds(markerLatLngs), { padding: [40, 40], maxZoom: 6, animate: true });
    } else {
      lastMapFit = () => oppMap.fitBounds(OPP_AFRICA, { animate: true });
    }
    lastMapFit();
  }

  /* ================================================================
     VIEW & CLICK TRACKING — stored locally + Supabase
  ================================================================= */
  const TRACK_KEY = 'afrorama_opp_tracking';

  function trackView(jobId) {
    const t = JSON.parse(localStorage.getItem(TRACK_KEY) || '{}');
    if (!t[jobId]) t[jobId] = { views: 0, clicks: 0 };
    const alreadySeen = t[jobId].views > 0;
    t[jobId].views++;
    localStorage.setItem(TRACK_KEY, JSON.stringify(t));

    const Supa = window.AfroramaSupabase;
    if (Supa && !Supa.isDemoMode()) {
      const sb   = Supa.getSupabase();
      const user = window.AfroramaAuth?.getCurrentUser?.();

      sb.rpc('increment_views', { listing_id: jobId }).then(null, () => {
        sb.from('listings').select('views').eq('id', jobId).single()
          .then(({ data }) => {
            if (data) sb.from('listings').update({ views: (data.views || 0) + 1 }).eq('id', jobId).then(null, () => {});
          });
      });

      if (!alreadySeen) {
        const params   = new URLSearchParams(location.search);
        const referrer = document.referrer ? (new URL(document.referrer).hostname) : 'direct';
        sb.from('view_events').insert({
          listing_id: jobId,
          user_id:    user?.id || null,
          source:     params.get('utm_source') || referrer,
          medium:     params.get('utm_medium') || null,
          device:     /Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
          timezone:   Intl.DateTimeFormat().resolvedOptions().timeZone || null,
        }).then(null, () => {});   // the query only runs once .then is called
      }

      if (typeof gtag === 'function') {
        const job = allJobs.find(j => j.id === jobId);
        gtag('event', 'view_listing', {
          listing_id:   jobId,
          listing_title: job?.title,
          organisation:  job?.organisation,
          listing_type:  job?.type,
          country:       job?.country,
        });
      }
    }
  }

  function trackApplyClick(jobId) {
    // Save locally (deduplication guard)
    const t = JSON.parse(localStorage.getItem(TRACK_KEY) || '{}');
    if (!t[jobId]) t[jobId] = { views: 0, clicks: 0 };
    t[jobId].clicks++;
    localStorage.setItem(TRACK_KEY, JSON.stringify(t));

    // Increment apply_clicks counter
    const Supa = window.AfroramaSupabase;
    if (Supa && !Supa.isDemoMode()) {
      const sb   = Supa.getSupabase();
      const user = window.AfroramaAuth?.getCurrentUser?.();

      // Increment counter
      sb.rpc('increment_apply_clicks', { listing_id: jobId }).then(null, () => {
        sb.from('listings').select('apply_clicks').eq('id', jobId).single()
          .then(({ data }) => {
            if (data) sb.from('listings').update({ apply_clicks: (data.apply_clicks || 0) + 1 }).eq('id', jobId).then(null, () => {});
          });
      });

      // Log rich event
      const params   = new URLSearchParams(location.search);
      const referrer = document.referrer ? (new URL(document.referrer).hostname) : 'direct';
      sb.from('apply_events').insert({
        listing_id: jobId,
        user_id:    user?.id || null,
        source:     params.get('utm_source') || referrer,
        medium:     params.get('utm_medium') || null,
        device:     /Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
        timezone:   Intl.DateTimeFormat().resolvedOptions().timeZone || null,
      }).then(null, () => {});   // the query only runs once .then is called
    }
  }

  /* ================================================================
     FILTERING  — triggers map marker update on every change
  ================================================================= */
  const state = { types: new Set(), regions: new Set(), query: '', sort: 'newest', remoteOnly: false };


  // Every African country a listing covers: its main country plus any others
  // named in its location, e.g. "Kenya, Uganda, Rwanda and Malawi".
  const NAMES_LONGEST_FIRST = [...AFRICAN_COUNTRIES].sort((a, b) => b.name.length - a.name.length);
  function jobCountryIds(j) {
    if (j._countries) return j._countries;
    let loc = ' ' + (j.location || '').toLowerCase() + ' ';
    const ids = new Set(j.country ? [j.country] : []);
    for (const c of NAMES_LONGEST_FIRST) {
      const n = c.name.toLowerCase();
      const re = new RegExp('(^|[^\\p{L}])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[^\\p{L}]|$)', 'u');
      if (re.test(loc)) { ids.add(c.id); loc = loc.replace(re, '$1 '); }  // so "Sudan" doesn't match inside "South Sudan"
    }
    j._countries = [...ids];
    return j._countries;
  }

  function applyFilters() {
    // Keep the Country dropdown in step with the map
    const countrySel = document.getElementById('filter-country');
    if (countrySel && countrySel.value !== (activeCountry || '')) countrySel.value = activeCountry || '';
    let jobs = [...allJobs];

    if (activeCountry) jobs = jobs.filter(j => jobCountryIds(j).includes(activeCountry));
    if (state.types.size) jobs = jobs.filter(j => state.types.has(j.type));
    if (state.regions.size) {
      const ids = new Set(AFRICAN_COUNTRIES.filter(c => state.regions.has(c.region)).map(c => c.id));
      jobs = jobs.filter(j => jobCountryIds(j).some(id => ids.has(id)));
    }
    if (state.remoteOnly) jobs = jobs.filter(j => (j.location || '').toLowerCase().includes('remote'));
    if (state.query) {
      const q = state.query.toLowerCase();
      jobs = jobs.filter(j =>
        (j.title        || '').toLowerCase().includes(q) ||
        (j.organisation || '').toLowerCase().includes(q) ||
        (j.sector       || '').toLowerCase().includes(q) ||
        (j.location     || '').toLowerCase().includes(q)
      );
    }
    jobs.sort((a, b) => {
      // Featured listings always pin to the top, regardless of sort order
      if (!!b.paid_listing !== !!a.paid_listing) return b.paid_listing ? 1 : -1;
      if (state.sort === 'newest')   return new Date(b.posted) - new Date(a.posted);
      if (state.sort === 'deadline') return (a.deadline ? new Date(a.deadline) : Infinity) - (b.deadline ? new Date(b.deadline) : Infinity);
      if (state.sort === 'title')    return a.title.localeCompare(b.title);
      return 0;
    });

    shownCount = PAGE_SIZE;
    renderJobs(jobs);
    renderActiveFilters();
    updateTypeCounts();
    updateMapMarkers(jobs);   // ← map reflects filtered results
  }


  // "Nairobi, Kenya" but never "Kenya, Kenya"
  function placeText(j, full) {
    const ids = jobCountryIds(j);
    if (ids.length > 1) {
      const names = ids.map(id => (AFRICAN_COUNTRIES.find(c => c.id === id) || {}).name).filter(Boolean);
      return full ? names.join(', ') : `Multiple locations (${names.length})`;
    }
    const country = AFRICAN_COUNTRIES.find(c => c.id === j.country);
    const loc = (j.location || '').trim();
    if (!country) return loc;
    if (!loc) return country.name;
    const parts = loc.split(',').map(x => x.trim()).filter(Boolean);
    const uniq = parts.filter((x, i) => parts.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i);
    if (!uniq.some(x => x.toLowerCase() === country.name.toLowerCase())) uniq.push(country.name);
    return uniq.join(', ');
  }
  // Only show salary when the listing actually gives a figure
  function hasSalary(sal) { return /\d/.test(sal || ''); }

  const PAGE_SIZE = 24;
  let shownCount = PAGE_SIZE;
  let lastRendered = [];

  /* ================================================================
     RENDER JOB CARDS  — with bookmark button when signed in
  ================================================================= */
  function renderJobs(jobs) {
    const list    = document.getElementById('jobs-list');
    const counter = document.getElementById('results-count');
    if (!list) return;

    if (counter) counter.innerHTML = `<strong>${jobs.length}</strong> opportunit${jobs.length === 1 ? 'y' : 'ies'} found`;

    if (jobs.length === 0) {
      list.innerHTML = `
        <div class="no-results">
          <svg width="48" height="48" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <h3>No opportunities found</h3>
          <p>Try adjusting your filters or search term.</p>
        </div>`;
      return;
    }

    lastRendered = jobs;
    const visible = jobs.slice(0, shownCount);
    list.innerHTML = visible.map(j => {
      const days    = daysUntil(j.deadline);
      const urgent  = days <= 7;
      const t       = TYPES[j.type] || { label: j.type, color: '#888', text: '#fff', icon: '' };
      const country = AFRICAN_COUNTRIES.find(c => c.id === j.country);
      const bgCol   = orgColour(j.organisation);
      const inits   = orgInitials(j.organisation);
      const saved   = Auth?.isSaved(j.id);
      return `
        <article class="job-card type-${j.type}" data-id="${j.id}">
          <div class="job-card-left">
            <div class="job-card-tags">
              ${j.paid_listing ? '<span class="badge badge-featured">Featured</span>' : ''}
              <span class="badge badge-${j.type}">${t.label}</span>
            </div>
            <div class="job-card-logo-row">
              <div class="job-card-logo ${j.logo_url ? '' : 'logo-fallback'}" style="background:${bgCol}" aria-hidden="true">
                <img class="org-logo-img" data-org="${esc(j.organisation)}" alt="${esc(j.organisation)}" ${j.logo_url ? `src="${esc(j.logo_url)}"` : 'style="display:none"'} onerror="this.style.display='none';this.closest('.job-card-logo').classList.add('logo-fallback')">
                <span class="initials">${inits}</span>
              </div>
              <div class="job-card-org" title="${esc(j.organisation)}">${esc(j.organisation)}</div>
            </div>
            <h3><button type="button" class="job-card-open">${esc(j.title)}</button></h3>
            <div class="job-card-meta">
              <span class="job-card-meta-item">
                <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                <span title="${esc(placeText(j, true))}">${esc(placeText(j))}</span>
              </span>
              ${hasSalary(j.salary) ? `<span class="job-card-meta-item">
                <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1"/></svg>
                ${esc(j.salary)}
              </span>` : ''}
              ${j.sector ? `<span class="job-card-meta-item">
                <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5"/></svg>
                ${esc(j.sector)}
              </span>` : ''}
            </div>
          </div>
          <div class="job-card-right">
            ${days !== Infinity ? `<span class="deadline-pill ${urgent ? 'urgent' : 'normal'}">
              <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              ${days}d left
            </span>` : '<span class="deadline-pill normal">Rolling</span>'}
            <span class="posted-date">Posted ${formatDate(j.posted)}</span>
            ${currentUser ? `
            <button class="bookmark-btn ${saved ? 'saved' : ''}" data-job-id="${j.id}" aria-label="${saved ? 'Unsave' : 'Save'} ${esc(j.title)}" title="${saved ? 'Saved to profile' : 'Save to profile'}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="${saved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/></svg>
              ${saved ? 'Saved' : 'Save'}
            </button>` : ''}
          </div>
        </article>`;
    }).join('') + (jobs.length > visible.length ? `
        <div class="load-more-wrap">
          <button type="button" class="btn btn-outline" id="load-more-btn">Show more roles</button>
          <p class="load-more-note">Showing ${visible.length} of ${jobs.length}</p>
        </div>` : '');

    const moreBtn = document.getElementById('load-more-btn');
    if (moreBtn) moreBtn.addEventListener('click', () => {
      const firstNew = shownCount;
      shownCount += PAGE_SIZE;
      renderJobs(lastRendered);
      const next = list.querySelectorAll('.job-card-open')[firstNew];
      if (next) next.focus({ preventScroll: true });
    });

    // Async-load org logos by name
    loadOrgLogos(visible);

    // Click anywhere on a card opens it (ignore bookmark clicks). Keyboard and
    // screen reader users reach the card through its title button.
    list.querySelectorAll('.job-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('.bookmark-btn')) return;
        openModal(card.dataset.id);
      });
    });

    // Bookmark buttons
    if (currentUser) {
      list.querySelectorAll('.bookmark-btn').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const jobId   = btn.dataset.jobId;
          const job     = allJobs.find(j => j.id === jobId);
          const wasSaved = btn.classList.contains('saved');
          btn.classList.toggle('saved', !wasSaved);
          btn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="${!wasSaved?'currentColor':'none'}" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/></svg> ${!wasSaved?'Saved':'Save'}`;
          if (wasSaved) {
            await Auth?.unsaveJob(currentUser.id, jobId);
          } else {
            await Auth?.saveJob(currentUser.id, jobId, job);
          }
        });
      });
    }
  }

  // Jobs this page is about: one country on /jobs-<country> pages, else all
  function pageJobs() {
    const c = document.body.dataset.country;
    return c ? allJobs.filter(j => jobCountryIds(j).includes(c)) : allJobs;
  }

  function updateTypeCounts() {
    const jobs = pageJobs();
    Object.keys(TYPES).forEach(type => {
      const el = document.getElementById('filter-count-' + type);
      if (!el) return;
      const n = jobs.filter(j => j.type === type).length;
      el.textContent = n;
      const row = el.closest('.filter-check');
      if (row) row.style.display = n ? '' : 'none';
    });
  }

  function renderActiveFilters() {
    const bar = document.getElementById('active-filters');
    if (!bar) return;
    const tags = [];
    state.types.forEach(t   => tags.push({ label: TYPES[t].label, remove: () => { state.types.delete(t); document.querySelector(`[data-filter-type="${t}"]`).checked = false; applyFilters(); } }));
    state.regions.forEach(r => tags.push({ label: r, remove: () => { state.regions.delete(r); document.querySelector(`[data-filter-region="${r}"]`).checked = false; applyFilters(); } }));
    if (activeCountry) {
      const c = AFRICAN_COUNTRIES.find(c => c.id === activeCountry);
      if (c) tags.push({ label: c.name, remove: () => { activeCountry = null; document.getElementById('map-reset-btn').style.display = 'none'; applyFilters(); } });
    }
    if (state.remoteOnly) tags.push({ label: 'Remote only', remove: () => { state.remoteOnly = false; document.getElementById('filter-remote-only').checked = false; applyFilters(); } });
    if (state.query) tags.push({ label: `"${state.query}"`, remove: () => { state.query = ''; document.getElementById('search-filter').value = ''; applyFilters(); } });
    if (tags.length === 0) { bar.innerHTML = ''; return; }
    bar.innerHTML = '<span class="active-filters-label">Filters:</span>' + tags.map((tag, i) =>
      `<button class="active-filter-tag" data-tag-i="${i}">${esc(tag.label)} <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="2"><line x1="2" y1="2" x2="8" y2="8"/><line x1="8" y1="2" x2="2" y2="8"/></svg></button>`
    ).join('');
    bar.querySelectorAll('.active-filter-tag').forEach(btn => {
      btn.addEventListener('click', () => tags[+btn.dataset.tagI].remove());
    });
  }

  /* ================================================================
     MODAL
  ================================================================= */
  let modalReturnFocus = null;
  function openModal(id) {
    const job = allJobs.find(j => j.id === id);
    if (!job) return;
    // Remember where keyboard users were, to put them back on close
    if (!document.getElementById('modal-backdrop').classList.contains('open')) modalReturnFocus = document.activeElement;
    trackView(id);
    const t       = TYPES[job.type];
    const country = AFRICAN_COUNTRIES.find(c => c.id === job.country);
    const days    = daysUntil(job.deadline);
    const urgent  = days <= 7;
    document.getElementById('modal-org').textContent   = job.organisation;
    document.getElementById('modal-title').textContent = job.title;
    document.getElementById('modal-type').innerHTML    = `${job.paid_listing ? '<span class="badge badge-featured">Featured</span> ' : ''}<span class="badge badge-${job.type}">${t.label}</span>`;
    // Show "City, Country" but avoid "Kenya, Kenya" if location already is the country
    document.getElementById('modal-location').textContent = placeText(job, true);
    document.getElementById('modal-deadline').innerHTML = `<span class="${urgent ? 'deadline-pill urgent' : ''}">${formatDate(job.deadline)}${urgent ? ' (' + days + 'd left)' : ''}</span>`;
    const salEl = document.getElementById('modal-salary');
    salEl.textContent = job.salary || '';
    salEl.closest('.modal-meta-item').style.display = hasSalary(job.salary) ? '' : 'none';
    document.getElementById('modal-sector').textContent  = job.sector || '';
    document.getElementById('modal-sector').closest('.modal-meta-item').style.display = job.sector ? '' : 'none';
    const expEl = document.getElementById('modal-experience');
    if (expEl) expEl.textContent = job.experience || '—';
    document.getElementById('modal-posted').textContent  = formatDate(job.posted);
    document.getElementById('modal-description').innerHTML = formatAsHtml(job.description);

    // Internal links — country + sector (SEO internal linking)
    const relatedEl      = document.getElementById('modal-related-links');
    const countryLinkEl  = document.getElementById('modal-country-link');
    const sectorLinkEl   = document.getElementById('modal-sector-link');
    if (relatedEl && countryLinkEl && sectorLinkEl) {
      const countryName = country?.name || job.location;
      countryLinkEl.href        = `/opportunities?country=${encodeURIComponent(job.country || '')}`;
      countryLinkEl.textContent = `More ${countryName} jobs →`;
      const sectorSlug = encodeURIComponent((job.sector || '').toLowerCase().replace(/\s+&\s+/g,'').replace(/\s+/g,'-'));
      sectorLinkEl.href        = `/opportunities?sector=${sectorSlug}`;
      sectorLinkEl.textContent = `More ${job.sector || 'sector'} roles →`;
      sectorLinkEl.style.display = job.sector ? '' : 'none';
      relatedEl.style.display = 'flex';
    }

    // CV nudge — tracked as a GA event, not UTM tags: UTMs on internal links
    // start a new GA session and wipe the visitor's real source (Google, LinkedIn…)
    const cvNudge = document.getElementById('modal-cv-nudge-btn');
    if (cvNudge) {
      cvNudge.href = '/cv-analyser?job=' + encodeURIComponent(id);  // opens a review for this job
      cvNudge.onclick = () => {
        if (typeof gtag === 'function') gtag('event', 'cv_nudge_click', { listing_id: id, listing_title: job.title });
      };
    }

    // WhatsApp share — injected next to Share so every page with the modal gets it
    const shareBtnEl = document.getElementById('modal-share-btn');
    if (shareBtnEl) {
      let waBtn = document.getElementById('modal-whatsapp-btn');
      if (!waBtn) {
        waBtn = document.createElement('a');
        waBtn.id = 'modal-whatsapp-btn';
        waBtn.className = 'btn btn-outline btn-sm';
        waBtn.target = '_blank';
        waBtn.rel = 'noopener';
        waBtn.title = 'Share on WhatsApp';
        waBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.04 21.5h-.01a9.45 9.45 0 01-4.82-1.32l-.35-.21-3.58.94.96-3.49-.23-.36a9.43 9.43 0 01-1.45-5.04c0-5.22 4.25-9.47 9.48-9.47a9.4 9.4 0 016.7 2.78 9.4 9.4 0 012.77 6.7c0 5.23-4.25 9.47-9.47 9.47zm8.06-17.54A11.33 11.33 0 0012.04.62C5.76.62.65 5.73.65 12.01c0 2.01.52 3.97 1.52 5.69L.55 23.6l6.04-1.58a11.37 11.37 0 005.44 1.39h.01c6.28 0 11.39-5.11 11.39-11.39 0-3.04-1.19-5.9-3.33-8.06z"/></svg> WhatsApp';
        shareBtnEl.insertAdjacentElement('afterend', waBtn);
      }
      const waUrl = `${location.origin}${window.AfroramaSupabase.jobPath(job)}?utm_source=whatsapp&utm_medium=share`;
      waBtn.href = `https://wa.me/?text=${encodeURIComponent(`${job.title} at ${job.organisation} · apply via afrorama: ${waUrl}`)}`;
      waBtn.onclick = () => {
        if (typeof gtag === 'function') gtag('event', 'share', { method: 'whatsapp', item_id: id });
      };
    }

    // Share button
    const shareBtn = document.getElementById('modal-share-btn');
    if (shareBtn) {
      shareBtn.onclick = async () => {
        const shareUrl = `${location.origin}${window.AfroramaSupabase.jobPath(job)}?utm_source=afrorama&utm_medium=share`;
        const shareData = { title: job.title, text: `${job.title} at ${job.organisation}`, url: shareUrl };
        if (navigator.share && navigator.canShare?.(shareData)) {
          await navigator.share(shareData);
        } else {
          await navigator.clipboard.writeText(shareUrl);
          const orig = shareBtn.textContent;
          shareBtn.textContent = '✓ Link copied!';
          setTimeout(() => { shareBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg> Share'; }, 2000);
        }
      };
    }

    // Save button in modal footer
    const saveBtn = document.getElementById('modal-save-btn');
    if (saveBtn && currentUser) {
      const saved = Auth?.isSaved(id);
      saveBtn.textContent = saved ? '✓ Saved to profile' : '+ Save to profile';
      saveBtn.classList.toggle('saved', !!saved);
      saveBtn.style.display = 'inline-flex';
      saveBtn.onclick = async () => {
        const nowSaved = saveBtn.classList.contains('saved');
        if (nowSaved) {
          await Auth?.unsaveJob(currentUser.id, id);
          saveBtn.textContent = '+ Save to profile';
        } else {
          await Auth?.saveJob(currentUser.id, id, job);
          saveBtn.textContent = '✓ Saved to profile';
        }
        saveBtn.classList.toggle('saved');
        // Refresh bookmark button on card too
        const cardBtn = document.querySelector(`.bookmark-btn[data-job-id="${id}"]`);
        if (cardBtn) cardBtn.click(); // re-trigger to sync state
      };
    } else if (saveBtn) {
      saveBtn.style.display = 'none';
    }

    // Apply Now button — UTM link + click tracking
    const applyBtn = document.getElementById('modal-apply-btn');
    if (applyBtn) {
      const raw = String(job.apply_url || job.utm_url || '').trim();
      const dest = /^https?:\/\//i.test(raw) ? raw : '#';
      if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(raw)) {
        applyBtn.href = `mailto:${raw}?subject=${encodeURIComponent(`Application: ${job.title} (via afrorama)`)}`;
      } else if (dest !== '#') {
        // Build UTM link on the fly
        const campaign = encodeURIComponent((job.organisation||'afrorama').toLowerCase().replace(/\s+/g,'-'));
        const content  = encodeURIComponent((job.title||'job').toLowerCase().replace(/\s+/g,'-').slice(0,40));
        const sep = dest.includes('?') ? '&' : '?';
        applyBtn.href = `${dest}${sep}utm_source=afrorama&utm_medium=jobboard&utm_campaign=${campaign}&utm_content=${content}`;
      } else {
        applyBtn.href = '#';
      }
      applyBtn.onclick = () => { trackApplyClick(id); };
    }

    // Report issue button — flags broken link / expired deadline / wrong details
    const reportBtn = document.getElementById('modal-report-btn');
    if (reportBtn) {
      // Reset state each time a (possibly different) listing's modal opens —
      // this button is a single reused DOM element, not recreated per job.
      reportBtn.disabled = false;
      reportBtn.textContent = 'Report a problem';
      reportBtn.onclick = async () => {
        const reason = prompt('What\'s wrong with this listing? (e.g. "link broken", "deadline already passed", "wrong location")', 'Deadline already passed or link broken');
        if (reason === null) return; // user cancelled
        reportBtn.disabled = true;
        reportBtn.textContent = 'Reporting…';
        try {
          // invoke() sends the site's public key, which the function's gateway requires
          const { error } = await window.AfroramaSupabase.getSupabase().functions.invoke('report-listing', {
            body: {
              listingId:    job.id,
              title:        job.title,
              organisation: job.organisation,
              applyUrl:     job.apply_url,
              reason,
            },
          });
          if (error) throw error;
          reportBtn.textContent = 'Reported. Thank you.';
        } catch (err) {
          console.error('[opportunities] report-listing failed:', err);
          alert('Sorry, that did not send. Please try again in a minute.');
          reportBtn.textContent = 'Report a problem';
          reportBtn.disabled = false;
        }
      };
    }

    const backdrop = document.getElementById('modal-backdrop');
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    // Move focus into the popup so keyboard and screen reader users land on it
    requestAnimationFrame(() => backdrop.focus({ preventScroll: true }));
    // Update URL so this job is shareable/bookmarkable
    const shareUrl = `${location.pathname}?job=${encodeURIComponent(id)}`;
    history.replaceState(null, '', shareUrl);
  }

  function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (!backdrop.classList.contains('open')) return;
    backdrop.classList.remove('open');
    document.body.style.overflow = '';
    if (modalReturnFocus && document.contains(modalReturnFocus)) modalReturnFocus.focus({ preventScroll: true });
    modalReturnFocus = null;
    // Restore clean URL when modal closes
    history.replaceState(null, '', location.pathname);
  }

  function showExpiredToast() {
    const existing = document.getElementById('expired-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'expired-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = `
      <span>This listing has expired. Browse current opportunities below.</span>
      <button aria-label="Dismiss" onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;color:inherit;font-size:1.125rem;line-height:1;padding:0 0 0 10px;opacity:.7;">✕</button>
    `;
    Object.assign(toast.style, {
      position: 'fixed', bottom: '24px', left: '50%',
      transform: 'translateX(-50%)',
      background: '#1C1D1C', color: '#fff',
      padding: '13px 20px', borderRadius: '100px',
      boxShadow: '0 4px 20px rgba(0,0,0,.22)',
      display: 'flex', alignItems: 'center', gap: '8px',
      fontSize: '.88rem', fontWeight: '600',
      zIndex: '9999', whiteSpace: 'nowrap',
      border: '2px solid rgba(255,255,255,.12)',
      animation: 'toastIn .25s ease-out',
    });
    document.body.appendChild(toast);

    // Inject keyframe once
    if (!document.getElementById('toast-style')) {
      const s = document.createElement('style');
      s.id = 'toast-style';
      s.textContent = '@keyframes toastIn{from{opacity:0;transform:translateX(-50%) translateY(12px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}';
      document.head.appendChild(s);
    }

    setTimeout(() => toast.remove(), 6000);
  }

  /* ================================================================
     INIT
  ================================================================= */
  async function init() {
    // Show loading state
    const listEl = document.getElementById('jobs-list');
    if (listEl) listEl.innerHTML = '<div style="text-align:center;padding:48px 24px;color:var(--gray-dark)">Loading opportunities…</div>';

    // Check auth state for bookmark buttons
    if (Auth) {
      currentUser = await Auth.getUser().catch(() => null);
    }

    // Load listings from Supabase (falls back to static data)
    allJobs = await loadListings();

    buildLeafletMap();

    // Pre-filter for country landing pages (e.g. /jobs-kenya has data-country="KE")
    const prefilterCountry = document.body.dataset.country;
    if (prefilterCountry) activeCountry = prefilterCountry;
    updateTypeCounts();

    // Set header count now that allJobs is loaded (country pages count their own country)
    const headerCount = document.getElementById('opp-header-count');
    if (headerCount) headerCount.textContent = pageJobs().length.toLocaleString('en-GB');

    applyFilters();

    // Deep-link: auto-open modal if ?job=ID is in the URL
    const deepJobId = new URLSearchParams(location.search).get('job');
    if (deepJobId) {
      let deepJob = allJobs.find(j => String(j.id) === deepJobId);
      if (!deepJob) {
        // Not in current results — fetch directly by ID from DB
        const sb = window.AfroramaSupabase?.getSupabase();
        if (sb) {
          const { data } = await sb.from('listings').select(window.AfroramaSupabase.PUBLIC_LISTING_COLUMNS).eq('id', deepJobId).single();
          if (data) { deepJob = data; allJobs.unshift(data); }
        }
      }
      if (deepJob) {
        setTimeout(() => openModal(deepJob.id), 300);
      } else {
        // Job not found (expired or removed) — show friendly toast
        showExpiredToast();
      }
    }

    // Type filters
    document.querySelectorAll('[data-filter-type]').forEach(cb => {
      cb.addEventListener('change', () => {
        cb.checked ? state.types.add(cb.dataset.filterType) : state.types.delete(cb.dataset.filterType);
        applyFilters();
      });
    });

    // Region filters
    document.querySelectorAll('[data-filter-region]').forEach(cb => {
      cb.addEventListener('change', () => {
        cb.checked ? state.regions.add(cb.dataset.filterRegion) : state.regions.delete(cb.dataset.filterRegion);
        applyFilters();
      });
    });

    // Remote-only filter
    document.getElementById('filter-remote-only')?.addEventListener('change', e => {
      state.remoteOnly = e.target.checked;
      applyFilters();
    });

    // Clear buttons
    document.getElementById('clear-types')?.addEventListener('click', () => {
      state.types.clear();
      document.querySelectorAll('[data-filter-type]').forEach(cb => cb.checked = false);
      applyFilters();
    });
    document.getElementById('clear-regions')?.addEventListener('click', () => {
      state.regions.clear();
      document.querySelectorAll('[data-filter-region]').forEach(cb => cb.checked = false);
      applyFilters();
    });

    // Search with scroll-to-results
    const searchEl = document.getElementById('search-filter');
    if (searchEl) {
      let t;
      searchEl.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => {
          state.query = searchEl.value.trim();
          applyFilters();
          if (state.query) document.getElementById('jobs-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 300);
      });
    }

    // ── Phones: top bar search, filter panel and map toggle ──
    const mSearch = document.getElementById('search-mobile');
    if (mSearch && searchEl) {
      mSearch.addEventListener('input', () => { searchEl.value = mSearch.value; searchEl.dispatchEvent(new Event('input')); });
    }
    const sheet = document.getElementById('opp-sidebar');
    const sheetBackdrop = document.getElementById('sheet-backdrop');
    const btnFilters = document.getElementById('btn-filters');
    const setSheet = open => {
      sheet?.classList.toggle('open', open);
      if (sheetBackdrop) sheetBackdrop.hidden = !open;
      btnFilters?.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    };
    btnFilters?.addEventListener('click', () => setSheet(true));
    sheetBackdrop?.addEventListener('click', () => setSheet(false));
    document.getElementById('sheet-close')?.addEventListener('click', () => setSheet(false));
    document.getElementById('sheet-done')?.addEventListener('click', () => {
      setSheet(false);
      document.getElementById('jobs-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    // Badge: how many filters are ticked
    const updateBadge = () => {
      const n = document.querySelectorAll('#opp-sidebar input[type="checkbox"]:checked').length;
      const badge = document.getElementById('filter-badge');
      if (badge) { badge.textContent = n; badge.hidden = n === 0; }
      const done = document.getElementById('sheet-done');
      const count = document.getElementById('results-count')?.textContent.match(/[\d,]+/)?.[0];
      if (done) done.textContent = count ? `Show ${count} roles` : 'Show roles';
    };
    sheet?.addEventListener('change', () => setTimeout(updateBadge, 50));
    sheet?.addEventListener('click', e => { if (e.target.closest('.filter-clear')) setTimeout(updateBadge, 50); });
    const counterEl = document.getElementById('results-count');
    if (counterEl) new MutationObserver(updateBadge).observe(counterEl, { childList: true, subtree: true, characterData: true });
    // Map: hidden on phones until asked for
    document.getElementById('btn-map')?.addEventListener('click', e => {
      const on = document.body.classList.toggle('show-map');
      e.currentTarget.setAttribute('aria-expanded', String(on));
      if (on) setTimeout(() => { oppMap?.invalidateSize(); oppMap?.fitBounds(OPP_AFRICA); document.getElementById('opp-map-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    });

    // Sort
    document.getElementById('sort-select')?.addEventListener('change', e => {
      state.sort = e.target.value;
      applyFilters();
    });

    // Map reset
    // Country dropdown: the same filter as the map dots, for keyboards, screen readers and small screens
    const countrySel = document.getElementById('filter-country');
    if (countrySel) {
      [...AFRICAN_COUNTRIES].sort((a, b) => a.name.localeCompare(b.name)).forEach(c => countrySel.add(new Option(c.name, c.id)));
      countrySel.addEventListener('change', () => {
        activeCountry = countrySel.value || null;
        document.getElementById('map-reset-btn').style.display = activeCountry ? 'inline-flex' : 'none';
        applyFilters();
      });
    }

    document.getElementById('map-reset-btn')?.addEventListener('click', () => {
      activeCountry = null;
      document.getElementById('map-reset-btn').style.display = 'none';
      applyFilters();
    });

    // Modal
    document.getElementById('modal-backdrop')?.addEventListener('click', e => { if (e.target.id === 'modal-backdrop') closeModal(); });
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
    // Keep Tab inside the job popup while it is open
    document.addEventListener('keydown', e => {
      const backdrop = document.getElementById('modal-backdrop');
      if (e.key !== 'Tab' || !backdrop?.classList.contains('open')) return;
      const items = [...backdrop.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === backdrop)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    // URL params
    const params    = new URLSearchParams(location.search);
    const q         = params.get('q');
    const type      = params.get('type');
    const countryP  = params.get('country');
    if (q)       { state.query = q; const el = document.getElementById('search-filter'); if (el) el.value = q; const m = document.getElementById('search-mobile'); if (m) m.value = q; }
    if (type && TYPES[type]) { state.types.add(type); const cb = document.querySelector(`[data-filter-type="${type}"]`); if (cb) cb.checked = true; }
    if (countryP) { activeCountry = countryP; document.getElementById('map-reset-btn').style.display = 'inline-flex'; }
    if (q || type || countryP) applyFilters();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  function esc(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
  }

  function formatAsHtml(text) {
    if (!text) return '';
    // Split at the disclaimer separator line
    const [main, disclaimerRaw] = text.split(/\n─+\n/);
    const lines = (main || '').split('\n').map(l => l.trim()).filter(Boolean);
    let html = '';
    if (lines.length === 0) {
      html = `<p>${esc(text)}</p>`;
    } else if (lines.length === 1) {
      html = `<p>${esc(lines[0].replace(/^[•\-\*]\s*/, ''))}</p>`;
    } else {
      html = '<ul>' + lines.map(l => `<li>${esc(l.replace(/^[•\-\*]\s*/, ''))}</li>`).join('') + '</ul>';
    }
    if (disclaimerRaw) {
      html += `<p class="modal-disclaimer">${esc(disclaimerRaw.trim())}</p>`;
    }
    return html;
  }
})();
