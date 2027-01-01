/**
 * afrorama — career explorer share links
 *
 * GET /career-explorer/r/:key   (e.g. /career-explorer/r/evidence)
 *
 * LinkedIn, Facebook, WhatsApp and X show a link's preview picture from the
 * page's og:image, not from the share button. This gives each of the ten
 * results its own preview (assets/share/{key}.png, made from the same
 * drawing as the "Save picture" card) and then sends people on to the
 * result itself, /career-explorer?r={key}.
 */
const SITE = 'https://www.afrorama.org';
const NAMES = {
  programme: 'The Programme Engine', field: 'The Field Operator', evidence: 'The Evidence Nerd',
  money: 'The Money Mover', builder: 'The Builder', story: 'The Storyteller', health: 'The Health Hero',
  earth: 'The Earth Fixer', rights: 'The Rights Defender', education: 'The Educator',
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

module.exports = (req, res) => {
  const key = String(req.query.r || '').toLowerCase();
  const target = NAMES[key] ? `/career-explorer?r=${key}` : '/career-explorer';
  if (!NAMES[key]) { res.statusCode = 302; res.setHeader('Location', target); return res.end(); }
  const title = `My social impact profile is ${NAMES[key]}`;
  const desc = "Take afrorama's free career quiz to find your place in Africa's social impact sector. What's yours?";
  const img = `${SITE}/assets/share/${key}.png`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  res.end(`<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<title>${esc(title)} | afrorama</title>
<meta name="robots" content="noindex">
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/career-explorer">
<meta property="og:type" content="website">
<meta property="og:site_name" content="afrorama">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/career-explorer/r/${key}">
<meta property="og:image" content="${img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${img}">
<script>location.replace(${JSON.stringify(target)});</script>
</head>
<body><p><a href="${target}">See ${esc(NAMES[key])} on afrorama</a></p></body>
</html>`);
};
