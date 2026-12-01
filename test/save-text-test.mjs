// The save as JSON text: node test/save-text-test.mjs
// game.serializeText() must be exactly JSON.stringify(game.serialize()) (autosaves write the text, every reader
// still gets the same save), must not touch the game, and loading the text must give the same state.
import { Game } from '../src/sim/game.js';

const DT = 1 / 30;
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? '  ok   ' : '  FAIL ') + m); return !!c; };
const keysOf = g => { let n = 0; for (const e of g.entities.values()) { n += Object.keys(e).length; if (e.order) { n += Object.keys(e.order).length; if (e.order.grp) n += Object.keys(e.order.grp).length * 7; } for (const q of e.queue || []) if (q && q.grp) n += Object.keys(q.grp).length * 13; } return n; };

const g = new Game({ mapSize: 128, enemies: 3, difficulty: 'hard', startRes: 'high', seed: 4242 });
const checks = [];
function check(label) {
  const h0 = g.hash() >>> 0, k0 = keysOf(g);
  const text = g.serializeText();
  const same = g.hash() >>> 0 === h0 && keysOf(g) === k0;
  const ref = JSON.stringify(g.serialize());
  let grp = 0, shared = 0; const seen = new Set();
  for (const u of g.units) for (const o of [u.order, ...(u.queue || [])]) if (o && o.grp) { grp++; if (seen.has(o.grp)) shared++; seen.add(o.grp); }
  checks.push({ label, eq: text === ref, same, grp, shared, text });
}
for (let t = 1; t <= 9000; t++) {
  // group moves (shared order object: gid) and queued group moves for the human player and one AI
  if (t % 1500 === 600) for (const pid of [0, 1]) {
    const us = g.unitsOf(pid).map(u => u.id), p = g.players[pid];
    if (us.length >= 6) { g.execCommand(pid, 'cmdMove', [us, p.startX + 9, p.startZ + 6, false]); g.execCommand(pid, 'cmdMove', [us, p.startX - 7, p.startZ + 9, true]); g.execCommand(pid, 'cmdMove', [us.slice(0, 7), p.startX, p.startZ - 9, true]); }
  }
  g.update(DT);
  if (t === 1 || t % 1500 === 620 || t % 1500 === 0) check('tick ' + t);
}
ok(checks.every(c => c.eq), 'serializeText() === JSON.stringify(serialize()) at ' + checks.length + ' points of a 5 minute match');
ok(checks.every(c => c.same), 'serializeText() leaves the game untouched (hash and key counts)');
ok(checks.some(c => c.shared > 0), 'the match had shared group orders at a save (' + Math.max(...checks.map(c => c.shared)) + ' shared, gid written: ' + checks.some(c => c.text.includes('"gid":')) + ')');
ok(checks.some(c => c.text.includes('"gid":')), 'gid is in the text');
for (const e of g.entities.values()) if (e.order && e.order.grp && 'gid' in e.order.grp) { ok(false, 'a live group order got a gid'); break; }

// loading the text = loading the object; both continue identically
const text = g.serializeText();
const A = Game.deserialize(text), B = Game.deserialize(JSON.parse(JSON.stringify(g.serialize())));
ok(A.hash() === B.hash() && A.hash() === g.hash(), 'state loaded from the text has the hash of the running game');
for (let t = 0; t < 900; t++) { g.update(DT); A.update(DT); B.update(DT); }
ok(A.hash() === B.hash(), 'text load and object load stay equal for 30 more seconds');
ok(A.hash() === g.hash(), 'and equal to the game that never stopped');
// (the AI keeps its own think time in ms in the save: wall clock, not state)
const strip = s => s.replace(/"ms":[-0-9.e+]+/g, '"ms":0');
ok(strip(A.serializeText()) === strip(B.serializeText()), 'their saves are the same text');

// ---- the local store: a record written with the text reads back as the record with the object ----
{
  // a minimal IndexedDB (one database, stores of key -> structured clone)
  const stores = new Map();
  const later = f => setTimeout(f, 0);
  globalThis.indexedDB = { open() {
    const req = {};
    const db = { objectStoreNames: { contains: n => stores.has(n) }, createObjectStore: n => { stores.set(n, new Map()); }, close() {},
      transaction(name) { const m = stores.get(name), tx = {}; const R = f => { const r = {}; later(() => { r.result = f(); if (r.onsuccess) r.onsuccess(); later(() => tx.oncomplete && tx.oncomplete()); }); return r; };
        tx.objectStore = () => ({ put: (v, k) => R(() => { m.set(k, structuredClone(v)); }), get: k => R(() => (m.has(k) ? structuredClone(m.get(k)) : undefined)), delete: k => R(() => { m.delete(k); }) }); return tx; } };
    later(() => { req.result = db; req.onupgradeneeded(); req.onsuccess(); });
    return req;
  } };
  const storage = await import('../src/storage.js');
  const { packSave, unpackSave, saveJson } = await import('../src/cloud/codec.js');
  const state = g.serialize(), stateText = g.serializeText();
  const newRec = { name: 'Otomatik Kayıt — test', time: 123, matchId: '00112233445566ff', owner: 'u1', data: stateText };
  const oldRec = Object.assign({}, newRec, { data: state });
  ok(await storage.put('auto', newRec) && await storage.put('old', oldRec), 'records written (new: text, old: object)');
  const a = await storage.get('auto'), b = await storage.get('old'), raw = await storage.getRaw('auto');
  ok(typeof raw.data === 'string' && raw.data === stateText, 'getRaw: the record as stored (text)');
  ok(a && typeof a.data === 'object' && JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a) === JSON.stringify(oldRec), 'get: the new record reads exactly like the old form (same keys, same order, same state)');
  ok(Array.isArray(a.data.players) && a.data.cfg && Game.deserialize(a.data).hash() === g.hash(), 'readers that look inside rec.data (multiplayer continue) and Game.deserialize work on it');
  ok(Game.deserialize(raw.data).hash() === g.hash(), 'the code before this change (Game.deserialize(rec.data)) loads the text too');
  await storage.put('bad', Object.assign({}, newRec, { data: '{"v":1,' }));
  ok((await storage.get('bad')).data === null, 'unreadable text -> data null (the load screens say the save cannot be read)');
  // the cloud copy of both forms is the same bytes
  ok(saveJson(newRec) === JSON.stringify(oldRec), 'cloud text of the new record === JSON.stringify(old record)');
  const pa = await packSave(oldRec), pb = await packSave(newRec);
  ok(pa.sha === pb.sha && pa.parts.length === pb.parts.length, 'packSave: same sha for both forms');
  const back = await unpackSave(pb.parts, { enc: pb.enc, size: pb.size, sha: pb.sha });
  ok(JSON.stringify(back) === JSON.stringify(oldRec), 'unpackSave of the new form gives the record with the object state');
}

console.log(fails.length ? '\nFAILED: ' + fails.length : '\nALL OK');
process.exit(fails.length ? 1 : 0);
