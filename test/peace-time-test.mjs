// Peace time option (owner approved 2026-11-29): node test/peace-time-test.mjs
import { Game, PEACE_OPTS } from '../src/sim/game.js';
import { NetSession, PEACE_TIMES } from '../src/net/session.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };
const step = (g, s, fn) => { for (let i = 0; i < s * 30; i++) { g.update(1 / 30); if (fn && fn()) return true; } return false; };

// 1) Constants & defaults
ok(PEACE_OPTS.join(',') === '0,10,20,30,45' && PEACE_TIMES.join(',') === '0,10,20,30,45', 'peace time options are Yok / 10 / 20 / 30 / 45 dk');
{
  const g = new Game({ mapSize: 128, mapType: 'plains', enemies: 1, seed: 7 });
  g.ais.length = 0;
  ok(g.cfg.peaceTime === 0 && !g.isPeace() && g.peaceRemaining() === 0, 'default peaceTime is 0 (off)');
}

// 2) Lobby settings & cfgFrom
{
  const t = { id: 'p1', connect: async () => {}, send() {}, on() {}, peers: () => [], onPeers() {}, close() {} };
  const s = new NetSession(t, { name: 'Host' });
  await s.host();
  ok(s.state.settings.peaceTime === 0, 'MP lobby defaults peaceTime to 0');
  s.setSettings({ peaceTime: 20 });
  ok(s.state.settings.peaceTime === 20, 'setSettings accepts valid peaceTime (20)');
  s.setSettings({ peaceTime: 13 });
  s.setSettings({ peaceTime: -5 });
  s.setSettings({ peaceTime: '30' });
  ok(s.state.settings.peaceTime === 20, 'setSettings ignores invalid peaceTime values');
  const cfg = NetSession.cfgFrom({ settings: { ...s.state.settings, seed: 42 }, slots: s.state.slots, seed: 42 }, 'p1');
  ok(cfg.peaceTime === 20, 'NetSession.cfgFrom propagates peaceTime');
  s.close();
}

// 3) Combat refusal, no auto-attack (units/towers/healers), no damage, wild predators still fightable, notice on end
{
  const g = new Game({ mapSize: 128, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: 2, startRes: 'high', seed: 13, peaceTime: 0.25 }); // 15s peace
  g.ais.length = 0;
  ok(g.isPeace() && Math.abs(g.peaceRemaining() - 15) < 0.01, 'peace time active at start (15 s)');

  const notices = [];
  let peaceEndedCount = 0;
  g.events.on('notify', ev => notices.push(ev.text));
  g.events.on('peaceEnded', () => peaceEndedCount++);

  const tc0 = g.buildingsOf(0).find(b => b.type === 'towncenter');
  const px = tc0.x + 12, pz = tc0.z;
  const s0 = g._addUnit('swordsman', 0, px, pz);
  const a0 = g._addUnit('archer', 0, px - 2, pz);
  const h0 = g._addUnit('healer', 0, px - 1, pz + 1);
  const s1 = g._addUnit('swordsman', 1, px + 1.2, pz);
  const b1 = g._addBuilding('barracks', 1, (px + 4) | 0, (pz - 2) | 0, true);
  // put a player 0 tower right next to enemy unit
  const tw0 = g._addBuilding('tower', 0, (px - 5) | 0, (pz - 5) | 0, true);
  const s1NearTw = g._addUnit('swordsman', 1, tw0.x + 3, tw0.z);

  const hpS0 = s0.hp, hpS1 = s1.hp, hpB1 = b1.hp, hpNear = s1NearTw.hp;

  // manual attack refused with notice
  ok(g.cmdAttack([s0.id], s1.id) === false, 'cmdAttack on enemy unit refused during peace');
  ok(g.execCommand(0, 'cmdAttack', [[a0.id], b1.id]) === false, 'execCommand cmdAttack on enemy building refused during peace');
  ok(notices.some(t => /Barış/i.test(t)), 'refused attack emits peace notice');

  // direct damage between teams blocked
  g._applyDamage(s1, 50, s0, null);
  ok(s1.hp === hpS1, 'inter-team damage blocked during peace');

  // step 6 seconds: no auto-attacks from units, towers, or healers
  step(g, 6);
  ok(g.isPeace() && g.peaceRemaining() > 8, 'still in peace after 6 s');
  ok(s0.hp === hpS0 && s1.hp === hpS1 && b1.hp === hpB1 && s1NearTw.hp === hpNear, 'no unit, tower, or healer auto-attacked enemies during peace');
  ok(g.projectiles.length === 0, 'no projectiles fired during peace');

  // wild predator CAN still be attacked during peace
  const wolf = g._addRes('wolf', (px - 3) | 0, (pz + 3) | 0, 100);
  const wolfHp = wolf.hp;
  ok(g.cmdAttack([s0.id], wolf.id) === true, 'can attack wild predator during peace');
  step(g, 3);
  ok(wolf.hp < wolfHp || !wolf.live, 'wild predator took damage during peace');

  // step past peace end (total > 15s)
  step(g, 8);
  ok(!g.isPeace() && g.peaceRemaining() === 0, 'peace ended after 15 s');
  ok(peaceEndedCount === 1, 'peaceEnded emitted exactly once');
  ok(notices.some(t => /sona erdi/i.test(t)), 'peace end notice emitted');

  // now attacks work and enemies take damage
  ok(g.cmdAttack([s0.id, a0.id], s1.id) === true, 'cmdAttack succeeds after peace ends');
  step(g, 4);
  ok(s1.hp < hpS1 || s1.dead || s1NearTw.hp < hpNear || s1NearTw.dead, 'combat and damage resume after peace ends');
}

// 4) AI builds up normally during peace without sending attacks
{
  const g = new Game({ mapSize: 128, mapType: 'plains', enemies: 1, difficulty: 'hard', startAge: 1, startRes: 'high', seed: 23, peaceTime: 10 });
  const ai = g.ais[0];
  // fast-forward AI timers to prove peace blocks raids/pushes even when timers would fire
  ai.nextRaid = 0; ai.nextPush = 0;
  // give AI soldiers right away
  const tc1 = g.buildingsOf(1).find(b => b.type === 'towncenter');
  for (let i = 0; i < 12; i++) g._addUnit('swordsman', 1, tc1.x + 6 + (i % 4), tc1.z + Math.floor(i / 4));
  const p0HpBefore = [...g.unitsOf(0), ...g.buildingsOf(0)].reduce((s, e) => s + e.hp, 0);
  const b1Before = g.buildingsOf(1).length;
  step(g, 30);
  const p0HpAfter = [...g.unitsOf(0), ...g.buildingsOf(0)].reduce((s, e) => s + e.hp, 0);
  ok(ai.stats.raids === 0 && ai.stats.pushes === 0 && ai.groups.length === 0, 'AI launched no raids or pushes during peace');
  ok(p0HpAfter === p0HpBefore, 'player 0 took zero damage during peace');
  ok(g.buildingsOf(1).length > b1Before || g.players[1].stats.gathered.wood > 0 || g.players[1].stats.gathered.food > 0, 'AI built up normally during peace');
}

// 5) Determinism & save/load keeps peaceTime
{
  const run = () => {
    const g = new Game({ mapSize: 128, mapType: 'plains', enemies: 1, difficulty: 'normal', seed: 31, peaceTime: 0.2 }); // 12s
    step(g, 6);
    return g;
  };
  const A = run(), B = run();
  ok(A.hash() === B.hash(), 'two peaceTime runs match hashes');
  const saved = JSON.stringify(A.serialize());
  const L = Game.deserialize(saved);
  ok(L.cfg.peaceTime === 0.2 && L.isPeace() && Math.abs(L.peaceRemaining() - A.peaceRemaining()) < 1e-6, 'save/load preserves peaceTime and remaining duration');
  ok(L.hash() === A.hash(), 'loaded game hash matches during peace');
  let endedA = 0, endedL = 0;
  A.events.on('peaceEnded', () => endedA++);
  L.events.on('peaceEnded', () => endedL++);
  step(A, 10); step(L, 10);
  ok(endedA === 1 && endedL === 1 && !A.isPeace() && !L.isPeace(), 'peace ends on both original and loaded save');
  ok(L.hash() === A.hash(), 'hashes still match after peace ends');
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
