// Attack-order follow-up on visible enemy buildings / units (item f0fdc9d5): node test/attack-next-building-test.mjs
// After an explicitly attacked target dies, attacking soldiers go on to the nearest visible enemy unit/building
// within their sight (unitLos), and stop once nothing is in sight. Hold-stance units and villagers keep their
// current behaviour; shift-queued orders still run first.
import { Game, unitLos } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) { fails.push(m); console.log('FAIL', m); } else console.log('ok  ', m); };
const mk = (age = 1) => {
  const g = new Game({ mapSize: 256, enemies: 1, difficulty: 'easy', startRes: 'normal', startAge: age, sandbox: false, seed: 11 });
  g.ais.length = 0;
  for (const d of g.deer.filter(e => e.live)) g._kill(d, null);
  return g;
};
const step = (g, s) => { for (let i = 0; i < Math.round(s * 30); i++) g.update(1 / 30); };
const unit = (g, type, x, z, owner = 0) => { const f = g._freeNear(x, z, owner); return g._addUnit(type, owner, f.x, f.z); };

// 1) Core reproduction: swordsmen + archers attack a barracks; two enemy houses sit 3 tiles away (inside unitLos
//    sight, outside weapon range and outside the small idle _uLos of 6/7); a far house sits outside sight.
{
  const g = mk(1);
  const b1 = g._addBuilding('barracks', 1, 88, 70, true); b1.hp = 80;    // 7x7: x 88..95, z 70..77
  const b2 = g._addBuilding('house', 1, 98, 71, true); b2.hp = 60;       // 4x4: 3 tiles east of b1
  const b3 = g._addBuilding('house', 1, 89, 80, true); b3.hp = 60;       // 4x4: 3 tiles south of b1
  const bFar = g._addBuilding('house', 1, 130, 71, true); bFar.hp = 60;  // >30 tiles east: outside sight
  const sw = [0, 1, 2, 3].map(i => unit(g, 'swordsman', 86, 71 + i));
  const ar = [0, 1, 2, 3].map(i => unit(g, 'archer', 82, 71 + i));
  const us = sw.concat(ar);
  g.cmdAttack(us.map(u => u.id), b1.id);

  let t = 0;
  while (!b1.dead && t++ < 30 * 30) g.update(1 / 30);
  g._updateFog();
  ok(b1.dead, 'first building destroyed');
  ok(g.isEntityVisible(b2) && g.isEntityVisible(b3) && !g.isEntityVisible(bFar), 'b2 and b3 are visible in sight, bFar is not');
  ok(us.every(u => g._edge(u, b2) <= unitLos(u.type, g.players[0]) && g._edge(u, b3) <= unitLos(u.type, g.players[0])), 'b2 and b3 are within unitLos of every soldier');

  let swEngaged = false, arEngaged = false;
  for (let i = 0; i < 35 * 30; i++) {
    g.update(1 / 30);
    if (sw.some(u => u.order && u.order.type === 'attack' && (u.order.targetId === b2.id || u.order.targetId === b3.id))) swEngaged = true;
    if (ar.some(u => u.order && u.order.type === 'attack' && (u.order.targetId === b2.id || u.order.targetId === b3.id))) arEngaged = true;
  }
  ok(swEngaged && arEngaged, `both swordsmen (${swEngaged}) and archers (${arEngaged}) engage the next visible buildings`);
  ok(b2.dead && b3.dead, `visible buildings b2 (dead=${b2.dead}, hp=${b2.hp}) and b3 (dead=${b3.dead}, hp=${b3.hp}) are destroyed`);
  ok(!bFar.dead && bFar.hp === 60, 'far building outside sight is untouched');
  ok(us.every(u => !u.order && u.state === 'idle'), 'soldiers stop once nothing is left in sight');
}

// 2) Enemy unit in sight is engaged after the building dies
{
  const g = mk(1);
  const b1 = g._addBuilding('house', 1, 88, 70, true); b1.hp = 30;
  const foe = unit(g, 'spearman', 99, 72, 1); foe.hp = 20; foe.stance = 'hold';
  const sw = unit(g, 'swordsman', 86, 72);
  g.cmdAttack([sw.id], b1.id);
  step(g, 20);
  ok(b1.dead && foe.dead && !sw.order, 'soldier kills building then visible enemy unit, then stops');
}

// 3) Hold-stance soldiers keep their current behaviour (do not chase out-of-range buildings after target dies)
{
  const g = mk(1);
  const b1 = g._addBuilding('barracks', 1, 88, 70, true); b1.hp = 40;
  const b2 = g._addBuilding('house', 1, 98, 71, true); b2.hp = 60;
  const sw = unit(g, 'swordsman', 86, 72);
  const ar = unit(g, 'archer', 82, 72);
  g.cmdStance([sw.id, ar.id], 'hold');
  g.cmdAttack([sw.id, ar.id], b1.id);
  step(g, 25);
  ok(b1.dead && !b2.dead && b2.hp === 60 && !sw.order && !ar.order, 'hold-stance soldiers destroy ordered building and do not chase b2');
}

// 4) Defensive-stance soldiers given an explicit attack order also continue to visible buildings, then stop there
{
  const g = mk(1);
  const b1 = g._addBuilding('barracks', 1, 88, 70, true); b1.hp = 40;
  const b2 = g._addBuilding('house', 1, 98, 71, true); b2.hp = 40;
  const sw = unit(g, 'swordsman', 86, 72);
  g.cmdStance([sw.id], 'defensive');
  g.cmdAttack([sw.id], b1.id);
  step(g, 25);
  ok(b1.dead && b2.dead && !sw.order && Math.hypot(sw.x - b2.x, sw.z - b2.z) < 5, 'defensive soldier destroys b2 in sight and stops there');
}

// 5) Villagers are unaffected
{
  const g = mk(1);
  const b1 = g._addBuilding('house', 1, 88, 70, true); b1.hp = 10;
  const b2 = g._addBuilding('house', 1, 93, 70, true); b2.hp = 40;
  const v = unit(g, 'villager', 87, 72);
  g.cmdAttack([v.id], b1.id);
  step(g, 20);
  ok(b1.dead && !b2.dead && b2.hp === 40 && !v.order, 'villager does not auto-attack the next building');
}

// 6) Shift-queued order after cmdAttack still runs instead of chaining
{
  const g = mk(1);
  const b1 = g._addBuilding('house', 1, 88, 70, true); b1.hp = 20;
  const b2 = g._addBuilding('house', 1, 94, 70, true); b2.hp = 40;
  const sw = unit(g, 'swordsman', 87, 72);
  g.cmdAttack([sw.id], b1.id);
  g.cmdMove([sw.id], 72, 72, true);
  step(g, 20);
  ok(b1.dead && !b2.dead && Math.hypot(sw.x - 72, sw.z - 72) < 3 && !sw.order, 'shift-queued move runs after b1 dies instead of chaining to b2');
}

// 7) Ram chains onto next visible building and ignores enemy units
{
  const g = mk(2);
  const b1 = g._addBuilding('barracks', 1, 88, 70, true); b1.hp = 40;
  const b2 = g._addBuilding('house', 1, 98, 71, true); b2.hp = 40;
  const foe = unit(g, 'spearman', 96, 72, 1); foe.stance = 'hold';
  const r = unit(g, 'ram', 86, 72);
  g.cmdAttack([r.id], b1.id);
  step(g, 35);
  ok(b1.dead && b2.dead && !foe.dead, 'ram continues to next visible building and ignores enemy units');
}

// 8) Save / load mid-chain continues identically
{
  const g = mk(1);
  const b1 = g._addBuilding('barracks', 1, 88, 70, true); b1.hp = 40;
  const b2 = g._addBuilding('house', 1, 98, 71, true); b2.hp = 50;
  const b3 = g._addBuilding('house', 1, 89, 80, true); b3.hp = 50;
  const us = [unit(g, 'swordsman', 86, 72), unit(g, 'archer', 82, 72)];
  g.cmdAttack(us.map(u => u.id), b1.id);
  let t = 0; while (!b1.dead && t++ < 30 * 30) g.update(1 / 30);
  step(g, 1);
  const g2 = Game.deserialize(JSON.parse(JSON.stringify(g.serialize()))); g2.ais.length = 0;
  step(g, 30); step(g2, 30);
  ok(b2.dead && b3.dead && g.hash() === g2.hash(), `save/load mid-chain stays identical (hash ${g.hash()} / ${g2.hash()})`);
}

// 9) An unreachable building marked out of reach (nh) is skipped so a reachable visible building is attacked instead
{
  const g = mk(1);
  const b1 = g._addBuilding('house', 1, 88, 70, true); b1.hp = 20;
  const bBad = g._addBuilding('house', 1, 94, 70, true); bBad.hp = 40; bBad.nh0 = 1e9;
  const bGood = g._addBuilding('house', 1, 100, 70, true); bGood.hp = 40;
  const sw = unit(g, 'swordsman', 86, 72);
  g.cmdAttack([sw.id], b1.id);
  step(g, 25);
  ok(b1.dead && !bBad.dead && bBad.hp === 40 && bGood.dead, 'chained attack skips nh-marked building and destroys next reachable visible building');
}

// 10) Idle defensive soldier (no explicit attack order) still keeps its normal idle scan and DEF_LEASH behaviour
{
  const g = mk(1);
  const bFarInSight = g._addBuilding('house', 1, 98, 70, true); bFarInSight.hp = 40;
  const sw = unit(g, 'swordsman', 86, 72);
  g.cmdStance([sw.id], 'defensive');
  step(g, 15);
  ok(!bFarInSight.dead && bFarInSight.hp === 40 && !sw.order, 'idle defensive soldier does not charge a building 10+ tiles away');
}

if (fails.length) { console.log('FAILED:', fails.length); process.exit(1); } else console.log('ALL OK');
