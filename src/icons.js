// Aevum - one icon set for the whole UI: game-icons.net silhouettes (CC BY 3.0, see assets/icons/LICENSE.md),
// built into one sprite (assets/icons/icons.svg) by tools/build-icons.mjs. They take the text colour.
// Every unit / building / tech of data.js has an icon (keys u-<unit>, b-<building>, t-<tech>).
// Units and buildings have painted, multi-colour pictures instead (2026-12-04, owner: "bu tarz bir şey istedim"):
// assets/icons/img/<key>.webp, 128 px with a transparent background, ~6 KB each; see IMG_ICONS.
import { UNITS, BUILDINGS, TECHS } from './data.js';
import { fetchAsset, assetUrls } from './cdn.js';

const SPRITE = 'icons/icons.svg';   // (under assets/: from jsDelivr on the live site, src/cdn.js)
const OK = /^[a-z0-9-]+$/;
// units / techs added after the sprite was built: reuse a matching existing silhouette from icons.svg
export const ICON_ALIAS = {
  't-bayonetdrill': 't-drill',
  't-guardregiment': 't-cuirass',
  // the main menu keeps the plain silhouettes of two keys that are pictures on the command card
  'm-settings': 'x-stance-def',
  'm-continue': 'x-explore',
  'm-home': 'b-towncenter',   // (the top bar's town-center button keeps its silhouette, owner 2026-12-04)
};

// The sprite is put into the page ONCE and icons point into it (#gi-key).
// (A reference into the external file made the browser re-resolve it - and, with the server's no-store, fetch
// it again - every time a panel re-rendered: icons blinked.)
// The 284 KB file no longer holds the modules back (it was a top-level await here: one more round trip, started only
// after every module had arrived). index.html starts the download with the page (window.AEVUM_SPRITE: a promise of the
// file's text), so it is normally in the page before the first menu is built. main.js waits for spriteReady a short
// while before that menu; should the file be later still, the icons drawn meanwhile are empty and fill in by
// themselves when it arrives (a <use> finds its symbol as soon as it is in the document).
async function loadSprite() {
  if (typeof document === 'undefined' || document.getElementById('gi-sprite')) return;
  try {
    let txt = '';
    try { const early = typeof window !== 'undefined' && window.AEVUM_SPRITE; if (early) txt = await early; } catch (err) { txt = ''; }
    /* from the host: no-cache, revalidated with the ETag (a tiny 304) so a new icon shows at once despite /assets/ being
       cached a day; the CDN's copy at the pinned commit never changes */
    if (typeof txt !== 'string' || !txt.startsWith('<svg')) txt = await fetchAsset(SPRITE, undefined, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : ''));
    if (txt.startsWith('<svg') && !document.getElementById('gi-sprite')) {
      const holder = document.createElement('div');
      holder.id = 'gi-sprite'; holder.setAttribute('aria-hidden', 'true');
      holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      holder.innerHTML = txt;
      (document.body || document.documentElement).prepend(holder);
    }
  } catch (err) { console.warn('[icons]', err); }
}
// settles (never rejects) when the sprite is in the page, or could not be loaded
export const spriteReady = loadSprite();

// the keys drawn as pictures (assets/icons/img/<key>.webp); every unit and building of data.js has one
export const IMG_ICONS = new Set([
  'u-villager', 'u-spearman', 'u-swordsman', 'u-archer', 'u-lightcav', 'u-heavyinf', 'u-crossbow', 'u-knight', 'u-ram',
  'u-catapult', 'u-tradecart', 'u-musketeer', 'u-cannon', 'u-cuirassier', 'u-rifleman', 'u-artillery', 'u-longbow',
  'u-sharpshooter', 'u-bayonet', 'u-guardsman', 'u-healer', 'u-fishboat', 'u-transport', 'u-galley', 'u-galleon',
  'u-ironclad', 'u-train',
  'b-towncenter', 'b-house', 'b-farm', 'b-barracks', 'b-archery', 'b-stable', 'b-blacksmith', 'b-market', 'b-storage',
  'b-tower', 'b-wall', 'b-gate', 'b-university', 'b-castle', 'b-siege', 'b-factory', 'b-mill', 'b-lumbercamp',
  'b-minecamp', 'b-temple', 'b-academy', 'b-dock', 'b-bank', 'b-pasture', 'b-station', 'b-rail',
  // command card (owner 2026-12-04: "bu kısımdaki ikonlar da")
  'c-eco', 'c-mil', 'c-def', 'c-tra', 'x-stop', 'x-explore', 'x-delete', 'x-back', 'x-amove', 'x-patrol',
  'x-stance-aggr', 'x-stance-def', 'x-stance-hold', 'x-unload', 'x-trade', 'f-box', 'f-wedge', 'f-line',
  // building cards: age-up, town bell, rotate, move, the market's resources
  'c-ageup', 'c-bell', 'c-rotate', 'c-move', 'c-food', 'c-wood', 'c-stone',
]);
// every tech that can still be researched (the legacy ones keep their silhouette)
for (const [k, t] of Object.entries(TECHS)) if (!t.legacy) IMG_ICONS.add('t-' + k);
// (the URL is taken when the markup is made: the CDN while it works, the host after a few CDN failures)
const imgSrc = key => assetUrls('icons/img/' + key + '.webp')[0];

// (owner 2026-12-05: "oyundayken bu ikonların yüklendiğini görüyorum yavaş yavaş geliyorlar") a picture icon was only
// fetched the first time a panel showed it, so command cards filled in one by one. Once the menu is up, every picture
// icon (~170 files, ~1 MB) is fetched and decoded in the background, a few at a time; the Image objects are kept so the
// decoded pictures stay in memory. Same URL as ico() makes, so the panels then take them from the cache.
const preloaded = [];
export function preloadIcons() {
  if (typeof Image === 'undefined' || preloaded.length) return;
  const keys = [...IMG_ICONS]; let i = 0;
  const next = () => {
    for (let n = 0; n < 8 && i < keys.length; n++, i++) {
      const im = new Image(); im.decoding = 'async'; im.src = imgSrc(keys[i]); preloaded.push(im);
      if (im.decode) im.decode().catch(() => {});
    }
    if (i < keys.length) setTimeout(next, 40);
  };
  next();
}

// the markup of icon `key` (it is safe to put into innerHTML; toast() keeps exactly this markup)
export function ico(key, cls = '') {
  const img = IMG_ICONS.has(key);   // (checked before the alias: an alias always means the sprite symbol)
  if (ICON_ALIAS[key]) key = ICON_ALIAS[key];
  if (!OK.test(key)) key = 'x-unknown';
  if (img) return `<img class="gi gi-img${cls ? ' ' + cls : ''}" src="${imgSrc(key)}" alt="" aria-hidden="true" draggable="false">`;
  return `<svg class="gi${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#gi-${key}"></use></svg>`;
}
// matches the markup ico() makes, after HTML escaping (used to keep icons inside escaped text)
// (2026-12-04) an <img> icon is kept only with our own icon address (the pinned CDN or ./assets/icons/img/): text a
// player writes (chat, DMs, names) must never make another browser load an outside picture
export const ICO_ESCAPED_RE = /&lt;svg class=&quot;gi( [a-z0-9 -]+)?&quot; aria-hidden=&quot;true&quot;&gt;&lt;use href=&quot;#gi-[a-z0-9-]+&quot;&gt;&lt;\/use&gt;&lt;\/svg&gt;|&lt;img class=&quot;gi gi-img( [a-z0-9 -]+)?&quot; src=&quot;(?:https:\/\/cdn\.jsdelivr\.net\/gh\/flickrz\/aevum-rts@[0-9a-f]{7,40}\/|\.\/)assets\/icons\/img\/[a-z0-9-]+\.webp&quot; alt=&quot;&quot; aria-hidden=&quot;true&quot; draggable=&quot;false&quot;&gt;/g;
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
// escaped text in which our icons stay icons
export const keepIcons = escaped => String(escaped).replace(ICO_ESCAPED_RE, unesc);
// plain text without icon markup (for title attributes, aria labels, logs)
export const stripIcons = s => String(s).replace(/<svg class="gi[^]*?<\/svg>\s*/g, '').replace(/<img class="gi[^>]*>\s*/g, '');

export const RES_ICONS = { food: ico('r-food', 'res-food'), wood: ico('r-wood', 'res-wood'), stone: ico('r-stone', 'res-stone'), gold: ico('r-gold', 'res-gold') };
export const CAT_ICONS = { eco: ico('c-eco'), mil: ico('c-mil'), def: ico('c-def'), tra: ico('c-tra') };
export const NATURE_ICONS = { tree: ico('n-tree'), stone: ico('r-stone', 'res-stone'), gold: ico('r-gold', 'res-gold'), berries: ico('n-berries'), deer: ico('n-deer'), wolf: ico('n-wolf'), bear: ico('n-bear'), fish: ico('n-fish') };

// the data's emoji icons become sprite icons (UI only: the simulation never reads `icon`)
let applied = false;
export function applyIcons() {
  if (applied) return; applied = true;
  for (const [k, d] of Object.entries(UNITS)) d.icon = ico('u-' + k);
  for (const [k, d] of Object.entries(BUILDINGS)) d.icon = ico('b-' + k);
  for (const [k, d] of Object.entries(TECHS)) d.icon = ico('t-' + k);
}
