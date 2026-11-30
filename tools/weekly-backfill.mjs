// Aevum - fill the weekly top players board (srv/weekly.mjs, Firestore serverState/weekly) from the match history
// players already have (users/{fb}/matches), so the board is not empty right after it shipped. One-off owner tool.
//   node tools/weekly-backfill.mjs [--dry]
// TP per match as the server grants it: won 3, lost 1, nothing for abandoned or matches under 5 minutes. Each Turkey
// day is capped at the board's daily cap, and a player's week never exceeds the TP in their signed ledger.
// The running server merges this document (per day, max) on its next save, so nothing it counted is lost.
// Costs about one Firestore read per stored match plus two per player. Needs ~/.aevum/firebase-sa.json (never commit it).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createSaStore } from '../srv/firestore-sa.mjs';
import { WEEKLY_DOC, MAX_PLAYERS, DAILY_CAP_TP, dayOf, windowDays } from '../srv/weekly.mjs';

const DRY = process.argv.includes('--dry');
const saPath = process.env.AEVUM_SA || path.join(os.homedir(), '.aevum', 'firebase-sa.json');
const st = createSaStore({ sa: JSON.parse(fs.readFileSync(saPath, 'utf8')) });
const now = Date.now(), valid = windowDays(now);
const TP_WIN = 3, TP_LOSS = 1, MIN_S = 300;

const docs = await st.query('matches', { allDescendants: true, fields: ['j', 'e'] });
const by = new Map();   // fb -> {days, last, name}
for (const d of docs) {
  const parts = d.name.split('/'), fb = parts[parts.length - 3];
  let r; try { r = JSON.parse(d.fields.j.stringValue); } catch { continue; }
  const t = Number(r.endedAt) || 0, day = dayOf(t);
  if (!valid.has(day) || t > now) continue;
  const tp = r.result === 'won' ? TP_WIN : r.result === 'lost' ? TP_LOSS : 0;
  if (!tp || !((Number(r.gameTime) || 0) >= MIN_S)) continue;
  const p = by.get(fb) || { days: {}, last: 0, name: '' };
  p.days[day] = Math.min(DAILY_CAP_TP, (p.days[day] || 0) + tp);
  if (t > p.last) { p.last = t; const me = (r.players || [])[r.me | 0]; if (me && me.name) p.name = String(me.name); }
  by.set(fb, p);
}
const sum = (p) => Object.values(p.days).reduce((a, b) => a + b, 0);
const list = [...by.entries()].sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, MAX_PLAYERS);

const ledgerTp = (s) => { try { const o = JSON.parse(Buffer.from(String(s).split('.')[0], 'base64url').toString('utf8')); return Number.isInteger(o.tp) ? o.tp : null; } catch { return null; } };
const out = {};
for (const [fb, p] of list) {
  const [prof, led] = await Promise.all([st.doc('profiles/' + fb).catch(() => null), st.doc('users/' + fb + '/meta/tp').catch(() => null)]);
  const cap = ledgerTp(led && led.fields && led.fields.s && led.fields.s.stringValue);
  if (cap === 0) continue;
  let left = cap == null ? Infinity : cap;
  const days = {};
  for (const d of Object.keys(p.days).sort().reverse()) { const v = Math.min(p.days[d], left); if (v > 0) { days[d] = v; left -= v; } }
  if (!Object.keys(days).length) continue;
  const f = (prof && prof.fields) || {};
  const name = (f.name && f.name.stringValue) || p.name || 'Oyuncu', av = (f.avatar && f.avatar.stringValue) || '';
  out[fb] = { n: name.slice(0, 24), a: av, d: days, t: Math.trunc(p.last) };
}

// merge with what the server already stored: per day the larger value wins, the server's guards are kept
const cur = await st.doc(WEEKLY_DOC).catch(() => null);
let stored = {}; try { stored = JSON.parse(cur && cur.fields && cur.fields.data && cur.fields.data.stringValue || '{}').p || {}; } catch { stored = {}; }
const merged = { ...stored };
for (const [fb, rec] of Object.entries(out)) {
  const s = merged[fb];
  if (!s) { merged[fb] = rec; continue; }
  const days = { ...(s.d || {}) };
  for (const [d, v] of Object.entries(rec.d)) days[d] = Math.max(days[d] | 0, v);
  merged[fb] = { ...s, d: days, n: s.n || rec.n, a: s.a || rec.a };
}
const top = Object.entries(merged).map(([fb, r]) => [r.n, Object.entries(r.d).filter(([d]) => valid.has(d)).reduce((a, [, v]) => a + v, 0)]).sort((a, b) => b[1] - a[1]);
console.log(`matches read ${docs.length}, players with TP this week ${Object.keys(out).length}, on the board ${top.length}`);
for (const [n, tp] of top.slice(0, 20)) console.log(String(tp).padStart(4) + ' TP  ' + n);
if (DRY) { console.log('(dry run: nothing written)'); process.exit(0); }
await st.patch(WEEKLY_DOC, { data: { stringValue: JSON.stringify({ v: 1, p: merged }) }, at: { timestampValue: new Date().toISOString() } });
console.log('written to ' + WEEKLY_DOC);
