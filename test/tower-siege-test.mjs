// Tower vs Siege balance & range parity duels: node test/tower-siege-test.mjs
import { Game, effectiveRange, unitLos } from '../src/sim/game.js';
import { UNITS, BUILDINGS } from '../src/data.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); return !!c; };
const DT = 1 / 30;
const CX = 128, CZ = 128;

function makeArena(age, towerTechs = [], siegeTechs = []) {
  const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: age, sandbox: false, seed: 11 });
  g.ais.length = 0;
  g.quests = { list: [], update() {}, serialize() { return null; }, load() {} };
  const N = g.map.size;
  for (let z = CZ - 28; z <= CZ + 28; z++) for (let x = CX - 28; x <= CX + 28; x++) {
    const k = z * N + x; g.map.tiles[k] = 0; g.map.blocked[k] = 0; g.resAt[k] = 0;
  }
  for (const e of [...g.entities.values()]) {
    if (Math.abs(e.x - CX) <= 30 && Math.abs(e.z - CZ) <= 30) { e.dead = true; g.entities.delete(e.id); }
  }
  g.buildings = g.buildings.filter(b => !b.dead);
  g.units = g.units.filter(u => !u.dead);
  const applyTechs = (pid, list) => {
    const p = g.players[pid];
    for (const tid of list) p.techs.add(tid);
    g._mods(p); g._rescaleBuildings(p); g._rescaleUnits(p);
  };
  applyTechs(0, towerTechs);
  applyTechs(1, siegeTechs);
  return g;
}

function runDuel({ age, siegeType, nTowers, nSiege, towerTechs = [], siegeTechs = [] }) {
  const g = makeArena(age, towerTechs, siegeTechs);
  const p0 = g.players[0], p1 = g.players[1];
  const tRange = effectiveRange('building', 'tower', p0);
  const sRange = effectiveRange('unit', siegeType, p1);
  const startDist = Math.max(tRange, sRange) + 4;

  const towers = [];
  if (nTowers === 1) {
    towers.push(g._addBuilding('tower', 0, CX - 1, CZ - 1, true));
  } else {
    // Cluster of 3 towers side-by-side facing the siege approach (+x)
    for (let i = 0; i < nTowers; i++) {
      const tz = CZ - 1 + (i - Math.floor(nTowers / 2)) * 4;
      towers.push(g._addBuilding('tower', 0, CX - 1, tz, true));
    }
  }
  const tCenterX = CX + 0.5, tCenterZ = CZ + 0.5;
  const siege = [];
  for (let i = 0; i < nSiege; i++) {
    const sx = tCenterX + 1.5 + startDist;
    const sz = tCenterZ + (i - (nSiege - 1) / 2) * 2.2;
    siege.push(g._addUnit(siegeType, 1, sx, sz));
  }
  const tMax = towers.reduce((s, b) => s + b.maxHp, 0);
  const sMax = siege.reduce((s, u) => s + u.maxHp, 0);

  g.cmdAttackMove(siege.map(u => u.id), tCenterX, tCenterZ);
  let tFirstHit = null, sFirstHit = null;
  g.events.on('attack', ({ attacker }) => {
    if (attacker.kind === 'building' && attacker.owner === 0 && tFirstHit == null) tFirstHit = g.time;
    if (attacker.kind === 'unit' && attacker.owner === 1 && sFirstHit == null) sFirstHit = g.time;
  });

  const MAX_S = 180;
  for (let i = 0; i < MAX_S * 30; i++) {
    g.update(DT);
    const tAlive = towers.some(b => !b.dead);
    const sAlive = siege.some(u => !u.dead);
    if (!tAlive || !sAlive) break;
  }
  const tHp = towers.reduce((s, b) => s + (b.dead ? 0 : Math.max(0, b.hp)), 0);
  const sHp = siege.reduce((s, u) => s + (u.dead ? 0 : Math.max(0, u.hp)), 0);
  const tAlive = towers.filter(b => !b.dead).length;
  const sAlive = siege.filter(u => !u.dead).length;
  const tPct = tHp / tMax * 100;
  const sPct = sHp / sMax * 100;
  const winner = tAlive > 0 && sAlive === 0 ? 'tower' : sAlive > 0 && tAlive === 0 ? 'siege' : (tAlive === 0 && sAlive === 0 ? 'draw' : 'timeout');
  const winPct = winner === 'tower' ? tPct : winner === 'siege' ? sPct : 0;
  return { winner, time: g.time, tPct, sPct, winPct, tAlive, sAlive, tRange, sRange, tFirstHit, sFirstHit, hash: g.hash() };
}

// 1) Cost & range parity invariants
console.log('-- 1) Tower cost & range parity');
ok(BUILDINGS.tower.cost.stone === 300 && BUILDINGS.tower.cost.wood === 100, `tower cost is 300 stone, 100 wood (${JSON.stringify(BUILDINGS.tower.cost)})`);
for (const [age, st] of [[2, 'catapult'], [3, 'cannon'], [4, 'artillery']]) {
  for (const techs of [[], ['guardtower'], ['guardtower', 'garrisonart']]) {
    if (techs.includes('garrisonart') && age < 3) continue;
    const g = makeArena(age, techs, techs);
    const p = g.players[0];
    const tr = effectiveRange('building', 'tower', p);
    const sr = effectiveRange('unit', st, p);
    const u = g._addUnit(st, 0, CX, CZ);
    ok(tr === sr, `age ${age} ${st} [${techs.join('+') || 'no-tech'}]: range parity tower=${tr} siege=${sr}`);
    ok(unitLos(st, p) >= sr + 1 && g._uLos(u) >= sr + 1, `age ${age} ${st} [${techs.join('+') || 'no-tech'}]: LOS (${unitLos(st, p)} / scan ${g._uLos(u)}) >= range+1 (${sr + 1})`);
  }
}
{
  const g = makeArena(3, ['guardtower', 'garrisonart'], ['guardtower', 'garrisonart']);
  ok(effectiveRange('unit', 'ram', g.players[0]) === 0, 'ram stays melee (effectiveRange = 0)');
}

// 2) Headless duel table: same age, same techs
console.log('\n-- 2) Duels (same age, same techs)');
const pad = (s, n) => String(s).padEnd(n);
console.log(pad('Scenario', 32) + pad('Ranges', 10) + pad('Winner', 9) + pad('Time', 8) + pad('Tower HP%', 12) + pad('Siege HP%', 12) + 'Alive (T/S)');
const CASES = [
  [2, 'catapult'],
  [3, 'cannon'],
  [4, 'artillery'],
];
for (const [age, st] of CASES) {
  for (const [label, nT, nS] of [['(a) 1T vs 1S', 1, 1], ['(b) 1T vs 3S', 1, 3], ['(c) 3T vs 3S', 3, 3]]) {
    const r = runDuel({ age, siegeType: st, nTowers: nT, nSiege: nS });
    const name = `Age ${age} ${st} ${label}`;
    console.log(
      pad(name, 32) +
      pad(`${r.tRange}/${r.sRange}`, 10) +
      pad(r.winner, 9) +
      pad(r.time.toFixed(1) + 's', 8) +
      pad(r.tPct.toFixed(1) + '%', 12) +
      pad(r.sPct.toFixed(1) + '%', 12) +
      `${r.tAlive}/${nT} vs ${r.sAlive}/${nS}`
    );
    if (nT === 1 && nS === 1) {
      ok(r.winner === 'draw' || r.winPct <= 50, `${name}: close 1v1 (winner=${r.winner}, ${r.winPct.toFixed(1)}% HP left)`);
    } else if (nT === 1 && nS === 3) {
      ok(r.winner === 'siege' && r.sAlive >= 2, `${name}: siege wins clearly (winner=${r.winner}, ${r.sAlive}/3 alive, ${r.sPct.toFixed(1)}% HP)`);
    } else if (nT === 3 && nS === 3) {
      ok(r.winner === 'tower' || r.winner === 'draw' || r.winPct <= 35, `${name}: towers win or close (winner=${r.winner}, ${r.winPct.toFixed(1)}% HP left)`);
    }
  }
}

// 3) Same-techs with matching age techs (range + combat techs)
console.log('\n-- 3) 1v1 with matching techs');
const MATCH_TECHS = [
  [2, 'catapult', ['guardtower']],
  [2, 'catapult', ['guardtower', 'masonry', 'arrowslits', 'siegecraft']],
  [3, 'cannon', ['guardtower', 'garrisonart']],
  [3, 'cannon', ['guardtower', 'garrisonart', 'masonry', 'architecture', 'arrowslits', 'siegecraft', 'ballistics']],
  [4, 'artillery', ['guardtower', 'garrisonart']],
  [4, 'artillery', ['guardtower', 'garrisonart', 'masonry', 'architecture', 'concrete', 'arrowslits', 'shrapnel', 'casemate', 'siegecraft', 'steelcarriage', 'ballistics', 'explosives']],
];
for (const [age, st, techs] of MATCH_TECHS) {
  const r = runDuel({ age, siegeType: st, nTowers: 1, nSiege: 1, towerTechs: techs, siegeTechs: techs });
  console.log(`  Age ${age} ${st} [${techs.length}t]: range ${r.tRange}/${r.sRange}, winner=${r.winner}, ${r.time.toFixed(1)}s, T=${r.tPct.toFixed(1)}% S=${r.sPct.toFixed(1)}% (first shots T@${r.tFirstHit?.toFixed(2)}s S@${r.sFirstHit?.toFixed(2)}s)`);
  ok(r.tFirstHit != null && r.sFirstHit != null, `Age ${age} ${st} [${techs.length}t]: both sides fire`);
  ok(r.winner === 'draw' || r.winPct <= 50, `Age ${age} ${st} [${techs.length}t]: close 1v1 (winner=${r.winner}, ${r.winPct.toFixed(1)}% HP left)`);
}

// 4) Asymmetric range-tech duels (Age 3: 1 cannon vs 1 tower)
console.log('\n-- 4) Asymmetric range-tech duels (Age 3, 1 cannon vs 1 tower)');
{
  const rT = runDuel({ age: 3, siegeType: 'cannon', nTowers: 1, nSiege: 1, towerTechs: ['guardtower', 'garrisonart'], siegeTechs: [] });
  console.log(`  Tower +2 range techs vs Cannon 0 techs: range ${rT.tRange}/${rT.sRange}, winner=${rT.winner}, ${rT.time.toFixed(1)}s, T=${rT.tPct.toFixed(1)}% S=${rT.sPct.toFixed(1)}%`);
  ok(rT.winner === 'tower', `tower with 2 range techs beats cannon with none (winner=${rT.winner}, T=${rT.tPct.toFixed(1)}%)`);

  const rS = runDuel({ age: 3, siegeType: 'cannon', nTowers: 1, nSiege: 1, towerTechs: [], siegeTechs: ['guardtower', 'garrisonart'] });
  console.log(`  Cannon +2 range techs vs Tower 0 techs: range ${rS.tRange}/${rS.sRange}, winner=${rS.winner}, ${rS.time.toFixed(1)}s, T=${rS.tPct.toFixed(1)}% S=${rS.sPct.toFixed(1)}%`);
  ok(rS.winner === 'siege' && rS.sPct === 100, `cannon with 2 range techs beats tower with none untouched (winner=${rS.winner}, S=${rS.sPct.toFixed(1)}%)`);
}

// 5) Determinism check
{
  const a = runDuel({ age: 3, siegeType: 'cannon', nTowers: 3, nSiege: 3 });
  const b = runDuel({ age: 3, siegeType: 'cannon', nTowers: 3, nSiege: 3 });
  ok(a.hash === b.hash && a.time === b.time, `deterministic 3v3 duel hash (${a.hash})`);
}

// 6) AI: siege targets enemy towers & AI affords towers sensibly without starving its economy
console.log('\n-- 6) AI tower budgeting & siege vs towers');
{
  // 6a) AI push with cannons prioritizes and destroys enemy towers
  const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'hard', startAge: 3, sandbox: false, seed: 11 });
  g.quests = { list: [], update() {}, serialize() { return null; }, load() {} };
  const ai = g.ais[0], p0 = g.players[0], p1 = g.players[1];
  // Clear an arena between the two bases and place 2 player-0 towers + a nearby barracks + a few spearmen
  const N = g.map.size;
  for (let z = CZ - 24; z <= CZ + 24; z++) for (let x = CX - 24; x <= CX + 24; x++) {
    const k = z * N + x; g.map.tiles[k] = 0; g.map.blocked[k] = 0; g.resAt[k] = 0;
  }
  for (const e of [...g.entities.values()]) if (Math.abs(e.x - CX) <= 26 && Math.abs(e.z - CZ) <= 26) { e.dead = true; g.entities.delete(e.id); }
  g.buildings = g.buildings.filter(b => !b.dead);
  g.units = g.units.filter(u => !u.dead);
  const t1 = g._addBuilding('tower', 0, CX - 1, CZ - 4, true);
  const t2 = g._addBuilding('tower', 0, CX - 1, CZ + 2, true);
  g._addBuilding('barracks', 0, CX - 9, CZ - 2, true);
  // Give player 1 (AI) 4 cannons + 6 musketeers just outside tower range so the AI sees them and fights
  const cannons = [0, 1, 2, 3].map(i => g._addUnit('cannon', 1, CX + 13, CZ - 3 + i * 2));
  const guards = [0, 1, 2, 3, 4, 5].map(i => g._addUnit('musketeer', 1, CX + 15, CZ - 4 + i * 1.6));
  const pushIds = cannons.concat(guards).map(u => u.id);
  ai.groups.push({ kind: 'push', ids: pushIds, initial: pushIds.length, phase: 'fight', rx: CX + 14, rz: CZ, tx: CX, tz: CZ, targetId: null, start: 0, phaseT: 0, kills: 0, razed: 0 });
  let cannonHitTower = 0;
  g.events.on('attack', ({ attacker, target }) => {
    if (attacker.owner === 1 && attacker.type === 'cannon' && target.kind === 'building' && target.type === 'tower') cannonHitTower++;
  });
  for (let i = 0; i < 60 * 30 && (!t1.dead || !t2.dead); i++) g.update(DT);
  ok(cannonHitTower >= 4 && t1.dead && t2.dead, `AI cannons targeted and destroyed both enemy towers (${cannonHitTower} shots, t1=${t1.dead ? 'dead' : 'up'}, t2=${t2.dead ? 'dead' : 'up'})`);
  ok(!Object.keys(ai.errors).length, 'AI siege push without errors ' + JSON.stringify(ai.errors));
}
{
  // 6b) AI starting in Bronze Age affords a 300-stone tower without starving its economy
  const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'normal', startRes: 'normal', startAge: 1, sandbox: false, seed: 7 });
  g.quests = { list: [], update() {}, serialize() { return null; }, load() {} };
  const ai = g.ais[0];
  let builtTowerAt = null;
  g.events.on('buildComplete', ({ e }) => { if (e && e.owner === 1 && e.type === 'tower' && builtTowerAt == null) builtTowerAt = g.time / 60; });
  for (let i = 0; i < 15 * 60 * 30 && !g.over; i++) g.update(DT);
  const vills = g.unitsOf(1).filter(u => u.type === 'villager').length;
  const towers = g.buildingsOf(1).filter(b => b.type === 'tower').length;
  ok(towers >= 1 && vills >= 25, `normal AI built tower(s) (${towers}, first at ${builtTowerAt != null ? builtTowerAt.toFixed(1) + 'm' : 'in-progress'}) while growing economy (${vills} villagers)`);
  ok(!Object.keys(ai.errors).length, 'AI economy test without errors ' + JSON.stringify(ai.errors));
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
