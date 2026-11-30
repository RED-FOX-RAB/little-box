// Aevum - a relay peer id stays bound to its account while the room lives (server.js peerTaken): when the host's
// connection drops, another account cannot take the host's peer id, kick the guests and lock the real host out.
// Run: node test/peer-bind-test.mjs
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } };
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function startServer(port, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), AEVUM_NO_AUTH: '', AEVUM_SECRET: '' }, env), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const to = setTimeout(() => reject(new Error('server did not start: ' + out)), 8000);
    p.stdout.on('data', (d) => { out += d; if (out.includes('calisiyor')) { clearTimeout(to); resolve(p); } });
    p.stderr.on('data', (d) => { out += d; });
  });
}
const port = 6600 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const srv = await startServer(port, { AEVUM_NO_AUTH: '1', AEVUM_SA: '' });
const ctls = [];
try {
  const auth = async (fb, uid, name) => (await (await fetch(base + '/mp/auth', { method: 'POST', body: JSON.stringify({ dev: { fb, uid, name } }) })).json()).ticket;
  // an SSE connection held open; its messages are collected
  const join = async (room, peer, tk) => {
    const c = new AbortController(); ctls.push(c);
    const msgs = [];
    const r = await fetch(base + '/mp/events?room=' + room + '&peer=' + peer + '&tk=' + encodeURIComponent(tk), { signal: c.signal });
    if (r.status === 200) {
      const rd = r.body.getReader(), dec = new TextDecoder();
      (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; for (const l of dec.decode(value).split('\n')) if (l.startsWith('data: ')) msgs.push(JSON.parse(l.slice(6))); } } catch { /* aborted */ } })();
    } else r.body?.cancel().catch(() => {});
    await wait(120);
    return { c, msgs, status: r.status };
  };
  const send = (room, peer, tk, data) => fetch(base + '/mp/send?room=' + room + '&peer=' + peer, { method: 'POST', headers: { 'X-Aevum-Ticket': tk }, body: JSON.stringify({ topic: 'lobby', data }) });

  const A = await auth('fbHost', 'a'.repeat(32), 'Host'), B = await auth('fbEvil', 'b'.repeat(32), 'Evil'), C = await auth('fbGuest', 'c'.repeat(32), 'Guest');
  const host = await join('BIND1', 'hostpeer', A);
  const guest = await join('BIND1', 'guestpeer', C);
  await join('BIND1', 'evilpeer', B);
  ok(host.status === 200 && guest.status === 200, 'host and guest are in the room');
  ok((guest.msgs.find((m) => m.type === 'hello') || {}).host === 'hostpeer', 'the relay names the host in hello');

  // the host's stream drops (a reconnect window): another account tries the host's peer id
  host.c.abort(); await wait(200);
  const evil = await join('BIND1', 'hostpeer', B);
  ok(evil.status === 403, 'another account cannot take a dropped host\'s peer id (status ' + evil.status + ')');
  await send('BIND1', 'hostpeer', B, { k: 'kick', to: 'guestpeer' });
  await wait(150);
  ok(!guest.msgs.some((m) => m.type === 'msg' && m.data && m.data.k === 'kick'), 'so it cannot kick the guests as the host');

  // the real host comes back under its own peer id and is the host again
  const back = await join('BIND1', 'hostpeer', A);
  ok(back.status === 200, 'the real host reconnects with its peer id (status ' + back.status + ')');
  ok((back.msgs.find((m) => m.type === 'hello') || {}).host === 'hostpeer', 'and is still the room\'s host');

  // a guest's dropped peer id is bound the same way
  guest.c.abort(); await wait(200);
  ok((await join('BIND1', 'guestpeer', B)).status === 403, 'another account cannot take a dropped guest\'s peer id');
  ok((await join('BIND1', 'guestpeer', C)).status === 200, 'the guest reconnects with its own peer id');

  // the binding lives as long as the room: a new room with the same code starts over
  for (const c of ctls) c.abort();
  await wait(300);
  ok((await join('BIND1', 'hostpeer', B)).status === 200, 'once the room emptied, the code and peer ids are free again');
} catch (e) {
  fails++; console.log('  FAIL ' + (e && e.stack || e));
} finally {
  for (const c of ctls) c.abort();
  srv.kill();
}
console.log(fails ? `\n${fails} FAILED, ${passes} passed` : `\nALL ${passes} PASSED`);
process.exit(fails ? 1 : 0);
