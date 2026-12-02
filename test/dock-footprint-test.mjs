// Dock footprint, placement overlap and tower-in-dock regression test: node test/dock-footprint-test.mjs
import { Game } from '../src/sim/game.js';
import { BUILDINGS } from '../src/data.js';

const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); else console.log('  ok', m); return !!c; };

// 1) Dock footprint size matches its ~3x drawn model (not tiny 3x3)
ok(BUILDINGS.dock.size >= 7, 'dock footprint size >= 7 (got ' + BUILDINGS.dock.size + ')');

// Find a shore spot on a map where open land borders the dock (so a tower could be placed beside a 3x3 dock)
let g = null, spot = null;
for (let seed = 1; seed < 80 && !spot; seed++) {
  const t = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed, sandbox: true });
  t.ais.length = 0;
  const N = t.map.size, T = t.map.tiles;
  for (let tz = 10; tz < N - 14 && !spot; tz += 2) for (let tx = 10; tx < N - 14 && !spot; tx += 2) {
    if (!t.canPlace('dock', tx, tz, 0)) continue;
    // require a shallow water tile inside the dock and open flat land within 5 tiles of its center
    const sz = BUILDINGS.dock.size;
    let hasShallow = false;
    for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) if (T[(tz + j) * N + tx + i] === 3) hasShallow = true;
    if (!hasShallow) continue;
    let openLand = 0;
    const cx = tx + sz / 2, cz = tz + sz / 2;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
      const k = ((cz + j) | 0) * N + ((cx + i) | 0);
      if (T[k] < 3 && t.map.blocked[k] === 0 && !t.resAt[k]) openLand++;
    }
    if (openLand > 40) { g = t; spot = [tx, tz]; }
  }
}
if (!ok(g && spot, 'found open shore dock spot')) { console.log('FAIL', fails); process.exit(1); }

const P = g.players[0];
P.age = 1;
P.res = { food: 5000, wood: 5000, stone: 5000, gold: 5000 };
const dockId = g.placeBuilding(0, 'dock', spot[0], spot[1], []);
ok(dockId != null, 'dock placed');
const dock = g.getEntity(dockId);
g._complete(dock);
const N = g.map.size;

// 2) No tower can be placed overlapping ANY tile of the dock (land OR shallow water)
let towerOverlap = false;
const ts = BUILDINGS.tower.size;
for (let tz = dock.tz - ts + 1; tz < dock.tz + dock.size; tz++) {
  for (let tx = dock.tx - ts + 1; tx < dock.tx + dock.size; tx++) {
    if (g.canPlace('tower', tx, tz, 0)) { towerOverlap = true; break; }
  }
  if (towerOverlap) break;
}
ok(!towerOverlap, 'no tower can be placed overlapping any dock tile (land or shallow water)');

// 3) No tower can be placed inside the visual area around the dock center (tower center within 4.5 tiles of dock center)
let towerInVisual = false;
for (let tz = Math.floor(dock.z - 6); tz <= Math.floor(dock.z + 6); tz++) {
  for (let tx = Math.floor(dock.x - 6); tx <= Math.floor(dock.x + 6); tx++) {
    const cx = tx + ts / 2, cz = tz + ts / 2;
    if (Math.abs(cx - dock.x) < 4.5 && Math.abs(cz - dock.z) < 4.5 && g.canPlace('tower', tx, tz, 0)) {
      towerInVisual = true; break;
    }
  }
  if (towerInVisual) break;
}
ok(!towerInVisual, 'no tower fits inside the dock drawn model');

// 4) No dock can be placed when a gold mine sits 2 tiles off center on land
const g2 = new Game({ mapSize: 128, enemies: 1, difficulty: 'easy', seed: g.cfg.seed, sandbox: true });
g2.ais.length = 0;
let resTile = null;
for (let dz = -2; dz <= 2 && !resTile; dz++) for (let dx = -2; dx <= 2 && !resTile; dx++) {
  if (Math.abs(dx) < 2 && Math.abs(dz) < 2) continue;
  const rx = Math.floor(dock.x) + dx, rz = Math.floor(dock.z) + dz;
  const t = g2.map.tiles[rz * N + rx];
  if (t !== 3 && t !== 4 && t !== 5) resTile = [rx, rz];
}
if (ok(resTile, 'found land tile 2 tiles from dock center')) {
  g2.resAt[resTile[1] * N + resTile[0]] = 99999;
  ok(!g2.canPlace('dock', spot[0], spot[1], 0), 'dock cannot be placed overlapping a nearby gold mine');
}

// 5) Water tiles of the dock remain sailable (blocked === 0), land tiles are blocked
let landBlocked = 0, waterBlocked = 0;
for (let j = 0; j < dock.size; j++) for (let i = 0; i < dock.size; i++) {
  const k = (dock.tz + j) * N + dock.tx + i, t = g.map.tiles[k];
  if (t === 3 || t === 4) waterBlocked += g.map.blocked[k] ? 1 : 0;
  else landBlocked += g.map.blocked[k] ? 1 : 0;
}
ok(landBlocked >= 3 && waterBlocked === 0, 'dock blocks land tiles only (' + landBlocked + ' land, ' + waterBlocked + ' water)');

if (fails.length) { console.log('FAIL', fails); process.exit(1); }
console.log('ALL OK');
