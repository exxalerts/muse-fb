// Graphic maker: 1080x1350 canvas, Single / Split / Triple / Quad layouts, BREAKING / Inset / TP Post templates.
(() => {
const W = 1080, H = 1350, RED = '#d92323', HEAD = 430, LINE = 8;
const $ = s => document.querySelector(s);
const G = { tpl: 'tp', layout: 'single', text: '', photos: [], slots: [], active: 0, draftId: '' };
const cache = new Map();
const N = () => G.tpl === 'inset' ? 2 : { single: 1, split: 2, triple: 3, quad: 4 }[G.layout];
const proxied = u => (u.startsWith('data:') || u.startsWith('blob:') ? u : '/api/img?u=' + encodeURIComponent(u));
function loadImg(src) {
  if (cache.has(src)) return cache.get(src);
  const p = new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = proxied(src); });
  cache.set(src, p); return p;
}
function rects() {
  if (G.tpl === 'inset') return [{ x: 0, y: 0, w: W, h: H }, { x: 610, y: 70, w: 400, h: 400, inset: true }];
  const a = G.tpl === 'tp' ? { x: 0, y: HEAD, w: W, h: H - HEAD } : { x: 0, y: 0, w: W, h: H };
  const { x, y, w, h } = a, hw = w / 2, hh = h / 2;
  return { single: [a], split: [{ x, y, w: hw, h }, { x: x + hw, y, w: hw, h }], triple: [{ x, y, w: hw, h }, { x: x + hw, y, w: hw, h: hh }, { x: x + hw, y: y + hh, w: hw, h: hh }], quad: [{ x, y, w: hw, h: hh }, { x: x + hw, y, w: hw, h: hh }, { x, y: y + hh, w: hw, h: hh }, { x: x + hw, y: y + hh, w: hw, h: hh }] }[G.layout];
}
function slot(i) { return (G.slots[i] ||= { src: '', zoom: 1, ox: 0, oy: 0 }); }
function cover(ctx, im, r, s) {
  const k = Math.max(r.w / im.width, r.h / im.height) * s.zoom, dw = im.width * k, dh = im.height * k;
  const mx = (dw - r.w) / 2, my = (dh - r.h) / 2; s.ox = Math.max(-mx, Math.min(mx, s.ox)); s.oy = Math.max(-my, Math.min(my, s.oy));
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.drawImage(im, r.x + (r.w - dw) / 2 + s.ox, r.y + (r.h - dh) / 2 + s.oy, dw, dh); ctx.restore();
}
function wrap(ctx, text, maxW) {
  const out = []; for (const para of String(text).split('\n')) { let line = ''; for (const w of para.split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); } return out;
}
function fit(ctx, text, font, maxW, maxH, big, small, lh = 1.06) {
  for (let s = big; s >= small; s -= 2) { ctx.font = font.replace('$', s); const lines = wrap(ctx, text, maxW); if (lines.length * s * lh <= maxH) return { lines, s, lh }; }
  ctx.font = font.replace('$', small); return { lines: wrap(ctx, text, maxW), s: small, lh };
}
function shadowText(ctx, t, x, y) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 8; ctx.fillText(t, x, y); ctx.restore(); }
async function draw() {
  const c = $('#gc'), ctx = c.getContext('2d');
  try { await Promise.all([document.fonts.load('800 72px "League Spartan"'), document.fonts.load('900 60px "Roboto Condensed"')]); } catch { }
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const rs = rects();
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i], s = slot(i);
    ctx.fillStyle = '#e9e6df'; ctx.fillRect(r.x, r.y, r.w, r.h);
    const im = s.src ? await loadImg(s.src) : null;
    if (im) cover(ctx, im, r, s); else { ctx.fillStyle = '#9a958c'; ctx.font = '700 34px "Roboto Condensed",sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Photo ' + (i + 1), r.x + r.w / 2, r.y + r.h / 2); ctx.textAlign = 'left'; }
    if (r.inset) { ctx.lineWidth = 12; ctx.strokeStyle = RED; ctx.strokeRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12); }
  }
  if (G.tpl !== 'inset' && rs.length > 1) { ctx.lineWidth = LINE; ctx.strokeStyle = RED; rs.forEach(r => ctx.strokeRect(r.x + LINE / 2, r.y + LINE / 2, r.w - LINE, r.h - LINE)); }
  const text = (G.text || '').trim();
  if (G.tpl === 'tp') {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, HEAD);
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(84, 80, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 28px "Roboto Condensed",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('APN', 84, 82);
    ctx.textAlign = 'left'; ctx.fillStyle = '#111'; ctx.font = '800 40px "League Spartan",sans-serif'; ctx.fillText('American Patriot News', 142, 84); ctx.textBaseline = 'alphabetic';
    if (text) { const f = fit(ctx, text, '800 $px "League Spartan",sans-serif', W - 96, HEAD - 150 - 22, 78, 36); ctx.fillStyle = '#111'; f.lines.forEach((l, k) => ctx.fillText(l, 48, 150 + f.s * 0.9 + k * f.s * f.lh)); }
    ctx.fillStyle = RED; ctx.fillRect(0, HEAD - LINE / 2, W, LINE);
    ctx.fillStyle = '#fff'; ctx.font = '900 30px "Roboto Condensed",sans-serif'; shadowText(ctx, 'AMERICAN PATRIOT NEWS', 32, H - 30);
  } else {
    const g = ctx.createLinearGradient(0, H * 0.5, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.88)'); ctx.fillStyle = g; ctx.fillRect(0, H * 0.5, W, H * 0.5);
    let bottom = H - 64;
    if (text) { const f = fit(ctx, text.toUpperCase(), '900 $px "Roboto Condensed",sans-serif', W - 96, 380, 92, 44, 1.02); ctx.fillStyle = '#fff'; const top = bottom - f.lines.length * f.s * f.lh; f.lines.forEach((l, k) => shadowText(ctx, l, 48, top + f.s * 0.88 + k * f.s * f.lh)); bottom = top - 18; }
    if (G.tpl === 'breaking') { ctx.font = '900 64px "Roboto Condensed",sans-serif'; const tw = ctx.measureText('BREAKING').width; ctx.fillStyle = RED; ctx.fillRect(48, bottom - 80, tw + 40, 80); ctx.fillStyle = '#fff'; ctx.fillText('BREAKING', 68, bottom - 18); }
    ctx.fillStyle = '#fff'; ctx.font = '900 30px "Roboto Condensed",sans-serif'; shadowText(ctx, 'AMERICAN PATRIOT NEWS', 32, 52);
  }
  renderSlots();
}
function renderSlots() {
  $('#gSlots').innerHTML = Array.from({ length: N() }, (_, i) => { const s = slot(i); return `<button class="${i === G.active ? 'on' : ''}" data-act="g-slot" data-i="${i}" style="${s.src ? `background-image:url('${proxied(s.src).replace(/'/g, '%27')}')` : ''}">${i + 1}</button>`; }).join('');
  $('#gSlotHint').textContent = `· tap a slot, then a photo`;
  $('#gZoom').value = slot(G.active).zoom;
  document.querySelectorAll('#gTpl button').forEach(b => b.classList.toggle('on', b.dataset.v === G.tpl));
  document.querySelectorAll('#gLayout button').forEach(b => { b.classList.toggle('on', b.dataset.v === G.layout && G.tpl !== 'inset'); b.disabled = G.tpl === 'inset'; });
}
function renderPics() { $('#gPics').innerHTML = G.photos.map((p, i) => `<img src="${proxied(p).replace(/"/g, '&quot;')}" data-act="g-pick" data-i="${i}" alt="" onerror="this.remove()">`).join('') || '<span class="muted tiny">No photos yet — add a link or upload.</span>'; }
let raf = 0; const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };

function open({ draftId = '', headline = '', photos = [] } = {}) {
  G.draftId = draftId; G.text = headline; G.photos = [...new Set(photos.filter(Boolean))]; G.slots = []; G.active = 0;
  G.photos.slice(0, N()).forEach((p, i) => (slot(i).src = p));
  $('#gText').value = headline; $('#gToDraft').hidden = !draftId;
  document.querySelectorAll('.modal').forEach(m => (m.hidden = true)); $('#graphicModal').hidden = false;
  renderPics(); draw();
}
async function act(a, b) {
  if (a === 'g-slot') { G.active = Number(b.dataset.i); renderSlots(); }
  if (a === 'g-pick') { const s = slot(G.active); s.src = G.photos[Number(b.dataset.i)]; s.zoom = 1; s.ox = s.oy = 0; const nxt = Array.from({ length: N() }, (_, i) => i).find(i => !slot(i).src); if (nxt !== undefined) G.active = nxt; redraw(); }
  if (a === 'g-addurl') { const u = $('#gUrl').value.trim(); if (!/^https?:\/\//.test(u)) return MuseFB.toast('Paste a full image link'); G.photos.unshift(u); $('#gUrl').value = ''; renderPics(); }
  if (a === 'g-download') { const c = $('#gc'); c.toBlob(bl => { if (!bl) return MuseFB.toast('Could not export this image'); const l = document.createElement('a'); l.href = URL.createObjectURL(bl); l.download = 'american-patriot-news-graphic.png'; l.click(); }, 'image/png'); }
  if (a === 'g-todraft') { const d = $('#gc').toDataURL('image/jpeg', 0.9); await MuseFB.call('POST', `/api/drafts/${G.draftId}/media`, { add: [d] }); MuseFB.toast('Graphic added to the draft'); MuseFB.reload(); }
}
window.Graphic = { open, act };

document.addEventListener('DOMContentLoaded', init); if (document.readyState !== 'loading') init();
function init() {
  if (init.done) return; init.done = true;
  $('#gTpl').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { G.tpl = v; G.active = Math.min(G.active, N() - 1); redraw(); } });
  $('#gLayout').addEventListener('click', e => { const v = e.target.dataset.v; if (v && G.tpl !== 'inset') { G.layout = v; G.photos.forEach((p, i) => { if (i < N() && !slot(i).src) slot(i).src = p; }); G.active = Math.min(G.active, N() - 1); redraw(); } });
  $('#gText').addEventListener('input', e => { G.text = e.target.value; redraw(); });
  $('#gZoom').addEventListener('input', e => { slot(G.active).zoom = Number(e.target.value); redraw(); });
  $('#gFile').addEventListener('change', async e => { for (const f of e.target.files) G.photos.unshift(await MuseFB.fileToDataUrl(f, 2000)); e.target.value = ''; renderPics(); });
  const c = $('#gc'); let drag = null;
  const pt = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height, k: W / r.width }; };
  const hit = p => { const rs = rects(); for (let i = rs.length - 1; i >= 0; i--) { const r = rs[i]; if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return i; } return -1; };
  c.addEventListener('pointerdown', e => { const p = pt(e), i = hit(p); if (i < 0) return; G.active = i; renderSlots(); drag = { i, x: p.x, y: p.y }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => { if (!drag) return; const p = pt(e), s = slot(drag.i); s.ox += p.x - drag.x; s.oy += p.y - drag.y; drag.x = p.x; drag.y = p.y; redraw(); });
  c.addEventListener('pointerup', () => (drag = null));
  c.addEventListener('wheel', e => { const i = hit(pt(e)); if (i < 0) return; e.preventDefault(); const s = slot(i); s.zoom = Math.max(1, Math.min(3, s.zoom * (e.deltaY < 0 ? 1.06 : 0.94))); G.active = i; redraw(); }, { passive: false });
}
})();
