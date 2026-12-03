// Aevum - player level and rank from TP (points). Pure data, display only: TP itself is verified by the server.
// Level n needs 5 * n * (n - 1) TP in total: 2 -> 10, 3 -> 30, 4 -> 60, 5 -> 100, 10 -> 450, 20 -> 1900.
import { tr } from './i18n.js';
export const RANKS = ['Acemi', 'Er', 'Onbaşı', 'Çavuş', 'Teğmen', 'Yüzbaşı', 'Binbaşı', 'Albay', 'General', 'Mareşal', 'İmparator'].map((r) => tr(r));
export const tpForLevel = (n) => 5 * n * (n - 1);
// -> {level, rank, tp, cur (TP into this level), need (TP of this level), next (TP total of the next level), frac 0..1}
export function levelOf(tp) {
  tp = Math.max(0, Math.floor(Number(tp) || 0));
  let level = 1;
  while (level < 999 && tpForLevel(level + 1) <= tp) level++;
  const base = tpForLevel(level), next = tpForLevel(level + 1);
  const rank = RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 2))];
  return { level, rank, tp, cur: tp - base, need: next - base, next, frac: (tp - base) / (next - base) };
}

// Skill rating ("Rank puanı") tiers — verified and stored on the server (srv/ranks.mjs).
export const PLACEMENT_MATCHES = 10;
export const SKILL_TIERS = [
  { id: 'bronz', name: 'Bronz', min: 0, max: 1099 },
  { id: 'gumus', name: 'Gümüş', min: 1100, max: 1249 },
  { id: 'altin', name: 'Altın', min: 1250, max: 1399 },
  { id: 'elmas', name: 'Elmas', min: 1400, max: 1599 },
  { id: 'efsane', name: 'Efsane', min: 1600, max: Infinity },
];
const TIER_BY_ID = Object.fromEntries(SKILL_TIERS.map((t) => [t.id, t]));
export function tierOf(rating) {
  const v = Math.max(0, Math.floor(Number(rating) || 0));
  const t = v < 1100 ? SKILL_TIERS[0] : v < 1250 ? SKILL_TIERS[1] : v < 1400 ? SKILL_TIERS[2] : v < 1600 ? SKILL_TIERS[3] : SKILL_TIERS[4];
  return Object.assign({}, t, { label: tr(t.name) });
}
export function tierById(id) {
  const t = typeof id === 'string' && Object.hasOwn(TIER_BY_ID, id) ? TIER_BY_ID[id] : null;
  return t ? Object.assign({}, t, { label: tr(t.name) }) : null;
}
