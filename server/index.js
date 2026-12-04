// muse.fb — standalone web version of the "American Patriot News" dashboard.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';
import { state, save } from './store.js';
import { article, searchPerson, hostLabel, UA } from './news.js';
import { pick } from './photos.js';
import { loadX } from './sheet.js';
import { caption, hasAI, words, ai } from './ai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 10000);
const TZ = 'America/Los_Angeles';
const list = (v, d) => (v || d).split(',').map(s => s.trim()).filter(Boolean);
export const ROSTER = {
  heroes: list(process.env.HEROES_ROSTER, 'Nick Shirley,Marco Rubio,Clarence Thomas,Josh Hawley,Mike Johnson'),
  villains: list(process.env.VILLAINS_ROSTER, 'Ilhan Omar,Zohran Mamdani,Abdul El Sayed,Michelle Obama,Gavin Newsom'),
};
const CAPTION_SOURCE = (process.env.CAPTION_SOURCE || 'muse').toLowerCase(); // 'muse' (default): write-ups come from Muse via /api/muse/*; 'xai': AI captions
const MUSE_WAIT = 'Waiting for Muse';
const CAP = 25, KEEP_MS = 24 * 3600e3, MAX_AGE = 7 * 864e5, LINK_MS = 24 * 3600e3;
const EVERY = { heroes: 15 * 60e3, villains: 15 * 60e3, top3: 60 * 60e3, xposts: 120 * 60e3 };
const running = {};
const log = (...a) => console.log(new Date().toISOString(), ...a);
const uid = p => p + crypto.randomBytes(6).toString('hex');
const ptHour = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const quiet = () => { const h = ptHour(); return h >= 18 || h < 8; }; // 6 PM – 8 AM Pacific

// ---------- columns ----------
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); } })); return out; }
const normTitle = t => String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

const postedKeys = () => new Set(state.posted.map(p => p.key));
async function refreshPeople(col) {
  const other = col === 'heroes' ? 'villains' : 'heroes';
  const taken = new Set(state[other].map(i => i.url));
  const results = await pool(ROSTER[col], 4, n => searchPerson(n).catch(e => ({ err: e.message })));
  const errs = results.filter(r => r && r.err).map(r => r.err);
  const found = results.filter(Array.isArray).flat();
  if (!found.length && errs.length) throw new Error(errs[0]);
  const now = Date.now();
  const existing = state[col].map(i => ({ ...i, addedAt: i.addedAt || i.ts })).filter(i => now - i.addedAt < MAX_AGE); // 7-day outer expiry
  const have = new Set(existing.map(i => i.url)), titles = new Set(existing.map(i => normTitle(i.title)));
  const fresh = [];
  for (const f of found.sort((a, b) => b.ts - a.ts)) {
    if (!f.link || have.has(f.link) || taken.has(f.link) || titles.has(normTitle(f.title))) continue;
    titles.add(normTitle(f.title)); have.add(f.link);
    fresh.push({ id: 'n|' + crypto.createHash('sha1').update(f.link).digest('hex').slice(0, 16), kind: 'news', col, title: f.title, summary: f.desc, url: f.link, src: f.src || hostLabel(f.link), ts: f.ts, addedAt: now, image: f.image, thumb: f.image, person: f.person, central: f.central, national: f.national });
  }
  // Nothing is removed until 24h after it was added (posted cards stay put); beyond 25 the least relevant go first
  // (roster centrality, then national outlet, then recency).
  const posted = postedKeys();
  const prot = existing.filter(i => now - i.addedAt < KEEP_MS || posted.has(i.url));
  const rel = (a, b) => (b.central || 1) - (a.central || 1) || (b.national ? 1 : 0) - (a.national ? 1 : 0) || b.ts - a.ts;
  const rest = [...existing.filter(i => !prot.includes(i)), ...fresh].sort(rel);
  const picked = rest.slice(0, Math.max(0, CAP - prot.length));
  const newOnes = picked.filter(i => fresh.includes(i));
  await pool(newOnes, 6, async it => { const a = await article(it.url); if (a.ok && a.image) it.image = a.image; if (a.ok && !it.summary) it.summary = (a.desc || '').slice(0, 300); });
  const next = [...prot, ...picked.filter(i => i.image)].sort((a, b) => b.ts - a.ts); // cards without a photo are dropped
  if (next.length || !state[col].length) state[col] = next; // an empty result never wipes the column
}
async function refreshX(col) { const r = await loadX(col); state[col] = r.items; return r.via; }

async function refresh(col, { force = false } = {}) {
  if (running[col]) return running[col];
  running[col] = (async () => {
    const t0 = Date.now(); (state.tried ||= {})[col] = t0;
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
  for (const c of ['heroes', 'villains']) { const k = state[c].filter(i => now - (i.addedAt || i.ts) < MAX_AGE); if (k.length !== state[c].length) { state[c] = k; save(c); } }
  for (const d of state.drafts) if (d.status === 'writing' && now - (d.writingSince || 0) > 4 * 60e3) { log('restarting stalled draft', d.id); runDraft(d); } // restart stalled
  return ch;
}
function tick() {
  prune();
  const now = Date.now();
  for (const c of Object.keys(EVERY)) {
    const failed = state.status[c] && now - (state.tried?.[c] || 0) >= 10 * 60e3; // retry a failed sheet read every 10 min
    const due = now - (state.updated[c] || 0) >= EVERY[c] || failed;
    const empty = !state[c].length && now - (state.updated[c] || 0) > 10 * 60e3;
    if ((c === 'heroes' || c === 'villains') && quiet() && !empty) continue;
    if (due || empty) refresh(c);
  }
}

// ---------- drafts ----------
async function sourceFrom(input) {
  input = String(input || '').trim();
  if (/^https?:\/\/\S+$/.test(input)) { const a = await article(input); return { url: input, title: a.title || '', text: a.text || '', desc: a.desc || '', image: a.image || '', photos: a.photos || [], cands: a.cands || [], site: a.site || hostLabel(input), ok: a.ok && (a.text || '').length > 200 }; }
  return { url: '', title: '', text: input.slice(0, 14000), desc: '', photos: [], ok: input.length > 0, pasted: true };
}
async function writeCaption(d, { prev = '' } = {}) {
  if (CAPTION_SOURCE !== 'xai') { if (!d.caption) { d.status = 'muse'; d.note = MUSE_WAIT; } d.updatedAt = Date.now(); save('drafts'); return; }
  d.status = 'writing'; d.writingSince = Date.now(); d.note = ''; save('drafts');
  try {
    const c = await caption({ title: d.title, sources: d.sources, prev });
    d.caption = c; d.headline = (c.split('\n').find(l => l.trim()) || '').trim(); d.status = 'ready'; d.note = '';
  } catch (e) { d.status = e.code === 'NO_AI' ? 'nokey' : 'error'; d.note = e.message; }
  d.updatedAt = Date.now(); save('drafts');
}
// Fetch the FULL article (never headline-only), then write the caption.
// Only photos clearly about the story (1-4): the article's own main image first, then images naming the headline's people.
function relevantPhotos(d, s, item = {}) {
  const people = [...ROSTER.heroes, ...ROSTER.villains, item.person].filter(Boolean);
  const picks = pick({ title: d.title || s.title || '', people, cands: s.cands || [], text: s.text || '', fallback: item.kind === 'x' ? '' : (item.image || '') });
  d.photoPick = picks.map(p => ({ url: p.url, score: p.score, why: p.why }));
  return picks.map(p => p.url);
}
const lean = s => { const { cands, photos, ...rest } = s; return rest; };
async function runDraft(d) {
  const item = d.item || {};
  d.status = 'writing'; d.writingSince = Date.now(); save('drafts');
  try {
    if (!d.sources.length) {
      if (item.kind === 'x') {
        d.sources.push({ url: item.url, title: `@${item.handle || ''} on X`, text: item.text || '' });
        const link = (String(item.text || '').match(/https?:\/\/\S+/) || [])[0];
        if (link && !/(x|twitter)\.com|t\.co\//.test(link)) { const s = await sourceFrom(link); if (s.ok) { d.sources.push(lean(s)); d.media.push(...relevantPhotos(d, s, item)); } }
      } else if (item.pasted) d.sources.push({ url: '', title: '', text: item.text || '' });
      else {
        const s = await sourceFrom(item.url);
        if (!s.ok && CAPTION_SOURCE !== 'xai') { d.sources.push({ url: item.url, title: item.title || '', text: '', desc: item.summary || '' }); d.media.push(...relevantPhotos(d, s, item)); d.media = [...new Set(d.media)].slice(0, 20); d.status = 'muse'; d.note = MUSE_WAIT; save('drafts'); return; }
        if (!s.ok) { d.status = 'error'; d.note = 'The full article could not be read, so no caption was written. Add a source or write the caption yourself.'; if (item.image) d.media.push(item.image); save('drafts'); return; }
        d.sources.push({ ...lean(s), title: s.title || item.title });
        d.media.push(...relevantPhotos(d, s, item));
      }
      d.media = [...new Set(d.media)].slice(0, 20);
    }
    await writeCaption(d);
  } catch (e) { d.status = 'error'; d.note = e.message; save('drafts'); }
}
const storyKey = it => it.url || it.id || '';
function startDraft(item, extra = {}) {
  const key = storyKey(item);
  const same = key && [...state.drafts, ...state.sheet].find(d => d.key === key);
  if (same) return same; // the same story returns its existing draft
  const d = { id: uid('d'), key, createdAt: Date.now(), updatedAt: Date.now(), kind: item.kind || 'news', src: item.kind === 'x' ? 'X' : (item.src || hostLabel(item.url || '')), title: item.title || (item.text || '').split('\n')[0].slice(0, 160) || 'Untitled post', headline: '', url: item.url || '', from: item.id || '', stats: item.kind === 'x' ? { views: item.views || 0, likes: item.likes || 0, date: item.dateText || '' } : null, item: { ...item }, sources: [], media: item.kind === 'x' && item.image ? [item.image] : [], caption: '', status: 'writing', writingSince: Date.now(), note: '', graphic: '', gstate: null, ...extra };
  state.drafts.unshift(d); save('drafts');
  runDraft(d);
  return d;
}
const COLL = ['drafts', 'posted', 'sheet'];
const findAny = id => { for (const c of COLL) { const d = state[c].find(x => x.id === id); if (d) return [c, d]; } return [null, null]; };
function move(d, from, to, patch = {}) { state[from] = state[from].filter(x => x !== d); Object.assign(d, patch, { movedAt: Date.now() }); state[to].unshift(d); save(from, to); }
function addLinkCard(url, by, a = {}, draftId = '') {
  const isX = /^(?:https?:\/\/)?(?:www\.)?(x|twitter)\.com\//.test(url);
  const l = { id: uid('l'), url, title: a.title || url, summary: (a.desc || '').slice(0, 300), image: a.image || (a.photos || [])[0] || '', src: isX ? 'X' : (a.site || hostLabel(url)), by: String(by || '').slice(0, 40), addedAt: Date.now(), kind: 'link', draftId };
  state.links.unshift(l); save('links'); return l;
}

// ---------- HTTP ----------
function json(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); }
async function body(req, max = 20e6) { const ch = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw new Error('too large'); ch.push(c); } const s = Buffer.concat(ch).toString('utf8'); return s ? JSON.parse(s) : {}; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const keys = () => ({ ai: hasAI(), aiModel: ai.model, captionSource: CAPTION_SOURCE, museBridge: !!process.env.MUSE_BRIDGE_TOKEN, sheetCsv: !!(process.env.SHEET_CSV_URL_TOP3 || process.env.SHEET_CSV_URL_XPOSTS), serviceAccount: !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON, x: !!process.env.X_BEARER_TOKEN, store: store.backend() });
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

// ---------- Muse write-up handoff (bearer token MUSE_BRIDGE_TOKEN) ----------
function bridgeOk(req) {
  const tok = process.env.MUSE_BRIDGE_TOKEN || '', h = String(req.headers.authorization || '');
  const got = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!tok || !got) return false;
  const a = Buffer.from(tok), b = Buffer.from(got);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const tplOf = d => d.gstate ? (d.gstate.tp ? 'TP' : d.gstate.breaking ? 'BREAKING' : 'APN') : 'APN';
function summaryOf(d) {
  const s = d.sources[0] || {};
  const t = (s.desc || '').trim() || (s.text || '').split('\n\n').slice(0, 2).join(' ');
  return t.replace(/\s+/g, ' ').slice(0, 700);
}
async function museApi(req, res, m, seg) {
  if (!process.env.MUSE_BRIDGE_TOKEN) return json(res, 503, { error: 'Muse bridge is not configured' });
  if (!bridgeOk(req)) return json(res, 401, { error: 'Unauthorized' });
  if (m === 'GET' && seg[1] === 'pending') {
    return json(res, 200, { drafts: state.drafts.filter(d => d.status === 'muse' || (!d.caption && d.status !== 'writing')).map(d => ({ id: d.id, headline: d.title, url: d.url, source: d.src, summary: summaryOf(d), postedBy: d.by || '', template: tplOf(d), createdAt: d.createdAt, sources: d.sources.filter(x => x.url).map(x => x.url) })) });
  }
  if (m === 'POST' && seg[1] === 'caption') {
    const b = await body(req, 1e6);
    const d = state.drafts.find(x => x.id === b.id) || state.sheet.find(x => x.id === b.id);
    if (!d) return json(res, 404, { error: 'draft not found' });
    const c = String(b.caption || '').trim(); if (!c) return json(res, 400, { error: 'caption required' });
    d.caption = c.slice(0, 20000); d.headline = (d.caption.split('\n').find(l => l.trim()) || '').trim(); d.status = 'ready'; d.note = ''; d.captionBy = 'muse'; d.updatedAt = Date.now();
    save('drafts', 'sheet'); return json(res, 200, { ok: true, id: d.id, words: words(d.caption) });
  }
  return json(res, 404, { error: 'not found' });
}

async function api(req, res, p, q) {
  const m = req.method, seg = p.split('/').filter(Boolean).slice(1);
  if (m === 'GET' && p === '/api/state') { prune(); return json(res, 200, pub()); }
  if (m === 'GET' && p === '/api/health') return json(res, 200, { ok: true, keys: keys(), updated: state.updated, status: state.status, roster: ROSTER });
  if (m === 'GET' && p === '/api/img') return imgProxy(res, q.get('u') || '');
  if (seg[0] === 'muse') return museApi(req, res, m, seg);
  if (m !== 'GET' && req.headers['x-muse-fb'] !== '1') return json(res, 403, { error: 'Forbidden' });
  const b = m === 'POST' ? await body(req) : {};

  if (m === 'POST' && p === '/api/settings') { if (['dark', 'light'].includes(b.theme)) state.settings.theme = b.theme; save('settings'); return json(res, 200, state.settings); }
  if (m === 'POST' && p === '/api/refresh') { const cols = b.col && b.col !== 'all' ? [b.col] : Object.keys(EVERY); await Promise.all(cols.filter(c => EVERY[c]).map(c => refresh(c))); return json(res, 200, pub()); }
  if (m === 'POST' && p === '/api/restore') {
    let n = 0;
    // merge: add items the server is missing (by id); never overwrite what is already here
    for (const k of ['drafts', 'posted', 'sheet', 'links']) if (Array.isArray(b[k]) && b[k].length) {
      const have = new Set(state[k].map(x => x.id)); const add = b[k].filter(x => x && x.id && !have.has(x.id));
      if (add.length) { state[k] = [...state[k], ...add].sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0)).slice(0, 500); save(k); n++; }
    }
    if (b.settings && n) { state.settings = { ...state.settings, ...b.settings }; save('settings'); }
    return json(res, 200, { restored: n, ...pub() });
  }
  // Start Post from a card
  if (m === 'GET' && p === '/api/drafts') return json(res, 200, { drafts: state.drafts }); // drafts-only poll while write-ups are pending
  if (m === 'POST' && p === '/api/drafts') {
    const it = b.item; if (!it) return json(res, 400, { error: 'item required' });
    if (it.kind === 'x' && state.posted.some(x => x.key === storyKey(it))) return json(res, 409, { error: 'This post has already been posted.' });
    return json(res, 200, startDraft(it));
  }
  // No Link: instant blank draft
  if (m === 'POST' && p === '/api/blank') { const d = { id: uid('d'), key: '', createdAt: Date.now(), updatedAt: Date.now(), kind: 'blank', src: '', title: 'Untitled post', headline: '', url: '', sources: [], media: [], caption: '', status: 'blank', note: '', graphic: '', gstate: null, by: String(b.by || '').slice(0, 40) }; state.drafts.unshift(d); save('drafts'); return json(res, 200, d); }
  // Link pop-up "Post from a Link": a link OR pasted text, submitter name required
  if (m === 'POST' && p === '/api/links') {
    const input = String(b.input || '').trim(), by = String(b.by || '').trim();
    if (!by) return json(res, 400, { error: 'Enter your name.' });
    if (!input) return json(res, 400, { error: 'Paste a link or the article text.' });
    if (/^https?:\/\/\S+$/.test(input)) {
      const a = await article(input);
      const d = startDraft({ kind: 'link', url: input, title: a.title || input, image: a.image, src: a.site || hostLabel(input) }, { by });
      if (!state.links.some(l => l.url === input)) addLinkCard(input, by, a, d.id);
      return json(res, 200, d);
    }
    if (input.length < 40) return json(res, 400, { error: 'Paste the full article text (a few sentences at least).' });
    return json(res, 200, startDraft({ kind: 'pasted', pasted: true, id: 'txt|' + crypto.createHash('sha1').update(input).digest('hex').slice(0, 12), title: input.split(/[.!?\n]/)[0].slice(0, 140), text: input }, { by }));
  }
  if (seg[0] === 'links' && m === 'DELETE') { state.links = state.links.filter(l => l.id !== seg[1]); save('links'); return json(res, 200, { ok: true }); } // card only; the draft stays

  if (seg[0] === 'drafts' && seg[1]) {
    const [coll, d] = findAny(seg[1]); if (!d) return json(res, 404, { error: 'draft not found' });
    const act = seg[2] || '';
    if (m === 'DELETE' && !act) { state[coll] = state[coll].filter(x => x !== d); save(coll); return json(res, 200, { ok: true }); }
    if (m === 'POST' && !act) { if (typeof b.caption === 'string') { d.caption = b.caption.slice(0, 20000); d.headline = (d.caption.split('\n').find(l => l.trim()) || '').trim(); } if (d.status !== 'writing') { d.status = 'ready'; d.note = ''; } d.updatedAt = Date.now(); save(coll); return json(res, 200, d); }
    if (m === 'POST' && act === 'source') {
      const s = await sourceFrom(b.input);
      if (!s.ok) return json(res, 422, { error: 'That source could not be read.' }); // caption unchanged
      d.sources.push(lean(s)); { const prevPick = d.photoPick || []; const add = relevantPhotos(d, s, {}).filter(u => !d.media.includes(u)); d.photoPick = [...prevPick, ...(d.photoPick || [])].slice(0, 8); d.media = [...d.media, ...add].slice(0, 20); }
      if (d.kind === 'blank' && s.url && !d.url) { d.url = s.url; d.key = s.url; if (d.title === 'Untitled post' && s.title) d.title = s.title; if (!state.links.some(l => l.url === s.url)) addLinkCard(s.url, b.by || d.by, s, d.id); }
      save(coll); writeCaption(d, { prev: d.caption }); return json(res, 200, d);
    }
    if (m === 'POST' && act === 'repick') { // re-run story-relevant photo picking from the draft's source page(s)
      const url = d.url || d.sources.find(x => x.url)?.url; if (!url) return json(res, 422, { error: 'no source link' });
      const s = await sourceFrom(url); const before = d.media.slice();
      const picks = relevantPhotos(d, s, d.item || {});
      if (picks.length) { d.media = picks; if (d.autoGraphic || !d.graphic) { d.graphic = ''; d.gstate = null; d.autoGraphic = false; } }
      d.updatedAt = Date.now(); save(coll); return json(res, 200, { id: d.id, before: before.length, picks: d.photoPick });
    }
    if (m === 'POST' && act === 'media') {
      if (Array.isArray(b.add)) for (const u of b.add) { if (typeof u === 'string' && (/^https?:\/\//.test(u) || (/^data:(image|video)\//.test(u) && u.length < 8e6)) && d.media.length < 20) d.media.push(u); }
      if (Number.isInteger(b.remove)) d.media.splice(b.remove, 1);
      save(coll); return json(res, 200, d);
    }
    if (m === 'POST' && act === 'graphic') { // attach / replace / remove the graphic + maker state
      if (b.graphic === null) { d.graphic = ''; } else if (typeof b.graphic === 'string' && /^data:image\//.test(b.graphic) && b.graphic.length < 6e6) { if (b.auto && d.graphic) return json(res, 200, d); d.graphic = b.graphic; }
      if (b.gstate && typeof b.gstate === 'object') d.gstate = b.gstate;
      if (b.auto) d.autoGraphic = true;
      save(coll); return json(res, 200, d);
    }
    if (m === 'POST' && act === 'post') { const acct = ['APN', 'TP', 'CK'].includes(b.account) ? b.account : ''; if (!acct) return json(res, 400, { error: 'Pick an account' }); move(d, coll, 'posted', { account: acct, postedAt: Date.now() }); return json(res, 200, d); }
    if (m === 'POST' && act === 'unpost') { move(d, coll, 'drafts', { account: '', postedAt: 0 }); return json(res, 200, d); }
    if (m === 'POST' && act === 'sheet') { move(d, coll, 'sheet'); return json(res, 200, d); }
    if (m === 'POST' && act === 'to-drafts') { move(d, coll, 'drafts'); return json(res, 200, d); }
    if (m === 'POST' && act === 'retry') { runDraft(d); return json(res, 200, d); }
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
server.listen(PORT, process.env.HOST || '0.0.0.0', () => { log(`muse.fb on :${PORT} · store=${store.backend()} · captions=${CAPTION_SOURCE} · ai=${hasAI()} · quiet=${quiet()}`); tick(); setInterval(tick, 60e3); });
