// Transport board hotkey (L): node test/transport-hotkey-test.mjs
import { readFileSync } from 'node:fs';
import { Game } from '../src/sim/game.js';

globalThis.window = { addEventListener() {}, innerWidth: 1280, innerHeight: 720 };
globalThis.document = {
  createElement: () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => false }, append() {}, addEventListener() {} }),
  body: { appendChild() {} },
  documentElement: { classList: { contains: () => false } },
};

const { Input } = await import('../src/input.js');

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// 1) L is free from command-card HOTKEYS and WASD
{
  const uiSrc = readFileSync(new URL('../src/ui/ui.js', import.meta.url), 'utf8');
  const m = uiSrc.match(/const HOTKEYS = '([^']+)'/);
  ok(!!m && !m[1].includes('L'), 'L is not used by command-card HOTKEYS');
}

// 2) Set up an islands game with a dock and two own transports + an enemy transport
const g = new Game({ mapSize: 128, mapType: 'islands', enemies: 1, seed: 2, startAge: 1, sandbox: true });
g.ais.length = 0;
const p0 = g.players[0];
const tc = g.buildingsOf(0).find((b) => b.type === 'towncenter');

// Find two sailable coastal water spots near player 0's start
const shoreSpots = [];
const sail = g._navSailMask();
const N = g.map.size;
for (let r = 8; r < 45 && shoreSpots.length < 30; r++) {
  for (let dz = -r; dz <= r && shoreSpots.length < 30; dz++) {
    for (let dx = -r; dx <= r && shoreSpots.length < 30; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const tx = (tc.x | 0) + dx, tz = (tc.z | 0) + dz;
      if (tx < 2 || tz < 2 || tx >= N - 2 || tz >= N - 2) continue;
      if (!sail[tz * N + tx] || g.map.blocked[tz * N + tx] !== 0) continue;
      const sh = g._navShore(tx + 0.5, tz + 0.5, 0, 10, true);
      if (sh) shoreSpots.push({ wx: tx + 0.5, wz: tz + 0.5, lx: sh.lx, lz: sh.lz });
    }
  }
}
ok(shoreSpots.length >= 2, `found coastal transport spots (${shoreSpots.length})`);

const sNear = shoreSpots[0];
const sFar = shoreSpots.find((s) => Math.hypot(s.wx - sNear.wx, s.wz - sNear.wz) > 10) || shoreSpots[shoreSpots.length - 1];

// Spawn 12 land units near sNear's shore + 1 own galley
const landIds = [];
for (let i = 0; i < 12; i++) {
  const u = g._addUnit('spearman', 0, sNear.lx, sNear.lz);
  landIds.push(u.id);
}
const ownGalley = g._addUnit('galley', 0, sNear.wx, sNear.wz);

// Minimal Input instance
const hints = [], markers = [], sfxLog = [];
const inp = Object.create(Input.prototype);
inp.placing = null;
inp.targeting = null;
inp.keys = new Set();
inp.shift = false;
inp.app = {
  game: g,
  paused: false,
  demo: false,
  selection: landIds.concat([ownGalley.id]),
  ui: { mode: 'hud', hotkey: () => false, hint: (k, msg) => hints.push({ k, msg }), askOpen: () => false },
  renderer: { addMarker: (x, z, c) => markers.push({ x, z, c }) },
  audio: { play: (s) => sfxLog.push(s) },
};
inp.sfx = (s) => sfxLog.push(s);

const pressL = () => inp.onKeyDown({ key: 'l', code: 'KeyL', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, repeat: false, preventDefault() {} });

// 3) No transports yet -> hint shown, no throw
pressL();
ok(hints.length === 1 && hints[0].k === 'board', 'L with no own transport shows board hint');

// 4) Enemy transport near shore is ignored; nearest own transport is chosen
const enemyTp = g._addUnit('transport', 1, sNear.wx, sNear.wz);
pressL();
ok(!enemyTp.order, 'L ignores enemy transport');

const tpFar = g._addUnit('transport', 0, sFar.wx, sFar.wz);
const tpNear = g._addUnit('transport', 0, sNear.wx, sNear.wz);
markers.length = 0;
pressL();
const orderedNear = landIds.filter((id) => { const u = g.getEntity(id); return u.order && u.order.type === 'board' && u.order.targetId === tpNear.id; });
ok(orderedNear.length === 10, `L boards 10 units (capacity stays 10) into nearest own transport (got ${orderedNear.length})`);
ok(!ownGalley.order, 'L excludes ships from boarding');
ok(markers.length === 1 && Math.abs(markers[0].x - tpNear.x) < 0.01, 'marker placed on chosen transport');

// 5) When nearest transport is full (10/10), L falls back to next nearest own transport with free capacity
tpNear.cargo = Array.from({ length: 10 }, (_, k) => 9000 + k);
for (const id of landIds) { const u = g.getEntity(id); u.order = null; }
pressL();
const orderedFar = landIds.filter((id) => { const u = g.getEntity(id); return u.order && u.order.type === 'board' && u.order.targetId === tpFar.id; });
ok(orderedFar.length === 10, `L skips full transport and boards next nearest own transport (got ${orderedFar.length})`);

// 6) When all transports are full -> hint shown
tpFar.cargo = Array.from({ length: 10 }, (_, k) => 9100 + k);
hints.length = 0;
pressL();
ok(hints.length === 1 && hints[0].msg.includes('10/10'), 'L reports when all own transports are full');

// 7) MP wrapper (cmdBoard always returns true): skips open-ocean transport with no reachable shore and picks shore transport
{
  tpNear.cargo = [];
  tpFar.cargo = [];
  const origBoard = g.cmdBoard.bind(g);
  const origShore = g._navShore.bind(g);
  const issued = [];
  // Simulate MP wrapNetCommands (always returns true) and nearest transport stranded in deep sea (>14 tiles from shore)
  g.cmdBoard = (ids, tid) => { issued.push(tid); return true; };
  g._navShore = (x, z, owner, r, opt) => (Math.hypot(x - tpNear.x, z - tpNear.z) < 0.5 ? null : origShore(x, z, owner, r, opt));
  markers.length = 0; hints.length = 0;
  pressL();
  ok(issued.length === 1 && issued[0] === tpFar.id, 'MP: skips no-shore nearest transport and issues cmdBoard once for shore-reachable transport');
  ok(markers.length === 1 && Math.abs(markers[0].x - tpFar.x) < 0.01, 'MP: marker placed on the shore-reachable transport');

  // If NO open transport has a reachable shore: does not call cmdBoard, shows hint, no marker
  g._navShore = () => null;
  issued.length = 0; markers.length = 0; hints.length = 0;
  pressL();
  ok(issued.length === 0 && markers.length === 0 && hints.length === 1 && hints[0].k === 'board', 'MP: no cmdBoard issued and error hint shown when no transport is near shore');

  g.cmdBoard = origBoard;
  g._navShore = origShore;
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
