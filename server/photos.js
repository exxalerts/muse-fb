// Story-relevant photo picking: the article's own lead image first, then only images that are clearly about
// the people/topic in the headline. Logos, icons, ads, author headshots, tiny images and related-story thumbnails are dropped.
import { decode } from './news.js';

const strip = s => decode(String(s || '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const abs = (u, base) => { try { return new URL(u, base).href; } catch { return ''; } };
const STOP = new Set('the a an and or but of to in on at for with from by as is are was were be been has have had it its this that these those after before over under into about against amid says said say new news his her their they them he she who what why how when where will would could should not no yes just than then more most up out off all any some via vs report reports video watch live update updates'.split(' '));
const BAD_URL = /logo|icon|sprite|avatar|pixel|placeholder|default[-_]?(image|img|thumb|share)|fallback|blank|spacer|badge|favicon|author|byline|headshot|mugshot-author|newsletter|promo|banner-ad|advert|sponsor|1x1|transparent|\.svg(\?|$)|\.gif(\?|$)/i;
const BAD_CTX = /class=["'][^"']*(related|recommend|more-stories|more_stories|read-?more|trending|popular|most-read|sidebar|teaser|promo|newsletter|author|byline|avatar|advert|\bad-|ad_slot|sponsor|footer|header|nav|menu|outbrain|taboola|carousel|widget|social|share|thumbnail-list|card)/i;

const sizeHint = (u, tag = '') => {
  const a = tag.match(/\bwidth=["']?(\d+)/i); if (a) return Number(a[1]);
  const q = u.match(/[?&](?:w|width|resize|imwidth|size)=(\d+)/i); if (q) return Number(q[1]);
  const d = u.match(/[-_](\d{2,4})x(\d{2,4})(?=[._-])/); if (d) return Number(d[1]);
  return 0;
};
const baseKey = u => u.split('?')[0].replace(/[-_]\d{2,4}x\d{2,4}(?=\.)/, '').replace(/-e\d{10,}(?=\.|$)/, '').toLowerCase();

// Collect image candidates with the context needed to judge relevance.
export function candidates(html, base, ogImage, ogAlt = '') {
  const out = [];
  const push = c => { if (!c.url || !/^https?:/.test(c.url) || BAD_URL.test(c.url)) return; out.push(c); };
  if (ogImage) push({ url: ogImage, main: true, alt: ogAlt, caption: '', near: '', w: sizeHint(ogImage) });
  for (const m of html.matchAll(/"image"\s*:\s*(?:\{[^}]*?"url"\s*:\s*"([^"]+)"|"([^"]+)"|\[\s*"([^"]+)")/g)) { const u = abs((m[1] || m[2] || m[3]).replace(/\\\//g, '/'), base); push({ url: u, lead: true, alt: '', caption: '', near: '', w: sizeHint(u) }); }
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const pIdx = [...body.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)].filter(m => strip(m[0]).length > 60).map(m => m.index);
  const first = pIdx[0] ?? 0, last = pIdx[pIdx.length - 1] ?? body.length;
  const host = (() => { try { return new URL(base).hostname; } catch { return ''; } })();
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0], at = m.index;
    let src = (tag.match(/\b(?:data-src|data-lazy-src|data-original)=["']([^"']+)["']/i) || tag.match(/\bsrc=["']([^"']+)["']/i) || [])[1] || '';
    const ss = (tag.match(/\b(?:data-srcset|srcset)=["']([^"']+)["']/i) || [])[1];
    if (ss) { const best = ss.split(',').map(x => x.trim().split(/\s+/)).map(([u, w]) => ({ u, w: parseInt(w) || 0 })).sort((a, b) => b.w - a.w)[0]; if (best?.u) src = best.u; }
    if (!src || /^data:/.test(src)) continue;
    const url = abs(decode(src), base);
    const alt = decode((tag.match(/\balt=["']([^"']*)["']/i) || [])[1] || '');
    const before = body.slice(Math.max(0, at - 700), at), after = body.slice(at, at + 1200);
    const cap = (after.match(/<figcaption[\s\S]*?<\/figcaption>/i) || [''])[0];
    // inside a link to another page = related-story thumbnail
    const lastA = before.lastIndexOf('<a '), lastClose = before.lastIndexOf('</a>');
    let linked = false;
    if (lastA > lastClose) { const href = (before.slice(lastA).match(/href=["']([^"']+)["']/i) || [])[1] || ''; const h = abs(href, base); linked = !!h && h.split('#')[0] !== base.split('#')[0] && !/\.(jpe?g|png|webp)(\?|$)/i.test(h); }
    const ctxTags = before.slice(-400).match(/<(div|section|aside|li|figure|a|ul|nav|header|footer)\b[^>]*>/gi) || [];
    const badCtx = ctxTags.some(t => BAD_CTX.test(t)) || /<aside\b/i.test(before.slice(-400)) && !/<\/aside>/i.test(before.slice(-400));
    push({ url, alt, caption: strip(cap), near: strip(before.slice(-300) + ' ' + after.slice(0, 400)).slice(0, 500), w: sizeHint(url, tag), inBody: at > first - 4000 && at < last + 500, linked, badCtx, offsite: !!host && !url.includes(host.split('.').slice(-2).join('.')) && !/cdn|img|image|media|static|cloudfront|akamai|wp\.com/i.test(url) });
    if (out.length > 80) break;
  }
  return out;
}

// Names and keywords of the headline. people: roster names to look for.
function topic(title, people = [], text = '') {
  const t = decode(title || '').replace(/[’']s\b/g, '');
  const names = new Set();
  for (const p of people) { const parts = p.split(/\s+/); const lastN = parts[parts.length - 1]; if (new RegExp(`\\b${lastN}\\b`, 'i').test(t)) names.add(lastN.toLowerCase()); }
  const words = t.split(/[^A-Za-z\u00C0-\u024F-]+/).filter(Boolean);
  // other proper nouns: capitalized in the headline AND capitalized mid-sentence in the article (so Title Case words like "Probe" don't count)
  words.forEach(w => { if (/^[A-Z][a-z]+/.test(w) && w.length >= 4 && !STOP.has(w.toLowerCase()) && new RegExp(`[a-z,] ${w}\\b`).test(text)) names.add(w.toLowerCase()); });
  const keys = words.map(w => w.toLowerCase()).filter(w => w.length >= 4 && !STOP.has(w) && !names.has(w));
  return { people: [...people].map(p => p.split(/\s+/).pop().toLowerCase()).filter(n => names.has(n)), names: [...names], keys: [...new Set(keys)] };
}

const has = (txt, w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(txt);

// Score and pick 1-4 clearly relevant photos. Returns [{url, score, why}].
export function pick({ title, people = [], cands = [], fallback = '', text = '' }) {
  const T = topic(title, people, text);
  const seen = new Map();
  for (const c of cands) {
    const why = [];
    if (c.w && c.w < 400) continue; // tiny
    if (c.linked || c.badCtx || c.offsite) continue; // related-story thumbs, ads, author boxes, widgets
    const file = decodeURIComponent(c.url.split('?')[0].split('/').pop() || '').replace(/[-_.]+/g, ' ');
    const strong = `${c.alt} ${c.caption}`;
    let s = 0;
    if (c.main) { s += 6; why.push('article main image (og:image)'); } else if (c.lead) { s += 4; why.push('article lead image'); }
    let nameHit = 0;
    for (const n of T.names) {
      const person = T.people.includes(n) ? 2 : 0;
      if (has(strong, n)) { s += 4 + person; nameHit++; why.push(`"${n}" in alt/caption`); }
      else if (has(file, n)) { s += 3 + person; nameHit++; why.push(`"${n}" in filename`); }
      else if (c.inBody && has(c.near, n)) { s += 1; why.push(`"${n}" in nearby text`); }
    }
    let k = 0; for (const w of T.keys) if (k < 3 && (has(strong, w) || has(file, w))) { s += 1; k++; why.push(`keyword "${w}"`); }
    if (c.inBody) { s += 1; why.push('inside the article body'); }
    const clear = c.main || c.lead ? true : nameHit > 0 && (c.inBody || has(strong, T.names[0] || '~'));
    if (!clear) continue;
    const key = baseKey(c.url), prev = seen.get(key);
    if (!prev || s > prev.score || (c.main && !prev.main)) seen.set(key, { url: c.url, score: s, why: why.join(', '), main: !!c.main, lead: !!c.lead, nameHit });
  }
  let list = [...seen.values()];
  // a lead/main image that repeats the og:image under another URL is already covered by dedupe; keep at most one non-name lead image
  const mains = list.filter(x => x.main || x.lead).sort((a, b) => b.score - a.score);
  const others = list.filter(x => !x.main && !x.lead && x.nameHit > 0).sort((a, b) => b.score - a.score);
  list = [...mains.slice(0, 1), ...others, ...mains.slice(1).filter(x => x.nameHit > 0)].slice(0, 4);
  if (!list.length && fallback) list = [{ url: fallback, score: 1, why: 'feed photo for this story (no article image could be read)' }];
  return list;
}
