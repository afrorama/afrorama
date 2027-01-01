/* ===== afrorama — CAREER EXPLORER QUIZ =====
 *
 * 8 questions → one of 10 results. The first question asks where the
 * person is starting from (student, early career, switching in, already in
 * the sector) and changes which roles the result shows.
 *
 * Live numbers: each result has one search word (q). The count uses the
 * same rules as /opportunities (live = has a deadline or was added in
 * the last 30 days, duplicates by title + organisation removed, q matched
 * against title, organisation, sector and location), so the number shown
 * is what people see when they click through to /opportunities?q=…
 *
 * Avoid sector-based counts: most scraped listings fall back to the
 * "Governance & Public Policy" sector, so sector numbers are misleading.
 */
(function () {
  const SITE = 'https://www.afrorama.org';

  /* ── Results ────────────────────────────────────────────────── */
  const PERSONAS = {
    programme: {
      icon: 'programme', name: 'The Programme Engine', q: 'program',
      lane: 'Programme management · NGOs and development agencies',
      what: "Every NGO project has someone making sure the plan, the budget and the people actually line up. That's you. Programme teams are the backbone of the sector, and programme roles are the most common job on afrorama.",
      real: "It's less glamorous than it sounds: workplans, donor reports, deadlines. But programme people move up fast, and a few years in you can be running a whole project or country office.",
      student: ['Programme Assistant', 'Project Officer', 'Programme Intern'],
      senior: ['Project Manager', 'Programme Coordinator', 'Programme Manager'],
      bring: 'Project managers, account managers, event organisers, and anyone who has run something big without it falling apart.',
    },
    field: {
      icon: 'field', name: 'The Field Operator', q: 'protection',
      lane: 'Humanitarian response · International NGOs',
      what: "You want to be where things are actually happening. Humanitarian teams run camps, get food and cash to families, keep children safe and get supplies through when roads close. NRC, IRC and DRC hire for this across the Sahel, Sudan, DRC and the Horn.",
      real: "You learn faster in the field than anywhere else, and you can burn out faster too. Contracts are often short and in hard places. Speak French or Arabic? You go straight to the front of the queue.",
      student: ['Protection Assistant', 'Logistics Assistant', 'Distribution Officer', 'Field Monitor'],
      senior: ['Protection Officer', 'Logistics or Supply Chain Officer', 'Area Coordinator', 'Security Focal Point'],
      bring: 'Logistics, procurement, nursing, social work, security, and anyone who stays calm when everything is on fire.',
    },
    evidence: {
      icon: 'evidence', name: 'The Evidence Nerd', q: 'research',
      lane: 'Research, data, M&E and strategy · Research groups, consultancies and NGOs',
      what: "You want proof, and you want it to change what people do. Research and M&E teams find out whether a programme works and what to fix when it doesn't. Consultancies like Dalberg and Genesis Analytics use the same evidence to advise governments and foundations on what to do next. IDinsight and IPA do a bit of both.",
      real: "Good data people are hard to find in this sector. Learn one tool properly (Excel, Kobo, Stata, R or Python) and you're useful from day one. Consulting pays more and moves faster, but expect long hours and a lot of slides.",
      student: ['M&E Assistant', 'Research Assistant', 'Data Collection Officer', 'Junior Analyst'],
      senior: ['M&E Officer', 'Research Manager', 'Data Analyst', 'Associate Consultant'],
      bring: 'Economists, statisticians, data scientists, management consultants and market researchers.',
    },
    money: {
      icon: 'money', name: 'The Money Mover', q: 'finance',
      lane: 'Finance, grants management and impact investing · DFIs, funds and NGOs',
      what: "Someone has to make the money work. That means NGO finance teams keeping grants on budget, plus development banks and impact investors putting money into African businesses: think AfDB, Acumen, Inkomoko and CIFF.",
      real: "Finance is the easiest way in if you're switching careers. NGOs are always short of people who can read a budget, and impact investors want bankers who care about more than returns.",
      student: ['Finance Assistant', 'Accounts Assistant', 'Investment Analyst Intern'],
      senior: ['Finance Manager', 'Grants Compliance Manager', 'Investment Officer', 'Portfolio Manager'],
      bring: 'Accountants, bankers, auditors, analysts, and anyone with an ACCA or CFA.',
    },
    builder: {
      icon: 'builder', name: 'The Builder', q: 'operations',
      lane: 'Social enterprise and operations · Startups, and the teams that run organisations',
      what: "You'd rather build the fix than write a report about the problem. Social enterprises sell solar, farm inputs, credit and healthcare to the people big companies ignore, and jobs programmes help people earn a living. One Acre Fund, M-KOPA and Sun King are the big names. Every organisation also needs people to run it: operations, HR, IT and procurement.",
      real: "Expect startup energy: fast, messy, sometimes chaotic. Titles matter less than results, and you'll get real responsibility much earlier than at an NGO.",
      student: ['Operations Associate', 'Field Sales Agent', 'HR or Admin Assistant', 'Fellow'],
      senior: ['Operations Manager', 'Business Development Lead', 'HR or People Manager', 'Product Manager'],
      bring: 'Sales, operations, HR, IT, product, startup and FMCG people.',
    },
    story: {
      icon: 'story', name: 'The Storyteller', q: 'communication',
      lane: 'Communications, campaigns and fundraising',
      what: "Good work dies quietly if nobody hears about it. Comms, campaigns and fundraising teams make people care and give, whether that's a foundation, a donor or someone scrolling on their phone at midnight.",
      real: "Everyone thinks they can do comms, so show, don't tell. A portfolio of posts, videos or a campaign you ran (even for a friend's business) beats any certificate.",
      student: ['Communications Assistant', 'Social Media Officer', 'Fundraising Assistant'],
      senior: ['Communications Officer', 'Campaigns Manager', 'Fundraising and Partnerships Manager', 'Proposal Writer'],
      bring: 'Marketers, journalists, designers, PR people and content creators.',
    },
    health: {
      icon: 'health', name: 'The Health Hero', q: 'health',
      lane: 'Global health · Clinical, public health and nutrition',
      what: "You care about people not dying of things we already know how to treat. Amref, Partners In Health and Village Health Works run clinics, vaccination drives, nutrition and clean water programmes, and the systems behind them.",
      real: "You don't have to be a doctor, but health training is your edge: nursing, public health, nutrition or pharmacy. Rather manage health projects than deliver them? The Programme Engine is your way in.",
      student: ['Community Health Officer', 'Health Programme Assistant', 'Public Health Intern'],
      senior: ['Public Health Specialist', 'Clinical Officer', 'Nutrition Specialist', 'Health Systems Advisor'],
      bring: 'Nurses, doctors, pharmacists, lab scientists and public health grads.',
    },
    earth: {
      icon: 'earth', name: 'The Earth Fixer', q: 'climate',
      lane: 'Climate, environment and agriculture',
      what: "Climate change hits African farmers first, and you want to do something about it. Clean energy, conservation, climate finance, and helping farmers grow more with less. SNV, AFD and IUCN all hire here.",
      real: "\"Climate\" on its own is a crowded CV line. Pair it with something practical like agriculture, finance or engineering and you'll stand out.",
      student: ['Climate Intern', 'Agronomy Assistant', 'Environmental Officer'],
      senior: ['Climate Finance Specialist', 'Agriculture Advisor', 'Renewable Energy Engineer'],
      bring: 'Engineers, agronomists, environmental scientists and energy people.',
    },
    rights: {
      icon: 'rights', name: 'The Rights Defender', q: 'rights',
      lane: 'Human rights, gender, justice and policy',
      what: "You want to change the rules, not just work around them. Human rights, gender, legal aid and policy organisations push governments to do better, and protect people when they don't. Think Human Rights Watch, AWID and Equality Now.",
      real: "There are fewer of these jobs and they're competitive, so most people get in through research, legal aid or a fellowship first. Check the fellowships on afrorama.",
      student: ['Paralegal', 'Legal Intern', 'Policy Fellow'],
      senior: ['Legal Advisor', 'Policy Analyst', 'Gender Advisor', 'Policy Advocacy Lead'],
      bring: 'Lawyers, political scientists, journalists, and anyone who has worked in government.',
    },
    education: {
      icon: 'education', name: 'The Educator', q: 'education',
      lane: 'Education · Schools, edtech and NGOs',
      what: "You believe the next generation should get a better deal than the last. Education organisations train teachers, run schools in hard places and build learning tools. Teaching at the Right Level Africa and Educate! both hire here.",
      real: "Classroom experience counts for a lot. If you've taught, even for one year, put it at the top of your CV.",
      student: ['Education Assistant', 'Teaching Fellow', 'Teaching Assistant'],
      senior: ['Education Specialist', 'Teacher Trainer', 'Curriculum Specialist'],
      bring: 'Teachers, tutors, trainers and edtech people.',
    },
  };
  const ORDER = Object.keys(PERSONAS);

  /* ── Questions ─────────────────────────────────────────────── */
  const QUESTIONS = [
    {
      q: 'First things first. Where are you right now?',
      hint: "So we show you roles that actually fit, not a list of internships when you've got ten years' experience.",
      stage: true,
      opts: [
        { i: 'cap', t: 'Studying, or just graduated', stage: 'student' },
        { i: 'seedling', t: 'A few years into my first job', stage: 'early' },
        { i: 'switch', t: 'Switching from another field', stage: 'switcher' },
        { i: 'briefcase', t: 'Already in social impact, ready for a change', stage: 'insider' },
      ],
    },
    {
      q: s => s === 'student' ? 'What are you studying (or what did you study)?' : "What's your background?",
      two: true,
      opts: [
        { t: 'Business, finance or economics', p: { money: 3, evidence: 1 } },
        { t: 'Marketing, media or journalism', p: { story: 3 } },
        { t: 'Health, medicine or nursing', p: { health: 3 } },
        { t: 'Engineering, agriculture or environment', p: { earth: 3 } },
        { t: 'Law, politics or international relations', p: { rights: 3 } },
        { t: 'Education or teaching', p: { education: 3 } },
        { t: 'Maths, stats, data or tech', p: { evidence: 3, builder: 1 } },
        { t: 'Social sciences, or something else', p: { programme: 3, field: 1 } },
      ],
    },
    {
      q: 'Be honest. How do you feel about spreadsheets?',
      opts: [
        { i: 'heart', t: 'Love them. I colour-code.', p: { evidence: 1, money: 1 } },
        { i: 'thumb', t: 'Fine, if they help me get things done', p: { programme: 2 } },
        { i: 'neutral', t: "I'll cope", p: { health: 1, education: 1, earth: 1 } },
        { i: 'no', t: 'Please don’t make me', p: { field: 2, story: 1 } },
      ],
    },
    {
      q: 'Pick your ideal Tuesday.',
      two: true,
      opts: [
        { i: 'pin', t: 'Out in a community, boots on', p: { field: 2, health: 2 } },
        { i: 'programme', t: 'Running the plan and keeping everyone on track', p: { programme: 2 } },
        { i: 'pitch', t: 'Pitching an idea to someone with money', p: { builder: 2, money: 1 } },
        { i: 'camera', t: 'Writing, filming or posting', p: { story: 2 } },
        { i: 'document', t: 'Reading a new law and arguing about it', p: { rights: 2 } },
        { i: 'people', t: 'Running a workshop or a class', p: { education: 2 } },
        { i: 'seedling', t: 'Outdoors, on a farm or in a forest', p: { earth: 2 } },
      ],
    },
    {
      q: 'A truck of supplies is stuck at a border. You…',
      opts: [
        { t: 'Get on the phone and sort it out', p: { field: 2 } },
        { t: 'Rework the plan and the budget', p: { programme: 2, money: 1 } },
        { t: 'Write the update for donors before they ask', p: { story: 1, programme: 1 } },
        { t: 'Ask why that border rule exists in the first place', p: { rights: 2 } },
        { t: 'Find a faster route, then a business in it', p: { builder: 2 } },
        { t: 'Start counting how often this happens', p: { evidence: 2 } },
      ],
    },
    {
      q: 'Which problem keeps you up at night?',
      tiebreak: true,
      two: true,
      opts: [
        { t: 'Kids in school but not learning', p: { education: 3 } },
        { t: 'People dying of things we can treat', p: { health: 3 } },
        { t: 'Farmers losing harvests to drought', p: { earth: 3 } },
        { t: 'Talented people with no jobs', p: { builder: 2, money: 1 } },
        { t: 'Corruption and rights being ignored', p: { rights: 3 } },
        { t: 'Wars and crises pushing people from home', p: { field: 3 } },
        { t: "Money spent on things that don't work", p: { evidence: 2, money: 1 } },
        { t: "Nobody hearing about the good work", p: { story: 3 } },
      ],
    },
    {
      q: 'Big organisation or startup?',
      opts: [
        { i: 'columns', t: 'UN or a big international NGO. I like a pension.', p: { field: 1, programme: 1, health: 1 } },
        { i: 'house', t: 'A local NGO, close to the community', p: { education: 1, health: 1, programme: 1 } },
        { i: 'builder', t: 'A startup. Chaos, equity, let’s go.', p: { builder: 3, earth: 1 } },
        { i: 'money', t: 'A funder or investor, deciding where money goes', p: { money: 3 } },
        { i: 'flask', t: 'A research group or think tank', p: { evidence: 2, rights: 1 } },
        { i: 'briefcase', t: 'A consulting firm, advising lots of organisations', p: { evidence: 2, money: 1 } },
      ],
    },
    {
      q: 'Five years from now, people say you…',
      two: true,
      opts: [
        { t: 'Got it done', p: { programme: 2, field: 1 } },
        { t: 'Proved what works', p: { evidence: 2 } },
        { t: 'Built something big', p: { builder: 2 } },
        { t: 'Changed the rules', p: { rights: 2 } },
        { t: 'Made people care', p: { story: 2 } },
        { t: 'Made the money work', p: { money: 2 } },
        { t: 'Kept people healthy', p: { health: 2 } },
        { t: 'Left the planet better', p: { earth: 2 } },
        { t: 'Taught someone something that stuck', p: { education: 2 } },
      ],
    },
  ];

  /* ── State ─────────────────────────────────────────────────── */
  const answers = [];          // index of the option picked for each question
  let step = 0;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function stage() {
    const i = answers[0];
    return i == null ? null : QUESTIONS[0].opts[i].stage;
  }

  /* ── Live listings (loaded once, in the background) ────────── */
  let listingsPromise = null;
  function loadListings() {
    if (listingsPromise) return listingsPromise;
    listingsPromise = (async () => {
      try {
        const Supa = window.AfroramaSupabase;
        if (!Supa || Supa.isDemoMode()) return [];
        const { data } = await Supa.getSupabase().rpc('get_active_listings');
        if (!data) return [];
        const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        const seen = new Map();
        for (const j of data) {
          if (!j.deadline && new Date(j.created_at).getTime() < cutoff) continue;
          const key = `${(j.title || '').trim().toLowerCase()}|${(j.organisation || '').trim().toLowerCase()}`;
          if (!seen.has(key)) seen.set(key, j);
        }
        return [...seen.values()];
      } catch (e) {
        console.warn('[career-explorer] could not load listings', e);
        return [];
      }
    })();
    return listingsPromise;
  }

  function matches(j, q) {
    return ['title', 'organisation', 'sector', 'location']
      .some(k => (j[k] || '').toLowerCase().includes(q));
  }

  /* ── Render a question ─────────────────────────────────────── */
  function renderQuestion() {
    const Q = QUESTIONS[step];
    const text = typeof Q.q === 'function' ? Q.q(stage()) : Q.q;
    $('ce-progress-bar').style.width = `${(step / QUESTIONS.length) * 100}%`;
    $('ce-card-inner').innerHTML = `
      <div class="ce-q" aria-live="polite">
        <div class="ce-q-top">
          <span class="ce-q-count">Question ${step + 1} of ${QUESTIONS.length}</span>
          <button class="ce-back" id="ce-back" ${step === 0 ? 'hidden' : ''}>← Back</button>
        </div>
        <h2>${esc(text)}</h2>
        ${Q.hint ? `<p class="ce-q-hint">${esc(Q.hint)}</p>` : ''}
        <div class="ce-options ${Q.two ? 'two-col' : ''}">
          ${Q.opts.map((o, i) => `
            <button class="ce-option ${answers[step] === i ? 'selected' : ''}" data-i="${i}">
              ${o.i ? `<span class="ce-option-icon" aria-hidden="true">${window.CE_ICON(o.i)}</span>` : ''}
              <span>${esc(o.t)}</span>
            </button>`).join('')}
        </div>
      </div>`;
    $('ce-card-inner').querySelectorAll('.ce-option').forEach(btn => {
      btn.addEventListener('click', () => pick(Number(btn.dataset.i), btn));
    });
    const back = $('ce-back');
    if (back) back.addEventListener('click', () => { step--; renderQuestion(); });
  }

  function pick(i, btn) {
    answers[step] = i;
    answers.length = step + 1;   // going back and changing an answer drops later ones
    btn.classList.add('selected');
    setTimeout(() => {
      step++;
      if (step < QUESTIONS.length) renderQuestion();
      else finish();
    }, 180);
  }

  /* ── Score ─────────────────────────────────────────────────── */
  function score() {
    const pts = Object.fromEntries(ORDER.map(k => [k, 0]));
    QUESTIONS.forEach((Q, qi) => {
      const o = Q.opts[answers[qi]];
      if (o && o.p) for (const [k, v] of Object.entries(o.p)) pts[k] += v;
    });
    // Ties go to whatever keeps them up at night.
    const tq = QUESTIONS.findIndex(Q => Q.tiebreak);
    const tieFav = Object.keys(QUESTIONS[tq].opts[answers[tq]]?.p || {});
    const ranked = ORDER.slice().sort((a, b) =>
      (pts[b] - pts[a]) || (tieFav.includes(b) - tieFav.includes(a)) || (ORDER.indexOf(a) - ORDER.indexOf(b)));
    return ranked;
  }

  // Count the result (no personal data) and, for a signed-in person, make it
  // their profile picture. Remembered on this device so it can be set later
  // if they sign up after the quiz.
  function saveResult(key, s) {
    try { localStorage.setItem('afrorama_changemaker', key); } catch (e) {}
    const Supa = window.AfroramaSupabase;
    if (!Supa || Supa.isDemoMode()) return;
    Supa.getSupabase().rpc('record_quiz_result', { p_result: key, p_stage: s || null })
      .then(({ error }) => { if (error) console.warn('[career-explorer] result not saved:', error.message); });
  }

  function finish() {
    const [top, second] = score();
    const s = stage();
    history.replaceState(null, '', `?r=${top}&s=${s}`);
    if (typeof gtag === 'function') gtag('event', 'career_quiz_complete', { result: top, stage: s });
    saveResult(top, s);
    renderResult(top, s, second, true);
  }


  /* Share icons: simple shapes, coloured by the button */
  const SVG = (d, fill) => `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;
  const SHARE_ICON = {
    linkedin: SVG('<path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45z"/>', true),
    facebook: SVG('<path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.25-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21z"/>', true),
    whatsapp: SVG('<path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 8.5c.2 2.9 2.7 5.5 5.6 5.9l1.2-1.3-1.8-.9-.8.7c-1-.4-1.9-1.3-2.4-2.4l.7-.8-.9-1.8z"/>'),
    x: SVG('<path d="M4 4l16 16M20 4L4 20"/>'),
    email: SVG('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/>'),
    link: SVG('<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>'),
    share: SVG('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  };

  /* ── Share picture: the design's "My social impact profile is" card ──
     Square (1080) to save and post; wide (1200 x 630) is the link preview
     that LinkedIn and Facebook show (assets/share/{key}.png). */
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  async function makeShareCard(P, wide = false) {
    try {
      const W = wide ? 1200 : 1080, H = wide ? 630 : 1080, PAD = wide ? 64 : 88, INK = '#1A1A1A';
      const k = wide ? 0.62 : 1;                       // type scale for the wide card
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d');
      await Promise.all(['800 104px Inter', '600 34px Inter', '400 34px Inter', 'italic 700 104px "Playfair Display"'].map(f => document.fonts.load(f).catch(() => {})));
      g.fillStyle = '#FFE400'; g.fillRect(0, 0, W, H);
      g.fillStyle = INK; g.textBaseline = 'alphabetic';

      // Logo mark, then "afrorama"
      const logoH = wide ? 40 : 52;
      try {
        const logo = await loadImg('/assets/logo-mark-256.png');
        g.drawImage(logo, PAD, PAD - 6, logoH * logo.width / logo.height, logoH);
        g.font = `800 ${wide ? 30 : 36}px Inter`;
        g.fillText('afrorama', PAD + logoH * logo.width / logo.height + 12, PAD - 6 + logoH * 0.78);
      } catch { g.font = '800 30px Inter'; g.fillText('afrorama', PAD, PAD + 24); }

      const textW = wide ? W - PAD * 2 - 380 : W - PAD * 2;   // the wide card keeps the right side for the character
      g.font = `600 ${Math.round(30 * (wide ? 0.8 : 1))}px Inter`;
      g.fillText("What's yours? afrorama.org/career-explorer", PAD, H - PAD);
      g.font = `400 ${Math.round(34 * k)}px Inter`;
      const lh = Math.round(46 * k), lines = []; let line = '';
      for (const w of P.lane.split(' ')) {
        const t = line ? line + ' ' + w : w;
        if (g.measureText(t).width > textW && line) { lines.push(line); line = w; } else line = t;
      }
      if (line) lines.push(line);
      const y = H - PAD - Math.round(76 * k) - (lines.length - 1) * lh;
      lines.forEach((l, i) => g.fillText(l, PAD, y + i * lh));

      const [first, ...rest] = P.name.split(' ');
      const lead = first + ' ', tail = rest.join(' ');
      let size = Math.round(104 * (wide ? 0.8 : 1)), wLead = 0, wTail = 0;
      for (; size > 40; size -= 4) {
        g.font = `800 ${size}px Inter`; wLead = g.measureText(lead).width;
        g.font = `italic 700 ${size}px "Playfair Display"`; wTail = g.measureText(tail).width + size * 0.32;
        if (wLead + wTail <= textW) break;
      }
      const base = y - Math.round(70 * k);
      g.font = `800 ${size}px Inter`; g.fillText(lead, PAD, base);
      const hx = PAD + wLead;
      g.fillStyle = '#fff'; g.beginPath();
      g.roundRect ? g.roundRect(hx, base - size * 0.86, wTail, size * 1.1, size * 0.16) : g.rect(hx, base - size * 0.86, wTail, size * 1.1);
      g.fill();
      g.fillStyle = INK; g.font = `italic 700 ${size}px "Playfair Display"`; g.fillText(tail, hx + size * 0.16, base);
      g.font = `600 ${Math.round(34 * k)}px Inter`;
      const kick = base - size - Math.round(36 * k);
      g.fillText('My social impact profile is', PAD, kick);

      // Character in a white circle: above the text (square) or on the right (wide)
      let R, cx, cy;
      if (wide) { R = 165; cx = W - PAD - R; cy = H / 2 + 10; }
      else {
        const top = PAD + 80, bottom = kick - 64;
        R = Math.min(180, (bottom - top) / 2); cx = PAD + R; cy = top + (bottom - top) / 2;
      }
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
      const svg = (window.CE_CHAR ? window.CE_CHAR(P.icon) : '').replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"');
      if (svg) {
        const img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
        const d = R * 2 * 0.89;
        g.drawImage(img, cx - d / 2, cy - d / 2, d, d);
      }
      return await new Promise(res => c.toBlob(res, 'image/png'));
    } catch (e) { return null; }
  }
  // Used once to make the link-preview pictures in assets/share/
  window.CE_SHARE_CARD = (key, wide) => PERSONAS[key] ? makeShareCard(PERSONAS[key], wide) : Promise.resolve(null);

  /* ── Render a result ───────────────────────────────────────── */
  async function renderResult(key, s, second, fromQuiz) {
    const P = PERSONAS[key];
    $('ce-progress-bar').style.width = '100%';
    const isStudent = s === 'student';
    const known = !!s;                      // false when opened from a shared link
    const rolesTitle = !known ? 'Typical roles' : isStudent ? 'Your first job might be' : s === 'early' ? 'Roles to aim for next' : 'Roles at your level';
    const roles = !known ? [...P.student.slice(0, 2), ...P.senior.slice(0, 2)] : isStudent ? P.student : P.senior;
    const shareUrl = `${SITE}/career-explorer/r/${key}`;   // has this result's own link preview (api/ce-share.js)
    const shareText = `This is my result: my social impact profile is ${P.name}. What's yours?`;

    $('ce-card-inner').innerHTML = `
      <div class="ce-result-head">
        <div class="ce-result-kicker">${fromQuiz ? 'You are' : '<em>Result</em>'}</div>
        <div class="ce-result-name"><span class="ce-char ce-char-lg" aria-hidden="true">${window.CE_CHAR ? window.CE_CHAR(P.icon) : window.CE_ICON(P.icon)}</span> <span class="ce-result-name-text">${esc(P.name)}</span></div>
        <div class="ce-result-lane">${esc(P.lane)}</div>
      </div>
      <div class="ce-result-body">
        <div class="ce-col-main">
        <p class="ce-result-what">${esc(P.what)}</p>
        <div class="ce-realtalk"><strong>Worth knowing</strong>${esc(P.real)}</div>
        ${(s === 'switcher' || s === 'insider' || !known) ? `
        <div class="ce-block">
          <h3>People who switch in well</h3>
          <p>${esc(P.bring)}</p>
        </div>` : ''}
        </div>
        <div class="ce-col-side">
        <div class="ce-block">
          <h3>${rolesTitle}</h3>
          <div class="ce-chips">${roles.map(r => `<span class="ce-chip">${esc(r)}</span>`).join('')}</div>
        </div>
        <div class="ce-block" id="ce-hiring" hidden>
          <h3>Who's hiring on afrorama right now</h3>
          <div class="ce-chips" id="ce-hiring-list"></div>
        </div>
        <div class="ce-jobs" id="ce-jobs">
          <a class="btn btn-dark btn-lg" href="/opportunities?q=${encodeURIComponent(P.q)}">See open roles →</a>
          <span class="ce-jobs-note" id="ce-jobs-note">Counting live roles…</span>
        </div>
        ${second ? `<p class="ce-also">Close second: <a href="?r=${second}${s ? '&s=' + s : ''}">${esc(PERSONAS[second].name)}</a></p>` : ''}
        </div>
        <div class="ce-share ce-share-wide">
          <a class="ce-share-card" id="ce-card-link" href="#" download="afrorama-${key}.png" aria-label="Download your result picture">
            <img id="ce-card-img" width="104" height="104" alt="">
          </a>
          <div class="ce-share-main">
            <h3 class="ce-share-label">Share your result</h3>
            <div class="ce-share-btns">
              <button type="button" class="ce-share-btn ce-share-native" id="ce-native" hidden>${SHARE_ICON.share}<span>Share…</span></button>
              <a class="ce-share-btn ce-share-native" id="ce-download" href="#" download="afrorama-${key}.png">${SHARE_ICON.share}<span>Save picture</span></a>
              <a class="ce-share-btn" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}">${SHARE_ICON.linkedin}<span>LinkedIn</span></a>
              <a class="ce-share-btn" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}">${SHARE_ICON.facebook}<span>Facebook</span></a>
              <a class="ce-share-btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText + ' ' + shareUrl)}">${SHARE_ICON.whatsapp}<span>WhatsApp</span></a>
              <a class="ce-share-btn" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}">${SHARE_ICON.x}<span>X</span></a>
              <a class="ce-share-btn" href="mailto:?subject=${encodeURIComponent('My social impact profile: ' + P.name)}&body=${encodeURIComponent(shareText + '\n\n' + shareUrl)}">${SHARE_ICON.email}<span>Email</span></a>
              <button type="button" class="ce-share-btn" id="ce-copy">${SHARE_ICON.link}<span>Copy link</span></button>
            </div>
            <p class="ce-share-msg" id="ce-share-msg" role="status" aria-live="polite"></p>
          </div>
        </div>
      </div>`;

    // The "this is my result" picture (1080 x 1080), drawn in the browser
    const cardReady = makeShareCard(P).then(blob => {
      if (!blob) { $('ce-card-link').hidden = true; $('ce-download').hidden = true; return null; }
      const url = URL.createObjectURL(blob);
      $('ce-card-img').src = url; $('ce-card-img').alt = `Your result picture: ${P.name}`;
      $('ce-card-link').href = url; $('ce-download').href = url;
      return blob;
    });
    ['ce-card-link', 'ce-download'].forEach(id => $(id).addEventListener('click', () => {
      if (typeof gtag === 'function') gtag('event', 'ce_share', { method: 'picture', result: key });
    }));
    const shareMsg = $('ce-share-msg');
    $('ce-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(shareUrl); shareMsg.textContent = 'Link copied. Paste it anywhere to share.'; }
      catch { prompt('Copy this link:', shareUrl); }
      if (typeof gtag === 'function') gtag('event', 'ce_share', { method: 'copy', result: key });
    });
    // Phones: the device's own share menu (Instagram, Messages, Telegram...)
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      const nb = $('ce-native'); nb.hidden = false;
      nb.addEventListener('click', async () => {
        const blob = await cardReady;
        const file = blob && new File([blob], `afrorama-${key}.png`, { type: 'image/png' });
        const withPic = file && navigator.canShare && navigator.canShare({ files: [file] });
        navigator.share(withPic ? { files: [file], text: `${shareText} ${shareUrl}` } : { title: 'My social impact profile: ' + P.name, text: shareText, url: shareUrl }).catch(() => {});
      });
      $('ce-download').hidden = true;
    }
    document.querySelectorAll('.ce-share a.ce-share-btn').forEach(a => a.addEventListener('click', () => {
      if (typeof gtag === 'function') gtag('event', 'ce_share', { method: a.textContent.trim().toLowerCase(), result: key });
    }));

    $('ce-retake').hidden = false;
    if (fromQuiz) $('ce-quiz').scrollIntoView({ behavior: 'smooth', block: 'start' });

    // Live numbers
    const jobs = await loadListings();
    const hits = jobs.filter(j => matches(j, P.q));
    const interns = hits.filter(j => j.type === 'internship');
    const jobsEl = $('ce-jobs');
    if (!jobsEl) return;                                   // user moved on
    const link = jobsEl.querySelector('a');
    const note = $('ce-jobs-note');
    if (!jobs.length) {
      note.textContent = 'New roles are added every day.';
    } else if (isStudent && interns.length >= 3) {
      link.href = `/opportunities?q=${encodeURIComponent(P.q)}&type=internship`;
      link.textContent = `See ${interns.length} open internships →`;
      note.innerHTML = `Or browse <a href="/opportunities?q=${encodeURIComponent(P.q)}" style="text-decoration:underline;font-weight:700;color:var(--dark)">all ${hits.length} roles</a> in this area.`;
    } else if (hits.length >= 3) {
      link.textContent = `See ${hits.length} open roles →`;
      note.textContent = isStudent ? 'Few internships in this area right now, so look at entry-level jobs too.' : 'Updated every day.';
    } else {
      link.href = '/job-alerts';
      link.textContent = 'Get alerts for new roles →';
      note.textContent = "Not many open roles in this area today. Set up a free alert and we'll email you when new ones land.";
    }
    const orgCounts = {};
    hits.forEach(j => { if (j.organisation) orgCounts[j.organisation] = (orgCounts[j.organisation] || 0) + 1; });
    const topOrgs = Object.entries(orgCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([o]) => o);
    if (topOrgs.length >= 2) {
      // Same slug rule as api/_employers.js
      const empSlug = o => o.replace(/\s*\([^)]*\)\s*/g, ' ').trim().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
      $('ce-hiring-list').innerHTML = topOrgs.map(o => `<a class="ce-chip" href="/employers/${empSlug(o)}">${esc(o)}</a>`).join('');
      $('ce-hiring').hidden = false;
    }
  }

  /* ── Start ─────────────────────────────────────────────────── */
  function start() {
    answers.length = 0;
    step = 0;
    $('ce-retake').hidden = true;
    history.replaceState(null, '', location.pathname);
    renderQuestion();
    loadListings();
  }

  function init() {
    $('ce-start').addEventListener('click', () => {
      $('ce-quiz').scrollIntoView({ behavior: 'smooth', block: 'start' });
      start();
    });
    $('ce-retake-btn').addEventListener('click', () => {
      start();
      $('ce-quiz').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const params = new URLSearchParams(location.search);
    const r = params.get('r');
    if (r && PERSONAS[r]) {
      const s = ['student', 'early', 'switcher', 'insider'].includes(params.get('s')) ? params.get('s') : null;
      renderResult(r, s, null, false);
      document.title = `${PERSONAS[r].name} | afrorama Career Explorer`;
    } else {
      renderQuestion();
      loadListings();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ── Full-screen sections: ease-in on arrival + section dots ── */
(function () {
  const sections = [...document.querySelectorAll('.ce-snap')];
  if (!sections.length || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('ce-anim');

  const dots = document.getElementById('ce-dots');
  const buttons = sections.map((sec, i) => {
    if (!dots) return null;
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Go to ${sec.dataset.label || 'section ' + (i + 1)}`);
    b.innerHTML = `<span>${sec.dataset.label || ''}</span>`;
    b.addEventListener('click', () => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    dots.appendChild(b);
    return b;
  });

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('in-view');
        const i = sections.indexOf(e.target);
        buttons.forEach((b, j) => b && b.setAttribute('aria-current', String(i === j)));
      }
    });
  }, { rootMargin: '-45% 0px -45% 0px' }); // the section crossing the middle of the screen is the current one
  sections.forEach(s => io.observe(s));
  // the first screen shows straight away
  sections[0].classList.add('in-view');
})();

