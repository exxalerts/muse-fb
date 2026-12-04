// muse.fb — standalone web version of the "American Patriot News" dashboard.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';
import { state, save } from './store.js';
import { article, searchPerson, hostLabel, UA } from './news.js';
import { loadX } from './sheet.js';
import { caption, hasAI, words, ai } from './ai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 10000);
const TZ = 'America/Los_Angeles';
const list = (v, d) => (v || d).split(',').map(s => s.trim()).filter(Boolean);
export const ROSTER = {
  heroes: list(process.env.HEROES_ROSTER, 'Donald Trump,JD Vance,Marco Rubio,Pete Hegseth,Kash Patel,Pam Bondi,Tulsi Gabbard,Kristi Noem,Tom Homan,Robert F. Kennedy Jr.,Karoline Leavitt,Mike Johnson,Ron DeSantis,Elon Musk,Stephen Miller'),
  villains: list(process.env.VILLAINS_ROSTER, 'Zohran Mamdani,Ilhan Omar,Alexandria Ocasio-Cortez,Gavin Newsom,Chuck Schumer,Hakeem Jeffries,Jasmine Crockett,Elizabeth Warren,Bernie Sanders,Kamala Harris,Barack Obama,JB Pritzker,Adam Schiff,John Bolton,James Comey'),
};
const CAP = 25, KEEP_MS = 24 * 3600e3, LINK_MS = 24 * 3600e3;
const EVERY = { heroes: 15 * 60e3, villains: 15 * 60e3, top3: 60 * 60e3, xposts: 120 * 60e3 };
const running = {};
const log = (...a) => console.log(new Date().toISOString(), ...a);
const uid = p => p + crypto.randomBytes(6).toString('hex');
const ptHour = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const quiet = () => { const h = ptHour(); return h >= 18 || h < 8; }; // 6 PM – 8 AM Pacific

// ---------- columns ----------
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); } })); return out; }
const normTitle = t => String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

async function refreshPeople(col) {
  const other = col === 'heroes' ? 'villains' : 'heroes';
  const taken = new Set(state[other].map(i => i.url));
  const found = (await pool(ROSTER[col], 4, n => searchPerson(n))).flat().filter(Boolean);
  const now = Date.now(), byUrl = new Map(state[col].filter(i => now - i.ts < KEEP_MS).map(i => [i.url, i]));
  const titles = new Set([...byUrl.values()].map(i => normTitle(i.title)));
  const fresh = [];
  for (const f of found.sort((a, b) => b.ts - a.ts)) {
    if (!f.link || byUrl.has(f.link) || taken.has(f.link) || titles.has(normTitle(f.title))) continue;
    titles.add(normTitle(f.title));
    fresh.push({ id: 'n|' + crypto.createHash('sha1').update(f.link).digest('hex').slice(0, 16), kind: 'news', col, title: f.title, summary: f.desc, url: f.link, src: f.src || hostLabel(f.link), ts: f.ts, image: f.image, thumb: f.image, person: f.person });
  }
  // og:image from the publisher page is preferred (full size); the search thumbnail is the fallback.
  await pool(fresh.slice(0, 40), 6, async it => { const a = await article(it.url); if (a.ok && a.image) it.image = a.image; if (a.ok && !it.summary) it.summary = (a.desc || '').slice(0, 300); });
  for (const it of fresh) if (it.image) byUrl.set(it.url, it); // cards without a photo are dropped
  state[col] = [...byUrl.values()].sort((a, b) => b.ts - a.ts).slice(0, CAP);
}
async function refreshX(col) { const r = await loadX(col); state[col] = r.items; return r.via; }

async function refresh(col, { force = false } = {}) {
  if (running[col]) return running[col];
  running[col] = (async () => {
    const t0 = Date.now();
    try {
      if (col === 'heroes' || col === 'villains') await refreshPeople(col); else state.status[col + 'Via'] = await refreshX(col);
      state.status[col] = ''; state.updated[col] = Date.now();
      log(`${col} refreshed: ${state[col].length} in ${Date.now() - t0} ms`);
    } catch (e) { state.status[col] = e.message; state.updated[col] = state.updated[col] || 0; log(`${col} failed:`, e.message); }
    save(col, 'updated', 'status');
  })().finally(() => { delete running[col]; });
  return running[col];
}
function prune() {
  const now = Date.now(); let ch = false;
  const keep = state.links.filter(l => now - l.addedAt < LINK_MS); if (keep.length !== state.links.length) { state.links = keep; ch = true; save('links'); }
  for (const c of ['heroes', 'villains']) { const k = state[c].filter(i => now - i.ts < KEEP_MS); if (k.length !== state[c].length) { state[c] = k; save(c); } }
  return ch;
}
function tick() {
  prune();
  const now = Date.now();
  for (const c of Object.keys(EVERY)) {
    const due = now - (state.updated[c] || 0) >= EVERY[c];
    const empty = !state[c].length && now - (state.updated[c] || 0) > 10 * 60e3;
    if ((c === 'heroes' || c === 'villains') && quiet() && !empty) continue;
    if (due || empty) refresh(c);
  }
}

// ---------- drafts ----------
async function sourceFrom(input) {
  input = String(input || '').trim();
  if (/^https?:\/\/\S+$/.test(input)) { const a = await article(input); return { url: input, title: a.title || '', text: a.text || '', desc: a.desc || '', image: a.image || '', photos: a.photos || [], site: a.site || hostLabel(input), ok: a.ok }; }
  return { url: '', title: '', text: input.slice(0, 14000), desc: '', photos: [], ok: true, pasted: true };
}
async function writeCaption(d) {
  d.status = 'writing'; d.note = 'Reading the article and writing the caption…'; save('drafts');
  try {
    const c = await caption({ title: d.title, sources: d.sources });
    d.caption = c; d.status = 'ready'; d.note = '';
  } catch (e) { d.status = e.code === 'NO_AI' ? 'nokey' : 'error'; d.note = e.message; }
  d.updatedAt = Date.now(); save('drafts');
}
async function startDraft(item) {
  const d = { id: uid('d'), createdAt: Date.now(), updatedAt: Date.now(), kind: item.kind || 'news', src: (item.src || (item.kind === 'x' ? 'X' : hostLabel(item.url))).toUpperCase(), title: item.title || (item.text || '').slice(0, 140), url: item.url || '', from: item.id || '', sources: [], media: [], caption: '', status: 'writing', note: 'Fetching the full article…' };
  state.drafts.unshift(d); save('drafts');
  (async () => {
    if (item.kind === 'x') {
      d.sources.push({ url: item.url, title: `${item.name || ''} (@${item.handle || ''}) on X`, text: item.text || '' });
      if (item.image) d.media.push(item.image);
      const link = (String(item.text || '').match(/https?:\/\/\S+/) || [])[0];
      if (link && !/x\.com|twitter\.com|t\.co\//.test(link)) { const s = await sourceFrom(link); if (s.ok) { d.sources.push(s); d.media.push(...s.photos); } }
    } else if (item.pasted) {
      d.sources.push({ url: '', title: item.title || '', text: item.text || '' });
    } else {
      const s = await sourceFrom(item.url);
      d.sources.push({ ...s, title: s.title || item.title, text: s.text || item.summary || '' });
      if (s.title && !item.title) d.title = s.title;
      d.media.push(...[item.image, ...(s.photos || [])].filter(Boolean));
    }
    d.media = [...new Set(d.media)].slice(0, 20);
    await writeCaption(d);
  })().catch(e => { d.status = 'error'; d.note = e.message; save('drafts'); });
  return d;
}
const draft = id => state.drafts.find(d => d.id === id);

// ---------- HTTP ----------
function json(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); }
async function body(req, max = 12e6) { const ch = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw new Error('too large'); ch.push(c); } const s = Buffer.concat(ch).toString('utf8'); return s ? JSON.parse(s) : {}; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const keys = () => ({ ai: hasAI(), aiModel: ai.model, sheetCsv: !!(process.env.SHEET_CSV_URL_TOP3 || process.env.SHEET_CSV_URL_XPOSTS), serviceAccount: !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON, x: !!process.env.X_BEARER_TOKEN, store: store.backend() });
const pub = () => ({ settings: state.settings, drafts: state.drafts, posted: state.posted, sheet: state.sheet, links: state.links, heroes: state.heroes, villains: state.villains, xposts: state.xposts, top3: state.top3, updated: state.updated, status: state.status, refreshing: Object.keys(running), quiet: quiet(), keys: keys(), roster: ROSTER, now: Date.now() });

function privateHost(h) { return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|metadata)/i.test(h); }
async function imgProxy(res, u) {
  let url; try { url = new URL(u); } catch { return json(res, 400, { error: 'bad url' }); }
  if (!/^https?:$/.test(url.protocol) || privateHost(url.hostname)) return json(res, 400, { error: 'blocked' });
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/*' }, redirect: 'follow' });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\//.test(ct)) return json(res, 502, { error: 'not an image' });
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > 15e6) return json(res, 413, { error: 'too big' });
    res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' }); res.end(b);
  } catch (e) { json(res, 502, { error: e.message }); }
}

async function api(req, res, p, q) {
  const m = req.method, seg = p.split('/').filter(Boolean).slice(1); // after 'api'
  if (m === 'GET' && p === '/api/state') return json(res, 200, pub());
  if (m === 'GET' && p === '/api/health') return json(res, 200, { ok: true, keys: keys(), updated: state.updated, status: state.status });
  if (m === 'GET' && p === '/api/img') return imgProxy(res, q.get('u') || '');
  if (m === 'POST' && req.headers['x-muse-fb'] !== '1') return json(res, 403, { error: 'Forbidden' });
  const b = m === 'POST' ? await body(req) : {};

  if (m === 'POST' && p === '/api/settings') { if (['dark', 'light'].includes(b.theme)) state.settings.theme = b.theme; if (typeof b.linkMode === 'boolean') state.settings.linkMode = b.linkMode; save('settings'); return json(res, 200, state.settings); }
  if (m === 'POST' && p === '/api/refresh') { const cols = b.col && b.col !== 'all' ? [b.col] : Object.keys(EVERY); await Promise.all(cols.filter(c => EVERY[c]).map(c => refresh(c, { force: true }))); return json(res, 200, pub()); }

  if (m === 'POST' && p === '/api/restore') { // browser backup re-seeds an empty server after a free-plan restart (file storage only)
    let n = 0;
    for (const k of ['drafts', 'posted', 'sheet', 'links']) if (Array.isArray(b[k]) && !state[k].length && b[k].length) { state[k] = b[k].slice(0, 500); save(k); n++; }
    if (b.settings && n) { state.settings = { ...state.settings, ...b.settings }; save('settings'); }
    return json(res, 200, { restored: n, ...pub() });
  }
  if (seg[0] === 'drafts') {
    if (m === 'POST' && seg.length === 1) { if (!b.item) return json(res, 400, { error: 'item required' }); const d = await startDraft(b.item); return json(res, 200, d); }
    const d = draft(seg[1]); if (!d) return json(res, 404, { error: 'draft not found' });
    if (m === 'DELETE') { state.drafts = state.drafts.filter(x => x !== d); save('drafts'); return json(res, 200, { ok: true }); }
    if (m === 'POST' && seg.length === 2) { if (typeof b.caption === 'string') d.caption = b.caption.slice(0, 20000); if (typeof b.title === 'string') d.title = b.title.slice(0, 400); if (d.status !== 'writing') { d.status = 'ready'; d.note = ''; } d.updatedAt = Date.now(); save('drafts'); return json(res, 200, d); }
    if (m === 'POST' && seg[2] === 'source') {
      const s = await sourceFrom(b.input); if (!s.text && !s.title) return json(res, 400, { error: s.url ? 'Could not read that link' : 'Nothing to add' });
      d.sources.push(s); d.media = [...new Set([...d.media, ...(s.photos || [])])].slice(0, 20); save('drafts');
      writeCaption(d); return json(res, 200, d);
    }
    if (m === 'POST' && seg[2] === 'regen') { writeCaption(d); return json(res, 200, d); }
    if (m === 'POST' && seg[2] === 'media') {
      if (Array.isArray(b.add)) for (const u of b.add) { if (typeof u === 'string' && (/^https?:\/\//.test(u) || (/^data:image\//.test(u) && u.length < 3e6)) && d.media.length < 20) d.media.push(u); }
      if (Number.isInteger(b.remove)) d.media.splice(b.remove, 1);
      if (Number.isInteger(b.front) && d.media[b.front]) d.media.unshift(...d.media.splice(b.front, 1));
      save('drafts'); return json(res, 200, d);
    }
  }
  if (p === '/api/nolink' && m === 'POST') { const text = String(b.text || '').trim(); if (text.length < 40) return json(res, 400, { error: 'Paste the story text (at least a few sentences).' }); const d = await startDraft({ kind: 'pasted', pasted: true, title: b.title || text.split(/[.!?\n]/)[0].slice(0, 140), text, src: 'NO LINK' }); return json(res, 200, d); }

  if (seg[0] === 'posted') {
    if (m === 'POST') { // set markers for a story; empty = unpost
      const it = b.item || {}; const key = it.url || it.id; if (!key) return json(res, 400, { error: 'item required' });
      const markers = (b.markers || []).filter(x => ['APN', 'TP', 'CK'].includes(x));
      const cur = state.posted.find(x => x.key === key);
      if (!markers.length) state.posted = state.posted.filter(x => x.key !== key);
      else if (cur) cur.markers = markers;
      else state.posted.unshift({ key, id: uid('p'), title: it.title || '', url: it.url || '', image: it.image || '', src: it.src || '', caption: it.caption || '', markers, at: Date.now() });
      save('posted'); return json(res, 200, state.posted);
    }
    if (m === 'DELETE') { state.posted = state.posted.filter(x => x.id !== seg[1]); save('posted'); return json(res, 200, state.posted); }
  }
  if (seg[0] === 'sheet') {
    if (m === 'POST') { const d = draft(b.draftId); const it = d ? { title: d.title, url: d.url, src: d.src, caption: d.caption, image: d.media[0] && !d.media[0].startsWith('data:') ? d.media[0] : '' } : (b.item || {}); if (!it.title && !it.url) return json(res, 400, { error: 'nothing to add' }); const ex = state.sheet.find(r => (it.url && r.url === it.url) || (d && r.draftId === d.id)); if (ex) Object.assign(ex, it, { words: words(it.caption), updatedAt: Date.now() }); else state.sheet.unshift({ id: uid('s'), draftId: d?.id || '', at: Date.now(), ...it, words: words(it.caption) }); save('sheet'); return json(res, 200, state.sheet); }
    if (m === 'DELETE') { state.sheet = state.sheet.filter(r => r.id !== seg[1]); save('sheet'); return json(res, 200, state.sheet); }
  }
  if (seg[0] === 'links') {
    if (m === 'POST') {
      const u = String(b.url || '').trim(); if (!/^https?:\/\/\S+$/.test(u)) return json(res, 400, { error: 'Paste a full link (https://…)' });
      const a = await article(u);
      const isX = /(?:^|\.)(x|twitter)\.com\//.test(u.replace(/^https?:\/\//, ''));
      const l = { id: uid('l'), url: u, title: a.title || u, summary: (a.desc || '').slice(0, 300), image: a.image || '', src: isX ? 'X' : (a.site || hostLabel(u)).toUpperCase(), by: String(b.by || '').slice(0, 40), addedAt: Date.now(), kind: 'link' };
      state.links.unshift(l); save('links'); return json(res, 200, l);
    }
    if (m === 'DELETE') { state.links = state.links.filter(l => l.id !== seg[1]); save('links'); return json(res, 200, { ok: true }); }
  }
  return json(res, 404, { error: 'not found' });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
  try {
    if (p.startsWith('/api/')) return await api(req, res, p, u.searchParams);
    let f = path.join(PUB, p === '/' ? 'index.html' : p);
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('.html') ? 'no-cache' : 'public, max-age=300' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { log('error', p, e.message); if (!res.headersSent) json(res, 500, { error: e.message }); }
});

await store.init(process.env.DATA_DIR || path.join(ROOT, 'data'));
// Facebook Page feed / Instagram publishing are not part of this site (removed / blocked in Muse).
server.listen(PORT, process.env.HOST || '0.0.0.0', () => { log(`muse.fb on :${PORT} · store=${store.backend()} · ai=${hasAI()} · quiet=${quiet()}`); tick(); setInterval(tick, 60e3); });
