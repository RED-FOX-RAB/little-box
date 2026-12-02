// Age-up on a map without buildable water skips dock requirement: node test/no-water-ageup-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// 1) Wet map (islands) reports hasDockWater() === true
const gWet = new Game({ mapSize: 128, mapType: 'islands', enemies: 1, seed: 5, sandbox: true });
ok(gWet.hasDockWater() === true, 'islands map has buildable dock water');

// 2) Dry map (all land tiles) reports hasDockWater() === false and allows Stone -> Bronze age-up without dock
const gDry = new Game({ mapSize: 128, mapType: 'plains', enemies: 1, seed: 5, sandbox: true });
gDry.map.tiles.fill(0);
delete gDry._hasDockWater;
delete gDry._navSail;
ok(gDry.hasDockWater() === false, 'all-land map has no buildable dock water');

const p = gDry.players[0];
p.res = { food: 5000, wood: 5000, stone: 5000, gold: 5000 };
gDry.time = 300;
const tc = gDry.buildingsOf(0).find(b => b.type === 'towncenter');
for (const [type, dx, dz] of [['barracks', 12, 0], ['storage', 12, 10], ['lumbercamp', 12, -10]]) {
  const tx = (tc.x | 0) + dx, tz = (tc.z | 0) + dz;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const k = (tz + j) * gDry.map.size + tx + i; gDry.map.blocked[k] = 0; gDry.resAt[k] = 0;
  }
  const b = gDry._addBuilding(type, 0, tx, tz, true);
  ok(!!b, 'placed ' + type);
}
const chk = gDry.canAgeUp(0);
ok(chk.ok === true, 'canAgeUp succeeds on dry map without dock (' + chk.reason + ')');

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
