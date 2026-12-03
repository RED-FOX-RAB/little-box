// Pasture + railway headless test: node test/land-test.mjs
import { Game } from '../src/sim/game.js';
import { BUILDINGS, UNITS, TECHS } from '../src/data.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); else console.log('  ok ', m); return !!c; };
const step = (g, sec) => { for (let i = 0; i < sec * 10; i++) g.update(0.1); };

ok(BUILDINGS.pasture && BUILDINGS.station && BUILDINGS.rail && UNITS.train && TECHS.breeding && TECHS.steelrails, 'defs exist');

function spotNear(g, type, cx, cz, r0 = 4, r1 = 30) {
  for (let r = r0; r <= r1; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    if (g.canPlace(type, cx + dx, cz + dz, 0)) return [cx + dx, cz + dz];
  }
  return null;
}

// ---------- pasture ----------
function pastureRun(workers) {
  const g = new Game({ mapSize: 96, enemies: 1, difficulty: 'easy', seed: 21 });
  g.ais.length = 0; // keep the test about player 0
  const p = g.players[0]; p.res.wood = 2000; p.res.food = 2000;
  const s = spotNear(g, 'pasture', p.startX + 4, p.startZ + 4);
  const vs = [];
  for (let i = 0; i < workers; i++) { const f = g._freeNear(s[0] + 1.5 + (i % 3) * 0.6, s[1] + 4.5 + (i / 3 | 0) * 0.6, 0); vs.push(g._addUnit('villager', 0, f.x, f.z)); }
  const id = g.placeBuilding(0, 'pasture', s[0], s[1], vs.map(v => v.id));
  const b = g.getEntity(id);
  step(g, 60);
  if (!b.done) return { done: false };
  g.cmdGather(vs.map(v => v.id), id);
  step(g, 8);
  const f0 = p.res.food;
  step(g, 60);
  const inside = vs.every(v => v.x >= b.tx - 0.05 && v.x <= b.tx + b.size + 0.05 && v.z >= b.tz - 0.05 && v.z <= b.tz + b.size + 0.05);
  return { done: true, food: p.res.food - f0, inside, sheep: b.pasture.sheep, anim: vs.map(v => v.anim) };
}
for (const n of [1, 2, 6]) {
  const r = pastureRun(n);
  console.log(`pasture ${n} workers:`, JSON.stringify(r));
  ok(r.done, `pasture built (${n})`);
  ok(r.food > 0, `pasture yields food with ${n} workers (${r.food}/min)`);
  ok(r.inside, `${n} workers stand inside the pen`);
  ok(r.anim && r.anim.every(a => a === 'farm'), `${n} workers animate 'farm'`);
}

// ---------- railway (removed from play 2026-12-03, legacy only) ----------
{
  ok(BUILDINGS.station.legacy && BUILDINGS.rail.legacy && UNITS.train.legacy && TECHS.steelrails.legacy, 'railway defs are legacy');
  ok(!BUILDINGS.factory.researches.includes('steelrails'), 'factory no longer researches steelrails');

  const g = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed: 5, sandbox: true });
  g.ais.length = 0;
  const p = g.players[0]; p.age = 4;
  const ev = { arrive: 0, dep: 0 };
  g.events.on('trainArrive', () => ev.arrive++);
  g.events.on('deposit', (d) => { if (d.unit && d.unit.type === 'train') ev.dep++; });

  ok(!g.isUnlocked(0, 'building', 'station') && !g.isUnlocked(0, 'building', 'rail') && !g.isUnlocked(0, 'tech', 'steelrails'), 'station/rail/steelrails locked');

  // find a row where two stations and connecting rails would physically fit
  let cfg = null; const N = g.map.size;
  outer: for (let r = 0; r < 50; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const ax = (p.startX | 0) + dx, az = (p.startZ | 0) + dz, bx = ax + 15;
    if (bx + 4 >= N) continue;
    if (!g.canPlace('station', ax, az, 0) || !g.canPlace('station', bx, az, 0)) continue;
    const rails = []; for (let x = ax + 3; x <= bx - 1; x++) rails.push([x, az + 1]);
    if (rails.every(t => g.canPlace('rail', t[0], t[1], 0))) { cfg = { ax, az, bx, rails }; break outer; }
  }
  ok(cfg, 'found a station/rail layout');
  if (cfg) {
    ok(g.placeBuilding(0, 'station', cfg.ax, cfg.az, []) == null, 'placeBuilding refuses station');
    ok(g.placeBuilding(0, 'rail', cfg.rails[0][0], cfg.rails[0][1], []) == null, 'placeBuilding refuses rail');
    ok(g.placeLine(0, 'rail', cfg.rails, []).length === 0, 'placeLine refuses rail');
    const rSt = g.execCommand(0, 'placeBuilding', [0, 'station', cfg.ax, cfg.az, []]);
    const rRl = g.execCommand(0, 'placeLine', [0, 'rail', cfg.rails, []]);
    ok(rSt == null || rSt === false, 'execCommand refuses station');
    ok(rRl === false || (Array.isArray(rRl) && rRl.length === 0), 'execCommand refuses rail line');

    // factory refuses steelrails research
    const fs = spotNear(g, 'factory', p.startX + 4, p.startZ + 4, 4, 40);
    const fac = g._addBuilding('factory', 0, fs[0], fs[1], true);
    ok(g.research(fac.id, 'steelrails') === false && g.execCommand(0, 'research', [fac.id, 'steelrails']) === false, 'factory refuses steelrails');

    // old save with standing stations, rails and a train loads safely, removes the train, spawns none and credits no gold
    const sa = g._addBuilding('station', 0, cfg.ax, cfg.az, true);
    const sb = g._addBuilding('station', 0, cfg.bx, cfg.az, true);
    const rIds = cfg.rails.map(t => g._addBuilding('rail', 0, t[0], t[1], true).id);
    const oldTrain = g._addUnit('train', 0, cfg.rails[0][0] + 0.5, cfg.rails[0][1] + 0.5);
    oldTrain.train = { a: sa.id, b: sb.id, path: cfg.rails, i: 0, dir: 1, s: 0, wait: 0 };
    const raw = JSON.stringify(g.serialize());

    const g2 = Game.deserialize(raw);
    const ev2 = { arrive: 0, dep: 0 };
    g2.events.on('trainArrive', () => ev2.arrive++);
    g2.events.on('deposit', (d) => { if (d.unit && d.unit.type === 'train') ev2.dep++; });
    const gold0 = g2.players[0].res.gold;
    step(g2, 20);
    ok(g2.railPairs().length === 0, 'railPairs is empty');
    ok(g2.units.filter(u => u.type === 'train' && !u.dead).length === 0, 'old save train removed and no new trains spawn');
    ok(ev2.arrive === 0 && ev2.dep === 0 && g2.players[0].res.gold === gold0, 'no train gold credited');
    ok(g2.getEntity(sa.id) && g2.getEntity(sb.id) && rIds.every(id => g2.getEntity(id)), 'old save stations and rails stay as plain buildings');
    ok(g2.deleteEntity(sa.id) && g2.deleteEntity(rIds[0]), 'old save station and rail can be deleted');
  }
}

console.log(fails.length ? 'FAIL\n - ' + fails.join('\n - ') : 'ALL OK');
process.exit(fails.length ? 1 : 0);
