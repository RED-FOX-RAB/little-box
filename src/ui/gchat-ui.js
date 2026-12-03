// Aevum - "Genel Sohbet": one chat room for everyone signed in, shown on the right of the main menu and on the
// multiplayer screen (owner 2026-11-26). Lines come from the game server (server.js /mp/gchat): the history when a panel
// opens, then each new line through the inbox long-poll the game already keeps (main.js -> gchatIn), so it costs no
// extra connection. Community rules are shown once before the first line. A name opens a small profile card with
// "Arkadaş Ekle" and "Davet Et". Every name and line goes in via textContent.
import { avatarEl, rankBadge } from './cloud-ui.js';
import { levelOf } from '../rank.js';
import { logChat, clipChat, FB_MAX, chatMax } from '../chatlog.js';
import { withMention, hasClaude } from './mention.js';
import { tr, pn } from '../i18n.js';
import { withBusy } from './busy.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; };
const safe = (fn, fb) => { try { return fn(); } catch (e) { console.warn(e); return fb; } };
const errText = (e) => (e && e.message) || String(e || tr('Hata'));
const RULES_KEY = 'aevum.gchatRules';
const MAX = 80;

// the lines seen so far (kept while the page is open, shared by every panel) and the open panels' redraw functions
const lines = [];
let lastId = 0;
let fetched = false;   // the history has come back at least once (before that an empty list means "on its way", not "no lines")
const views = new Set();

function add(arr) {
  let n = 0;
  for (const m of arr || []) {
    if (!m || typeof m.id !== 'number' || m.id <= lastId) continue;
    lines.push(m); lastId = m.id; n++;
  }
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  if (n) for (const v of views) safe(() => v());
}
// a line pushed by the server through the inbox (main.js)
export function gchatIn(m) { add([m]); }
// (server.js gchatMaskOut) an account was banned: its lines already on screen get every letter as '*'
export function gchatMask(fb) {
  let n = 0;
  for (const m of lines) if (m.fb === fb && /[^\s*]/.test(m.text || '')) { m.text = String(m.text).replace(/\S/g, '*'); n++; }
  if (n) for (const v of views) safe(() => v());
}

const rulesOk = () => { try { return localStorage.getItem(RULES_KEY) === '1'; } catch (e) { return false; } };
const RULES = [
  'Herkese saygılı ol: hakaret, küfür, aşağılama ve kişisel saldırı yok.',
  'Irk, din, cinsiyet ya da kimlik üzerinden nefret söylemi yasak.',
  'Spam, flood ve reklam yapma; aynı şeyi tekrar tekrar yazma.',
  'Kendinin ya da başkasının kişisel bilgilerini (telefon, adres, şifre) paylaşma.',
  'Maç içi atışma oyunun tadı kadar; gerçek hayata ve kişiye taşıma.',
  'Kuralları çiğneyen hesaplar uyarısız olarak oyundan uzaklaştırılabilir.',
];

// a small overlay with a panel on the menu
function overlay(ui, cls) {
  ui.menuEl.querySelector('.gc-ov')?.remove();
  const ov = h('div', 'gc-ov');
  const p = h('div', 'gc-modal panel ' + (cls || ''));
  const x = h('button', 'news-x', '✕'); x.type = 'button'; x.title = tr('Kapat');
  const close = () => { ov.remove(); removeEventListener('keydown', key, true); };
  const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
  x.onclick = close;
  ov.onclick = (ev) => { if (ev.target === ov) close(); };
  addEventListener('keydown', key, true);
  p.append(x); ov.append(p); ui.menuEl.append(ov);
  return { p, close };
}

// the community rules; onOk: shown with "Kabul ediyorum" before the first line
export function showRules(ui, onOk) {
  const { p, close } = overlay(ui, 'gc-rules');
  p.append(h('h2', '', tr('Topluluk Kuralları')));
  const ul = h('ul', 'gc-rlist'); for (const r of RULES) ul.append(h('li', '', tr(r))); p.append(ul);
  p.append(h('p', 'gc-rnote', tr('Sohbet herkese açıktır ve kayıt altındadır. Uygunsuz bir şey görürsen @claude ile bildirebilirsin.')));
  if (onOk) {
    const b = h('button', 'mbtn primary', tr('Kabul ediyorum')); b.type = 'button';
    b.onclick = () => { try { localStorage.setItem(RULES_KEY, '1'); } catch (e) { /* ignore */ } close(); onOk(); };
    p.append(b);
  }
}

// a player's card: avatar, name, level, games; "Arkadaş Ekle" and "Davet Et"
export async function showPlayer(ui, m) {
  safe(() => ui._click());
  const cloud = ui.app.cloud;
  const { p, close } = overlay(ui, 'gc-prof');
  const top = h('div', 'gc-ptop');
  top.append(avatarEl(m.av, m.uid, 'av-md'));
  const nm = h('div', 'gc-pname');
  const nmTop = h('div', 'gc-pnamerow');
  nmTop.append(h('b', '', pn(m.name) || tr('Oyuncu')));
  if (m.rt) { const tb = rankBadge(m.rt, 'gc-tier'); if (tb) nmTop.append(tb); }
  if (m.own) nmTop.append(h('span', 'gc-own', tr('Geliştirici')));
  nm.append(nmTop);
  const lv = levelOf(m.tp | 0);
  const lvLine = tr('Seviye {0}', lv.level) + ' · ' + lv.rank + (m.rt && Number.isFinite(Number(m.rr)) ? ' · ' + tr('Rank {0}', m.rr | 0) : '');
  nm.append(h('small', 'prof-dim', lvLine));
  top.append(nm); p.append(top);
  const stats = h('div', 'gc-pstats prof-dim', tr('Yükleniyor...')); p.append(stats);
  const msg = h('div', 'mperr hidden'); p.append(msg);
  const say = (t, good) => { msg.textContent = t; msg.className = 'mperr' + (good ? ' prof-ok' : ''); };
  const acts = h('div', 'gc-pacts'); p.append(acts);
  const me = cloud && cloud.user && cloud.user.uid;
  if (m.fb === me) { stats.textContent = tr('Bu sensin.'); return; }
  const card = { fb: m.fb, name: m.name, avatar: m.av || null };
  safe(() => cloud.playerCard(m.fb).then((c) => {
    if (!c) { stats.textContent = ''; return; }
    card.avatar = c.avatar; stats.textContent = tr('{0} maç · {1} zafer', c.games, c.wins);
  }).catch(() => { stats.textContent = ''; }));
  const add = h('button', 'mbtn small', tr('+ Arkadaş Ekle')); add.type = 'button';
  const inv = h('button', 'mbtn small primary', tr('Davet Et')); inv.type = 'button';
  acts.append(add, inv);
  safe(() => cloud.friends().then((l) => { if (l.some((f) => f.fb === m.fb)) { add.disabled = true; add.textContent = tr('✔ Arkadaşın'); } }).catch(() => {}));
  add.onclick = () => {
    safe(() => ui._click());
    withBusy(add, async () => {
      const r = await cloud.addFriend(card);
      if (!r.ok) { say(r.error, false); return; }
      add.textContent = tr('✔ Arkadaşın'); add.disabled = true; say(tr('{0} arkadaş listene eklendi.', pn(m.name)), true);
    });
  };
  inv.onclick = () => {
    safe(() => ui._click()); say(tr('Oda kuruluyor...'), true);
    withBusy(inv, async () => {
      try {
        let s = ui.lobbySession;
        if (!(s && s.state && s.state.code)) { s = await ui._mpSession(); await s.host(); }
        const r = await cloud.invite(m.fb, s.state.code);
        close();
        if (ui.lobbySession !== s) ui.showLobby(s);
        safe(() => ui.toast(r.online ? '✉ ' + tr('{0} davet edildi.', pn(m.name)) : tr('{0} şu an çevrimdışı.', pn(m.name)), r.online ? 'good' : 'warn'));
      } catch (e) { say(tr('Davet edilemedi: {0}', errText(e)), false); }
    });
  };
}

const fmtTime = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const renderChatText = (s) => {
  const sp = h('span', 'gc-text');
  const parts = String(s || '').split(/(@claude)/gi);
  for (const pt of parts) {
    if (!pt) continue;
    if (/^@claude$/i.test(pt)) sp.append(h('span', 'cmention', pt));
    else sp.append(document.createTextNode(pt));
  }
  return sp;
};

// subtle cozy name colours for menu2 (deterministic per player)
const NAME_COLS = ['#e6c26b', '#d99b66', '#9ec5e6', '#9cd4a4', '#d8a6cf', '#e3a691', '#b7c9e2', '#d2c28b'];
function nameCol(key) {
  let s = String(key || ''), x = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
  return NAME_COLS[x % NAME_COLS.length];
}

// -> the panel element (it keeps itself up to date while it is on screen)
export function gchatPanel(ui, opts) {
  const cloud = ui.app.cloud;
  const colorNames = !!(opts && opts.colorNames);
  const showWeekly = !!(opts && opts.weekly);
  const wrap = h('aside', 'gchat panel');
  const head = h('div', 'gc-head');
  const title = h('span', 'gc-title', tr('Genel Sohbet'));
  const onBadge = h('span', 'gc-online hidden');
  const onDot = h('i', 'gc-ondot');
  const onNum = h('b', '', '');
  onBadge.append(onDot, onNum);
  head.append(title, onBadge);
  let weeklyBox = null, weeklySec = null, wTitleTxt = null, wSub = null, tabWeekly = null, tabRanks = null;
  const rb = h('button', 'gc-rbtn', tr('Kurallar')); rb.type = 'button'; rb.onclick = () => { safe(() => ui._click()); showRules(ui); };
  head.append(rb);
  const list = h('div', 'gc-list');
  list.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  // (owner 2026-12-02: "ikiye böl, üst genel sohbet, alt haftanın oyuncuları; tıklamak durumunda kalınmasın") the weekly
  // top list sits under the chat, always in view, with tabs for "Haftalık" (default) and "Sıralama" (Elo rating)
  if (showWeekly) {
    wrap.classList.add('gc-split');
    weeklySec = h('section', 'gc-wsec');
    const wh = h('div', 'gc-whead');
    const wt = h('span', 'gc-wtitle');
    wTitleTxt = h('span', 'gc-wtitle-txt', tr('Haftanın Oyuncuları'));
    wt.append(wTitleTxt);
    const wTabs = h('div', 'gc-wtabs');
    wTabs.setAttribute('role', 'tablist');
    tabWeekly = h('button', 'gc-wtab on', tr('Haftalık'));
    tabWeekly.type = 'button'; tabWeekly.setAttribute('role', 'tab'); tabWeekly.setAttribute('aria-selected', 'true');
    tabRanks = h('button', 'gc-wtab', tr('Sıralama'));
    tabRanks.type = 'button'; tabRanks.setAttribute('role', 'tab'); tabRanks.setAttribute('aria-selected', 'false');
    wTabs.append(tabWeekly, tabRanks);
    wh.append(wt, wTabs);
    wSub = h('div', 'gc-wsub', tr('Son 7 günde kazanılan TP'));
    weeklyBox = h('div', 'gc-weekly');
    weeklyBox.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
    weeklySec.append(wh, wSub, weeklyBox);
  }
  const form = h('form', 'gc-form');
  const inp = h('input', 'mpinput gc-inp');
  inp.maxLength = FB_MAX;
  inp.autocomplete = 'off';
  inp.spellcheck = false;
  inp.placeholder = tr('Herkese yaz… (@claude: hata / öneri)');
  inp.setAttribute('aria-label', tr('Genel sohbete yaz'));
  inp.onkeydown = (ev) => ev.stopPropagation();
  inp.onkeyup = (ev) => ev.stopPropagation();
  const go = h('button', 'mbtn small primary gc-go', tr('Gönder')); go.type = 'submit';
  const msg = h('div', 'gc-msg hidden');
  form.append(withMention(inp), go);
  wrap.append(head, list, msg, form);
  if (weeklySec) wrap.append(weeklySec);
  let loadWeekly = null;
  if (showWeekly && weeklyBox) {
    let wSeq = 0, wDone = false, rDone = false, wTab = 'weekly';
    const showWait = () => { weeklyBox.textContent = ''; const w = h('div', 'gc-wait'); w.append(h('i'), h('i'), h('i')); weeklyBox.append(w); };
    const renderWeekly = (rows) => {
      weeklyBox.textContent = '';
      if (!rows.length) { weeklyBox.append(h('div', 'prof-dim gc-empty', tr('Son 7 günde henüz TP kazanan oyuncu yok.'))); return; }
      rows.forEach((p, idx) => {
        const rank = idx + 1;
        const row = h('div', 'gc-wrow' + (rank <= 3 ? ' top' + rank : ''));
        row.append(h('span', 'gc-wrank', '#' + rank));
        row.append(avatarEl(p.avatar, p.name || String(rank), 'av-sm'));
        row.append(h('span', 'gc-wname', pn(p.name) || tr('Oyuncu')));
        row.append(h('span', 'gc-wtp', tr('{0} TP', p.tp | 0)));
        weeklyBox.append(row);
      });
    };
    const renderRanks = (rows) => {
      weeklyBox.textContent = '';
      if (!rows.length) { weeklyBox.append(h('div', 'prof-dim gc-empty', tr('Henüz sıralamaya giren oyuncu yok.'))); return; }
      rows.forEach((p, idx) => {
        const rank = idx + 1;
        const row = h('div', 'gc-wrow' + (rank <= 3 ? ' top' + rank : ''));
        row.append(h('span', 'gc-wrank', '#' + rank));
        row.append(avatarEl(p.avatar, p.name || String(rank), 'av-sm'));
        row.append(h('span', 'gc-wname', pn(p.name) || tr('Oyuncu')));
        const tb = rankBadge(p.tier, 'gc-wtier'); if (tb) row.append(tb);
        row.append(h('span', 'gc-wtp', String(p.r | 0)));
        weeklyBox.append(row);
      });
    };
    loadWeekly = async () => {
      const seq = ++wSeq;
      if (!wDone) showWait();
      try {
        const data = cloud && cloud.weeklyTop
          ? await cloud.weeklyTop()
          : await fetch('/mp/weekly').then((r) => (r.ok ? r.json() : Promise.reject(new Error(tr('Sıralama alınamadı ({0}).', r.status)))));
        if (seq !== wSeq || wTab !== 'weekly') return;
        wDone = true;
        renderWeekly(Array.isArray(data && data.players) ? data.players : []);
      } catch (e) {
        if (seq !== wSeq || wTab !== 'weekly' || wDone) return;
        weeklyBox.textContent = '';
        weeklyBox.append(h('div', 'prof-dim gc-empty', errText(e)));
      }
    };
    const loadRanks = async () => {
      const seq = ++wSeq;
      if (!rDone) showWait();
      try {
        const data = cloud && cloud.rankTop
          ? await cloud.rankTop()
          : await fetch('/mp/ranks').then((r) => (r.ok ? r.json() : Promise.reject(new Error(tr('Sıralama alınamadı ({0}).', r.status)))));
        if (seq !== wSeq || wTab !== 'ranks') return;
        rDone = true;
        renderRanks(Array.isArray(data && data.players) ? data.players : []);
      } catch (e) {
        if (seq !== wSeq || wTab !== 'ranks' || rDone) return;
        weeklyBox.textContent = '';
        weeklyBox.append(h('div', 'prof-dim gc-empty', errText(e)));
      }
    };
    const setWTab = (next) => {
      if (next === wTab) return;
      safe(() => ui._click());
      wTab = next;
      const isW = wTab === 'weekly';
      if (tabWeekly) { tabWeekly.classList.toggle('on', isW); tabWeekly.setAttribute('aria-selected', String(isW)); }
      if (tabRanks) { tabRanks.classList.toggle('on', !isW); tabRanks.setAttribute('aria-selected', String(!isW)); }
      if (wTitleTxt) wTitleTxt.textContent = isW ? tr('Haftanın Oyuncuları') : tr('Sıralama');
      if (wSub) wSub.textContent = isW ? tr('Son 7 günde kazanılan TP') : tr('İnsan rakiplere karşı Rank puanı');
      if (isW) { wDone = false; loadWeekly(); } else { rDone = false; loadRanks(); }
    };
    if (tabWeekly) tabWeekly.onclick = () => setWTab('weekly');
    if (tabRanks) tabRanks.onclick = () => setWTab('ranks');
    loadWeekly();
    // (the list changes slowly: again every 5 minutes while the menu is open)
    const wt = setInterval(() => {
      if (wrap._shown && !wrap.isConnected) { clearInterval(wt); return; }
      if (!document.hidden && wrap.isConnected) { if (wTab === 'weekly') loadWeekly(); else loadRanks(); }
    }, 300000);
  }
  if (!cloud || !cloud.loggedIn) {
    list.append(h('div', 'prof-dim gc-empty', tr('Sohbet için giriş yap.')));
    form.classList.add('hidden');
    return wrap;
  }
  let msgT = 0;
  const say = (t, ok = false) => {
    clearTimeout(msgT);
    msg.textContent = t || '';
    msg.className = 'gc-msg' + (ok ? ' prof-ok' : '') + (t ? '' : ' hidden');
    if (t && ok) msgT = setTimeout(() => { msg.textContent = ''; msg.className = 'gc-msg hidden'; }, 4000);
  };
  const fmt = fmtTime;
  const renderText = renderChatText;
  let pending = null;   // {text, t, name, fb}: the line being sent
  let loadErr = '';     // the history request failed (shown while there is no line)
  const draw = () => {
    if (!wrap.isConnected) { if (wrap._shown) views.delete(draw); return; }   // (not on the page yet: drawn once it is)
    wrap._shown = true;
    const end = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.textContent = '';
    if (!lines.length && !pending) {
      // (owner 2026-12-01: the menu said "no messages" while the lines were still on their way) three small dots until
      // the first answer; the empty text only for a history that really is empty
      if (loadErr) list.append(h('div', 'prof-dim gc-empty', loadErr));
      else if (fetched) list.append(h('div', 'prof-dim gc-empty', tr('Henüz mesaj yok. İlk merhabayı sen de.')));
      else {
        const w = h('div', 'gc-wait'); w.setAttribute('role', 'status'); w.setAttribute('aria-label', tr('Yükleniyor...'));
        w.append(h('i'), h('i'), h('i'));
        list.append(w);
      }
    }
    for (const m of lines) {
      const r = h('div', 'gc-line' + (m.own ? ' own' : ''));
      r.append(h('span', 'gc-time', fmt(m.t)));
      const n = h('button', 'gc-name', pn(m.name) || tr('Oyuncu')); n.type = 'button';
      if (colorNames) n.style.color = m.own ? '#f0cf7a' : nameCol(m.fb || m.name);
      n.title = tr('Profili gör');
      n.onclick = () => showPlayer(ui, m);
      r.append(n);
      if (m.rt) { const tb = rankBadge(m.rt, 'gc-tier'); if (tb) r.append(tb); }
      if (m.own) r.append(h('span', 'gc-own', tr('Geliştirici')));
      r.append(renderText(m.text));
      list.append(r);
    }
    if (pending) {
      // (my line on its way to the server: shown at once, dimmed)
      const r = h('div', 'gc-line gc-pending');
      const n = h('span', 'gc-name', pending.name || tr('Oyuncu'));
      if (colorNames) n.style.color = nameCol(pending.fb || pending.name);
      r.append(h('span', 'gc-time', fmt(pending.t)), n, renderText(pending.text));
      list.append(r);
    }
    if (end) list.scrollTop = list.scrollHeight;
  };
  views.add(draw);
  const loadOnline = () => {
    if (!cloud || typeof cloud.onlinePlayers !== 'function') return;
    cloud.onlinePlayers().then((r) => {
      if (!wrap.isConnected && wrap._shown) return;
      const n = ((r && (r.total ?? (r.players && r.players.length))) | 0) + 1;
      // (owner 2026-12-02) online / every account that ever signed in
      const all = r && r.accounts > 0 ? Math.max(r.accounts | 0, n) : 0;
      onNum.textContent = all ? n + ' / ' + all : String(n);
      onBadge.title = all ? tr('{0} oyuncu çevrimiçi, toplam {1} oyuncu', n, all) : tr('{0} oyuncu çevrimiçi', n);
      onBadge.classList.remove('hidden');
    }).catch(() => {});
  };
  const load = () => cloud.gchatLines(lastId).then((a) => { fetched = true; loadErr = ''; add(a); if (!lines.length) draw(); }).catch((e) => { loadErr = errText(e); if (!lines.length) draw(); });
  requestAnimationFrame(() => { draw(); list.scrollTop = list.scrollHeight; });
  load();
  loadOnline();
  // (a line the inbox missed, e.g. during a reconnect) a light check every 20 s while the panel is shown
  const timer = setInterval(() => { if (wrap._shown && !wrap.isConnected) { clearInterval(timer); views.delete(draw); return; } if (!document.hidden) { load(); loadOnline(); } }, 20000);
  // (the box is emptied and the line shown at once, dimmed; the server's answer replaces it, an error puts the text back)
  const setInp = (v) => { inp.value = v; safe(() => inp.dispatchEvent(new Event('input'))); };
  const send = () => withBusy(go, async () => {
    const raw = inp.value.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const lim = chatMax(raw);
    if (raw.length > lim) { say(tr('{0} karakter sınırı aşıldı ({1} fazla)', lim, raw.length - lim)); inp.focus(); return; }
    const text = clipChat(raw);
    const fb = hasClaude(text);
    say('');
    const myName = safe(() => ui.app.getProfile()?.name, '') || '';
    pending = { text, t: Date.now(), name: myName, fb: safe(() => cloud.user.uid, '') };
    setInp(''); draw(); list.scrollTop = list.scrollHeight;
    try {
      const m = await cloud.gchatSend(text);
      pending = null;
      if (m) add([m]);
      draw();
      const name = (m && m.name) || myName || '?';
      safe(() => logChat({ room: 'GENEL', name, text, mine: true }));
      if (fb) say(tr('✔ Geri bildirimin geliştiriciye iletildi, teşekkürler!'), true);
      list.scrollTop = list.scrollHeight;
    } catch (e) { pending = null; draw(); if (!inp.value) setInp(text); say(errText(e)); }
    inp.focus();
  });
  form.onsubmit = (ev) => {
    ev.preventDefault();
    if (!inp.value.trim()) return;
    if (!rulesOk()) { showRules(ui, send); return; }
    send();
  };
  return wrap;
}

// Lobby chat panel: replaces general chat while inside a multiplayer room (owner 2026-12-02).
// Shows "Oda Sohbeti" by default with two top tab buttons to switch between room chat and general chat.
export function lobbyChatPanel(ui, room) {
  const wrap = h('aside', 'gchat panel gc-room-panel');
  const tabs = h('div', 'seg gc-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabRoom = h('button', 'gc-tab on', tr('Oda Sohbeti'));
  tabRoom.type = 'button'; tabRoom.setAttribute('role', 'tab'); tabRoom.setAttribute('aria-selected', 'true');
  const dot = h('i', 'gc-tdot hidden');
  tabRoom.append(dot);
  const tabGen = h('button', 'gc-tab', tr('Genel Sohbet'));
  tabGen.type = 'button'; tabGen.setAttribute('role', 'tab'); tabGen.setAttribute('aria-selected', 'false');
  tabs.append(tabRoom, tabGen);

  // room chat pane
  const roomPane = h('div', 'gc-pane gc-pane-room');
  const list = h('div', 'gc-list');
  list.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true });
  const msg = h('div', 'gc-msg hidden');
  const form = h('form', 'gc-form');
  const inp = h('input', 'mpinput gc-inp');
  inp.maxLength = FB_MAX;
  inp.autocomplete = 'off';
  inp.spellcheck = false;
  inp.placeholder = tr('Odaya yaz… (@claude: hata / öneri)');
  inp.setAttribute('aria-label', tr('Oda sohbetine yaz'));
  inp.onkeydown = (ev) => ev.stopPropagation();
  inp.onkeyup = (ev) => ev.stopPropagation();
  const go = h('button', 'mbtn small primary gc-go', tr('Gönder')); go.type = 'submit';
  form.append(withMention(inp), go);
  roomPane.append(list, msg, form);

  let msgT = 0;
  const say = (t, ok = false) => {
    clearTimeout(msgT);
    msg.textContent = t || '';
    msg.className = 'gc-msg' + (ok ? ' prof-ok' : '') + (t ? '' : ' hidden');
    if (t && ok) msgT = setTimeout(() => { msg.textContent = ''; msg.className = 'gc-msg hidden'; }, 4000);
  };

  const drawRoom = () => {
    const end = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.textContent = '';
    const log = (room && room.log) || [];
    if (!log.length) {
      list.append(h('div', 'prof-dim gc-empty', tr('Henüz oda mesajı yok.')));
    } else {
      for (const m of log.slice(-MAX)) {
        const r = h('div', 'gc-line');
        if (m.t) r.append(h('span', 'gc-time', fmtTime(m.t)));
        r.append(h('span', 'gc-name gc-rname', pn(m.name) || '?'), renderChatText(m.text));
        list.append(r);
      }
    }
    if (end) list.scrollTop = list.scrollHeight;
  };

  const setInp = (v) => { inp.value = v; safe(() => inp.dispatchEvent(new Event('input'))); };
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const raw = inp.value.replace(/\s+/g, ' ').trim();
    if (!raw) return;
    const lim = chatMax(raw);
    if (raw.length > lim) { say(tr('{0} karakter sınırı aşıldı ({1} fazla)', lim, raw.length - lim)); inp.focus(); return; }
    const text = clipChat(raw);
    setInp('');
    safe(() => room && room.send && room.send(text));
    if (hasClaude(text)) say(tr('✔ Geri bildirimin geliştiriciye iletildi, teşekkürler!'), true);
    else say('');
    list.scrollTop = list.scrollHeight;
    inp.focus();
  };

  // general chat pane (reuses existing gchatPanel)
  const genPane = h('div', 'gc-pane gc-pane-gen hidden');
  const genPanel = gchatPanel(ui);
  genPanel.classList.remove('panel');
  genPanel.classList.add('gc-embed');
  genPane.append(genPanel);

  let curTab = 'room';
  const setTab = (next) => {
    if (next === curTab) return;
    safe(() => ui._click());
    curTab = next;
    const isRoom = curTab === 'room';
    tabRoom.classList.toggle('on', isRoom);
    tabRoom.setAttribute('aria-selected', String(isRoom));
    tabGen.classList.toggle('on', !isRoom);
    tabGen.setAttribute('aria-selected', String(!isRoom));
    roomPane.classList.toggle('hidden', !isRoom);
    genPane.classList.toggle('hidden', isRoom);
    if (isRoom) {
      dot.classList.add('hidden');
      drawRoom();
      requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
    } else {
      const gl = genPanel.querySelector('.gc-list');
      if (gl) requestAnimationFrame(() => { gl.scrollTop = gl.scrollHeight; });
    }
  };
  tabRoom.onclick = () => setTab('room');
  tabGen.onclick = () => setTab('gen');

  if (room) {
    room.refresh = () => {
      if (!wrap.isConnected) return;
      drawRoom();
      if (curTab !== 'room') dot.classList.remove('hidden');
    };
  }

  wrap.append(tabs, roomPane, genPane);
  drawRoom();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { drawRoom(); list.scrollTop = list.scrollHeight; });
  return wrap;
}

export default { gchatPanel, lobbyChatPanel, gchatIn, showRules, showPlayer };
