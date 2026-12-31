/**
 * afrorama — employer sitemap
 *
 * GET /sitemap-employers.xml (rewritten here by vercel.json)
 *
 * The directory plus every employer page Google should index (3+ listings).
 */

const { SITE_URL } = require('./_shared');
const { loadEmployers } = require('./_employers');

module.exports = async (req, res) => {
  let employers;
  try {
    employers = await loadEmployers();
  } catch (err) {
    console.error('[sitemap-employers] load failed:', err.message);
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    return res.end('Sitemap temporarily unavailable');
  }
  const urls = [`  <url><loc>${SITE_URL}/employers</loc><changefreq>daily</changefreq></url>`]
    .concat(employers.filter(e => e.indexable).map(e =>
      `  <url><loc>${SITE_URL}/employers/${e.slug}</loc><lastmod>${e.last.slice(0, 10)}</lastmod></url>`));
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
};
