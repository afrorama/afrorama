/**
 * Page shell shared by the server-rendered pages (job and employer pages):
 * head, nav and footer, matching the static site.
 */

const { SITE_URL, esc } = require('./_shared');

function page({ title, description, canonical, robots, body, ld, ogTitle, css = '', mainClass = '' }) {
  const lds = (Array.isArray(ld) ? ld : [ld]).filter(Boolean);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-2VQCQTDVQG"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());/(^|\.)afrorama\.org$/.test(location.hostname)&&gtag('config','G-2VQCQTDVQG');</script>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${robots}">
  ${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
  <meta property="og:type" content="website">
  ${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
  <meta property="og:title" content="${esc(ogTitle || title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${SITE_URL}/assets/hero.jpg">
  <meta property="og:site_name" content="afrorama">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&family=Sora:wght@600;700&family=Playfair+Display:ital,wght@1,700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/main.css">
  ${lds.map(l => `<script type="application/ld+json">${l}</script>`).join('\n  ')}
  <style>${css}</style>
</head>
<body>
<nav class="nav" id="main-nav" role="navigation" aria-label="Main navigation">
  <div class="nav-inner">
    <a class="nav-logo" href="/" aria-label="afrorama home">
      <img src="/assets/logo-mark-96.png" class="nav-logo-icon" alt="" aria-hidden="true">
      <span class="nav-logo-text">afrorama</span>
    </a>
    <ul class="nav-links" role="list">
      <li><a href="/opportunities">Find opportunities</a></li>
      <li><a href="/career-explorer">Find your path</a></li>
      <li><a href="/cv-analyser">Prepare your CV</a></li>
      <li><a href="/salary">Compare salaries</a></li>
    </ul>
    <div class="nav-cta-group">
      <a href="/post" class="btn btn-primary btn-sm">Post a role</a>
    </div>
    <button class="nav-hamburger" id="nav-hamburger" aria-label="Open menu" aria-expanded="false" aria-controls="nav-mobile-menu"><span></span><span></span><span></span></button>
  </div>
</nav>
<div class="nav-mobile-menu" id="nav-mobile-menu" role="dialog" aria-label="Mobile menu">
  <a href="/opportunities">Find opportunities</a>
  <a href="/career-explorer">Find your path</a>
  <a href="/cv-analyser">Prepare your CV</a>
  <a href="/salary">Compare salaries</a>
  <a href="/post" class="btn btn-primary">Post a role</a>
</div>

<main class="${mainClass}">
  <div class="container">
${body}
  </div>
</main>

<footer class="footer" aria-label="Site footer">
  <div class="container">
    <div class="footer-signup">
      <div class="footer-signup-text">
        <h2>Social impact jobs in your inbox</h2>
        <p>A free weekly email with new roles across Africa. Unsubscribe anytime.</p>
      </div>
      <form class="footer-signup-form" data-footer-signup novalidate>
        <label class="sr-only" for="footer-email">Email address</label>
        <input id="footer-email" name="email" type="email" required placeholder="Your email address" autocomplete="email">
        <button class="btn btn-primary" type="submit">Sign up</button>
        <p class="footer-signup-msg" role="status" aria-live="polite"></p>
      </form>
    </div>
    <div class="footer-grid">
      <div class="footer-brand">
        <div class="footer-logo">
          <img src="/assets/logo-mark-96.png" class="footer-logo-icon" alt="" aria-hidden="true">
          <span style="font-size:1.125rem;font-weight:800;letter-spacing:-.03em;">afrorama</span>
        </div>
        <p>Africa's dedicated platform for social impact careers. Connecting talent with organisations driving meaningful change across all 54 countries.</p>
        <a href="https://www.linkedin.com/company/afrorama" class="footer-social" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>
          <span>Follow us on LinkedIn</span>
        </a>
      </div>
      <div class="footer-col">
        <h3>Tools</h3>
        <ul>
          <li><a href="/cv-analyser">Prepare your CV</a></li>
          <li><a href="/salary">Compare salaries</a></li>
          <li><a href="/employers">Find employers</a></li>
          <li><a href="/post">Post an opportunity</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h3>Opportunities</h3>
        <ul>
          <li><a href="/opportunities?type=jobs">Jobs</a></li>
          <li><a href="/opportunities?type=internship">Internships</a></li>
          <li><a href="/opportunities?type=capacity">Fellowships</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h3>Company</h3>
        <ul>
          <li><a href="/privacy">Privacy policy</a></li>
          <li><a href="/terms">Terms of use</a></li>
          <li><a href="/advertise">Advertise</a></li>
          <li><a href="mailto:hello@afrorama.org">Contact us</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© <span class="footer-year">2027</span> afrorama. All rights reserved.</span>
      <span>Social impact jobs across Africa, updated every morning</span>
    </div>
  </div>
</footer>

<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script src="/js/supabase.js"></script>
<script src="/js/auth.js"></script>
<script src="/js/main.js"></script>
</body>
</html>`;
}

function send(res, status, html, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(html);
}

module.exports = { page, send };
