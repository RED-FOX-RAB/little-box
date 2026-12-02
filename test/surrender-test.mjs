// Surrender / resign (cmdSurrender): lockstep command, forged owner guard, 1v1 and 2v2 sync.
// Run: node test/surrender-test.mjs
import { Game, CMD_METHODS } from '../src/sim/game.js';
import { METHODS } from '../src/net/session.js';

let failed = 0;
const ok = (c, m) => { if (c) console.log('  ok   ' + m); else { failed++; console.log('  FAIL ' + m); } };

ok(CMD_METHODS.includes('cmdSurrender') && METHODS.includes('cmdSurrender'), 'cmdSurrender is in CMD_METHODS and session METHODS');

// 1) 1v1 single player surrender
{
  const g = new Game({ mapSize: 192, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: 0, sandbox: false, seed: 21 });
  g.ais.length = 0;
  const tc = g.buildingsOf(0).find(b => b.type === 'towncenter');
  g.train(tc.id, 'villager');
  const r = g.cmdSurrender(0);
  ok(r === true, 'cmdSurrender succeeds for active player');
  ok(g.players[0].defeated === true, 'player 0 is marked defeated');
  ok(tc.dead === true && g.buildingsOf(0).length === 0 && g.unitsOf(0).length === 0, 'surrendered player buildings and units are removed');
  ok(g.buildingsOf(1).length > 0 && g.unitsOf(1).length > 0, 'opponent buildings and units remain intact');
  ok(!!g.over && g.over.won === false && g.over.winnerTeam === g.teamOf(1), '1v1 match ends with opponent team winning');
  ok(g.reveal === true, 'map revealed for surrendered local player');
  ok(g.cmdSurrender(0) === false, 'surrendering a second time is refused');
}

// 2) 2v2 multiplayer sync + forged owner guard + armed base removed + post-surrender command rejection
{
  const cfg = {
    mapSize: 192, mapType: 'plains', startAge: 1, sandbox: false, seed: 33, mp: true,
    players: [
      { kind: 'human', name: 'A', team: 1 },
      { kind: 'human', name: 'B', team: 1 },
      { kind: 'human', name: 'C', team: 2 },
      { kind: 'human', name: 'D', team: 2 },
    ],
  };
  const a = new Game({ ...cfg, me: 0 }), b = new Game({ ...cfg, me: 2 });
  for (let i = 0; i < 60; i++) { a.update(1 / 30); b.update(1 / 30); }
  // also shelter villagers inside TC before surrender to ensure garrisoned units are cleaned up too
  a.execCommand(0, 'cmdTownBell', []); b.execCommand(0, 'cmdTownBell', []);
  for (let i = 0; i < 120; i++) { a.update(1 / 30); b.update(1 / 30); }
  const v0 = a.unitsOf(0)[0];
  // forged owner: player 0 tries to surrender player 2 -> must surrender player 0 only
  const rA = a.execCommand(0, 'cmdSurrender', [2]);
  const rB = b.execCommand(0, 'cmdSurrender', [2]);
  ok(rA === true && rB === true, 'execCommand cmdSurrender accepted on both peers');
  ok(a.players[0].defeated && !a.players[2].defeated, 'forged owner ignored (player 0 surrendered, not player 2)');
  ok(a.buildingsOf(0).length === 0 && a.unitsOf(0).length === 0 && b.buildingsOf(0).length === 0 && b.unitsOf(0).length === 0, 'all surrendered buildings and units (incl. garrisoned) removed on every peer');
  ok(a.buildingsOf(1).length > 0 && a.unitsOf(1).length > 0, 'teammate base and units remain untouched');
  ok(!a.over && !b.over, '2v2 continues while teammate still stands');
  ok(a.reveal === true && !b.reveal, 'only surrendered peer gets reveal');
  ok(a.execCommand(0, 'cmdMove', [[v0.id], v0.x + 3, v0.z]) === false && a.execCommand(0, 'placeBuilding', [0, 'house', 20, 20, [], false]) === false, 'defeated player cannot issue further commands');
  for (let i = 0; i < 60; i++) { a.update(1 / 30); b.update(1 / 30); }
  ok(a.hash() === b.hash(), 'both peers stay in sync after surrender (' + a.hash() + ')');
  // teammate B surrenders -> team 2 wins
  a.execCommand(1, 'cmdSurrender', []);
  b.execCommand(1, 'cmdSurrender', []);
  ok(a.buildingsOf(1).length === 0 && a.unitsOf(1).length === 0, 'teammate entities also removed on surrender');
  ok(!!a.over && a.over.won === false && !!b.over && b.over.won === true, 'team 2 wins once both team 1 players surrender');
  ok(a.hash() === b.hash(), 'hashes match at match end');
}

// 3) refused in sandbox & tutorial
{
  const s = new Game({ mapSize: 192, mapType: 'plains', enemies: 1, sandbox: true, seed: 7 });
  ok(s.cmdSurrender(0) === false, 'surrender refused in sandbox');
  const t = new Game({ mapSize: 192, mapType: 'plains', enemies: 1, tutorial: true, seed: 41017 });
  ok(t.cmdSurrender(0) === false, 'surrender refused in tutorial');
}

console.log(failed ? failed + ' FAILED' : 'ALL OK');
process.exit(failed ? 1 : 0);
