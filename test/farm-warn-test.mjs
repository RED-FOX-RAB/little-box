// Farm full capacity warning (> FARM_SLOTS villagers sent to one farm).
// Run: node test/farm-warn-test.mjs
import { Game } from '../src/sim/game.js';
import { FARM_SLOTS } from '../src/data.js';

let failed = 0;
const ok = (c, m) => { if (c) console.log('  ok   ' + m); else { failed++; console.log('  FAIL ' + m); } };

const g = new Game({ mapSize: 192, mapType: 'plains', enemies: 1, difficulty: 'easy', startAge: 1, sandbox: false, seed: 17 });
g.ais.length = 0;
const tc = g.buildingsOf(0).find(b => b.type === 'towncenter');
let farm = null;
for (let r = 8; r < 24 && !farm; r++) for (let a = 0; a < 16 && !farm; a++) {
  const tx = Math.round(tc.x + Math.cos(a / 16 * Math.PI * 2) * r);
  const tz = Math.round(tc.z + Math.sin(a / 16 * Math.PI * 2) * r);
  if (g.canPlace('farm', tx, tz, 0)) {
    const id = g.placeBuilding(0, 'farm', tx, tz, []);
    farm = g.entities.get(id);
  }
}
ok(!!farm, 'placed test farm');
farm.done = true; farm.hp = farm.maxHp;

const notes = [];
g.events.on('notify', (p) => notes.push(p));

const vils = g.unitsOf(0).filter(u => u.type === 'villager');
ok(vils.length >= FARM_SLOTS + 2, 'have at least ' + (FARM_SLOTS + 2) + ' villagers (' + vils.length + ')');

// 8 villagers -> no warning
g.cmdGather(vils.slice(0, FARM_SLOTS).map(u => u.id), farm.id);
ok(notes.length === 0, '8 villagers on farm triggers no warning');

// 10 villagers -> warning emitted with type warn and farm coordinates
g.cmdGather(vils.slice(0, FARM_SLOTS + 2).map(u => u.id), farm.id);
ok(notes.length === 1 && notes[0].type === 'warn' && notes[0].text.includes(String(FARM_SLOTS)), 'sending ' + (FARM_SLOTS + 2) + ' villagers emits farm-full warning');
ok(notes[0].x === farm.x && notes[0].z === farm.z, 'warning carries farm coordinates');

// throttled for 6 s
g.cmdGather(vils.slice(0, FARM_SLOTS + 2).map(u => u.id), farm.id);
ok(notes.length === 1, 'warning is throttled within 6 s');

// after >6 s, overflow villager arriving at full farm warns again
for (let i = 0; i < 210; i++) g.update(1 / 30);
g.cmdGather([vils[FARM_SLOTS + 2].id], farm.id);
ok(notes.length === 2, 'sending another villager to full farm after 6 s warns again');

console.log(failed ? failed + ' FAILED' : 'ALL OK');
process.exit(failed ? 1 : 0);
