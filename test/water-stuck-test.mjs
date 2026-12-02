// Regression test for unit-stuck-in-water (fef5aec515f6dc1ca): node test/water-stuck-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); return !!c; };
const DT = 1 / 30;
const run = (g, sec) => { for (let t = 0; t < sec * 30; t++) g.update(DT); };

// 1. Transport unloading 10 units onto a narrow 1-tile shore must not drop any unit into deep water (tile === 4)
{
  const g = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed: 23, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  const N = g.map.size;
  // Carve a deep-water bay (50..70, 50..70) with a single 1-tile land tip at (60, 50)
  for (let z = 48; z <= 72; z++) for (let x = 48; x <= 72; x++) {
    const k = z * N + x;
    if (g.resAt[k]) { const r = g.entities.get(g.resAt[k]); if (r) g._kill(r); }
    g.map.blocked[k] = 0;
    g.map.tiles[k] = (z >= 51) ? 4 : (x === 60 && z === 50 ? 0 : 4);
  }
  // Open land north of z=48 connected to (60,50) via (60,49) and (60,48)
  for (let z = 44; z <= 49; z++) for (let x = 55; x <= 65; x++) {
    const k = z * N + x;
    if (g.resAt[k]) { const r = g.entities.get(g.resAt[k]); if (r) g._kill(r); }
    g.map.blocked[k] = 0;
    g.map.tiles[k] = (z <= 47 || x === 60) ? 0 : 4;
  }
  g._navSailC = null; g._navCoastC = null; g._blkMark(44, 44, 30, 30);

  const tr = g._addUnit('transport', 0, 60.5, 52.5);
  tr.cargo = [];
  const troops = [];
  for (let i = 0; i < 10; i++) {
    const u = g._addUnit('villager', 0, tr.x, tr.z);
    u.aboard = tr.id;
    tr.cargo.push(u.id);
    troops.push(u);
  }
  tr.order = { type: 'unload', wx: 60.5, wz: 51.5, x: 60.5, z: 51.5 };
  // Run just 1 tick after unload happens so we catch immediate drop into water
  let unloaded = false;
  let inWaterAtUnload = 0;
  g.events.on('unload', ({ units }) => {
    unloaded = true;
    for (const u of units) {
      const t = g.map.tiles[(u.z | 0) * N + (u.x | 0)];
      if (t === 4 || t === 5) inWaterAtUnload++;
    }
  });
  run(g, 3);
  ok(unloaded, 'transport unloaded troops on narrow shore');
  ok(inWaterAtUnload === 0, `no unloaded unit dropped onto deep water (${inWaterAtUnload}/10 in deep water)`);
}

// 2. A land unit stranded in deep water (tile === 4) is rescued back onto walkable land automatically
{
  const g = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed: 23, startRes: 'high', mapType: 'continent' });
  g.ais.length = 0;
  const N = g.map.size;
  for (let z = 50; z <= 70; z++) for (let x = 50; x <= 70; x++) {
    const k = z * N + x;
    if (g.resAt[k]) { const r = g.entities.get(g.resAt[k]); if (r) g._kill(r); }
    g.map.blocked[k] = 0;
    g.map.tiles[k] = (x >= 55 && x <= 68 && z >= 55 && z <= 68) ? 4 : 0;
  }
  g._blkMark(50, 50, 21, 21);
  const v = g._addUnit('villager', 0, 62.5, 62.5); // deep inside sea (tile === 4)
  run(g, 1);
  const tile = g.map.tiles[(v.z | 0) * N + (v.x | 0)];
  ok(tile !== 4 && tile !== 5 && g._pass(v.x | 0, v.z | 0, 0),
    `stranded land unit rescued out of deep water (tile=${tile}, pos=${v.x.toFixed(1)},${v.z.toFixed(1)})`);
  g.cmdMove([v.id], 51.5, 51.5);
  run(g, 12);
  ok(Math.hypot(v.x - 51.5, v.z - 51.5) < 1.5, `rescued unit walks normally to destination (dist=${Math.hypot(v.x - 51.5, v.z - 51.5).toFixed(2)})`);
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
