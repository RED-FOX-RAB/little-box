// Aevum - weekly top players leaderboard (srv/weekly.mjs + server.js GET /mp/weekly).
// Run: node test/weekly-test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWeekly, dayOf, MAX_PLAYERS, TOP_LIMIT, CACHE_MS, HOURLY_CAP_TP, HOURLY_CAP_MS, WEEKLY_DOC } from '../srv/weekly.mjs';

let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('Unit tests (srv/weekly.mjs)');
{
  // Turkey time (UTC+3): 2026-11-29 21:05 UTC is 2026-11-30 00:05 in Turkey
  let t = Date.parse('2026-11-29T21:05:00Z');
  ok(dayOf(t) === '2026-11-30', 'dayOf uses Turkey time UTC+3 (' + dayOf(t) + ')');

  const docs = new Map();
  const store = {
    async doc(p) { return docs.get(p) || null; },
    async patch(p, fields) { docs.set(p, { fields }); },
  };
  const w = createWeekly({ now: () => t, store });
  ok(w.top().players.length === 0, 'empty at start');
  ok(!w.add({ fb: 'fb1', name: 'Ali', av: 'crown' }, 0), 'zero TP ignored');
  ok(!w.add({ fb: 'fb1', name: 'Ali', av: 'crown' }, -3), 'negative TP ignored');
  ok(!w.add({ fb: 'bad/id', name: 'Ali', av: 'crown' }, 3), 'invalid fb ignored');

  // Day 1 (2026-11-30): Ali +3, Banu +1
  ok(w.add({ fb: 'fbA', uid: 'a'.repeat(32), email: 'a@x.com', name: 'Ali', av: 'crown' }, 3), 'add Ali +3');
  ok(w.add({ fb: 'fbB', uid: 'b'.repeat(32), name: 'Banu', av: 'helm' }, 1), 'add Banu +1');
  let r = w.top();
  ok(r.players.length === 2 && r.players[0].name === 'Ali' && r.players[0].tp === 3 && r.players[1].name === 'Banu' && r.players[1].tp === 1, 'sorted by weekly TP desc');
  ok(!('fb' in r.players[0]) && !('uid' in r.players[0]) && !('email' in r.players[0]) && r.players[0].avatar === 'crown', 'public rows expose only {name, avatar, tp}');

  // 3 days later (2026-12-03): Banu +6 (total 7), Can +4
  t += 3 * 86400000;
  w.add({ fb: 'fbB', name: 'Banu', av: 'helm' }, 6);
  w.add({ fb: 'fbC', name: 'Can', av: 'shield' }, 4);
  r = w.top();
  ok(r.players[0].name === 'Banu' && r.players[0].tp === 7 && r.players[1].name === 'Can' && r.players[1].tp === 4 && r.players[2].name === 'Ali' && r.players[2].tp === 3, 'rolling sum across days');

  // touch() updates renamed player without creating 0-TP entries
  ok(w.touch({ fb: 'fbA', name: 'AliYeni', av: 'tower' }), 'touch updates ranked player');
  ok(!w.touch({ fb: 'fbNobody', name: 'Nobody', av: 'crown' }), 'touch ignores unranked player');
  r = w.top();
  ok(r.players.some((p) => p.name === 'AliYeni' && p.avatar === 'tower' && p.tp === 3), 'renamed player reflected in ranking');

  // Cache holds for 60s, invalidates on day change or add
  const firstUpdated = r.updated;
  t += 30000;
  ok(w.top().updated === firstUpdated, 'top() cached within 60s');
  t += CACHE_MS;
  ok(w.top().updated === t, 'top() refreshes after 60s');

  // Rolling 7-day expiry: 7 days after 2026-11-30 is 2026-12-07 -> Ali's day-0 TP expires, Banu's day-0 (+1) expires leaving +6
  t = Date.parse('2026-12-07T10:00:00Z');
  r = w.top();
  ok(r.players.length === 2 && r.players[0].name === 'Banu' && r.players[0].tp === 6 && r.players[1].name === 'Can' && r.players[1].tp === 4, 'TP older than 7 days drops out of the rolling window');

  // Persistence round-trip + rolling deploy merge
  ok(await w.flush(), 'flush writes to store');
  ok(docs.has(WEEKLY_DOC), 'stored under serverState/weekly');
  const w2 = createWeekly({ now: () => t, store });
  w2.add({ fb: 'fbD', name: 'Deniz', av: 'laurel' }, 9);
  await w2.load();
  r = w2.top();
  ok(r.players.length === 3 && r.players[0].name === 'Deniz' && r.players[0].tp === 9 && r.players[1].name === 'Banu' && r.players[1].tp === 6, 'load merges persisted weekly data with live gains');

  // Persistence failure safety (a) & read-merge-write (b)
  {
    let failRead = true, patches = 0;
    const stored = new Map();
    const seed = createWeekly({ now: () => t });
    seed.add({ fb: 'fbOld', name: 'Eski', av: 'crown' }, 12);
    stored.set(WEEKLY_DOC, { fields: { data: { stringValue: seed.encode() } } });
    const flaky = {
      async doc(p) { if (failRead) throw new Error('503'); return stored.get(p) || null; },
      async patch(p, fields) { patches++; stored.set(p, { fields }); },
    };
    const wf = createWeekly({ now: () => t, store: flaky });
    ok((await wf.load()) === false, 'failed initial load returns false');
    wf.add({ fb: 'fbNew', name: 'Yeni', av: 'helm' }, 3);
    ok((await wf.flush()) === false && patches === 0, 'flush skips patch when load fails (stored 7 days not wiped)');
    // once store recovers, flush reads, merges stored history, and writes both
    failRead = false;
    ok((await wf.flush()) === true && patches === 1, 'flush succeeds once read recovers');
    const merged = createWeekly({ now: () => t, store: flaky });
    ok((await merged.load()) === true, 'reload after recovery succeeds');
    const mr = merged.top().players;
    ok(mr.length === 2 && mr[0].name === 'Eski' && mr[0].tp === 12 && mr[1].name === 'Yeni' && mr[1].tp === 3, 'recovered flush preserved stored history alongside live gains');

    // rolling deploy: another instance writes to the store after wf already loaded; wf.flush() merges before patching
    const peer = createWeekly({ now: () => t, store: flaky });
    await peer.load();
    peer.add({ fb: 'fbPeer', name: 'Diger', av: 'shield' }, 9);
    await peer.flush();
    wf.add({ fb: 'fbNew', name: 'Yeni', av: 'helm' }, 3);
    ok((await wf.flush()) === true, 'read-merge-write flush succeeds');
    const check = createWeekly({ now: () => t, store: flaky });
    await check.load();
    ok(check.top().players.some((p) => p.name === 'Diger' && p.tp === 9) && check.top().players.some((p) => p.name === 'Yeni' && p.tp === 6), 'read-merge-write flush does not overwrite another instance\'s gains');

    // null from a real 404 counts as loadOk and allows flush
    let emptyPatches = 0;
    const emptyStore = { async doc() { return null; }, async patch() { emptyPatches++; } };
    const we = createWeekly({ now: () => t, store: emptyStore });
    ok((await we.load()) === true, '404 null doc counts as loadOk');
    we.add({ fb: 'fbFirst', name: 'Ilk', av: 'crown' }, 3);
    ok((await we.flush()) === true && emptyPatches === 1, 'flush writes after 404 load');
  }

  // Server-side hourly gain cap per account
  let tc = t;
  const wc = createWeekly({ now: () => tc });
  for (let i = 0; i < 15; i++) wc.add({ fb: 'fbCap', name: 'Capper', av: 'crown' }, 3);
  ok(wc.top().players[0].tp === HOURLY_CAP_TP, 'hourly cap limits one account to ' + HOURLY_CAP_TP + ' TP per hour (got ' + wc.top().players[0].tp + ')');
  tc += HOURLY_CAP_MS + 1000;
  ok(wc.add({ fb: 'fbCap', name: 'Capper', av: 'crown' }, 3) && wc.top().players[0].tp === HOURLY_CAP_TP + 3, 'hourly cap allows gains again after 1 hour');

  // Bounded size: MAX_PLAYERS (500) and TOP_LIMIT (50)
  const w3 = createWeekly({ now: () => t, hourlyCap: Infinity });
  for (let i = 1; i <= MAX_PLAYERS + 40; i++) {
    w3.add({ fb: 'fb' + i, name: 'P' + i, av: 'crown' }, i);
  }
  ok(w3._players.size <= MAX_PLAYERS, 'bounded to at most ' + MAX_PLAYERS + ' players (' + w3._players.size + ')');
  const top50 = w3.top();
  ok(top50.players.length === TOP_LIMIT && top50.players[0].tp === MAX_PLAYERS + 40 && top50.players[49].tp === MAX_PLAYERS - 9, 'top() returns top 50 sorted desc');
}

console.log('Server integration (server.js /mp/tp/claim -> /mp/weekly)');
{
  function startServer(port, env) {
    return new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), AEVUM_NO_AUTH: '', AEVUM_SECRET: '' }, env), stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      const to = setTimeout(() => reject(new Error('server did not start: ' + out)), 8000);
      p.stdout.on('data', (d) => { out += d; if (out.includes('calisiyor')) { clearTimeout(to); resolve(p); } });
      p.stderr.on('data', (d) => { out += d; });
    });
  }
  const fakeFile = path.join(os.tmpdir(), 'aevum-weekly-test-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.json');
  const port = 6400 + Math.floor(Math.random() * 300);
  const base = 'http://127.0.0.1:' + port;
  const env = { AEVUM_NO_AUTH: '1', AEVUM_SA: '', AEVUM_TP_MIN_MS: '0', AEVUM_DRAIN_MS: '100', AEVUM_WEEKLY_FAKE: fakeFile };
  let srv = await startServer(port, env);
  try {
    const post = (p, tk, body) => fetch(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tk ? { 'X-Aevum-Ticket': tk } : {}), body: JSON.stringify(body || {}) });
    const A = await (await post('/mp/auth', null, { dev: { fb: 'fbA', uid: 'a'.repeat(32), name: 'Ali', av: 'crown' } })).json();
    const B = await (await post('/mp/auth', null, { dev: { fb: 'fbB', uid: 'b'.repeat(32), name: 'Banu', av: 'helm' } })).json();

    const r0 = await fetch(base + '/mp/weekly');
    ok(r0.status === 200 && /max-age=60/.test(r0.headers.get('cache-control') || ''), 'GET /mp/weekly returns 200 with 60s cache header');
    ok((await r0.json()).players.length === 0, 'weekly starts empty');

    // Ali wins (+3), Banu loses (+1)
    const mA = await (await post('/mp/tp/start', A.ticket, { mode: 'sp' })).json();
    const cA = await (await post('/mp/tp/claim', A.ticket, { mt: mA.mt, result: 'won', ledger: '' })).json();
    ok(cA.ok && cA.gained === 3, 'Ali credited +3 TP');
    // duplicate claim of same match ticket (with ledger or empty ledger '') 10 times must NOT add more weekly TP
    const cA2 = await (await post('/mp/tp/claim', A.ticket, { mt: mA.mt, result: 'won', ledger: cA.ledger })).json();
    ok(cA2.gained === 0, 'duplicate claim with ledger gives 0 TP');
    let replayGained = 0;
    for (let i = 0; i < 10; i++) {
      const rep = await (await post('/mp/tp/claim', A.ticket, { mt: mA.mt, result: 'won', ledger: '' })).json();
      replayGained += rep.gained | 0;
    }
    ok(replayGained === 0, 'replaying the same match ticket with empty ledger "" 10 times gives 0 TP');

    const mB = await (await post('/mp/tp/start', B.ticket, { mode: 'sp' })).json();
    const cB = await (await post('/mp/tp/claim', B.ticket, { mt: mB.mt, result: 'lost', ledger: '' })).json();
    ok(cB.ok && cB.gained === 1, 'Banu credited +1 TP');

    const w1 = await (await fetch(base + '/mp/weekly')).json();
    ok(w1.players.length === 2 && w1.players[0].name === 'Ali' && w1.players[0].tp === 3 && w1.players[0].avatar === 'crown' && w1.players[1].name === 'Banu' && w1.players[1].tp === 1, 'GET /mp/weekly reflects server-granted TP in desc order');
    ok(!('fb' in w1.players[0]) && !('uid' in w1.players[0]) && !('email' in w1.players[0]), 'GET /mp/weekly exposes no uids or emails');

    // Graceful stop flushes weekly file; fresh server loads it back
    srv.kill('SIGINT');
    await new Promise((res) => srv.once('exit', res));
    srv = null;
    // Wait briefly in case Windows killed without flush; if fakeFile missing on Windows SIGINT, test IPC SIGTERM
  } finally { if (srv) try { srv.kill(); } catch { /* ignore */ } }

  // Also test IPC SIGTERM persistence (Windows-safe graceful shutdown like notice-test.mjs)
  const port2 = port + 1;
  const base2 = 'http://127.0.0.1:' + port2;
  const srv2 = await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port2), AEVUM_NO_AUTH: '1', AEVUM_SA: '', AEVUM_TP_MIN_MS: '0', AEVUM_DRAIN_MS: '450', AEVUM_WEEKLY_FAKE: fakeFile }), stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    let out = '';
    const to = setTimeout(() => reject(new Error('server2 did not start: ' + out)), 8000);
    p.stdout.on('data', (d) => { out += d; if (out.includes('calisiyor')) { clearTimeout(to); resolve(p); } });
    p.stderr.on('data', (d) => { out += d; });
  });
  let srv3 = null;
  try {
    const post2 = (p, tk, body) => fetch(base2 + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tk ? { 'X-Aevum-Ticket': tk } : {}), body: JSON.stringify(body || {}) });
    const C = await (await post2('/mp/auth', null, { dev: { fb: 'fbC', uid: 'c'.repeat(32), name: 'Can', av: 'shield' } })).json();
    const D = await (await post2('/mp/auth', null, { dev: { fb: 'fbD', uid: 'd'.repeat(32), name: 'Deniz', av: 'laurel' } })).json();
    const mC = await (await post2('/mp/tp/start', C.ticket, { mode: 'sp' })).json();
    const mD = await (await post2('/mp/tp/start', D.ticket, { mode: 'sp' })).json();
    await post2('/mp/tp/claim', C.ticket, { mt: mC.mt, result: 'won', ledger: '' });
    srv2.send('SIGTERM');
    await wait(80);
    // claim arriving during the drain wait must be persisted by the post-drain flush
    await post2('/mp/tp/claim', D.ticket, { mt: mD.mt, result: 'won', ledger: '' });
    await new Promise((res) => srv2.once('exit', res));

    srv3 = await startServer(port2, env);
    await wait(150);
    const w3 = await (await fetch(base2 + '/mp/weekly')).json();
    ok(w3.players.some((p) => p.name === 'Can' && p.tp === 3), 'persisted weekly ranking survives server restart');
    ok(w3.players.some((p) => p.name === 'Deniz' && p.tp === 3), 'claim made during stop-signal drain is saved by final flush');
  } finally {
    try { srv2.kill(); } catch { /* ignore */ }
    if (srv3) try { srv3.kill(); } catch { /* ignore */ }
    try { fs.unlinkSync(fakeFile); } catch { /* ignore */ }
  }
}

console.log(`weekly-test: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
