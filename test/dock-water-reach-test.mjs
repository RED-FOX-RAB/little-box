// Dock water availability matches actual reachable dock placement: node test/dock-water-reach-test.mjs
import { Game, MAP_TYPES } from '../src/sim/game.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); };

// Brute-force reference: can `owner` place a dock on any tile reachable on land from their start?
function bruteReachableDock(g, owner) {
  if (g.buildings.some(b => !b.dead && b.owner === owner && b.type === 'dock')) return true;
  const m = g.map, N = m.size, T = m.tiles, sz = 7;
  const p = g.players[owner];
  if (!p || p.spectator) return false;
  const reach = new Uint8Array(N * N);
  const q = new Int32Array(N * N);
  let qh = 0, qt = 0;
  const sx = Math.max(1, Math.min(N - 2, p.startX | 0));
  const sz0 = Math.max(1, Math.min(N - 2, p.startZ | 0));
  reach[sz0 * N + sx] = 1; q[qt++] = sz0 * N + sx;
  while (qh < qt) {
    const c = q[qh++], cx = c % N, cz = (c / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 1 || nz < 1 || nx >= N - 1 || nz >= N - 1) continue;
      const k = nz * N + nx;
      if (reach[k]) continue;
      const t = T[k];
      if (t === 4 || t === 5) continue;
      reach[k] = 1; q[qt++] = k;
    }
  }
  for (let tz = 1; tz <= N - 1 - sz; tz++) for (let tx = 1; tx <= N - 1 - sz; tx++) {
    if (!g.canPlace('dock', tx, tz, owner)) continue;
    for (let j = -1; j <= sz; j++) for (let i = -1; i <= sz; i++) {
      const x = tx + i, z = tz + j;
      if (x < 1 || z < 1 || x >= N - 1 || z >= N - 1) continue;
      const k = z * N + x;
      if (reach[k] && T[k] !== 3 && T[k] !== 4) return true;
    }
  }
  return false;
}

// 1) Known false positive: plains 96 seed 777 & seed 12 (tiny tree-covered edge puddle, 0 valid dock spots)
for (const seed of [777, 12]) {
  const g = new Game({ mapSize: 96, mapType: 'plains', enemies: 1, seed, fog: 'explored' });
  ok(bruteReachableDock(g, 0) === false, `plains 96 seed ${seed}: no valid dock spot exists`);
  ok(g.hasDockWater(0) === false, `plains 96 seed ${seed}: hasDockWater(0) returns false`);
}

// 2) Known false negatives (step-2 missed odd-aligned coast): highlands 192 seed 17 & plains 128 seed 14
for (const [mt, size, seed] of [['highlands', 192, 17], ['plains', 128, 14]]) {
  const g = new Game({ mapSize: size, mapType: mt, enemies: 1, seed, fog: 'explored' });
  ok(bruteReachableDock(g, 0) === true, `${mt} ${size} seed ${seed}: a reachable dock spot exists`);
  ok(g.hasDockWater(0) === true, `${mt} ${size} seed ${seed}: hasDockWater(0) returns true`);
}

// 3) Pond walled off from player 0 by mountains (reachable only by player 1)
{
  const g = new Game({ mapSize: 96, mapType: 'plains', enemies: 1, seed: 5, sandbox: true });
  const N = g.map.size, T = g.map.tiles, B = g.map.blocked;
  T.fill(0);
  for (let i = 0; i < N * N; i++) {
    if (!g._bAt[i]) { B[i] = 0; g.resAt[i] = 0; }
  }
  // Carve a pond near player 1 (around 72, 72) and divide the map with a mountain wall at x = 48
  for (let z = 0; z < N; z++) T[z * N + 48] = 5;
  for (let z = 62; z <= 70; z++) for (let x = 58; x <= 68; x++) T[z * N + x] = 4;
  delete g._hasDockWater;
  delete g._navSailM;
  ok(g.hasDockWater(0) === false, 'isolated pond behind mountains: hasDockWater(0) is false');
  ok(g.hasDockWater(1) === true, 'isolated pond on player 1 side: hasDockWater(1) is true');
  // Player 0 can age up without dock
  const p0 = g.players[0];
  p0.res = { food: 5000, wood: 5000, stone: 5000, gold: 5000 };
  g.time = 300;
  const tc = g.buildingsOf(0).find(b => b.type === 'towncenter');
  for (const [type, dx, dz] of [['barracks', 12, 0], ['storage', 12, 10], ['lumbercamp', 12, -10]]) {
    g._addBuilding(type, 0, (tc.x | 0) + dx, (tc.z | 0) + dz, true);
  }
  ok(g.canAgeUp(0).ok === true, 'player 0 without reachable water can age up without dock');
}

// 4) Broad sweep across all map types and sizes: hasDockWater(owner) matches brute-force reachability 100%
{
  let bad = 0, checked = 0;
  for (const mt of MAP_TYPES) {
    for (const size of [96, 128, 192]) {
      for (const seed of [1, 7, 17, 42]) {
        const g = new Game({ mapSize: size, mapType: mt, enemies: 1, seed, fog: 'explored' });
        for (const pid of [0, 1]) {
          checked++;
          const want = bruteReachableDock(g, pid);
          const got = g.hasDockWater(pid);
          if (got !== want) { bad++; console.log(`  mismatch ${mt} ${size} seed=${seed} pid=${pid}: got=${got} want=${want}`); }
        }
      }
    }
  }
  ok(bad === 0, `exact match on all ${checked} map/player checks (mismatches: ${bad})`);
}

// 5) Determinism across peers with different `me`
{
  const a = new Game({ mapSize: 128, mapType: 'highlands', mp: true, me: 0, seed: 17, players: [{ kind: 'human', team: 1 }, { kind: 'human', team: 2 }] });
  const b = new Game({ mapSize: 128, mapType: 'highlands', mp: true, me: 1, seed: 17, players: [{ kind: 'human', team: 1 }, { kind: 'human', team: 2 }] });
  ok(a.hasDockWater(0) === b.hasDockWater(0) && a.hasDockWater(1) === b.hasDockWater(1) && a.hash() === b.hash(), 'deterministic and identical across peers');
}

// 6) Perf: wSum + sail bbox cached once per map across _blkV bumps, and canAgeUp does not trigger hasDockWater
{
  const g = new Game({ mapSize: 128, mapType: 'islands', enemies: 1, seed: 7, fog: 'explored' });
  g.canAgeUp(0);
  ok(!g._dockWaterStatic && !g._hasDockWater, 'canAgeUp does not compute hasDockWater');
  ok(g.hasDockWater(0) === true, 'islands has dock water');
  const st0 = g._dockWaterStatic;
  const wSum0 = st0 && st0.wSum;
  ok(!!wSum0 && !('oSum' in st0), 'static cache keeps wSum only (no oSum)');
  g._blkV = (g._blkV || 0) + 1;
  ok(g.hasDockWater(0) === true, 'hasDockWater still true after _blkV bump');
  ok(g._dockWaterStatic === st0 && g._dockWaterStatic.wSum === wSum0, 'wSum reused without reallocation after _blkV bump');
}

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL OK');
process.exit(fails.length ? 1 : 0);
