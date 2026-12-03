// Market hold-to-repeat buy/sell/barter buttons: node test/market-hold-test.mjs
import { registerHooks } from 'node:module';
import { Game } from '../src/sim/game.js';

registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier.endsWith('/render/renderer.js')) {
      return { url: 'data:text/javascript,export const CLIMATES = { temperate: {} }; export const climateOf = () => "temperate";', shortCircuit: true };
    }
    return next(specifier, ctx);
  },
});

// Minimal DOM + fake timer harness
let nowMs = 1000;
let nextTid = 1;
const timers = new Map();
const origSetTimeout = globalThis.setTimeout, origClearTimeout = globalThis.clearTimeout;
const origSetInterval = globalThis.setInterval, origClearInterval = globalThis.clearInterval;

globalThis.setTimeout = (fn, ms) => {
  const id = nextTid++;
  timers.set(id, { fn, at: nowMs + (ms | 0), step: 0 });
  return id;
};
globalThis.clearTimeout = (id) => { timers.delete(id); };
globalThis.setInterval = (fn, ms) => {
  const id = nextTid++;
  timers.set(id, { fn, at: nowMs + (ms | 0), step: Math.max(1, ms | 0) });
  return id;
};
globalThis.clearInterval = (id) => { timers.delete(id); };

function advance(ms) {
  const target = nowMs + ms;
  while (true) {
    let pickId = null, pick = null;
    for (const [id, t] of timers) {
      if (t.at <= target && (!pick || t.at < pick.at)) { pick = t; pickId = id; }
    }
    if (!pick) break;
    nowMs = pick.at;
    if (pick.step) pick.at += pick.step;
    else timers.delete(pickId);
    pick.fn();
  }
  nowMs = target;
}

function mkEl(tag) {
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    isConnected: true,
    _html: '',
    classList: {
      add(...a) { for (const c of a) classes.add(c); },
      remove(...a) { for (const c of a) classes.delete(c); },
      toggle(c, on) { const v = on === undefined ? !classes.has(c) : !!on; if (v) classes.add(c); else classes.delete(c); return v; },
      contains(c) { return classes.has(c); },
    },
    set className(s) { classes.clear(); for (const c of String(s || '').split(/\s+/)) if (c) classes.add(c); },
    get className() { return [...classes].join(' '); },
    set innerHTML(v) { this._html = String(v || ''); if (!this._html) this.children.length = 0; },
    get innerHTML() { return this._html; },
    append(...nodes) { for (const n of nodes) this.children.push(n); },
    addEventListener() {},
    setAttribute() {},
  };
  return el;
}

const winListeners = new Map();
globalThis.window = {
  PointerEvent: function PointerEvent() {},
  addEventListener(type, fn) { if (!winListeners.has(type)) winListeners.set(type, []); winListeners.get(type).push(fn); },
  dispatch(type, ev = {}) { for (const fn of (winListeners.get(type) || [])) fn(ev); },
  innerWidth: 1280, innerHeight: 720,
};
globalThis.document = { createElement: (t) => mkEl(t), documentElement: mkEl('html'), body: mkEl('body'), getElementById: () => null };

const { UI } = await import('../src/ui/ui.js');

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// Set up a live Game with a finished market
const g = new Game({ mapSize: 128, mapType: 'plains', enemies: 1, seed: 7, startAge: 1, sandbox: true });
g.ais.length = 0;
const p = g.players[0];
p.res = { food: 1000, wood: 1000, stone: 1000, gold: 1000 };
const tc = g.buildingsOf(0).find((b) => b.type === 'towncenter');
let market = null;
for (let r = 8; r < 40 && !market; r++) for (let dz = -r; dz <= r && !market; dz++) for (let dx = -r; dx <= r && !market; dx++) {
  const tx = (tc.x | 0) + dx, tz = (tc.z | 0) + dz;
  if (g.canPlace('market', tx, tz, 0)) market = g._addBuilding('market', 0, tx, tz, true);
}
ok(!!market, 'placed finished market');

// Wrap g.trade to track command invocations (same normal command path MP hooks into)
const calls = [];
const origTrade = g.trade.bind(g);
g.trade = (owner, give, get) => { calls.push([owner, give, get]); return origTrade(owner, give, get); };

// Minimal UI harness calling real UI.prototype methods
const ui = Object.create(UI.prototype);
ui.mode = 'hud';
ui.page = 'root';
ui.app = { game: g, selection: [market.id], paused: false, input: { shift: false } };
ui.cardEl = mkEl('div');
ui.buttons = [];
ui._me = () => 0;
ui._ents = () => [market];
ui._click = () => {};
ui._error = () => {};
ui._hideTip = () => {};
ui._tip = () => {};
ui._refreshSel = () => {};
ui.hint = () => {};

ui._refreshCard();
const sellFood = ui.buttons.find((b) => b && b.spec.lbl === 'Sat' && b.spec.name.includes('Yiyecek'));
const buyWood = ui.buttons.find((b) => b && b.spec.lbl === 'Al' && b.spec.name.includes('Odun'));
ok(!!sellFood && !!sellFood.spec.repeat, 'Sell Food button has repeat: true');
ok(!!buyWood && !!buyWood.spec.repeat, 'Buy Wood button has repeat: true');

// 1) Holding Sell Food fires immediately, then after 400ms, then every 150ms, and stops on pointerup
{
  const food0 = p.res.food, gold0 = p.res.gold;
  calls.length = 0;
  sellFood.node.onpointerdown({ button: 0, pointerType: 'mouse' });
  ok(calls.length === 1 && p.res.food === food0 - 100 && p.res.gold > gold0, 'initial press sells 100 food immediately');
  advance(350);
  ok(calls.length === 1, 'no repeat yet at 350 ms');
  advance(50);
  ok(calls.length === 2, 'first repeat fires at 400 ms');
  advance(150);
  ok(calls.length === 3, 'second repeat fires at 550 ms');
  advance(300);
  ok(calls.length === 5, 'two more repeats fire at 700 ms and 850 ms');
  sellFood.node.onpointerup();
  // subsequent click event from pointerup must NOT double-fire
  sellFood.node.onclick();
  advance(600);
  ok(calls.length === 5, 'pointerup stops repeats and onclick does not double-fire');
  ok(p.res.food === food0 - 500, '500 food sold across 5 normal trade calls');
}

// 2) Pointer leaving button stops repeating
{
  calls.length = 0;
  buyWood.node.onpointerdown({ button: 0, pointerType: 'mouse' });
  advance(400);
  ok(calls.length === 2, 'Buy Wood fired initial + 1st repeat');
  buyWood.node.onpointerleave();
  advance(500);
  ok(calls.length === 2, 'pointerleave stops Buy Wood repeat');
}

// 3) Repeat stops cleanly when resources run out
{
  p.res.stone = 250;
  const sellStone = ui.buttons.find((b) => b && b.spec.lbl === 'Sat' && b.spec.name.includes('Taş'));
  calls.length = 0;
  sellStone.node.onpointerdown({ button: 0, pointerType: 'mouse' });
  advance(1500);
  ok(calls.length === 2 && p.res.stone === 50, 'Sell Stone stops automatically when below 100 (2 trades, 50 left)');
  ok(!ui._hold, 'hold timer cleared when resources ran out');
}

// 4) Barter page buttons also support hold-to-repeat
{
  ui.page = 'barter';
  ui.cardSig = null;
  ui._refreshCard();
  ui._cardGuardT = 0; // past the 350ms page-switch guard
  const bart = ui.buttons.find((b) => b && b.spec.repeat);
  ok(!!bart, 'barter buttons have repeat set to spent resource');
  calls.length = 0;
  bart.node.onpointerdown({ button: 0, pointerType: 'mouse' });
  advance(550);
  window.dispatch('blur');
  advance(500);
  ok(calls.length === 3, 'barter button repeats on hold and stops on window blur');
}

// 5) MP lockstep pause stops hold and prevents starting a hold; MP in-flight gating allows at most 1 step in flight
{
  ui.page = 'root';
  ui.cardSig = null;
  ui._refreshCard();
  ui._cardGuardT = 0;
  const sellFood2 = ui.buttons.find((b) => b && b.spec.lbl === 'Sat' && b.spec.name.includes('Yiyecek'));
  p.res.food = 400;
  g.mp = true;
  ui.app.net = { paused: true };
  // Async MP wrapper: queues trade without changing p.res until flushMp() runs
  const queued = [];
  g.trade = (owner, give, get) => { calls.push([owner, give, get]); queued.push([owner, give, get]); return true; };
  const flushMp = () => { while (queued.length) { const [o, a, b] = queued.shift(); origTrade(o, a, b); } };

  // 5a) Cannot start hold while MP is paused
  calls.length = 0;
  sellFood2.node.onpointerdown({ button: 0, pointerType: 'mouse' });
  advance(800);
  ok(calls.length === 0 && !ui._hold, 'MP paused: hold does not start or issue trades');

  // 5b) In MP while unpaused: only 1 step in flight until p.res[sell] reflects execution
  ui.app.net.paused = false;
  calls.length = 0; queued.length = 0;
  sellFood2.node.onpointerdown({ button: 0, pointerType: 'mouse' });
  ok(calls.length === 1, 'MP: initial press issues 1 trade');
  advance(700); // 400ms + 150ms + 150ms without lockstep turn landing yet
  ok(calls.length === 1, 'MP: skips repeats while previous trade is still in flight (p.res unchanged)');
  flushMp(); // p.res.food 400 -> 300
  advance(150);
  ok(calls.length === 2, 'MP: issues next trade once p.res reflects the previous trade');
  advance(300);
  ok(calls.length === 2, 'MP: waits again while 2nd trade is in flight');

  // 5c) MP pause arriving mid-hold stops the hold immediately
  flushMp(); // p.res.food 300 -> 200
  ui.app.net.paused = true;
  advance(600);
  ok(calls.length === 2 && !ui._hold, 'MP pause mid-hold stops repeating and clears timer');

  g.mp = false;
  ui.app.net = null;
}

// Restore globals
globalThis.setTimeout = origSetTimeout; globalThis.clearTimeout = origClearTimeout;
globalThis.setInterval = origSetInterval; globalThis.clearInterval = origClearInterval;

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
