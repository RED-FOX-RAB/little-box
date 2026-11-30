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
console.log('-- 1) Tower cost, range parity, castle range & siegeeng');
ok(BUILDINGS.tower.cost.stone === 300 && BUILDINGS.tower.cost.wood === 100, `tower cost is 300 stone, 100 wood (${JSON.stringify(BUILDINGS.tower.cost)})`);
ok(BUILDINGS.tower.hp === 900, `tower base HP restored to 900 (${BUILDINGS.tower.hp})`);
for (const [age, st] of [[2, 'catapult'], [3, 'cannon'], [4, 'artillery']]) {
  for (const techs of [[], ['guardtower'], ['guardtower', 'garrisonart']]) {
    if (techs.includes('garrisonart') && age < 3) continue;
    const g = makeArena(age, techs, techs);
    const p = g.players[0];
    const tr = effectiveRange('building', 'tower', p);
    const cr = effectiveRange('building', 'castle', p);
    const sr = effectiveRange('unit', st, p);
    const u = g._addUnit(st, 0, CX, CZ);
    ok(tr === sr, `age ${age} ${st} [${techs.join('+') || 'no-tech'}]: range parity tower=${tr} siege=${sr}`);
    ok(cr === Math.max(9 + (techs.length), tr) && cr >= tr, `age ${age} castle [${techs.join('+') || 'no-tech'}]: castle=${cr} reaches at least as far as a tower (${tr})`);
    ok(unitLos(st, p) >= sr + 1 && g._uLos(u) >= sr + 1, `age ${age} ${st} [${techs.join('+') || 'no-tech'}]: LOS (${unitLos(st, p)} / scan ${g._uLos(u)}) >= range+1 (${sr + 1})`);
  }
}
{
  const g = makeArena(3, ['guardtower', 'garrisonart'], ['guardtower', 'garrisonart', 'siegeeng']);
  ok(effectiveRange('unit', 'ram', g.players[0]) === 0, 'ram stays melee (effectiveRange = 0)');
  const tr = effectiveRange('building', 'tower', g.players[0]);
  const sr = effectiveRange('unit', 'cannon', g.players[1]);
  ok(sr === tr + 1, `siegeeng adds +1 on top of parity range (tower=${tr}, cannon+siegeeng=${sr})`);
  // Castles stay on bonus.building, NOT bonus.tower
  const dTower = g._dmg(UNITS.cannon.atk, UNITS.cannon.bonus, true, { kind: 'building', type: 'tower' });
  const dCastle = g._dmg(UNITS.cannon.atk, UNITS.cannon.bonus, true, { kind: 'building', type: 'castle' });
  ok(dTower > dCastle && dCastle === 150, `cannon hits tower harder (${dTower}) than castle (${dCastle}, bonus.building)`);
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

  const rEng = runDuel({ age: 3, siegeType: 'cannon', nTowers: 1, nSiege: 1, towerTechs: [], siegeTechs: ['siegeeng'] });
  console.log(`  Cannon +siegeeng vs Tower 0 techs: range ${rEng.tRange}/${rEng.sRange}, winner=${rEng.winner}, ${rEng.time.toFixed(1)}s, T=${rEng.tPct.toFixed(1)}% S=${rEng.sPct.toFixed(1)}%`);
  ok(rEng.winner === 'siege' && rEng.sPct === 100, `cannon with siegeeng out-ranges tower (+1) and wins untouched (winner=${rEng.winner}, S=${rEng.sPct.toFixed(1)}%)`);
}

// 4b) Castle vs equal-cost siege (castle = 800 res, range = tower + 1, fires first and beats equal-cost siege)
console.log('\n-- 4b) Castle vs equal-cost siege');
function runBuildingVsUnits({ age, bldType, unitType, nUnits, bldTechs = [], unitTechs = [] }) {
  const g = makeArena(age, bldTechs, unitTechs);
  const bSize = BUILDINGS[bldType].size;
  const tx = CX - Math.floor(bSize / 2), tz = CZ - Math.floor(bSize / 2);
  const b = g._addBuilding(bldType, 0, tx, tz, true);
  const bRange = effectiveRange('building', bldType, g.players[0]);
  const uRange = effectiveRange('unit', unitType, g.players[1]);
  const startDist = Math.max(bRange, uRange) + 4;
  const units = [];
  for (let i = 0; i < nUnits; i++) {
    const ux = b.x + b.size / 2 + startDist;
    const uz = b.z + (i - (nUnits - 1) / 2) * 1.8;
    units.push(g._addUnit(unitType, 1, ux, uz));
  }
  const bMax = b.maxHp, uMax = units.reduce((s, u) => s + u.maxHp, 0);
  g.cmdAttackMove(units.map(u => u.id), b.x, b.z);
  let bFirst = null, uFirst = null;
  g.events.on('attack', ({ attacker }) => {
    if (attacker === b && bFirst == null) bFirst = g.time;
    if (attacker.kind === 'unit' && attacker.owner === 1 && uFirst == null) uFirst = g.time;
  });
  for (let i = 0; i < 180 * 30; i++) {
    g.update(DT);
    if (b.dead || units.every(u => u.dead)) break;
  }
  const bPct = b.dead ? 0 : Math.max(0, b.hp) / bMax * 100;
  const uHp = units.reduce((s, u) => s + (u.dead ? 0 : Math.max(0, u.hp)), 0);
  const uAlive = units.filter(u => !u.dead).length;
  const winner = !b.dead && uAlive === 0 ? 'building' : b.dead && uAlive > 0 ? 'units' : (b.dead && uAlive === 0 ? 'draw' : 'timeout');
  return { winner, time: g.time, bPct, uPct: uHp / uMax * 100, uAlive, bRange, uRange, bFirst, uFirst };
}
for (const [age, st, nS] of [[2, 'catapult', 3], [3, 'cannon', 2], [4, 'artillery', 2]]) {
  const r = runBuildingVsUnits({ age, bldType: 'castle', unitType: st, nUnits: nS });
  console.log(`  Age ${age} Castle vs ${nS} ${st}: range ${r.bRange}/${r.uRange}, winner=${r.winner}, ${r.time.toFixed(1)}s, Castle=${r.bPct.toFixed(1)}% Siege=${r.uPct.toFixed(1)}% (${r.uAlive}/${nS} alive, first C@${r.bFirst?.toFixed(2)}s S@${r.uFirst?.toFixed(2)}s)`);
  ok(r.bRange === r.uRange && r.bFirst != null, `Age ${age} Castle and ${st} reach the same distance and the castle fires`);
  ok(r.winner === 'building', `Age ${age} Castle beats ${nS} ${st} (Castle ${r.bPct.toFixed(1)}% HP left)`);
}

// 4c) Early rush & siege counter checks (tower HP 900 holds vs early melee; siege counters still beat siege)
console.log('\n-- 4c) Early melee rush vs tower & siege counters');
{
  const sw4 = runBuildingVsUnits({ age: 1, bldType: 'tower', unitType: 'swordsman', nUnits: 4 });
  console.log(`  Age 1 Tower vs 4 swordsmen: winner=${sw4.winner}, ${sw4.time.toFixed(1)}s, Tower=${sw4.bPct.toFixed(1)}% Sw=${sw4.uAlive}/4`);
  ok(sw4.winner === 'building', `Age 1 tower holds vs 4 swordsmen (Tower ${sw4.bPct.toFixed(1)}% HP)`);

  const sw6 = runBuildingVsUnits({ age: 1, bldType: 'tower', unitType: 'swordsman', nUnits: 6 });
  console.log(`  Age 1 Tower vs 6 swordsmen: winner=${sw6.winner}, ${sw6.time.toFixed(1)}s, Tower=${sw6.bPct.toFixed(1)}% Sw=${sw6.uAlive}/6`);
  ok(sw6.winner === 'building' || sw6.uAlive <= 4, `Age 1 tower holds or trades well vs 6 swordsmen (${sw6.winner}, ${sw6.uAlive}/6 left)`);

  const kn5 = runBuildingVsUnits({ age: 2, bldType: 'tower', unitType: 'knight', nUnits: 5 });
  console.log(`  Age 2 Tower vs 5 knights: winner=${kn5.winner}, ${kn5.time.toFixed(1)}s, Tower=${kn5.bPct.toFixed(1)}% Kn=${kn5.uAlive}/5`);
  ok(kn5.winner === 'building' || kn5.uAlive <= 3, `Age 2 tower holds or trades well vs 5 knights (${kn5.winner}, ${kn5.uAlive}/5 left)`);

  // No siege leak into unit combat: 4 knights beat 4 catapults, 20 spearmen beat 2 catapults
  const unitDuel = (age, tA, nA, tB, nB) => {
    const g = makeArena(age);
    const a = Array.from({ length: nA }, (_, i) => g._addUnit(tA, 0, CX - 6, CZ + (i - (nA - 1) / 2) * 1.1));
    const b = Array.from({ length: nB }, (_, i) => g._addUnit(tB, 1, CX + 6, CZ + (i - (nB - 1) / 2) * 1.8));
    g.cmdAttackMove(a.map(u => u.id), CX + 6, CZ);
    g.cmdAttackMove(b.map(u => u.id), CX - 6, CZ);
    for (let i = 0; i < 90 * 30 && a.some(u => !u.dead) && b.some(u => !u.dead); i++) g.update(DT);
    return { aAlive: a.filter(u => !u.dead).length, bAlive: b.filter(u => !u.dead).length };
  };
  const kc = unitDuel(2, 'knight', 4, 'catapult', 4);
  ok(kc.aAlive >= 2 && kc.bAlive === 0, `4 knights wreck 4 catapults (${kc.aAlive}/4 knights left, ${kc.bAlive}/4 catapults)`);
  const sc = unitDuel(2, 'spearman', 20, 'catapult', 2);
  ok(sc.aAlive >= 10 && sc.bAlive === 0, `20 spearmen beat 2 catapults (${sc.aAlive}/20 spearmen left, ${sc.bAlive}/2 catapults)`);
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
  // 6b) AI protects its age-up stone (reaches Age 2 without stalling) and builds 300-stone towers once stone floats
  const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'normal', startRes: 'normal', startAge: 1, sandbox: false, seed: 7 });
  g.quests = { list: [], update() {}, serialize() { return null; }, load() {} };
  const ai = g.ais[0];
  let age2At = null;
  g.events.on('ageUp', ({ owner, age }) => { if (owner === 1 && age === 2 && age2At == null) age2At = g.time / 60; });
  for (let i = 0; i < 16 * 60 * 30 && !g.over && age2At == null; i++) g.update(DT);
  const vills = g.unitsOf(1).filter(u => u.type === 'villager').length;
  ok(age2At != null && age2At <= 15.5 && vills >= 25, `normal AI reaches Age 2 without starving economy (Age 2 at ${age2At != null ? age2At.toFixed(1) + 'm' : 'never'}, ${vills} villagers)`);
  // Once in Age 2 with floating stone (above next age-up and shopping list), AI builds a 300-stone tower sensibly
  g.players[1].res.stone += 3500; g.players[1].res.wood += 1000;
  for (let i = 0; i < 120 * 30 && !g.over; i++) g.update(DT);
  const towers = g.buildingsOf(1).filter(b => b.type === 'tower').length;
  ok(towers >= 1, `normal AI builds 300-stone tower(s) from floating stone (${towers} built)`);
  ok(!Object.keys(ai.errors).length, 'AI economy test without errors ' + JSON.stringify(ai.errors));
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
