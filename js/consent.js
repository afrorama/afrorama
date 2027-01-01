// Cookie consent for Google Analytics.
// GA is only loaded after someone says yes. Their answer is kept in local
// storage (essential, no cookie) so we only ask once. "Cookie settings" in
// the footer opens the question again.
(function () {
  var GA_ID = 'G-2VQCQTDVQG';
  var KEY = 'afrorama-cookies';
  var live = /(^|\.)afrorama\.org$/.test(location.hostname);

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

  function getChoice() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function setChoice(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  function loadGA() {
    if (!live || window.__afroramaGA) return;
    window.__afroramaGA = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    gtag('js', new Date());
    gtag('config', GA_ID);
  }

  // Remove Google Analytics cookies if someone changes their mind.
  function clearGA() {
    window['ga-disable-' + GA_ID] = true;
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!/^_ga/.test(name)) return;
      var host = location.hostname.replace(/^www\./, '');
      ['', '; domain=.' + host, '; domain=' + location.hostname].forEach(function (d) {
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d;
      });
    });
  }

  if (getChoice() === 'yes') loadGA();

  var COOKIE_SVG =
    '<svg class="cookie-pic" viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M32 4a28 28 0 1 0 28 28 9 9 0 0 1-9-9 9 9 0 0 1-9-9 9 9 0 0 1-10-10z" fill="#FFE400" stroke="#E6CE00" stroke-width="2"/>' +
      '<circle cx="22" cy="24" r="3.5" fill="#DDA63A"/><circle cx="36" cy="36" r="3" fill="#DDA63A"/>' +
      '<circle cx="21" cy="42" r="4" fill="#DDA63A"/><circle cx="44" cy="47" r="3" fill="#DDA63A"/>' +
      '<circle cx="31" cy="51" r="2" fill="#DDA63A"/>' +
      '<circle cx="50" cy="10" r="2.5" fill="#FFE400"/><circle cx="57" cy="19" r="1.8" fill="#FFE400"/>' +
    '</svg>';

  function showBanner() {
    if (document.querySelector('.cookie-banner')) return;
    var box = document.createElement('div');
    box.className = 'cookie-banner';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-labelledby', 'cookie-title');
    box.innerHTML =
      COOKIE_SVG +
      '<div class="cookie-body">' +
        '<h2 id="cookie-title">Fancy a cookie?</h2>' +
        '<p>We\'d like to use Google Analytics to count visits and see which pages help people find work. ' +
        'No ads, and we never sell your data. Say no and everything works just the same. ' +
        '<a href="/privacy#cookies">More on cookies</a></p>' +
        '<div class="cookie-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-cookie="yes">Fine, count me in</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-cookie="no">No thanks</button>' +
        '</div>' +
      '</div>';
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cookie]');
      if (!btn) return;
      var yes = btn.getAttribute('data-cookie') === 'yes';
      setChoice(yes ? 'yes' : 'no');
      if (yes) loadGA(); else clearGA();
      box.classList.add('cookie-banner--out');
      setTimeout(function () { box.remove(); }, 250);
    });
    document.body.appendChild(box);
  }

  function addFooterLink() {
    var link = document.querySelector('.footer a[href="/terms"]');
    if (!link || document.querySelector('[data-cookie-settings]')) return;
    var li = document.createElement('li');
    li.innerHTML = '<a href="#" data-cookie-settings>Cookie settings</a>';
    link.parentNode.insertAdjacentElement('afterend', li);
    li.firstChild.addEventListener('click', function (e) { e.preventDefault(); showBanner(); });
  }

  function start() {
    addFooterLink();
    if (!getChoice()) showBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.afroramaCookieSettings = showBanner;
})();
