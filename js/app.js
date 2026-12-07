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
  // Dates are shown as month/year only (e.g. March/2026); any day in the data is kept for sorting but not displayed.
  function fmtDate(d) {
    if (!d) return '';
    let m;
    if ((m = /^(\d{4})-(\d{2})(-\d{2})?$/.exec(d))) return `${MONTHS[+m[2] - 1]}/${m[1]}`;
    if ((m = /^(\d{4})-(Q[1-4])$/.exec(d))) return `${m[2]}/${m[1]}`;
    return d;
  }
  const sortKey = d => !d ? '' : /^\d{4}-Q(\d)/.test(d) ? d.slice(0, 4) + '-' + String((+d[6]) * 3).padStart(2, '0') : d;
  const periodKey = d => !d ? 'unknown' : /^\d{4}-Q[1-4]$/.test(d) ? d : /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : 'unknown';
  const periodLabel = k => k === 'unknown' ? 'Date unknown' : fmtDate(k);
  const dateCell = d => d ? esc(fmtDate(d)) : '-';
  // Release can be a date or, when only the occasion is known, a label such as "China Toy Expo 2026"
  const releaseCell = r => r.release_date ? dateCell(r.release_date) : (r.release_label ? esc(r.release_label) : '-');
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
      o.image = o.images[0] || '';
      const key = normCode(o.sku) || o.id;
      if (seen.has(key)) problems.push(`${where}: duplicate of "${seen.get(key)}" (same product code / id)`);
      else seen.set(key, r.name);
      return o;
    });
    return { updated: raw.updated || '', events, releases, problems };
  }

  // ---------- state ----------
  const st = { view: 'releases', q: '', basis: 'release', year: '', month: '', type: '', status: '', event: '', make: '', sort: 'desc' };
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const k of Object.keys(st)) if (p.has(k)) st[k] = p.get(k);
    if (!['releases', 'regular', 'exclusive'].includes(st.view)) st.view = 'releases';
  }
  function writeHash() {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(st)) if (v && !(k === 'view' && v === 'releases') && !(k === 'basis' && v === 'release') && !(k === 'sort' && v === 'desc')) p.set(k, v);
    const h = p.toString();
    history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  }

  // ---------- filtering + sorting ----------
  const dateOf = r => st.basis === 'po' ? r.po_date : r.release_date;
  function matches(r, ignoreType) {
    if (st.q) {
      const q = st.q.toLowerCase().trim(), qc = normCode(st.q);
      const hay = [r.name, r.casting, r.make, eventName(r.event), r.limited].join(' ').toLowerCase();
      const codeHit = qc.length >= 3 && (normCode(r.sku).includes(qc) || normCode(r.id).includes(qc));
      if (!codeHit && !q.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    const d = dateOf(r) || '';
    if (st.year && d.slice(0, 4) !== st.year) return false;
    if (st.month && !(/^\d{4}-\d{2}/.test(d) && d.slice(5, 7) === st.month)) return false;
    if (!ignoreType && st.type && r.type !== st.type) return false;
    if (st.status && r.status !== st.status) return false;
    if (st.event && r.event !== st.event) return false;
    if (st.make && r.make !== st.make) return false;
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
    $('#q').value = st.q; $('#basis').value = st.basis; $('#fType').value = st.type;
    $('#fStatus').value = st.status; $('#sort').value = st.sort;
    $('#fType').closest('label').classList.toggle('hidden', st.view !== 'releases');
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === st.view));
    const n = ['year', 'month', 'type', 'status', 'event', 'make'].filter(k => st[k]).length;
    $('#filtersBtn').textContent = n ? `Filters (${n})` : 'Filters';
  }

  function card(r) {
    const evTxt = r.event ? '★ ' + eventName(r.event) + (r.limited ? ' · ' + r.limited : '') : '';
    const img = r.image
      ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(r.image)}" alt="${esc(r.name)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'noimg',textContent:'Image unavailable'}))">`
      : `<div class="noimg">No image yet</div>`;
    return `<article class="card${r.type === 'Exclusive' ? ' exc' : ''}" data-id="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(r.name)}">
      <div class="thumb">${img}${r.images.length > 1 ? `<span class="pcount">📷 ${r.images.length}</span>` : ''}<div class="badges"><span class="badge ${esc(r.type)}">${esc(r.type)}</span><span class="badge ${esc(r.status)}">${esc(statusLabel(r.status))}</span></div></div>
      <div class="cbody">
        <h3 title="${esc(r.name)}">${esc(r.name)}</h3>
        <div class="sku">${[r.sku, r.make].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="evt" title="${esc(evTxt)}">${esc(evTxt) || '&nbsp;'}</div>
        <dl class="dates">${r.po_date ? `<dt>PO</dt><dd>${dateCell(r.po_date)}</dd>` : ''}<dt>Release</dt><dd>${releaseCell(r)}</dd></dl>
      </div></article>`;
  }

  function renderReleases(forceType) {
    const list = sorted(db.releases.filter(r => (!forceType || r.type === forceType) && matches(r, !!forceType)));
    if (!list.length) return `<div class="empty">No releases match these filters.</div>`;
    if (forceType === 'Exclusive' && !st.event) {
      const groups = groupBy(list, r => r.event || 'none', k => eventName(k) || 'No event recorded');
      groups.sort((a, b) => ((eventById(b.k) || {}).start || '').localeCompare((eventById(a.k) || {}).start || '') * (st.sort === 'asc' ? -1 : 1));
      return groups.map(g => {
        const e = eventById(g.k) || {};
        return `<section class="group"><h2>${esc(g.label)} <small>${[eventDates(e), e.location, g.items.length].filter(Boolean).map(esc).join(' · ')}</small></h2><div class="grid">${g.items.map(card).join('')}</div></section>`;
      }).join('');
    }
    const groups = orderGroups(groupBy(list, r => periodKey(groupDate(r)), periodLabel));
    return groups.map(g => `<section class="group"><h2>${esc(g.label)} <small>${g.items.length}</small></h2><div class="grid">${g.items.map(card).join('')}</div></section>`).join('');
  }

  function renderView() {
    $('#view').innerHTML = renderReleases(st.view === 'regular' ? 'Regular' : st.view === 'exclusive' ? 'Exclusive' : null);
  }
  function renderAll() {
    renderControls(); renderView(); writeHash();
    $('#snap').textContent = (db.updated ? 'Updated ' + (fmtDate(parseDate(db.updated)) || db.updated) + ' · ' : '') + db.releases.length + ' releases';
  }

  // ---------- detail dialog (read-only) ----------
  const dlg = $('#dlg');
  function gallery(r) {
    const imgs = r.images;
    if (!imgs.length) return '<div class="thumb"><div class="noimg">No image yet</div></div>';
    return `<div class="gallery">
      <div class="gmain"><img id="gMain" referrerpolicy="no-referrer" src="${esc(imgs[0])}" alt="${esc(r.name)}">
        ${imgs.length > 1 ? `<button class="gnav prev" data-act="gStep" data-id="-1" aria-label="Previous photo">‹</button><button class="gnav next" data-act="gStep" data-id="1" aria-label="Next photo">›</button><span class="gpos" id="gPos">1 / ${imgs.length}</span>` : ''}</div>
      ${imgs.length > 1 ? `<div class="gthumbs">${imgs.map((u, i) => `<img referrerpolicy="no-referrer" class="gthumb${i ? '' : ' on'}" data-act="gPick" data-id="${i}" src="${esc(u)}" alt="${esc(r.name)}, photo ${i + 1}">`).join('')}</div>` : ''}
    </div>`;
  }
  function gShow(i) {
    const th = [...document.querySelectorAll('.gthumb')]; if (!th.length) return;
    i = (i + th.length) % th.length;
    $('#gMain').src = th[i].src;
    th.forEach((t, j) => t.classList.toggle('on', j === i));
    $('#gPos').textContent = (i + 1) + ' / ' + th.length;
    th[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const gCur = () => Math.max(0, [...document.querySelectorAll('.gthumb')].findIndex(t => t.classList.contains('on')));
  function openDetail(id) {
    const r = db.releases.find(x => x.id === id); if (!r) return;
    const e = eventById(r.event);
    $('#dlgBody').innerHTML = `
      <div class="dlg-head"><h2>${esc(r.name)}</h2><button type="button" class="btn sm icon" data-act="close" aria-label="Close">✕</button></div>
      <div class="dlg-main">
        <div>${gallery(r)}${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}</div>
        <div><dl class="kv">
          <dt>Product code</dt><dd class="sku">${esc(r.sku || '—')}</dd>
          ${r.packaging ? `<dt>Packaging</dt><dd>${esc(r.packaging)}</dd>` : ''}
          ${r.chase ? `<dt>Chase chance</dt><dd>${esc(r.chase)}</dd>` : ''}
          <dt>Type</dt><dd><span class="badge ${esc(r.type)}">${esc(r.type)}</span></dd>
          <dt>Status</dt><dd>${esc(statusLabel(r.status))}</dd>
          <dt>Make / casting</dt><dd>${esc(r.make)}${r.casting ? ' · ' + esc(r.casting) : ''}</dd>
          ${r.po_date ? `<dt>PO date</dt><dd>${dateCell(r.po_date)}</dd>` : ''}
          <dt>Release date</dt><dd>${releaseCell(r)}${r.delayed && r.status !== 'released' ? ' <span class="delayed">Delayed</span>' : ''}</dd>
          ${r.type === 'Exclusive' ? `<dt>Event</dt><dd>${e ? `<b>${esc(e.name)}</b>${e.start ? '<br>' + esc(eventDates(e)) : ''}${e.location ? '<br>' + esc(e.location) : ''}` : '-'}</dd>
          <dt>Limited</dt><dd>${esc(r.limited || '—')}</dd>` : ''}
        </dl></div>
      </div>`;
    if (!dlg.open) dlg.showModal();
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
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-view],.card');
    if (!t) return;
    if (t.dataset.view) { e.preventDefault(); st.view = t.dataset.view; if (st.view !== 'releases') st.type = ''; renderAll(); window.scrollTo(0, 0); return; }
    if (!t.dataset.act && t.classList.contains('card')) return openDetail(t.dataset.id);
    const id = t.dataset.id;
    switch (t.dataset.act) {
      case 'close': dlg.close(); break;
      case 'filters': $('#controls').classList.toggle('open'); t.setAttribute('aria-expanded', $('#controls').classList.contains('open')); break;
      case 'gPick': gShow(+id); break;
      case 'gStep': gShow(gCur() + (+id)); break;
    }
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.card')) { e.preventDefault(); openDetail(e.target.dataset.id); }
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', e => {
    if (!$('#gMain')) return;
    if (e.key === 'ArrowRight') { gShow(gCur() + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { gShow(gCur() - 1); e.preventDefault(); }
  });
  $('#clearBtn').onclick = () => { Object.assign(st, { q: '', year: '', month: '', type: '', status: '', event: '', make: '' }); renderAll(); };
  let qt;
  $('#q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; renderView(); writeHash(); }, 120); });
  [['#basis', 'basis'], ['#fYear', 'year'], ['#fMonth', 'month'], ['#fType', 'type'], ['#fStatus', 'status'], ['#fEvent', 'event'], ['#fMake', 'make'], ['#sort', 'sort']]
    .forEach(([sel, k]) => $(sel).addEventListener('change', e => { st[k] = e.target.value; renderAll(); }));
  const DEFAULTS = Object.assign({}, st);
  window.addEventListener('hashchange', () => { Object.assign(st, DEFAULTS); readHash(); renderAll(); });

  // ---------- start ----------
  fetch(DATA_URL, { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(text => {
      let raw;
      try { raw = JSON.parse(text); }
      catch (err) { throw new Error('releases.json is not valid JSON: ' + err.message + ' (often a missing or extra comma)'); }
      const p = prepare(raw);
      db = p; showProblems(p.problems);
      readHash(); renderAll();
    })
    .catch(err => {
      const fileMode = location.protocol === 'file:';
      $('#view').innerHTML = `<div class="empty"><b>Couldn't load ${DATA_URL}.</b><br>${esc(err.message)}${fileMode
        ? '<br><br>Browsers block reading data files when a page is opened straight from disk. Double-click <b>serve.bat</b> in the th_wiki folder, which opens the wiki at http://localhost:8000.'
        : ''}</div>`;
    });
})();
