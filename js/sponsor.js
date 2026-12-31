/**
 * afrorama: sponsored card in the job lists
 *
 * On /opportunities and the /jobs-<country> pages, shows today's sponsor
 * (if there is one) after the 3rd job, then after every 10 more jobs.
 * Counts one view when the first card is on screen, and each click.
 * Sponsors are managed on admin-sponsors.html.
 *
 * AfroramaSponsor.card(sponsor) is also used by the admin page preview,
 * so the preview is exactly what visitors see.
 */
(function () {
  const BASE = 'https://vqchwioyhyiuunpyildz.supabase.co/rest/v1/rpc/';
  const KEY  = 'sb_publishable_HeGZfQZEDI_IR46a2Ezp-Q_tIUdhF6_';
  const FIRST_AFTER = 3;   // after the 3rd job
  const EVERY       = 10;  // then every 10 jobs

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function withUtm(link) {
    try {
      const u = new URL(link);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '#';
      if (!u.searchParams.has('utm_source')) {
        u.searchParams.set('utm_source', 'afrorama');
        u.searchParams.set('utm_medium', 'sponsored_card');
      }
      return u.toString();
    } catch { return '#'; }
  }

  function card(s) {
    const el = document.createElement('aside');
    el.className = 'sponsor-card';
    el.setAttribute('aria-label', `Sponsored: ${s.name}`);
    const initials = esc(String(s.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase());
    el.innerHTML = `
      <div class="sponsor-card-top">
        <span class="sponsor-card-label">Sponsored</span>
        <a class="sponsor-card-adv" href="/advertise">Advertise on afrorama</a>
      </div>
      <div class="sponsor-card-main">
        <div class="sponsor-card-text">
          <span class="sponsor-card-logo" aria-hidden="true">${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="">` : initials}</span>
          <div>
            <p class="sponsor-card-name">${esc(s.name)}</p>
            <h3 class="sponsor-card-headline">${esc(s.headline)}</h3>
            <p class="sponsor-card-body">${esc(s.body)}</p>
          </div>
        </div>
        <a class="sponsor-card-btn" href="${esc(withUtm(s.link))}" target="_blank" rel="sponsored noopener">${esc(s.button_label)}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span class="sr-only"> (opens in a new tab)</span></a>
      </div>`;
    return el;
  }

  window.AfroramaSponsor = { card, withUtm };

  const list = document.getElementById('jobs-list');
  if (!list) return;                       // only the job list pages show it

  function rpc(name, body) {
    return fetch(BASE + name, {
      method: 'POST', keepalive: true,
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
  }

  let sponsor = null, viewed = false, io = null;

  function count(kind) { rpc('count_sponsor', { p_id: sponsor.id, p_kind: kind }).catch(() => {}); }

  function place() {
    observer.disconnect();
    list.querySelectorAll(':scope > .sponsor-card').forEach(n => n.remove());
    const jobs = [...list.querySelectorAll(':scope > .job-card')];
    for (let i = FIRST_AFTER - 1; i < jobs.length - 1; i += EVERY) {
      const c = card(sponsor);
      c.querySelector('.sponsor-card-btn').addEventListener('click', () => count('click'));
      jobs[i].after(c);
      if (!viewed && io) io.observe(c);
    }
    observer.observe(list, { childList: true });
  }

  const observer = new MutationObserver(place);

  rpc('get_live_sponsor').then(r => r.ok ? r.json() : []).then(rows => {
    sponsor = Array.isArray(rows) ? rows[0] : null;
    if (!sponsor) return;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(entries => {
        if (!viewed && entries.some(e => e.isIntersecting)) {
          viewed = true; count('view'); io.disconnect();
        }
      }, { threshold: 0.5 });
    }
    place();
  }).catch(() => {});
})();
