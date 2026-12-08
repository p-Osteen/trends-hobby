// Checks data/releases.json before it goes live.
// Run locally with:  node tools/check-data.mjs
// GitHub runs it on every push; if it finds a problem the site is not published.
import { readFileSync, existsSync } from 'node:fs';

const FILE = 'data/releases.json';
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
const problems = [];

let text;
try { text = readFileSync(FILE, 'utf8'); } catch (e) { fail(`Can't read ${FILE}: ${e.message}`); }

let d;
try { d = JSON.parse(text); }
catch (e) {
  // point at the line, since a missing/extra comma is the usual cause
  const m = /position (\d+)/.exec(e.message);
  const line = m ? text.slice(0, +m[1]).split('\n').length : '?';
  fail(`${FILE} is not valid JSON (around line ${line}): ${e.message}. Often a missing or extra comma.`);
}

// same rules the website uses
function okDate(s) {
  s = String(s || '').trim();
  if (!s) return true;
  if (/^(\d{4}(-\d{2}(-\d{2})?)?|\d{4}-Q[1-4])$/.test(s)) return true;
  const mon = w => w.length >= 3 && MONTHS.some(m => m.startsWith(w.toLowerCase().slice(0, 3)));
  let m;
  if ((m = /^(\d{1,2})\/([A-Za-z]+)\/(\d{4})$/.exec(s))) return mon(m[2]) && +m[1] >= 1 && +m[1] <= 31;
  if ((m = /^([A-Za-z]+)\/(\d{4})$/.exec(s))) return mon(m[1]);
  return /^Q[1-4]\/\d{4}$/i.test(s);
}

if (!Array.isArray(d.events)) problems.push('"events" must be a list');
if (!Array.isArray(d.releases)) problems.push('"releases" must be a list');
const events = d.events || [], releases = d.releases || [];

const evIds = new Set();
events.forEach((e, i) => {
  const where = `events[${i}] "${e.name || e.id || '?'}"`;
  if (!e.id) problems.push(`${where}: missing "id"`);
  else if (evIds.has(e.id)) problems.push(`${where}: duplicate event id "${e.id}"`);
  evIds.add(e.id);
  if (!e.name) problems.push(`${where}: missing "name"`);
  if (e.dates) {
    const parts = String(e.dates).split(/\s*[–-]\s*(?=\d{1,2}\/)/);
    if (!parts.every(okDate)) problems.push(`${where}: dates "${e.dates}" should look like 21/August/2026 – 23/August/2026`);
  }
});

const seen = new Map();
const norm = s => String(s || '').toUpperCase().replace(/[\s()_\-]/g, '');
releases.forEach((r, i) => {
  const where = `releases[${i}] "${r.name || '?'}"`;
  if (!r.name) problems.push(`${where}: missing "name"`);
  if (!['Regular', 'Exclusive'].includes(r.type)) problems.push(`${where}: "type" must be "Regular" or "Exclusive"`);
  if (r.status && !['announced', 'preorder', 'released'].includes(r.status)) problems.push(`${where}: "status" must be announced, preorder or released`);
  if (r.type === 'Exclusive' && !r.event) problems.push(`${where}: exclusives need an "event"`);
  if (r.event && !evIds.has(r.event)) problems.push(`${where}: event "${r.event}" is not in the events list`);
  for (const k of ['po_date', 'release_date']) if (!okDate(r[k])) problems.push(`${where}: ${k} "${r[k]}" should look like 11/March/2026, March/2026 or Q1/2027`);
  const id = r.id || r.sku;
  if (!id) problems.push(`${where}: needs a "sku" or an "id"`);
  const key = norm(r.sku) || id;
  if (key && seen.has(key)) problems.push(`${where}: duplicate of "${seen.get(key)}" (same product code / id)`);
  else if (key) seen.set(key, r.name);
  const imgs = Array.isArray(r.images) ? r.images : [];
  imgs.forEach(u => { if (!/^https?:/.test(u) && !existsSync(u)) problems.push(`${where}: photo "${u}" is not in the repository`); });
  if (r.thumb != null && r.thumb !== '') {
    if (typeof r.thumb === 'number' || /^\d+$/.test(r.thumb)) { if (!imgs[+r.thumb]) problems.push(`${where}: "thumb" ${r.thumb} — there is no photo number ${r.thumb} (photos are numbered from 0)`); }
    else if (!/^https?:/.test(r.thumb) && !existsSync(r.thumb)) problems.push(`${where}: thumb "${r.thumb}" is not in the repository`);
  }
});

if (problems.length) {
  console.error(`✗ ${problems.length} problem${problems.length > 1 ? 's' : ''} in ${FILE}:`);
  problems.forEach(p => console.error('  - ' + p));
  console.error('\nFix these and push again. The live site keeps the last good version until then.');
  process.exit(1);
}
console.log(`✓ ${FILE} looks good: ${releases.length} releases, ${events.length} events.`);

function fail(msg) { console.error('✗ ' + msg); process.exit(1); }
