// E with nothing selected selects every own villager; berries / deer / fish orders never play the farm voice line.
// node test/select-villagers-test.mjs
import { readFileSync } from 'node:fs';
import { Game } from '../src/sim/game.js';

globalThis.window = { addEventListener() {}, innerWidth: 1280, innerHeight: 720 };
globalThis.document = {
  createElement: () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => false }, append() {}, addEventListener() {} }),
  body: { appendChild() {} },
  documentElement: { classList: { contains: () => false } },
  getElementById: () => ({}),   // (the icon sprite counts as loaded: src/icons.js then fetches nothing)
};

const { Input } = await import('../src/input.js');
const { AudioManager: Audio } = await import('../src/audio.js');

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

const g = new Game({ mapSize: 96, mapType: 'continent', enemies: 1, seed: 5, startAge: 0, sandbox: true });
g.ais.length = 0;
const vills = g.unitsOf(0).filter(u => u.type === 'villager').map(u => u.id).sort((a, b) => a - b);
ok(vills.length > 0, 'player 0 starts with villagers (' + vills.length + ')');

let selected = null;
const notes = [];
g.events.on?.('notify', (n) => notes.push(n));
const inp = Object.create(Input.prototype);
inp.placing = null; inp.targeting = null; inp.keys = new Set(); inp.shift = false;
Object.defineProperty(inp, 'active', { value: true });
Object.defineProperty(inp, 'game', { get: () => g });
inp.app = {
  game: g, paused: false, demo: false, selection: [],
  ui: { mode: 'hud', hotkey: () => false, hint() {}, askOpen: () => false },
  renderer: { addMarker() {} },
  select(ids) { selected = ids.slice(); this.selection = ids.slice(); },
};
const press = (key, code) => inp.onKeyDown({ key, code, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, repeat: false, preventDefault() {} });

press('e', 'KeyE');
ok(Array.isArray(selected) && selected.slice().sort((a, b) => a - b).join() === vills.join(), 'E with nothing selected selects all villagers');
ok(selected.every(id => g.getEntity(id).type === 'villager'), 'only villagers are selected');

// with something selected, E is left to the command card (no reselection)
selected = null; inp.app.selection = [vills[0]];
press('e', 'KeyE');
ok(selected === null, 'E with a selection does not reselect');

// no villagers: a notice, no selection
inp.app.selection = [];
for (const id of vills) { const u = g.getEntity(id); u.dead = true; }
selected = null;
press('e', 'KeyE');
ok(selected === null, 'no villagers: nothing selected');

// help text and English key mention E
const uiSrc = readFileSync(new URL('../src/ui/ui.js', import.meta.url), 'utf8');
const enSrc = readFileSync(new URL('../src/i18n/en-ui.js', import.meta.url), 'utf8');
ok(uiSrc.includes('<kbd>E</kbd> tüm köylülerini seçer') && enSrc.includes('<kbd>E</kbd> all villagers'), 'help text lists E (TR + EN)');

// voice: wild food orders map to the "wildfood" kind, which only ever picks line 1 of the food set
const inSrc = readFileSync(new URL('../src/input.js', import.meta.url), 'utf8');
ok(!/berries: 'food'|deer: 'food'|fish: 'food'/.test(inSrc) && inSrc.includes("deer: 'wildfood'"), 'berries / deer / fish orders use the wildfood voice kind');
if (Audio) {
  const a = Object.create(Audio.prototype);
  const played = [];
  const mkSrc = () => ({ connect() {}, start() {}, stop() {}, set onended(f) {} });
  a.ctx = { state: 'running', currentTime: 100, createBufferSource: () => { const s = mkSrc(); played.push(s); return s; }, createGain: () => ({ gain: {}, connect() {}, disconnect() {} }) };
  a.gains = { sfx: {} }; a.background = false; a.demo = false;
  a.game = { getEntity: () => ({ kind: 'unit', dead: false, owner: 0, type: 'villager', id: 1 }) };
  a._isMine = () => true; a._voFor = () => 'vm1'; a._want = () => {};
  a.buffers = new Map([['vo/vm1_tr_food1', { n: 1 }], ['vo/vm1_tr_food2', { n: 2 }]]);
  const picks = [];
  for (let i = 0; i < 12; i++) {
    a._vo = { end: 0, src: null, at: -10, hist: a._vo ? a._vo.hist : {} };
    a.voice([1], 'gather:wildfood');
    picks.push(played[played.length - 1] && played[played.length - 1].buffer && played[played.length - 1].buffer.n);
  }
  ok(picks.length === 12 && picks.every(n => n === 1), 'wild food plays only "Yiyecek toplarım" (' + picks.join('') + ')');
  const farm = [];
  for (let i = 0; i < 12; i++) { a._vo.at = -10; a._vo.end = 0; a.voice([1], 'gather:food'); farm.push(played[played.length - 1].buffer.n); }
  ok(farm.includes(1) && farm.includes(2), 'farm orders still use both food lines (' + farm.join('') + ')');
} else ok(false, 'Audio class export found');

if (fails.length) { console.log('\nFAILED: ' + fails.length); process.exit(1); }
console.log('\nALL OK');
