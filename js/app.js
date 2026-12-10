/* Trends Hobby Wiki — read-only front-end. All data comes from data/releases.json. */
(function () {
  'use strict';

  const DATA_URL = 'data/releases.json';
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normCode = s => String(s || '').toUpperCase().replace(/[\s()_\-]/g, '');

  let db = { events: [], releases: [] };
  const eventById = id => db.events.find(e => e.id === id);
  const eventName = id => (eventById(id) || {}).name || id || '';

  // ---------- dates ----------
  // In releases.json dates are written as 11/March/2026, March/2026 or Q1/2027.
  // Internally they are converted to 2026-03-11 / 2026-03 / 2027-Q1 so they sort correctly.
  function parseDate(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (/^(\d{4}(-\d{2}(-\d{2})?)?|\d{4}-Q[1-4])$/.test(s)) return s;
    const mon = w => { const i = MONTHS.findIndex(m => m.toLowerCase().startsWith(w.toLowerCase().slice(0, 3))); return i < 0 || w.length < 3 ? null : String(i + 1).padStart(2, '0'); };
    let m;
    if ((m = /^(\d{1,2})\/([A-Za-z]+)\/(\d{4})$/.exec(s)) && mon(m[2]) && +m[1] >= 1 && +m[1] <= 31) return `${m[3]}-${mon(m[2])}-${m[1].padStart(2, '0')}`;
    if ((m = /^([A-Za-z]+)\/(\d{4})$/.exec(s)) && mon(m[1])) return `${m[2]}-${mon(m[1])}`;
    if ((m = /^Q([1-4])\/(\d{4})$/i.exec(s))) return `${m[2]}-Q${m[1]}`;
    return null;   // invalid
  }
  // Dates are shown as month + year only (e.g. March 2026); any day in the data is kept for sorting but not displayed.
  function fmtDate(d, short) {
    if (!d) return '';
    let m;
    if ((m = /^(\d{4})-(\d{2})(-\d{2})?$/.exec(d))) { const n = MONTHS[+m[2] - 1]; return `${short ? n.slice(0, 3) : n} ${m[1]}`; }
    if ((m = /^(\d{4})-(Q[1-4])$/.exec(d))) return `${m[2]} ${m[1]}`;
    return d;
  }
  const sortKey = d => !d ? '' : /^\d{4}-Q(\d)/.test(d) ? d.slice(0, 4) + '-' + String((+d[6]) * 3).padStart(2, '0') : d;
  const periodKey = d => !d ? 'unknown' : /^\d{4}-Q[1-4]$/.test(d) ? d : /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : 'unknown';
  const periodLabel = k => k === 'unknown' ? 'Date unknown' : fmtDate(k);
  const dateCell = (d, short) => d ? esc(fmtDate(d, short)) : '—';
  // Release can be a date or, when only the occasion is known, a label such as "China Toy Expo 2026"
  const releaseCell = (r, short) => r.release_date ? dateCell(r.release_date, short) : (r.release_label ? esc(r.release_label) : r.status === 'released' ? 'Out now' : 'TBA');   // a released car never shows "TBA"
  const statusLabel = s => ({ announced: 'Announced', preorder: 'Pre-order', released: 'Released' }[s] || s || '');

  // ---------- load + check releases.json ----------
  const STATUSES = ['announced', 'preorder', 'released'];
  function prepare(raw) {
    const problems = [];
    const events = (raw.events || []).map((e, i) => {
      const where = `events[${i}] "${e.name || e.id || '?'}"`;
      if (!e.id) problems.push(`${where}: missing "id"`);
      let start = '', end = '';
      if (e.dates) {
        const [a, b] = String(e.dates).split(/\s*[–-]\s*(?=\d{1,2}\/)/);
        start = parseDate(a); end = b ? parseDate(b) : start;
        if (start === null || end === null) { problems.push(`${where}: dates "${e.dates}" should look like 21/August/2026 – 23/August/2026`); start = end = ''; }
      }
      return Object.assign({}, e, { start, end });
    });
    const evIds = new Set(events.map(e => e.id));
    const seen = new Map();
    const releases = (raw.releases || []).map((r, i) => {
      const where = `releases[${i}] "${r.name || '?'}"`;
      const o = Object.assign({}, r);
      o.id = r.id || r.sku || String(r.name || 'item-' + i).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (!r.name) problems.push(`${where}: missing "name"`);
      if (!['Regular', 'Exclusive'].includes(r.type)) problems.push(`${where}: "type" must be "Regular" or "Exclusive"`);
      if (r.status && !STATUSES.includes(r.status)) problems.push(`${where}: "status" must be one of ${STATUSES.join(', ')}`);
      if (r.type === 'Exclusive' && !r.event) problems.push(`${where}: exclusives need an "event"`);
      if (r.event && !evIds.has(r.event)) problems.push(`${where}: event "${r.event}" is not in the events list`);
      for (const k of ['po_date', 'release_date']) {
        const v = parseDate(r[k]);
        if (v === null) { problems.push(`${where}: ${k} "${r[k]}" should look like 11/March/2026, March/2026 or Q1/2027`); o[k] = ''; }
        else o[k] = v;
      }
      if (r.type === 'Exclusive') o.po_date = '';          // exclusives have no PO date
      o.images = (Array.isArray(r.images) ? r.images : [r.images || r.image]).filter(Boolean);
      // card photo: optional "thumb" = a photo number (0 = first) or an image path; defaults to the first photo
      o.image = o.images[0] || '';
      if (r.thumb != null && r.thumb !== '') {
        if (typeof r.thumb === 'number' || /^\d+$/.test(r.thumb)) {
          const t = o.images[+r.thumb];
          if (t) o.image = t; else problems.push(`${where}: "thumb" ${r.thumb} — there is no photo number ${r.thumb} (photos are numbered from 0)`);
        } else o.image = String(r.thumb);
      }
      const key = normCode(o.sku) || o.id;
      if (seen.has(key)) problems.push(`${where}: duplicate of "${seen.get(key)}" (same product code / id)`);
      else seen.set(key, r.name);
      return o;
    });
    return { updated: raw.updated || '', events, releases, problems };
  }

  // ---------- layout preference (grid / list), remembered on this device ----------
  let layout = 'grid';
  try { if (localStorage.getItem('th-layout') === 'list') layout = 'list'; } catch (e) {}

  // ---------- state ----------
  const st = { view: 'releases', q: '', basis: 'release', year: '', month: '', type: '', status: '', event: '', make: '', casting: '', own: '', sort: 'desc' };

  // ---------- my collection: "have" / "want", saved on this device only ----------
  const COLL_KEY = 'th-collection';
  let coll = {};
  try { coll = JSON.parse(localStorage.getItem(COLL_KEY) || '{}') || {}; } catch (e) { coll = {}; }
  const ownOf = r => coll[r.id] || '';
  function setOwn(id, v) {
    if (coll[id] === v) delete coll[id]; else coll[id] = v;     // pressing the active choice again clears it
    beforeAdd = null; saveColl();
  }
  const OWN_LABELS = { have: 'Have', want: 'Want', missing: "Don't have" };
  const collCount = v => db.releases.filter(r => v === 'missing' ? ownOf(r) !== 'have' : ownOf(r) === v).length;
  // ---------- a collection as a link: #view=shared&have=241083-A.241084-B&want=… ----------
  // The part after # never leaves the browser, so nobody's list is sent to a server.
  let shared = null;      // the list from an opened link: { have: [ids], want: [ids] }
  let beforeAdd = null;   // my collection as it was before adding that list, for Undo
  function saveColl() { try { localStorage.setItem(COLL_KEY, JSON.stringify(coll)); } catch (e) {} }
  const collIds = v => db.releases.filter(r => ownOf(r) === v).map(r => r.id);
  function listParams(p, list) { for (const k of ['have', 'want']) if (list[k] && list[k].length) p.set(k, list[k].join('.')); return p; }
  function readShared(p) {
    const ids = k => [...new Set((p.get(k) || '').split('.'))].filter(id => db.releases.some(r => r.id === id));   // codes we don't know are ignored
    const have = ids('have'), want = ids('want').filter(id => !have.includes(id));
    return have.length || want.length ? { have, want } : null;
  }
  const castingsOf = r => String(r.casting || '').split(/\s*\/\s*/).filter(Boolean);   // a two-car set counts for both models
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    shared = p.get('view') === 'shared' ? readShared(p) : null;
    beforeAdd = null;
    for (const k of Object.keys(st)) if (p.has(k)) st[k] = p.get(k);
    if (!['releases', 'regular', 'exclusive', 'collection'].includes(st.view) && !(st.view === 'shared' && shared)) st.view = 'releases';
    // a hand-edited or stale link can't leave a dropdown blank
    if (!['release', 'po'].includes(st.basis)) st.basis = 'release';
    if (!['desc', 'asc', 'sku'].includes(st.sort)) st.sort = 'desc';
    if (st.type && !['Regular', 'Exclusive'].includes(st.type)) st.type = '';
    if (st.status && !STATUSES.includes(st.status)) st.status = '';
    if (st.own && (!OWN_LABELS[st.own] || inList())) st.own = '';
  }
  function writeHash() {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(st)) if (v && !(k === 'view' && v === 'releases') && !(k === 'basis' && v === 'release') && !(k === 'sort' && v === 'desc')) p.set(k, v);
    if (st.view === 'shared' && shared) listParams(p, shared);
    const open = new URLSearchParams(location.hash.slice(1)).get('r');          // keep the open release's link
    if (open && document.querySelector('#dlg[open]')) p.set('r', open);
    const h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }

  // ---------- filtering + sorting ----------
  const dateOf = r => st.basis === 'po' ? r.po_date : r.release_date;
  // Search folding: ignore case and accents (huracan = Huracán, dore = Doré) and treat × – ' variants as plain characters
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[×✕]/g, 'x').replace(/[–—]/g, '-').replace(/[‘’`´]/g, "'").toLowerCase();
  const hayCache = new WeakMap();
  function matches(r, ignoreType) {
    if (st.q) {
      const q = fold(st.q).trim(), qc = normCode(st.q);
      let hay = hayCache.get(r);
      if (hay == null) { hay = fold([r.name, r.casting, r.make, eventName(r.event), r.limited, r.sku].join(' ')); hayCache.set(r, hay); }
      const codeHit = qc.length >= 3 && (normCode(r.sku).includes(qc) || normCode(r.id).includes(qc));
      if (!codeHit && !q.split(/\s+/).filter(Boolean).every(w => hay.includes(w))) return false;
    }
    const d = dateOf(r) || '';
    if (st.year && d.slice(0, 4) !== st.year) return false;
    if (st.month && !(/^\d{4}-\d{2}/.test(d) && d.slice(5, 7) === st.month)) return false;
    if (!ignoreType && st.type && r.type !== st.type) return false;
    if (st.status && r.status !== st.status) return false;
    if (st.event && r.event !== st.event) return false;
    if (st.make && r.make !== st.make) return false;
    if (st.casting && !castingsOf(r).includes(st.casting)) return false;
    if (st.own === 'missing' ? ownOf(r) === 'have' : st.own && ownOf(r) !== st.own) return false;
    return true;
  }
  // Month a release is shown under: chosen date, else the other date, else (exclusives) the event's first day
  const eventStart = r => (eventById(r.event) || {}).start || '';
  const groupDate = r => dateOf(r) || (st.basis === 'po' ? r.release_date : r.po_date) || eventStart(r) || '';
  const codeCmp = (a, b) => (a.sku || 'zz' + a.id).localeCompare(b.sku || 'zz' + b.id);
  function sorted(list) {
    const dir = st.sort === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      if (st.sort === 'sku') return codeCmp(a, b);
      const da = sortKey(groupDate(a)), dbb = sortKey(groupDate(b));
      if (!da && dbb) return 1; if (da && !dbb) return -1;
      return (da.localeCompare(dbb) * dir) || codeCmp(a, b);
    });
  }
  function orderGroups(groups) {
    const dir = st.sort === 'asc' ? 1 : -1;
    return groups.sort((a, b) => a.k === 'unknown' ? 1 : b.k === 'unknown' ? -1 : sortKey(a.k).localeCompare(sortKey(b.k)) * dir);
  }
  function groupBy(list, keyFn, labelFn) {
    const m = new Map();
    list.forEach(r => { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()].map(([k, items]) => ({ k, label: labelFn(k), items }));
  }
  // Event dates as month/year; a range is only shown when the event spans two months
  const eventDates = e => {
    if (!e.start) return '';
    const a = fmtDate(e.start), b = e.end ? fmtDate(e.end) : a;
    return a === b ? a : `${a} – ${b}`;
  };

  // ---------- rendering ----------
  function fillSelect(sel, opts, cur, allLabel) {
    sel.innerHTML = `<option value="">${allLabel}</option>` + opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  }
  function renderControls() {
    const years = new Set();
    db.releases.forEach(r => [r.po_date, r.release_date].forEach(d => d && years.add(d.slice(0, 4))));
    fillSelect($('#fYear'), [...years].sort().map(y => [y, y]), st.year, 'All');
    fillSelect($('#fMonth'), MONTHS.map((m, i) => [String(i + 1).padStart(2, '0'), m]), st.month, 'All');
    fillSelect($('#fEvent'), db.events.slice().sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999') || a.name.localeCompare(b.name)).map(e => [e.id, e.name]), st.event, 'All events');
    fillSelect($('#fMake'), [...new Set(db.releases.map(r => r.make).filter(Boolean))].sort().map(m => [m, m]), st.make, 'All');
    fillSelect($('#fCasting'), [...new Set(db.releases.flatMap(castingsOf))].sort().map(c => [c, c]), st.casting, 'All');
    fillSelect($('#fOwn'), Object.entries(OWN_LABELS).map(([v, l]) => [v, `${l} (${collCount(v)})`]), st.own, 'All');
    if ($('#q').value !== st.q) $('#q').value = st.q; $('#basis').value = st.basis; $('#fType').value = st.type;
    $('#fStatus').value = st.status; $('#sort').value = st.sort;
    $('#fType').closest('label').classList.toggle('hidden', st.view === 'regular' || st.view === 'exclusive');
    $('#fOwn').closest('label').classList.toggle('hidden', inList());
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === st.view));
    const n = ['year', 'month', 'type', 'status', 'event', 'make', 'casting', 'own'].filter(k => st[k]).length;
    $('#filtersLbl').innerHTML = n ? `Filters <span class="nbadge">${n}</span>` : 'Filters';
    $('#filtersBtn').classList.toggle('has', n > 0);
    // tab counts follow the current search/filters, so you can see where matches are before switching
    const cnt = { releases: db.releases.filter(r => matches(r)).length,
      regular: db.releases.filter(r => r.type === 'Regular' && matches(r, true)).length,
      exclusive: db.releases.filter(r => r.type === 'Exclusive' && matches(r, true)).length,
      collection: db.releases.filter(r => ownOf(r) === 'have').length || '' };
    document.querySelectorAll('.tcount').forEach(el => { el.textContent = cnt[el.dataset.count]; });
    document.querySelectorAll('[data-act="layout"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === layout));
    renderChips();
  }
  // Active filters as removable chips, so the state is visible even with the filter panel closed
  const CHIP_LABELS = { q: 'Search', year: 'Year', month: 'Month', type: 'Type', status: 'Status', event: 'Event', make: 'Make', casting: 'Model', own: 'My collection' };
  function chipValue(k) {
    const v = st[k];
    if (k === 'own') return OWN_LABELS[v] || v;
    if (k === 'month') return MONTHS[+v - 1] || v;
    if (k === 'status') return statusLabel(v);
    if (k === 'event') return eventName(v);
    if (k === 'q') return `“${v}”`;
    return v;
  }
  function renderChips() {
    const keys = Object.keys(CHIP_LABELS).filter(k => st[k]);
    const el = $('#chips');
    el.classList.toggle('hidden', !keys.length);
    el.innerHTML = keys.map(k => `<button type="button" class="chip" data-act="unchip" data-id="${k}" aria-label="Remove ${CHIP_LABELS[k]} filter: ${esc(chipValue(k))}"><span class="chip-k">${CHIP_LABELS[k]}</span> ${esc(chipValue(k))}<span class="chip-x" aria-hidden="true">×</span></button>`).join('')
      + (keys.length > 1 ? `<button type="button" class="chip-clear" data-act="clear">Clear all</button>` : '');
  }

  // Small card-size copies of the photos (img/thumbs/…) so phones load far less; the full photo is used in the gallery.
  // If a small copy is missing, the full photo loads instead.
  const thumbOf = u => /^img\/releases\//.test(u || '') ? u.replace(/^img\/releases\//, 'img/thumbs/') : u;
  const smallImg = (u, alt, extra = '') => `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(thumbOf(u))}" data-full="${esc(u)}" alt="${esc(alt)}" ${extra} onload="this.classList.add('in')" onerror="if(!this.dataset.tried&&this.dataset.full!==this.getAttribute('src')){this.dataset.tried=1;this.src=this.dataset.full}else{this.replaceWith(Object.assign(document.createElement('div'),{className:'noimg',textContent:'Image unavailable'}))}">`;
  const OWN_ICON = { have: '<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
                     want: '<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14s-5.5-3.3-5.5-7.2A3 3 0 0 1 8 4.6a3 3 0 0 1 5.5 2.2C13.5 10.7 8 14 8 14Z" fill="currentColor"/></svg>' };
  const ownBadge = r => { const o = ownOf(r); return o ? `<span class="obadge ${o}">${OWN_ICON[o]}${OWN_LABELS[o]}</span>` : ''; };
  function card(r) {
    const evTxt = r.event ? '★ ' + eventName(r.event) + (r.limited ? ' · ' + r.limited : '') : '';
    const img = r.image ? smallImg(r.image, r.name) : `<div class="noimg">No image yet</div>`;
    const delayed = r.delayed && r.status !== 'released' ? '<span class="pill delayed">Delayed</span>' : '';
    const o = ownOf(r);
    return `<article class="card${r.type === 'Exclusive' ? ' exc' : ''}" data-id="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(r.name)}, ${esc(r.type)}, ${esc(statusLabel(r.status))}${o ? ', ' + (o === 'have' ? 'in your collection' : 'on your wishlist') : ''}">
      <div class="thumb">${img}${ownBadge(r)}<span class="tbadge ${r.type === 'Exclusive' ? 'exc' : 'reg'}">${esc(r.type)}</span>${r.images.length > 1 ? `<span class="pcount" aria-label="${r.images.length} photos"><svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 2 4.3 3.5H2.5A1.5 1.5 0 0 0 1 5v7.5A1.5 1.5 0 0 0 2.5 14h11a1.5 1.5 0 0 0 1.5-1.5V5a1.5 1.5 0 0 0-1.5-1.5h-1.8L10.5 2h-5ZM8 5.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z" fill="currentColor"/></svg>${r.images.length}</span>` : ''}</div>
      <div class="cbody">
        <div class="pills"><span class="pill st ${esc(r.status)}"><i></i>${esc(statusLabel(r.status))}</span>${delayed}</div>
        <h3 title="${esc(r.name)}">${esc(r.name)}</h3>
        <div class="sku">${r.sku ? `<code>${esc(r.sku)}</code>` : ''}${r.make ? `<span>${esc(r.make)}</span>` : ''}</div>
        <div class="evt" title="${esc(evTxt)}">${esc(evTxt) || '&nbsp;'}</div>
        <dl class="dates">${r.po_date ? `<div><dt>Pre-order</dt><dd>${dateCell(r.po_date, true)}</dd></div>` : ''}<div><dt>Release</dt><dd>${releaseCell(r, true)}</dd></div></dl>
      </div></article>`;
  }

  // Checklist view (as on Scryfall / Brickset): one dense row per release; desktop and tablet only
  const groupBody = items => `<div class="grid ${layout}">${items.map(card).join('')}</div>`;
  const groupId = k => 'g-' + String(k).replace(/[^a-z0-9-]/gi, '');

  function renderReleases(forceType) {
    const list = sorted(db.releases.filter(r => (!forceType || r.type === forceType) && matches(r, !!forceType)));
    if (!list.length) return NO_MATCH();
    if (forceType === 'Exclusive' && !st.event) {
      const groups = groupBy(list, r => r.event || 'none', k => eventName(k) || 'No event recorded');
      groups.sort((a, b) => ((eventById(b.k) || {}).start || '').localeCompare((eventById(a.k) || {}).start || '') * (st.sort === 'asc' ? -1 : 1));
      return groups.map(g => {
        const e = eventById(g.k) || {};
        return `<section class="group" id="${groupId(g.k)}" data-label="${esc(g.label)}"><h2>${esc(g.label)} <small>${[eventDates(e), e.location, g.items.length].filter(Boolean).map(esc).join(' · ')}</small></h2>${groupBody(g.items)}</section>`;
      }).join('');
    }
    const groups = orderGroups(groupBy(list, r => periodKey(groupDate(r)), periodLabel));
    return groups.map(g => `<section class="group" id="${groupId(g.k)}" data-label="${esc(g.label)}"><h2>${esc(g.label).replace(/ (\d{4})$/, ' <span class="yr">$1</span>')} <small>${g.items.length}</small></h2>${groupBody(g.items)}</section>`).join('');
  }
  // "Jump to" menu (as on Scryfall): one entry per month / show currently on screen
  function renderJump() {
    const sel = $('#jump'); if (!sel) return;
    const groups = [...document.querySelectorAll('#view .group')];
    sel.innerHTML = `<option value="">Jump to…</option>` + groups.map(g => `<option value="${g.id}">${esc(g.dataset.label)} (${g.querySelectorAll('.card').length})</option>`).join('');
    sel.disabled = groups.length < 2;
  }

  // ---------- "My collection" and a list opened from a link ----------
  const inList = () => st.view === 'collection' || st.view === 'shared';
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const listGroup = (id, label, items) => items.length ? `<section class="group" id="g-${id}" data-label="${label}"><h2>${label} <small>${items.length}</small></h2>${groupBody(sorted(items))}</section>` : '';
  // How much of each model you have. Counts what is out (plus anything you already own), so a set can reach 100%.
  function progress() {
    const m = new Map();
    db.releases.forEach(r => castingsOf(r).forEach(c => {
      const own = ownOf(r) === 'have';
      if (r.status !== 'released' && !own) return;
      const x = m.get(c) || { c, have: 0, total: 0 };
      x.total++; if (own) x.have++;
      m.set(c, x);
    }));
    return [...m.values()].filter(x => x.have).sort((a, b) => b.have / b.total - a.have / a.total || b.total - a.total || a.c.localeCompare(b.c));
  }
  function renderCollection() {
    const have = db.releases.filter(r => ownOf(r) === 'have'), want = db.releases.filter(r => ownOf(r) === 'want');
    if (!have.length && !want.length) return `<div class="empty"><p><b>Your collection is empty.</b></p><p>Open any release and press “I have it” or “Want it”. You'll see your progress for each model here, and can share your list as a link.</p><button type="button" class="btn" data-view="releases">Browse releases</button></div>`;
    const head = `<section class="coll-head"><div><h2>My collection</h2><p>${plural(have.length, 'car')} owned · ${want.length} wanted. Saved in this browser only. Keep the link to your list as a backup, or open it on another device.</p></div>
      <div class="coll-acts"><button type="button" class="btn" data-act="shareList" data-id="all">${ICON_SHARE}Share my list</button>${have.length && want.length ? `<button type="button" class="btn" data-act="shareList" data-id="want">Share wishlist only</button>` : ''}</div></section>`;
    const bars = filtering() || !have.length ? '' : `<section class="prog" aria-label="Progress by model"><h3>Progress by model</h3><ul>${progress().map(x => {
      const done = x.have === x.total, inner = `<span class="prog-k">${esc(x.c)}</span><span class="prog-n">${x.have} of ${x.total}</span><span class="prog-bar" aria-hidden="true"><i style="width:${Math.round(x.have / x.total * 100)}%"></i></span><span class="prog-go">${done ? 'Complete' : `Show ${x.total - x.have} missing`}</span>`;
      return `<li>${done ? `<div class="prog-row done">${inner}</div>` : `<button type="button" class="prog-row" data-act="missing" data-id="${esc(x.c)}">${inner}</button>`}</li>`;
    }).join('')}</ul></section>`;
    const lists = listGroup('have', 'Have', have.filter(r => matches(r))) + listGroup('want', 'Want', want.filter(r => matches(r)));
    return head + bars + (lists || NO_MATCH());
  }
  function renderShared() {
    const pick = k => db.releases.filter(r => shared[k].includes(r.id));
    const have = pick('have'), want = pick('want');
    const news = have.some(r => ownOf(r) !== 'have') || want.some(r => !ownOf(r));
    const btn = beforeAdd ? `<button type="button" class="btn" data-act="undoAdd">Undo</button>` : news ? `<button type="button" class="btn" data-act="addList">Add to my collection</button>` : '';
    const head = `<section class="coll-head"><div><h2>Shared list</h2><p>${[have.length && `${plural(have.length, 'car')} owned`, want.length && `${want.length} wanted`].filter(Boolean).join(' · ')}. ${beforeAdd ? 'Added to your collection.' : news ? 'Have and Want tags on the photos show your own collection.' : 'All of these are already in your collection.'}</p></div>
      <div class="coll-acts">${btn}<button type="button" class="btn" data-view="collection">My collection</button></div></section>`;
    return head + (listGroup('have', 'Has', have.filter(r => matches(r))) + listGroup('want', 'Wants', want.filter(r => matches(r))) || NO_MATCH());
  }
  function shareList(which) {
    const p = listParams(new URLSearchParams({ view: 'shared' }), { have: which === 'want' ? [] : collIds('have'), want: collIds('want') });
    shareLink(which === 'want' ? 'My Trends Hobby wishlist' : 'My Trends Hobby collection', `${siteBase()}#${p}`);
  }
  function addList() {
    beforeAdd = Object.assign({}, coll);
    shared.want.forEach(id => { if (!coll[id]) coll[id] = 'want'; });      // never downgrade a car I already have
    shared.have.forEach(id => { coll[id] = 'have'; });
    saveColl(); renderAll();
  }
  function undoAdd() { coll = beforeAdd; beforeAdd = null; saveColl(); renderAll(); }
  function showMissing(casting) {
    st.view = 'releases'; Object.assign(st, NO_FILTERS, { casting, own: 'missing', status: 'released' });
    renderAll(); toResults();
  }
  const NO_FILTERS = { q: '', year: '', month: '', type: '', status: '', event: '', make: '', casting: '', own: '' };
  const NO_MATCH = () => `<div class="empty"><p>No releases match ${st.q ? `“${esc(st.q)}”` : 'these filters'}.</p><button type="button" class="btn" data-act="clear">Clear search and filters</button></div>`;

  const filtering = () => !!(st.q || ['year', 'month', 'type', 'status', 'event', 'make', 'casting', 'own'].some(k => st[k]));
  function renderView() {
    if (inList()) { $('#view').innerHTML = st.view === 'shared' ? renderShared() : renderCollection(); renderJump(); return; }
    const forceType = st.view === 'regular' ? 'Regular' : st.view === 'exclusive' ? 'Exclusive' : null;
    const scope = db.releases.filter(r => !forceType || r.type === forceType);
    const shown = scope.filter(r => matches(r, !!forceType)).length;
    // Status: say how much of the catalogue is on screen while a search or filter is active
    const status = filtering() && shown ? `<p class="status" role="status">Showing ${shown} of ${scope.length} releases</p>` : '';
    $('#view').innerHTML = status + renderReleases(forceType);
    renderJump();
  }
  function renderStats() {
    const el = $('#stats'); if (!el) return;
    const total = db.releases.length;
    const castings = new Set(db.releases.flatMap(r => String(r.casting || '').split(/\s*\/\s*/).filter(Boolean))).size;
    const po = db.releases.filter(r => r.status === 'preorder').length;
    const exc = db.releases.filter(r => r.type === 'Exclusive').length;
    const rel = db.releases.filter(r => r.status === 'released').length;
    // four cards: a big number, a label and a short note; each one filters the list
    const items = [
      { id: 'all', cls: 'all', n: total, label: 'Total releases', sub: `${castings} castings${collCount('have') ? ` · ${collCount('have')} owned` : ''}`, on: false },   // neutral: it's the overview, never an active filter
      { id: 'po', cls: 'po', n: po, label: 'Pre-orders', sub: '', on: st.status === 'preorder' },
      { id: 'exc', cls: 'exc', n: exc, label: 'Exclusives', sub: 'Event only', on: st.view === 'exclusive' || st.type === 'Exclusive' },
      { id: 'rel', cls: 'rel', n: rel, label: 'Released', sub: 'Out now', on: st.status === 'released' }
    ];
    el.innerHTML = items.map(c => `<button type="button" class="stat ${c.cls}${c.on ? ' on' : ''}" data-act="stat" data-id="${c.id}" aria-pressed="${c.on}">
      <span class="stat-n">${c.n}</span><span class="stat-row"><span class="stat-k">${c.label}</span>${c.sub ? `<span class="stat-sub">${c.sub}</span>` : ''}</span></button>`).join('');
  }
  function updateClear() { $('#clearBtn').disabled = !filtering(); }
  function renderAll() {
    renderStats(); renderControls(); renderView(); writeHash(); updateClear();
    $('#snap').textContent = (db.updated ? 'Updated ' + (fmtDate(parseDate(db.updated)) || db.updated) + ' · ' : '') + db.releases.length + ' releases';
  }

  // ---------- motion helpers ----------
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Critically damped by default (no overshoot); a little bounce only after a flick.
  // response = seconds to (mostly) reach the target, as in Apple's damping/response model.
  function spring({ from, to, velocity = 0, damping = 1, response = 0.35, onUpdate, onDone }) {
    const k = Math.pow(2 * Math.PI / response, 2), c = 4 * Math.PI * damping / response;
    let x = from, v = velocity, last = performance.now(), raf = 0, stopped = false;
    const step = now => {
      if (stopped) return;
      // real elapsed time (so slow frames don't turn into slow motion), integrated in small sub-steps for stability
      const dt = Math.min(0.25, (now - last) / 1000); last = now;
      const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
      for (let i = 0; i < steps; i++) { const a = -k * (x - to) - c * v; v += a * h; x += v * h; }
      if (Math.abs(x - to) < 0.3 && Math.abs(v) < 8) { onUpdate(to); onDone && onDone(); return; }
      onUpdate(x); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return { stop() { stopped = true; cancelAnimationFrame(raf); }, get value() { return x; }, get velocity() { return v; } };
  }
  // Apple's momentum projection: where a flick would come to rest
  const project = (v, rate = 0.998) => (v / 1000) * rate / (1 - rate);
  // Soft edge: the further past the end, the less the content follows
  const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

  // ---------- gallery: swipe, momentum, spring settle ----------
  const dlg = $('#dlg');
  let G = null;   // live gallery state
  function gallery(r) {
    // open on the same photo the card shows, then the rest in order
    const imgs = r.image ? [r.image, ...r.images.filter(u => u !== r.image)] : r.images;
    if (!imgs.length) return '<div class="thumb"><div class="noimg">No image yet</div></div>';
    const many = imgs.length > 1;
    return `<div class="gallery">
      <div class="gmain" id="gMain" aria-roledescription="carousel" aria-label="${esc(r.name)} photos">
        <div class="gtrack" id="gTrack">${imgs.map((u, i) => `<div class="gslide"><img referrerpolicy="no-referrer" decoding="async" ${i < 2 ? '' : 'loading="lazy"'} src="${esc(u)}" alt="${esc(r.name)}, photo ${i + 1} of ${imgs.length}" draggable="false" onload="this.classList.add('in')"></div>`).join('')}</div>
        ${many ? `<button type="button" class="gnav prev off" data-act="gStep" data-id="-1" aria-label="Previous photo" tabindex="-1">${ICON_PREV}</button><button type="button" class="gnav next" data-act="gStep" data-id="1" aria-label="Next photo">${ICON_NEXT}</button><span class="gpos" id="gPos" aria-live="polite">1 / ${imgs.length}</span>` : ''}
        <button type="button" class="gzoom" data-act="zoom" aria-label="Zoom photo"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 1.5a5 5 0 1 0 3.1 8.9l3.5 3.5 1.1-1.1-3.5-3.5A5 5 0 0 0 6.5 1.5Zm0 1.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM5.75 4.5v1.25H4.5v1.5h1.25V8.5h1.5V7.25H8.5v-1.5H7.25V4.5Z" fill="currentColor"/></svg></button>
      </div>
      ${many ? `<div class="gthumbs">${imgs.map((u, i) => `<button type="button" class="gthumb${i ? '' : ' on'}" data-act="gPick" data-id="${i}" aria-label="Show photo ${i + 1}">${smallImg(u, '')}</button>`).join('')}</div>` : ''}
    </div>`;
  }
  function initGallery() {
    const main = $('#gMain'), track = $('#gTrack');
    if (!main || !track) { G = null; return; }
    const n = track.children.length;
    G = { main, track, n, index: 0, pos: 0, anim: null, width: () => main.clientWidth };
    const set = p => { G.pos = p; track.style.transform = `translate3d(${-p}px,0,0)`; };
    G.set = set;
    G.imgs = [...track.querySelectorAll('img')].map(i => i.getAttribute('src'));
    G.alt = (track.querySelector('img') || {}).alt || '';
    let drag = null;
    main.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('.gnav,.gzoom')) return;
      if (G.anim) { G.anim.stop(); G.anim = null; }           // grab it mid-flight: start from where it is now
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, p0: G.pos, hist: [{ x: e.clientX, t: e.timeStamp }], live: false };
    });
    main.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.live) {                                          // ~8px hysteresis, and let vertical scrolls through
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (n < 2 || Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        drag.live = true; main.classList.add('dragging');
        try { main.setPointerCapture(e.pointerId); } catch (err) {}   // keep tracking even if the pointer leaves the photo
      }
      drag.hist.push({ x: e.clientX, t: e.timeStamp }); if (drag.hist.length > 6) drag.hist.shift();
      const max = (n - 1) * G.width();
      let p = drag.p0 - dx;                                      // 1:1 with the finger
      if (p < 0) p = -rubberband(-p, G.width()); else if (p > max) p = max + rubberband(p - max, G.width());
      set(p);
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; main.classList.remove('dragging');
      if (!d.live) { if (e.type === 'pointerup') openZoom(G.index); return; }   // a tap (no drag) opens the zoom view
      const h = d.hist, a = h[0], b = h[h.length - 1];
      const vFinger = b.t > a.t ? (b.x - a.x) / ((b.t - a.t) / 1000) : 0;   // px/s, + = finger moving right
      const vPos = -vFinger;
      const w = G.width(), projected = G.pos + project(vPos);
      let target = Math.round(projected / w);
      target = Math.max(G.index - 1, Math.min(G.index + 1, target)); // one photo per flick
      goTo(target, { velocity: vPos, flick: Math.abs(vPos) > 300 });
    };
    main.addEventListener('pointerup', end);
    main.addEventListener('pointercancel', end);
    new ResizeObserver(() => { if (G && !G.anim) set(G.index * G.width()); }).observe(main);
  }
  function goTo(i, { velocity = 0, flick = false } = {}) {
    if (!G) return;
    i = Math.max(0, Math.min(G.n - 1, i));
    G.index = i;
    // load the photo we're heading to and its neighbour
    [i, i + 1].forEach(j => { const im = G.track.children[j] && G.track.children[j].querySelector('img'); if (im) im.loading = 'eager'; });
    document.querySelectorAll('.gthumb').forEach((t, j) => { t.classList.toggle('on', j === i); if (j === i) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    const pos = $('#gPos'); if (pos) pos.textContent = (i + 1) + ' / ' + G.n;
    setEnds(G.main, i, G.n);
    const target = i * G.width();
    if (G.anim) G.anim.stop();
    if (reduceMotion()) { G.set(target); G.anim = null; return; }
    G.anim = spring({ from: G.pos, to: target, velocity, damping: flick ? 0.85 : 1, response: 0.38, onUpdate: G.set, onDone: () => { G.anim = null; } });
  }
  // No "previous" on the first photo, no "next" on the last
  function setEnds(scope, i, n) {
    const p = scope.querySelector('.gnav.prev, .znav.prev'), nx = scope.querySelector('.gnav.next, .znav.next');
    [[p, i <= 0], [nx, i >= n - 1]].forEach(([b, off]) => {
      if (!b) return;
      if (off && b === document.activeElement) (b === p ? nx : p || scope).focus({ preventScroll: true });
      b.classList.toggle('off', off); b.tabIndex = off ? -1 : 0; b.setAttribute('aria-hidden', off);
    });
  }

  // ---------- full-screen zoom: double-tap / double-click, pinch, wheel, drag to pan ----------
  const zdlg = $('#zoom');
  const Z = { imgs: [], i: 0, s: 1, x: 0, y: 0, pts: new Map(), pinch: null, pan: null, swipe: null, lastTap: 0 };
  function zApply(animate) {
    const im = $('#zImg'); if (!im) return;
    im.classList.toggle('zanim', !!animate && !reduceMotion());
    im.style.transform = `translate3d(${Z.x}px,${Z.y}px,0) scale(${Z.s})`;
    $('#zStage').classList.toggle('zoomed', Z.s > 1.01);
  }
  // keep the photo from being dragged off-screen
  function zClamp() {
    const im = $('#zImg'), st = $('#zStage'); if (!im || !st) return;
    const W = st.clientWidth, H = st.clientHeight, iw = im.naturalWidth || W, ih = im.naturalHeight || H;
    const f = Math.min(W / iw, H / ih), fw = iw * f * Z.s, fh = ih * f * Z.s;
    const mx = Math.max(0, (fw - W) / 2), my = Math.max(0, (fh - H) / 2);
    Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
    if (Z.s <= 1.001) { Z.s = 1; Z.x = 0; Z.y = 0; }
  }
  // zoom to scale s1 keeping the point (px,py) — relative to the stage centre — under the finger/cursor
  function zZoomAt(s1, px, py, animate) {
    s1 = Math.max(1, Math.min(5, s1));
    const k = s1 / Z.s;
    Z.x = px - (px - Z.x) * k; Z.y = py - (py - Z.y) * k; Z.s = s1;
    zClamp(); zApply(animate);
  }
  const zCentre = (cx, cy) => { const r = $('#zStage').getBoundingClientRect(); return [cx - (r.left + r.width / 2), cy - (r.top + r.height / 2)]; };
  function zShow(i, dir) {
    const next = Math.max(0, Math.min(Z.imgs.length - 1, i));
    const im = $('#zImg');
    if (next === Z.i && im.getAttribute('src')) { Z.x = 0; zApply(true); return; }   // already on this photo: just settle back
    Z.i = next; Z.s = 1; Z.y = 0;
    im.classList.remove('in'); im.src = Z.imgs[Z.i]; im.alt = `${Z.alt} (zoomed)`;
    // the new photo comes in from the side you were heading towards, then settles in the centre
    Z.x = dir && !reduceMotion() ? dir * 60 : 0;
    zApply(false);
    if (Z.x) { void im.offsetWidth; Z.x = 0; zApply(true); }   // commit the start position, then settle to the centre
    $('#zPos').textContent = Z.imgs.length > 1 ? `${Z.i + 1} / ${Z.imgs.length}` : '';
    setEnds(zdlg, Z.i, Z.imgs.length);
    $('#zHint').classList.remove('gone');
  }
  // Drawn icons instead of ✕ ‹ › text glyphs: those render at different sizes and baselines per font, so they look off-centre
  const svg = d => `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const ICON_X = svg('M4.5 4.5l9 9M13.5 4.5l-9 9'), ICON_PREV = svg('M11 4L6 9l5 5'), ICON_NEXT = svg('M7 4l5 5-5 5');
  function openZoom(i) {
    if (!G || !G.imgs.length) return;
    Z.imgs = G.imgs; Z.alt = (G.alt || '').replace(/, photo .*$/, '');
    const many = Z.imgs.length > 1;
    zdlg.innerHTML = `
      <div class="zstage" id="zStage"><img id="zImg" class="zimg" referrerpolicy="no-referrer" decoding="async" draggable="false" alt="" onload="this.classList.add('in')"></div>
      <button type="button" class="zbtn zclose" data-act="zclose" aria-label="Close zoom">${ICON_X}</button>
      ${many ? `<button type="button" class="zbtn znav prev" data-act="zStep" data-id="-1" aria-label="Previous photo">${ICON_PREV}</button><button type="button" class="zbtn znav next" data-act="zStep" data-id="1" aria-label="Next photo">${ICON_NEXT}</button>` : ''}
      <div class="zbar"><span id="zPos" aria-live="polite"></span><span id="zHint" class="zhint">Double-tap or pinch to zoom</span></div>`;
    zdlg.showModal();
    zShow(i);
    if (!reduceMotion()) zdlg.animate([{ opacity: 0, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE });
    zBind();
  }
  function closeZoom() {
    if (!zdlg.open) return;
    const i = Z.i;
    const done = () => { zdlg.close(); zdlg.innerHTML = ''; goTo(i); };   // the gallery follows to the photo you were viewing
    if (reduceMotion()) return done();
    const a = zdlg.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.98)' }], { duration: 180, easing: EASE, fill: 'forwards' });
    Promise.race([a.finished.catch(() => {}), new Promise(r => setTimeout(r, 260))]).then(() => { done(); a.cancel(); });
  }
  function zBind() {
    const st = $('#zStage');
    st.addEventListener('pointerdown', e => {
      try { st.setPointerCapture(e.pointerId); } catch (err) {}
      Z.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      $('#zHint').classList.add('gone');
      if (Z.pts.size === 2) {                                   // pinch starts
        const [a, b] = [...Z.pts.values()];
        Z.pinch = { d0: Math.hypot(b.x - a.x, b.y - a.y), s0: Z.s, x0: Z.x, y0: Z.y, m: zCentre((a.x + b.x) / 2, (a.y + b.y) / 2) };
        Z.pan = Z.swipe = null;
      } else if (Z.pts.size === 1) {
        if (Z.s > 1.01) Z.pan = { x: e.clientX, y: e.clientY, x0: Z.x, y0: Z.y };
        else Z.swipe = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      }
    });
    st.addEventListener('pointermove', e => {
      if (!Z.pts.has(e.pointerId)) return;
      Z.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (Z.pinch && Z.pts.size === 2) {
        const [a, b] = [...Z.pts.values()], p = Z.pinch;
        const s1 = Math.max(1, Math.min(5, p.s0 * Math.hypot(b.x - a.x, b.y - a.y) / p.d0));
        const m = zCentre((a.x + b.x) / 2, (a.y + b.y) / 2), k = s1 / p.s0;
        Z.s = s1; Z.x = p.m[0] - (p.m[0] - p.x0) * k + (m[0] - p.m[0]); Z.y = p.m[1] - (p.m[1] - p.y0) * k + (m[1] - p.m[1]);
        zClamp(); zApply(false);
      } else if (Z.pan) {
        Z.x = Z.pan.x0 + (e.clientX - Z.pan.x); Z.y = Z.pan.y0 + (e.clientY - Z.pan.y);
        zClamp(); zApply(false);
      } else if (Z.swipe) {                                    // not zoomed: the photo follows a horizontal swipe
        Z.x = e.clientX - Z.swipe.x; zApply(false);
      }
    });
    const up = e => {
      if (!Z.pts.has(e.pointerId)) return;
      Z.pts.delete(e.pointerId);
      if (Z.pinch) { if (Z.pts.size < 2) { Z.pinch = null; zClamp(); zApply(true); } return; }
      if (Z.swipe) {
        const dx = e.clientX - Z.swipe.x, dy = e.clientY - Z.swipe.y, dt = e.timeStamp - Z.swipe.t;
        Z.swipe = null;
        const fast = Math.abs(dx) / Math.max(1, dt) > 0.5;
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
          const dir = dx < 0 ? 1 : -1, j = Z.i + dir;
          if ((Math.abs(dx) > 80 || fast) && j >= 0 && j < Z.imgs.length) return zShow(j, dir);
          Z.x = 0; return zApply(true);                       // not far enough: settle back
        }
        Z.x = 0; zApply(false);
      }
      Z.pan = null;
      if (e.type !== 'pointerup') return;
      // double-tap / double-click toggles zoom at that point
      const now = e.timeStamp;
      if (now - Z.lastTap < 300) {
        Z.lastTap = 0;
        const [px, py] = zCentre(e.clientX, e.clientY);
        if (Z.s > 1.01) { Z.s = 1; Z.x = 0; Z.y = 0; zApply(true); } else zZoomAt(2.5, px, py, true);
      } else Z.lastTap = now;
    };
    st.addEventListener('pointerup', up);
    st.addEventListener('pointercancel', up);
    st.addEventListener('wheel', e => {                      // mouse wheel / trackpad pinch
      e.preventDefault();
      const [px, py] = zCentre(e.clientX, e.clientY);
      zZoomAt(Z.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), px, py, false);
      $('#zHint').classList.add('gone');
    }, { passive: false });
  }
  zdlg.addEventListener('cancel', e => { e.preventDefault(); closeZoom(); });
  zdlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { zShow(Z.i + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { zShow(Z.i - 1); e.preventDefault(); }
    if (e.key === '+' || e.key === '=') zZoomAt(Z.s * 1.5, 0, 0, true);
    if (e.key === '-') zZoomAt(Z.s / 1.5, 0, 0, true);
  });

  // ---------- detail dialog: grows out of the card it came from, returns the same way ----------
  let dlgSource = null, dlgAnim = null, closing = false;
  // which input was used last: pointer (mouse/touch/pen) or keyboard
  let lastInputPointer = false;
  addEventListener('pointerdown', () => { lastInputPointer = true; }, true);
  addEventListener('keydown', () => { lastInputPointer = false; }, true);
  const EASE = 'cubic-bezier(.2,.9,.25,1)';   // close to a critically damped spring
  function fromCardTransform() {
    if (!dlgSource || !dlgSource.isConnected) return 'translate3d(0,12px,0) scale(.96)';
    const c = dlgSource.getBoundingClientRect(), d = dlg.getBoundingClientRect();
    const dx = (c.left + c.width / 2) - (d.left + d.width / 2), dy = (c.top + c.height / 2) - (d.top + d.height / 2);
    return `translate3d(${dx}px,${dy}px,0) scale(${Math.max(0.25, Math.min(1, c.width / d.width))})`;
  }
  const isSheet = () => matchMedia('(max-width: 720px)').matches;   // on phones the popup is a bottom sheet
  function animateDialog(opening, fromY) {
    if (dlgAnim) dlgAnim.cancel();
    const rm = reduceMotion();
    let frames;
    if (rm) frames = [{ opacity: 0 }, { opacity: 1 }];
    else if (isSheet()) {                                     // sheet: up from the bottom edge, and back down the same way
      const startY = fromY != null ? `${fromY}px` : '0px';
      frames = opening ? [{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }]
                       : [{ transform: 'translate3d(0,100%,0)' }, { transform: `translate3d(0,${startY},0)` }];
    } else frames = [{ opacity: 0, transform: fromCardTransform() }, { opacity: 1, transform: 'none' }];
    const opts = { duration: rm ? 160 : (opening ? 380 : 260), easing: rm ? 'linear' : EASE, direction: opening ? 'normal' : 'reverse', fill: 'both' };
    dlg.style.transform = '';
    dlgAnim = dlg.animate(frames, opts);
    let bd = null;
    try { bd = dlg.animate([{ opacity: 0 }, { opacity: 1 }], Object.assign({}, opts, { pseudoElement: '::backdrop', fill: 'none' })); } catch (e) {}
    if (opening) { const a = dlgAnim; a.finished.then(() => { if (dlgAnim === a) { a.cancel(); dlgAnim = null; } }).catch(() => {}); }
    else if (bd) bd.finished.then(() => bd.cancel()).catch(() => {});
    return dlgAnim;
  }
  // Sheet: drag the handle/header down to dismiss — follows the finger, throws with momentum, springs back if not far enough
  function bindSheetDrag() {
    const head = dlg.querySelector('.dlg-head'); if (!head) return;
    let d = null;
    head.addEventListener('pointerdown', e => {
      if (!isSheet() || e.target.closest('button') || closing) return;
      if (dlgAnim) { dlgAnim.cancel(); dlgAnim = null; }
      if (dlg._spring) { dlg._spring.stop(); dlg._spring = null; }
      d = { id: e.pointerId, y0: e.clientY, off0: dlg._off || 0, hist: [{ y: e.clientY, t: e.timeStamp }] };
      try { head.setPointerCapture(e.pointerId); } catch (err) {}
    });
    head.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id) return;
      let off = d.off0 + (e.clientY - d.y0);
      if (off < 0) off = -rubberband(-off, dlg.clientHeight);           // resist pulling up past the top
      dlg._off = off; dlg.style.transform = `translate3d(0,${off}px,0)`;
      d.hist.push({ y: e.clientY, t: e.timeStamp });
      while (d.hist.length > 2 && e.timeStamp - d.hist[0].t > 120) d.hist.shift();
    });
    const end = e => {
      if (!d || e.pointerId !== d.id) return;
      const h = d.hist; d = null;
      const b = h[h.length - 1];
      let a = h[0];
      for (let i = h.length - 1; i >= 0; i--) { a = h[i]; if (b.t - a.t >= 40) break; }
      const dt = b.t - a.t;
      const v = (e.timeStamp - b.t <= 120 && dt >= 15) ? (b.y - a.y) / (dt / 1000) : 0;
      const off = dlg._off || 0, H = dlg.clientHeight;
      if ((off > H * 0.35 && v >= -150) || off + project(v) > H * 0.35 || v > 900) return closeDetail(true, v);
      if (reduceMotion()) { dlg._off = 0; dlg.style.transform = ''; return; }
      dlg._spring = spring({ from: off, to: 0, velocity: v, damping: 1, response: 0.3,
        onUpdate: y => { dlg._off = y; dlg.style.transform = y ? `translate3d(0,${y}px,0)` : ''; }, onDone: () => { dlg._spring = null; } });
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }
  function closeDetail(fromDrag, velocity = 0) {
    if (!dlg.open || closing) return;
    closing = true;
    if (G && G.anim) G.anim.stop();
    if (dlg._spring) { dlg._spring.stop(); dlg._spring = null; }
    if (fromDrag && isSheet() && !reduceMotion()) {         // continue the throw from where the finger let go
      const H = dlg.clientHeight;
      dlg._spring = spring({ from: dlg._off || 0, to: H, velocity: Math.max(velocity, 600), damping: 1, response: 0.3,
        onUpdate: y => { dlg.style.transform = `translate3d(0,${y}px,0)`; },
        onDone: () => { dlg._spring = null; finishClose(); } });
      return;
    }
    const a = animateDialog(false, dlg._off || 0);
    const ms = (a.effect.getTiming().duration || 0) + 80;   // never leave the dialog stuck if the animation is delayed
    Promise.race([a.finished.catch(() => {}), new Promise(r => setTimeout(r, ms))]).then(finishClose);
  }
  function finishClose() {
    if (!closing) return;
    closing = false; dlg.close(); if (dlgAnim) { dlgAnim.cancel(); dlgAnim = null; }
    setReleaseParam(null);
    dlg._off = 0; dlg.style.transform = '';
    if (dlgSource && dlgSource.isConnected) dlgSource.focus({ preventScroll: true });   // put people back where they were
  }
  // Every release has its own link (as on Brickset): the open release is kept in the address as #r=<id>
  function setReleaseParam(id) {
    const p = new URLSearchParams(location.hash.slice(1));
    if (id) p.set('r', id); else p.delete('r');
    const h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }
  const releaseParam = () => new URLSearchParams(location.hash.slice(1)).get('r');
  const ICON_SHARE = '<svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 11.5V2.5M5.5 6 9 2.5 12.5 6M4 9.5v5.5h10V9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // "I have it" / "Want it" — a two-choice toggle; pressing the active one again clears it
  function ownControls(r) {
    const o = ownOf(r);
    return `<div class="own-row" role="group" aria-label="My collection">
      <button type="button" class="ownbtn have" data-act="own" data-id="have" aria-pressed="${o === 'have'}">${OWN_ICON.have}<span>${o === 'have' ? 'In my collection' : 'I have it'}</span></button>
      <button type="button" class="ownbtn want" data-act="own" data-id="want" aria-pressed="${o === 'want'}">${OWN_ICON.want}<span>${o === 'want' ? 'On my wishlist' : 'Want it'}</span></button>
    </div>`;
  }
  let openId = null;
  function toggleOwn(v) {
    const r = db.releases.find(x => x.id === openId); if (!r) return;
    setOwn(r.id, v);
    const row = dlg.querySelector('.own-row'); if (row) row.outerHTML = ownControls(r);
    // update this car's card in place (keeps the popup's way back to it), then the counts
    const c = document.querySelector(`.card[data-id="${CSS.escape(r.id)}"]`);
    if (c) { const old = c.querySelector('.obadge'); if (old) old.remove(); const b = ownBadge(r); if (b) c.querySelector('.thumb img, .thumb .noimg').insertAdjacentHTML('afterend', b); }
    renderStats(); renderControls();
    if (st.own || inList()) renderView();                                   // the list itself depends on the collection
    const btn = dlg.querySelector(`.ownbtn.${v}`); if (btn) btn.focus({ preventScroll: true });
  }
  // Share: the phone's share sheet where available, otherwise copy the link
  const siteBase = () => location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
  // the share page (with photo preview) if it has been built, otherwise a plain link to the release
  async function shareUrl(id) {
    const page = new URL(`r/${encodeURIComponent(id)}/`, siteBase()).href;
    try { const res = await fetch(page, { method: 'HEAD', cache: 'no-store' }); if (res.ok) return page; } catch (e) {}
    return `${siteBase()}#r=${encodeURIComponent(id)}`;
  }
  // worked out when the popup opens, so the tap on Share can open the share sheet straight away (iPhone requires that)
  const shareCache = {};
  const prepareShare = id => { if (!shareCache[id]) shareUrl(id).then(u => { shareCache[id] = u; }); };
  function shareRelease(id) {
    const r = db.releases.find(x => x.id === id); if (!r) return;
    shareLink(r.name, shareCache[id] || `${siteBase()}#r=${encodeURIComponent(id)}`);
  }
  function shareLink(title, url) {
    if (navigator.share) { navigator.share({ title, text: `${title} — Trends Hobby Wiki`, url }).catch(() => {}); return; }
    const done = ok => toast(ok ? 'Link copied' : "Couldn't copy the link");
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => done(true), () => done(false)); else done(false);
  }
  let toastT = 0;
  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = Object.assign(document.createElement('div'), { id: 'toast', className: 'toast' }); t.setAttribute('role', 'status'); (dlg.open ? dlg : document.body).appendChild(t); }
    else if (dlg.open && t.parentElement !== dlg) dlg.appendChild(t);
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800);
  }
  function openDetail(id, source) {
    const r = db.releases.find(x => x.id === id); if (!r) return;
    closing = false;
    dlgSource = source || null;
    const e = eventById(r.event);
    // other releases of the same casting (as hobbyDB's "variants"), newest first
    const others = r.casting ? sorted(db.releases.filter(x => x.casting === r.casting && x.id !== r.id)) : [];
    const versions = others.length ? `<section class="versions"><h3>Other versions of the ${esc(r.casting)} <small>${others.length}</small></h3>
      <div class="vrow">${others.map(x => `<button type="button" class="vcard" data-act="openRel" data-id="${esc(x.id)}">
        <span class="vimg">${x.image ? smallImg(x.image, '') : ''}${ownBadge(x)}</span>
        <span class="vname">${esc(x.name.replace(new RegExp('^' + (x.make || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+'), ''))}</span>
        <span class="vmeta">${esc([x.sku, x.type === 'Exclusive' ? 'Exclusive' : '', statusLabel(x.status)].filter(Boolean).join(' · '))}</span></button>`).join('')}</div></section>` : '';
    $('#dlgBody').innerHTML = `
      <div class="dlg-head"><span class="grabber" aria-hidden="true"></span>
        <div class="dlg-title">
          <p class="crumb">${r.sku ? `<code>${esc(r.sku)}</code> · ` : ''}${esc(r.make || '')}${r.casting ? ` › ${esc(r.casting)}` : ''}</p>
          <h2>${esc(r.name)}</h2>
        </div>
        <div class="dlg-tools">
          <button type="button" class="btn sm icon share" data-act="share" data-id="${esc(r.id)}" aria-label="Share this release" title="Share">${ICON_SHARE}</button>
          <button type="button" class="btn sm icon close" data-act="close" aria-label="Close">${ICON_X}</button>
        </div></div>
      <div class="dlg-main">
        <div>${gallery(r)}${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}</div>
        <div>${ownControls(r)}<dl class="kv">
          <dt>Product code</dt><dd class="sku">${esc(r.sku || '—')}</dd>
          ${r.packaging ? `<dt>Packaging</dt><dd>${esc(r.packaging)}</dd>` : ''}
          ${r.chase && !/^no$/i.test(r.chase) ? `<dt>Chase chance</dt><dd>${esc(r.chase)}</dd>` : ''}
          <dt>Type</dt><dd><span class="pill type ${esc(r.type)}">${esc(r.type)}</span></dd>
          <dt>Status</dt><dd><span class="pill st ${esc(r.status)}"><i></i>${esc(statusLabel(r.status))}</span></dd>
          <dt>Make / casting</dt><dd>${esc(r.make)}${r.casting ? ' · ' + esc(r.casting) : ''}</dd>
          ${r.po_date ? `<dt>PO date</dt><dd>${dateCell(r.po_date)}</dd>` : ''}
          <dt>Release date</dt><dd>${releaseCell(r)}${r.delayed && r.status !== 'released' ? ' <span class="delayed">Delayed</span>' : ''}</dd>
          ${r.type === 'Exclusive' ? `<dt>Event</dt><dd>${e ? `<b>${esc(e.name)}</b>${e.start ? '<br>' + esc(eventDates(e)) : ''}${e.location ? '<br>' + esc(e.location) : ''}` : '-'}</dd>
          <dt>Limited</dt><dd>${esc(r.limited || '—')}</dd>` : ''}
        </dl></div>
      </div>${versions}`;
    setReleaseParam(r.id);
    openId = r.id;
    prepareShare(r.id);
    dlg._off = 0; dlg.style.transform = '';
    const body = $('#dlgBody');
    body.removeAttribute('tabindex');                // so the dialog's own first focus goes to Close
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    // keyboard users land on Close (with its focus ring); mouse/touch users get the popup itself, so no ring flashes
    if (lastInputPointer) { body.tabIndex = -1; body.focus({ preventScroll: true }); }
    else { const c = dlg.querySelector('[data-act="close"]'); if (c) c.focus({ preventScroll: true }); }
    initGallery();
    bindSheetDrag();
    animateDialog(true);
  }

  // Problems found in releases.json are listed at the top of the page so typos are easy to spot
  function showProblems(list) {
    const box = $('#problems');
    if (!list.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = `<b>${list.length} problem${list.length > 1 ? 's' : ''} in data/releases.json</b><ul>${list.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`;
    list.forEach(p => console.warn('[releases.json]', p));
  }

  // ---------- interaction ----------
  // Filters: a dropdown panel under the button (on phones it opens inline under the search bar)
  let filtersAnim = null;
  function setFilters(open) {
    const c = $('#controls'), panel = $('#filters');
    $('#filtersBtn').setAttribute('aria-expanded', open);
    if (filtersAnim) { filtersAnim.cancel(); filtersAnim = null; }
    if (open || reduceMotion() || !c.classList.contains('open')) { c.classList.toggle('open', open); return; }
    // closing: fold back into the Filters button along the same path it opened on, then hide
    const a = filtersAnim = panel.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.97)' }], { duration: 160, easing: 'cubic-bezier(.4,0,1,1)' });
    Promise.race([a.finished.catch(() => {}), new Promise(r => setTimeout(r, 240))]).then(() => {
      if (filtersAnim !== a) return;                 // reopened meanwhile: leave it open
      c.classList.remove('open'); a.cancel(); filtersAnim = null;
    });
  }
  document.addEventListener('click', e => {           // a click anywhere outside the panel closes it
    if (!$('#controls').classList.contains('open') || narrow.matches || e.target.closest('#filters,#filtersBtn')) return;
    setFilters(false);
    // the closing click only closes, so it doesn't also open a car underneath (the search bar row still works)
    if (!e.target.closest('#controls')) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#controls').classList.contains('open') && !document.querySelector('dialog[open]')) { setFilters(false); $('#filtersBtn').focus(); }
  });

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-view],.card');
    if (!t) return;
    if (t.dataset.view) { e.preventDefault(); st.view = t.dataset.view; if (st.view !== 'releases') st.type = ''; if (st.view === 'collection') Object.assign(st, NO_FILTERS); renderAll(); if (t.classList.contains('brand')) window.scrollTo(0, 0); else toResults(); return; }
    if (!t.dataset.act && t.classList.contains('card')) return openDetail(t.dataset.id, t);
    const id = t.dataset.id;
    switch (t.dataset.act) {
      case 'close': closeDetail(); break;
      case 'filters': setFilters(!!filtersAnim || !$('#controls').classList.contains('open')); break;   // pressed mid-close: reopen
      case 'clear': clearFilters(); break;
      case 'stat': pickStat(id); toResults(); break;
      case 'unchip': st[id] = ''; if (id === 'q') $('#q').value = ''; renderAll(); break;
      case 'layout': setLayout(id); break;
      case 'theme': toggleTheme(); break;
      case 'openRel': openDetail(id, dlgSource); break;      // another version of the same casting, in the same popup
      case 'own': toggleOwn(id); break;
      case 'share': shareRelease(id); break;
      case 'shareList': shareList(id); break;
      case 'missing': showMissing(id); break;
      case 'addList': addList(); break;
      case 'undoAdd': undoAdd(); break;
      case 'top': window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); break;
      case 'gPick': goTo(+id); break;
      case 'gStep': if (G) goTo(G.index + (+id)); break;
      case 'zoom': if (G) openZoom(G.index); break;
      case 'zclose': closeZoom(); break;
      case 'zStep': zShow(Z.i + (+id), +id); break;
    }
  });
  // After switching tab or tapping a stat, make sure the results are on screen (on phones they sit below the hero)
  function toResults() {
    const c = $('#controls'), head = $('.top');
    const headH = getComputedStyle(head).position === 'sticky' ? head.offsetHeight : 0;
    const y = c.getBoundingClientRect().top + scrollY - headH - 8;
    const viewTop = $('#view').getBoundingClientRect().top;
    if (scrollY > y || viewTop > innerHeight * 0.75) window.scrollTo({ top: y, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }
  // ---------- light / dark switch ----------
  // Light by default; pressing the button switches to dark and remembers it.
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  function syncThemeBtn() {
    const next = isDark() ? 'light' : 'dark';
    const b = $('#themeBtn'); if (b) { b.setAttribute('aria-label', `Switch to ${next} theme`); b.title = `Switch to ${next} theme`; }
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = isDark() ? '#1b1c1f' : '#ffffff';
  }
  function toggleTheme() {
    const t = isDark() ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem('th-theme', t); } catch (e) {}
      syncThemeBtn();
    };
    // ease the brightness change with a short cross-fade instead of a hard flash, where the browser supports it
    if (document.startViewTransition && !reduceMotion()) {
      const vt = document.startViewTransition(apply);
      [vt.ready, vt.finished, vt.updateCallbackDone].forEach(p => p && p.catch(() => {}));   // a quick second press just skips the fade
    } else apply();
  }
  syncThemeBtn();
  // until someone picks a theme with the button, follow the device's light/dark setting, live
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    let saved = null; try { saved = localStorage.getItem('th-theme'); } catch (err) {}
    if (saved === 'light' || saved === 'dark') return;
    document.documentElement.dataset.theme = e.matches ? 'dark' : 'light';
    syncThemeBtn();
  });

  function setLayout(v) {
    layout = v === 'list' ? 'list' : 'grid';
    try { localStorage.setItem('th-layout', layout); } catch (e) {}
    renderControls(); renderView();
  }
  // "/" jumps to search from anywhere; Esc in the search box clears it
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('dialog[open]') && !e.target.closest('input,select,textarea,[contenteditable]')) {
      e.preventDefault(); $('#q').focus(); $('#q').select();
    }
  });
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.target.value = ''; st.q = ''; renderAll(); }
  });
  // back-to-top appears once you are well into the list
  const toTop = $('#toTop');
  let topRaf = 0;
  window.addEventListener('scroll', () => {
    if (topRaf) return;
    topRaf = requestAnimationFrame(() => { topRaf = 0; const on = scrollY > 900; toTop.classList.toggle('on', on); toTop.tabIndex = on ? 0 : -1; });
  }, { passive: true });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.card')) { e.preventDefault(); openDetail(e.target.dataset.id, e.target); }
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) closeDetail(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); closeDetail(); });   // Esc animates out the same way
  dlg.addEventListener('keydown', e => {
    if (!G) return;
    if (e.key === 'ArrowRight') { goTo(G.index + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { goTo(G.index - 1); e.preventDefault(); }
  });
  function clearFilters() { Object.assign(st, NO_FILTERS); renderAll(); }
  function pickStat(id) {
    if (id === 'all') { st.view = 'releases'; return clearFilters(); }
    if (id === 'exc') {
      const was = (st.view === 'exclusive' || st.type === 'Exclusive') && !st.event;
      Object.assign(st, { view: was ? 'releases' : 'exclusive', type: '', status: '', event: '' });
      return renderAll();
    }
    const target = id === 'po' ? 'preorder' : 'released';
    st.view = 'releases'; st.type = ''; st.event = '';   // the sentence counts the whole catalogue, so show exactly that set
    st.status = st.status === target ? '' : target;
    renderAll();
  }
  $('#clearBtn').onclick = clearFilters;
  // Search responds on the next frame, no artificial delay
  let qRaf = 0;
  $('#q').addEventListener('input', e => { cancelAnimationFrame(qRaf); qRaf = requestAnimationFrame(() => { st.q = e.target.value; renderView(); writeHash(); updateClear(); renderStats(); renderControls(); }); });
  [['#basis', 'basis'], ['#fYear', 'year'], ['#fMonth', 'month'], ['#fType', 'type'], ['#fStatus', 'status'], ['#fEvent', 'event'], ['#fMake', 'make'], ['#fCasting', 'casting'], ['#fOwn', 'own'], ['#sort', 'sort']]
    .forEach(([sel, k]) => $(sel).addEventListener('change', e => { st[k] = e.target.value; renderAll(); }));
  const DEFAULTS = Object.assign({}, st);
  window.addEventListener('hashchange', () => {
    const r = releaseParam();
    Object.assign(st, DEFAULTS); readHash(); renderAll();
    if (r) openDetail(r);
  });
  // "Jump to" a month or show
  $('#jump').addEventListener('change', e => {
    const g = e.target.value && document.getElementById(e.target.value);
    if (g) g.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    e.target.value = '';
  });

  // Mark the toolbar while it is pinned (sticky) so it can cover the gap above it
  (() => {
    const c = $('#controls'); if (!c) return;
    let raf = 0;
    const check = () => { raf = 0; const pinTop = parseFloat(getComputedStyle(c).top); c.classList.toggle('stuck', scrollY > 0 && !isNaN(pinTop) && getComputedStyle(c).position === 'sticky' && c.getBoundingClientRect().top <= pinTop + 0.5); };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(check); }, { passive: true });
    window.addEventListener('resize', check);
  })();
  const narrow = matchMedia('(max-width: 720px)');
  const setPlaceholder = () => { $('#q').placeholder = narrow.matches ? 'Search' : 'Search name, casting or code'; };
  setPlaceholder(); narrow.addEventListener('change', setPlaceholder);

  // ---------- installable app + offline (not when opened straight from disk) ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  // ---------- start ----------
  fetch(DATA_URL, { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(text => {
      let raw;
      try { raw = JSON.parse(text); }
      catch (err) { throw new Error('releases.json is not valid JSON: ' + err.message + ' (often a missing or extra comma)'); }
      const p = prepare(raw);
      db = p; showProblems(p.problems);
      const linked = releaseParam();            // a shared link to one release opens it straight away
      readHash(); renderAll();
      if (linked && db.releases.some(r => r.id === linked)) openDetail(linked);
    })
    .catch(err => {
      const fileMode = location.protocol === 'file:';
      $('#view').innerHTML = `<div class="empty"><b>Couldn't load ${DATA_URL}.</b><br>${esc(err.message)}${fileMode
        ? '<br><br>Browsers block reading data files when a page is opened straight from disk. Double-click <b>serve.bat</b> in the th_wiki folder, which opens the wiki at http://localhost:8000.'
        : ''}</div>`;
    });
})();
