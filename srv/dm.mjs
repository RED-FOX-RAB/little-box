// Aevum - private messages between signed-in players (owner 2026-12-04: "oradan özel mesaj gönderebilsem").
// Pure node (no npm deps); loaded by server.js (/mp/dm*), tested by test/dm-test.mjs.
//
// One Firestore document per account, dms/{fb}, holds that account's conversations as JSON: for each other player
// their card (name, avatar, as last seen from their own verified ticket), the last MSGS_MAX lines, when I last read
// the conversation, and whether I blocked them. A line is stored twice (in the sender's and in the receiver's
// document); documents are written at most once a minute when they changed and when the server stops. Before a
// write the stored document is read again and merged (lines by id, read time and blocks by the latest), so the two
// servers that overlap during a release never drop each other's lines.
export const DM_LEN = 300;
export const MSGS_MAX = 50;
export const THREADS_MAX = 30;
export const IDLE_MS = 30 * 60 * 1000;
export const DM_PREFIX = 'dms/';
export const BLOCKS_MAX = 200;        // blocked players kept per account (the oldest block goes first)
export const DOC_BYTES_MAX = 900000;  // a stored document stays under Firestore's 1 MiB limit

const FB_RE = /^[A-Za-z0-9]{1,128}$/;
const AV_RE = /^[a-z0-9-]{1,24}$/;
const UID_RE = /^[0-9a-f]{32}$/;
const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20) : '');
const cleanAv = (s) => (typeof s === 'string' && AV_RE.test(s) ? s : '');
// one message: no control or invisible characters, spaces squeezed, at most DM_LEN characters
export function dmClean(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DM_LEN);
}

// a thread as stored: { name, av, uid, msgs: [{ id, t, f: 1 when it is from me | 0, x: text }], rd: read time, bl: 0|1, ba: block time }
function cleanThread(o) {
  if (!o || typeof o !== 'object') return null;
  const msgs = [];
  for (const m of Array.isArray(o.msgs) ? o.msgs : []) {
    if (m && typeof m.id === 'string' && m.id.length <= 40 && Number.isFinite(m.t) && typeof m.x === 'string') msgs.push({ id: m.id, t: m.t, f: m.f ? 1 : 0, x: m.x.slice(0, DM_LEN) });
  }
  return { name: cleanName(o.name), av: cleanAv(o.av), uid: typeof o.uid === 'string' && UID_RE.test(o.uid) ? o.uid : '', msgs, rd: Number.isFinite(o.rd) ? o.rd : 0, bl: o.bl ? 1 : 0, ba: Number.isFinite(o.ba) ? o.ba : 0 };
}
function parseDoc(d) {
  const out = new Map();
  const j = d && d.fields && d.fields.data && d.fields.data.stringValue;
  if (!j) return out;
  let o; try { o = JSON.parse(j); } catch { return out; }
  for (const [fb, th] of Object.entries(o && typeof o === 'object' ? o : {})) {
    if (!FB_RE.test(fb)) continue;
    const t = cleanThread(th);
    if (t) out.set(fb, t);
  }
  return out;
}
const lastT = (th) => (th.msgs.length ? th.msgs[th.msgs.length - 1].t : 0);
function trimThreads(threads) {
  if (threads.size <= THREADS_MAX) return;
  // drop the quietest conversations, but never a block (a block must hold)
  const order = [...threads.entries()].filter(([, th]) => !th.bl).sort((a, b) => lastT(a[1]) - lastT(b[1]));
  for (const [fb] of order) { if (threads.size <= THREADS_MAX) break; threads.delete(fb); }
  const bl = [...threads.entries()].filter(([, th]) => th.bl);
  if (bl.length > BLOCKS_MAX) { bl.sort((a, b) => a[1].ba - b[1].ba); for (const [fb] of bl.slice(0, bl.length - BLOCKS_MAX)) threads.delete(fb); }
}
// the stored JSON, made smaller until it fits DOC_BYTES_MAX (long non-Latin lines are 2-4 bytes a character):
// fewer lines per conversation first, then the quietest conversations
export function docJson(threads) {
  const enc = () => { const o = {}; for (const [peer, th] of threads) o[peer] = th; return JSON.stringify(o); };
  let j = enc(), cap = MSGS_MAX;
  while (Buffer.byteLength(j, 'utf8') > DOC_BYTES_MAX && cap > 5) {
    cap = Math.floor(cap * 0.7);
    for (const th of threads.values()) if (th.msgs.length > cap) th.msgs.splice(0, th.msgs.length - cap);
    j = enc();
  }
  while (Buffer.byteLength(j, 'utf8') > DOC_BYTES_MAX) {
    const q = [...threads.entries()].filter(([, th]) => !th.bl && th.msgs.length).sort((a, b) => lastT(a[1]) - lastT(b[1]))[0];
    if (!q) break;
    threads.delete(q[0]);
    j = enc();
  }
  return j;
}
function capMsgs(th) { th.msgs.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)); if (th.msgs.length > MSGS_MAX) th.msgs.splice(0, th.msgs.length - MSGS_MAX); }
// merge `from` (a stored copy) into `into` (the live one): lines by id, the newest card, read time and block by the latest
function mergeThreads(into, from) {
  for (const [fb, a] of from) {
    const b = into.get(fb);
    if (!b) { into.set(fb, a); continue; }
    const have = new Set(b.msgs.map(m => m.id));
    for (const m of a.msgs) if (!have.has(m.id)) b.msgs.push(m);
    capMsgs(b);
    b.rd = Math.max(b.rd, a.rd);
    if (a.ba > b.ba) { b.bl = a.bl; b.ba = a.ba; }
    if (!b.name && a.name) b.name = a.name;
    if (!b.av && a.av) b.av = a.av;
    if (!b.uid && a.uid) b.uid = a.uid;
  }
  trimThreads(into);
}
const unreadOf = (th) => { let n = 0; for (const m of th.msgs) if (!m.f && m.t > th.rd) n++; return n; };

// store: { doc(path) -> rawDoc|null, patch(path, fields) } or null (memory only)
// known(fb) -> Promise<bool>: does this account exist (else nobody can write a document for a made-up id)
export function createDm({ now = () => Date.now(), store = null, log = () => {}, known = async () => true } = {}) {
  const users = new Map();   // fb -> { threads: Map, dirty, used, loaded: Promise }
  const rate = new Map();    // fb -> [send times]
  let seq = 0;
  function user(fb) {
    let u = users.get(fb);
    if (!u) {
      u = { threads: new Map(), dirty: false, used: now(), loaded: null };
      u.loaded = !store ? Promise.resolve() : Promise.resolve().then(() => store.doc(DM_PREFIX + fb)).then((d) => { mergeThreads(u.threads, parseDoc(d)); u.had = !!d; }).catch((e) => { log('dm load', e); if (users.get(fb) === u) users.delete(fb); throw e; });
      users.set(fb, u);
    }
    u.used = now();
    return u.loaded.then(() => u);
  }
  function threadOf(u, fb) {
    let th = u.threads.get(fb);
    if (!th) { th = { name: '', av: '', uid: '', msgs: [], rd: 0, bl: 0, ba: 0 }; u.threads.set(fb, th); }
    return th;
  }
  const card = (fb, th) => ({ fb, name: th.name || '', av: th.av || null, uid: th.uid || '' });

  async function list(me) {
    const u = await user(me.fb);
    const threads = [], blocked = [];
    let unread = 0;
    for (const [fb, th] of u.threads) {
      if (th.bl) blocked.push(fb);
      if (!th.msgs.length) continue;
      const m = th.msgs[th.msgs.length - 1];
      const n = th.bl ? 0 : unreadOf(th);
      unread += n;
      threads.push(Object.assign(card(fb, th), { last: { t: m.t, text: m.x, me: !!m.f }, unread: n }));
    }
    threads.sort((a, b) => b.last.t - a.last.t);
    return { threads, unread, blocked };
  }
  // the lines with `fb`; reading marks them read
  async function thread(me, fb) {
    if (!FB_RE.test(String(fb)) || fb === me.fb) return { error: 400 };
    const u = await user(me.fb);
    const th = u.threads.get(fb);
    if (!th) return { peer: { fb, name: '', av: null, uid: '' }, msgs: [], blocked: false };
    const last = lastT(th);
    if (last > th.rd) { th.rd = last; u.dirty = true; }
    return { peer: card(fb, th), msgs: th.msgs.map(m => ({ t: m.t, text: m.x, me: !!m.f })), blocked: !!th.bl };
  }
  // send `text` from me (a verified ticket: fb, uid, name, av) to `to`; hint = the sender's idea of the receiver's card
  async function send(me, to, text, hint) {
    to = String(to || '');
    if (!FB_RE.test(to) || to === me.fb) return { error: 400, msg: 'Geçersiz oyuncu.' };
    text = dmClean(text);
    if (!text) return { error: 400, msg: 'Boş mesaj.' };
    const t = now();
    const a = (rate.get(me.fb) || []).filter(x => t - x < 60000);
    if (a.length && t - a[a.length - 1] < 800) return { error: 429, msg: 'Biraz yavaş yaz.' };
    if (a.filter(x => t - x < 30000).length >= 10) return { error: 429, msg: 'Çok hızlı yazıyorsun; birkaç saniye bekle.' };
    if (a.length >= 30) return { error: 429, msg: 'Çok fazla mesaj gönderdin; biraz bekle.' };
    a.push(t); rate.set(me.fb, a);   // (counted before any lookup: a refused send still costs the sender a turn)
    const mine = await user(me.fb);
    const myTh = mine.threads.get(to);
    if (myTh && myTh.bl) return { error: 403, msg: 'Bu oyuncuyu engelledin.' };
    if (!myTh || !myTh.msgs.length) { if (!(await known(to))) return { error: 404, msg: 'Oyuncu bulunamadı.' }; }
    const theirs = await user(to);
    const theirTh = theirs.threads.get(me.fb);
    if (theirTh && theirTh.bl) return { error: 403, msg: 'Bu oyuncu mesaj almıyor.' };
    const id = t.toString(36) + '-' + (++seq).toString(36) + '-' + me.fb.slice(0, 6);
    const th1 = threadOf(mine, to);
    th1.msgs.push({ id, t, f: 1, x: text }); capMsgs(th1); th1.rd = Math.max(th1.rd, t);
    if (hint && typeof hint === 'object') { const n = cleanName(hint.name), v = cleanAv(hint.av); if (n && !th1.name) th1.name = n; if (v && !th1.av) th1.av = v; }
    const th2 = threadOf(theirs, me.fb);
    th2.msgs.push({ id, t, f: 0, x: text }); capMsgs(th2);
    th2.name = cleanName(me.name) || th2.name; th2.av = cleanAv(me.av) || th2.av; if (UID_RE.test(String(me.uid || ''))) th2.uid = me.uid;
    trimThreads(mine.threads); trimThreads(theirs.threads);
    mine.dirty = theirs.dirty = true;
    return { m: { t, text, me: true }, push: { type: 'dm', from: { fb: me.fb, uid: me.uid || '', name: cleanName(me.name), av: cleanAv(me.av) || null }, t, text } };
  }
  // the receiver's card as the sender sees it, refreshed from the receiver's own ticket when they are around
  async function seenCard(c) {
    if (!c || !FB_RE.test(String(c.fb))) return;
    const u = users.get(c.fb);
    if (!u) return;
    await u.loaded;
    for (const [peer] of u.threads) {
      const pu = users.get(peer);
      const th = pu && pu.threads.get(c.fb);
      if (!th) continue;
      const n = cleanName(c.name), v = cleanAv(c.av);
      if ((n && th.name !== n) || (v && th.av !== v)) { if (n) th.name = n; if (v) th.av = v; pu.dirty = true; }
    }
  }
  async function block(me, fb, on) {
    if (!FB_RE.test(String(fb)) || fb === me.fb) return { error: 400 };
    const t = now(), key = 'b:' + me.fb;
    const a = (rate.get(key) || []).filter(x => t - x < 60000);
    if (a.length >= 20) return { error: 429, msg: 'Biraz bekle.' };
    a.push(t); rate.set(key, a);
    const u = await user(me.fb);
    if (!u.threads.has(fb)) {
      if (!on) return { blocked: false };
      if (!(await known(fb))) return { error: 404, msg: 'Oyuncu bulunamadı.' };
    }
    const th = threadOf(u, fb);
    th.bl = on ? 1 : 0; th.ba = now();
    trimThreads(u.threads);
    u.dirty = true;
    return { blocked: !!th.bl };
  }
  // write every changed document (read + merge first); drop accounts not used for IDLE_MS that have nothing to write
  async function flush() {
    if (!store) { for (const [fb, u] of users) if (now() - u.used > IDLE_MS) users.delete(fb); return; }
    const jobs = [];
    for (const [fb, u] of users) {
      if (!u.dirty) { if (now() - u.used > IDLE_MS) users.delete(fb); continue; }
      u.dirty = false;
      jobs.push(Promise.resolve().then(() => store.doc(DM_PREFIX + fb)).then((d) => {
        mergeThreads(u.threads, parseDoc(d));
        return store.patch(DM_PREFIX + fb, { data: { stringValue: docJson(u.threads) }, at: { timestampValue: new Date(now()).toISOString() } });
      }).catch((e) => { u.dirty = true; log('dm save', e); }));
    }
    await Promise.all(jobs);
  }
  function sweepRate() { const t = now(); for (const [fb, a] of rate) if (!a.length || t - a[a.length - 1] > 60000) rate.delete(fb); }
  return { list, thread, send, block, flush, seenCard, sweepRate, _users: users };
}
