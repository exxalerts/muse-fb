// X post feeds for Top 3 (sheet tab "X 4 Hours") and the X Posts column (sheet tab "X 36 Hours").
// Sources, in order: SHEET_CSV_URL_TOP3 / SHEET_CSV_URL_XPOSTS (any CSV URL, e.g. a "Publish to web" link),
// a Google service account (GOOGLE_SERVICE_ACCOUNT_JSON) with read access to SHEET_ID, the public gviz CSV export,
// and finally the X API (X_BEARER_TOKEN) reading X_ACCOUNTS directly.
import crypto from 'node:crypto';
import { get } from './news.js';

export const SHEET_ID = process.env.SHEET_ID || '1KiLtMpKOolQgCW152AJhrSbsAgPD6KsfDKlwtizFjJI';
export const TABS = { top3: process.env.SHEET_TAB_TOP3 || 'X 4 Hours', xposts: process.env.SHEET_TAB_XPOSTS || 'X 36 Hours' };
const CSV_ENV = { top3: 'SHEET_CSV_URL_TOP3', xposts: 'SHEET_CSV_URL_XPOSTS' };

export function parseCsv(s) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}

let saToken = { v: '', exp: 0 };
async function serviceToken() {
  if (saToken.exp > Date.now() + 60e3) return saToken.v;
  const sa = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const jwt = unsigned + '.' + crypto.sign('RSA-SHA256', Buffer.from(unsigned), sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}` });
  const d = await r.json(); if (!d.access_token) throw new Error('service account: ' + (d.error_description || d.error));
  saToken = { v: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 }; return saToken.v;
}

async function sheetRows(which) {
  const csvUrl = process.env[CSV_ENV[which]];
  if (csvUrl) { const r = await get(csvUrl); if (!r.ok) throw new Error(`${CSV_ENV[which]} returned HTTP ${r.status}`); return { rows: parseCsv(r.data), via: 'csv url' }; }
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    const t = await serviceToken();
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(`'${TABS[which]}'`)}`, { headers: { Authorization: 'Bearer ' + t } });
    const d = await r.json(); if (!r.ok) throw new Error('Sheets API: ' + (d.error?.message || r.status));
    return { rows: d.values || [], via: 'service account' };
  }
  const r = await get(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(TABS[which])}`);
  if (r.ok && !/^\s*<!DOCTYPE/i.test(r.data)) return { rows: parseCsv(r.data), via: 'public sheet' };
  throw new Error(`sheet "${TABS[which]}" is not public (HTTP ${r.status})`);
}

const num = v => { const s = String(v || '').replace(/[, ]/g, '').toUpperCase(); const m = s.match(/^([\d.]+)([KMB])?$/); if (!m) return Number(s) || 0; return Number(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2]] || 1); };
export function rowsToPosts(rows) {
  if (!rows.length) return [];
  const head = rows[0].map(h => String(h).toLowerCase().trim());
  const find = (...res) => { for (const re of res) { const i = head.findIndex(h => re.test(h)); if (i >= 0) return i; } return -1; };
  const c = {
    text: find(/^headline/, /^(text|tweet|post|content|body|full.?text)/, /text|tweet|content/),
    url: find(/^(url|link|tweet.?url|post.?url)$/, /url|link/),
    name: find(/^(name|author|display)/, /author.?name|display/),
    handle: find(/x account|account|handle|screen|username|^user$/),
    views: find(/view|impression/), likes: find(/like|favou?rite/), reposts: find(/retweet|repost/),
    date: find(/^(date|time|created|posted|timestamp)/, /date|time|created/),
    image: find(/image|photo|media/), rank: find(/^(rank|#|no\.?)$/),
  };
  const hasHead = c.text >= 0 || c.url >= 0;
  const data = hasHead ? rows.slice(1) : rows;
  const at = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  return data.map((r, k) => {
    const url = hasHead ? at(r, c.url) : (r.find(x => /https?:\/\/(x|twitter)\.com\//.test(x)) || '');
    const text = hasHead ? at(r, c.text) : (r.slice().sort((a, b) => String(b).length - String(a).length)[0] || '');
    let handle = at(r, c.handle).replace(/^@/, '') || (url.match(/(?:x|twitter)\.com\/([^/]+)\/status/) || [])[1] || '';
    const dateText = at(r, c.date), ts = Date.parse(dateText.replace(' - ', ' ')) || 0;
    return { id: 'x|' + ((url.match(/status\/(\d+)/) || [])[1] || url || k), kind: 'x', text, url, name: at(r, c.name) || handle, handle, views: num(at(r, c.views)), likes: num(at(r, c.likes)), reposts: num(at(r, c.reposts)), ts, dateText, image: at(r, c.image), rank: Number(at(r, c.rank)) || 0 };
  }).filter(p => p.text || p.url);
}

// X API fallback (own bearer token only).
async function xApi(which) {
  const tok = process.env.X_BEARER_TOKEN; if (!tok) return null;
  const accounts = (process.env.X_ACCOUNTS || 'EricLDaugh').split(',').map(s => s.trim()).filter(Boolean);
  const hours = which === 'top3' ? 4 : 36;
  const q = '(' + accounts.map(a => 'from:' + a).join(' OR ') + ') -is:retweet -is:reply';
  const u = `https://api.x.com/2/tweets/search/recent?query=${encodeURIComponent(q)}&max_results=100&start_time=${new Date(Date.now() - hours * 3600e3).toISOString()}&tweet.fields=created_at,public_metrics,attachments&expansions=author_id,attachments.media_keys&user.fields=name,username,profile_image_url&media.fields=url,preview_image_url`;
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + tok } }); const d = await r.json();
  if (!r.ok) throw new Error('X API ' + r.status + ': ' + (d.detail || d.title || ''));
  const users = Object.fromEntries((d.includes?.users || []).map(x => [x.id, x])), media = Object.fromEntries((d.includes?.media || []).map(m => [m.media_key, m]));
  return (d.data || []).map(t => { const u2 = users[t.author_id] || {}; const m = media[t.attachments?.media_keys?.[0]] || {}; return { id: 'x|' + t.id, kind: 'x', text: t.text, url: `https://x.com/${u2.username}/status/${t.id}`, name: u2.name || '', handle: u2.username || '', avatar: u2.profile_image_url || '', views: t.public_metrics?.impression_count || 0, likes: t.public_metrics?.like_count || 0, reposts: t.public_metrics?.retweet_count || 0, ts: Date.parse(t.created_at), image: m.url || m.preview_image_url || '' }; });
}

export async function loadX(which) {
  const max = which === 'top3' ? 3 : 15;
  const order = (posts, sheet) => (sheet ? posts : posts.sort((a, b) => b.views - a.views || b.likes - a.likes)).slice(0, max).map((p, i) => ({ ...p, rank: p.rank || i + 1 })); // sheet order is kept as-is
  let err = '';
  try { const { rows, via } = await sheetRows(which); return { items: order(rowsToPosts(rows), true), via }; } catch (e) { err = e.message; }
  try { const x = await xApi(which); if (x) return { items: order(x), via: 'X API' }; } catch (e) { err += '; ' + e.message; }
  throw new Error(err + ' — set SHEET_CSV_URL_' + (which === 'top3' ? 'TOP3' : 'XPOSTS') + ', GOOGLE_SERVICE_ACCOUNT_JSON or X_BEARER_TOKEN');
}
