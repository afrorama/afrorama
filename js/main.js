/* ===== afrorama — GLOBAL JS ===== */

(function () {
  /* ---- Mobile Nav ---- */
  const hamburger  = document.getElementById('nav-hamburger');
  const mobileMenu = document.getElementById('nav-mobile-menu');

  if (hamburger && mobileMenu) {
    hamburger.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('open');
      hamburger.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    });
    mobileMenu.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        mobileMenu.classList.remove('open');
        document.body.style.overflow = '';
        hamburger.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* ---- Active nav link ---- */
  // "/opportunities", "/opportunities.html" and "opportunities.html" are the same page
  const norm = p => '/' + String(p || '').split(/[?#]/)[0].replace(/^\/+|\.html$|\/$/g, '');
  const page = norm(location.pathname);
  document.querySelectorAll('.nav-links a, .nav-mobile-menu a').forEach(a => {
    if (norm(a.getAttribute('href')) === page && page !== '/') { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
  });

  /* ---- Nav scroll shadow ---- */
  const nav = document.querySelector('.nav');
  if (nav) {
    const upd = () => nav.classList.toggle('scrolled', scrollY > 10);
    addEventListener('scroll', upd, { passive: true });
    upd();
  }

  /* ---- Changemaker picture (career explorer result) ---- */
  function loadCharacters() {
    if (window.CE_CHAR) return Promise.resolve();
    return new Promise(res => {
      const sc = document.createElement('script');
      sc.src = '/js/ce-characters.js'; sc.onload = res; sc.onerror = res;
      document.head.appendChild(sc);
    });
  }
  async function showChangemaker(el, key) {
    if (!el) return;
    await loadCharacters();
    const svg = window.CE_CHAR && window.CE_CHAR(key);
    if (svg) { el.innerHTML = svg; el.classList.add('has-changemaker'); }
  }
  window.AfroramaChangemaker = { show: showChangemaker };

  /* ---- Auth state in nav ---- */
  async function updateNavAuth() {
    const Auth = window.AfroramaAuth;
    if (!Auth) return;
    const user = await Auth.getUser().catch(() => null);

    const ctaGroup  = document.querySelector('.nav-cta-group');
    const mobileMenu = document.getElementById('nav-mobile-menu');

    if (!user) {
      // Show Sign in link (before "Post a role") if not already present
      if (ctaGroup && !ctaGroup.querySelector('a[href="/auth"]')) {
        const a = document.createElement('a');
        a.href = '/auth';
        a.className = 'btn btn-outline btn-sm';
        a.textContent = 'Sign in';
        ctaGroup.insertBefore(a, ctaGroup.firstChild);
      }
      if (mobileMenu && !mobileMenu.querySelector('a[href="/auth"]')) {
        const a = document.createElement('a');
        a.href = '/auth';
        a.textContent = 'Sign in';
        mobileMenu.insertBefore(a, mobileMenu.querySelector('a[href="/post"]'));
      }
      return;
    }

    // Changemaker picture: the latest career explorer result. If they took the
    // quiz before signing in, save it to their profile now.
    let changemaker = null;
    try { changemaker = (await Auth.getProfile(user.id)).profile?.changemaker || null; } catch (e) {}
    if (!changemaker) {
      try { changemaker = localStorage.getItem('afrorama_changemaker'); } catch (e) {}
      if (changemaker && window.AfroramaSupabase && !window.AfroramaSupabase.isDemoMode()) {
        window.AfroramaSupabase.getSupabase().rpc('set_my_changemaker', { p_result: changemaker }).then(() => {});
      }
    }
    const name      = user.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Account';
    const firstName = name.split(' ')[0];
    const initials  = name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

    // Desktop nav — inject avatar menu into nav-cta-group
    if (ctaGroup && !ctaGroup.querySelector('.nav-user-menu')) {
      ctaGroup.innerHTML = '';
      const menu = document.createElement('div');
      menu.className = 'nav-user-menu';
      menu.innerHTML = `
        <button class="nav-user-btn" aria-haspopup="true" aria-expanded="false">
          <div class="nav-user-avatar">${initials}</div>
          <span class="nav-user-name">${firstName}</span>
          <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div class="nav-user-dropdown">
          <a href="/profile">My profile</a>
          <hr style="border:none;border-top:1px solid var(--gray-mid);margin:4px 0;">
          <button class="nav-signout-btn">Sign out</button>
        </div>`;
      ctaGroup.appendChild(menu);
      if (changemaker) showChangemaker(menu.querySelector('.nav-user-avatar'), changemaker);

      const btn      = menu.querySelector('.nav-user-btn');
      const dropdown = menu.querySelector('.nav-user-dropdown');
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const open = dropdown.classList.toggle('open');
        btn.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('click', () => dropdown.classList.remove('open'));
      menu.querySelector('.nav-signout-btn').addEventListener('click', () => Auth.signOut());
    }

    // Mobile menu
    if (mobileMenu && !mobileMenu.querySelector('.nav-signout-btn')) {
      const signOutBtn = document.createElement('button');
      signOutBtn.className = 'btn btn-outline nav-signout-btn';
      signOutBtn.textContent = 'Sign out (' + firstName + ')';
      signOutBtn.addEventListener('click', () => Auth.signOut());
      mobileMenu.appendChild(signOutBtn);
    }
  }

  updateNavAuth();
})();

// Footer copyright year, so it never goes stale
document.querySelectorAll('.footer-year').forEach(el => { el.textContent = new Date().getFullYear(); });

// "Skip to content" for keyboard and screen-reader users: jumps past the nav
(function () {
  const nav = document.getElementById('main-nav');
  if (!nav || document.querySelector('.skip-link')) return;
  let target = document.querySelector('main') || nav.nextElementSibling;
  while (target && (target.id === 'nav-mobile-menu' || target.tagName === 'SCRIPT')) target = target.nextElementSibling;
  if (!target) return;
  if (!target.id) target.id = 'main-content';
  target.setAttribute('tabindex', '-1');
  const link = document.createElement('a');
  link.className = 'skip-link';
  link.href = '#' + target.id;
  link.textContent = 'Skip to content';
  document.body.prepend(link);
})();

/* ---- Footer sign-up: weekly job alerts with every new role ----
   Goes through the subscribe-alerts function, which emails a confirm link.
   Nothing is sent until the person confirms. */
(function () {
  const URL = 'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/subscribe-alerts';
  const KEY = 'sb_publishable_HeGZfQZEDI_IR46a2Ezp-Q_tIUdhF6_'; // public key, safe in the browser
  document.querySelectorAll('[data-footer-signup]').forEach(form => {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const input = form.querySelector('input[type="email"]');
      const btn = form.querySelector('button');
      const msg = form.querySelector('.footer-signup-msg');
      const email = input.value.trim().toLowerCase();
      const say = (text, cls) => { msg.textContent = text; msg.className = 'footer-signup-msg ' + cls; };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Please enter a valid email address.', 'err'); input.focus(); return; }
      btn.disabled = true; btn.textContent = 'Signing up…';
      try {
        const res = await fetch(URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY },
          // empty lists = every region, sector and type
          body: JSON.stringify({ action: 'subscribe', email, types: [], regions: [], sectors: [], frequency: 'weekly' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
        say('Nearly done: check your inbox and press the button in our email to confirm. ', 'ok');
        // Offer the full form, with their email carried over (in this tab only, never in the web address)
        try { sessionStorage.setItem('afrorama_alert_email', email); } catch (e) {}
        const more = document.createElement('a');
        more.href = '/job-alerts'; more.textContent = 'Choose sectors and regions';
        msg.appendChild(more);
        input.value = '';
        btn.textContent = 'Check your inbox';
        if (typeof gtag === 'function') gtag('event', 'footer_signup');
      } catch (err) {
        console.error('[footer signup]', err);
        say('Sorry, that did not work. Try again, or use the job alerts page.', 'err');
        btn.disabled = false; btn.textContent = 'Sign up';
      }
    });
  });
})();


// Back-to-top arrow on long pages (opt in with a data-to-top attribute)
(function () {
  if (!document.querySelector('[data-to-top]')) return;
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'to-top'; btn.setAttribute('aria-label', 'Back to top');
  btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  document.body.appendChild(btn);
  function toggle() { btn.classList.toggle('show', window.scrollY > 600); }
  window.addEventListener('scroll', toggle, { passive: true }); toggle();
  btn.addEventListener('click', function () {
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    var h1 = document.querySelector('h1');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  });
})();

/* Draw each yellow highlight when it scrolls into view (see .hl in main.css) */
(function () {
  const run = () => {
    const words = [...document.querySelectorAll('.hl')];
    if (!words.length || !('IntersectionObserver' in window)) return;
    document.documentElement.classList.add('hl-anim');
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('drawn'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -15% 0px' });
    words.forEach(w => io.observe(w));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
