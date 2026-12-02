// Regression test for enemy-passes-through-walls (f8c4dee8aabdd92f3): node test/wall-breach-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); return !!c; };
const DT = 1 / 30;
const run = (g, sec) => { for (let t = 0; t < sec * 30; t++) g.update(DT); };

// 1. Enemy transport offshore must NOT unload troops over a finished coastal wall
{
  const g = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed: 19, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  const N = g.map.size;
  for (let z = 44; z <= 70; z++) for (let x = 44; x <= 76; x++) {
    const k = z * N + x;
    if (g.resAt[k]) { const r = g.entities.get(g.resAt[k]); if (r) g._kill(r); }
    g.map.blocked[k] = 0;
    g.map.tiles[k] = z >= 56 ? 4 : 0; // land z<=55, deep water z>=56
  }
  g._navSailC = null; g._navCoastC = null; g._blkMark(44, 44, 33, 27);
  // Player 0 walls off the entire shoreline at z=55 (x=46..74)
  for (let x = 46; x <= 74; x++) g._complete(g._addBuilding('wall', 0, x, 55, true));
  // Enemy transport (owner 1) sails up to z=56 and tries to unload behind the coastal wall
  const tr = g._addUnit('transport', 1, 60.5, 57.5);
  tr.cargo = [];
  const troops = [];
  for (let i = 0; i < 4; i++) {
    const u = g._addUnit('spearman', 1, tr.x, tr.z);
    u.aboard = tr.id;
    tr.cargo.push(u.id);
    troops.push(u);
  }
  tr.order = { type: 'unload', wx: 60.5, wz: 56.5, x: 60.5, z: 56.5 };
  run(g, 4);
  const inside = troops.filter(u => !u.aboard && u.z < 55).length;
  ok(inside === 0, `transport did not unload enemies across coastal wall (${inside}/4 landed behind wall)`);

  // Own transport (owner 0) CAN still unload at its own walled shoreline
  const ownTr = g._addUnit('transport', 0, 56.5, 57.5);
  ownTr.cargo = [];
  const ownTroops = [];
  for (let i = 0; i < 3; i++) {
    const u = g._addUnit('spearman', 0, ownTr.x, ownTr.z);
    u.aboard = ownTr.id;
    ownTr.cargo.push(u.id);
    ownTroops.push(u);
  }
  ownTr.order = { type: 'unload', wx: 56.5, wz: 56.5, x: 56.5, z: 56.5 };
  run(g, 4);
  const landedOwn = ownTroops.filter(u => !u.aboard && u.z < 55).length;
  ok(landedOwn === 3, `own transport still unloads behind own coastal wall (${landedOwn}/3 landed)`);
}

// 2. Separation-nudged unit following a smoothed path along a diagonal wall cannot step across the wall
{
  const g = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed: 19, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  const N = g.map.size;
  for (let z = 50; z <= 76; z++) for (let x = 50; x <= 76; x++) {
    const k = z * N + x;
    if (g.resAt[k]) { const r = g.entities.get(g.resAt[k]); if (r) g._kill(r); }
    g.map.blocked[k] = 0; g.map.tiles[k] = 0;
  }
  g._blkMark(50, 50, 27, 27);
  // Diagonal wall separating x+z < 126 (inside) from x+z > 126 (outside): tiles (62,64), (63,63), (64,62)...
  for (let i = 0; i <= 14; i++) g._complete(g._addBuilding('wall', 0, 56 + i, 70 - i, true));
  // Enemy unit on passable tile (64,63) outside the diagonal wall with a stale smoothed path crossing (63,62) inside
  const foe = g._addUnit('spearman', 1, 64.15, 63.15);
  foe.order = { type: 'move', x: 61.5, z: 61.5 };
  foe.path = [61.5, 61.5];
  foe.pi = 0;
  run(g, 3);
  ok(foe.x + foe.z > 126.9, `unit on stale/nudged path blocked from stepping across diagonal wall (pos=${foe.x.toFixed(2)},${foe.z.toFixed(2)})`);
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
