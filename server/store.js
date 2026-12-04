// muse.fb persistence: Render Key Value (Redis-compatible) when REDIS_URL is set, otherwise data/*.json on disk.
// Everything lives in one in-memory state object; each top-level key is saved as its own JSON value.
import net from 'node:net';
import tls from 'node:tls';
import fs from 'node:fs';
import path from 'node:path';

const PREFIX = 'musefb:';
const url = process.env.REDIS_URL || process.env.KEY_VALUE_URL || '';
let dir = '';
export const backend = () => (url && kvOk ? 'keyvalue' : 'file');
let kvOk = !!url;

export const state = {
  settings: { theme: 'dark', linkMode: true },
  drafts: [],      // newest first
  posted: [],      // { id, title, url, image, src, markers:[], at }
  sheet: [],       // spreadsheet rows
  links: [],       // { id, url, title, image, src, by, addedAt, summary }
  heroes: [], villains: [], xposts: [], top3: [],
  updated: { heroes: 0, villains: 0, xposts: 0, top3: 0 },
  status: { heroes: '', villains: '', xposts: '', top3: '' },
};
const KEYS = Object.keys(state);

// ---- tiny RESP client ----
let sock = null, buf = Buffer.alloc(0), waiting = [];
const encode = a => '*' + a.length + '\r\n' + a.map(x => { const s = String(x); return '$' + Buffer.byteLength(s) + '\r\n' + s + '\r\n'; }).join('');
function parse(b, i = 0) {
  const nl = b.indexOf('\r\n', i); if (nl < 0) return null;
  const t = String.fromCharCode(b[i]), line = b.toString('utf8', i + 1, nl);
  if (t === '+') return [line, nl + 2];
  if (t === '-') return [new Error(line), nl + 2];
  if (t === ':') return [Number(line), nl + 2];
  if (t === '$') { const n = Number(line); if (n < 0) return [null, nl + 2]; if (b.length < nl + 4 + n) return null; return [b.toString('utf8', nl + 2, nl + 2 + n), nl + 4 + n]; }
  if (t === '*') { const n = Number(line); if (n < 0) return [null, nl + 2]; const out = []; let j = nl + 2; for (let k = 0; k < n; k++) { const r = parse(b, j); if (!r) return null; out.push(r[0]); j = r[1]; } return [out, j]; }
  return [new Error('bad reply'), b.length];
}
function connect() {
  return new Promise((resolve, reject) => {
    const u = new URL(url), opts = { host: u.hostname, port: Number(u.port) || 6379 };
    const s = u.protocol === 'rediss:' ? tls.connect({ ...opts, servername: u.hostname }) : net.connect(opts);
    s.setTimeout(15000, () => s.destroy(new Error('Key Value timeout')));
    s.once(u.protocol === 'rediss:' ? 'secureConnect' : 'connect', async () => {
      s.setTimeout(0); sock = s;
      try { if (u.password) await cmd(u.username ? ['AUTH', decodeURIComponent(u.username), decodeURIComponent(u.password)] : ['AUTH', decodeURIComponent(u.password)]); resolve(); } catch (e) { reject(e); }
    });
    s.on('data', d => { buf = Buffer.concat([buf, d]); for (;;) { const r = parse(buf); if (!r) break; buf = buf.subarray(r[1]); const w = waiting.shift(); if (w) (r[0] instanceof Error ? w.reject(r[0]) : w.resolve(r[0])); } });
    const fail = e => { if (sock === s) sock = null; buf = Buffer.alloc(0); const w = waiting; waiting = []; w.forEach(x => x.reject(e)); reject(e); };
    s.on('error', fail); s.on('close', () => fail(new Error('Key Value closed')));
  });
}
async function cmd(args) { if (!sock) await connect(); return new Promise((resolve, reject) => { waiting.push({ resolve, reject }); sock.write(encode(args)); }); }

export async function init(dataDir) {
  dir = dataDir; fs.mkdirSync(dir, { recursive: true });
  for (const k of KEYS) { try { state[k] = JSON.parse(fs.readFileSync(path.join(dir, k + '.json'), 'utf8')); } catch { /* none */ } }
  if (!url) { console.log('store: file (no REDIS_URL)'); return; }
  try {
    const vals = await cmd(['MGET', ...KEYS.map(k => PREFIX + k)]);
    KEYS.forEach((k, i) => { if (vals[i]) { try { state[k] = JSON.parse(vals[i]); } catch { /* skip */ } } });
    console.log('store: Key Value connected');
  } catch (e) { kvOk = false; console.warn('store: Key Value unavailable, using files:', e.message); }
  state.settings = { theme: 'dark', linkMode: true, ...state.settings };
}

const timers = {};
export function save(...keys) {
  for (const k of keys) {
    clearTimeout(timers[k]);
    timers[k] = setTimeout(async () => {
      const v = JSON.stringify(state[k]);
      try { fs.writeFileSync(path.join(dir, k + '.json'), v); } catch { /* best effort */ }
      if (url) { try { await cmd(['SET', PREFIX + k, v]); kvOk = true; } catch (e) { kvOk = false; console.warn('store save', k, e.message); } }
    }, 300);
  }
}
