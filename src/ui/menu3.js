// Aevum - Main Menu v3 draft (?menu3), after the owner's mockup (2026-11-27): a top bar (logo left, a few tabs in a
// framed group, round icon buttons right), a left column (player card on a red banner, Duyurular, the big gold
// "Yeni Oyun", the play list as framed cards), the live village in the middle ringed by a dark forest vignette, the
// Genel Sohbet on the right and a slim tip bar at the bottom. Off without ?menu3; reuses newsBox / gchatPanel.
import { levelOf } from '../rank.js';
import { avatarEl, tpText, loginScreen, googleBlock, rankBadge, placementBadge } from './cloud-ui.js';
import { BANNER_COLORS, getBanner, paintBanner, ornamentOf, ORNAMENT_IDS } from './banner.js';
import { newsBox, hasUnreadNews, openNews } from './news-ui.js';
import { menuUpdates, hasUnseen } from './updates-ui.js';
import { interruptedEntry } from './notice-ui.js';
import { ico } from '../icons.js';
import { tr } from '../i18n.js';
import {
  MENU3, safe, h, htmlEl, ensureCss, clickOf, frameDemoCamera, confirmLogout, buildMenuChat, warmMenuModules, SVG_TROPHY,
  SVG_USER, SVG_GEAR, SVG_LOGOUT,
  SVG_NEWS, SVG_BULB, SVG_BELL, SVG_MAIL, SVG_GITHUB,
} from './menu-shared.js';
import { withBusy } from './busy.js';
import { privacyLink } from './privacy-ui.js';

// (owner 2026-12-03) the donation page
const SUPPORT_URL = 'https://buymeacoffee.com/sibersorfcu/e/605401';
import { assetUrls, cdnFailed } from '../cdn.js';
import { ITEM_ARTS, SVG_CHEV, SVG_PLANE, laurel } from './menu3-art.js';

export { MENU3 };

// (owner 2026-12-04: "süper durdu") the menu's buttons and tiles carry painted low-poly pictures in the style of the in-game
// icons, assets/icons/ui/menu/<key>.webp (128 px); the CDN first, the host if that fails (see the error listener in menu3Main)
const menuPic = (key) => {
  const u = assetUrls('icons/ui/menu/' + key + '.webp');
  return `<img class="m3-pic" src="${u[0]}"${u.length > 1 ? ` data-host="${u[1]}"` : ''} alt="" draggable="false" decoding="async">`;
};

const CSS_ID = 'aevum-menu3-css';
const FONT_ID = 'aevum-menu3-font';
const TIP_KEY = 'aevum.m3TipClosed';

const tipClosed = () => { try { return sessionStorage.getItem(TIP_KEY) === '1'; } catch { return false; } };
const closeTip = () => { try { sessionStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ } };
let mailDotNow = null, mailListening = false;   // the envelope's unread dot of the menu on screen (menu3Main)
let rankAskAt = 0;   // the last time the player card asked the server for the rank
let bannerDrawNow = null, bannerListening = false;   // the same for the player card's banner (one listener per session)

export function menu3Main(ui, note) {
  if (!ui._signedIn()) { loginScreen(ui); if (note) ui._menuNote(note); return; }
  ensureCss(FONT_ID, 'https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600&family=Alegreya:wght@500;600;700;800&family=Nunito:wght@500;600;700;800&display=swap');
  ensureCss(CSS_ID, new URL('./menu3.css', import.meta.url).href);
  frameDemoCamera(ui, { dist: 46, pitch: 1.0 });

  ui.menuEl.innerHTML = '';
  ui.menuEl.classList.remove('with-hud', 'm-left', 'm3-sub');

  const cloud = ui.app.cloud;
  const prof = safe(() => ui.app.getProfile(), null);
  const root = h('div', 'm3-root');
  root.addEventListener('error', (ev) => {
    const t = ev.target;
    if (!t || t.tagName !== 'IMG' || !t.dataset || !t.dataset.host) return;
    const host = t.dataset.host; delete t.dataset.host; cdnFailed(); t.src = host;
  }, true);
  const click = (fn) => clickOf(ui, fn);

  // the forest-dark ring around the village (under the panels, over the scene)
  root.append(h('div', 'm3-vignette'));   // (owner 2026-11-27: no drawn trees, castle or flowers behind the menu)

  // ==================== TOP BAR ====================
  const topbar = h('header', 'm3-topbar');

  const brand = h('div', 'm3-brand');
  brand.innerHTML = `${laurel('m3-laurel-l')}<span class="m3-brand-txt"><span class="m3-logo">AEVUM</span><span class="m3-tagline"></span></span>${laurel('m3-laurel-r')}`;
  brand.querySelector('.m3-tagline').textContent = tr('Çağları aş · Uygarlığını kur');

  // (owner 2026-12-04: "ortada logo olacak, üst ortadaki menüleri oradan alalım, kutucuklara koyalım") Arkadaşlar /
  // Güncellemeler / Nasıl Oynanır are a row of tiles under the play list now; the top bar keeps profile, logo and actions
  const tabs = h('nav', 'm3-tiles');
  tabs.setAttribute('aria-label', tr('Ana Menü'));
  const addTab = (iconHtml, label, fn, opts = {}) => {
    const b = h('button', 'm3-tile');
    b.type = 'button';
    b.innerHTML = `<span class="m3-tile-ico">${iconHtml}</span><span class="m3-tile-lbl"></span>`;
    b.querySelector('.m3-tile-lbl').textContent = label;
    if (opts.dot) b.append(h('span', 'm3-dot'));
    b.onclick = click(fn);
    return b;
  };
  const tabFriends = addTab(menuPic('friends'), tr('Arkadaşlar'), () => import('./friends-ui.js').then((m) => m.menuFriends(ui)));
  const tabUpdates = addTab(menuPic('updates'), tr('Güncellemeler'), () => menuUpdates(ui), { dot: hasUnseen() });
  const tabHow = addTab(menuPic('howto'), tr('Nasıl Oynanır'), () => ui._menuHowto());
  tabs.append(tabFriends, tabUpdates, tabHow);
  // (owner 2026-12-04: "bana özel istatistikler butonu olmasın, panel yaptık zaten") no owner-only Statistics tile: /admin has them

  const topActs = h('div', 'm3-top-actions');
  const roundBtn = (iconHtml, title, fn) => {
    const b = h('button', 'm3-rbtn');
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    b.innerHTML = iconHtml;
    b.onclick = click(fn);
    return b;
  };
  const bellDot = h('span', 'm3-dot m3-rbtn-dot');
  const syncBellDot = () => {
    const hasInvite = !!(typeof document !== 'undefined' && document.querySelector('.invite-card'));
    bellDot.classList.toggle('hidden', !(hasUnreadNews() || hasInvite));
  };
  const bellBtn = roundBtn(SVG_BELL, tr('Bildirimler'), () => openNews(ui, syncBellDot));
  bellBtn.append(bellDot);
  syncBellDot();
  // private messages (owner 2026-12-04: "sağ üstteki ikonlara mesaj ikonu ekleyelim, oradan görebilsin mesajlarını"):
  // the envelope opens the messages window (dm-ui.js); its gold dot follows the unread count (aevum:dm-unread)
  const mailDot = h('span', 'm3-dot m3-rbtn-dot hidden');
  const mailBtn = roundBtn(SVG_MAIL, tr('Mesajlar'), () => import('./dm-ui.js').then((d) => d.openMessages(ui)).catch((e) => console.warn('[dm]', e)));
  mailBtn.append(mailDot);
  if (typeof window !== 'undefined') {
    // one listener for the whole session that updates the dot of the menu on screen (a listener per menu build kept
    // every old menu alive: review 2026-12-04)
    mailDotNow = mailDot;
    if (!mailListening) {
      mailListening = true;
      window.addEventListener('aevum:dm-unread', (e) => { if (mailDotNow && mailDotNow.isConnected) mailDotNow.classList.toggle('hidden', !((e && e.detail && e.detail.n) > 0)); });
    }
    if (cloud && cloud.loggedIn) import('./dm-ui.js').then((d) => { mailDot.classList.toggle('hidden', !(d.dmUnread() > 0)); d.refreshDmUnread(ui); }).catch(() => {});
  }
  // (owner 2026-12-03: "toparla, çok karışık") the support link lives in the top bar, a gold pill before the bell
  const sup = h('a', 'm3-support');
  sup.href = SUPPORT_URL;
  sup.target = '_blank';
  sup.rel = 'noopener noreferrer';
  sup.title = tr('Sunucu ve geliştirme masraflarına katkı') + ' · ' + tr('Bağışlar ödeme sayfasında işlenir; oyunda bir avantaj vermez.');
  sup.innerHTML = `<b></b>`;   // (owner 2026-12-04: "ikon olmasın o yazıda") just the gold text
  sup.querySelector('b').textContent = tr("Aevum'a Destek Ol");
  sup.onclick = () => { safe(() => ui._click()); };
  const gearBtn = roundBtn(SVG_GEAR, tr('Ayarlar'), () => ui._menuSettings());
  topActs.append(sup, bellBtn, mailBtn, gearBtn);   // (+ Profil before the gear and Çıkış after it, added with the player card below)

  // (the player card is built below and goes first: profile top-left, logo in the middle, actions top-right)

  // ==================== BODY ====================
  const body = h('div', 'm3-body');
  const leftCol = h('aside', 'm3-left-col');
  const leftInner = h('div', 'm3-left-inner');

  if (note) { const nEl = h('div', 'm3-note', String(note)); nEl.setAttribute('role', 'status'); leftInner.append(nEl); }
  if (cloud && cloud.loggedIn && cloud.status === 'expired') {
    const exp = h('div', 'm3-frame m3-expired');
    exp.append(h('div', 'mperr', tr('Oturumun sona erdi: aynı Google hesabıyla tekrar giriş yap.')), googleBlock(ui, { small: true }));
    leftInner.append(exp);
  }

  // 1) the player card, top-left in the bar (owner 2026-12-04): the red banner with the avatar hangs from the top edge,
  //    beside it name, Profil / Çıkış, rank and the TP bar
  const openProfile = click(() => import('./profile-ui.js').then((m) => m.openProfile(ui)));
  const pCard = h('div', 'm3-player m3-tprof');
  const pBanner = h('button', 'm3-pbanner');
  pBanner.type = 'button'; pBanner.title = tr('Profil'); pBanner.tabIndex = -1;   // (the whole card opens the profile, below)
  // (owner 2026-12-04: "ikonları ürettiğimiz gibi bir şey üretelim, oyuna uyumlu olsun") a painted low-poly banner, the
  // avatar sits in its gold ring; the CDN first, the host if that fails (src/cdn.js)
  const bUrls = assetUrls('icons/ui/banner.webp');
  const bImg = document.createElement('img');
  bImg.className = 'm3-pbanner-img'; bImg.alt = ''; bImg.draggable = false; bImg.decoding = 'sync';   // (no blank frame when the bar is rebuilt)
  if (bUrls.length > 1) bImg.dataset.host = bUrls[1];   // (root's error listener falls back to the host)
  bImg.src = bUrls[0];
  pBanner.append(bImg);
  const avRing = h('span', 'm3-avring');
  pBanner.append(avRing);
  // (owner 2026-12-04: "sancak dursun", its colour is the player's own: Profil Ayarları > Sancağın, src/ui/banner.js;
  //  the ring holds the avatar, the same picture as the profile: "sancak resmi ile avatar resmi aynı olsun")
  const drawBanner = () => {
    const cur = safe(() => ui.app.getProfile(), prof) || prof;
    const b = getBanner(cur && cur.uid);
    paintBanner(bImg, b.c);
    const col = BANNER_COLORS.find((x) => x.id === b.c) || BANNER_COLORS[0];
    pCard.style.setProperty('--bn', col.rgb);
    avRing.textContent = '';
    avRing.append(avatarEl(cur ? cur.avatar : null, cur ? cur.uid : '', 'm3-av'));
  };

  const pBody = h('div', 'm3-pbody');
  const pTop = h('div', 'm3-ptop');
  const pName = h('button', 'm3-pname', (prof && prof.name) || tr('Oyuncu'));
  pName.title = pName.textContent;
  pName.type = 'button'; pName.tabIndex = -1;
  // (owner 2026-12-04: "profil ve çıkış şeylerini en sağa, ayarlar ikonlarının olduğu kısma ikon olarak koy")
  const profBtn = roundBtn(SVG_USER, tr('Profil'), () => import('./profile-ui.js').then((m) => m.openProfile(ui)));
  const outBtn = roundBtn(SVG_LOGOUT, tr('Çıkış'), () => confirmLogout(ui));
  if (!cloud || !cloud.loggedIn) outBtn.disabled = true;
  topActs.insertBefore(profBtn, gearBtn);
  topActs.append(outBtn);
  pTop.append(pName);
  const pRank = h('div', 'm3-prank');
  const tpBar = h('div', 'm3-tpbar'); const tpFill = document.createElement('i'); tpBar.append(tpFill);
  const tpRow = h('div', 'm3-tprow');
  const lvCircle = h('span', 'm3-lvcircle'); const tpNums = h('span', 'm3-tpnums');
  tpRow.append(lvCircle, tpNums);
  pBody.append(pTop, pRank, tpBar, tpRow);
  // (owner 2026-12-04) the level as a wax seal in the banner's colour at the card's right end
  const pSeal = h('span', 'm3-pseal'); pSeal.setAttribute('aria-hidden', 'true');
  pCard.append(pBanner, pBody, pSeal);
  pCard.classList.add('m3-pcard');
  drawBanner();
  bannerDrawNow = () => { if (pCard.isConnected) drawBanner(); };
  if (!bannerListening) { bannerListening = true; addEventListener('aevum-banner', () => { if (bannerDrawNow) bannerDrawNow(); }); }
  // (owner 2026-12-04: "kullanıcı profil kısmından tıkladığında da gidebilsin profiline") the whole block - banner, name, rank, TP bar - opens the profile
  pCard.title = tr('Profil'); pCard.setAttribute('role', 'button'); pCard.tabIndex = 0; pCard.onclick = openProfile;
  pCard.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProfile(); } };
  const drawPlayer = () => {
    const cur = safe(() => ui.app.getProfile(), prof);
    if (cur && cur.name) { pName.textContent = cur.name; pName.title = cur.name; }
    const tpVal = cloud && cloud.loggedIn && cloud.tp ? cloud.tp.tp : 0;
    const L = levelOf(tpVal);
    pRank.textContent = tr('Seviye {0} · {1}', L.level, L.rank);
    lvCircle.textContent = String(L.level);
    pSeal.textContent = String(L.level);
    // the card is dressed by the level rank (bronze, silver, gold, imperial edges) and shows the skill rank beside the name
    pCard.dataset.orn = ORNAMENT_IDS[ornamentOf(L.level)];
    for (const o of pTop.querySelectorAll('.m3-ptier')) o.remove();
    const rk = cloud && cloud.loggedIn ? cloud.rank : null;
    if (rk && rk.placed) { const tb = rankBadge(rk.tier, 'm3-ptier'); if (tb) pTop.append(tb); }
    else if (rk) pTop.append(placementBadge(rk.mp, rk.mpNeed, 'm3-ptier'));   // (no tier yet: "Yerleştirme 3/10", a goal instead of a blank)
    // (owner 2026-12-04: "buradaki rank yazısı nerede") the rank only rides on a fresh ticket; a game opened again reuses the
    // stored ticket, so ask the server once (at most every 60 s after a failure). myRank() emits, which redraws this card.
    else if (cloud && cloud.loggedIn && typeof cloud.myRank === 'function' && Date.now() - rankAskAt > 60000) {
      rankAskAt = Date.now();
      safe(() => cloud.myRank().catch((e) => console.warn('[rank]', e && e.message)));
    }
    tpFill.style.width = Math.round(L.frac * 100) + '%';
    // (owner 2026-12-04: "şu alt kısmı toparla, bir karışıklık var") one reading: what you have / what the next level needs
    tpNums.textContent = '';
    const loc = (n) => (n | 0).toLocaleString(document.documentElement.lang || undefined);
    tpNums.append(h('b', 'm3-tpcur', loc(L.tp)), document.createTextNode(' / ' + tpText(L.next)));
    tpNums.title = tr('Seviye {0} için {1} TP kaldı', L.level + 1, Math.max(0, L.next - L.tp));
  };
  drawPlayer();
  if (cloud && typeof cloud.onChange === 'function') {
    const off = cloud.onChange(() => { if (!topbar.isConnected) { off(); return; } drawPlayer(); });   // (the bar also rides on the other menu screens)
  }
  topbar.append(pCard, brand, topActs);

  // 2) Duyurular (newsBox, embedded, with paging dots)
  let newsEl = null;
  safe(() => {
    const nb = newsBox(ui, { embedded: true, pager: true, onSeen: syncBellDot });
    if (!nb) return;
    nb.classList.add('m3-news', 'm3-frame');
    const head = nb.querySelector('.news-head');
    if (head) head.prepend(htmlEl('span', 'm3-card-ico', SVG_NEWS));
    const main = nb.querySelector('.news-main');
    if (main) main.append(htmlEl('span', 'm3-news-chev', SVG_CHEV));
    newsEl = nb;   // (owner 2026-11-27: under the play list)
  });

  // 3) the play list, "Yeni Oyun" first (owner 2026-12-04: "diğerleriyle aynı olsun, ikon da onlarla aynı boyutta" - no big gold
  //    button any more, the same row as the others)
  const listEl = h('div', 'm3-list');
  const addItem = (iconHtml, title, sub, fn, cls = '') => {
    const b = h('button', 'm3-item' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.innerHTML = `<span class="m3-item-art" aria-hidden="true">${ITEM_ARTS[listEl.childElementCount % ITEM_ARTS.length]}</span><span class="m3-item-ico">${iconHtml}</span><span class="m3-item-txt"><b class="m3-item-title"></b><small class="m3-item-sub"></small></span><span class="m3-chev">${SVG_CHEV}</span>`;
    b.querySelector('.m3-item-title').textContent = title;
    b.querySelector('.m3-item-sub').textContent = sub || '';
    b.onclick = click(fn);
    listEl.append(b);
    return b;
  };
  addItem(menuPic('play'), tr('Yeni Oyun'), tr('Harita ve ayarlar'), () => ui._menuSetup(), 'm3-item-new');
  if (ui.game && !ui.game.over && !ui.app.demo && !ui.app.net) {
    addItem(ico('x-speed'), tr('Oyuna Dön'), tr('kaldığın yer'), () => { ui.showHUD(); ui.app.setPaused?.(false); }, 'm3-item-resume');
  }
  const multiCard = addItem(menuPic('multi'), tr('Çok Oyunculu'), tr('Davet et, birlikte oyna'), () => ui._menuMulti());
  safe(() => interruptedEntry(ui, listEl, multiCard));
  addItem(menuPic('sandbox'), tr('Sandbox'), tr('Serbest kur'), () => ui._menuSetup(true));
  // (opening the save freezes the page: the card shows its ring first, src/ui/busy.js)
  const contCard = addItem(menuPic('cont'), tr('Devam Et'), '…', () => withBusy(contCard, () => Promise.resolve(safe(() => ui.app.continueLast(), false)).then((ok) => {
    if (!ok && ui.app.lastLoadError && ui.mode === 'menu') ui._menuSaves(ui.app.lastLoadError);
  }).catch(() => {}), { paint: true }));
  const savesCard = addItem(menuPic('saves'), tr('Kayıtlı Oyunlar'), '', () => ui._menuSaves());
  contCard.disabled = true;
  // (this PC's saves at once, the cloud's when they arrive: last = the list is complete. Until then no saves here
  //  is not yet "Kayıt yok": the sign stays "…")
  const fillSaves = (l, last) => {
    if (!listEl.isConnected) return;
    const n = (l && l.length) | 0;
    contCard.disabled = !n;
    const cs = contCard.querySelector('.m3-item-sub'); if (cs) cs.textContent = n ? tr('Son kayıttan') : last ? tr('Kayıt yok') : '…';
    const ss = savesCard.querySelector('.m3-item-sub'); if (ss) ss.textContent = n ? n + tr(' kayıt') : last ? tr('Kayıt yok') : '';
  };
  if (ui.app.watchSaves) safe(() => ui.app.watchSaves(fillSaves));
  else Promise.resolve(safe(() => ui.app.listSaves(), [])).then((l) => fillSaves(l, true), () => fillSaves([], true));
  leftInner.append(listEl, tabs);
  if (newsEl) leftInner.append(newsEl);
  leftCol.append(leftInner);
  // (owner 2026-12-03) the bottom-left corner: one small line, GitHub and privacy (the support link is in the top bar)
  const gh = h('a', 'm3-flink');
  gh.href = 'https://github.com/flickrz/aevum-rts';
  gh.target = '_blank';
  gh.rel = 'noopener noreferrer';
  gh.title = 'github.com/flickrz/aevum-rts';
  gh.innerHTML = `<span class="m3-gh-ico" aria-hidden="true">${SVG_GITHUB}</span><span></span>`;
  gh.querySelector('span:last-child').textContent = tr('Geliştirmeye katıl');
  const links = h('div', 'm3-flinks');
  links.append(gh, h('span', 'm3-fdot', '·'), privacyLink(ui, 'm3-flink m3-priv'));
  const foot = h('div', 'm3-foot');
  foot.append(links);
  leftCol.append(foot);

  // the middle: the live village and the tip bar at the bottom
  const stage = h('div', 'm3-stage');
  if (!tipClosed()) {
    const tip = h('div', 'm3-tip m3-frame');
    const tipBody = htmlEl('button', 'm3-tip-body',
      `<span class="m3-tip-ico" aria-hidden="true">${SVG_BULB}</span>` +
      `<span class="m3-tip-txt">${tr('<b>Önerin mi var?</b> <b>Buraya tıkla ve yaz</b> ya da sohbete <b class="cmention">@claude</b> ile yaz. Her gece 03.00 civarında tüm öneri ve hata bildirimleri toplanıp değerlendirilir, birkaç saat içinde oyuna eklenir.')}</span>`);
    tipBody.type = 'button';
    tipBody.onclick = click(() => ui._fbBox());
    const tipX = htmlEl('button', 'm3-tip-x', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>');
    tipX.type = 'button'; tipX.title = tr('Kapat'); tipX.setAttribute('aria-label', tr('Kapat'));
    tipX.onclick = (ev) => { ev.stopPropagation(); safe(() => ui._click()); closeTip(); tip.remove(); };
    tip.append(tipBody, tipX);
    stage.append(tip);
  }

  // the right: Genel Sohbet
  const chatCol = h('div', 'm3-chat-col');
  safe(() => {
    const gc = buildMenuChat(ui, { cls: 'm3-chat', titleWrapCls: 'm3-chat-titlewrap', icoCls: 'm3-card-ico', rulesIcoCls: 'm3-rules-ico', sendIcoCls: 'm3-send-ico', iconOnlySend: true });
    if (!gc) return;
    gc.classList.add('m3-frame');
    const plane = gc.querySelector('.m3-send-ico'); if (plane) plane.innerHTML = SVG_PLANE;
    chatCol.append(gc);
    // (owner 2026-12-02: "bitişik olmasın, biraz ayrı olsun") Haftanın Oyuncuları as its own card under the chat
    const ws = gc.querySelector('.gc-wsec');
    if (ws) {
      gc.classList.remove('gc-split');
      const wc = h('aside', 'gchat panel m3-chat m3-wcard m3-frame');
      const wt = ws.querySelector('.gc-wtitle');
      if (wt) wt.prepend(htmlEl('span', 'm3-card-ico', SVG_TROPHY));
      wc.append(ws);
      chatCol.append(wc);
    }
  });

  body.append(leftCol, stage, chatCol);
  root.append(topbar, body);
  ui.menuEl.append(root);
  ui._m3Top = topbar;   // (owner 2026-12-04: "üst bar kaybolmasın") UI._menuBox puts this same bar over every other menu screen
  ui._m3Redraw = () => { drawBanner(); drawPlayer(); };   // (UI._menuBox: the avatar / name may have changed meanwhile)
  warmMenuModules(ui);   // (once, in idle time: the modules behind the first clicks)
}

export default { MENU3, menu3Main };
