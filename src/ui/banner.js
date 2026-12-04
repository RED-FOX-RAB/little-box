// Aevum - the player's own banner (owner 2026-12-04: "sancak dursun", the player picks its colour, the card is
// dressed by rank; "biraz orası özel kart gibi hissettirsin"). The painted banner (assets/icons/ui/banner.webp) is recoloured
// in a canvas: only its red cloth changes hue, the gold rods and ring stay. The ring always holds the player's avatar
// ("sancak resmi ile avatar resmi aynı olsun"). The colour is kept per player in this browser.
import { assetUrls } from '../cdn.js';
import { tr } from '../i18n.js';

// hue: the cloth's new hue (null = the painted red); sat / val scale the cloth's saturation and brightness; rgb tints the card
export const BANNER_COLORS = [
  { id: 'kizil', name: 'Kızıl', hue: null, sat: 1, val: 1, rgb: '168, 34, 48' },
  { id: 'bordo', name: 'Bordo', hue: 342, sat: .95, val: .68, rgb: '112, 22, 46' },
  { id: 'lacivert', name: 'Lacivert', hue: 222, sat: .8, val: .82, rgb: '34, 62, 128' },
  { id: 'gok', name: 'Gök Mavisi', hue: 199, sat: .75, val: 1, rgb: '36, 118, 168' },
  { id: 'zumrut', name: 'Zümrüt', hue: 152, sat: .75, val: .78, rgb: '22, 112, 74' },
  { id: 'mor', name: 'Mor', hue: 276, sat: .62, val: .85, rgb: '96, 50, 142' },
  { id: 'gece', name: 'Gece', hue: 222, sat: .14, val: .48, rgb: '44, 46, 54' },
  { id: 'fildisi', name: 'Fildişi', hue: 40, sat: .18, val: 1.45, rgb: '196, 184, 156' },
];
const DEF = { c: 'bordo' };   // (owner 2026-12-04: the burgundy he picked is everyone's default)
const KEY = 'aevum.banner';
const colorById = (id) => BANNER_COLORS.find((c) => c.id === id) || BANNER_COLORS[0];

// -> {c, e} for the player (uid) in this browser
export function getBanner(uid) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}');
    const b = all && all[uid || '-'];
    if (b && typeof b === 'object') return { c: BANNER_COLORS.some((x) => x.id === b.c) ? b.c : DEF.c };
  } catch (e) { /* private mode / bad JSON: the default banner */ }
  return Object.assign({}, DEF);
}
export function setBanner(uid, b) {
  const v = { c: BANNER_COLORS.some((x) => x.id === b.c) ? b.c : DEF.c };
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    all[uid || '-'] = v;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (e) { /* not kept: still shown this session */ }
  try { window.dispatchEvent(new CustomEvent('aevum-banner', { detail: v })); } catch (e) { /* ignore */ }
  return v;
}

// card ornament by the level rank (rank.js RANKS: a rank every 2 levels): 0 plain, 1 bronze, 2 silver, 3 gold, 4 imperial
export function ornamentOf(level) {
  const r = Math.floor((Math.max(1, level | 0) - 1) / 2);
  return r >= 10 ? 4 : r >= 8 ? 3 : r >= 5 ? 2 : r >= 2 ? 1 : 0;
}
export const ORNAMENT_IDS = ['plain', 'bronze', 'silver', 'gold', 'imperial'];

// ---- recolouring ----
let srcP = null;
function loadSource() {
  if (srcP) return srcP;
  const urls = assetUrls('icons/ui/banner.webp');
  srcP = new Promise((res, rej) => {
    let i = 0;
    const next = () => {
      if (i >= urls.length) { rej(new Error('banner')); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => res(img);
      img.onerror = () => { i++; next(); };
      img.src = urls[i];
    };
    next();
  });
  srcP.catch(() => { srcP = null; });
  return srcP;
}
function rgb2hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hh = 0;
  if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hh *= 60; if (hh < 0) hh += 360;
  return [hh, mx ? d / mx : 0, mx / 255];
}
function hsv2rgb(hh, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
const cache = new Map(), ready = new Map();
// -> the url if this colour is already made (so a rebuilt bar shows it in the first frame), else null
export function bannerReady(id) {
  const col = colorById(id);
  return col.hue == null ? assetUrls('icons/ui/banner.webp')[0] : ready.get(col.id) || null;
}
// -> Promise<url> of the banner in colour `id` (the painted file itself for the red one)
export function bannerUrl(id) {
  const col = colorById(id);
  if (col.hue == null) return Promise.resolve(assetUrls('icons/ui/banner.webp')[0]);
  if (cache.has(col.id)) return cache.get(col.id);
  const p = loadSource().then((img) => {
    const w = img.naturalWidth, hgt = img.naturalHeight;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, hgt), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      if (!px[i + 3]) continue;
      const [hh, s, v] = rgb2hsv(px[i], px[i + 1], px[i + 2]);
      // the cloth: red hues with some colour (the gold trim sits at 30-55 degrees and stays)
      if (!(hh <= 20 || hh >= 330) || s < .28) continue;
      const [r, gg, b] = hsv2rgb(col.hue, Math.min(1, s * col.sat), Math.min(1, v * col.val));
      px[i] = r; px[i + 1] = gg; px[i + 2] = b;
    }
    g.putImageData(d, 0, 0);
    return new Promise((res) => cv.toBlob((bl) => res(bl ? URL.createObjectURL(bl) : cv.toDataURL()), 'image/webp', .92));
  }).then((u) => { ready.set(col.id, u); return u; });
  p.catch(() => cache.delete(col.id));
  cache.set(col.id, p);
  return p;
}
// sets <img> to the banner in colour id (keeps the painted red while the colour is made, or if it cannot be made)
export function paintBanner(img, id) {
  const want = colorById(id).id;
  img.dataset.bc = want;
  const now = bannerReady(want);
  if (now) { if (img.src !== now) img.src = now; return; }
  bannerUrl(want).then((u) => { if (img.dataset.bc === want) img.src = u; }).catch(() => {});
}

// ---- the picker (Profil Ayarları) ----
// opts = { uid, avatarEl: () => element, onChange(b) }
export function bannerPicker(opts) {
  const h = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  let cur = getBanner(opts.uid);
  const wrap = h('div', 'bn-pick');
  const prev = h('div', 'bn-prev');
  const pImg = document.createElement('img'); pImg.className = 'bn-prev-img'; pImg.alt = ''; pImg.draggable = false;
  pImg.src = assetUrls('icons/ui/banner.webp')[0];
  const pRing = h('span', 'bn-prev-ring');
  prev.append(pImg, pRing);
  const right = h('div', 'bn-opts');
  const cRow = h('div', 'bn-row');
  right.append(h('div', 'bn-lbl', tr('Renk')), cRow);
  wrap.append(prev, right);
  const draw = () => {
    paintBanner(pImg, cur.c);
    pRing.textContent = '';
    if (opts.avatarEl) pRing.append(opts.avatarEl());
    for (const b of cRow.children) b.classList.toggle('on', b.dataset.id === cur.c);
  };
  const pick = (patch) => { cur = setBanner(opts.uid, Object.assign({}, cur, patch)); draw(); if (opts.onChange) opts.onChange(cur); };
  for (const c of BANNER_COLORS) {
    const b = h('button', 'bn-sw'); b.type = 'button'; b.dataset.id = c.id; b.title = tr(c.name); b.setAttribute('aria-label', tr(c.name));
    b.style.setProperty('--sw', 'rgb(' + c.rgb + ')');
    b.onclick = () => pick({ c: c.id });
    cRow.append(b);
  }
  draw();
  // the other colours are made in the background, so a click shows them at once
  for (const c of BANNER_COLORS) bannerUrl(c.id).catch(() => {});
  return wrap;
}

export default { BANNER_COLORS, getBanner, setBanner, bannerUrl, paintBanner, ornamentOf, bannerPicker };
