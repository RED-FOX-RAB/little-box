// Regression test for builder-not-resume-previous-task (f383915b1b137f9c2, f1d00f1f99339ee6a): node test/builder-resume-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); return !!c; };
const DT = 1 / 30;
const run = (g, sec) => { for (let t = 0; t < sec * 30; t++) g.update(DT); };

function clearArea(g, x0, z0, x1, z1) {
  const N = g.map.size;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const k = z * N + x;
    if (g.resAt[k]) { const r = g.entities.get(g.resAt[k]); if (r) g._kill(r); }
    g.map.tiles[k] = 0; g.map.blocked[k] = 0;
  }
  g._blkMark(x0, z0, x1 - x0 + 1, z1 - z0 + 1);
}

// 1. Villager gathering wood builds a house -> resumes woodcutting afterwards
{
  const g = new Game({ mapSize: 160, enemies: 1, difficulty: 'easy', seed: 31, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  g.players[0].age = 1;
  clearArea(g, 55, 55, 105, 105);
  const tree = g._addRes('tree', 75, 75, 500);
  const v = g._addUnit('villager', 0, 74.5, 75.5);
  g.cmdGather([v.id], tree.id);
  run(g, 2);
  ok(v.order && v.order.type === 'gather' && v.order.res === 'wood', 'villager starts gathering wood');

  const bid = g.placeBuilding(0, 'house', 78, 75, [v.id]);
  ok(!!bid, 'house foundation placed with woodcutter as builder');
  run(g, 40);
  const b = g.entities.get(bid);
  ok(b && b.done, 'house finished');
  ok(v.order && (v.order.type === 'gather' || v.order.type === 'return') && v.order.res === 'wood',
    `builder resumed woodcutting after finishing house (order=${v.order ? v.order.type + ':' + v.order.res : 'idle'})`);
}

// 2. Villager mining gold builds a 3-piece wall line -> resumes gold mining after whole line completes
{
  const g = new Game({ mapSize: 160, enemies: 1, difficulty: 'easy', seed: 31, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  g.players[0].age = 1;
  clearArea(g, 55, 55, 105, 105);
  const gold = g._addRes('gold', 70, 75, 1000);
  const v = g._addUnit('villager', 0, 71.5, 75.5);
  g.cmdGather([v.id], gold.id);
  run(g, 2);
  const ids = g.placeLine(0, 'wall', [[74, 75], [75, 75], [76, 75]], [v.id]);
  ok(ids.length === 3, 'wall line placed');
  run(g, 90);
  ok(ids.every(id => g.entities.get(id)?.done), 'wall line finished');
  ok(v.order && (v.order.type === 'gather' || v.order.type === 'return') && v.order.res === 'gold',
    `builder resumed gold mining after wall line (order=${v.order ? v.order.type + ':' + v.order.res : 'idle'})`);
}

// 3. Idle villager (no prior task) builds a house -> returns to idle as before
{
  const g = new Game({ mapSize: 160, enemies: 1, difficulty: 'easy', seed: 31, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  g.players[0].age = 1;
  clearArea(g, 55, 55, 105, 105);
  const v = g._addUnit('villager', 0, 74.5, 75.5);
  const bid = g.placeBuilding(0, 'house', 78, 75, [v.id]);
  run(g, 40);
  ok(g.entities.get(bid)?.done && !v.order && v.state === 'idle',
    `previously idle builder stays idle after building (state=${v.state})`);
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
