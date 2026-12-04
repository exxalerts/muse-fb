// Graphic maker (spec): 1080x1350. Normal template, BREAKING, Inset, TP Post. All outlines #d92323.
(() => {
const W = 1080, H = 1350, RED = '#d92323', DIV = 6;
const $ = s => document.querySelector(s);
const BANNER_AR = 1320 / 301;
const defBanner = () => { const h = Math.round(W / BANNER_AR); return { x: 0, w: W, y: H - h, h }; };
const defInset = top => ({ x: 640, y: Math.min(H - 420, (top || 661) + 40), w: 380, h: 380 });
const blank = () => ({ apn: true, breaking: false, tp: false, inset: false, headline: '', size: 96, auto: true, watermark: true, largeSide: 'left', photos: [], insetPhoto: null, insetRect: null, breakingRect: null });
let G = blank(), ctxDraft = { id: '', media: [] }, sel = 0, status = '';
const cache = new Map();
const proxied = u => (/^(data|blob):|^\//.test(u) ? u : '/api/img?u=' + encodeURIComponent(u));
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (cache.has(src)) return cache.get(src);
  const p = new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = proxied(src); });
  cache.set(src, p); return p;
}
const ph = src => ({ src, zoom: 1, ox: 0, oy: 0 });
let profile = '/apn-profile.png'; try { profile = localStorage.getItem('musefb-profile') || profile; } catch { }

function wrap(ctx, text, maxW) { const out = []; for (const para of String(text).split('\n')) { let line = ''; for (const w of para.split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); } return out; }
// Layout of the headline + photo area for the current state.
function layout(ctx, st) {
  if (st.breaking) return { top: 0 };
  const text = (st.headline || '').trim();
  if (st.tp) {
    // Roboto Condensed Black stands in for the example's Helvetica Now Condensed Black: 78px gives the 58px cap height,
    // and a 1.06 horizontal scale matches its set width (zero tracking).
    const TPX = 1.06, wrapW = 1043 / TPX;
    let s = 78; ctx.font = `900 ${s}px "Roboto Condensed"`; let lines = wrap(ctx, text, wrapW);
    if (st.auto) while (lines.length > 4 && s > 40) { s -= 2; ctx.font = `900 ${s}px "Roboto Condensed"`; lines = wrap(ctx, text, wrapW); }
    else { s = st.size; ctx.font = `900 ${s}px "Roboto Condensed"`; lines = wrap(ctx, text, wrapW); }
    const pitch = s * 104 / 78, base = 229 - (78 - s) * 0.744;
    const n = Math.max(1, lines.length);
    return { lines, s, pitch, base, tpx: TPX, top: Math.round(base + (n - 1) * pitch + 48) };
  }
  const fitH = 661 - 182 - 24;
  let s = st.size; const font = v => `700 ${v}px "League Spartan"`;
  if (st.auto) { for (s = 130; s > 40; s -= 2) { ctx.font = font(s); if (wrap(ctx, text, W - 48).length * s * 1.08 <= fitH) break; } }
  ctx.font = font(s); const lines = text ? wrap(ctx, text, W - 48) : [];
  const top = st.auto ? 661 : Math.max(260, Math.min(1150, Math.round(182 + lines.length * s * 1.08 + 24)));
  return { lines, s, top };
}
function slots(st, top) {
  const n = Math.min(4, st.photos.length) || 1, y = top, h = H - top, hw = W / 2, hh = h / 2;
  if (n === 1) return [{ x: 0, y, w: W, h }];
  if (n === 2) return [{ x: 0, y, w: hw, h }, { x: hw, y, w: hw, h }];
  if (n === 3) { const L = st.largeSide !== 'right'; const big = { x: L ? 0 : hw, y, w: hw, h }; const sx = L ? hw : 0; return [big, { x: sx, y, w: hw, h: hh }, { x: sx, y: y + hh, w: hw, h: hh }]; }
  return [{ x: 0, y, w: hw, h: hh }, { x: hw, y, w: hw, h: hh }, { x: 0, y: y + hh, w: hw, h: hh }, { x: hw, y: y + hh, w: hw, h: hh }];
}
function cover(ctx, im, r, p) {
  const k = Math.max(r.w / im.width, r.h / im.height) * (p.zoom || 1), dw = im.width * k, dh = im.height * k;
  const mx = (dw - r.w) / 2, my = (dh - r.h) / 2; p.ox = Math.max(-mx, Math.min(mx, p.ox || 0)); p.oy = Math.max(-my, Math.min(my, p.oy || 0));
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip(); ctx.drawImage(im, r.x + (r.w - dw) / 2 + p.ox, r.y + (r.h - dh) / 2 + p.oy, dw, dh); ctx.restore();
}
async function drawBanner(ctx, r) {
  const im = await loadImg('/breaking-banner.jpg');
  if (im) ctx.drawImage(im, r.x, r.y, r.w, r.h); else { ctx.fillStyle = RED; ctx.fillRect(r.x, r.y, r.w, r.h); }
}
async function watermark(ctx) { // ready-made transparent PNG (white text + soft shadow), ~300px wide, 24px margins
  const im = await loadImg('/apn-watermark.png'); if (!im) return;
  const w = 300, h = w * im.height / im.width; ctx.drawImage(im, 24, H - 24 - h, w, h);
}
async function render(ctx, st) { const L = await renderBody(ctx, st); if (st.watermark) await watermark(ctx); return L; }
async function renderBody(ctx, st) {
  try { await Promise.all([document.fonts.load('700 72px "League Spartan"'), document.fonts.load('800 72px "League Spartan"'), document.fonts.load('900 82px "Roboto Condensed"')]); } catch { }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const L = layout(ctx, st), rs = slots(st, L.top);
  for (let i = 0; i < rs.length; i++) { const p = st.photos[i]; const im = p ? await loadImg(p.src) : null; if (im) cover(ctx, im, rs[i], p); }
  ctx.fillStyle = RED;
  if (rs.length > 1) rs.forEach(r => { if (r.x > 0) ctx.fillRect(r.x - DIV / 2, r.y, DIV, r.h); if (r.y > L.top) ctx.fillRect(r.x, r.y - DIV / 2, r.w, DIV); });
  if (!st.breaking && st.photos.length) ctx.fillRect(0, L.top - DIV / 2, W, DIV);
  if (st.inset) {
    const r = st.insetRect ||= defInset(L.top); const im = st.insetPhoto ? await loadImg(st.insetPhoto.src) : null;
    ctx.fillStyle = '#e5e5e5'; ctx.fillRect(r.x, r.y, r.w, r.h); if (im) cover(ctx, im, r, st.insetPhoto);
    ctx.lineWidth = 8; ctx.strokeStyle = RED; ctx.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8);
  }
  if (st.breaking) { await drawBanner(ctx, st.breakingRect ||= defBanner()); return L; }
  if (st.tp) {
    const ban = await loadImg('/tp-banner.png'); if (ban) ctx.drawImage(ban, 0, 0, W, 122); else { ctx.fillStyle = RED; ctx.fillRect(0, 0, W, 122); }
    ctx.fillStyle = '#000'; ctx.font = `900 ${L.s}px "Roboto Condensed"`; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; ctx.save(); ctx.scale(L.tpx, 1); L.lines.forEach((l, k) => ctx.fillText(l, 15 / L.tpx, Math.round(L.base + k * L.pitch))); ctx.restore();
    return L;
  }
  // normal template
  const pim = profile ? await loadImg(profile) : null;
  ctx.save(); ctx.beginPath(); ctx.arc(16 + 70, 14 + 70, 70, 0, Math.PI * 2); ctx.clip();
  if (pim) { const k = Math.max(140 / pim.width, 140 / pim.height); ctx.drawImage(pim, 86 - pim.width * k / 2, 84 - pim.height * k / 2, pim.width * k, pim.height * k); }
  else { ctx.fillStyle = RED; ctx.fillRect(16, 14, 140, 140); ctx.fillStyle = '#fff'; ctx.font = '900 44px "Roboto Condensed"'; ctx.textAlign = 'center'; ctx.fillText('APN', 86, 100); ctx.textAlign = 'left'; }
  ctx.restore();
  ctx.fillStyle = '#000'; ctx.font = '700 46px "League Spartan"'; ctx.fillText('American Patriot News', 176, 80);
  ctx.fillStyle = '#6b7280'; ctx.font = '400 34px system-ui, sans-serif'; ctx.fillText('@AmericanPatriotNews', 176, 126);
  ctx.fillStyle = '#000'; ctx.font = `700 ${L.s}px "League Spartan"`; L.lines.forEach((l, k) => ctx.fillText(l, 24, 182 + L.s * 0.82 + k * L.s * 1.08));
  return L;
}
// Offscreen render for auto-built graphics.
async function renderToDataUrl(st) { const c = document.createElement('canvas'); c.width = W; c.height = H; await render(c.getContext('2d'), st); return c.toDataURL('image/jpeg', 0.9); }

// ---------- UI ----------
let lastL = { top: 661 }, raf = 0;
const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(async () => { lastL = await render($('#gc').getContext('2d'), G); if (G.auto && lastL.s) { $('#gSize').value = Math.round(lastL.s); } }); };
function ui() {
  const on = (id, v) => $(id).classList.toggle('on', !!v);
  on('#gApn', !G.breaking && !G.tp); on('#gBreaking', G.breaking); on('#gInset', G.inset); on('#gTp', G.tp);
  $('#gText').value = G.headline; $('#gSize').value = G.auto && lastL.s ? Math.round(lastL.s) : G.size; $('#gSizeV').textContent = G.auto ? 'Auto' : G.size; $('#gAuto').checked = G.auto; $('#gWm').checked = G.watermark;
  $('#gHeadRow').hidden = G.breaking; $('#gSizeRow').hidden = G.breaking; $('#gAutoBtn').classList.toggle('on', G.auto); $('#gWmRow').hidden = G.breaking || G.tp; $('#gBannerRow').hidden = !G.breaking; $('#gInsetRow').hidden = !G.inset; $('#gSideRow').hidden = G.photos.length !== 3;
  $$('#gSide button').forEach(b => b.classList.toggle('on', b.dataset.v === (G.largeSide || 'left')));
  $('#gList').innerHTML = G.photos.map((p, i) => `<div class="prow ${i === sel ? 'on' : ''}" draggable="true" data-i="${i}"><img src="${proxied(p.src)}" alt=""><span>Photo ${i + 1}</span><button data-gx="${i}" title="Remove">✕</button></div>`).join('');
  $('#gPick').innerHTML = ctxDraft.media.filter(m => !/^data:video/.test(m)).map((m, i) => `<img src="${proxied(m)}" data-gpick="${i}" alt="">`).join('');
  $('#gZoom').value = (G.photos[sel] || {}).zoom || 1;
  $('#gInsetSize').value = (G.insetRect || defInset()).w; $('#gBannerSize').value = (G.breakingRect || defBanner()).w;
  $('#gInsetThumb').innerHTML = G.insetPhoto ? `<img src="${proxied(G.insetPhoto.src)}" alt="">` : '';
  $('#gStatus').textContent = status; $('#gAttach').hidden = !ctxDraft.id;
}
const $$ = s => [...document.querySelectorAll(s)];
function addPhotos(srcs, toInset = false) {
  for (const s of srcs) { if (toInset || (G.inset && $('#gInsetTarget').checked)) { G.insetPhoto = ph(s); continue; } if (G.photos.length >= 4) { MuseFB.toast('Up to 4 photos'); break; } G.photos.push(ph(s)); sel = G.photos.length - 1; recenter(sel); }
  ui(); redraw();
}
async function filesIn(files) { const out = []; for (const f of files) if (/^image\//.test(f.type)) out.push(await MuseFB.fileToDataUrl(f, 2000)); if (out.length) addPhotos(out); }
async function recenter(i) {
  const p = G.photos[i]; if (!p) return; const im = await loadImg(p.src); if (!im) return;
  const r = slots(G, lastL.top)[i] || { w: W, h: H }; let fx = 0.5, fy = 0.3, how = 'upper-center';
  try { if ('FaceDetector' in window) { const faces = await new window.FaceDetector({ fastMode: true }).detect(im); if (faces.length) { const b = faces[0].boundingBox; fx = (b.x + b.width / 2) / im.width; fy = (b.y + b.height / 2) / im.height; how = 'face'; } } } catch { }
  const k = Math.max(r.w / im.width, r.h / im.height) * p.zoom; p.ox = (0.5 - fx) * im.width * k; p.oy = (0.5 - fy) * im.height * k;
  status = how === 'face' ? 'Centered on face' : 'Centered (upper-center)'; ui(); redraw();
}
function open({ draftId = '', media = [], gstate = null, headline = '' } = {}) {
  ctxDraft = { id: draftId, media };
  G = gstate ? JSON.parse(JSON.stringify({ ...blank(), ...gstate })) : { ...blank(), headline };
  sel = 0; status = ''; $('#graphicModal').hidden = false; document.body.style.overflow = 'hidden'; ui(); redraw();
}
function close() { $('#graphicModal').hidden = true; document.body.style.overflow = ''; }
function autoState(headline, media, people) { const pics = media.filter(m => !/^data:video/.test(m)); return { ...blank(), headline, photos: pics.slice(0, people >= 2 && pics.length >= 2 ? 2 : 1).map(ph) }; }
window.Graphic = { open, close, renderToDataUrl, autoState, state: () => G };

function init() {
  if (init.done || !$('#gc')) return; init.done = true;
  const c = $('#gc');
  $('#graphicModal').addEventListener('click', async e => {
    const t = e.target, id = t.id || t.closest('button')?.id;
    if (t.dataset.gx !== undefined) { G.photos.splice(Number(t.dataset.gx), 1); sel = 0; ui(); return redraw(); }
    if (t.dataset.gpick !== undefined) return addPhotos([ctxDraft.media[Number(t.dataset.gpick)]]);
    const row = t.closest('.prow'); if (row) { sel = Number(row.dataset.i); return ui(); }
    if (t.closest('#gSide button')) { G.largeSide = t.dataset.v; ui(); return redraw(); }
    switch (id) {
      case 'gClose': return close();
      case 'gSingle': case 'gApn': G.breaking = false; G.tp = false; G.apn = true; G.watermark = true; break;
      case 'gBreaking': G.breaking = !G.breaking; if (G.breaking) { G.tp = false; G.watermark = false; } G.apn = !G.breaking && !G.tp; break;
      case 'gTp': G.tp = !G.tp; if (G.tp) { G.breaking = false; G.watermark = false; } G.apn = !G.breaking && !G.tp; break;
      case 'gInset': G.inset = !G.inset; break;
      case 'gAutoBtn': G.auto = true; break;
      case 'gReset': { const p = G.photos[sel]; if (p) { p.zoom = 1; p.ox = p.oy = 0; } break; }
      case 'gRecenter': return recenter(sel);
      case 'gBannerReset': G.breakingRect = defBanner(); break;
      case 'gPaste': try { const items = await navigator.clipboard.read(); const out = []; for (const it of items) for (const ty of it.types) if (ty.startsWith('image/')) out.push(await MuseFB.fileToDataUrl(new File([await it.getType(ty)], 'p', { type: ty }), 2000)); if (out.length) addPhotos(out); else MuseFB.toast('No photo on the clipboard'); } catch { MuseFB.toast('Press Ctrl+V to paste a photo'); } return;
      case 'gDownload': return c.toBlob(bl => { const l = document.createElement('a'); l.href = URL.createObjectURL(bl); l.download = 'american-patriot-news.png'; l.click(); }, 'image/png');
      case 'gAttach': { const g = c.toDataURL('image/jpeg', 0.9); await MuseFB.call('POST', `/api/drafts/${ctxDraft.id}/graphic`, { graphic: g, gstate: G }); MuseFB.toast('Graphic attached'); close(); return MuseFB.reload(); }
      default: return;
    }
    ui(); redraw();
  });
  $('#gText').addEventListener('input', e => { G.headline = e.target.value; redraw(); });
  $('#gSize').addEventListener('input', e => { G.size = Number(e.target.value); G.auto = false; ui(); redraw(); });
  $('#gAuto').addEventListener('change', e => { G.auto = e.target.checked; ui(); redraw(); });
  $('#gWm').addEventListener('change', e => { G.watermark = e.target.checked; redraw(); });
  $('#gZoom').addEventListener('input', e => { const p = G.photos[sel]; if (p) { p.zoom = Number(e.target.value); redraw(); } });
  $('#gInsetSize').addEventListener('input', e => { const r = G.insetRect ||= defInset(lastL.top); const v = Number(e.target.value); r.x += (r.w - v) / 2; r.y += (r.h - v) / 2; r.w = r.h = v; redraw(); });
  $('#gBannerSize').addEventListener('input', e => { const r = G.breakingRect ||= defBanner(); const v = Number(e.target.value), cx = r.x + r.w / 2; const by = r.y + r.h; r.w = v; r.h = v / BANNER_AR; r.x = cx - v / 2; r.y = by - r.h; redraw(); });
  $('#gFile').addEventListener('change', e => { filesIn(e.target.files); e.target.value = ''; });
  $('#gInsetFile').addEventListener('change', async e => { const f = e.target.files[0]; if (f) addPhotos([await MuseFB.fileToDataUrl(f, 2000)], true); e.target.value = ''; });
  $('#gProfile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; profile = await MuseFB.fileToDataUrl(f, 300); try { localStorage.setItem('musefb-profile', profile); } catch { } redraw(); });
  document.addEventListener('paste', e => { if ($('#graphicModal').hidden) return; const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); filesIn(fs); } });
  // Whole maker is a drop zone: local files, or images dragged from other tabs/pages (fetched through /api/img so the canvas stays clean).
  const box = $('#graphicModal'); let depth = 0;
  box.addEventListener('dragenter', e => { e.preventDefault(); depth++; box.classList.add('drop'); });
  box.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; box.classList.remove('drop'); } });
  box.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  box.addEventListener('drop', async e => {
    e.preventDefault(); depth = 0; box.classList.remove('drop');
    const dt = e.dataTransfer;
    if (dt.files && dt.files.length) return filesIn(dt.files);
    const urls = [];
    const html = dt.getData('text/html'); if (html) for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) urls.push(m[1].replace(/&amp;/g, '&'));
    if (!urls.length) for (const l of (dt.getData('text/uri-list') || dt.getData('text/plain') || '').split(/\r?\n/)) if (/^https?:\/\//.test(l.trim())) urls.push(l.trim());
    const ok = [];
    for (const u of urls.slice(0, 4)) { if (/^data:image\//.test(u)) { ok.push(u); continue; } if (!/^https?:/.test(u)) continue; const im = await loadImg(u); if (im) ok.push(u); }
    if (ok.length) addPhotos(ok); else MuseFB.toast('That drop had no image the maker could load');
  });
  // reorder rows (top = left/main)
  let dragRow = -1; $('#gList').addEventListener('dragstart', e => { dragRow = Number(e.target.closest('.prow')?.dataset.i); });
  $('#gList').addEventListener('dragover', e => e.preventDefault());
  $('#gList').addEventListener('drop', e => { const to = Number(e.target.closest('.prow')?.dataset.i); if (dragRow >= 0 && to >= 0 && to !== dragRow) { const [p] = G.photos.splice(dragRow, 1); G.photos.splice(to, 0, p); sel = to; ui(); redraw(); } dragRow = -1; });
  // preview: framing only
  const pt = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  const inR = (p, r, pad = 0) => r && p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
  const hit = p => {
    if (G.breaking && inR(p, G.breakingRect)) return { kind: 'banner' };
    if (G.inset && inR(p, G.insetRect, 6)) { const r = G.insetRect, edge = p.x - r.x < 40 || r.x + r.w - p.x < 40 || p.y - r.y < 40 || r.y + r.h - p.y < 40; return { kind: edge ? 'insetMove' : 'insetPan' }; }
    const rs = slots(G, lastL.top); for (let i = 0; i < rs.length; i++) if (inR(p, rs[i]) && G.photos[i]) return { kind: 'photo', i }; return null;
  };
  let drag = null;
  c.addEventListener('pointerdown', e => { const p = pt(e), h = hit(p); if (!h) return; if (h.kind === 'photo') { sel = h.i; ui(); } drag = { ...h, x: p.x, y: p.y }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => { if (!drag) return; const p = pt(e), dx = p.x - drag.x, dy = p.y - drag.y; drag.x = p.x; drag.y = p.y;
    if (drag.kind === 'photo') { const q = G.photos[drag.i]; q.ox += dx; q.oy += dy; }
    if (drag.kind === 'banner') { G.breakingRect.x += dx; G.breakingRect.y += dy; }
    if (drag.kind === 'insetMove') { G.insetRect.x += dx; G.insetRect.y += dy; }
    if (drag.kind === 'insetPan' && G.insetPhoto) { G.insetPhoto.ox += dx; G.insetPhoto.oy += dy; }
    redraw(); });
  c.addEventListener('pointerup', () => (drag = null));
  c.addEventListener('wheel', e => { const h = hit(pt(e)); if (!h) return; e.preventDefault();
    if (h.kind === 'banner') { // trackpad pinch (ctrlKey wheel) or two-finger scroll / mouse wheel resizes, keeping aspect, around its center
      const r = G.breakingRect, k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), nw = Math.max(300, Math.min(2000, r.w * k));
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2; r.w = nw; r.h = nw / BANNER_AR; r.x = cx - nw / 2; r.y = cy - r.h / 2; ui(); return redraw(); }
    const f = e.deltaY < 0 ? 1.06 : 0.94;
    const q = h.kind === 'photo' ? G.photos[h.i] : (h.kind === 'insetPan' || h.kind === 'insetMove') ? G.insetPhoto : null; if (!q) return; q.zoom = Math.max(1, Math.min(4, q.zoom * f)); ui(); redraw(); }, { passive: false });
  c.addEventListener('dblclick', e => { const h = hit(pt(e)); const q = h?.kind === 'photo' ? G.photos[h.i] : h ? G.insetPhoto : null; if (q) { q.zoom = 1; q.ox = q.oy = 0; ui(); redraw(); } });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
