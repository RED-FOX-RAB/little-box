// AI FFA war-target selection test: node test/ai-ffa-test.mjs
import { Game } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// 1) In a 4-player FFA game (teams 1,2,3,4), AI picks among ALL enemies (nearest / weakest mix), not only player 0
{
  const g = new Game({
    mapSize: 192, mapType: 'plains', seed: 31, difficulty: 'normal',
    players: [
      { kind: 'human', team: 1, name: 'Human' },
      { kind: 'ai', team: 2, difficulty: 'normal' },
      { kind: 'ai', team: 3, difficulty: 'normal' },
      { kind: 'ai', team: 4, difficulty: 'normal' },
    ],
  });
  ok(g.ais.length === 3, '3 AIs created in 4-player FFA');
  ok(g.isEnemy(1, 2) && g.isEnemy(2, 3) && g.isEnemy(1, 3), 'all AIs are mutual enemies in FFA');

  // Feed AI 1 memory of ALL 3 other players' TCs, making player 0 heavily fortified (castles/towers/army)
  // while AI 2 is slightly farther or equal distance but undefended (weakest)
  const ai1 = g.ais.find(a => a.pid === 1);
  const p0 = g.players[0], p1 = g.players[1], p2 = g.players[2], p3 = g.players[3];
  ai1._homeX = p1.startX; ai1._homeZ = p1.startZ;
  const tc0 = g.buildingsOf(0).find(b => b.type === 'towncenter');
  const tc2 = g.buildingsOf(2).find(b => b.type === 'towncenter');
  const tc3 = g.buildingsOf(3).find(b => b.type === 'towncenter');
  // Place all three TCs at similar distances in memory, but fortify player 0 heavily
  ai1.mem.clear();
  ai1.mem.set(tc0.id, { id: tc0.id, kind: 'building', type: 'towncenter', owner: 0, x: p1.startX + 40, z: p1.startZ, t: 100, st: 1, hp: 2400, maxHp: 2400 });
  for (let k = 0; k < 6; k++) {
    ai1.mem.set(9000 + k, { id: 9000 + k, kind: 'building', type: 'tower', owner: 0, x: p1.startX + 38, z: p1.startZ + k, t: 100, st: 1, hp: 900, maxHp: 900 });
  }
  for (let k = 0; k < 15; k++) {
    ai1.mem.set(9100 + k, { id: 9100 + k, kind: 'unit', type: 'knight', owner: 0, cls: 'cavalry', mil: true, naval: false, x: p1.startX + 38, z: p1.startZ + k, t: 100, st: 1, hp: 130, maxHp: 130 });
  }
  // AI 2 is slightly farther (44 tiles vs 40) but completely undefended (weakest!)
  ai1.mem.set(tc2.id, { id: tc2.id, kind: 'building', type: 'towncenter', owner: 2, x: p1.startX, z: p1.startZ + 44, t: 100, st: 1, hp: 2400, maxHp: 2400 });
  // AI 3 is far away (90 tiles)
  ai1.mem.set(tc3.id, { id: tc3.id, kind: 'building', type: 'towncenter', owner: 3, x: p1.startX - 90, z: p1.startZ, t: 100, st: 1, hp: 2400, maxHp: 2400 });
  g.time = 120;

  const eb = ai1.enemyBase();
  ok(eb && eb.tc && eb.tc.owner === 2, 'AI picks weaker AI 2 over heavily fortified slightly-closer human (got owner ' + (eb && eb.tc && eb.tc.owner) + ')');

  // _pushTarget also commits to war target (owner 2) rather than human's towers
  const pt = ai1._pushTarget({ x: p1.startX, z: p1.startZ });
  ok(pt && pt.owner === 2, 'AI _pushTarget targets chosen war target owner 2 (got owner ' + (pt && pt.owner) + ')');
}

// 2) Equidistant symmetric enemies: not all 3 AIs pick player 0
{
  const g = new Game({
    mapSize: 192, mapType: 'plains', seed: 47, difficulty: 'normal',
    players: [
      { kind: 'human', team: 1, name: 'Human' },
      { kind: 'ai', team: 2, difficulty: 'normal' },
      { kind: 'ai', team: 3, difficulty: 'normal' },
      { kind: 'ai', team: 4, difficulty: 'normal' },
    ],
  });
  g.time = 120;
  const targets = new Set();
  for (const ai of g.ais) {
    const me = g.players[ai.pid];
    ai._homeX = me.startX; ai._homeZ = me.startZ;
    ai.mem.clear();
    // All other 3 players equidistant at 50 tiles with identical strength
    for (const p of g.players) {
      if (p.id === ai.pid) continue;
      const tc = g.buildingsOf(p.id).find(b => b.type === 'towncenter');
      ai.mem.set(tc.id, { id: tc.id, kind: 'building', type: 'towncenter', owner: p.id, x: me.startX + 50, z: me.startZ, t: 100, st: 1, hp: 2400, maxHp: 2400 });
    }
    const eb = ai.enemyBase();
    if (eb && eb.tc) targets.add(eb.tc.owner);
  }
  ok(targets.size >= 2 && [...targets].some(id => id !== 0), 'equidistant FFA AIs distribute targets across rivals (targets: ' + [...targets].join(',') + ')');
}

// 3) Determinism of FFA game across two identical runs
{
  const run = () => {
    const g = new Game({
      mapSize: 128, mapType: 'plains', seed: 13, difficulty: 'normal',
      players: [
        { kind: 'human', team: 1, name: 'H' },
        { kind: 'ai', team: 2, difficulty: 'normal' },
        { kind: 'ai', team: 3, difficulty: 'normal' },
        { kind: 'ai', team: 4, difficulty: 'normal' },
      ],
    });
    for (let i = 0; i < 60 * 30; i++) g.update(1 / 30);
    return g.hash();
  };
  const h1 = run(), h2 = run();
  ok(h1 === h2, 'FFA 4-player game is deterministic (' + h1 + ')');
}

// 4) 2-enemy SP FFA (cfg.spFfa=true) keeps legacy corner starts (matching map preview) and AIs do not both gang up on human
{
  const ffa = new Game({
    mapSize: 320, mapType: 'river', seed: 5, difficulty: 'normal', enemies: 2, spFfa: true,
    players: [
      { kind: 'human', team: 1, name: 'Human' },
      { kind: 'ai', team: 2, difficulty: 'normal' },
      { kind: 'ai', team: 3, difficulty: 'normal' },
    ],
  });
  const preview = new Game({ mapSize: 320, mapType: 'river', seed: 5, difficulty: 'normal', enemies: 2 });
  const sameStarts = ffa.players.every((p, i) => p.startX === preview.players[i].startX && p.startZ === preview.players[i].startZ);
  ok(sameStarts, 'spFfa start spots match legacy map preview corners');
  // Seed both AIs with real TC positions (start of game) and verify both do NOT pick player 0
  ffa.time = 120;
  const picks = [];
  for (const ai of ffa.ais) {
    const me = ffa.players[ai.pid];
    ai._homeX = me.startX; ai._homeZ = me.startZ;
    ai.mem.clear();
    for (const p of ffa.players) {
      if (p.id === ai.pid) continue;
      const tc = ffa.buildingsOf(p.id).find(b => b.type === 'towncenter');
      ai.mem.set(tc.id, { id: tc.id, kind: 'building', type: 'towncenter', owner: p.id, x: tc.x, z: tc.z, t: 100, st: 1, hp: tc.hp, maxHp: tc.maxHp });
    }
    const wt = ai._warTarget();
    picks.push(wt == null ? -1 : wt);
  }
  ok(picks.every(owner => owner >= 0) && picks.some(owner => owner !== 0), '2-enemy SP FFA AIs do not both pick human player 0 (picks: ' + picks.join(',') + ')');
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
