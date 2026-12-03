// Healer on attack order must not walk backwards away from the target when already safe: node test/healer-no-retreat-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const CX = 128, CZ = 128;
const mk = (seed = 31) => {
  const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: 1, sandbox: false, seed });
  g.ais.length = 0;
  const N = g.map.size;
  for (let z = CZ - 36; z < CZ + 36; z++) for (let x = CX - 36; x < CX + 36; x++) {
    const k = z * N + x; g.map.tiles[k] = 0; g.map.blocked[k] = 0; g.resAt[k] = 0;
  }
  for (const e of [...g.entities.values()]) if (e.kind !== 'unit' && Math.abs(e.x - CX) < 38 && Math.abs(e.z - CZ) < 38) { e.dead = true; g.entities.delete(e.id); }
  g.buildings = g.buildings.filter(b => !b.dead);
  return g;
};

// 1) Mixed group standing together attacks an enemy 24 tiles east: healer must NOT walk west away from target
{
  const g = mk(31);
  const tower = g._addBuilding('tower', 1, CX + 24, CZ - 1, true);
  const soldiers = [];
  for (let i = 0; i < 4; i++) soldiers.push(g._addUnit('swordsman', 0, CX, CZ - 2 + i));
  const h = g._addUnit('healer', 0, CX + 0.5, CZ);
  const startX = h.x;
  g.cmdAttack(soldiers.map(u => u.id).concat([h.id]), tower.id);

  let minX = startX, maxX = startX;
  for (let i = 0; i < 30 * 10; i++) {
    g.update(1 / 30);
    if (h.dead || tower.dead) break;
    if (h.x < minX) minX = h.x;
    if (h.x > maxX) maxX = h.x;
  }
  ok(minX >= startX - 0.5, `healer did not walk away from attack target (startX=${startX.toFixed(1)}, minX=${minX.toFixed(1)})`);
  ok(maxX > startX + 8, `healer advanced behind soldiers toward the fight (maxX=${maxX.toFixed(1)})`);
  ok(dist(h, tower) >= 4.5, `healer stayed at safe range from tower (dist=${dist(h, tower).toFixed(1)})`);
}

// 2) Mixed group with a straggler soldier far behind: healer standing with front squad must NOT run back to straggler
{
  const g = mk(37);
  const tower = g._addBuilding('tower', 1, CX + 22, CZ - 1, true);
  const soldiers = [];
  for (let i = 0; i < 4; i++) soldiers.push(g._addUnit('swordsman', 0, CX, CZ - 2 + i));
  soldiers.push(g._addUnit('swordsman', 0, CX - 24, CZ)); // straggler far behind
  const h = g._addUnit('healer', 0, CX, CZ);
  const startX = h.x;
  g.cmdAttack(soldiers.map(u => u.id).concat([h.id]), tower.id);

  let minX = startX;
  for (let i = 0; i < 30 * 6; i++) {
    g.update(1 / 30);
    if (h.dead || tower.dead) break;
    if (h.x < minX) minX = h.x;
  }
  ok(minX >= startX - 0.5, `healer did not run back toward straggler (startX=${startX.toFixed(1)}, minX=${minX.toFixed(1)})`);
}

// 3) Healer ALREADY standing right next to enemy tower (< minD): still steps back to safety
{
  const g = mk(41);
  const tower = g._addBuilding('tower', 1, CX + 10, CZ - 1, true);
  const soldiers = [];
  for (let i = 0; i < 4; i++) soldiers.push(g._addUnit('swordsman', 0, CX + 8, CZ - 2 + i));
  const h = g._addUnit('healer', 0, CX + 8.5, CZ); // right next to tower (dist ~2.5 < minD)
  g.cmdAttack(soldiers.map(u => u.id).concat([h.id]), tower.id);

  for (let i = 0; i < 30 * 4; i++) { g.update(1 / 30); if (h.dead || tower.dead) break; }
  ok(dist(h, tower) >= 4.5, `healer right next to tower stepped back to safety (dist=${dist(h, tower).toFixed(1)})`);
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
