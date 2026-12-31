#!/usr/bin/env node
/**
 * afrorama newsletter agent: builds the Monday draft.
 *
 *   node newsletter-agent/run.js           make a draft (nothing saved)
 *   node newsletter-agent/run.js --save    also remember this week's roles,
 *                                          so they aren't repeated next time
 *
 * Step 1 of the build: the 10 roles only. News and songs come next.
 * The draft is written to newsletter-agent/out/ (not committed).
 */

const fs = require('fs');
const path = require('path');
const { pickRoles, formatRoles, cleanName } = require('./roles.js');

const HERE = __dirname;
const HISTORY = path.join(HERE, 'history');
const OUT = path.join(HERE, 'out');
const EDITIONS_TO_AVOID = 4;

function recentIds() {
  if (!fs.existsSync(HISTORY)) return [];
  return fs.readdirSync(HISTORY).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-EDITIONS_TO_AVOID)
    .flatMap(f => JSON.parse(fs.readFileSync(path.join(HISTORY, f), 'utf8')).roles || []);
}

(async () => {
  const save = process.argv.includes('--save');
  const { roles, notes, stats } = await pickRoles({ recentIds: recentIds() });

  const draft = [
    `afrorama newsletter draft for Wednesday ${stats.publish}`,
    '',
    'CHECK THESE',
    notes.length ? notes.map(n => '- ' + n).join('\n') : '- Nothing to check this week.',
    '',
    '--- copy from here ---',
    '',
    '📢 afrorama provides a weekly digest of Africa-based and African-related social impact opportunities.',
    '',
    formatRoles(roles, stats.publish),
    '',
    '',
    '🎶 This week\'s newsletter was produced while listening to [SONG] by [ARTIST] (🌍 [COUNTRY]). To listen to our Spotify playlist, visit https://bit.ly/3ExFDU5',
    '',
    '--- to here ---',
    '',
    `How these were picked: ${stats.recentOpen} open roles posted in the last 14 days, ${stats.afterRules} after the rules, ranked by apply clicks then views.`,
    'Why each one:',
    ...roles.map((r, i) => `${i + 1}. ${cleanName(r.title)}: ${r.featured ? 'featured, ' : ''}${r.apply_clicks || 0} apply clicks, ${r.views || 0} views, posted ${String(r.created_at).slice(0, 10)}${r.deadline ? ', closes ' + r.deadline : ''}`),
  ].join('\n');

  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `draft-${stats.publish}.txt`);
  fs.writeFileSync(file, draft);
  console.log(draft);
  console.log(`\nSaved the draft to ${file}`);

  if (save) {
    fs.mkdirSync(HISTORY, { recursive: true });
    fs.writeFileSync(path.join(HISTORY, `${stats.publish}.json`), JSON.stringify({ publish: stats.publish, roles: roles.map(r => r.id) }, null, 2) + '\n');
    console.log(`Remembered this week's ${roles.length} roles.`);
  }
})().catch(err => {
  console.error('The newsletter draft failed:', err.message);
  process.exit(1);
});
