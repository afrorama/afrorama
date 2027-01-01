/**
 * Afrorama — cv-analyser Edge Function (No Wahala CV review)
 *
 * Receives extracted CV text from the browser and asks Claude for a score,
 * a three-step action plan and sector feedback for African social impact roles.
 *
 * POST body: { text: string, filename?: string, jobTitle?: string, jobText?: string }
 *   jobTitle set = a review for one specific job (jobText, the advert, is optional).
 *
 * Who can use it:
 *   - Anyone, without an account: ANON_PER_DAY analyses per visitor per day
 *     (counted by a hashed IP in cv_analyses), with a site-wide daily cap so
 *     the AI bill can't run away. Anonymous results leave out the keywords.
 *   - Signed-in users: FREE_PER_MONTH analyses in any 30 days, with keywords,
 *     saved history and the CV Bank choice. After that a paid boost each time
 *     (cv_extra_boosts), used up only once the analysis has succeeded.
 *   - Members (profiles.is_member): unlimited.
 *
 * Errors: 400 unreadable CV · 402 free_used (signed in, needs a boost)
 *         429 anon_limit (sign up to keep going) · 503 busy (daily cap reached)
 *
 * Deploy with:  supabase functions deploy cv-analyser --no-verify-jwt
 * (anonymous visitors have no user token; the function checks tokens itself)
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};

const ANON_PER_DAY     = 1;    // analyses per anonymous visitor per 24 hours
const ANON_DAILY_CAP   = 400;  // anonymous analyses across the whole site per 24 hours
const FREE_PER_MONTH   = 2;    // free analyses per signed-in user per 30 days

const CRITERIA = ['language', 'impact', 'summary', 'structure', 'tailoring'] as const;
const MAX: Record<typeof CRITERIA[number], number> = { language: 20, impact: 25, summary: 15, structure: 20, tailoring: 20 };

// The shape Claude must return (structured outputs)
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['cv_language', 'profile', 'verdict', 'scores', 'feedback', 'actions', 'keywords', 'search_terms'],
  properties: {
    cv_language: { type: 'string', enum: ['en', 'fr', 'pt', 'other'] },
    profile:     { type: 'string' },
    verdict:     { type: 'string' },
    scores: {
      type: 'object', additionalProperties: false,
      required: [...CRITERIA],
      properties: Object.fromEntries(CRITERIA.map(c => [c, { type: 'integer' }])),
    },
    feedback: {
      type: 'object', additionalProperties: false,
      required: [...CRITERIA],
      properties: Object.fromEntries(CRITERIA.map(c => [c, { type: 'string' }])),
    },
    actions: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['title', 'why', 'criterion', 'points', 'minutes'],
        properties: {
          title:     { type: 'string' },
          why:       { type: 'string' },
          criterion: { type: 'string', enum: [...CRITERIA] },
          points:    { type: 'integer' },
          minutes:   { type: 'integer' },
        },
      },
    },
    keywords:     { type: 'array', items: { type: 'string' } },
    search_terms: { type: 'array', items: { type: 'string' } },
  },
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: CORS });
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const clamp = (n: unknown, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round(Number(n) || 0)));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const since = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();

    // ── Who is this? A signed-in user, or an anonymous visitor ─────────
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    let user: { id: string } | null = null;
    if (token && !token.startsWith('sb_publishable_')) {
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data?.user) return json({ error: 'Your session has expired. Please sign in again.' }, 401);
      user = data.user;
    }

    let profile: { cv_score_history?: { score: number; filename?: string; date: string }[]; cv_extra_boosts?: number; is_member?: boolean } | null = null;
    let isMember = false, needsBoost = false, ipHash: string | null = null;

    if (user) {
      const { data } = await admin.from('profiles')
        .select('cv_score_history, cv_extra_boosts, is_member').eq('id', user.id).maybeSingle();
      profile = data;
      isMember = profile?.is_member === true;
      const history = Array.isArray(profile?.cv_score_history) ? profile!.cv_score_history! : [];
      // Count from the usage log (one row per review, written even if the
      // score history fails to save); the history is only a fallback.
      const used = await admin.from('cv_analyses').select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).in('kind', ['free', 'boost']).gte('created_at', since(30));
      const lastMonth = used.error ? history.filter(h => h?.date && h.date >= since(30)).length : (used.count ?? 0);
      needsBoost = !isMember && lastMonth >= FREE_PER_MONTH;
      if (needsBoost && (profile?.cv_extra_boosts ?? 0) <= 0) {
        return json({ error: 'free_used', message: `You've used your ${FREE_PER_MONTH} free reviews this month. Get a boost to review again.` }, 402);
      }
    } else {
      const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
      ipHash = await sha256(ip + '|' + Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
      const mine = await admin.from('cv_analyses').select('id', { count: 'exact', head: true })
        .eq('ip_hash', ipHash).gte('created_at', since(1));
      // No usage log yet (cv-analyses.sql not run): don't hand out unlimited free reviews
      if (mine.error) return json({ error: 'signin_required', message: 'Sign in to review your CV.' }, 401);
      if ((mine.count ?? 0) >= ANON_PER_DAY) {
        return json({ error: 'anon_limit', message: `That's your free review for today. Create a free account for ${FREE_PER_MONTH} a month, with your keyword gaps and progress saved.` }, 429);
      }
      const all = await admin.from('cv_analyses').select('id', { count: 'exact', head: true })
        .is('user_id', null).gte('created_at', since(1));
      if ((all.count ?? 0) >= ANON_DAILY_CAP) {
        return json({ error: 'busy', message: 'We are very busy today. Create a free account to review your CV now.' }, 503);
      }
    }

    // ── Read the request ───────────────────────────────────────────────
    const { text, filename, jobTitle: rawTitle, jobText: rawJob } = await req.json() as { text: string; filename?: string; jobTitle?: string; jobText?: string };
    const jobTitle = String(rawTitle || '').trim().slice(0, 150);
    const jobText  = String(rawJob || '').trim().slice(0, 3000);
    const targeted = jobTitle.length > 0;
    if (!text || text.trim().length < 100) {
      return json({ error: 'We could not read enough text from this file. If it is a scanned image, upload a PDF or Word file with selectable text.' }, 400);
    }
    const cvText = text.slice(0, 12000);

    const prompt = `You review CVs for afrorama, a job board for social impact careers across Africa: NGOs, INGOs, UN agencies, development finance institutions, foundations and social enterprises. You know how these employers hire: donor-funded roles, programme cycles, logframes, MEL, safeguarding, grant compliance, community engagement, and the difference between national and international positions.

CV:
---
${cvText}
---
${targeted ? `
They are applying for this job:
Job title: ${jobTitle}
${jobText ? `Job advert:\n---\n${jobText}\n---\n` : '(No advert pasted: judge against what this role usually asks for in the sector.)\n'}
This is a review for that one job. Judge every score against it, and make the verdict say plainly how well they fit it and what is missing. The tailoring score measures fit with this job: 0-6 barely matches, 7-13 partly matches, 14-20 a strong match. Actions must make the CV fit this job. Keywords are terms from ${jobText ? 'this advert' : 'roles like this'} that the CV is missing.
` : ''}
Review it as a senior recruiter in this sector would. Be honest and specific: most CVs score 40 to 70 out of 100.

Write everything in the CV's own language (French CVs get French feedback, English CVs get English feedback). In English use British spelling. Never use em dashes. Talk to the person directly ("you", "your"), warmly and plainly, like a mentor who wants them to get the job. Quote or name real sections, roles or lines from their CV; never give advice that would fit any CV.

Fields:
- cv_language: the CV's language.
- profile: one sentence on who they are and the roles they are likely aiming for, e.g. "Public health programme officer with five years in East Africa, ready for programme manager roles in health systems."
- verdict: two sentences at most. First what is strong, then the one thing that would make the biggest difference.
- scores (integers):
  language, max 20: action verbs and outcomes ("Led", "Delivered") versus passive phrasing ("responsible for"). 0-6 mostly passive, 7-13 mixed, 14-20 strong throughout.
  impact, max 25: numbers, budgets, people reached, measurable change. 0-8 none, 9-17 some, 18-25 throughout.
  summary, max 15: a clear profile at the top and full contact details including LinkedIn. 0-5 both missing, 6-10 one, 11-15 both and strong.
  structure, max 20: experience, skills, education, volunteering or projects; clean, ATS-friendly layout. 0-6 major gaps, 7-13 most present, 14-20 complete.
  tailoring, max 20: speaks the language of the impact sector and of the roles they want. 0-6 generic, 7-13 some, 14-20 clearly tailored.
- feedback: one specific sentence per score explaining it.
- actions: exactly 3, the changes that would raise the score most, biggest gain first. title is an instruction under 12 words; why is one sentence pointing at their CV; criterion is the score it lifts; points is the estimated gain (1 to 10) and must not take that score above its max; minutes is a realistic time to do it (5 to 60).
- keywords: 8 to 10 terms recruiters for their target roles search for that are missing from this CV (methods, tools, certifications, sector terms).
- search_terms: 3 short job-search phrases (2 to 4 words, in English) for roles that fit this CV, e.g. "MEL officer", "grants manager".`;

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY not configured.' }, 500);
    const claude = new Anthropic({ apiKey });

    let result: Record<string, any>;
    try {
      const msg = await claude.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 3000,
        messages: [{ role: 'user', content: prompt }],
        // deno-lint-ignore no-explicit-any
        output_config: { format: { type: 'json_schema', schema: SCHEMA } } as any,
      } as any);
      if (msg.stop_reason !== 'end_turn') throw new Error('stop_reason ' + msg.stop_reason);
      const textBlock = [...msg.content].reverse().find(b => b.type === 'text') as { text: string } | undefined;
      result = JSON.parse(textBlock?.text || '');
    } catch (err) {
      console.error('[cv-analyser] Claude failed:', (err as Error).message);
      return json({ error: 'The review failed. Please try again in a minute.' }, 500);
    }

    // ── Tidy the output ────────────────────────────────────────────────
    const scores = Object.fromEntries(CRITERIA.map(c => [c, clamp(result.scores?.[c], 0, MAX[c])])) as Record<typeof CRITERIA[number], number>;
    const total = CRITERIA.reduce((a, c) => a + scores[c], 0);
    const actions = (Array.isArray(result.actions) ? result.actions : []).slice(0, 3).map((a: any) => {
      const criterion = CRITERIA.includes(a.criterion) ? a.criterion as typeof CRITERIA[number] : 'impact';
      return {
        title: String(a.title || '').trim(),
        why: String(a.why || '').trim(),
        criterion,
        points: clamp(a.points, 1, Math.max(1, MAX[criterion] - scores[criterion])),
        minutes: clamp(a.minutes, 5, 60),
      };
    }).filter((a: { title: string }) => a.title);
    const keywords = (Array.isArray(result.keywords) ? result.keywords : []).map(String).slice(0, 10);
    const searchTerms = (Array.isArray(result.search_terms) ? result.search_terms : []).map(String).slice(0, 3);

    // ── Record it ──────────────────────────────────────────────────────
    let history: { score: number; filename: string; date: string; job?: string }[] | null = null;
    if (user) {
      if (needsBoost) {
        const { error } = await admin.rpc('decrement_cv_boosts', { profile_id: user.id });
        if (error) console.error('[cv-analyser] decrement_cv_boosts failed:', error.message);
      }
      // Saved on the server, so the monthly allowance can't be reset from a browser
      history = [
        ...(Array.isArray(profile?.cv_score_history) ? profile!.cv_score_history! as any[] : []),
        { score: total, filename: filename || 'CV', date: new Date().toISOString(), ...(targeted ? { job: jobTitle } : {}) },
      ].slice(-20);
      // Update the existing row. (An upsert also checks every required column
      // of a new row first, so it can fail even when the row already exists.)
      const fields = { cv_score: total, cv_score_history: history };
      let { data: saved, error } = await admin.from('profiles').update(fields).eq('id', user.id).select('id');
      if (!error && !saved?.length) ({ error } = await admin.from('profiles').insert({ id: user.id, ...fields }));
      if (error) { console.error('[cv-analyser] history save failed:', error.message); history = null; }
    }
    const kind = !user ? 'anon' : isMember ? 'member' : needsBoost ? 'boost' : 'free';
    const { error: logErr } = await admin.from('cv_analyses')
      .insert({ user_id: user?.id ?? null, ip_hash: ipHash, score: total, kind });
    if (logErr) console.error('[cv-analyser] usage log failed:', logErr.message);

    return json({
      signedIn: !!user,
      lang: result.cv_language || 'en',
      total, scores,
      feedback: result.feedback || {},
      profile: String(result.profile || ''),
      verdict: String(result.verdict || ''),
      actions,
      searchTerms,
      // The keyword gaps are the reward for a free account
      keywords: user ? keywords : [],
      keywordCount: keywords.length,
      filename: filename || 'CV',
      job: targeted ? jobTitle : null,
      history,
    });

  } catch (err) {
    console.error('cv-analyser error:', (err as Error).message);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
