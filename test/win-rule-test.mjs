// The victory rule (owner 2026-11-20, restored 2026-11-29): a player is out when every building that trains units is
// gone; leftover units, villagers included, do not keep them in. node test/win-rule-test.mjs
import { Game } from '../src/sim/game.js';
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };
const step = (g, s) => { for (let i = 0; i < Math.round(s * 30); i++) g.update(1 / 30); };
const mk = () => { const g = new Game({ mapSize: 256, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: 0, sandbox: false, seed: 11 }); g.ais.length = 0; return g; };

// 1) the rival loses every building but keeps its villagers: it is out and the human wins
{
  const g = mk(), p1 = g.players[1];
  for (const b of g.buildings) if (b.owner === 1 && !b.dead) g._kill(b);
  const vill = g.units.filter(u => u.owner === 1 && !u.dead && u.type === 'villager').length;
  step(g, 3);
  ok(vill > 0, 'the rival still has villagers (' + vill + ')');
  ok(p1.defeated, 'a rival with villagers but no unit-producing building is defeated');
  ok(!!g.over && g.over.won === true, 'the match ends with a win for the human');
}
// 2) the rival keeps a town center: not out
{
  const g = mk(), p1 = g.players[1];
  for (const b of g.buildings) if (b.owner === 1 && !b.dead && b.type !== 'towncenter') g._kill(b);
  for (const u of g.units) if (u.owner === 1 && !u.dead) g._kill(u);
  step(g, 3);
  ok(!p1.defeated && !g.over, 'a rival with only a town center left is still in');
}
// 3) the human loses every building but keeps villagers: the match is lost
{
  const g = mk(), p0 = g.players[0];
  for (const b of g.buildings) if (b.owner === 0 && !b.dead) g._kill(b);
  step(g, 3);
  ok(p0.defeated && !!g.over && g.over.won === false, 'the human with villagers but no building loses');
}
// 4) watching map after single-player loss still tracks remaining AI defeats without overwriting g.over
{
  const g = new Game({
    mapSize: 256, mapType: 'plains', enemies: 2, difficulty: 'easy', startAge: 0, sandbox: false, seed: 11, spFfa: true,
    players: [
      { kind: 'human', team: 1, name: 'Human' },
      { kind: 'ai', team: 2, difficulty: 'easy' },
      { kind: 'ai', team: 3, difficulty: 'easy' },
    ],
  });
  g.ais.length = 0;
  let overEvents = 0; const defs = [];
  g.events.on('gameOver', () => overEvents++);
  g.events.on('playerDefeated', (e) => defs.push(e.id));
  for (const b of [...g.buildings]) if (b.owner === 0 && !b.dead) g._kill(b);
  step(g, 3);
  ok(!!g.over && g.over.won === false && overEvents === 1, 'human loss ends match once (won=false)');
  // player clicks Watch Map (spectate=true) and AI 1 is destroyed while spectating
  g.spectate = true;
  for (const b of [...g.buildings]) if (b.owner === 1 && !b.dead) g._kill(b);
  step(g, 3);
  ok(g.players[1].defeated && defs.includes(1), 'remaining AI defeat is still tracked after game.over');
  ok(g.over.won === false && overEvents === 1, 'game.over result is not overwritten and gameOver does not re-fire');
}
if (fails.length) { console.log('\nWIN RULE FAIL: ' + fails.length); process.exit(1); }
console.log('\nWIN RULE OK');
