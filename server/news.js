// News fetching: per-person news search (Bing News RSS for direct links + photos, Google News RSS as backup),
// article metadata (og:image, title, description), full article text for captions, and photos for the media carousel.
import dns from 'node:dns';
try { dns.setDefaultResultOrder('ipv4first'); } catch { /* */ }
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export async function get(url, { timeout = 15000, accept = '*/*' } = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'en-US,en;q=0.9' } });
    const data = await r.text();
    return { ok: r.ok, status: r.status, data, url: r.url };
  } catch (e) { return { ok: false, status: 0, data: '', error: e.message }; } finally { clearTimeout(t); }
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
export function decode(s = '') {
  return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (m, e) => { if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); } return ENT[e.toLowerCase()] ?? m; });
}
const strip = s => decode(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (x, n) => { const m = x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, 'i')); return m ? m[1] : ''; };

export function parseRss(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const x = m[0];
    let link = decode(tag(x, 'link')).trim();
    const bing = link.match(/[?&]url=([^&]+)/); if (/bing\.com\/news\/apiclick/.test(link) && bing) link = decodeURIComponent(bing[1]);
    let image = decode(tag(x, 'News:Image')).trim();
    if (image) image = image.replace(/^http:/, 'https:') + '&w=700&h=393&c=14';
    const media = x.match(/<media:(?:content|thumbnail)[^>]*url="([^"]+)"/i); if (!image && media) image = decode(media[1]);
    const src = strip(tag(x, 'News:Source')) || strip(tag(x, 'source'));
    let title = strip(tag(x, 'title'));
    if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
    out.push({ title, link, desc: strip(tag(x, 'description')).slice(0, 400), ts: Date.parse(strip(tag(x, 'pubDate'))) || Date.now(), image, src });
  }
  return out;
}

export function metaTag(html, names) {
  for (const n of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${n}["']`, 'i');
    const m = html.match(re1) || html.match(re2); if (m) return decode(m[1]).trim();
  }
  return '';
}
const abs = (u, base) => { try { return new URL(u, base).href; } catch { return ''; } };

// Fetch an article page: title, og:image, description, site name, paragraphs and photos.
export async function article(url) {
  const r = await get(url, { accept: 'text/html,application/xhtml+xml' });
  if (!r.ok || !r.data) return { ok: false, url, error: r.error || 'HTTP ' + r.status };
  const html = r.data, base = r.url || url;
  const title = metaTag(html, ['og:title', 'twitter:title']) || strip(tag(html, 'title'));
  const image = abs(metaTag(html, ['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'twitter:image:src']), base);
  const desc = metaTag(html, ['og:description', 'description', 'twitter:description']);
  const site = metaTag(html, ['og:site_name']) || hostLabel(base);
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const paras = [];
  for (const m of body.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)) { const t = strip(m[0]); if (t.length > 60 && !/cookie|subscribe|newsletter|all rights reserved|sign up/i.test(t)) paras.push(t); if (paras.length >= 60) break; }
  const photos = [];
  const add = u => { u = abs(u, base); if (u && /^https?:/.test(u) && !/logo|icon|sprite|avatar|pixel|\.svg|\.gif|1x1/i.test(u) && !photos.includes(u)) photos.push(u); };
  if (image) add(image);
  for (const m of html.matchAll(/"image"\s*:\s*(?:\{[^}]*?"url"\s*:\s*"([^"]+)"|"([^"]+)"|\[\s*"([^"]+)")/g)) add((m[1] || m[2] || m[3]).replace(/\\\//g, '/'));
  for (const m of body.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>/gi)) { if (/width=["']?(\d+)/i.test(m[0]) && Number(m[0].match(/width=["']?(\d+)/i)[1]) < 300) continue; add(decode(m[1])); if (photos.length >= 12) break; }
  return { ok: true, url: base, title: decode(title), image, desc, site, text: paras.join('\n\n').slice(0, 14000), photos: photos.slice(0, 12) };
}
export const hostLabel = u => { try { return new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0].toUpperCase(); } catch { return 'WEB'; } };

// News about one person in the last day. Bing News gives the publisher URL and a photo;
// Google News RSS is the backup (its links can't be resolved to photos from a cloud host, so those need og:image from a direct link).
export async function searchPerson(name, hours = 24) {
  const cut = Date.now() - hours * 3600e3, q = encodeURIComponent(`"${name}"`);
  let items = [];
  const b = await get(`https://www.bing.com/news/search?q=${q}&format=rss&qft=sortbydate%3d%221%22`);
  if (b.ok) items = parseRss(b.data);
  if (!items.length) { const g = await get(`https://news.google.com/rss/search?q=${q}+when:1d&hl=en-US&gl=US&ceid=US:en`); if (g.ok) items = parseRss(g.data); }
  const last = name.split(/\s+/).pop().toLowerCase();
  return items.filter(i => i.ts >= cut && i.ts <= Date.now() + 6e5 && (i.title + ' ' + i.desc).toLowerCase().includes(last)).map(i => ({ ...i, person: name }));
}
