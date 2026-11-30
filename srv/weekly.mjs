// Aevum - weekly top players leaderboard (rolling last 7 days, Turkey time UTC+3).
// Pure node (no npm deps); loaded by server.js, tested by test/weekly-test.mjs.
//
// Only the server calls add() when it grants/signs TP (POST /mp/tp/claim): client numbers are never trusted.
// Persisted in one Firestore document (serverState/weekly) through the existing service-account store
// (srv/firestore-sa.mjs doc/patch), bounded to MAX_PLAYERS so the document stays small (< 100 KB).
export const WINDOW_DAYS = 7;
export const MAX_PLAYERS = 500;
export const TOP_LIMIT = 50;
export const CACHE_MS = 60 * 1000;
export const HOURLY_CAP_TP = 24;
export const HOURLY_CAP_MS = 3600 * 1000;
export const WEEKLY_DOC = 'serverState/weekly';

const FB_RE = /^[A-Za-z0-9]{1,128}$/;
const AV_RE = /^[a-z0-9-]{1,24}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const cleanName = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 20) : '');
const cleanAv = (s) => (typeof s === 'string' && AV_RE.test(s) ? s : '');

// calendar day in Turkey time (UTC+3), matching srv/stats.mjs
export const dayOf = (t) => new Date(t + 3 * 3600 * 1000).toISOString().slice(0, 10);

// the Set of valid YYYY-MM-DD day keys for the rolling WINDOW_DAYS window ending at `t`
export function windowDays(t) {
  const s = new Set();
  for (let i = 0; i < WINDOW_DAYS; i++) s.add(dayOf(t - i * 86400000));
  return s;
}

// store: {doc(path) -> rawDoc|null, patch(path, fields) -> Promise} or null
export function createWeekly({ now = () => Date.now(), store = null, log = () => {}, hourlyCap = HOURLY_CAP_TP } = {}) {
  const players = new Map();   // fb -> { name, av, days: { 'YYYY-MM-DD': tp }, last }
  const hourly = new Map();    // fb -> [{ t, pts }] (server-side hourly gain cap per account)
  let dirty = false, loadOk = !store, loadP = null;
  let cache = null;            // { day, t, limit, out }

  function sumDays(days, valid) {
    let total = 0;
    for (const [d, v] of Object.entries(days)) {
      if (valid.has(d) && v > 0) total += v;
    }
    return total;
  }

  function prune(t) {
    const valid = windowDays(t);
    const totals = [];
    for (const [fb, p] of players) {
      let total = 0;
      for (const d of Object.keys(p.days)) {
        if (!valid.has(d) || !(p.days[d] > 0)) delete p.days[d];
        else total += p.days[d];
      }
      if (total <= 0) players.delete(fb);
      else totals.push([fb, total, p.last || 0]);
    }
    if (totals.length > MAX_PLAYERS) {
      totals.sort((a, b) => (b[1] - a[1]) || (b[2] - a[2]));
      for (let i = MAX_PLAYERS; i < totals.length; i++) players.delete(totals[i][0]);
    }
  }

  function encode() {
    const t = now();
    prune(t);
    const out = {};
    for (const [fb, p] of players) {
      out[fb] = { n: p.name, a: p.av, d: p.days, t: Math.trunc(p.last || 0) };
    }
    return JSON.stringify({ v: 1, p: out });
  }

  function mergeJson(raw) {
    if (typeof raw !== 'string' || !raw) return;
    let obj;
    try { obj = JSON.parse(raw); } catch { return; }
    const map = obj && typeof obj.p === 'object' && obj.p ? obj.p : null;
    if (!map) return;
    const t = now(), valid = windowDays(t);
    for (const [fb, rec] of Object.entries(map)) {
      if (!FB_RE.test(fb) || !rec || typeof rec !== 'object' || !rec.d || typeof rec.d !== 'object') continue;
      const cur = players.get(fb) || { name: '', av: '', days: {}, last: 0 };
      const recLast = Number(rec.t) || 0;
      const recName = cleanName(rec.n);
      const recAv = cleanAv(rec.a);
      if (recName && (!cur.name || recLast >= cur.last)) cur.name = recName;
      if (recAv && (!cur.av || recLast >= cur.last)) cur.av = recAv;
      if (recLast > cur.last) cur.last = recLast;
      for (const [d, v] of Object.entries(rec.d)) {
        const n = Math.trunc(Number(v));
        if (DAY_RE.test(d) && valid.has(d) && n > 0 && n <= 100000) {
          cur.days[d] = Math.max(cur.days[d] | 0, n);
        }
      }
      if (sumDays(cur.days, valid) > 0) {
        if (!cur.name) cur.name = 'Oyuncu';
        players.set(fb, cur);
      }
    }
    prune(t);
    cache = null;
  }

  function load() {
    if (!store) { loadOk = true; return Promise.resolve(true); }
    if (loadP) return loadP;
    loadP = Promise.resolve().then(() => store.doc(WEEKLY_DOC)).then((d) => {
      const s = d && d.fields && d.fields.data && d.fields.data.stringValue;
      if (s) mergeJson(s);
      loadOk = true;
      return true;
    }).catch((e) => {
      log('weekly load', e);
      return false;
    }).finally(() => { loadP = null; });
    return loadP;
  }

  function add(ident, gained) {
    if (!ident || typeof ident.fb !== 'string' || !FB_RE.test(ident.fb)) return false;
    const pts = Math.trunc(Number(gained));
    if (!Number.isFinite(pts) || pts <= 0) return false;
    const t = now(), d = dayOf(t);
    let addPts = pts;
    if (Number.isFinite(hourlyCap) && hourlyCap > 0) {
      const prev = hourly.get(ident.fb);
      const recent = prev ? prev.filter((e) => t - e.t < HOURLY_CAP_MS && t >= e.t) : [];
      let used = 0;
      for (const e of recent) used += e.pts;
      const rem = Math.max(0, hourlyCap - used);
      if (rem <= 0) {
        if (recent.length) hourly.set(ident.fb, recent); else hourly.delete(ident.fb);
        return false;
      }
      addPts = Math.min(pts, rem);
      recent.push({ t, pts: addPts });
      hourly.set(ident.fb, recent);
      if (hourly.size > 10000) {
        for (const [k, arr] of hourly) {
          const kept = arr.filter((e) => t - e.t < HOURLY_CAP_MS && t >= e.t);
          if (kept.length) hourly.set(k, kept); else hourly.delete(k);
        }
      }
    }
    let p = players.get(ident.fb);
    if (!p) { p = { name: 'Oyuncu', av: '', days: {}, last: 0 }; players.set(ident.fb, p); }
    const nm = cleanName(ident.name);
    if (nm) p.name = nm;
    const av = cleanAv(ident.av);
    if (av) p.av = av;
    p.days[d] = (p.days[d] | 0) + addPts;
    p.last = t;
    prune(t);
    dirty = true;
    cache = null;
    return true;
  }

  // refreshes display name / avatar of an already-ranked player (e.g. after rename or avatar change)
  function touch(ident) {
    if (!ident || typeof ident.fb !== 'string') return false;
    const p = players.get(ident.fb);
    if (!p) return false;
    let changed = false;
    const nm = cleanName(ident.name);
    if (nm && nm !== p.name) { p.name = nm; changed = true; }
    const av = cleanAv(ident.av);
    if (av && av !== p.av) { p.av = av; changed = true; }
    if (changed) { dirty = true; cache = null; }
    return changed;
  }

  function top(limit = TOP_LIMIT) {
    const n = Math.max(1, Math.min(TOP_LIMIT, limit | 0));
    const t = now(), d = dayOf(t);
    if (cache && cache.day === d && t - cache.t >= 0 && t - cache.t < CACHE_MS && cache.limit >= n) {
      return { updated: cache.out.updated, players: cache.out.players.slice(0, n) };
    }
    prune(t);
    const valid = windowDays(t);
    const rows = [];
    for (const p of players.values()) {
      const tp = sumDays(p.days, valid);
      if (tp > 0) rows.push({ name: p.name || 'Oyuncu', avatar: p.av || null, tp });
    }
    rows.sort((a, b) => (b.tp - a.tp) || a.name.localeCompare(b.name, 'tr'));
    const out = { updated: t, players: rows.slice(0, TOP_LIMIT) };
    cache = { day: d, t, limit: TOP_LIMIT, out };
    return { updated: out.updated, players: out.players.slice(0, n) };
  }

  async function flush() {
    if (!store || !dirty) return false;
    // read-merge-write: always load & merge from the store first so a failed initial load or a
    // second instance during a rolling deploy never loses stored history; keep dirty if read fails
    const okRead = await load();
    if (!okRead || !loadOk) return false;
    dirty = false;
    try {
      await store.patch(WEEKLY_DOC, {
        data: { stringValue: encode() },
        at: { timestampValue: new Date(now()).toISOString() },
      });
      return true;
    } catch (e) {
      dirty = true;
      log('weekly save', e);
      return false;
    }
  }

  return { add, touch, top, load, flush, encode, mergeJson, _players: players };
}
