// Aevum - incoming multiplayer invite notice during single-player matches (src/ui/friends-ui.js).
// Run: node test/invite-sp-test.mjs
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } };

// minimal DOM stub sufficient for showInvite()
function makeEl(tag) {
  const el = {
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    innerHTML: '',
    dataset: {},
    attrs: {},
    children: [],
    parentNode: null,
    listeners: {},
    classList: {
      toggle(cls, on) {
        const set = new Set((el.className || '').split(/\s+/).filter(Boolean));
        if (on === undefined) { if (set.has(cls)) set.delete(cls); else set.add(cls); }
        else if (on) set.add(cls); else set.delete(cls);
        el.className = [...set].join(' ');
      },
      contains(cls) { return (el.className || '').split(/\s+/).includes(cls); },
    },
    append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentNode = el; el.children.push(n); } } },
    remove() { if (el.parentNode) { const i = el.parentNode.children.indexOf(el); if (i >= 0) el.parentNode.children.splice(i, 1); el.parentNode = null; } },
    setAttribute(k, v) { el.attrs[k] = String(v); },
    addEventListener(ev, fn) { (el.listeners[ev] || (el.listeners[ev] = [])).push(fn); },
    querySelectorAll(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : '';
      const out = [];
      const walk = (n) => { for (const c of n.children || []) { if (cls && c.classList.contains(cls)) out.push(c); walk(c); } };
      walk(el);
      return out;
    },
    querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
  };
  return el;
}

globalThis.document = {
  hidden: false,
  title: 'Aevum',
  body: makeEl('body'),
  createElement: makeEl,
  addEventListener() {},
  removeEventListener() {},
};

const { showInvite } = await import('../src/ui/friends-ui.js');
const inv = { type: 'invite', code: 'ABC12', from: { fb: 'fb1', uid: 'a'.repeat(32), name: 'Fatih', av: 'crown', tp: 12 } };

// 1. Single-player match -> shown as corner notice (.invites.in-game) with Katıl / Reddet
{
  const root = makeEl('div');
  const played = [];
  const ui = {
    root,
    mode: 'hud',
    settings: { blockInvites: false },
    app: { demo: false, net: null, game: { mp: false, over: false }, audio: { play: (s) => played.push(s), ui: (s) => played.push('ui:' + s) } },
    _click() {},
  };
  showInvite(ui, inv);
  const stack = root.querySelector('.invites');
  const card = root.querySelector('.invite-card');
  ok(!!stack && stack.classList.contains('in-game'), 'single-player: invite stack gets .in-game corner class');
  ok(!!card && card.dataset.code === 'ABC12', 'single-player: invite card rendered');
  ok(played.includes('invite'), 'single-player: invite sound played');
  ok(!card.listeners.mouseup && !card.listeners.mousedown, 'single-player: card does not swallow mouseup/mousedown from window drag listeners');
  // decline closes card
  const btns = [];
  const findBtns = (n) => { for (const c of n.children || []) { if (c.tagName === 'BUTTON') btns.push(c); findBtns(c); } };
  findBtns(card);
  const decline = btns.find((b) => b.textContent === 'Reddet');
  ok(btns.some((b) => b.textContent === 'Katıl') && !!decline, 'single-player: accept and decline buttons present');
  decline.onclick();
  ok(!root.querySelector('.invite-card'), 'single-player: decline removes the invite card');
}

// 2. settings.blockInvites -> suppressed
{
  const root = makeEl('div');
  const ui = { root, mode: 'hud', settings: { blockInvites: true }, app: { demo: false, net: null, game: { mp: false, over: false } } };
  showInvite(ui, inv);
  ok(!root.querySelector('.invite-card'), 'blockInvites: invite is not shown');
}

// 3. Live multiplayer session (app.net) -> suppressed; disconnected match (app.net null) -> shown
{
  const root1 = makeEl('div');
  showInvite({ root: root1, mode: 'hud', settings: { blockInvites: false }, app: { demo: false, net: {}, game: { mp: true, over: false } } }, inv);
  ok(!root1.querySelector('.invite-card'), 'multiplayer (live app.net): invite is not shown');

  const root2 = makeEl('div');
  showInvite({ root: root2, mode: 'hud', settings: { blockInvites: false }, app: { demo: false, net: null, game: { mp: true, over: false } }, _click() {} }, inv);
  const stack2 = root2.querySelector('.invites');
  const card2 = root2.querySelector('.invite-card');
  ok(!!stack2 && stack2.classList.contains('in-game') && !!card2, 'disconnected multiplayer (app.net null): invite is shown as corner notice');
  const btns2 = [];
  const findBtns2 = (n) => { for (const c of n.children || []) { if (c.tagName === 'BUTTON') btns2.push(c); findBtns2(c); } };
  findBtns2(card2);
  btns2.find((b) => b.textContent === 'Reddet')?.onclick();
}

// 4. Main menu -> shown without .in-game
{
  const root = makeEl('div');
  const ui = { root, mode: 'menu', settings: { blockInvites: false }, app: { demo: true, net: null, game: { mp: false, over: false } }, _click() {} };
  showInvite(ui, inv);
  const stack = root.querySelector('.invites');
  const card = root.querySelector('.invite-card');
  ok(!!stack && !stack.classList.contains('in-game') && !!card, 'menu: invite shown normally without .in-game');
  // clean up timer by clicking decline
  const btns = [];
  const findBtns = (n) => { for (const c of n.children || []) { if (c.tagName === 'BUTTON') btns.push(c); findBtns(c); } };
  findBtns(card);
  btns.find((b) => b.textContent === 'Reddet')?.onclick();
}

console.log(`invite-sp-test: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
