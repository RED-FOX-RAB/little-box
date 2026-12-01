// Crowded fish shoals (player Nomad 2026-11-30: "more than 3 fishing boats on one shoal look stuck, you cannot tell
// whether the fish is collected"): 6 boats sent to one shoal must all end up fishing, either on that shoal (from a
// little further out) or on a less crowded one nearby.   node test/fish-crowd-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); else console.log('  ok', m); return !!c; };
const run = (g, sec) => { for (let i = 0; i < sec * 10; i++) g.update(0.1); };

let tested = 0;
for (const mapType of ['continent', 'inlandsea', 'islands']) {
  for (let seed = 3; seed < 40 && tested < 3; seed++) {
    const g = new Game({ mapSize: 192, enemies: 1, difficulty: 'easy', seed, sandbox: true, mapType });
    g.ais.length = 0;
    const shoals = g._navShoals().filter((s) => !s.dead);
    if (shoals.length < 2) continue;
    const s = shoals[0];
    // water spots around the shoal, 4-7 tiles out
    const spots = [];
    for (let k = 0; k < 64 && spots.length < 6; k++) { const a = k * 0.61, r = 4 + (k % 4), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; if (g._navWater(x | 0, z | 0)) spots.push([(x | 0) + 0.5, (z | 0) + 0.5]); }
    if (spots.length < 6) continue;
    const boats = spots.map(([x, z]) => g._addUnit('fishboat', 0, x, z));
    g._navCmdFish(boats.map((b) => b.id), s);
    const food0 = boats.reduce((a, b) => a + ((b.carry && b.carry.amount) || 0), 0);
    run(g, 18);   // (a boat is full after 25 s of fishing; there is no dock here)
    const fishing = boats.filter((b) => !b.dead && b.state === 'gather').length;
    const caught = boats.reduce((a, b) => a + ((b.carry && b.carry.amount) || 0), 0) - food0 + (g.players[0].stats ? 0 : 0);
    const onS = boats.filter((b) => b.order && b.order.targetId === s.id).length;
    ok(fishing === 6, `${mapType} seed ${seed}: all 6 boats are fishing after 18 s (${fishing}; ${onS} on the first shoal)`);
    ok(caught > 0 || boats.some((b) => b.order && b.order.phase === 'ret'), `${mapType} seed ${seed}: the boats caught fish`);
    tested++;
    break;
  }
}
ok(tested >= 2, 'found maps with fish to test on (' + tested + ')');
if (fails.length) { console.log('FAIL:\n - ' + fails.join('\n - ')); process.exit(1); }
console.log('fish-crowd: ALL OK');
