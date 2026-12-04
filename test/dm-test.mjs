// Private messages (srv/dm.mjs + /mp/dm*, /mp/player): the module alone, then the real server with two dev accounts.
//   node test/dm-test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { createDm, MSGS_MAX, THREADS_MAX, DM_LEN, dmClean, BLOCKS_MAX, DOC_BYTES_MAX, docJson } =await import(pathToFileURL(path.join(ROOT, 'srv', 'dm.mjs')).href);

// ---- the module ----
{
  const docs = new Map();
  const store = { async doc(p) { return docs.has(p) ? JSON.parse(JSON.stringify(docs.get(p))) : null; }, async patch(p, f) { docs.set(p, { fields: JSON.parse(JSON.stringify(f)) }); } };
  let t = 1000000;
  const now = () => t;
  const A = { fb: 'fbA', uid: 'a'.repeat(32), name: 'Ali', av: 'crown' }, B = { fb: 'fbB', uid: 'b'.repeat(32), name: 'Banu', av: 'sword' };
  const dm = createDm({ store, now });
  let r = await dm.send(A, 'fbB', '  merhaba​  Banu  ', { name: 'Banu' });
  ok(r.m && r.m.text === 'merhaba Banu' && r.push.type === 'dm' && r.push.from.fb === 'fbA' && r.push.from.name === 'Ali', 'send: cleaned text, a push with the verified sender');
  let lb = await dm.list(B);
  ok(lb.unread === 1 && lb.threads.length === 1 && lb.threads[0].fb === 'fbA' && lb.threads[0].name === 'Ali' && lb.threads[0].last.me === false, 'receiver: one unread line from Ali');
  const la = await dm.list(A);
  ok(la.unread === 0 && la.threads[0].fb === 'fbB' && la.threads[0].name === 'Banu' && la.threads[0].last.me === true, 'sender: own line, read, the hint names the receiver');
  const th = await dm.thread(B, 'fbA');
  ok(th.msgs.length === 1 && th.msgs[0].text === 'merhaba Banu' && th.peer.name === 'Ali', 'thread: the line and the card');
  lb = await dm.list(B);
  ok(lb.unread === 0, 'opening the thread marks it read');
  t += 500; r = await dm.send(A, 'fbB', 'iki');
  ok(r.error === 429, 'rate: two lines within 0.8 s are refused');
  t += 1000; ok((await dm.send(A, 'fbB', '')).error === 400, 'empty text refused');
  ok((await dm.send(A, 'fbA', 'x')).error === 400, 'cannot message yourself');
  ok((await dm.send(A, 'bad id!', 'x')).error === 400, 'bad account id refused');
  ok(dmClean('a'.repeat(DM_LEN + 50)).length === DM_LEN, 'text is cut to DM_LEN');
  // block
  t += 1000; ok((await dm.block(B, 'fbA', true)).blocked === true, 'block: Banu blocks Ali');
  t += 1000; r = await dm.send(A, 'fbB', 'duyuyor musun');
  ok(r.error === 403, 'a blocked sender cannot write');
  t += 1000; ok((await dm.send(B, 'fbA', 'x')).error === 403, 'the blocker cannot write either until unblocking');
  ok((await dm.list(B)).blocked.includes('fbA'), 'the block is listed');
  t += 1000; await dm.block(B, 'fbA', false);
  t += 1000; ok(!!(await dm.send(A, 'fbB', 'tekrar merhaba')).m, 'after unblocking the line goes through');
  // unknown receivers
  const dm2 = createDm({ store, now, known: async (fb) => fb !== 'ghost' });
  t += 1000; ok((await dm2.send(A, 'ghost', 'x')).error === 404, 'a made-up account is refused (no document written)');
  ok(!docs.has('dms/ghost'), 'no document for the made-up account');
  // (review 2026-12-04) block: only real accounts, rate limited, at most BLOCKS_MAX kept
  t += 1000; ok((await dm2.block(A, 'ghost', true)).error === 404, 'blocking a made-up account is refused');
  ok((await dm2.block(A, 'ghost2x', false)).blocked === false, 'unblocking someone never talked to writes nothing');
  { const dm3 = createDm({ now }); let n429 = 0; for (let i = 0; i < 25; i++) if ((await dm3.block(A, 'fbX' + i, true)).error === 429) n429++;
    ok(n429 === 5, 'block: 20 a minute, then refused'); }
  { const dm4 = createDm({ now }); for (let i = 0; i < BLOCKS_MAX + 30; i++) { t += 3001; await dm4.block(A, 'fbY' + i, true); }
    const bl = (await dm4.list(A)).blocked; ok(bl.length === BLOCKS_MAX && !bl.includes('fbY0') && bl.includes('fbY' + (BLOCKS_MAX + 29)), 'at most BLOCKS_MAX blocks kept, the oldest go first'); }
  // a failed load is not kept as an empty inbox
  { await dm.flush(); let fail = true; const st2 = { async doc(p) { if (fail) throw new Error('quota'); return store.doc(p); }, async patch() {} };
    const dm5 = createDm({ store: st2, now }); let threw = false; try { await dm5.list(B); } catch { threw = true; }
    fail = false; const again = await dm5.list(B);
    ok(threw && again.threads.length > 0, 'a failed load errors, and the next call reads the document again'); }
  // the stored document stays under the size limit
  { const th = new Map(); for (let i = 0; i < THREADS_MAX; i++) th.set('fbZ' + i, { name: '', av: '', uid: '', msgs: Array.from({ length: MSGS_MAX }, (_, k) => ({ id: i + '-' + k, t: k, f: 0, x: '漢'.repeat(DM_LEN) })), rd: 0, bl: 0, ba: 0 });
    const j = docJson(th); ok(Buffer.byteLength(j, 'utf8') <= DOC_BYTES_MAX && th.size === THREADS_MAX, 'docJson: long non-Latin lines are cut to fit the document limit'); }
  // caps
  for (let i = 0; i < MSGS_MAX + 15; i++) { t += 3000; await dm.send(A, 'fbB', 'satir ' + i); }
  ok((await dm.thread(A, 'fbB')).msgs.length === MSGS_MAX, 'a conversation keeps the last MSGS_MAX lines');
  for (let i = 0; i < THREADS_MAX + 5; i++) { t += 3000; await dm.send(A, 'fbP' + i, 'selam'); }
  ok((await dm.list(A)).threads.length === THREADS_MAX, 'at most THREADS_MAX conversations per account');
  // persistence + two servers at once (a release): both write, nothing is lost
  await dm.flush();
  ok(docs.has('dms/fbA') && docs.has('dms/fbB'), 'flush writes one document per account');
  const s1 = createDm({ store, now }), s2 = createDm({ store, now });
  const C = { fb: 'fbC', uid: 'c'.repeat(32), name: 'Cem', av: '' };
  t += 3000; await s1.send(C, 'fbD', 'birinci sunucu');
  t += 3000; await s2.send(C, 'fbD', 'ikinci sunucu');
  await s1.flush(); await s2.flush();
  const s3 = createDm({ store, now });
  const D = { fb: 'fbD', uid: 'd'.repeat(32), name: 'Deniz', av: '' };
  const both = (await s3.thread(D, 'fbC')).msgs.map(m => m.text);
  ok(both.includes('birinci sunucu') && both.includes('ikinci sunucu'), 'two overlapping servers: the merge keeps both lines');
  ok((await s3.list(D)).unread === 0, 'the read mark is kept after the merge');
  // a renamed sender shows under the new name
  const s4 = createDm({ store, now });
  await s4.list(C); await s4.list(D);
  await s4.seenCard({ fb: 'fbC', name: 'Cemal', av: 'crown' });
  ok((await s4.list(D)).threads.find(x => x.fb === 'fbC').name === 'Cemal', 'a new name reaches the other side');
}

// ---- the server ----
function startServer(port, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), AEVUM_SECRET: '' }, env), stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    let out = '';
    const to = setTimeout(() => reject(new Error('server did not start: ' + out)), 8000);
    p.stdout.on('data', (d) => { out += d; if (out.includes('calisiyor')) { clearTimeout(to); resolve(p); } });
    p.stderr.on('data', (d) => { out += d; });
  });
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aevum-dm-'));
const dmFile = path.join(tmp, 'dm.json');
const port = 7300 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const env = { AEVUM_NO_AUTH: '1', AEVUM_SA: '', AEVUM_OWNERS: 'devowner1', AEVUM_DRAIN_MS: '200', AEVUM_DM_FAKE: dmFile };
let srv = await startServer(port, env);
try {
  const auth = async (fb, uid, name, av) => (await (await fetch(base + '/mp/auth', { method: 'POST', body: JSON.stringify({ dev: { fb, uid, name, av } }) })).json()).ticket;
  const ta = await auth('playeraaaa1', 'a'.repeat(32), 'Ayse', 'crown'), tb = await auth('playerbbbb1', 'b'.repeat(32), 'Burak', 'sword');
  const post = (p, tk, body) => fetch(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tk ? { 'X-Aevum-Ticket': tk } : {}), body: body == null ? 'null' : JSON.stringify(body) });
  const get = (p, tk) => fetch(base + p, { headers: tk ? { 'X-Aevum-Ticket': tk } : {} });
  ok((await post('/mp/dm', null, { to: 'playerbbbb1', text: 'x' })).status === 401, 'server: sending needs a ticket');
  ok((await get('/mp/dm', null)).status === 401, 'server: the list needs a ticket');
  ok((await post('/mp/dm', ta, null)).status === 400, 'server: a null body is refused');
  // Burak online: the line is pushed through his inbox
  await fetch(base + '/mp/inbox?tk=' + encodeURIComponent(tb) + '&t=1');
  const inbox = fetch(base + '/mp/inbox?tk=' + encodeURIComponent(tb) + '&t=2').then((r) => r.json());
  await wait(150);
  const s = await post('/mp/dm', ta, { to: 'playerbbbb1', text: 'selam Burak', name: 'Burak', av: 'sword' });
  const sj = await s.json();
  ok(s.status === 200 && sj.m && sj.m.text === 'selam Burak' && sj.m.me === true, 'server: the send answers with my line');
  const got = await inbox;
  ok(Array.isArray(got) && got.some((x) => x.type === 'dm' && x.text === 'selam Burak' && x.from.fb === 'playeraaaa1' && x.from.name === 'Ayse'), 'server: pushed to the online receiver with the verified sender');
  let lb = await (await get('/mp/dm', tb)).json();
  ok(lb.unread === 1 && lb.threads[0].fb === 'playeraaaa1' && lb.threads[0].name === 'Ayse', 'server: the receiver lists one unread conversation');
  const th = await (await get('/mp/dm/thread?with=playeraaaa1', tb)).json();
  ok(th.msgs.length === 1 && th.msgs[0].me === false && th.peer.name === 'Ayse', 'server: the conversation');
  lb = await (await get('/mp/dm', tb)).json();
  ok(lb.unread === 0, 'server: reading clears the unread count');
  ok((await get('/mp/dm/thread?with=bad!', tb)).status === 400, 'server: a bad id in the thread query is refused');
  ok((await post('/mp/dm', ta, { to: 'playerbbbb1', text: 'hemen' })).status === 429, 'server: too fast is refused');
  await wait(900);
  ok((await post('/mp/dm/block', tb, { fb: 'playeraaaa1', on: true })).status === 200, 'server: block');
  const blk = await post('/mp/dm', ta, { to: 'playerbbbb1', text: 'engellendim mi' });
  ok(blk.status === 403 && /mesaj almıyor/.test((await blk.json()).error), 'server: a blocked sender gets a clear refusal');
  await post('/mp/dm/block', tb, { fb: 'playeraaaa1', on: false });
  // the public card
  const pc = await (await get('/mp/player?fb=playerbbbb1', ta)).json();
  ok(pc.online === true && pc.name === 'Burak' && pc.av === 'sword', 'server: /mp/player gives the online card');
  ok((await get('/mp/player?fb=x!', ta)).status === 404, 'server: /mp/player refuses a bad id');
  // the lines survive a restart (the fake store)
  await wait(900);
  await post('/mp/dm', ta, { to: 'playerbbbb1', text: 'kalici mi' });
  if (process.platform === 'win32') srv.send('SIGTERM'); else srv.kill('SIGTERM');
  await new Promise((r) => srv.once('exit', r));
  srv = await startServer(port, env);
  const ta2 = await auth('playeraaaa1', 'a'.repeat(32), 'Ayse', 'crown');
  const after = await (await get('/mp/dm/thread?with=playerbbbb1', ta2)).json();
  ok(after.msgs.map((m) => m.text).join('|') === 'selam Burak|kalici mi', 'server: the conversation survives a restart');
  // the UI wiring exists
  const ui = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'menu3.js'), 'utf8');
  ok(/aevum:dm-unread/.test(ui) && /openMessages/.test(ui), 'menu3: the envelope button listens for the unread count and opens the window');
  const main = fs.readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
  ok(/type === 'dm'/.test(main) && /dmIn/.test(main), 'main: a pushed message goes to dm-ui');
} catch (e) { fails++; console.log('  FAIL threw: ' + (e && e.stack || e)); }
try { srv.kill(); } catch { /* ignore */ }
await wait(100);
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
console.log(`\ndm-test: ${passes} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
