/* ===== POST AN OPPORTUNITY ===== */

(function () {
  const { addJob, TYPES, SECTORS, AFRICAN_COUNTRIES } = window.AfroramaData;

  /* ---- Populate selects ---- */
  function populate() {
    const sectorSel = document.getElementById('field-sector');
    if (sectorSel) {
      SECTORS.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s; opt.textContent = s;
        sectorSel.appendChild(opt);
      });
    }
    const countrySel = document.getElementById('field-country');
    if (countrySel) {
      const grouped = {};
      AFRICAN_COUNTRIES.forEach(c => {
        if (!grouped[c.region]) grouped[c.region] = [];
        grouped[c.region].push(c);
      });
      Object.entries(grouped).sort().forEach(([region, countries]) => {
        const og = document.createElement('optgroup');
        og.label = region;
        countries.sort((a,b) => a.name.localeCompare(b.name)).forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.id; opt.textContent = c.name;
          og.appendChild(opt);
        });
        countrySel.appendChild(og);
      });
    }
  }
  populate();

  // Tomorrow min for deadline
  const dlField = document.getElementById('field-deadline');
  if (dlField) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    dlField.min = tomorrow.toISOString().split('T')[0];
  }

  /* ---- Step navigation ---- */
  let currentStep = 1;

  function goToStep(n, opts = {}) {
    document.querySelectorAll('.form-step').forEach((el, i) => {
      el.classList.toggle('active', i + 1 === n);
    });
    document.querySelectorAll('.step').forEach((el, i) => {
      el.classList.remove('active', 'done');
      if (i + 1 === n) el.classList.add('active');
      if (i + 1 < n)  el.classList.add('done');
    });
    // Not on first load, or the intro would scroll out of view
    if (!opts.initial) document.querySelector('.form-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    currentStep = n;
  }

  /* ---- Validation ---- */
  function validateStep(n) {
    let valid = true;
    document.querySelectorAll(`.form-step[data-step="${n}"] [required]`).forEach(field => {
      const err = field.parentElement.querySelector('.form-error');
      if (!field.value.trim()) {
        field.classList.add('input-error');
        if (err) { err.textContent = 'This field is required.'; err.classList.add('visible'); }
        valid = false;
      } else {
        field.classList.remove('input-error');
        if (err) err.classList.remove('visible');
      }
    });

    if (n === 1) {
      const dl = document.getElementById('field-deadline');
      if (dl?.value && Math.ceil((new Date(dl.value) - new Date()) / 86400000) < 1) {
        dl.classList.add('input-error');
        const err = dl.parentElement.querySelector('.form-error');
        if (err) { err.textContent = 'Deadline must be a future date.'; err.classList.add('visible'); }
        valid = false;
      }
    }

    if (n === 2) {
      const emailEl = document.getElementById('field-contact-email');
      if (emailEl?.value && !emailEl.value.includes('@')) {
        emailEl.classList.add('input-error');
        const err = emailEl.parentElement.querySelector('.form-error');
        if (err) { err.textContent = 'Please enter a valid email address with @.'; err.classList.add('visible'); }
        valid = false;
      }
    }
    return valid;
  }

  // Clear errors on input
  document.querySelectorAll('.form-input, .form-select, .form-textarea').forEach(el => {
    el.addEventListener('input', () => {
      el.classList.remove('input-error');
      const err = el.parentElement.querySelector('.form-error');
      if (err) err.classList.remove('visible');
    });
  });

  document.getElementById('btn-next-1')?.addEventListener('click', () => {
    if (validateStep(1)) { updatePaymentSummary(); goToStep(2); }
  });
  document.getElementById('btn-next-2')?.addEventListener('click', () => {
    if (validateStep(2)) goToStep(3);
  });
  document.getElementById('btn-back-2')?.addEventListener('click', () => goToStep(1));
  document.getElementById('btn-back-3')?.addEventListener('click', () => goToStep(2));

  function updatePaymentSummary() {
    const title = document.getElementById('field-title')?.value || '';
    const el = document.getElementById('summary-title-text');
    if (el) el.textContent = title || 'Job listing';
  }

  /* ---- Payment ---- */
  const LISTING_PRICE_USD = 29;
  const postErrEl = document.getElementById('post-error');

  function showPostError(message) {
    if (!postErrEl) return;
    postErrEl.textContent = message;
    postErrEl.style.display = 'block';
  }

  const payBtn = document.getElementById('btn-pay');
  const payLabel = document.getElementById('btn-pay-label');
  const PAY_TEXT = `Pay $${LISTING_PRICE_USD} and publish listing`;
  const FREE_TEXT = 'Send for a free post';
  const isFree = () => document.querySelector('[name="plan"]:checked')?.value === 'free';
  const setPayText = t => { if (payLabel) payLabel.textContent = t; else if (payBtn) payBtn.textContent = t; };

  // Standard ($29) or free for small local NGOs: show the right questions and button
  document.querySelectorAll('[name="plan"]').forEach(r => r.addEventListener('change', () => {
    const free = isFree();
    document.getElementById('free-questions').hidden = !free;
    document.getElementById('pay-only-summary').hidden = free;
    document.getElementById('pay-only-note').hidden = free;
    setPayText(free ? FREE_TEXT : PAY_TEXT);
    if (postErrEl) postErrEl.style.display = 'none';
  }));

  document.getElementById('free-questions')?.addEventListener('input', () => { if (postErrEl) postErrEl.style.display = 'none'; });
  document.getElementById('free-questions')?.addEventListener('change', () => { if (postErrEl) postErrEl.style.display = 'none'; });

  function freeAnswers() {
    const v = id => document.getElementById(id)?.value.trim() || '';
    const org = { country: v('free-country'), size: v('free-size'), budget: v('free-budget'), website: v('free-website'), why: v('free-why'), confirm: !!document.getElementById('free-confirm')?.checked };
    const missing = [];
    if (!org.country) missing.push('which country you are based in');
    if (!org.size) missing.push('how many people work there');
    if (!org.budget) missing.push('your yearly budget');
    if (missing.length) return { error: `Please tell us ${missing.join(', ')}.` };
    if (!org.confirm) return { error: 'Please tick the box to confirm you are a non-profit based in Africa.' };
    return { org };
  }

  if (payBtn) {
    payBtn.addEventListener('click', async () => {
      if (postErrEl) { postErrEl.style.display = 'none'; postErrEl.textContent = ''; }
      const free = isFree();
      const answers = free ? freeAnswers() : null;
      if (answers?.error) { showPostError(answers.error); return; }
      payBtn.disabled = true;
      setPayText('Saving…');

      const jobData = {
        title:        document.getElementById('field-title')?.value.trim()       || '',
        organisation: document.getElementById('field-org')?.value.trim()         || '',
        location:     document.getElementById('field-location')?.value.trim()    || '',
        country:      document.getElementById('field-country')?.value            || '',
        type:         document.querySelector('[name="field-type"]:checked')?.value || 'jobs',
        sector:       document.getElementById('field-sector')?.value             || '',
        deadline:     document.getElementById('field-deadline')?.value           || '',
        salary:       document.getElementById('field-salary')?.value.trim()      || 'Not specified',
        apply_url:    document.getElementById('field-apply-url')?.value.trim()   || '',
        description:  document.getElementById('field-description')?.value.trim() || '',
        requirements: document.getElementById('field-requirements')?.value.trim() || '',
      };
      const contactEmail = document.getElementById('field-contact-email')?.value.trim() || '';

      // The 5-bullet formatting now happens on the server when the post goes live
      // (stripe-webhook for paid posts, admin-free-listings for free ones).

      const Supa = window.AfroramaSupabase;
      if (!Supa || Supa.isDemoMode()) {
        addJob(jobData);
        showSuccessScreen();
        return;
      }

      if (free) {
        try {
          const res = await fetch('https://vqchwioyhyiuunpyildz.supabase.co/functions/v1/submit-free-listing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
            body: JSON.stringify({ job: jobData, org: answers.org, contact_email: contactEmail }),
          });
          const out = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error((out.errors || [out.error || 'Could not send your post. Please try again.']).join(' '));
        } catch (err) {
          showPostError(err.message || 'Could not send your post. Please try again.');
          payBtn.disabled = false; setPayText(FREE_TEXT);
          return;
        }
        if (typeof gtag === 'function') gtag('event', 'free_post_request');
        document.getElementById('success-eyebrow').textContent = 'Thank you';
        document.getElementById('success-heading').textContent = "We've got your post";
        document.getElementById('success-text').textContent = "We check every free post by hand, usually within one working day. We'll email you as soon as it's live, or if we need anything else.";
        showSuccessScreen();
        return;
      }

      const sb = Supa.getSupabase();
      const id = 'post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      const { error } = await sb.rpc('submit_listing', {
        p_id:            id,
        p_title:         jobData.title,
        p_organisation:  jobData.organisation,
        p_type:          jobData.type,
        p_sector:        jobData.sector,
        p_location:      jobData.location,
        p_country:       jobData.country,
        p_deadline:      jobData.deadline,
        p_salary:        jobData.salary,
        p_apply_url:     jobData.apply_url,
        p_description:   jobData.description,
        p_requirements:  jobData.requirements,
        p_contact_email: contactEmail,
        p_paid_listing:  true,
      });

      if (error) {
        console.error('[post] Supabase save error:', error.message);
        showPostError('Could not save your listing. Please try again.');
        payBtn.disabled = false;
        setPayText(PAY_TEXT);
        return;
      }

      setPayText('Redirecting to payment…');
      window.AfroramaStripe?.pay('job_listing', {
        userId:    id,
        userEmail: contactEmail,
        onError: err => {
          showPostError(err.message || 'Payment redirect failed. Please try again.');
          payBtn.disabled = false;
          setPayText(PAY_TEXT);
        },
      });
    });
  }

  function showSuccessScreen() {
    document.querySelector('.form-panel').style.display   = 'none';
    document.querySelector('.post-sidebar').style.display = 'none';
    document.getElementById('step-bar')?.remove();
    document.querySelector('.post-page-header')?.remove();
    document.getElementById('success-screen').classList.add('visible');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  goToStep(1, { initial: true });
})();

// Live roles in the intro, rounded down to the nearest 50 (same as the advertise page)
(async function liveRoles() {
  const el = document.getElementById('post-roles');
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
    const ctr = document.getElementById('post-ctr');
    if (ctr && views >= 500) ctr.textContent = Math.floor(100 * clicks / views) + '%';
  } catch (e) { /* keep the written number */ }
})();
