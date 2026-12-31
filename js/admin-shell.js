/* afrorama admin area: shared bar and sign-in check for every admin tool.
 *
 * Load after js/admin-auth.js. If nobody is signed in, the page sends you to
 * /admin to sign in, then back. Signing in only unlocks the screens: every
 * admin action is also checked on the server against ADMIN_PASSWORD. */
(function () {
  const TOOLS = [
    ['/admin', 'Home'],
    ['/admin-opportunities', 'Opportunities'],
    ['/admin-scrape', 'Scrape'],
    ['/admin-free-posts', 'Free posts'],
    ['/admin-sponsors', 'Sponsors'],
    ['/admin-cv-bank', 'CV Bank'],
    ['/admin-salary', 'Salaries'],
    ['/admin-analytics', 'Analytics'],
    ['/newsletter', 'Newsletter'],
  ];
  const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const isHub = here === '/admin';

  function bar() {
    const el = document.createElement('header');
    el.className = 'admin-bar';
    el.innerHTML = `
      <div class="admin-bar-inner">
        <a class="admin-bar-logo" href="/admin"><img src="/assets/logo-mark-96.png" alt="" width="28" height="28"><span>afrorama</span><span class="admin-bar-pill">Admin</span></a>
        <nav class="admin-bar-nav" aria-label="Admin tools">
          ${TOOLS.map(([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
        </nav>
        <div class="admin-bar-end">
          <a href="/" target="_blank" rel="noopener">View site</a>
          <button type="button" class="admin-bar-out">Sign out</button>
        </div>
      </div>`;
    el.querySelector('.admin-bar-out').addEventListener('click', () => {
      window.AfroramaAdmin?.logout();
      location.href = '/admin';
    });
    return el;
  }

  function start() {
    if (!window.AfroramaAdmin) return;
    AfroramaAdmin.isLoggedIn().then(ok => {
      if (!ok) {
        if (!isHub) location.replace('/admin?next=' + encodeURIComponent(location.pathname + location.search));
        return;
      }
      document.body.prepend(bar());
      document.body.classList.add('admin-signed-in');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
