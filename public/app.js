// muse.fb front end: American Patriot News dashboard (per Cosmo's spec).
(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = null, view = 'dash', acctFor = null;
const edits = {}, cidx = {}, sigs = {}, srcErr = {}, autoTried = new Set();
const TZ = 'America/Los_Angeles';
const ICON_R = '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.9-3.9M4 4v4h4M4 13a8 8 0 0 0 14.9 3.9M20 20v-4h-4"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function ago(ts) { if (!ts) return 'never'; const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); if (m < 1) return 'just now'; if (m < 60) return m + 'm ago'; const h = Math.round(m / 60); if (h < 48) return h + 'h ago'; return Math.round(h / 24) + 'd ago'; }
const fmtShort = ts => ts ? new Date(ts).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const compact = n => { n = Number(n) || 0; if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return String(n); };
const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
const range = n => n < 100 ? 'Under target' : n > 300 ? 'Over target' : 'In range';
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms); }
async function call(method, url, data) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-Muse-Fb': '1' }, body: data ? JSON.stringify(data) : undefined });
  const d = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(d.error || 'Request failed (' + r.status + ')'); e.status = r.status; throw e; } return d;
}
const keyOf = it => it.url || it.id || '';
const accountsFor = key => key ? [...new Set(S.posted.filter(p => p.key === key && p.account).sort((a, b) => a.postedAt - b.postedAt).map(p => p.account))] : [];
const markers = accts => accts.length ? `<span class="mks">${accts.map(a => `<span class="mk ${a}">${CHECK}${a}</span>`).join('')}</span>` : '';
const markFor = it => markers(accountsFor(keyOf(it)));
const allDrafts = () => [...S.drafts, ...S.posted, ...S.sheet];
const findAny = id => allDrafts().find(d => d.id === id);

// ---------- Top 3 / X cards ----------
function xCard(it, col) {
  const acct = (it.handle || it.name || '').replace(/^@/, '');
  return `<div class="xcard">
    <div class="xhead"><span class="rank">${it.rank || ''}</span><span class="av">${esc((acct[0] || '?').toUpperCase())}</span><span class="xh">@${esc(acct)}</span></div>
    <div class="xtext">${it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.text)}</a>` : esc(it.text)}</div>
    <div class="xbot">
      <div class="xtime">${esc(it.dateText || '')}</div>
      <div class="xmeta"><span>👁 ${compact(it.views)}</span><span>♥ ${compact(it.likes)}</span>${markFor(it)}${it.url ? `<a class="open" href="${esc(it.url)}" target="_blank" rel="noopener">Open post ↗</a>` : ''}</div>
      <button class="start" data-act="start" data-col="${col}" data-id="${esc(it.id)}">Start Post</button>
    </div></div>`;
}
function statusLine(col, n, noun) {
  if (S.refreshing.includes(col)) return 'Searching now…';
  if (S.status[col]) return 'Last search failed: ' + esc(S.status[col]);
  return `Updated ${ago(S.updated[col])}${S.updated[col] ? ' · ' + fmtShort(S.updated[col]) : ''} · ${n} ${noun}`;
}
function renderTop3() {
  const sig = JSON.stringify([S.top3, S.updated.top3, S.status.top3, S.refreshing.includes('top3'), S.posted.map(p => p.key + p.account), Math.floor(Date.now() / 60000)]);
  if (sigs.top3 === sig) return; sigs.top3 = sig;
  $('#top3').innerHTML = `<div class="phead"><h3>Top 3</h3><span class="meta">${statusLine('top3', S.top3.length, 'posts')}</span><button class="ico ${S.refreshing.includes('top3') ? 'spin' : ''}" data-act="refresh" data-col="top3" title="Refresh">${ICON_R}</button></div>
    <div class="grid3">${S.top3.map(it => xCard(it, 'top3')).join('') || '<div class="empty">No posts yet.</div>'}</div>`;
}

// ---------- drafts ----------
// While the write-up is being generated (writing, or waiting for Muse with no caption yet), the caption box shows green skeleton bubbles.
const generating = d => (d.status === 'writing' || d.status === 'muse') && !d.caption && edits[d.id] === undefined;
const BUBBLE_W = [94, 88, 97, 72, 91, 83, 60];
const skeleton = d => `<div class="cap capgen" data-act="cap-manual" data-id="${d.id}" title="Writing it yourself? Click to type the caption" aria-busy="true" aria-label="Generating write-up">${BUBBLE_W.map((w, k) => `<i style="width:${w}%;animation-delay:${k * 0.12}s"></i>`).join('')}<span class="genhint">Generating write-up...</span></div>`;
function draftHtml(d) {
  const cap = edits[d.id] ?? d.caption ?? '', n = words(cap), dirty = edits[d.id] !== undefined && edits[d.id] !== d.caption;
  const writing = d.status === 'writing';
  const i = Math.min(cidx[d.id] || 0, Math.max(0, d.media.length - 1)); cidx[d.id] = i;
  const m = d.media[i] || '';
  return `<article class="draft" data-id="${d.id}">
    <div class="dhead"><span class="pill">DRAFT</span><span class="muted tiny">${ago(d.createdAt)}</span>${markFor({ url: d.key })}<button class="copy" data-act="copy" data-id="${d.id}">Copy</button></div>
    <div class="dtitle">${esc(d.title)}</div>
    <div class="wc ${n && range(n) !== 'In range' ? 'bad' : ''}">${n} words<span>${n ? range(n) : ''}</span></div>
    ${generating(d) ? skeleton(d) : `<textarea class="cap" data-id="${d.id}">${esc(cap)}</textarea>`}
    ${d.status === 'muse' ? '<div class="note muse">Waiting for Muse</div>' : d.note && !writing ? `<div class="note err">${esc(d.note)}</div>` : ''}
    <div class="box2">
      <div class="lbl" style="margin-top:0">Add a source</div>
      <textarea class="srcin" data-id="${d.id}" placeholder="Paste a link to another article about this story, or paste the article text"></textarea>
      <button class="sm" data-act="add-source" data-id="${d.id}">ADD</button>
      ${srcErr[d.id] ? `<div class="srcerr">${esc(srcErr[d.id])}</div>` : ''}
    </div>
    <div class="carousel">
      ${d.graphic ? `<div class="gthumb" data-act="open-graphic" data-id="${d.id}"><img src="${d.graphic}" alt=""><button class="x" data-act="del-graphic" data-id="${d.id}" title="Remove graphic">✕</button></div>` : ''}
      ${d.media.length ? `<div class="cview">${/^data:video/.test(m) ? `<video src="${m}" muted></video>` : `<img src="${esc(m)}" alt="" onerror="this.style.opacity=.2">`}${d.media.length > 1 ? `<button class="nav l" data-act="c-prev" data-id="${d.id}">‹</button><button class="nav r" data-act="c-next" data-id="${d.id}">›</button>` : ''}<button class="x" data-act="c-del" data-id="${d.id}" title="Remove">✕</button></div>
      <span class="muted tiny">${i + 1} of ${d.media.length} media</span>` : ''}
    </div>
    <div class="dact">
      <button class="ob save ${dirty ? 'dirty' : ''}" data-act="save" data-id="${d.id}" ${dirty ? '' : 'disabled'}>Save Edits</button>
      <button class="ob posted" data-act="posted" data-id="${d.id}">Posted</button>
      <button class="ob sheetb" data-act="to-sheet" data-id="${d.id}">Spreadsheet</button>
      <button class="ob del" data-act="del-draft" data-id="${d.id}">Delete</button>
    </div>
    <div class="lbl">Sources</div>
    <ul class="srcs">${d.sources.map((s, k) => `<li>${k === 0 ? 'Original' : 'Source ' + (k + 1)}: ${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a>` : 'pasted text'}</li>`).join('') || '<li>None yet</li>'}</ul>
  </article>`;
}
function renderDrafts() {
  const sig = JSON.stringify([S.drafts.map(d => [d.id, d.updatedAt, d.status, d.caption, d.media.length, (d.graphic || "").length, d.sources.length, d.title, d.note]), S.posted.map(p => p.key + p.account), srcErr, Math.floor(Date.now() / 60000)]);
  if (sigs.drafts === sig) return; sigs.drafts = sig;
  const a = document.activeElement, keep = a && a.closest && a.closest('#drafts') && a.dataset.id ? { id: a.dataset.id, cls: a.className.split(' ')[0], s: a.selectionStart, e: a.selectionEnd, top: a.scrollTop } : null;
  const srcVals = Object.fromEntries($$('.srcin').map(t => [t.dataset.id, t.value])), tops = Object.fromEntries($$('.cap').map(t => [t.dataset.id, t.scrollTop]));
  $('#drafts').innerHTML = S.drafts.map(draftHtml).join('') || '<div class="panel empty">No drafts yet. Press <b>Start Post</b> on any card.</div>';
  $$('.srcin').forEach(t => { if (srcVals[t.dataset.id]) t.value = srcVals[t.dataset.id]; });
  $$('.cap').forEach(t => { if (tops[t.dataset.id]) t.scrollTop = tops[t.dataset.id]; });
  if (keep) { const el = $(`#drafts .${keep.cls}[data-id="${keep.id}"]`); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch { } el.scrollTop = keep.top; } }
}
// Auto-build a graphic once a caption lands: one photo for one central person, split for two.
// Photos clearly about the story (server-picked, 1-4); older drafts without a pick use their first photo only.
const storyPhotos = d => { const pk = (d.photoPick || []).map(p => p.url).filter(u => d.media.includes(u)); return pk.length ? pk.slice(0, 4) : d.media.filter(m => !/^data:video/.test(m)).slice(0, 1); };
async function autoGraphics() {
  for (const d of S.drafts) {
    if (d.graphic || d.autoGraphic || !['ready', 'muse'].includes(d.status) || !d.media.length || autoTried.has(d.id)) continue;
    autoTried.add(d.id);
    try { const st = window.Graphic.autoState(d.headline || d.title, storyPhotos(d)); const g = await window.Graphic.renderToDataUrl(st); await call('POST', `/api/drafts/${d.id}/graphic`, { graphic: g, gstate: st, auto: true }); load(); } catch (e) { console.warn('auto graphic', e); }
  }
}

// ---------- columns ----------
function newsCard(it, col) {
  const links = col === 'links';
  return `<div class="ncard">
    ${links ? `<button class="rm" data-act="del-link" data-id="${it.id}" title="Remove card">✕</button>` : ''}
    ${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" data-thumb="${esc(it.thumb && it.thumb !== it.image ? it.thumb : '')}" onerror="if(this.dataset.thumb){this.src=this.dataset.thumb;this.dataset.thumb=''}else if(${links}){this.style.display='none'}else{this.closest('.ncard').remove()}">` : ''}
    <div class="b">
      <div class="t"><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a></div>
      <div class="m">${esc(it.src)}${links ? ' · ' + ago(it.addedAt) : ''}</div>
      ${!links && it.summary ? `<div class="s">${esc(it.summary)}</div>` : ''}
      ${links && it.by ? `<div class="m">Posted by <b>${esc(it.by)}</b></div>` : ''}
      ${markFor(it)}
      <button class="start" data-act="start" data-col="${col}" data-id="${esc(it.id)}">Start Post</button>
    </div></div>`;
}
const COLS = { heroes: 'Heroes', villains: 'Villains', xposts: 'X Posts', links: 'Links' };
function renderCol(col) {
  const items = S[col] || [], busy = S.refreshing.includes(col);
  const sig = JSON.stringify([items.map(i => i.id + i.image), S.updated[col], S.status[col], busy, S.posted.map(p => p.key + p.account), Math.floor(Date.now() / 60000)]);
  if (sigs[col] === sig) return; sigs[col] = sig;
  const el = $('#col-' + col), list = el.querySelector('.clist'), top = list ? list.scrollTop : 0;
  const sub = col === 'links' ? `${items.length} link${items.length === 1 ? '' : 's'} · each is deleted 24 hours after it was added` : statusLine(col, items.length, col === 'xposts' ? 'posts' : 'stories') + ((col === 'heroes' || col === 'villains') && S.quiet && !busy ? ' · quiet hours' : '');
  el.innerHTML = `<div class="chead"><h3>${COLS[col]}</h3>${col !== 'links' ? `<button class="ico ${busy ? 'spin' : ''}" data-act="refresh" data-col="${col}" title="Refresh">${ICON_R}</button>` : ''}</div>
    <div class="csub">${sub}</div>
    <div class="clist">${items.map(it => col === 'xposts' ? xCard(it, col) : newsCard(it, col)).join('') || `<div class="empty">${busy ? 'Searching now…' : 'Nothing yet.'}</div>`}</div>`;
  el.querySelector('.clist').scrollTop = top;
}

// ---------- Posted + Spreadsheet tabs ----------
const sqImg = d => d.graphic || d.media.find(m => !/^data:video/.test(m)) || '';
function renderPosted() {
  const list = [...S.posted].sort((a, b) => b.postedAt - a.postedAt);
  $('#postedView').innerHTML = `<div class="vhead"><button class="btn" data-act="home">← Dashboard</button><h2>Posted (${list.length})</h2></div>
    <div class="sqgrid">${list.map(d => `<div class="sq" data-act="detail" data-id="${d.id}"><div class="im">${sqImg(d) ? `<img src="${esc(sqImg(d))}" alt="">` : ''}</div><div class="sqc">${markers([d.account])}<div class="muted tiny">${fmtShort(d.postedAt)}</div><div class="t">${esc(d.headline || d.title)}</div></div></div>`).join('') || '<div class="empty">Nothing posted yet.</div>'}</div>`;
}
function renderSheet() {
  $('#sheetView').innerHTML = `<div class="vhead"><button class="btn" data-act="home">← Dashboard</button><h2>Spreadsheet (${S.sheet.length})</h2></div>
    <div class="sqgrid">${S.sheet.map(d => `<div class="sq whole" data-act="detail" data-id="${d.id}"><div class="im">${sqImg(d) ? `<img src="${esc(sqImg(d))}" alt="">` : ''}</div><div class="sqc"><div class="t">${esc(d.headline || d.title)}</div></div></div>`).join('') || '<div class="empty">Nothing here yet. Use the Spreadsheet button on a draft.</div>'}</div>`;
}
function openDetail(d) {
  const posted = S.posted.includes(d);
  $('#detailBox').innerHTML = `<div class="row"><h3 style="flex:1">${esc(d.headline || d.title)}</h3><button class="btn" data-act="modal-close">✕</button></div>
    ${d.graphic ? `<img class="gimg" src="${d.graphic}" alt="">` : ''}
    ${posted ? `<div class="row">${markers([d.account])}<span class="muted tiny">Posted ${fmtShort(d.postedAt)}</span>${d.stats ? `<span class="muted tiny">👁 ${compact(d.stats.views)} · ♥ ${compact(d.stats.likes)}</span>` : ''}</div>` : ''}
    ${d.url ? `<div class="tiny">Original post: <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.url)}</a></div>` : ''}
    ${d.sources.slice(1).filter(s => s.url).map(s => `<div class="tiny"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></div>`).join('')}
    <pre>${esc(d.caption)}</pre>
    ${d.media.length ? `<div class="media">${d.media.filter(m => !/^data:video/.test(m)).map(m => `<img src="${esc(m)}" alt="">`).join('')}</div>` : ''}
    <div class="row end" id="detailActs">${posted
      ? `<button class="btn" data-act="open-graphic" data-id="${d.id}">Graphic</button><span id="unpostBox"><button class="btn" data-act="unpost-ask" data-id="${d.id}">↩ Unpost</button></span><button class="btn red" data-act="del-any" data-id="${d.id}">Delete</button>`
      : `<button class="btn blue" data-act="to-drafts" data-id="${d.id}">Move to Post Drafts</button>`}</div>`;
  openModal('detailModal');
}
function setView(v) { view = v; $('#dash').hidden = v !== 'dash'; $('#postedView').hidden = v !== 'posted'; $('#sheetView').hidden = v !== 'sheet'; window.scrollTo(0, 0); render(); }

function render() {
  if (!S) return;
  document.documentElement.dataset.theme = S.settings.theme; try { localStorage.setItem('musefb-theme', S.settings.theme); } catch { }
  $('#postedBtn').textContent = `Posted (${S.posted.length}) ▾`; $('#sheetBtn').textContent = `Spreadsheet (${S.sheet.length})`;
  $('#postedBtn').classList.toggle('on', view === 'posted'); $('#sheetBtn').classList.toggle('on', view === 'sheet');
  $('#refreshAll').classList.toggle('spin', S.refreshing.length > 0);
  if (view === 'dash') { renderTop3(); renderDrafts(); Object.keys(COLS).forEach(renderCol); }
  if (view === 'posted') renderPosted();
  if (view === 'sheet') renderSheet();
}
let restored = false;
async function backup() {
  if (S.keys.store !== 'file') return;
  const K = ['drafts', 'posted', 'sheet', 'links'], empty = K.every(k => !S[k].length);
  let saved = null; try { saved = JSON.parse(localStorage.getItem('musefb-backup2') || 'null'); } catch { }
  if (empty && saved && !restored && K.some(k => saved[k]?.length)) { restored = true; S = await call('POST', '/api/restore', saved); if (S.restored) toast('Restored your drafts, Posted, Spreadsheet and Links from this browser'); return; }
  const strip = d => ({ ...d, media: (d.media || []).filter(m => !m.startsWith('data:')), gstate: null });
  try { localStorage.setItem('musefb-backup2', JSON.stringify({ drafts: S.drafts.map(strip), posted: S.posted.map(strip), sheet: S.sheet.map(strip), links: S.links, settings: S.settings, at: Date.now() })); } catch { try { localStorage.setItem('musefb-backup2', JSON.stringify({ drafts: S.drafts.map(d => ({ ...strip(d), graphic: '' })), posted: S.posted.map(d => ({ ...strip(d), graphic: '' })), sheet: S.sheet.map(d => ({ ...strip(d), graphic: '' })), links: S.links, settings: S.settings })); } catch { } }
}
// Drafts-only poll: every 10s while a write-up is pending (Waiting for Muse or generating), fetch just the drafts
// and patch only the cards whose caption/status changed. Other sections are untouched; it stops when nothing waits.
const pending = d => d.status === 'writing' || (d.status === 'muse' && !d.caption);
function startDraftPoll() { if (!S || pollDrafts.t || !S.drafts.some(pending)) return; pollDrafts.t = setTimeout(pollDrafts, 10000); }
async function pollDrafts() {
  pollDrafts.t = 0;
  try {
    const { drafts } = await call('GET', '/api/drafts'); let landed = false;
    for (const nd of drafts) {
      const i = S.drafts.findIndex(x => x.id === nd.id); if (i < 0) continue; const od = S.drafts[i];
      if (od.status === nd.status && od.caption === nd.caption && od.note === nd.note && (od.graphic || '').length === (nd.graphic || '').length) continue;
      const el = document.querySelector(`#drafts .draft[data-id="${nd.id}"]`), a = document.activeElement;
      if (edits[nd.id] !== undefined || (el && a && el.contains(a) && a.tagName === 'TEXTAREA')) continue; // never touch what the user is typing
      S.drafts[i] = nd; if (!pending(nd)) landed = true;
      if (el && view === 'dash') { const src = el.querySelector('.srcin')?.value || ''; el.outerHTML = draftHtml(nd); if (src) { const t = document.querySelector(`#drafts .srcin[data-id="${nd.id}"]`); if (t) t.value = src; } }
    }
    if (landed) autoGraphics();
  } catch (e) { console.warn('draft poll', e); }
  startDraftPoll();
}
async function load() {
  try { S = await call('GET', '/api/state'); await backup(); render(); autoGraphics(); } catch (e) { console.warn(e); }
  const busy = S && S.refreshing.length; // feeds keep their normal refresh; waiting write-ups never speed this up
  clearTimeout(load.t); load.t = setTimeout(load, busy ? 2500 : 20000);
  startDraftPoll();
}
function fileToDataUrl(file, max = 1350) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.88)); }; im.onerror = rej; im.src = r.result; }; r.onerror = rej; r.readAsDataURL(file); });
}
window.MuseFB = { get state() { return S; }, reload: load, call, toast, fileToDataUrl };
async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); } }
const openModal = id => { $$('.modal').forEach(m => (m.hidden = true)); $('#' + id).hidden = false; };
const closeModals = () => $$('.modal').forEach(m => (m.hidden = true));
const myName = () => { try { return localStorage.getItem('musefb-by') || ''; } catch { return ''; } };

document.addEventListener('input', e => {
  const t = e.target;
  if (t.classList.contains('cap')) { edits[t.dataset.id] = t.value; const card = t.closest('.draft'), n = words(t.value); const wc = card.querySelector('.wc'); wc.innerHTML = `${n} words<span>${n ? range(n) : ''}</span>`; wc.classList.toggle('bad', !!n && range(n) !== 'In range'); const sv = card.querySelector('.save'); const d = S.drafts.find(x => x.id === t.dataset.id); const dirty = t.value !== (d?.caption || ''); sv.disabled = !dirty; sv.classList.toggle('dirty', dirty); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModals(); window.Graphic?.close(); } });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (e.target.classList.contains('modal')) closeModals();
  if (!b) return;
  e.stopPropagation();
  act(b.dataset.act, b).catch(err => toast(err.message, 4000));
});
async function act(a, b) {
  const id = b.dataset.id, col = b.dataset.col;
  switch (a) {
    case 'home': return setView('dash');
    case 'tab-posted': return setView(view === 'posted' ? 'dash' : 'posted');
    case 'tab-sheet': return setView(view === 'sheet' ? 'dash' : 'sheet');
    case 'theme': { const theme = S.settings.theme === 'dark' ? 'light' : 'dark'; S.settings.theme = theme; render(); await call('POST', '/api/settings', { theme }); return; }
    case 'refresh-all': case 'refresh': {
      const c = a === 'refresh' ? col : 'all'; S.refreshing = c === 'all' ? ['heroes', 'villains', 'xposts', 'top3'] : [...S.refreshing, c]; Object.keys(sigs).forEach(k => (sigs[k] = null)); render();
      S = await call('POST', '/api/refresh', { col: c }); Object.keys(sigs).forEach(k => (sigs[k] = null)); render(); return;
    }
    case 'start': {
      const it = (S[col] || []).find(x => x.id === id); if (!it) return;
      const item = col === 'top3' || col === 'xposts' ? { ...it, kind: 'x', title: it.text } : { ...it, kind: col === 'links' ? 'link' : 'news' };
      const d = await call('POST', '/api/drafts', { item }); setView('dash'); await load(); const el = $(`.draft[data-id="${d.id}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return;
    }
    case 'copy': { const d = S.drafts.find(x => x.id === id), cap = edits[id] ?? d.caption ?? ''; await copyText(cap); b.textContent = 'Copied'; b.classList.add('ok'); setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('ok'); }, 1500); return; }
    case 'cap-manual': { edits[id] = ''; render(); const t = document.querySelector(`.cap[data-id="${id}"]`); if (t && t.focus) t.focus(); return; }
    case 'save': { await call('POST', '/api/drafts/' + id, { caption: edits[id] ?? '' }); delete edits[id]; return load(); }
    case 'add-source': { const t = $(`.srcin[data-id="${id}"]`); const v = t.value.trim(); if (!v) return; delete srcErr[id]; b.disabled = true; b.textContent = 'ADDING…';
      try { await call('POST', `/api/drafts/${id}/source`, { input: v, by: myName() }); t.value = ''; delete edits[id]; } catch (e) { srcErr[id] = e.status === 422 ? 'That source could not be read.' : e.message; sigs.drafts = null; } finally { b.disabled = false; b.textContent = 'ADD'; } return load(); }
    case 'del-draft': { if (!confirm('Delete this draft?')) return; await call('DELETE', '/api/drafts/' + id); delete edits[id]; return load(); }
    case 'c-prev': case 'c-next': { const d = S.drafts.find(x => x.id === id), n = d.media.length; cidx[id] = ((cidx[id] || 0) + (a === 'c-next' ? 1 : -1) + n) % n; sigs.drafts = null; return renderDrafts(); }
    case 'c-del': { await call('POST', `/api/drafts/${id}/media`, { remove: cidx[id] || 0 }); return load(); }
    case 'del-graphic': { await call('POST', `/api/drafts/${id}/graphic`, { graphic: null }); return load(); }
    case 'open-graphic': { const d = findAny(id); closeModals(); return window.Graphic.open({ draftId: id, media: storyPhotos(d), gstate: d.gstate, headline: d.headline || d.title }); }
    case 'graphic-open': return window.Graphic.open({});
    case 'posted': { acctFor = id; return openModal('acctModal'); }
    case 'post-as': { const d = await call('POST', `/api/drafts/${acctFor}/post`, { account: b.dataset.acct }); closeModals(); toast('Marked posted: ' + b.dataset.acct); delete edits[acctFor]; return load(); }
    case 'unpost-ask': { $('#unpostBox').innerHTML = `<span class="confirm">Unpost? <button class="btn" data-act="unpost" data-id="${id}">Yes</button><button class="btn" data-act="unpost-no" data-id="${id}">No</button></span>`; return; }
    case 'unpost-no': { $('#unpostBox').innerHTML = `<button class="btn" data-act="unpost-ask" data-id="${id}">↩ Unpost</button>`; return; }
    case 'unpost': { await call('POST', `/api/drafts/${id}/unpost`); closeModals(); toast('Back in Post Drafts'); return load(); }
    case 'del-any': { if (!confirm('Delete this post?')) return; await call('DELETE', '/api/drafts/' + id); closeModals(); return load(); }
    case 'detail': return openDetail(findAny(id));
    case 'to-sheet': { await call('POST', `/api/drafts/${id}/sheet`); toast('Moved to Spreadsheet'); return load(); }
    case 'to-drafts': { await call('POST', `/api/drafts/${id}/to-drafts`); closeModals(); setView('dash'); return load(); }
    case 'link-open': { $('#linkInput').value = ''; $('#linkBy').value = myName(); $('#linkErr').textContent = ''; openModal('linkModal'); return $('#linkInput').focus(); }
    case 'link-add': {
      const input = $('#linkInput').value.trim(), by = $('#linkBy').value.trim();
      if (!by) { $('#linkErr').textContent = 'Enter your name.'; return $('#linkBy').focus(); }
      try { localStorage.setItem('musefb-by', by); } catch { }
      b.disabled = true; try { const d = await call('POST', '/api/links', { input, by }); closeModals(); setView('dash'); await load(); $(`.draft[data-id="${d.id}"]`)?.scrollIntoView({ behavior: 'smooth' }); } catch (e) { $('#linkErr').textContent = e.message; } finally { b.disabled = false; } return;
    }
    case 'del-link': { await call('DELETE', '/api/links/' + id); return load(); }
    case 'nolink': { const d = await call('POST', '/api/blank', { by: myName() }); setView('dash'); await load(); $(`.draft[data-id="${d.id}"]`)?.scrollIntoView({ behavior: 'smooth' }); return; }
    case 'modal-close': return closeModals();
  }
}
load();
})();
