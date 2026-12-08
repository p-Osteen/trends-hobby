// Builds the share pages: r/<id>/index.html for every release.
// Chat apps (WhatsApp, Instagram, X, Facebook...) read these to show the car's photo, name and details
// when a link is shared; people who open the link are sent straight to that release on the wiki.
// Also writes sitemap.xml so search engines can find every release.
// Run locally with:  node tools/build.mjs      (runs automatically before each commit: .githooks/pre-commit)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const SITE = (process.env.SITE_URL || 'https://p-osteen.github.io/trends-hobby/').replace(/\/?$/, '/');
const d = JSON.parse(readFileSync('data/releases.json', 'utf8'));
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safe = id => String(id).replace(/[^A-Za-z0-9_.-]/g, '_');

// "11/March/2026" or "March/2026" -> "March 2026"
function monthYear(s) {
  const m = /(?:^|\/)([A-Za-z]+)\/(\d{4})$/.exec(String(s || '').trim());
  if (!m) return String(s || '');
  const i = MONTHS.findIndex(x => x.toLowerCase().startsWith(m[1].toLowerCase().slice(0, 3)));
  return i < 0 ? s : `${MONTHS[i]} ${m[2]}`;
}
const status = s => ({ announced: 'Announced', preorder: 'Pre-order', released: 'Released' }[s] || '');
const events = new Map((d.events || []).map(e => [e.id, e]));

if (existsSync('r')) rmSync('r', { recursive: true, force: true });
const urls = [SITE];
for (const r of d.releases || []) {
  const id = r.id || r.sku; if (!id) continue;
  const ev = r.event && events.get(r.event);
  const bits = [r.sku, r.type === 'Exclusive' ? `Exclusive${ev ? ' · ' + ev.name : ''}` : 'Regular release', status(r.status),
    r.release_date ? `Release: ${monthYear(r.release_date)}` : (r.release_label || ''), r.limited].filter(Boolean);
  const desc = (r.description ? r.description + ' ' : '') + bits.join(' · ');
  const page = `${SITE}r/${encodeURIComponent(id)}/`;
  const img = existsSync(`img/og/${safe(id)}.jpg`) ? `${SITE}img/og/${safe(id)}.jpg` : `${SITE}img/og/site.jpg`;
  const target = `../../#r=${encodeURIComponent(id)}`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.name)} — Trends Hobby Wiki</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(page)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Trends Hobby Wiki">
<meta property="og:title" content="${esc(r.name)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(page)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(r.name)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(r.name)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)});</script>
</head>
<body><p><a href="${esc(target)}">${esc(r.name)} on the Trends Hobby Wiki</a></p></body>
</html>
`;
  mkdirSync(`r/${id}`, { recursive: true });
  writeFileSync(`r/${id}/index.html`, html);
  urls.push(page);
}
writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}
</urlset>
`);
writeFileSync('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`share pages: ${urls.length - 1}, sitemap written for ${SITE}`);
