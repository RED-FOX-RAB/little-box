// Aevum - profile photo upload / serving / deletion / rate limit / ban hiding (server.js /mp/photo).
// Run: node test/photo-test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAvatar, isPhotoAvatar, avatarOf, defaultAvatar } from '../src/avatars.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer(port, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
      env: Object.assign({}, process.env, { PORT: String(port), AEVUM_SECRET: '' }, env),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const to = setTimeout(() => reject(new Error('server did not start: ' + out)), 8000);
    p.stdout.on('data', (d) => { out += d; if (out.includes('calisiyor')) { clearTimeout(to); resolve(p); } });
    p.stderr.on('data', (d) => { out += d; });
  });
}

// builds a valid synthetic JPEG byte buffer (FF D8 ... FF D9) of the given byte length
function makeJpeg(len = 64, fill = 0x42) {
  const b = Buffer.alloc(len, fill);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0;
  b[len - 2] = 0xff; b[len - 1] = 0xd9;
  return b;
}
const toDataUrl = (buf, mime = 'image/jpeg') => `data:${mime};base64,${buf.toString('base64')}`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aevum-photo-'));
const seedFile = path.join(tmp, 'seed.json');
fs.writeFileSync(seedFile, JSON.stringify({
  names: { banneduser: { uid: 'banneduser1', name: 'BannedUser' } },
  bans: {},
}), 'utf8');

const port = 6700 + Math.floor(Math.random() * 300);
const base = 'http://127.0.0.1:' + port;
const srv = await startServer(port, {
  AEVUM_NO_AUTH: '1', AEVUM_SA: '', AEVUM_OWNERS: 'devowner1', AEVUM_ADMIN_FAKE: seedFile,
});

try {
  const authFull = async (fb, uid, name, av = 'crown') => {
    const r = await fetch(base + '/mp/auth', { method: 'POST', body: JSON.stringify({ dev: { fb, uid, name, av } }) });
    return r.json();
  };
  const auth = async (fb, uid, name, av = 'crown') => (await authFull(fb, uid, name, av)).ticket;
  const postPhoto = (tk, body, raw) => fetch(base + '/mp/photo', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, tk ? { 'X-Aevum-Ticket': tk } : {}),
    body: raw != null ? raw : JSON.stringify(body),
  });
  const delPhoto = (tk, id) => fetch(base + '/mp/photo' + (id ? '?id=' + encodeURIComponent(id) : ''), { method: 'DELETE', headers: tk ? { 'X-Aevum-Ticket': tk } : {} });
  const getPhoto = (id) => fetch(base + '/mp/photo/' + id);

  const OWN = await auth('devowner1', 'a'.repeat(32), 'Owner');
  const T1 = await auth('photouser1', '1'.repeat(32), 'Ali');
  const T2 = await auth('photouser2', '2'.repeat(32), 'Veli');
  const TR = await auth('rateuser1', '3'.repeat(32), 'Hizli');
  const TB = await auth('banneduser1', '4'.repeat(32), 'BannedUser');
  ok(OWN && T1 && T2 && TR && TB, 'issued dev tickets');

  // 1) Auth checks
  const jpg1 = makeJpeg(128, 0x11);
  ok((await postPhoto(null, { img: toDataUrl(jpg1) })).status === 401, 'POST /mp/photo without ticket -> 401');
  ok((await delPhoto(null)).status === 401, 'DELETE /mp/photo without ticket -> 401');

  // 2) Valid upload & GET serving with immutable cache header
  let r = await postPhoto(T1, { img: toDataUrl(jpg1) });
  let j = await r.json();
  ok(r.status === 200 && j.ok === true && /^[a-z0-9]{12}$/.test(j.id) && j.av === 'ph-' + j.id, 'valid JPEG upload returns 12-char id and ph- av');
  ok(isPhotoAvatar(j.av) && isAvatar(j.av) && avatarOf(j.av, '1'.repeat(32)) === j.av, 'src/avatars.js accepts ph- avatar id');
  ok(!isPhotoAvatar('crown') && isAvatar('crown') && avatarOf('ph-bad', '1'.repeat(32)) === defaultAvatar('1'.repeat(32)), 'invalid ph- falls back to default preset');

  const id1 = j.id;
  const g1 = await getPhoto(id1);
  const b1 = Buffer.from(await g1.arrayBuffer());
  ok(g1.status === 200 && g1.headers.get('content-type') === 'image/jpeg', 'GET /mp/photo/{id} returns 200 image/jpeg');
  ok(g1.headers.get('cache-control') === 'public, max-age=600' && !/immutable/i.test(g1.headers.get('cache-control') || ''), 'GET returns short moderation-friendly cache header (no immutable)');
  ok(g1.headers.get('etag') === '"' + id1 + '"', 'GET returns ETag of photo id');
  ok((await fetch(base + '/mp/photo/' + id1, { headers: { 'If-None-Match': '"' + id1 + '"' } })).status === 304, 'If-None-Match returns 304 for live photo');
  ok(Buffer.compare(b1, jpg1) === 0, 'GET returns exact uploaded JPEG bytes');

  // 3) Invalid uploads refused
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  ok((await postPhoto(T1, { img: toDataUrl(png, 'image/png') })).status === 400, 'non-JPEG mime (PNG) -> 400');
  ok((await postPhoto(T1, { img: toDataUrl(png, 'image/jpeg') })).status === 400, 'PNG bytes disguised as JPEG -> 400');
  const noEnd = Buffer.from([0xff, 0xd8, 0x01, 0x02, 0x03, 0x04]);
  ok((await postPhoto(T1, { img: toDataUrl(noEnd) })).status === 400, 'JPEG missing FF D9 trailer -> 400');
  ok((await postPhoto(T1, { img: 'data:image/jpeg;base64,!!!not-base64!!!' })).status === 400, 'bad base64 chars -> 400');
  ok((await postPhoto(T1, { img: 'data:image/jpeg;base64,' + jpg1.toString('base64').slice(0, -1) })).status === 400, 'truncated base64 -> 400');
  ok((await postPhoto(T1, { img: 'not-a-data-url' })).status === 400, 'plain text -> 400');
  ok((await postPhoto(T1, {})).status === 400, 'missing img -> 400');
  const big24 = makeJpeg(24 * 1024 + 1, 0x55);
  ok((await postPhoto(T1, { img: toDataUrl(big24) })).status === 413, 'decoded > 24 KB -> 413');
  const huge = makeJpeg(40 * 1024, 0x66);
  ok((await postPhoto(T1, { img: toDataUrl(huge) })).status === 413, 'body > 40 KB -> 413');
  const exact24 = makeJpeg(24 * 1024, 0x77);
  ok((await postPhoto(T2, { img: toDataUrl(exact24) })).status === 200, 'exact 24 KB JPEG accepted');

  // 4) Second upload removes the first
  const jpg2 = makeJpeg(96, 0x22);
  r = await postPhoto(T1, { img: toDataUrl(jpg2) });
  j = await r.json();
  const id2 = j.id;
  ok(r.status === 200 && id2 !== id1, 'second upload gets a fresh id');
  ok((await getPhoto(id1)).status === 404, 'first photo removed after second upload');
  const g2 = await getPhoto(id2);
  ok(g2.status === 200 && Buffer.compare(Buffer.from(await g2.arrayBuffer()), jpg2) === 0, 'second photo served with new bytes');

  // 5) Foreign photo id is rejected at /mp/auth (and another user cannot delete T1's photo)
  const ownAuth = await authFull('photouser1', '1'.repeat(32), 'Ali', 'ph-' + id2);
  ok(ownAuth.ident && ownAuth.ident.av === 'ph-' + id2, 'owner gets its own ph- avatar in relay ticket');
  const foreignAuth = await authFull('photouser2', '2'.repeat(32), 'Veli', 'ph-' + id2);
  const def2 = defaultAvatar('2'.repeat(32));
  ok(foreignAuth.ident && foreignAuth.ident.av === def2, 'foreign ph- avatar falls back to default preset in relay ticket');
  const gcForeign = await fetch(base + '/mp/gchat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aevum-Ticket': foreignAuth.ticket },
    body: JSON.stringify({ text: 'selam' }),
  });
  const gcLine = (await gcForeign.json()).m;
  ok(gcForeign.status === 200 && gcLine && gcLine.av === def2, 'chat line carries default preset instead of foreign photo');
  const missingAuth = await authFull('photouser2', '2'.repeat(32), 'Veli', 'ph-zzzzzzzzzzzz');
  ok(missingAuth.ident && missingAuth.ident.av === def2, 'non-existent ph- avatar falls back to default preset in relay ticket');
  const malformedAuth = await authFull('photouser2', '2'.repeat(32), 'Veli', 'ph-short');
  ok(malformedAuth.ident && malformedAuth.ident.av === def2, 'malformed ph- avatar falls back to default preset in relay ticket');
  await delPhoto(foreignAuth.ticket);
  ok((await getPhoto(id2)).status === 200, 'another user cannot delete T1 photo');

  // 6) Own DELETE removes the photo
  ok((await delPhoto(T1)).status === 200, 'DELETE /mp/photo succeeds');
  ok((await getPhoto(id2)).status === 404, 'GET after DELETE -> 404');

  // 6b) Safe avatar switch: active photo referenced by ticket av stays alive on new upload until deleted or auth switches
  const TS0 = await auth('switchuser1', '6'.repeat(32), 'Takas');
  const idA = (await (await postPhoto(TS0, { img: toDataUrl(makeJpeg(72, 0x41)) })).json()).id;
  const TS_A = await auth('switchuser1', '6'.repeat(32), 'Takas', 'ph-' + idA);
  const idB = (await (await postPhoto(TS_A, { img: toDataUrl(makeJpeg(72, 0x42)) })).json()).id;
  ok((await getPhoto(idA)).status === 200 && (await getPhoto(idB)).status === 200, 'active photo stays alive while replacement awaits profile save');
  // simulate failed setAvatar -> delete the orphaned new upload idB; active idA stays intact
  ok((await delPhoto(TS_A, idB)).status === 200, 'DELETE /mp/photo?id={new} cleans up orphaned upload');
  ok((await getPhoto(idB)).status === 404 && (await getPhoto(idA)).status === 200, 'active photo survives failed setAvatar');
  // simulate successful setAvatar -> delete old photo by id
  const idC = (await (await postPhoto(TS_A, { img: toDataUrl(makeJpeg(72, 0x43)) })).json()).id;
  const TS_C = await auth('switchuser1', '6'.repeat(32), 'Takas', 'ph-' + idC);
  await wait(50);
  ok((await getPhoto(idA)).status === 404 && (await getPhoto(idC)).status === 200, 'auth with new ph- automatically cleans up pending old photo');
  // another account cannot DELETE ?id= of someone else's photo
  ok((await delPhoto(T2, idC)).status === 200 && (await getPhoto(idC)).status === 200, 'DELETE /mp/photo?id= refuses deleting another account photo');
  ok((await delPhoto(TS_C, 'bad-id')).status === 400, 'DELETE /mp/photo?id=bad -> 400');
  ok((await delPhoto(TS_C, idC)).status === 200 && (await getPhoto(idC)).status === 404, 'DELETE /mp/photo?id={own} removes own photo');

  // 7) Missing / invalid ids -> 404 with 5 min cache header
  const missRes = await getPhoto('aaaaaaaaaaaa');
  ok(missRes.status === 404 && missRes.headers.get('cache-control') === 'public, max-age=300', 'missing photo id -> 404 with public, max-age=300');
  ok((await getPhoto('BAD_ID')).status === 404, 'invalid photo id -> 404');
  ok((await fetch(base + '/mp/photo/..%2fserver.js')).status === 404, 'encoded path traversal -> 404');

  // 8) Rate limit: 5 uploads per account per hour, 6th -> 429
  let okCount = 0;
  for (let i = 0; i < 5; i++) {
    const ru = await postPhoto(TR, { img: toDataUrl(makeJpeg(48, i + 1)) });
    if (ru.status === 200) okCount++;
  }
  const r6 = await postPhoto(TR, { img: toDataUrl(makeJpeg(48, 9)) });
  ok(okCount === 5 && r6.status === 429, 'rate limit allows 5 uploads/hour and refuses 6th with 429');

  // 8b) Concurrent uploads: rate limit & photoBusy prevent race and leave at most 1 stored photo
  const TC = await auth('concuser1', '5'.repeat(32), 'Paralel');
  const concRes = await Promise.all(Array.from({ length: 10 }, (_, i) => postPhoto(TC, { img: toDataUrl(makeJpeg(64, 0x20 + i)) })));
  const conc200 = [], conc429 = [];
  for (const res of concRes) {
    if (res.status === 200) conc200.push((await res.json()).id);
    else if (res.status === 429) conc429.push(res.status);
  }
  let concAlive = 0;
  for (const cid of conc200) if ((await getPhoto(cid)).status === 200) concAlive++;
  ok(conc200.length >= 1 && conc200.length <= 5 && conc200.length + conc429.length === 10, `concurrent uploads bounded (${conc200.length} ok, ${conc429.length} limited)`);
  ok(concAlive === 1, `concurrent uploads leave exactly 1 surviving photo (got ${concAlive})`);

  // 9) Banned account: cannot upload and its existing photo becomes 404 (and returns after unban)
  const rb = await postPhoto(TB, { img: toDataUrl(makeJpeg(80, 0x33)) });
  const jb = await rb.json();
  ok(rb.status === 200 && (await getPhoto(jb.id)).status === 200, 'photo accessible before ban');
  const banRes = await fetch(base + '/mp/admin/bans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aevum-Ticket': OWN },
    body: JSON.stringify({ op: 'ban', fb: 'banneduser1', reason: 'test' }),
  });
  ok(banRes.status === 200, 'owner banned banneduser1 in memory admin store');
  ok((await getPhoto(jb.id)).status === 404, 'banned account photo returns 404');
  ok((await fetch(base + '/mp/photo/' + jb.id, { headers: { 'If-None-Match': '"' + jb.id + '"' } })).status === 404, 'banned photo returns 404 even with matching If-None-Match');
  ok((await postPhoto(TB, { img: toDataUrl(makeJpeg(80, 0x34)) })).status === 401, 'banned account cannot upload new photo');
  const unbanRes = await fetch(base + '/mp/admin/bans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Aevum-Ticket': OWN },
    body: JSON.stringify({ op: 'unban', fb: 'banneduser1' }),
  });
  ok(unbanRes.status === 200 && (await getPhoto(jb.id)).status === 200, 'photo returns after unban');

  // 10) CSP img-src allows 'self'
  const idx = await fetch(base + '/');
  const csp = idx.headers.get('content-security-policy-report-only') || idx.headers.get('content-security-policy') || '';
  ok(/img-src[^;]*'self'/.test(csp), 'CSP img-src allows self');

  // 11) Cache-miss rate limit (30/min per IP -> 429) without limiting cached photo hits
  let miss429 = 0;
  for (let i = 0; i < 35; i++) {
    const mr = await getPhoto('miss' + String(i).padStart(8, '0'));
    if (mr.status === 429) miss429++;
  }
  ok(miss429 >= 1, `cache-miss flood rate limited with 429 (${miss429} limited)`);
  ok((await getPhoto(jb.id)).status === 200, 'cached photo hit still returns 200 during miss rate limit');
} catch (e) {
  fails++; console.log('  FAIL ' + ((e && e.stack) || e));
} finally {
  srv.kill();
  await wait(100);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\nphoto-test: ${passes} ok, ${fails} failed`);
process.exit(fails ? 1 : 0);
