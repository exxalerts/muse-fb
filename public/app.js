// muse.fb front end: American Patriot News dashboard.
(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = null, view = 'dash', markItem = null;
const edits = {}, cidx = {}, sigs = {};
const TZ = 'America/Los_Angeles';
const ICON_R = '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.9-3.9M4 4v4h4M4 13a8 8 0 0 0 14.9 3.9M20 20v-4h-4"/></svg>';

// ---------- helpers ----------
function ago(ts) { if (!ts) return 'never'; const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); if (m < 1) return 'just now'; if (m < 60) return m + 'm ago'; const h = Math.round(m / 60); if (h < 48) return h + 'h ago'; return Math.round(h / 24) + 'd ago'; }
const fmtShort = ts => ts ? new Date(ts).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const fmtX = ts => { if (!ts) return ''; const d = new Date(ts); return d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }) + ' - ' + d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' }); };
const compact = n => { n = Number(n) || 0; if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return String(n); };
const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
const keyOf = it => it.url || it.id || it.key;
const postedOf = it => (S?.posted || []).find(p => p.key === keyOf(it));
const marksHtml = it => { const p = postedOf(it); return p ? `<span class="pmark">✓ ${p.markers.map(esc).join(' · ')}</span>` : ''; };
const img = u => !u ? '' : u.startsWith('data:') ? u : u;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms); }
async function call(method, url, data) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-Muse-Fb': '1' }, body: data ? JSON.stringify(data) : undefined });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Request failed (' + r.status + ')'); return d;
}
const findItem = (col, id) => (col === 'drafts' ? S.drafts : S[col] || []).find(x => x.id === id);

// ---------- top 3 + X cards ----------
function xCard(it, col) {
  const initial = esc((it.name || it.handle || '?').trim()[0] || '?');
  return `<div class="xcard">
    <div class="xhead"><span class="rank">${it.rank || ''}</span><span class="av">${it.avatar ? `<img src="${esc(it.avatar)}" alt="">` : initial}</span><span class="xname">${esc(it.name || it.handle)}</span><span class="xh">@${esc(it.handle)}</span></div>
    <div class="xtext">${esc(it.text)}</div>
    ${it.image && col === 'xposts' ? `<img class="media" src="${esc(it.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
    <div class="xtime">${fmtX(it.ts)}</div>
    <div class="xmeta"><span>👁 ${compact(it.views)}</span><span>♥ ${compact(it.likes)}</span>${marksHtml(it)}${it.url ? `<a class="open" href="${esc(it.url)}" target="_blank" rel="noopener">Open post ↗</a>` : ''}</div>
    <button class="start" data-act="start" data-col="${col}" data-id="${esc(it.id)}">Start Post</button>
  </div>`;
}
function renderTop3() {
  const sig = JSON.stringify([S.top3, S.updated.top3, S.status.top3, S.refreshing.includes('top3'), S.posted, Math.floor(Date.now() / 60000)]);
  if (sigs.top3 === sig) return; sigs.top3 = sig;
  const busy = S.refreshing.includes('top3');
  $('#top3').innerHTML = `<div class="phead"><h3>Top 3</h3><span class="meta">Updated ${ago(S.updated.top3)}${S.updated.top3 ? ' · ' + fmtShort(S.updated.top3) : ''}</span><button class="ico ${busy ? 'spin' : ''}" data-act="refresh" data-col="top3" title="Refresh Top 3">${ICON_R}</button></div>
    ${S.status.top3 && !S.top3.length ? `<div class="warn">Top 3 reads the sheet tab “X 4 Hours”: ${esc(S.status.top3)}</div>` : ''}
    <div class="grid3">${S.top3.map(it => xCard(it, 'top3')).join('') || (S.status.top3 ? '' : '<div class="empty">Loading…</div>')}</div>`;
}

// ---------- drafts ----------
function draftHtml(d) {
  const cap = edits[d.id] ?? d.caption ?? '', n = words(cap), dirty = edits[d.id] !== undefined && edits[d.id] !== d.caption;
  const range = n === 0 ? '' : n < 100 ? 'Too short (100–300)' : n > 300 ? 'Too long (100–300)' : 'In range';
  const pill = d.status === 'writing' ? '<span class="pill w">WRITING…</span>' : d.status === 'error' ? '<span class="pill e">ERROR</span>' : d.status === 'nokey' ? '<span class="pill e">NO AI KEY</span>' : '<span class="pill">DRAFT</span>';
  const i = Math.min(cidx[d.id] || 0, Math.max(0, d.media.length - 1)); cidx[d.id] = i;
  const p = postedOf({ url: d.url, id: d.id });
  const inSheet = S.sheet.some(r => r.draftId === d.id || (d.url && r.url === d.url));
  return `<article class="draft" data-id="${d.id}">
    <div class="dtop"><span>${esc(d.src)}</span>${pill}${marksHtml({ url: d.url, id: d.id })}<span class="ago">${ago(d.createdAt)}</span><button class="copy" data-act="copy" data-id="${d.id}">COPY</button></div>
    <div class="dtitle">${esc(d.title)}</div>
    <div class="lbl">Caption draft</div>
    <div class="wc ${range && range !== 'In range' ? 'bad' : ''}">${n} words<span>${range}</span></div>
    <textarea class="cap" data-id="${d.id}" placeholder="${d.status === 'writing' ? 'Writing the caption…' : 'Caption'}">${esc(cap)}</textarea>
    ${d.note ? `<div class="note ${d.status === 'error' || d.status === 'nokey' ? 'err' : ''}">${esc(d.note)}</div>` : ''}
    <div class="box2">
      <div class="lbl" style="margin-top:0">Add a source</div>
      <textarea class="srcin" data-id="${d.id}" placeholder="Paste a link to another article about this story, or paste the article text"></textarea>
      <button class="sm" data-act="add-source" data-id="${d.id}">ADD</button>
      <div class="lbl">Sources</div>
      <ul class="srcs">${d.sources.map((s, k) => `<li>${k === 0 ? 'Original' : 'Source ' + (k + 1)}: ${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a>` : 'pasted text'}</li>`).join('') || (d.url ? `<li>Original: <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.url)}</a></li>` : '<li>—</li>')}</ul>
    </div>
    <div class="carousel">
      <div class="cview">${d.media.length ? `<img src="${esc(img(d.media[i]))}" alt="" onerror="this.style.opacity=.2">${d.media.length > 1 ? `<button class="nav l" data-act="c-prev" data-id="${d.id}">‹</button><button class="nav r" data-act="c-next" data-id="${d.id}">›</button>` : ''}<button class="x" data-act="c-del" data-id="${d.id}" title="Remove this media">✕</button>` : '<div class="empty">No media</div>'}</div>
      <div class="ctools"><span class="muted">${d.media.length ? i + 1 : 0} of 20 media</span>
        <button class="btn" data-act="c-graphic" data-id="${d.id}">Make graphic</button>
        <label class="btn file">+ Photo<input type="file" accept="image/*" multiple hidden data-act="c-upload" data-id="${d.id}"></label>
        ${d.media.length > 1 && i > 0 ? `<button class="btn" data-act="c-front" data-id="${d.id}">Make first</button>` : ''}
        <button class="btn" data-act="regen" data-id="${d.id}" ${d.status === 'writing' ? 'disabled' : ''}>Rewrite caption</button>
      </div>
    </div>
    <div class="dact">
      <button class="ob save ${dirty ? 'dirty' : ''}" data-act="save" data-id="${d.id}" ${dirty ? '' : 'disabled'}>SAVE EDITS</button>
      <button class="ob posted ${p ? 'has' : ''}" data-act="mark" data-col="drafts" data-id="${d.id}">POSTED${p ? ' · ' + p.markers.join(' ') : ''}</button>
      <button class="ob" data-act="to-sheet" data-id="${d.id}">${inSheet ? 'IN SPREADSHEET ✓' : 'SPREADSHEET'}</button>
      <button class="ob del" data-act="del-draft" data-id="${d.id}">DELETE</button>
    </div>
  </article>`;
}
function renderDrafts() {
  const sig = JSON.stringify([S.drafts, S.posted, S.sheet.map(r => r.draftId + r.url), Math.floor(Date.now() / 60000)]);
  if (sigs.drafts === sig) return; sigs.drafts = sig;
  const a = document.activeElement, keep = a && a.closest && a.closest('#drafts') ? { id: a.dataset.id, cls: a.className, s: a.selectionStart, e: a.selectionEnd, top: a.scrollTop, val: a.classList.contains('srcin') ? a.value : null } : null;
  const srcVals = Object.fromEntries($$('.srcin').map(t => [t.dataset.id, t.value]));
  const capTops = Object.fromEntries($$('.cap').map(t => [t.dataset.id, t.scrollTop]));
  $('#drafts').innerHTML = S.drafts.map(draftHtml).join('') || '<div class="panel empty">No drafts yet. Press <b>Start Post</b> on any card.</div>';
  $$('.srcin').forEach(t => { if (srcVals[t.dataset.id]) t.value = srcVals[t.dataset.id]; });
  $$('.cap').forEach(t => { if (capTops[t.dataset.id]) t.scrollTop = capTops[t.dataset.id]; });
  if (keep) { const el = $(`#drafts [data-id="${keep.id}"].${keep.cls.split(' ')[0]}`); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch { } el.scrollTop = keep.top; } }
}

// ---------- columns ----------
function newsCard(it, col) {
  return `<div class="ncard">
    ${col === 'links' ? `<button class="rm" data-act="del-link" data-id="${it.id}" title="Remove">✕</button>` : ''}
    ${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" data-thumb="${esc(it.thumb && it.thumb !== it.image ? it.thumb : '')}" onerror="if(this.dataset.thumb){this.src=this.dataset.thumb;this.dataset.thumb=''}else if('${col}'==='links'){this.style.display='none'}else{this.closest('.ncard').remove()}">` : col === 'links' ? '<div class="noimg">No preview image</div>' : ''}
    <div class="b">
      <div class="t"><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a></div>
      ${it.summary ? `<div class="s">${esc(it.summary)}</div>` : ''}
      ${col === 'links' ? `<div class="m">${esc(it.src)} · Added ${ago(it.addedAt)}</div>${it.by ? `<div class="m">Posted by <b>${esc(it.by)}</b></div>` : ''}` : `<div class="m">${esc(it.src)} · ${ago(it.ts)} · ${fmtShort(it.ts)}</div>`}
      ${marksHtml(it)}
      <button class="start" data-act="start" data-col="${col}" data-id="${esc(it.id)}">Start Post</button>
    </div></div>`;
}
const COLS = { heroes: 'Heroes', villains: 'Villains', xposts: 'X Posts', links: 'Links' };
function renderCol(col) {
  const items = S[col] || [], busy = S.refreshing.includes(col);
  const sig = JSON.stringify([items, S.updated[col], S.status[col], busy, S.posted, S.quiet, Math.floor(Date.now() / 60000)]);
  if (sigs[col] === sig) return; sigs[col] = sig;
  const el = $('#col-' + col), list = el.querySelector('.clist'), top = list ? list.scrollTop : 0;
  let sub;
  if (col === 'links') sub = 'Cards from your Link inputs. Each one is deleted 24 hours after it was added — or tap the x on a card to remove it.';
  else sub = `Updated ${ago(S.updated[col])}${S.updated[col] ? ' · ' + fmtShort(S.updated[col]) : ''} · ${items.length} ${col === 'xposts' ? 'posts' : 'stories'}${(col === 'heroes' || col === 'villains') && S.quiet ? ' · quiet hours (6 PM–8 AM PT)' : ''}`;
  const warn = S.status[col] && !items.length ? `<div class="warn">${col === 'xposts' ? 'X Posts reads the sheet tab “X 36 Hours”: ' : ''}${esc(S.status[col])}</div>` : '';
  el.innerHTML = `<div class="chead"><h3>${COLS[col]}</h3>${col !== 'links' ? `<button class="ico ${busy ? 'spin' : ''}" data-act="refresh" data-col="${col}" title="Refresh">${ICON_R}</button>` : `<button class="ico" data-act="link-open" title="Add a link">+</button>`}</div>
    <div class="csub">${sub}</div>${warn}
    <div class="clist">${items.map(it => col === 'xposts' ? xCard(it, col) : newsCard(it, col)).join('') || `<div class="empty">${busy ? 'Loading…' : col === 'links' ? 'No links yet. Press Link to add one.' : 'Nothing yet.'}</div>`}</div>`;
  el.querySelector('.clist').scrollTop = top;
}

// ---------- posted + spreadsheet views ----------
function renderPostedMenu() {
  const m = $('#postedMenu');
  m.innerHTML = (S.posted.slice(0, 12).map(p => `<div class="dd-item">${p.image ? `<img src="${esc(p.image)}" alt="" onerror="this.remove()">` : ''}<div><div class="t">${esc(p.title || p.url)}</div><div class="muted tiny">✓ ${p.markers.join(' · ')} · ${ago(p.at)}</div></div></div>`).join('') || '<div class="empty">Nothing marked posted yet.</div>') + `<a class="dd-foot" data-act="tab-posted">Open Posted tab</a>`;
}
function renderPosted() {
  $('#postedView').innerHTML = `<div class="vhead"><button class="btn" data-act="home">← Dashboard</button><h2>Posted (${S.posted.length})</h2></div>
    <div class="pgrid">${S.posted.map(p => `<div class="ncard">${p.image ? `<img src="${esc(p.image)}" alt="" onerror="this.style.display='none'">` : ''}<div class="b">
      <div class="t">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title || p.url)}</a>` : esc(p.title)}</div>
      <div class="m">${esc(p.src)} · Posted ${ago(p.at)} · ${fmtShort(p.at)}</div><span class="pmark">✓ ${p.markers.map(esc).join(' · ')}</span>
      <div class="row"><button class="btn" data-act="mark-posted" data-id="${p.id}">Edit marks</button><button class="btn" data-act="unpost" data-id="${p.id}">Unpost</button></div></div></div>`).join('') || '<div class="empty">Nothing marked posted yet.</div>'}</div>`;
}
function renderSheet() {
  $('#sheetView').innerHTML = `<div class="vhead"><button class="btn" data-act="home">← Dashboard</button><h2>Spreadsheet (${S.sheet.length})</h2><span style="margin-left:auto" class="row"><button class="btn" data-act="sheet-csv">Download CSV</button></span></div>
    <table class="sheet"><thead><tr><th>Added</th><th>Source</th><th>Headline</th><th>Caption</th><th>Words</th><th>Posted</th><th></th></tr></thead><tbody>
    ${S.sheet.map(r => { const p = postedOf({ url: r.url, id: r.draftId }); return `<tr><td>${fmtShort(r.at)}</td><td>${esc(r.src)}</td><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title || r.url)}</a>` : esc(r.title)}</td><td class="cap2"><div>${esc(r.caption)}</div></td><td>${r.words || words(r.caption)}</td><td>${p ? '✓ ' + p.markers.join(' ') : ''}</td><td><button class="btn" data-act="sheet-copy" data-id="${r.id}">Copy</button> <button class="btn" data-act="sheet-del" data-id="${r.id}">✕</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="empty">Nothing in the spreadsheet yet. Use SPREADSHEET on a draft.</td></tr>'}
    </tbody></table>`;
}
function setView(v) { view = v; $('#dash').hidden = v !== 'dash'; $('#postedView').hidden = v !== 'posted'; $('#sheetView').hidden = v !== 'sheet'; $('#postedMenu').hidden = true; window.scrollTo(0, 0); render(); }

function render() {
  if (!S) return;
  document.documentElement.dataset.theme = S.settings.theme; try { localStorage.setItem('musefb-theme', S.settings.theme); } catch { }
  $('#postedBtn').textContent = `Posted (${S.posted.length})`; $('#sheetBtn').textContent = `Spreadsheet (${S.sheet.length})`;
  $('#sheetBtn').classList.toggle('on', view === 'sheet');
  if (!$('#postedMenu').hidden) renderPostedMenu();
  if (view === 'dash') { renderTop3(); renderDrafts(); Object.keys(COLS).forEach(renderCol); }
  if (view === 'posted') renderPosted();
  if (view === 'sheet') renderSheet();
}
async function load() {
  try { S = await call('GET', '/api/state'); await backup(); render(); } catch (e) { console.warn(e); }
  const busy = S && (S.refreshing.length || S.drafts.some(d => d.status === 'writing'));
  clearTimeout(load.t); load.t = setTimeout(load, busy ? 3000 : 20000);
}
// When the server has no Key Value, it keeps data on its own disk, which a free-plan restart wipes.
// This browser keeps a copy and puts it back if the server comes back empty.
let restored = false;
async function backup() {
  if (S.keys.store !== 'file') return;
  const K = ['drafts', 'posted', 'sheet', 'links'], empty = K.every(k => !S[k].length);
  let saved = null; try { saved = JSON.parse(localStorage.getItem('musefb-backup') || 'null'); } catch { }
  if (empty && saved && !restored && K.some(k => saved[k]?.length)) { restored = true; S = await call('POST', '/api/restore', saved); if (S.restored) toast('Restored your drafts, Posted, Spreadsheet and Links from this browser'); return; }
  const strip = d => ({ ...d, media: (d.media || []).filter(m => !m.startsWith('data:')) });
  const links = S.links.filter(l => Date.now() - l.addedAt < 864e5);
  try { localStorage.setItem('musefb-backup', JSON.stringify({ drafts: S.drafts.map(strip), posted: S.posted, sheet: S.sheet, links, settings: S.settings, at: Date.now() })); } catch { }
}
window.MuseFB = { get state() { return S; }, reload: load, call, toast };

// ---------- media helpers ----------
function fileToDataUrl(file, max = 1350) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.86)); }; im.onerror = rej; im.src = r.result; }; r.onerror = rej; r.readAsDataURL(file); });
}
window.MuseFB.fileToDataUrl = fileToDataUrl;
function copyText(t) { navigator.clipboard.writeText(t).then(() => toast('Copied'), () => { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); toast('Copied'); }); }
const openModal = id => { $$('.modal').forEach(m => (m.hidden = true)); $('#' + id).hidden = false; const f = $('#' + id + ' input, #' + id + ' textarea'); if (f) setTimeout(() => f.focus(), 30); };
const closeModals = () => $$('.modal').forEach(m => (m.hidden = true));

// ---------- events ----------
document.addEventListener('input', e => {
  const t = e.target;
  if (t.classList.contains('cap')) { edits[t.dataset.id] = t.value; const card = t.closest('.draft'), n = words(t.value); const range = n < 100 ? 'Too short (100–300)' : n > 300 ? 'Too long (100–300)' : 'In range'; const wc = card.querySelector('.wc'); wc.innerHTML = `${n} words<span>${range}</span>`; wc.classList.toggle('bad', range !== 'In range'); const sv = card.querySelector('.save'); const d = S.drafts.find(x => x.id === t.dataset.id); const dirty = t.value !== (d?.caption || ''); sv.disabled = !dirty; sv.classList.toggle('dirty', dirty); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.act === 'c-upload') { try { const add = []; for (const f of t.files) add.push(await fileToDataUrl(f)); await call('POST', `/api/drafts/${t.dataset.id}/media`, { add }); toast('Photo added'); load(); } catch (err) { toast(err.message); } }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModals(); $('#postedMenu').hidden = true; } if (e.key === 'Enter' && e.target.id === 'linkUrl') act('link-add', e.target); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!e.target.closest('.dd')) $('#postedMenu').hidden = true;
  if (e.target.classList.contains('modal')) closeModals();
  if (!b || b.tagName === 'INPUT') return;
  act(b.dataset.act, b).catch(err => toast(err.message, 4000));
});
async function act(a, b) {
  const id = b.dataset.id, col = b.dataset.col;
  switch (a) {
    case 'home': return setView('dash');
    case 'tab-posted': return setView('posted');
    case 'tab-sheet': return setView(view === 'sheet' ? 'dash' : 'sheet');
    case 'posted-menu': { const m = $('#postedMenu'); m.hidden = !m.hidden; if (!m.hidden) renderPostedMenu(); return; }
    case 'theme': { const theme = S.settings.theme === 'dark' ? 'light' : 'dark'; S.settings.theme = theme; render(); await call('POST', '/api/settings', { theme }); return; }
    case 'refresh-all': case 'refresh': {
      const c = a === 'refresh' ? col : 'all'; S.refreshing = c === 'all' ? ['heroes', 'villains', 'xposts', 'top3'] : [...S.refreshing, c]; sigs.top3 = sigs[c] = null; Object.keys(sigs).forEach(k => (sigs[k] = null)); render();
      toast(c === 'all' ? 'Refreshing everything…' : 'Refreshing…'); S = await call('POST', '/api/refresh', { col: c }); Object.keys(sigs).forEach(k => (sigs[k] = null)); render(); return;
    }
    case 'start': {
      const it = findItem(col, id); if (!it) return; b.disabled = true; b.textContent = 'Starting…';
      const item = col === 'top3' || col === 'xposts' ? { ...it, kind: 'x', title: it.text.split('\n')[0].replace(/^🚨\s*/, '').slice(0, 160) } : { ...it, kind: col === 'links' ? 'link' : 'news' };
      const d = await call('POST', '/api/drafts', { item }); await load(); toast('Draft started'); const el = $(`.draft[data-id="${d.id}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return;
    }
    case 'copy': { const d = findItem('drafts', id), cap = edits[id] ?? d.caption ?? ''; copyText(cap.trim()); return; }
    case 'save': { await call('POST', '/api/drafts/' + id, { caption: edits[id] ?? '' }); delete edits[id]; toast('Saved'); return load(); }
    case 'regen': { if (edits[id] !== undefined && !confirm('Rewrite the caption? Unsaved edits will be replaced.')) return; delete edits[id]; await call('POST', `/api/drafts/${id}/regen`); return load(); }
    case 'add-source': { const t = $(`.srcin[data-id="${id}"]`); const v = t.value.trim(); if (!v) return toast('Paste a link or the article text first'); b.disabled = true; b.textContent = 'ADDING…'; try { await call('POST', `/api/drafts/${id}/source`, { input: v }); t.value = ''; delete edits[id]; toast('Source added — rewriting the caption'); } finally { b.disabled = false; b.textContent = 'ADD'; } return load(); }
    case 'del-draft': { if (!confirm('Delete this draft?')) return; await call('DELETE', '/api/drafts/' + id); delete edits[id]; return load(); }
    case 'c-prev': case 'c-next': { const d = findItem('drafts', id), n = d.media.length; cidx[id] = ((cidx[id] || 0) + (a === 'c-next' ? 1 : -1) + n) % n; sigs.drafts = null; return renderDrafts(); }
    case 'c-del': { await call('POST', `/api/drafts/${id}/media`, { remove: cidx[id] || 0 }); return load(); }
    case 'c-front': { await call('POST', `/api/drafts/${id}/media`, { front: cidx[id] || 0 }); cidx[id] = 0; return load(); }
    case 'c-graphic': { const d = findItem('drafts', id); const cap = edits[id] ?? d.caption ?? ''; return window.Graphic.open({ draftId: id, headline: (cap.split('\n')[0] || d.title).trim() || d.title, photos: d.media }); }
    case 'graphic-open': { const pics = [...S.drafts.flatMap(d => d.media), ...S.heroes.map(i => i.image), ...S.villains.map(i => i.image), ...S.links.map(i => i.image), ...S.xposts.map(i => i.image)].filter(Boolean); return window.Graphic.open({ headline: '', photos: [...new Set(pics)].slice(0, 40) }); }
    case 'mark': case 'mark-posted': {
      if (a === 'mark-posted') { const p = S.posted.find(x => x.id === id); markItem = { title: p.title, url: p.url, id: p.key, image: p.image, src: p.src }; }
      else { const d = findItem('drafts', id); markItem = { title: d.title, url: d.url, id: d.id, image: d.media.find(m => !m.startsWith('data:')) || '', src: d.src, caption: edits[id] ?? d.caption }; }
      const cur = postedOf(markItem)?.markers || [];
      $('#markBox').innerHTML = ['APN', 'TP', 'CK'].map(k => `<label><input type="checkbox" value="${k}" ${cur.includes(k) ? 'checked' : ''}>${k}</label>`).join('');
      return openModal('markModal');
    }
    case 'marks-save': { const markers = $$('#markBox input:checked').map(i => i.value); await call('POST', '/api/posted', { item: markItem, markers }); closeModals(); toast(markers.length ? 'Marked posted: ' + markers.join(', ') : 'Unmarked'); return load(); }
    case 'unpost': { await call('DELETE', '/api/posted/' + id); toast('Unposted'); return load(); }
    case 'to-sheet': { await call('POST', '/api/sheet', { draftId: id }); toast('Added to Spreadsheet'); return load(); }
    case 'sheet-del': { await call('DELETE', '/api/sheet/' + id); return load(); }
    case 'sheet-copy': { const r = S.sheet.find(x => x.id === id); return copyText(r.caption || r.title); }
    case 'sheet-csv': { const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'; const rows = [['Added', 'Source', 'Headline', 'Link', 'Caption', 'Words', 'Posted'], ...S.sheet.map(r => [fmtShort(r.at), r.src, r.title, r.url, r.caption, r.words, (postedOf({ url: r.url, id: r.draftId })?.markers || []).join(' ')])]; const blob = new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }); const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = 'american-patriot-news-spreadsheet.csv'; l.click(); return; }
    case 'link-open': { try { $('#linkBy').value = localStorage.getItem('musefb-by') || ''; } catch { } $('#linkUrl').value = ''; return openModal('linkModal'); }
    case 'link-add': { const url = $('#linkUrl').value.trim(), by = $('#linkBy').value.trim(); try { localStorage.setItem('musefb-by', by); } catch { } toast('Adding link…'); await call('POST', '/api/links', { url, by }); closeModals(); toast('Link added'); return load(); }
    case 'del-link': { await call('DELETE', '/api/links/' + id); return load(); }
    case 'nolink-open': { $('#nolinkText').value = ''; $('#nolinkTitle').value = ''; return openModal('nolinkModal'); }
    case 'nolink-add': { const d = await call('POST', '/api/nolink', { text: $('#nolinkText').value, title: $('#nolinkTitle').value.trim() }); closeModals(); setView('dash'); await load(); const el = $(`.draft[data-id="${d.id}"]`); if (el) el.scrollIntoView({ behavior: 'smooth' }); return; }
    case 'modal-close': return closeModals();
    default: if (a.startsWith('g-') && window.Graphic) return window.Graphic.act(a, b);
  }
}
load();
})();
