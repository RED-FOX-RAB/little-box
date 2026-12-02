// Trained land units spawn on the building side facing its rally point (deterministic).
// Run: node test/rally-spawn-test.mjs
import { Game } from '../src/sim/game.js';

let failed = 0;
const ok = (c, m) => { if (c) console.log('  ok   ' + m); else { failed++; console.log('  FAIL ' + m); } };

const mk = () => {
  const g = new Game({ mapSize: 192, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: 0, sandbox: false, seed: 29 });
  g.ais.length = 0;
  return g;
};

const spawnOne = (g, tc) => {
  let trained = null;
  const fn = (p) => { if (p && p.building === tc && !trained) trained = { x: p.e.x, z: p.e.z }; };
  g.events.on('trained', fn);
  g.train(tc.id, 'villager');
  for (let i = 0; i < 900 && !trained; i++) g.update(1 / 30);
  if (g.events.off) g.events.off('trained', fn);
  return trained;
};

// 1) Rally north (-z), east (+x), west (-x), south (+z) -> spawns on that side of TC
{
  const g = mk(), tc = g.buildingsOf(0).find(b => b.type === 'towncenter');
  g.players[0].res.food = 2000;

  g.setRally(tc.id, tc.x, tc.z - 14);
  const uN = spawnOne(g, tc);
  ok(!!uN && uN.z < tc.z - tc.size / 2 + 0.1, 'rally north (-z) spawns on north side of TC (u.z=' + (uN && uN.z.toFixed(1)) + ', tc.z=' + tc.z + ')');

  g.setRally(tc.id, tc.x + 14, tc.z);
  const uE = spawnOne(g, tc);
  ok(!!uE && uE.x > tc.x + tc.size / 2 - 0.1, 'rally east (+x) spawns on east side of TC (u.x=' + (uE && uE.x.toFixed(1)) + ', tc.x=' + tc.x + ')');

  g.setRally(tc.id, tc.x - 14, tc.z);
  const uW = spawnOne(g, tc);
  ok(!!uW && uW.x < tc.x - tc.size / 2 + 0.1, 'rally west (-x) spawns on west side of TC (u.x=' + (uW && uW.x.toFixed(1)) + ', tc.x=' + tc.x + ')');

  g.setRally(tc.id, tc.x, tc.z + 14);
  const uS = spawnOne(g, tc);
  ok(!!uS && uS.z > tc.z + tc.size / 2 - 0.1, 'rally south (+z) spawns on south side of TC (u.z=' + (uS && uS.z.toFixed(1)) + ', tc.z=' + tc.z + ')');
}

// 2) Deterministic across two peers
{
  const a = mk(), b = mk();
  const tcA = a.buildingsOf(0).find(x => x.type === 'towncenter'), tcB = b.buildingsOf(0).find(x => x.type === 'towncenter');
  a.setRally(tcA.id, tcA.x - 12, tcA.z - 10); b.setRally(tcB.id, tcB.x - 12, tcB.z - 10);
  a.train(tcA.id, 'villager'); b.train(tcB.id, 'villager');
  for (let i = 0; i < 700; i++) { a.update(1 / 30); b.update(1 / 30); }
  ok(a.hash() === b.hash(), 'two peers stay bit-identical after rally-directed spawn (' + a.hash() + ')');
}

console.log(failed ? failed + ' FAILED' : 'ALL OK');
process.exit(failed ? 1 : 0);
