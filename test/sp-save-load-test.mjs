// Single-player save / load round-trip and edge-case tests: node test/sp-save-load-test.mjs
// Exercises buildings across ages, working villagers, 0.9.19 features (surrender, healer escort,
// army speed cap o.vmax, rally spawn, 7x7 dock, builder gather resume, SP FFA, fog: 'explored'),
// old saves, and mismatched/string cfg.mapSize or stale mp/demo/me flags on SP load.
import { Game } from '../src/sim/game.js';

const DT = 1 / 30;
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); return !!c; };

// 1) Full single-player match round-trip with 0.9.19 features
{
  const g = new Game({
    mapSize: 256, enemies: 2, spFfa: true,
    players: [
      { kind: 'human', team: 1, name: 'Oyuncu' },
      { kind: 'ai', team: 2, difficulty: 'normal' },
      { kind: 'ai', team: 3, difficulty: 'normal' },
    ],
    difficulty: 'normal', startRes: 'high', startAge: 0, sandbox: false,
    seed: 54321, fog: 'explored', mapType: 'river', peaceTime: 0, ecoSpeed: 1,
  });
  const p0 = g.players[0];
  p0.res = { food: 50000, wood: 50000, stone: 50000, gold: 50000 };
  const tc = g.buildingsOf(0).find(b => b.type === 'towncenter');
  const vils = g.unitsOf(0).filter(u => u.type === 'villager');

  const placeNear = (type, vid, r0 = 8) => {
    for (let r = r0; r < r0 + 50; r++) for (let k = 0; k < 32; k++) {
      const a = k / 32 * Math.PI * 2;
      const tx = Math.round(p0.startX + Math.cos(a) * r);
      const tz = Math.round(p0.startZ + Math.sin(a) * r);
      if (g.canPlace(type, tx, tz, 0)) {
        const id = g.placeBuilding(0, type, tx, tz, vid ? [vid] : [], false);
        if (id) return g.getEntity(id);
      }
    }
    return null;
  };

  const tree = g.resourceNear(p0.startX, p0.startZ, 30, 'tree');
  const gold = g.resourceNear(p0.startX, p0.startZ, 30, 'gold');
  const stone = g.resourceNear(p0.startX, p0.startZ, 30, 'stone');
  const ber = g.resourceNear(p0.startX, p0.startZ, 30, 'berries');
  if (tree) g.cmdGather([vils[0].id, vils[1].id], tree.id);
  if (gold) g.cmdGather([vils[2].id, vils[3].id], gold.id);
  if (stone) g.cmdGather([vils[4].id, vils[5].id], stone.id);
  if (ber) g.cmdGather([vils[6].id, vils[7].id], ber.id);

  // Advance player 0 to age 3 while AI 1 stays at age 0/1 (multiple ages on map)
  p0.age = 3;
  g._rescaleBuildings(p0);
  const bar = placeNear('barracks', vils[8].id, 9);
  const stb = placeNear('stable', vils[9].id, 10);
  const farm = placeNear('farm', vils[10].id, 11);
  const tmp = placeNear('temple', vils[11].id, 12);
  const unfinished = placeNear('house', vils[0].id, 14); // vils[0] carries gather resume

  let dock = null;
  outer: for (let tz = 0; tz < g.map.size; tz += 2) for (let tx = 0; tx < g.map.size; tx += 2) {
    if (g.canPlace('dock', tx, tz, 0)) {
      const id = g.placeBuilding(0, 'dock', tx, tz, [vils[12].id], false);
      if (id) { dock = g.getEntity(id); break outer; }
    }
  }
  ok(!!(bar && stb && farm && tmp && unfinished && dock), 'placed buildings of multiple types including 7x7 dock');
  ok(dock && dock.size === 7, 'dock has 7x7 footprint');

  for (let i = 0; i < 30; i++) g.update(DT);
  for (const b of [bar, stb, farm, tmp, dock]) if (b) { b.done = true; b.progress = 1; b.hp = b.maxHp; }
  if (farm) g.cmdGather([vils[10].id, vils[13].id], farm.id);
  if (bar) { g.setRally(bar.id, bar.x + 8, bar.z, null); g.train(bar.id, 'swordsman'); }
  if (stb) { g.setRally(stb.id, stb.x + 8, stb.z, null); g.train(stb.id, 'lightcav'); }
  if (tmp) { g.train(tmp.id, 'healer'); }
  for (let i = 0; i < 1500; i++) {
    g.update(DT);
    if (i > 1440) g.saveWarm(1);
  }

  // Army speed cap (mixed infantry + cavalry) and healer escort
  const fighters = g.unitsOf(0).filter(u => u.type === 'swordsman' || u.type === 'lightcav').map(u => u.id);
  const healers = g.unitsOf(0).filter(u => u.type === 'healer').map(u => u.id);
  const e1tc = g.buildingsOf(1).find(b => b.type === 'towncenter');
  ok(fighters.length >= 2 && healers.length >= 1, 'trained mixed army and healer');
  g.cmdMove(fighters, p0.startX + 18, p0.startZ + 6, false);
  const hasVmax = fighters.some(id => { const u = g.getEntity(id); return u && u.order && u.order.vmax > 0; });
  ok(hasVmax, 'mixed army move carries o.vmax speed cap');
  g.cmdAttack([...fighters, ...healers], e1tc.id, true);
  const hasEscort = healers.some(id => {
    const h = g.getEntity(id);
    return h && ((h.order && h.order.type === 'escort') || (h.queue || []).some(q => q.type === 'escort'));
  });
  ok(hasEscort, 'healer has escort order');

  // Surrender player 2
  ok(g.cmdSurrender(2), 'player 2 surrendered');
  for (let i = 0; i < 30; i++) g.update(DT);

  const text = g.serializeText();
  ok(text === JSON.stringify(g.serialize()), 'serializeText matches JSON.stringify(serialize)');
  const loaded = Game.deserialize(JSON.parse(text), { me: 0, mp: false });
  ok(loaded.hash() === g.hash(), 'loaded SP game hash matches original immediately');
  ok(!loaded.mp && loaded.me === 0 && !loaded.cfg.demo, 'loaded SP game has me=0, mp=false, !demo');
  ok(loaded.buildingsOf(0).length === g.buildingsOf(0).length, 'all own buildings restored');
  ok(loaded.buildingsOf(0).every(b => loaded.isEntityVisible(b)), 'all own buildings visible after load');
  ok(loaded.buildingsOf(0).every(b => loaded.buildingAt(b.tx, b.tz) === b), '_bAt maps every restored building');

  for (let i = 0; i < 300; i++) { g.update(DT); loaded.update(DT); }
  ok(loaded.hash() === g.hash(), 'loaded SP game stays bit-identical to original for 10s');

  // Verify villagers and buildings remain interactive after load
  const lvils = loaded.unitsOf(0).filter(u => u.type === 'villager');
  const ltc = loaded.buildingsOf(0).find(b => b.type === 'towncenter');
  const mv0 = { x: lvils[0].x, z: lvils[0].z };
  ok(loaded.cmdMove([lvils[0].id], mv0.x + 6, mv0.z + 4, false), 'villager accepts move command after load');
  ok(loaded.train(ltc.id, 'villager'), 'town center accepts train command after load');
  const resBefore = { ...loaded.players[0].res };
  for (let i = 0; i < 450; i++) loaded.update(DT);
  ok(Math.hypot(lvils[0].x - mv0.x, lvils[0].z - mv0.z) > 2, 'commanded villager actually moved after load');
  const gained = (loaded.players[0].res.food - resBefore.food) + (loaded.players[0].res.wood - resBefore.wood)
    + (loaded.players[0].res.stone - resBefore.stone) + (loaded.players[0].res.gold - resBefore.gold);
  ok(gained > 0, 'working villagers continue gathering resources after load (' + gained + ')');
}

// 2) Mismatched / string / missing cfg.mapSize vs saved.map.size must allocate grids for saved.map.size
{
  const g = new Game({ mapSize: 256, enemies: 1, seed: 77, fog: 'explored' });
  for (let i = 0; i < 60; i++) g.update(DT);
  const raw = JSON.parse(g.serializeText());
  raw.cfg.mapSize = '256';
  const g2 = Game.deserialize(raw, { me: 0, mp: false });
  ok(g2.cfg.mapSize === 256 && g2.resAt.length === 256 * 256, 'string cfg.mapSize restores 256x256 resAt and grids');
  ok(g2.hash() === g.hash(), 'hash matches with string cfg.mapSize');

  const rawMissing = JSON.parse(g.serializeText());
  delete rawMissing.cfg.mapSize;
  const g3 = Game.deserialize(rawMissing, { me: 0, mp: false });
  ok(g3.cfg.mapSize === 256 && g3.resAt.length === 256 * 256 && g3._cells.length === Math.ceil(256 / 4) ** 2, 'missing cfg.mapSize uses saved.map.size for all spatial grids');
  let threw = false;
  try { for (let i = 0; i < 120; i++) g3.update(DT); } catch (err) { threw = true; }
  ok(!threw, 'missing cfg.mapSize save updates without throwing');
}

// 3) SP load strips stale demo / mp flags and forces me=0 when opts { me: 0, mp: false } is passed
{
  const g = new Game({ mapSize: 128, enemies: 1, seed: 88 });
  const raw = JSON.parse(g.serializeText());
  raw.cfg.demo = true;
  raw.cfg.mp = true;
  raw.cfg.me = 1;
  const g2 = Game.deserialize(raw, { me: 0, mp: false });
  ok(g2.me === 0 && !g2.mp && !g2.cfg.mp && !g2.cfg.demo, 'SP deserialize opts { me: 0, mp: false } clears stale mp/demo/me');
}

// 4) Old pre-0.9.19 save (no tv, no sim, 3x3 dock, plain map arrays) still loads cleanly
{
  const g = new Game({ mapSize: 128, enemies: 1, seed: 99 });
  const old = JSON.parse(g.serializeText());
  delete old.tv;
  delete old.sim;
  delete old.cfg.ecoSpeed;
  delete old.cfg.peaceTime;
  const g2 = Game.deserialize(old, { me: 0, mp: false });
  ok(g2.buildingsOf(0).length >= 1 && g2.unitsOf(0).length >= 1, 'old save without tv/sim restores buildings and units');
  for (let i = 0; i < 120; i++) g2.update(DT);
  ok(g2.tick === 120, 'old save simulates cleanly after load');
}

console.log(fails.length ? '\nFAILED: ' + fails.length : '\nALL OK');
process.exit(fails.length ? 1 : 0);
