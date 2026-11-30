// Game speed (owner 2026-11-30): cfg.ecoSpeed scales gathering and production for every player, the AI included;
// normal (1) is the old speed. node test/eco-speed-test.mjs
import { Game, ECO_SPEEDS } from '../src/sim/game.js';
import { AIController } from '../src/sim/ai.js';
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };
const step = (g, s) => { for (let i = 0; i < Math.round(s * 30); i++) g.update(1 / 30); };
const mk = (eco, extra = {}) => { const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'normal', startAge: 0, sandbox: false, seed: 21, ecoSpeed: eco, ...extra }); return g; };

ok(ECO_SPEEDS.join(',') === '0.5,0.75,1,1.5,2', 'five speeds, normal in the middle');
// 1) settings are sanitised: unknown -> normal, the tutorial always normal
ok(mk(3).cfg.ecoSpeed === 1 && mk(undefined).cfg.ecoSpeed === 1 && mk(2).cfg.ecoSpeed === 2, 'unknown speeds fall back to normal');

// 2) gathering: every player (both sides) collects about eco x as much in the same time
const gathered = (eco) => {
  const g = mk(eco); g.ais.length = 0;
  for (const pid of [0, 1]) {
    const tc = g.buildings.find(b => b.owner === pid && b.type === 'towncenter');
    const vs = g.units.filter(u => u.owner === pid && u.type === 'villager' && !u.dead);
    const wood = [...g.entities.values()].filter(e => e.kind === 'resource' && e.type === 'tree' && !e.dead).sort((a, b) => Math.hypot(a.x - tc.x, a.z - tc.z) - Math.hypot(b.x - tc.x, b.z - tc.z))[0];
    if (wood) g.cmdGather(vs.map(v => v.id), wood.id);
  }
  step(g, 120);
  return [0, 1].map(pid => Math.round(g.players[pid].stats.gathered.wood));
};
const n1 = gathered(1), n2 = gathered(2), nh = gathered(0.5);
console.log('    wood after 120 s  normal', n1, ' very fast', n2, ' very slow', nh);
for (const pid of [0, 1]) {
  ok(n1[pid] > 20, 'player ' + pid + ' gathers wood at normal speed');
  ok(n2[pid] > n1[pid] * 1.5, 'player ' + pid + ' gathers clearly more at very fast');
  ok(nh[pid] < n1[pid] * 0.75, 'player ' + pid + ' gathers clearly less at very slow');
}

// 3) production: a villager trains in about half the time at 2x
const trainT = (eco) => {
  const g = mk(eco); g.ais.length = 0; const p = g.players[0]; p.res.food = 1000;
  const tc = g.buildings.find(b => b.owner === 0 && b.type === 'towncenter');
  const n0 = g.units.filter(u => u.owner === 0 && !u.dead).length;
  g.train(tc.id, 'villager');
  let t = 0; while (t < 200 && g.units.filter(u => u.owner === 0 && !u.dead).length === n0) { g.update(1 / 30); t += 1 / 30; }
  return t;
};
const t1 = trainT(1), t2 = trainT(2), th = trainT(0.5);
console.log('    villager train time  normal', t1.toFixed(1), ' very fast', t2.toFixed(1), ' very slow', th.toFixed(1));
ok(Math.abs(t2 * 2 - t1) < 1 && Math.abs(th - t1 * 2) < 1.5, 'training time scales with the speed');

// 4) the AI plays with the same speed (it is a player like the human)
{
  const g1 = mk(1), g2 = mk(2);
  step(g1, 480); step(g2, 480);
  const pop = (g) => g.units.filter(u => u.owner === 1 && !u.dead).length;
  console.log('    AI units after 8 min  normal', pop(g1), ' very fast', pop(g2));
  ok(pop(g2) > pop(g1), 'the AI grows faster at very fast speed');
  const a1 = g1.ais[0].d, a2 = g2.ais[0].d;
  ok(Math.abs(a2.raidFrom * 2 - a1.raidFrom) < 1e-6 && Math.abs(a2.pushFrom * 2 - a1.pushFrom) < 1e-6 && Math.abs(a2.wallFrom * 2 - a1.wallFrom) < 1e-6, 'AI raidFrom / pushFrom / wallFrom scale with 1/eco');
}
if (fails.length) { console.log('\nECO SPEED FAIL: ' + fails.length); process.exit(1); }
console.log('\nECO SPEED OK');
