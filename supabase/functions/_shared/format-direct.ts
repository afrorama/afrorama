/**
 * Formats a role posted on post.html into the same 5-bullet style as the
 * scraped roles, at the moment it goes live (paid: stripe-webhook, free:
 * admin-free-listings approve).
 *
 * Done on the server, not in the browser: the browser call failed quietly
 * before, so posts went live as raw text, and a public formatting endpoint
 * let anyone spend the Anthropic key.
 *
 * The employer's own salary is kept. The requirements are folded into the
 * bullets, so the job page looks like every other role.
 * Already-formatted posts (starting with "•") are left alone.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { summariseJob } from './summarise.ts';

export async function formatDirectPost(supabase: SupabaseClient, id: string): Promise<void> {
  const { data: job } = await supabase.from('listings')
    .select('id, title, organisation, description, requirements, salary').eq('id', id).maybeSingle();
  if (!job || String(job.description || '').trimStart().startsWith('•')) return;

  const text = [job.description, job.requirements ? `Requirements:\n${job.requirements}` : '']
    .filter(Boolean).join('\n\n');
  const { description, salary } = await summariseJob(job.title, job.organisation, text);
  if (!description.trimStart().startsWith('•')) {
    console.error(`[format-direct] could not format ${id}; left as written`);
    return;
  }

  const keepSalary = job.salary && !/^(not specified|see listing)$/i.test(job.salary.trim());
  const { error } = await supabase.from('listings').update({
    description,
    requirements: null,
    ...(keepSalary || !salary || salary === 'See listing' ? {} : { salary }),
  }).eq('id', id);
  if (error) console.error(`[format-direct] update failed for ${id}:`, error.message);
}
