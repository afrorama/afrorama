/* afrorama: signed-in account page (/profile) */
(function () {
  const Auth = window.AfroramaAuth;
  const Supa = window.AfroramaSupabase;
  const { SECTORS } = window.AfroramaData || { SECTORS: [] };
  const FN_DELETE = 'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/delete-my-account';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const say = (el, text, kind) => { el.className = 'acct-msg' + (kind ? ' ' + kind : ''); el.textContent = text; };
  const MAX = 5 * 1024 * 1024;
  const TYPES = { 'application/pdf': 'pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' };

  let user, profile;

  // Career explorer result, shown as their picture (names as in js/career-explorer.js)
  const CHANGEMAKERS = {
    programme: 'The Programme Engine', field: 'The Field Operator', evidence: 'The Evidence Nerd',
    money: 'The Money Mover', builder: 'The Builder', story: 'The Storyteller', health: 'The Health Hero',
    earth: 'The Earth Fixer', rights: 'The Rights Defender', education: 'The Educator',
  };
  function renderChangemaker() {
    let key = profile.changemaker;
    if (!key) { try { key = localStorage.getItem('afrorama_changemaker'); } catch (e) {} }
    const link = $('acct-changemaker');
    if (!CHANGEMAKERS[key]) {
      link.hidden = false;
      $('acct-cm-name').textContent = 'Find out yours';
      $('acct-cm-pic').innerHTML = '?';
      link.querySelector('.acct-cm-link').textContent = 'Take the 2-minute quiz';
      return;
    }
    link.hidden = false;
    $('acct-cm-name').textContent = CHANGEMAKERS[key];
    if (window.AfroramaChangemaker) window.AfroramaChangemaker.show($('acct-cm-pic'), key);
  }

  async function init() {
    user = await Auth.requireAuth('/auth');
    if (!user) return;
    ({ profile } = await Auth.getProfile(user.id));
    profile = profile || {};

    const name = profile.full_name || user.user_metadata?.full_name || '';
    $('page-greeting').textContent = name ? `Hello, ${name.split(/\s+/)[0]}` : 'Your account';
    $('acct-email').textContent = 'Your CV, saved jobs and settings, all in one place.';
    $('acct-email-2').textContent = user.email || '';
    if (new URLSearchParams(location.search).get('setup') === '1') $('setup-banner').hidden = false;

    renderChangemaker();
    renderScore();
    renderBank();
    renderSaved();
    renderAlerts();
    renderDetails();
    wireAccount();
  }

  /* ---- CV score ---- */
  function renderScore() {
    const hist = Array.isArray(profile.cv_score_history) ? profile.cv_score_history : [];
    const last = hist[hist.length - 1];
    if (profile.cv_score != null) {
      $('cv-score-num').textContent = profile.cv_score;
      const prev = hist.length > 1 ? hist[hist.length - 2].score : null;
      const change = prev != null ? profile.cv_score - prev : null;
      $('cv-score-note').textContent =
        (last ? `Last reviewed ${fmt(last.date)}. ` : '') +
        (change > 0 ? `Up ${change} points on your previous review.` : change < 0 ? `Down ${-change} points on your previous review.` : 'Review again after you update it to see your progress.');
    }
    if (hist.length >= 2) { $('score-history').hidden = false; drawChart(hist.slice(-8)); }
  }

  function drawChart(pts) {
    const svg = $('score-chart'), W = 600, H = 150, px = 30, py = 26;
    const x = i => px + i * ((W - px * 2) / Math.max(pts.length - 1, 1));
    const y = s => H - py - (s / 100) * (H - py * 2);
    let out = [0, 50, 100].map(v => `<line x1="${px}" x2="${W - px}" y1="${y(v)}" y2="${y(v)}" stroke="#E4E2DC"/>`).join('');
    out += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(0) + ',' + y(p.score).toFixed(0)).join(' ')}" fill="none" stroke="#1A1A1A" stroke-width="2.5" stroke-linejoin="round"/>`;
    pts.forEach((p, i) => {
      out += `<circle cx="${x(i)}" cy="${y(p.score)}" r="5" fill="#FFE400" stroke="#1A1A1A" stroke-width="2"/>`;
      out += `<text x="${x(i)}" y="${y(p.score) - 11}" text-anchor="middle" font-size="12" font-weight="700" fill="#1A1A1A">${Number(p.score) || 0}</text>`;
      out += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#5F5E5A">${esc(new Date(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</text>`;
    });
    svg.insertAdjacentHTML('beforeend', out);
  }

  /* ---- CV Bank ---- */
  function renderBank() {
    const tog = $('toggle-looking'), msg = $('bank-msg');
    const show = () => {
      $('bank-state').textContent = tog.checked ? 'On: organisations can be told about you' : 'Off';
      $('bank-file').hidden = !tog.checked;
      const has = !!profile.cv_bank_file;
      $('bank-upload-label').textContent = has ? 'Replace my CV' : 'Add my CV';
      $('bank-remove').hidden = !has;
      $('bank-file-text').textContent = has
        ? `We have "${profile.cv_bank_file_name || 'your CV'}", added ${fmt(profile.cv_bank_updated_at)}. Only afrorama can open it, and you can remove it at any time.`
        : "Add your CV so we can send it straight to organisations. It's kept privately, only afrorama can open it, and you can remove it at any time. This is separate from the CV review, which never keeps your CV.";
    };
    tog.checked = profile.is_actively_looking === true;
    show();

    tog.addEventListener('change', async () => {
      const { error } = await Auth.upsertProfile(user.id, { is_actively_looking: tog.checked });
      if (error) { tog.checked = !tog.checked; return say(msg, "Sorry, that didn't save. Please try again.", 'err'); }
      profile.is_actively_looking = tog.checked;
      show();
      say(msg, tog.checked ? "You're in the CV Bank." : "You're out of the CV Bank. Organisations won't be told about you.", 'ok');
    });

    $('bank-upload').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      const ext = TYPES[f.type];
      if (!ext) return say(msg, 'Please choose a PDF or Word (.docx) file.', 'err');
      if (f.size > MAX) return say(msg, 'That file is over 5 MB. Please save a smaller copy and try again.', 'err');
      say(msg, 'Uploading…');
      const sb = Supa.getSupabase();
      const path = `${user.id}/cv.${ext}`;
      const old = profile.cv_bank_file;
      const { error: upErr } = await sb.storage.from('cv-bank').upload(path, f, { upsert: true, contentType: f.type });
      if (upErr) return say(msg, "Your CV didn't upload. Please try again.", 'err');
      if (old && old !== path) await sb.storage.from('cv-bank').remove([old]);
      const fields = { cv_bank_file: path, cv_bank_file_name: f.name.slice(0, 120), cv_bank_updated_at: new Date().toISOString() };
      const { error } = await Auth.upsertProfile(user.id, fields);
      if (error) return say(msg, "Your CV uploaded but didn't save to your profile. Please try again.", 'err');
      Object.assign(profile, fields);
      show();
      say(msg, 'Your CV is saved in the CV Bank.', 'ok');
    });

    $('bank-remove').addEventListener('click', async () => {
      if (!confirm('Remove your CV from the CV Bank?')) return;
      const sb = Supa.getSupabase();
      const { error: rmErr } = await sb.storage.from('cv-bank').remove([profile.cv_bank_file]);
      if (rmErr) return say(msg, "Sorry, we couldn't remove it. Please try again.", 'err');
      const fields = { cv_bank_file: null, cv_bank_file_name: null, cv_bank_updated_at: null };
      await Auth.upsertProfile(user.id, fields);
      Object.assign(profile, fields);
      show();
      say(msg, 'Your CV has been removed.', 'ok');
    });
  }

  /* ---- Saved jobs ---- */
  function renderSaved() {
    const saved = Auth.getSavedJobs ? Auth.getSavedJobs() : [];
    const list = $('saved-jobs-list');
    $('saved-empty').hidden = saved.length > 0;
    const today = new Date().toISOString().slice(0, 10);
    list.innerHTML = saved.map(item => {
      const j = item.job_data || {};
      const closed = j.deadline && j.deadline < today;
      const href = '/jobs/' + encodeURIComponent(item.job_id);
      return `<li data-id="${esc(item.job_id)}"${item.applied ? ' class="is-applied"' : ''}>
        <div class="sj-main">
          <a href="${href}">${esc(j.title || 'Saved role')}</a>
          <div class="sj-meta">${esc([j.organisation, j.location].filter(Boolean).join(' · '))}${j.deadline ? ` · <span${closed ? ' class="sj-closed"' : ''}>${closed ? 'Closed' : 'Closes ' + esc(fmt(j.deadline))}</span>` : ''}</div>
        </div>
        <label class="sj-applied"><input type="checkbox" data-applied="${esc(item.job_id)}"${item.applied ? ' checked' : ''}> Applied</label>
        <button type="button" class="acct-link-btn" data-remove="${esc(item.job_id)}" aria-label="Remove ${esc(j.title || 'this role')} from saved jobs">Remove</button>
      </li>`;
    }).join('');

    list.addEventListener('change', async e => {
      const c = e.target.closest('[data-applied]'); if (!c) return;
      c.closest('li').classList.toggle('is-applied', c.checked);
      await Auth.updateSavedJob?.(c.dataset.applied, { applied: c.checked });
    });
    list.addEventListener('click', async e => {
      const b = e.target.closest('[data-remove]'); if (!b) return;
      await Auth.unsaveJob?.(user.id, b.dataset.remove);
      b.closest('li').remove();
      if (!list.children.length) $('saved-empty').hidden = false;
    });
  }

  /* ---- Job alerts ---- */
  function renderAlerts() {
    if (profile.email_alerts === true) {
      $('alerts-text').textContent = "You get our weekly job alert email. To stop it, use the unsubscribe link at the bottom of any alert.";
      $('alerts-btn').textContent = 'Change my alerts';
    }
  }

  /* ---- Details ---- */
  function renderDetails() {
    const box = $('sector-checkboxes');
    box.innerHTML = (SECTORS || []).map(s =>
      `<label><input type="checkbox" class="sector-check" value="${esc(s)}"${(profile.sector_prefs || []).includes(s) ? ' checked' : ''}><span>${esc(s)}</span></label>`).join('');
    const parts = (profile.full_name || user.user_metadata?.full_name || '').trim().split(/\s+/);
    $('edit-firstname').value = parts[0] || '';
    $('edit-lastname').value = parts.slice(1).join(' ');
    $('edit-location').value = profile.location || '';
    $('edit-linkedin').value = profile.linkedin_url || '';
    $('edit-experience').value = profile.years_exp || '';
    $('edit-age').value = profile.age_range || '';
    $('edit-gender').value = profile.gender || '';
    (profile.job_type_prefs || []).forEach(v => { const c = document.querySelector(`.pref-check[value="${CSS.escape(v)}"]`); if (c) c.checked = true; });

    $('details-form').addEventListener('submit', async e => {
      e.preventDefault();
      const first = $('edit-firstname').value.trim(), loc = $('edit-location').value.trim(), li = $('edit-linkedin').value.trim();
      const sectors = [...document.querySelectorAll('.sector-check:checked')].map(i => i.value);
      const errs = { 'err-firstname': !first && 'Please add your first name.', 'err-location': !loc && 'Please add where you are based.',
        'err-linkedin': li && !/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(li) && 'This should be a LinkedIn address, starting https://www.linkedin.com/',
        'err-sectors': !sectors.length && 'Please pick at least one sector.' };
      let ok = true;
      for (const [id, text] of Object.entries(errs)) { $(id).textContent = text || ''; if (text) ok = false; }
      if (!ok) { say($('save-msg'), 'Please check the highlighted fields.', 'err'); return; }

      const btn = $('btn-save-profile'); btn.disabled = true;
      const { error } = await Auth.upsertProfile(user.id, {
        full_name: [first, $('edit-lastname').value.trim()].filter(Boolean).join(' '),
        location: loc, linkedin_url: li, years_exp: $('edit-experience').value,
        age_range: $('edit-age').value || null, gender: $('edit-gender').value || null,
        sector_prefs: sectors, job_type_prefs: [...document.querySelectorAll('.pref-check:checked')].map(i => i.value),
      });
      btn.disabled = false;
      if (error) return say($('save-msg'), "Sorry, that didn't save. Please try again.", 'err');
      say($('save-msg'), 'Saved.', 'ok');
      $('setup-banner').hidden = true;
      $('page-greeting').textContent = `Hello, ${first}`;
    });
  }

  /* ---- Account ---- */
  function wireAccount() {
    $('btn-signout').addEventListener('click', () => Auth.signOut());
    $('btn-delete').addEventListener('click', () => { $('delete-box').hidden = false; $('delete-confirm').focus(); });
    $('btn-delete-cancel').addEventListener('click', () => { $('delete-box').hidden = true; $('delete-confirm').value = ''; });
    $('btn-delete-go').addEventListener('click', async () => {
      const msg = $('account-msg');
      if ($('delete-confirm').value.trim() !== 'DELETE') return say(msg, 'Please type DELETE in capitals to confirm.', 'err');
      const sb = Supa.getSupabase();
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return say(msg, 'Please sign in again first.', 'err');
      $('btn-delete-go').disabled = true; say(msg, 'Deleting your account…');
      const res = await fetch(FN_DELETE, { method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ confirm: 'DELETE' }) }).catch(() => null);
      const out = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) { $('btn-delete-go').disabled = false; return say(msg, out.error || 'Something went wrong. Please try again.', 'err'); }
      try { localStorage.removeItem('afrorama_saved_jobs'); } catch {}
      await sb.auth.signOut().catch(() => {});
      location.href = '/?account=deleted';
    });
  }

  init();
})();
