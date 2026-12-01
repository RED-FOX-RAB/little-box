// Multiplayer catch-up with a time budget (NetSession.advance(game, dt, budgetMs)): node test/net-budget-test.mjs
// Host + joiner over a lossless in-memory hub, real Game sims. The joiner is a "slow PC": every sim tick costs it
// wall-clock time. Checked: the budget changes only how many ticks a frame runs (the same state as the same match
// without a budget), a backlog after a hitch is caught up in shorter frames where the PC can afford it, a PC that
// only just keeps up is not slowed down, and without a budget advance() runs up to 6 ticks per call as before.
import { NetSession, STEP } from '../src/net/session.js';
import { Game } from '../src/sim/game.js';

let failed = 0;
const ok = (c, msg) => { if (c) console.log('  ok   ' + msg); else { failed++; console.log('  FAIL ' + msg); } };
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

async function match({ budget, cost, render, hitchAt, hitchMs, seconds, lat = 30 }) {
  // one wall clock for both PCs (ms); the hub delivers after 30 ms
  const W = { t: 0, timers: [], id: 1 };
  const clock = { now: () => W.t, setInterval: (fn, ms) => { const h = W.id++; W.timers.push({ h, fn, ms, at: W.t + ms }); return h; }, clearInterval: (h) => { W.timers = W.timers.filter((x) => x.h !== h); } };
  const hub = { peers: [], q: [] };
  class T {
    constructor(id) { this.id = id; this.h = new Map(); this.pf = []; }
    async connect() { for (const o of hub.peers) o._peers({ joined: [this.id], left: [] }); hub.peers.push(this); }
    _peers(ch) { ch.peers = hub.peers.filter((o) => o !== this).map((o) => o.id); for (const f of this.pf) f(ch); }
    send(topic, data) { const s = JSON.stringify(data); for (const o of hub.peers) if (o !== this) hub.q.push({ to: o, from: this.id, topic, data: JSON.parse(s), at: W.t + lat }); }
    on(topic, fn) { if (!this.h.has(topic)) this.h.set(topic, []); this.h.get(topic).push(fn); }
    peers() { return hub.peers.filter((o) => o !== this).map((o) => o.id); }
    onPeers(fn) { this.pf.push(fn); }
    close() {}
  }
  const pump = async () => {
    const due = hub.q.filter((m) => m.at <= W.t); hub.q = hub.q.filter((m) => m.at > W.t);
    for (const m of due) for (const f of m.to.h.get(m.topic) || []) f(m.data, m.from);
    for (const x of W.timers.slice()) while (x.at <= W.t && W.timers.includes(x)) { x.at += x.ms; x.fn(); }
    await flush();
  };
  const S = [new NetSession(new T('host'), { clock, name: 'Host' }), new NetSession(new T('slow'), { clock, name: 'Slow' })];
  const start = [null, null], stalls = [0, 0]; let desync = 0;
  S.forEach((s, i) => { s.on('start', (d) => { start[i] = d; }); s.on('stall', () => stalls[i]++); s.on('desync', () => desync++); });
  const code = await S[0].host(); let joined = false; S[1].join(code).then(() => { joined = true; });
  for (let i = 0; i < 400 && !joined; i++) { W.t += 25; await pump(); }
  S[0].addAI(2, 'hard'); S[0].setSettings({ mapSize: 96, seed: 31337, startRes: 'high' }); S[1].setReady(true);
  for (let i = 0; i < 40; i++) { W.t += 25; await pump(); }
  S[0].start();
  for (let i = 0; i < 400 && !(start[0] && start[1]); i++) { W.t += 25; await pump(); }
  if (!start[0] || !start[1]) throw new Error('match did not start');
  const games = start.map((d) => new Game(Object.assign({}, d.cfg)));
  // the slow PC: each tick takes `cost` ms of wall clock (the shared clock moves while it computes)
  const hashAt = new Map(), hostAt = new Map();
  const upd = games[1].update.bind(games[1]); games[1].update = (dt) => { W.t += cost; const r = upd(dt); if (games[1].tick % 30 === 0) hashAt.set(games[1].tick, games[1].hash() >>> 0); return r; };
  const updH = games[0].update.bind(games[0]); games[0].update = (dt) => { const r = updH(dt); if (games[0].tick % 30 === 0) hostAt.set(games[0].tick, games[0].hash() >>> 0); return r; };
  // host: a steady 60 fps. slow PC: its frame lasts as long as its sim ticks + render took.
  const frames = []; let hostNext = W.t, hitched = false; const t0 = W.t, tick0 = S[1].tick;
  let last = W.t - 16;
  while (W.t - t0 < seconds * 1000) {
    const begin = W.t;
    if (!hitched && hitchAt != null && begin - t0 >= hitchAt) { hitched = true; W.t += hitchMs; }   // (a long task on the slow PC: nothing of it runs)
    while (hostNext <= W.t) { S[0].advance(games[0], 1 / 60); hostNext += 1000 / 60; }
    await pump();
    const dt = Math.min((W.t - last) / 1000, 0.5); last = W.t;
    const a = W.t, n = S[1].advance(games[1], dt, budget);
    W.t += render;
    frames.push({ at: a - t0, steps: n, ms: W.t - a, backlog: S[1]._acc / STEP, lag: S[0].tick - S[1].tick });
    await pump();
    if (W.t === begin) W.t += 1;
  }
  return { frames, hashAt, hostAt, tick0, stalls, desync, secs: (W.t - t0) / 1000, S };
}
const after = (r, at) => r.frames.filter((f) => f.at >= at);
const caughtUp = (r, at) => { const f = after(r, at).find((x) => x.backlog < 1 && x.steps < 6 && x.lag <= 12); return f ? f.at - at : Infinity; };

const hashesEqual = (X, Y) => { let n = 0, same = true; for (const [t, h] of X.hashAt) if (Y.hashAt.has(t)) { n++; if (Y.hashAt.get(t) !== h) same = false; } return { n, same }; };
const line = (r, at) => after(r, at).slice(0, 9).map((f) => f.ms + '(' + f.steps + ')').join(' ');
const mx = (l) => Math.max(...l.map((f) => f.ms));

console.log('A mid PC (3 ms per tick, 20 ms render) on a slow connection (300 ms: commands run far ahead), a 500 ms hitch after 6 s');
{
  const base = { cost: 3, render: 20, hitchAt: 6000, hitchMs: 500, seconds: 14, lat: 300 };
  const A = await match({ ...base, budget: 0 }), B = await match({ ...base, budget: 12 });
  ok(A.desync === 0 && B.desync === 0, 'no desync with or without the budget');
  ok(Math.abs(A.S[1].tick - B.S[1].tick) <= 6, 'both runs end at about the same tick (' + A.S[1].tick + ' / ' + B.S[1].tick + '): the budget loses no game time');
  const e = hashesEqual(A, B);
  ok(e.n >= 10 && e.same, 'the slow PC\'s state is the same every 30 ticks in both runs (' + e.n + ' points, hitch and catch-up included)');
  const h = hashesEqual(B, { hashAt: B.hostAt });
  ok(h.n >= 10 && h.same, 'and the same as the host\'s (' + h.n + ' points)');
  console.log('   frames after the hitch, ms (ticks):  before  ' + line(A, 6000));
  console.log('                                        budget  ' + line(B, 6000));
  const fa = after(A, 6000), fb = after(B, 6000);
  ok(fa[0].steps === 6 && fb[0].steps === 6, 'the frame right after the hitch runs 6 ticks in both (its own time is owed)');
  ok(fa[1].steps === 6 && fa[2].steps >= 5, 'before: the next frames run 5-6 ticks again');
  ok(mx(fb.slice(1, 9)) < mx(fa.slice(1, 9)) && fb.slice(1, 9).every((f) => f.steps <= 4), 'with the budget they are shorter (longest ' + mx(fa.slice(1, 9)) + ' ms -> ' + mx(fb.slice(1, 9)) + ' ms)');
  const ca = caughtUp(A, 6000), cb = caughtUp(B, 6000);
  ok(cb < Infinity && cb <= ca + 150, 'caught up ' + cb.toFixed(0) + ' ms after the hitch (before: ' + ca.toFixed(0) + ' ms)');
  ok(A.stalls[0] === B.stalls[0], 'the host does not wait more often (' + A.stalls[0] + ' / ' + B.stalls[0] + ')');
}

console.log('A slow PC (10 ms per tick) on a normal connection (30 ms)');
{
  const base = { cost: 10, render: 20, hitchAt: 6000, hitchMs: 500, seconds: 12, lat: 30 };
  const A = await match({ ...base, budget: 0 }), B = await match({ ...base, budget: 12 });
  console.log('   frames after the hitch, ms (ticks):  before  ' + line(A, 6000));
  console.log('                                        budget  ' + line(B, 6000));
  ok(line(A, 6000) === line(B, 6000) && A.S[1].tick === B.S[1].tick, 'nothing changes: the lockstep itself drops the backlog here, and a slow PC is owed its ticks');
  const e = hashesEqual(A, B); ok(e.n >= 8 && e.same, 'same state (' + e.n + ' points)');
}

console.log('A PC at its limit (25 ms per tick, 20 ms render)');
{
  const lim = { cost: 25, render: 20, hitchAt: null, hitchMs: 0, seconds: 12 };
  const C = await match({ ...lim, budget: 0 }), D = await match({ ...lim, budget: 12 });
  const rate = (r) => (r.S[1].tick - r.tick0) / r.secs;
  console.log('   ticks per second: before ' + rate(C).toFixed(1) + ', with the budget ' + rate(D).toFixed(1));
  ok(rate(D) >= rate(C) - 0.2, 'the budget does not slow down a PC that only just keeps up');
  ok(C.stalls[0] === D.stalls[0], 'and the host waits for it no more often (' + C.stalls[0] + ' / ' + D.stalls[0] + ')');
}
console.log(failed ? `\n${failed} FAILED` : '\nALL OK');
process.exit(failed ? 1 : 0);
