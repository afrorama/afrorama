/* ===== NO WAHALA CV REVIEW ===== */

(function () {
  const FUNCTION_URL = 'https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/cv-analyser';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const $ = id => document.getElementById(id);
  const Auth = () => window.AfroramaAuth;

  const CRITERIA = [
    { id: 'language',  name: 'Action and results',   max: 20 },
    { id: 'impact',    name: 'Numbers and impact',   max: 25 },
    { id: 'summary',   name: 'Profile and contact',  max: 15 },
    { id: 'structure', name: 'Layout and sections',  max: 20 },
    { id: 'tailoring', name: 'Fit for impact roles', max: 20 },
  ];
  const CRIT_NAME = Object.fromEntries(CRITERIA.map(c => [c.id, c.name]));

  const state = { file: null, user: null };

  async function currentUser() {
    try { return await Auth()?.getUser(); } catch { return null; }
  }

  /* ================================================================
     PANELS
  ================================================================= */
  function show(panel) {
    $('upload-panel').hidden    = panel !== 'upload';
    const tp = $('templates-panel'); if (tp) tp.hidden = panel !== 'upload';
    $('analysing-panel').hidden = panel !== 'analysing';
    $('results-panel').hidden   = panel !== 'results';
  }

  function resetUpload() {
    state.file = null;
    $('cv-file-input').value = '';
    $('file-selected').classList.remove('visible');
    $('btn-analyse').disabled = true;
    $('limit-card').hidden = true;
    $('paywall-card').hidden = true;
    $('btn-analyse').hidden = false;
  }

  /* ================================================================
     FILE HANDLING
  ================================================================= */
  function handleFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'docx'].includes(ext)) { alert('Please upload a PDF or a Word file (.docx).'); return; }
    if (file.size > 5 * 1024 * 1024)    { alert('That file is over 5 MB. Please upload a smaller one.'); return; }
    state.file = file;
    $('file-name').textContent = file.name;
    $('file-size').textContent = Math.max(1, Math.round(file.size / 1024)) + ' KB';
    $('file-selected').classList.add('visible');
    updateAnalyseButton();
    $('btn-analyse').focus();
  }

  const dropZone = $('drop-zone');
  $('cv-file-input').addEventListener('change', e => handleFile(e.target.files[0]));
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => { e.preventDefault(); dropZone.classList.remove('drag-over'); handleFile(e.dataTransfer.files[0]); });
  $('file-remove').addEventListener('click', resetUpload);

  /* ================================================================
     TEXT EXTRACTION (in the browser: the CV itself never leaves as a file)
  ================================================================= */
  async function extractText(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'pdf') {
      if (typeof pdfjsLib === 'undefined') throw new Error('The PDF reader is still loading. Please try again in a moment.');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      let text = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const content = await (await pdf.getPage(i)).getTextContent();
        text += content.items.map(s => s.str).join(' ') + '\n';
      }
      return text.trim();
    }
    if (typeof mammoth === 'undefined') throw new Error('The Word reader is still loading. Please try again in a moment.');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value.trim();
  }

  /* ================================================================
     REVIEW
  ================================================================= */
  /* ================================================================
     REVIEW TYPE: general, or for one job (pre-filled from ?job=<id>)
  ================================================================= */
  const jobBox = $('cv-job'), jobTitle = $('cv-job-title'), jobText = $('cv-job-text');
  const isJobMode = () => document.querySelector('input[name="cv-mode"]:checked')?.value === 'job';
  function jobDetails() {
    if (!isJobMode()) return {};
    return { jobTitle: jobTitle.value.trim(), jobText: jobText.value.trim() };
  }
  function syncMode() {
    if (jobBox) jobBox.hidden = !isJobMode();
    updateAnalyseButton();
  }
  function updateAnalyseButton() {
    const btn = $('btn-analyse');
    if (!btn) return;
    btn.disabled = !state.file || (isJobMode() && !jobTitle.value.trim());
    btn.textContent = isJobMode() ? 'Check my CV for this job' : 'Review my CV';
  }
  document.querySelectorAll('input[name="cv-mode"]').forEach(r => r.addEventListener('change', syncMode));
  jobTitle?.addEventListener('input', updateAnalyseButton);
  jobText?.addEventListener('input', () => { $('cv-job-count').textContent = jobText.value.length; });

  // Coming from a job advert ("Check my CV" in the job popup): fill in that job
  (async () => {
    const id = new URLSearchParams(location.search).get('job');
    if (!id) return;
    try {
      const sb = window.AfroramaSupabase?.getSupabase();
      const { data } = await sb.from('listings').select('title, organisation, location, description').eq('id', id).maybeSingle();
      if (!data) return;
      document.querySelector('input[name="cv-mode"][value="job"]').checked = true;
      jobTitle.value = [data.title, data.organisation].filter(Boolean).join(', ').slice(0, 150);
      // the summary without our "automatically generated" note
      jobText.value = String(data.description || '').split(/\n─+\n/)[0].slice(0, 3000);
      $('cv-job-count').textContent = jobText.value.length;
      syncMode();
    } catch { /* fall back to a general review */ }
  })();

  async function runReview() {
    if (!state.file) return;
    if (isJobMode() && !jobTitle.value.trim()) { jobTitle.focus(); return; }
    show('analysing');
    const STEPS = ['step-extract', 'step-score', 'step-recommend'];
    STEPS.forEach(id => $(id).classList.remove('active', 'done'));
    const timers = [0, 2500, 9000].map((t, i) => setTimeout(() => {
      if (i > 0) $(STEPS[i - 1]).classList.replace('active', 'done');
      $(STEPS[i]).classList.add('active');
    }, t));

    try {
      const text = await extractText(state.file);
      if (!text || text.length < 100) throw new Error("We couldn't read the text in this CV. If it's a scanned image, upload a PDF or Word file with selectable text.");

      const sb = window.AfroramaSupabase?.getSupabase();
      const { data } = (await sb?.auth.getSession()) ?? {};
      const token = data?.session?.access_token;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const job = jobDetails();
      const res  = await fetch(FUNCTION_URL, { method: 'POST', headers, body: JSON.stringify({ text, filename: state.file.name, ...job }) });
      const body = await res.json().catch(() => ({}));
      timers.forEach(clearTimeout);

      if (res.status === 402 && body.error === 'free_used') return showPaywall(body.message);
      if (['anon_limit', 'busy', 'signin_required'].includes(body.error)) return showLimit(body);
      if (!res.ok) throw new Error(body.error || 'The review failed. Please try again.');

      STEPS.forEach(id => { $(id).classList.remove('active'); $(id).classList.add('done'); });
      renderResults(body);
    } catch (err) {
      timers.forEach(clearTimeout);
      show('upload');
      alert("We couldn't review your CV.\n\n" + err.message);
    }
  }

  function showLimit(body) {
    show('upload');
    $('btn-analyse').hidden = true;
    $('limit-title').textContent = body.error === 'anon_limit' ? "That's your free reviews for today" : 'Sign in to keep going';
    $('limit-text').textContent  = body.message || '';
    $('limit-card').hidden = false;
  }

  function showPaywall(message) {
    show('upload');
    $('btn-analyse').hidden = true;
    if (message) $('paywall-text').textContent = message;
    $('paywall-card').hidden = false;
  }

  $('btn-analyse').addEventListener('click', runReview);

  /* ================================================================
     RESULTS
  ================================================================= */
  function scoreLabel(total) {
    if (total >= 85) return 'Ready to send';
    if (total >= 70) return 'Strong CV';
    if (total >= 50) return 'Good start';
    return 'Needs some work';
  }

  function renderResults(r) {
    show('results');
    $('res-file-name').textContent = (r.filename || state.file?.name || 'Your CV') + (r.job ? ` · for ${r.job}` : '');

    // Score ring
    const arc = $('score-arc');
    const circ = 2 * Math.PI * 66;
    arc.style.strokeDasharray  = circ;
    arc.style.strokeDashoffset = circ;
    requestAnimationFrame(() => requestAnimationFrame(() => { arc.style.strokeDashoffset = circ * (1 - r.total / 100); }));
    const num = $('score-num');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) num.textContent = r.total;
    else {
      let n = 0; const step = Math.max(1, r.total / 40);
      const t = setInterval(() => { n = Math.min(r.total, n + step); num.textContent = Math.round(n); if (n >= r.total) clearInterval(t); }, 25);
    }
    $('score-label').textContent = `${r.total}/100 · ${scoreLabel(r.total)}`;
    const prof = String(r.profile || '').replace(/^(a|an)\s+/i, '');
    const lower = /^[A-Z][a-z]/.test(prof) ? prof[0].toLowerCase() + prof.slice(1) : prof;  // keep "MEL", "UN" etc.
    $('res-profile').textContent = prof ? `We think you're ${/^[aeiou]/i.test(lower) ? 'an' : 'a'} ${lower}` : '';
    $('res-profile').hidden = !r.profile;
    $('res-verdict').textContent = r.verdict || '';
    $('res-verdict').hidden = !r.verdict;

    renderPlan(r);
    renderBreakdown(r);
    renderKeywords(r);
    renderRoles(r.searchTerms || []);
    renderBank(r.signedIn);
    if (Array.isArray(r.history)) renderHistory(r.history);

    $('results-panel').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  /* ---- Three fixes ---- */
  function renderPlan(r) {
    const actions = r.actions || [];
    const key = 'afrorama_cv_plan_' + (r.filename || '') + '_' + r.total;
    let done = [];
    try { done = JSON.parse(localStorage.getItem(key) || '[]'); } catch { /* ignore */ }

    const gain = actions.reduce((a, x) => a + (x.points || 0), 0);
    $('plan-target').textContent = actions.length
      ? `Do all ${actions.length} and your score could reach about ${Math.min(100, r.total + gain)}.`
      : '';

    $('plan-list').innerHTML = actions.map((a, i) => `
      <li class="plan-item${done.includes(i) ? ' is-done' : ''}">
        <button type="button" class="plan-check" role="checkbox" aria-checked="${done.includes(i)}" data-i="${i}" aria-label="Mark as done: ${esc(a.title)}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
        </button>
        <div>
          <p class="plan-title">${esc(a.title)}</p>
          <p class="plan-why">${esc(a.why)}</p>
          <div class="plan-meta">
            <span class="plan-tag gain">+${a.points} pts · ${esc(CRIT_NAME[a.criterion] || '')}</span>
            <span class="plan-tag">About ${a.minutes} min</span>
          </div>
        </div>
      </li>`).join('');

    const update = () => {
      const n = done.length;
      $('plan-count').textContent = `${n}/${actions.length} done`;
      $('plan-count').classList.toggle('complete', n === actions.length && n > 0);
    };
    update();

    $('plan-list').querySelectorAll('.plan-check').forEach(btn => btn.addEventListener('click', () => {
      const i = Number(btn.dataset.i);
      done = done.includes(i) ? done.filter(x => x !== i) : [...done, i];
      btn.setAttribute('aria-checked', done.includes(i));
      btn.closest('.plan-item').classList.toggle('is-done', done.includes(i));
      try { localStorage.setItem(key, JSON.stringify(done)); } catch { /* ignore */ }
      update();
    }));
  }

  /* ---- Breakdown ---- */
  function renderBreakdown(r) {
    const el = $('criteria-list');
    el.innerHTML = CRITERIA.map(c => {
      const got = r.scores?.[c.id] ?? 0;
      return `
        <div class="criterion">
          <div class="criterion-top">
            <span class="criterion-name">${c.name}</span>
            <span class="criterion-score">${got} <small>/ ${c.max}</small></span>
          </div>
          <div class="criterion-bar" role="img" aria-label="${got} out of ${c.max}"><div class="criterion-fill" data-w="${Math.round(got / c.max * 100)}%"></div></div>
          ${r.feedback?.[c.id] ? `<p class="criterion-feedback">${esc(r.feedback[c.id])}</p>` : ''}
        </div>`;
    }).join('');
    setTimeout(() => el.querySelectorAll('.criterion-fill').forEach(b => { b.style.width = b.dataset.w; }), 200);
  }

  /* ---- Keywords (free account) ---- */
  function renderKeywords(r) {
    const el = $('cv-keywords');
    if (r.signedIn && r.keywords?.length) {
      el.innerHTML = `<div class="kw-chips">${r.keywords.map(k => `<span class="kw-chip">${esc(k)}</span>`).join('')}</div>`;
      return;
    }
    const n = r.keywordCount || 8;
    const fake = ['Theory of change', 'Logframe', 'Donor reporting', 'Safeguarding', 'Stakeholder mapping', 'KoboToolbox', 'Budget monitoring', 'Partnership management', 'Grant compliance', 'Power BI'].slice(0, n);
    el.innerHTML = `
      <div class="kw-locked">
        <div class="kw-chips" aria-hidden="true">${fake.map(k => `<span class="kw-chip">${k}</span>`).join('')}</div>
        <div class="kw-unlock">
          <p>${n} keywords are missing from your CV</p>
          <a class="btn btn-primary btn-sm" href="/auth?next=/cv-analyser">Create a free account to see them</a>
        </div>
      </div>`;
  }

  /* ---- Live afrorama roles that fit ---- */
  async function renderRoles(terms) {
    const card = $('roles-card');
    card.hidden = true;
    const sb = window.AfroramaSupabase?.getSupabase();
    const clean = terms.map(t => String(t).replace(/[^\p{L}\p{N} &-]/gu, '').trim()).filter(t => t.length > 2);
    if (!sb || !clean.length) return;

    const today = new Date().toISOString().slice(0, 10);
    async function search(phrases) {
      const { data } = await sb.from('listings')
        .select('id,title,organisation,location,country,deadline,posted')
        .or(phrases.map(p => `title.ilike.*${p}*`).join(','))
        .order('posted', { ascending: false })
        .limit(40);
      return (data || []).filter(j => !j.deadline || j.deadline >= today);
    }
    try {
      let jobs = await search(clean);
      if (jobs.length < 3) {
        // Widen: the longest word of each phrase ("MEL officer" → "officer" is too broad, so skip short words)
        const words = [...new Set(clean.map(t => t.split(' ').sort((a, b) => b.length - a.length)[0]).filter(w => w.length > 3))];
        if (words.length) jobs = [...jobs, ...(await search(words))];
      }
      const seen = new Set();
      jobs = jobs.filter(j => { const k = (j.title + '|' + j.organisation).toLowerCase(); return !seen.has(k) && seen.add(k); }).slice(0, 4);
      if (!jobs.length) return;

      const path = window.AfroramaSupabase.jobPath;
      $('role-list').innerHTML = jobs.map(j => `
        <li><a class="role-link" href="${esc(path(j))}">
          <span class="role-title">${esc(j.title)}</span>
          <span class="role-org">${esc(j.organisation)}${j.location ? ' · ' + esc(j.location) : ''}</span>
        </a></li>`).join('');
      $('role-more').href = '/opportunities?q=' + encodeURIComponent(clean[0]);
      card.hidden = false;
    } catch (err) {
      console.warn('[cv] role search failed', err);
    }
  }

  /* ---- CV Bank (opt-in, signed in only) ---- */
  async function renderBank(signedIn) {
    const card = $('bank-card');
    card.hidden = !signedIn;
    if (!signedIn) return;
    const user = await currentUser();
    if (!user) { card.hidden = true; return; }
    const { profile } = await Auth().getProfile(user.id).catch(() => ({}));
    const status = $('bank-status');
    const setStatus = on => {
      status.textContent = on
        ? "You're in the CV Bank. You can leave at any time from your profile."
        : '';
    };
    setStatus(profile?.is_actively_looking === true);
    card.querySelectorAll('[data-bank]').forEach(btn => btn.onclick = async () => {
      const yes = btn.dataset.bank === 'yes';
      btn.disabled = true;
      const { error } = await Auth().upsertProfile(user.id, { is_actively_looking: yes }).catch(e => ({ error: e }));
      btn.disabled = false;
      if (error) { status.textContent = "Sorry, that didn't save. Please try again."; return; }
      status.textContent = yes ? "You're in the CV Bank. You can leave at any time from your profile." : "No problem. You won't be put forward to organisations.";
    });
  }

  /* ---- Progress chart (signed in, 2+ reviews) ---- */
  function renderHistory(h) {
    const wrap = $('score-history');
    if (!h || h.length < 2) { wrap.hidden = true; return; }
    wrap.hidden = false;
    const pts = h.slice(-8), n = pts.length;
    const W = 560, H = 150, pL = 30, pR = 14, pT = 26, pB = 30;
    const x = i => pL + (n === 1 ? (W - pL - pR) / 2 : i * (W - pL - pR) / (n - 1));
    const y = v => pT + (H - pT - pB) * (1 - v / 100);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your CV scores over time: ${pts.map(p => p.score).join(', ')}">`;
    [0, 50, 100].forEach(v => { svg += `<line x1="${pL}" x2="${W - pR}" y1="${y(v)}" y2="${y(v)}" stroke="#E5E4E0" stroke-dasharray="4 4"/><text x="${pL - 6}" y="${y(v) + 4}" font-size="10" fill="#5F5E5A" text-anchor="end">${v}</text>`; });
    svg += `<path d="${line}" fill="none" stroke="#1C1D1C" stroke-width="2.5" stroke-linejoin="round"/>`;
    pts.forEach((p, i) => {
      const d = new Date(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      svg += `<circle cx="${x(i)}" cy="${y(p.score)}" r="5" fill="#FFE400" stroke="#1C1D1C" stroke-width="2"/>`
           + `<text x="${x(i)}" y="${y(p.score) - 10}" font-size="11" font-weight="700" fill="#1C1D1C" text-anchor="middle">${p.score}</text>`
           + `<text x="${x(i)}" y="${H - 8}" font-size="10" fill="#5F5E5A" text-anchor="middle">${d}</text>`;
    });
    $('history-list').innerHTML = svg + '</svg>';
  }

  /* ================================================================
     BUTTONS
  ================================================================= */
  const again = () => { resetUpload(); show('upload'); $('upload-panel').scrollIntoView({ block: 'start' }); $('cv-file-input').focus(); };
  $('btn-new').addEventListener('click', again);
  $('btn-reupload').addEventListener('click', again);

  $('btn-pay-boost').addEventListener('click', async () => {
    const btn = $('btn-pay-boost'); btn.disabled = true; btn.textContent = 'Opening checkout…';
    const user = await currentUser();
    await window.AfroramaStripe.pay('cv_boost', {
      userId: user?.id, userEmail: user?.email,
      onError: err => { btn.disabled = false; btn.textContent = 'Pay $5'; alert('Payment error: ' + err.message); },
    });
  });

  /* ================================================================
     ON LOAD
  ================================================================= */
  (async () => {
    const user = await currentUser();
    state.user = user;
    // Signed-in people don't need the "create an account" pitch
    if (user) {
      const side = $('side-signup'); if (side) side.closest('.cv-info-card').hidden = true;
      const { profile } = await Auth().getProfile(user.id).catch(() => ({}));
      renderHistory(profile?.cv_score_history || []);
    }
    // Back from sign-in with ?pay=… : open checkout straight away
    const payType = new URLSearchParams(location.search).get('pay');
    if (payType === 'cv_boost' && user) {
      history.replaceState({}, '', location.pathname);
      await window.AfroramaStripe.pay(payType, { userId: user.id, userEmail: user.email });
    }
  })();
})();

// Count template downloads in Google Analytics
document.querySelectorAll('[data-template]').forEach(a => a.addEventListener('click', () => {
  if (typeof gtag === 'function') gtag('event', 'template_download', { template: a.dataset.template });
}));
