// Mixed army speed matching: move / attack-move / patrol cap to slowest military unit (owner 2026-12-02).
// Run: node test/army-speed-test.mjs
import { Game } from '../src/sim/game.js';
import { UNITS } from '../src/data.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };
const mk = () => {
  const g = new Game({ mapSize: 256, enemies: 1, difficulty: 'easy', startRes: 'normal', startAge: 0, sandbox: false, seed: 11 });
  g.ais.length = 0;
  for (const d of g.deer.filter(e => e.live)) g._kill(d, null);
  return g;
};
const unit = (g, type, x, z, owner = 0) => { const f = g._freeNear(x, z, owner); return g._addUnit(type, owner, f.x, f.z); };
const A = { x: 88, z: 60 }, B = { x: 88, z: 92 };

// 1) mixed cavalry + infantry move together and arrive at about the same time
let mixedCavT = 0, mixedInfT = 0;
{
  const g = mk();
  const cav = [unit(g, 'knight', A.x - 1, A.z), unit(g, 'knight', A.x + 1, A.z)];
  const inf = [unit(g, 'spearman', A.x - 1, A.z + 1), unit(g, 'spearman', A.x + 1, A.z + 1)];
  const all = [...cav, ...inf];
  g.cmdMove(all.map(u => u.id), B.x, B.z);
  ok(all.every(u => u.order && Math.abs(u.order.vmax - UNITS.spearman.speed) < 1e-6), 'mixed cav + inf sets vmax to slowest military speed (' + UNITS.spearman.speed + ')');
  let maxGap = 0;
  for (let i = 0; i < 30 * 25; i++) {
    g.update(1 / 30);
    const cz = (cav[0].z + cav[1].z) / 2, iz = (inf[0].z + inf[1].z) / 2;
    maxGap = Math.max(maxGap, Math.abs(cz - iz));
    if (!mixedCavT && cav.every(u => !u.order)) mixedCavT = g.time;
    if (!mixedInfT && inf.every(u => !u.order)) mixedInfT = g.time;
    if (mixedCavT && mixedInfT) break;
  }
  ok(mixedCavT > 0 && mixedInfT > 0, `both groups arrived (cav ${mixedCavT.toFixed(2)}s, inf ${mixedInfT.toFixed(2)}s)`);
  ok(Math.abs(mixedCavT - mixedInfT) < 1.5, `mixed army arrived together (diff ${Math.abs(mixedCavT - mixedInfT).toFixed(2)}s)`);
  ok(maxGap < 4.5, `cavalry stayed with infantry en route (max z-gap ${maxGap.toFixed(2)})`);
  ok(cav.every(u => !u.order && Math.abs(g._speed(u) - UNITS.knight.speed) < 1e-6), 'speed cap ends once order finishes');
}

// 2) cavalry alone keeps full speed and arrives noticeably faster
let soloCavT = 0;
{
  const g = mk();
  const cav = [unit(g, 'knight', A.x - 1, A.z), unit(g, 'knight', A.x + 1, A.z)];
  g.cmdMove(cav.map(u => u.id), B.x, B.z);
  ok(cav.every(u => u.order && !u.order.vmax), 'cavalry-only selection has no speed cap');
  for (let i = 0; i < 30 * 25; i++) {
    g.update(1 / 30);
    if (cav.every(u => !u.order)) { soloCavT = g.time; break; }
  }
  ok(soloCavT > 0 && soloCavT < mixedCavT - 2.0, `cavalry alone is faster (${soloCavT.toFixed(2)}s vs ${mixedCavT.toFixed(2)}s mixed)`);
}

// 3) villagers, tradecarts and healers do not slow down cavalry; with mixed military they do not lower cap below slowest military
{
  const g = mk();
  const cav = unit(g, 'knight', A.x, A.z);
  const vil = unit(g, 'villager', A.x + 1, A.z);
  const hlr = unit(g, 'healer', A.x - 1, A.z);
  const crt = unit(g, 'tradecart', A.x, A.z + 1);
  g.cmdMove([cav.id, vil.id, hlr.id, crt.id], B.x, B.z);
  ok(!cav.order.vmax && !vil.order.vmax && !hlr.order.vmax, 'civil/support units alone with cavalry do not cap army speed');

  const sp = unit(g, 'spearman', A.x + 2, A.z);
  g.cmdMove([cav.id, sp.id, vil.id, hlr.id], B.x, B.z);
  ok(Math.abs(cav.order.vmax - UNITS.spearman.speed) < 1e-6 && Math.abs(hlr.order.vmax - UNITS.spearman.speed) < 1e-6,
    'mixed military + villager/healer caps at slowest military speed (spearman), not villager/healer');
}

// 4) attack-move & patrol apply the cap, and a new solo move order clears it; save/load keeps vmax
{
  const g = mk();
  const cav = unit(g, 'lightcav', A.x - 1, A.z);
  const cat = unit(g, 'catapult', A.x + 1, A.z);
  g.cmdAttackMove([cav.id, cat.id], B.x, B.z);
  ok(Math.abs(cav.order.vmax - UNITS.catapult.speed) < 1e-6 && cav.order.am === 1, 'attack-move caps mixed cav+siege to siege speed');
  const g2 = Game.deserialize(g.serializeText());
  const cav2 = g2.getEntity(cav.id);
  ok(cav2.order && Math.abs(cav2.order.vmax - UNITS.catapult.speed) < 1e-6, 'vmax survives save/load');
  g.cmdPatrol([cav.id, cat.id], B.x, B.z);
  ok(Math.abs(cav.order.vmax - UNITS.catapult.speed) < 1e-6 && cav.order.pat === 1, 'patrol caps mixed cav+siege to siege speed');
  g.cmdMove([cav.id], B.x, B.z);
  ok(!cav.order.vmax && Math.abs(g._speed(cav) - UNITS.lightcav.speed) < 1e-6, 'new solo order restores full cavalry speed');
}

if (fails.length) {
  console.error('\nFAIL:', fails);
  process.exit(1);
}
console.log('\nARMY SPEED TEST OK');
