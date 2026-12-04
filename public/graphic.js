// Graphic maker: carbon copy of the Muse "American Patriot News" maker. 1080x1350 (4:5).
// Layouts: Single (auto Single/Split/Triple/2x2 by photo count), BREAKING, Inset, TP Post. All outlines #d92323.
(() => {
const W = 1080, H = 1350, RED = '#d92323', DIV = 6;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const BANNER_AR = 1320 / 301;
const defBanner = () => { const h = Math.round(W / BANNER_AR); return { x: 0, w: W, y: H - h, h }; };
const defInset = () => ({ x: 620, y: 760, w: 400, h: 400 });
const blank = () => ({ breaking: false, tp: false, inset: false, headline: '', size: 106, auto: true, watermark: true, largeSide: 'left', photos: [], insetPhoto: null, insetRect: null, breakingRect: null });
let G = blank(), ctxDraft = { id: '' }, selected = null;
const cache = new Map();
const proxied = u => (/^(data|blob):|^\//.test(u) ? u : '/api/img?u=' + encodeURIComponent(u));
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (cache.has(src)) return cache.get(src);
  const p = new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = proxied(src); });
  cache.set(src, p); return p;
}
const ph = src => ({ src, zoom: 1, ox: 0, oy: 0, how: '' });
const HEAD_FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif';

function wrap(ctx, text, maxW) { const out = []; for (const para of String(text).split('\n')) { let line = ''; for (const w of para.split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); } return out; }
// Headline + photo-area layout for the current state.
function layout(ctx, st) {
  const text = (st.headline || '').trim();
  if (st.breaking) return { top: 0, lines: [], s: st.auto ? 106 : st.size };
  if (st.tp) { // Roboto Condensed Black 82px: cap height 58, baselines 229/333/437/541 (pitch 104), ink from x16, photo top y589 at 4 lines
    const font = v => `900 ${v}px "Roboto Condensed"`, wrapW = W - 32;
    let s = st.auto ? 82 : st.size; ctx.font = font(s); let lines = wrap(ctx, text, wrapW);
    if (st.auto) while (lines.length > 4 && s > 40) { s -= 1; ctx.font = font(s); lines = wrap(ctx, text, wrapW); }
    const pitch = s * 104 / 82, base = 229 - (82 - s) * 0.711, n = Math.max(1, lines.length);
    return { lines, s, pitch, base, top: Math.round(base + (n - 1) * pitch + 48) };
  }
  const font = v => `700 ${v}px "League Spartan"`, fitH = 661 - 182 - 24;
  if (!text) return { lines: [], s: st.auto ? 106 : st.size, top: 249 };
  let s = st.size;
  if (st.auto) for (s = 130; s > 40; s--) { ctx.font = font(s); if (wrap(ctx, text, W - 48).length * s * 1.08 <= fitH) break; }
  ctx.font = font(s); const lines = wrap(ctx, text, W - 48);
  const top = st.auto ? 661 : Math.max(249, Math.min(1150, Math.round(182 + lines.length * s * 1.08 + 24)));
  return { lines, s, top };
}
function slots(st, top) {
  const n = Math.min(4, st.photos.length) || 1, y = top, h = H - top, hw = W / 2, hh = h / 2;
  if (n === 1) return [{ x: 0, y, w: W, h }];
  if (n === 2) return [{ x: 0, y, w: hw, h }, { x: hw, y, w: hw, h }]; // Split: divider locked at x540
  if (n === 3) { const L = st.largeSide !== 'right'; const big = { x: L ? 0 : hw, y, w: hw, h }, sx = L ? hw : 0; return [big, { x: sx, y, w: hw, h: hh }, { x: sx, y: y + hh, w: hw, h: hh }]; }
  return [{ x: 0, y, w: hw, h: hh }, { x: hw, y, w: hw, h: hh }, { x: 0, y: y + hh, w: hw, h: hh }, { x: hw, y: y + hh, w: hw, h: hh }];
}
function cover(ctx, im, r, p) {
  const k = Math.max(r.w / im.width, r.h / im.height) * (p.zoom || 1), dw = im.width * k, dh = im.height * k;
  const mx = (dw - r.w) / 2, my = (dh - r.h) / 2; p.ox = Math.max(-mx, Math.min(mx, p.ox || 0)); p.oy = Math.max(-my, Math.min(my, p.oy || 0));
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip(); ctx.drawImage(im, r.x + (r.w - dw) / 2 + p.ox, r.y + (r.h - dh) / 2 + p.oy, dw, dh); ctx.restore();
}
function fitFont(ctx, weight, family, text, width) { ctx.font = `${weight} 100px ${family}`; return 100 * width / ctx.measureText(text).width; }
async function render(ctx, st, preview = false) {
  try { await Promise.all([document.fonts.load('700 72px "League Spartan"'), document.fonts.load('900 82px "Roboto Condensed"')]); } catch { }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const L = layout(ctx, st), rs = slots(st, L.top);
  for (let i = 0; i < rs.length; i++) { const p = st.photos[i]; const im = p ? await loadImg(p.src) : null; if (im) cover(ctx, im, rs[i], p); }
  ctx.fillStyle = RED;
  if (st.photos.length > 1) rs.forEach(r => { if (r.x > 0) ctx.fillRect(r.x - DIV / 2, r.y, DIV, r.h); if (r.y > L.top) ctx.fillRect(r.x, r.y - DIV / 2, r.w, DIV); });
  if (!st.breaking && !st.tp) ctx.fillRect(0, L.top - DIV / 2, W, DIV);
  if (st.tp && st.photos.length) ctx.fillRect(0, L.top - DIV / 2, W, DIV);
  if (st.inset && st.insetPhoto) {
    const r = st.insetRect ||= defInset(); const im = await loadImg(st.insetPhoto.src);
    if (im) cover(ctx, im, r, st.insetPhoto);
    ctx.lineWidth = 6; ctx.strokeStyle = RED; ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
    if (preview && selected === 'inset') { ctx.setLineDash([16, 10]); ctx.lineWidth = 4; ctx.strokeStyle = '#1877F2'; ctx.strokeRect(r.x - 12, r.y - 12, r.w + 24, r.h + 24); ctx.setLineDash([]); }
  }
  if (st.breaking) {
    const r = st.breakingRect ||= defBanner(), im = await loadImg('/breaking-banner.jpg');
    if (im) ctx.drawImage(im, r.x, r.y, r.w, r.h); else { ctx.fillStyle = RED; ctx.fillRect(r.x, r.y, r.w, r.h); }
    if (preview && selected === 'banner') { ctx.setLineDash([16, 10]); ctx.lineWidth = 4; ctx.strokeStyle = '#1877F2'; ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4); ctx.setLineDash([]); }
    return L;
  }
  if (st.tp) {
    const ban = await loadImg('/tp-banner.png'); if (ban) ctx.drawImage(ban, 0, 0, W, 122); else { ctx.fillStyle = RED; ctx.fillRect(0, 0, W, 122); }
    ctx.fillStyle = '#000'; ctx.font = `900 ${L.s}px "Roboto Condensed"`; L.lines.forEach((l, k) => ctx.fillText(l, 16, Math.round(L.base + k * L.pitch)));
    return L;
  }
  // Single (normal) template: profile circle, name, handle, headline, red divider, photo area, watermark.
  const pim = await loadImg('/apn-profile.png');
  ctx.save(); ctx.beginPath(); ctx.arc(86, 84, 70, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(16, 14, 140, 140);
  if (pim) { const k = Math.max(140 / pim.width, 140 / pim.height); ctx.drawImage(pim, 86 - pim.width * k / 2, 84 - pim.height * k / 2, pim.width * k, pim.height * k); }
  ctx.restore(); ctx.beginPath(); ctx.arc(86, 84, 69.5, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = '#d4d5da'; ctx.stroke();
  ctx.fillStyle = '#0f1419'; ctx.font = `700 ${fitFont(ctx, 700, HEAD_FONT, 'American Patriot News', 472)}px ${HEAD_FONT}`; ctx.fillText('American Patriot News', 175, 81);
  ctx.fillStyle = '#536471'; ctx.font = `400 ${fitFont(ctx, 400, HEAD_FONT, '@AmericanPatriotNews', 377)}px ${HEAD_FONT}`; ctx.fillText('@AmericanPatriotNews', 175, 136);
  ctx.fillStyle = '#000'; ctx.font = `700 ${L.s}px "League Spartan"`; L.lines.forEach((l, k) => ctx.fillText(l, 24, 182 + L.s * 0.82 + k * L.s * 1.08));
  if (st.watermark && st.photos.length) { const wm = await loadImg('/apn-watermark.png'); if (wm) { const w = 300, h = w * wm.height / wm.width; ctx.drawImage(wm, 24, H - 24 - h, w, h); } }
  return L;
}
async function renderToDataUrl(st, type = 'image/jpeg') { const c = document.createElement('canvas'); c.width = W; c.height = H; await render(c.getContext('2d'), st); return c.toDataURL(type, 0.9); }

// ---------- UI ----------
let lastL = { top: 249, s: 106 }, raf = 0;
const shownSize = () => (G.auto ? Math.round(lastL.s || (G.tp ? 82 : 106)) : G.size);
const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(async () => { lastL = await render($('#gc').getContext('2d'), G, true); sizeUi(); }); };
function sizeUi() { const v = shownSize(); $('#gSize').value = v; $('#gSizeV').textContent = `HEADLINE SIZE ${v}PX`; $('#gAuto').checked = G.auto; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function ui() {
  const press = (id, v) => $(id).setAttribute('aria-pressed', v ? 'true' : 'false');
  press('#gSingle', true); press('#gBreaking', G.breaking); press('#gInset', G.inset); press('#gTp', G.tp);
  if ($('#gm-headline').value !== G.headline) $('#gm-headline').value = G.headline;
  $('#gBannerRow').hidden = !G.breaking; $('#gInsetRow').hidden = !G.inset;
  const pct = Math.round((G.breakingRect || defBanner()).w / W * 100); $('#gBannerSize').value = pct; $('#gBannerV').textContent = `Banner size ${pct}%`;
  $('#gWm').setAttribute('aria-checked', G.watermark ? 'true' : 'false'); $('#gWmV').textContent = G.watermark ? 'On' : 'Off';
  $('#gSideRow').hidden = G.photos.length !== 3; $$('#gSideRow [data-side]').forEach(b => b.setAttribute('aria-pressed', b.dataset.side === (G.largeSide || 'left') ? 'true' : 'false'));
  $('#gList').innerHTML = G.photos.map((p, i) => `<div class="prow" draggable="true" data-i="${i}"><div class="pth"><img src="${esc(proxied(p.src))}" alt=""><button type="button" class="px" data-gx="${i}" aria-label="Delete photo">×</button></div><div class="pc"><div class="pst">${esc(p.how || 'Photo ' + (i + 1))}</div><div class="grow"><span class="gsm">Zoom ${(p.zoom || 1).toFixed(1)}x</span><input type="range" min="1" max="4" step="0.01" value="${p.zoom || 1}" data-gz="${i}"></div><div class="grow"><button type="button" class="gbtn gbtn-sm" data-greset="${i}">Reset view</button><button type="button" class="gbtn gbtn-sm" data-grecenter="${i}">Re-center</button></div></div></div>`).join('');
  $('#gInsetCtl').innerHTML = G.insetPhoto ? `<div class="prow" style="cursor:default"><div class="pth"><img src="${esc(proxied(G.insetPhoto.src))}" alt=""><button type="button" class="px" data-gxi="1" aria-label="Delete inset photo">×</button></div><div class="pc"><div class="grow"><span class="gsm">Inset size</span><input type="range" min="160" max="1000" step="1" value="${Math.round((G.insetRect || defInset()).w)}" id="gInsetSize"></div></div></div>` : '';
  $('#gDownload').hidden = !!ctxDraft.id; $('#gAttach').hidden = !ctxDraft.id;
  sizeUi();
}
function addPhotos(srcs) {
  for (const s of srcs) { if (G.photos.length >= 4) { MuseFB.toast('Up to 4 photos'); break; } G.photos.push(ph(s)); recenter(G.photos.length - 1); }
  ui(); redraw();
}
function setInset(src) { G.insetPhoto = ph(src); G.insetRect ||= defInset(); G.inset = true; selected = 'inset'; ui(); redraw(); }
async function filesIn(files, inset = false) { const out = []; for (const f of files) if (/^image\//.test(f.type)) out.push(await MuseFB.fileToDataUrl(f, 2000)); if (!out.length) return; if (inset) setInset(out[0]); else addPhotos(out); }
async function clipboardImages() { const out = []; const items = await navigator.clipboard.read(); for (const it of items) for (const ty of it.types) if (ty.startsWith('image/')) out.push(await MuseFB.fileToDataUrl(new File([await it.getType(ty)], 'p', { type: ty }), 2000)); return out; }
// Auto-centering: face detection, then upper-center fallback.
async function recenter(i) {
  const p = G.photos[i]; if (!p) return; const im = await loadImg(p.src); if (!im) return;
  const r = slots(G, lastL.top)[i] || { w: W, h: H }; let fx = 0.5, fy = 0.3, how = 'Centered: upper-center';
  try { if ('FaceDetector' in window) { const faces = await new window.FaceDetector({ fastMode: true }).detect(im); if (faces.length) { const b = faces[0].boundingBox; fx = (b.x + b.width / 2) / im.width; fy = (b.y + b.height / 2) / im.height; how = 'Centered on face'; } } } catch { }
  const k = Math.max(r.w / im.width, r.h / im.height) * (p.zoom || 1); p.ox = (0.5 - fx) * im.width * k; p.oy = (0.5 - fy) * im.height * k; p.how = how;
  ui(); redraw();
}
function open({ draftId = '', gstate = null, headline = '', media = [] } = {}) {
  ctxDraft = { id: draftId };
  if (gstate) { const g = JSON.parse(JSON.stringify(gstate)); delete g.apn; G = { ...blank(), ...g }; }
  else { G = { ...blank(), headline }; const pic = (media || []).find(m => !/^data:video/.test(m)); if (draftId && pic) G.photos = [ph(pic)]; }
  selected = null; $('#graphicModal').hidden = false; document.body.style.overflow = 'hidden'; ui(); redraw();
}
function close() { $('#graphicModal').hidden = true; document.body.style.overflow = ''; }
function autoState(headline, media, people) { const pics = media.filter(m => !/^data:video/.test(m)); return { ...blank(), headline, photos: pics.slice(0, people >= 2 && pics.length >= 2 ? 2 : 1).map(ph) }; }
window.Graphic = { open, close, renderToDataUrl, autoState, state: () => G };

function init() {
  if (init.done || !$('#gc')) return; init.done = true;
  const c = $('#gc'), modal = $('#graphicModal');
  modal.addEventListener('click', async e => {
    const t = e.target, btn = t.closest('button'), id = btn?.id;
    if (!btn) return;
    if (btn.dataset.gx !== undefined) { G.photos.splice(Number(btn.dataset.gx), 1); ui(); return redraw(); }
    if (btn.dataset.gxi) { G.insetPhoto = null; selected = null; ui(); return redraw(); }
    if (btn.dataset.greset !== undefined) { const p = G.photos[Number(btn.dataset.greset)]; if (p) { p.zoom = 1; p.ox = p.oy = 0; } ui(); return redraw(); }
    if (btn.dataset.grecenter !== undefined) return recenter(Number(btn.dataset.grecenter));
    if (btn.dataset.side) { G.largeSide = btn.dataset.side; ui(); return redraw(); }
    switch (id) {
      case 'gClose': return close();
      case 'gSingle': G.breaking = false; if (G.tp) { G.tp = false; G.size = 106; } break;
      case 'gBreaking': G.breaking = !G.breaking; if (G.breaking && G.tp) { G.tp = false; G.size = 106; } selected = null; break;
      case 'gTp': G.tp = !G.tp; if (G.tp) G.breaking = false; G.size = G.tp ? 82 : 106; break;
      case 'gInset': G.inset = !G.inset; break;
      case 'gWm': G.watermark = !G.watermark; break;
      case 'gBannerReset': G.breakingRect = defBanner(); break;
      case 'gPaste': try { const out = await clipboardImages(); if (out.length) addPhotos(out); else MuseFB.toast('No photo on the clipboard'); } catch { MuseFB.toast('Press Ctrl+V (Cmd+V) to paste a photo'); } return;
      case 'gInsetPaste': try { const out = await clipboardImages(); if (out.length) setInset(out[0]); else MuseFB.toast('No photo on the clipboard'); } catch { MuseFB.toast('Copy a photo, then press Paste inset photo again'); } return;
      case 'gDownload': { const url = await renderToDataUrl(G, 'image/png'); const l = document.createElement('a'); l.href = url; l.download = 'american-patriot-news.png'; l.click(); return; }
      case 'gAttach': { const g = await renderToDataUrl(G); await MuseFB.call('POST', `/api/drafts/${ctxDraft.id}/graphic`, { graphic: g, gstate: G }); MuseFB.toast('Graphic attached'); close(); return MuseFB.reload(); }
      default: return;
    }
    ui(); redraw();
  });
  $('#gm-headline').addEventListener('input', e => { G.headline = e.target.value; redraw(); });
  $('#gSize').addEventListener('input', e => { G.size = Number(e.target.value); G.auto = false; sizeUi(); redraw(); });
  $('#gAuto').addEventListener('change', e => { G.auto = e.target.checked; if (!G.auto) G.size = shownSize(); redraw(); });
  modal.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.gz !== undefined) { const p = G.photos[Number(t.dataset.gz)]; if (p) { p.zoom = Number(t.value); t.closest('.grow').querySelector('.gsm').textContent = `Zoom ${p.zoom.toFixed(1)}x`; redraw(); } }
    if (t.id === 'gInsetSize') { const r = G.insetRect ||= defInset(), v = Number(t.value); r.x += (r.w - v) / 2; r.y += (r.h - v) / 2; r.w = r.h = v; selected = 'inset'; redraw(); }
    if (t.id === 'gBannerSize') { const r = G.breakingRect ||= defBanner(), v = W * Number(t.value) / 100, cx = r.x + r.w / 2, by = r.y + r.h; r.w = v; r.h = v / BANNER_AR; r.x = cx - v / 2; r.y = by - r.h; $('#gBannerV').textContent = `Banner size ${t.value}%`; selected = 'banner'; redraw(); }
  });
  $('#gFile').addEventListener('change', e => { filesIn(e.target.files); e.target.value = ''; });
  $('#gInsetFile').addEventListener('change', e => { filesIn(e.target.files, true); e.target.value = ''; });
  document.addEventListener('paste', e => { if (modal.hidden) return; const fs = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); filesIn(fs); } });
  // Drag-drop anywhere in the maker: local files, or images dragged from other tabs/pages (fetched through /api/img so the canvas stays clean).
  let depth = 0;
  modal.addEventListener('dragenter', e => { if (dragRow >= 0) return; e.preventDefault(); depth++; modal.classList.add('drop'); });
  modal.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; modal.classList.remove('drop'); } });
  modal.addEventListener('dragover', e => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = dragRow >= 0 ? 'move' : 'copy'; });
  modal.addEventListener('drop', async e => {
    e.preventDefault(); depth = 0; modal.classList.remove('drop');
    if (dragRow >= 0) { const to = Number(e.target.closest('#gList .prow')?.dataset.i); if (to >= 0 && to !== dragRow) { const [p] = G.photos.splice(dragRow, 1); G.photos.splice(to, 0, p); ui(); redraw(); } dragRow = -1; return; }
    const dt = e.dataTransfer;
    if (dt.files && dt.files.length) return filesIn(dt.files);
    const urls = [];
    const html = dt.getData('text/html'); if (html) for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) urls.push(m[1].replace(/&amp;/g, '&'));
    if (!urls.length) for (const l of (dt.getData('text/uri-list') || dt.getData('text/plain') || '').split(/\r?\n/)) if (/^https?:\/\//.test(l.trim())) urls.push(l.trim());
    const ok = [];
    for (const u of urls.slice(0, 4)) { if (/^data:image\//.test(u)) { ok.push(u); continue; } if (!/^https?:/.test(u)) continue; const im = await loadImg(u); if (im) ok.push(u); }
    if (ok.length) addPhotos(ok); else MuseFB.toast('That drop had no image the maker could load');
  });
  // drag photo rows to reorder (top row = left/main)
  let dragRow = -1;
  $('#gList').addEventListener('dragstart', e => { dragRow = Number(e.target.closest('.prow')?.dataset.i); });
  $('#gList').addEventListener('dragend', () => { dragRow = -1; });
  // preview: tap to select banner/inset, drag to move/pan, wheel or pinch to resize/zoom (1-4x), double-click resets a photo
  const pt = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  const inR = (p, r, pad = 0) => r && p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
  const hit = p => {
    if (G.inset && G.insetPhoto && inR(p, G.insetRect, 8)) return { kind: 'inset' };
    if (G.breaking && inR(p, G.breakingRect)) return { kind: 'banner' };
    const rs = slots(G, lastL.top); for (let i = 0; i < rs.length; i++) if (inR(p, rs[i]) && G.photos[i]) return { kind: 'photo', i }; return null;
  };
  const scaleTarget = (h, k) => {
    if (h.kind === 'banner') { const r = G.breakingRect, nw = Math.max(W * 0.4, Math.min(W * 1.6, r.w * k)), cx = r.x + r.w / 2, cy = r.y + r.h / 2; r.w = nw; r.h = nw / BANNER_AR; r.x = cx - nw / 2; r.y = cy - r.h / 2; }
    else if (h.kind === 'inset') { const r = G.insetRect, nw = Math.max(160, Math.min(1000, r.w * k)), cx = r.x + r.w / 2, cy = r.y + r.h / 2; r.w = r.h = nw; r.x = cx - nw / 2; r.y = cy - nw / 2; }
    else if (h.kind === 'photo') { const q = G.photos[h.i]; q.zoom = Math.max(1, Math.min(4, q.zoom * k)); }
  };
  const ptrs = new Map(); let drag = null, pinch = null;
  c.addEventListener('pointerdown', e => {
    const p = pt(e); ptrs.set(e.pointerId, p); c.setPointerCapture(e.pointerId);
    if (ptrs.size === 2 && drag) { const [a, b] = [...ptrs.values()]; pinch = { h: drag, d: Math.hypot(a.x - b.x, a.y - b.y) }; return; }
    const h = hit(p); const sel = h && (h.kind === 'banner' || h.kind === 'inset') ? h.kind : null;
    if (sel !== selected) { selected = sel; redraw(); }
    if (!h) return; drag = { ...h, x: p.x, y: p.y };
  });
  c.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; const p = pt(e); ptrs.set(e.pointerId, p);
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); scaleTarget(pinch.h, d / pinch.d); pinch.d = d; ui(); return redraw(); }
    if (!drag) return; const dx = p.x - drag.x, dy = p.y - drag.y; drag.x = p.x; drag.y = p.y;
    if (drag.kind === 'photo') { const q = G.photos[drag.i]; q.ox += dx; q.oy += dy; }
    if (drag.kind === 'banner') { G.breakingRect.x += dx; G.breakingRect.y += dy; }
    if (drag.kind === 'inset') { G.insetRect.x += dx; G.insetRect.y += dy; }
    redraw();
  });
  const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { const h = hit(pt(e)); if (!h) return; e.preventDefault(); scaleTarget(h, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))); ui(); redraw(); }, { passive: false });
  c.addEventListener('dblclick', e => { const h = hit(pt(e)); if (h?.kind === 'photo') { const q = G.photos[h.i]; q.zoom = 1; q.ox = q.oy = 0; ui(); redraw(); } });
  document.addEventListener('keydown', e => { if (!modal.hidden && e.key === 'Escape') close(); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
