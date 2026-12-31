/* afrorama: advertise page (book a sponsored card)
 * Saves the booking through the submit-sponsor function, then sends the
 * company to Stripe. Nothing shows on the site until afrorama approves it
 * on admin-sponsors.html. Limits match supabase/functions/_shared/sponsor.ts. */
(function () {
  const FN  = 'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/submit-sponsor';
  const KEY = 'sb_publishable_HeGZfQZEDI_IR46a2Ezp-Q_tIUdhF6_';
  const $ = id => document.getElementById(id);
  const form = $('adv-form');
  if (!form) return;

  const counted = ['f-name', 'f-headline', 'f-body', 'f-button'];
  const names = { 'f-name': 'Company name', 'f-headline': 'Headline', 'f-body': 'Sentence', 'f-button': 'Button label' };
  const iso = d => d.toISOString().slice(0, 10);
  const nice = s => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  function monthEnd(start) {
    const d = new Date(start + 'T00:00:00Z');
    return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate() - 1)));
  }

  async function call(payload) {
    const res = await fetch(FN, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  function update() {
    counted.forEach(id => {
      const el = $(id), max = +el.dataset.max, n = el.value.trim().length, c = $(id + '-count');
      c.textContent = n > max ? `${n} of ${max} characters: ${n - max} too many` : `${n} of ${max} characters`;
      c.classList.toggle('over', n > max);
    });
    const st = $('f-start').value;
    $('f-start-end').textContent = st ? `Runs ${nice(st)} to ${nice(monthEnd(st))}.` : '';
    const s = {
      name: $('f-name').value.trim() || 'Your company',
      logo_url: $('f-logo-url').value || null,
      headline: $('f-headline').value.trim() || 'Your headline goes here',
      body: $('f-body').value.trim() || 'One short sentence on why it helps people building a career in social impact.',
      button_label: $('f-button').value.trim() || 'Find out more',
      link: 'https://example.org',
    };
    ['prev', 'prev-phone'].forEach(id => {
      const box = $(id); box.innerHTML = '';
      const c = window.AfroramaSponsor.card(s);
      c.querySelectorAll('a').forEach(a => { a.tabIndex = -1; a.addEventListener('click', e => e.preventDefault()); });
      box.appendChild(c);
    });
  }

  // Earliest start: tomorrow, so there's time to review it
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  $('f-start').min = iso(tomorrow);
  $('f-start').value = iso(tomorrow);
  form.addEventListener('input', update);
  update();

  const msg = $('f-msg');
  const say = (text, kind) => { msg.className = 'msg' + (kind ? ' ' + kind : ''); msg.textContent = text; };

  $('f-logo').addEventListener('change', async () => {
    const f = $('f-logo').files[0]; if (!f) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return say('The logo must be a PNG, JPG or WebP image.', 'err');
    if (f.size > 500 * 1024) return say('The logo is too big: keep it under 500 KB.', 'err');
    say('Uploading your logo…');
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(f); });
    const { ok, data: out } = await call({ action: 'logo', name: $('f-name').value || f.name, type: f.type, data });
    if (!ok) return say(out.error || 'Your logo did not upload. Try again, or leave it out.', 'err');
    $('f-logo-url').value = out.url; $('f-logo-img').src = out.url; $('f-logo-img').hidden = false;
    say('Logo uploaded.', 'ok');
    update();
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const problems = counted.map(id => {
      const n = $(id).value.trim().length, max = +$(id).dataset.max;
      return !n ? `${names[id]} is missing.` : n > max ? `${names[id]} is ${n - max} characters too long.` : '';
    }).filter(Boolean);
    const email = $('f-email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) problems.push('Please add your email.');
    if (!/^https:\/\/\S+\.\S+/.test($('f-link').value.trim())) problems.push('The button link must start with https://');
    if (!$('f-start').value || $('f-start').value < $('f-start').min) problems.push('Please choose a start date from tomorrow onwards.');
    if (!$('f-rules').checked) problems.push('Please tick the box to confirm your offer follows the rules.');
    if (problems.length) return say(problems.join(' '), 'err');

    const btn = $('f-pay'); btn.disabled = true; btn.textContent = 'Saving your card…'; say('');
    const { ok, data } = await call({ action: 'submit', sponsor: {
      name: $('f-name').value, contact_email: email, logo_url: $('f-logo-url').value || null,
      headline: $('f-headline').value, body: $('f-body').value, button_label: $('f-button').value,
      link: $('f-link').value, starts_on: $('f-start').value,
    } });
    const reset = () => { btn.disabled = false; btn.textContent = 'Pay $75 and send for review'; };
    if (!ok) { reset(); return say((data.errors || [data.error || 'Something went wrong. Please try again.']).join(' '), 'err'); }

    btn.textContent = 'Taking you to payment…';
    if (typeof gtag === 'function') gtag('event', 'sponsor_checkout');
    window.AfroramaStripe?.pay('sponsor_month', {
      userId: data.id, userEmail: email,
      onError: err => { reset(); say(err.message || 'The payment page did not open. Please try again.', 'err'); },
    });
  });
})();

/* Live roles: counted from the database on each visit, rounded down to the
 * nearest 50 ("950+") so it never overstates. Same rule as the job list:
 * open deadline, or no deadline and posted in the last 30 days. */
(async function liveRoles() {
  const el = document.getElementById('adv-roles');
  const Supa = window.AfroramaSupabase;
  if (!el || !Supa || Supa.isDemoMode()) return;
  try {
    const { data } = await Supa.getSupabase().rpc('get_active_listings');
    if (!data?.length) return;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const n = data.filter(j => j.deadline || new Date(j.created_at).getTime() >= cutoff).length;
    if (n >= 50) el.textContent = (Math.floor(n / 50) * 50).toLocaleString('en-GB') + '+';
    // Apply click-through: apply clicks / job page views, roles posted in the last 30 days, rounded down
    const recent = data.filter(j => new Date(j.created_at).getTime() >= cutoff);
    const views = recent.reduce((t, j) => t + (j.views || 0), 0);
    const clicks = recent.reduce((t, j) => t + (j.apply_clicks || 0), 0);
    const ctr = document.getElementById('adv-ctr');
    if (ctr && views >= 500) ctr.textContent = Math.floor(100 * clicks / views) + '%';
  } catch (e) { /* keep the written number */ }
})();
