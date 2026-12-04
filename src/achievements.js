// Aevum - player achievements and recent form (pure logic, no DOM, no i18n at import time).
// Computed from pub.s (src/profile.js readPublic) and optional playerInfo extras ({ mp, rr, rt }).
// UI passes all string names through tr().

export const TIER_IDS = ['bronze', 'silver', 'gold', 'legend'];
export const TIER_NAMES = ['Bronz', 'Gümüş', 'Altın', 'Efsane'];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const int = (v) => Math.floor(num(v));

function gatheredSum(s) {
  const g = s && s.stats && typeof s.stats === 'object' ? s.stats.gathered : null;
  if (!g || typeof g !== 'object') return 0;
  return int(g.food) + int(g.wood) + int(g.stone) + int(g.gold);
}

function statOf(s, key) {
  const st = s && s.stats && typeof s.stats === 'object' ? s.stats : null;
  return st ? int(st[key]) : 0;
}

// 10 tracks x 4 tiers = 40 achievements.
// (owner 2026-12-04: "bu başarımlar bu kadar kolay alınmaması lazım") thresholds were raised from the real totals of
// the most active players: a new player still gets the first Bronz tiers within a few matches, today's busiest players
// sit around Gümüş / Altın, and Efsane takes hundreds of hours. Every icon key is a painted icon in src/icons.js IMG_ICONS.
export const ACHIEVEMENT_TRACKS = [
  {
    id: 'games',
    name: 'Savaş Gazisi',
    sub: 'Oynanan maç',
    icon: 'b-barracks',
    unit: 'count',
    thresholds: [5, 50, 200, 600],
    value: (s) => int(s && s.games),
  },
  {
    id: 'wins',
    name: 'Muzaffer',
    sub: 'Galibiyet',
    icon: 'u-knight',
    unit: 'count',
    thresholds: [3, 30, 120, 400],
    value: (s) => int(s && s.wins),
  },
  {
    id: 'kills',
    name: 'Savaşçı',
    sub: 'Öldürülen düşman',
    icon: 'u-swordsman',
    unit: 'count',
    thresholds: [100, 2000, 10000, 40000],
    value: (s) => statOf(s, 'kills'),
  },
  {
    id: 'gathered',
    name: 'Hazine Ustası',
    sub: 'Toplanan kaynak',
    icon: 'b-storage',
    unit: 'count',
    thresholds: [50000, 1000000, 8000000, 30000000],
    value: (s) => gatheredSum(s),
  },
  {
    id: 'buildings',
    name: 'Baş Mimar',
    sub: 'İnşa edilen bina',
    icon: 'b-towncenter',
    unit: 'count',
    thresholds: [50, 1000, 5000, 15000],
    value: (s) => statOf(s, 'buildingsBuilt'),
  },
  {
    id: 'techs',
    name: 'Bilgin',
    sub: 'Araştırılan teknoloji',
    icon: 'b-university',
    unit: 'count',
    thresholds: [20, 300, 1500, 4000],
    value: (s) => statOf(s, 'techs'),
  },
  {
    id: 'razed',
    name: 'Kuşatmacı',
    sub: 'Yıkılan düşman binası',
    icon: 'u-catapult',
    unit: 'count',
    thresholds: [20, 400, 2500, 8000],
    value: (s) => statOf(s, 'razed'),
  },
  {
    id: 'maxAge',
    name: 'Çağlar Fatihi',
    sub: 'Sanayi Çağına ulaşılan maç',
    icon: 'c-ageup',
    unit: 'count',
    thresholds: [1, 10, 40, 120],
    // a pub written before 0.9.23 has no lastAge: count its best age as one match
    value: (s) => Math.max(int(s && s.lastAge), int(s && s.maxAge) >= 4 ? 1 : 0),
  },
  {
    id: 'time',
    name: 'Kıdemli',
    sub: 'Toplam süre',
    icon: 'b-castle',
    unit: 'time',
    thresholds: [7200, 90000, 360000, 1080000],   // 2 h, 25 h, 100 h, 300 h
    value: (s) => int(s && s.totalTime),
  },
  {
    id: 'mp',
    name: 'Meydan Okuyan',
    sub: 'Çok oyunculu maç',
    icon: 'b-academy',
    unit: 'count',
    thresholds: [3, 30, 120, 400],
    value: (s, extra) => Math.max(int(s && s.mp), int(extra && extra.mp)),
  },
];

// Compute every achievement track for public totals `s` and optional server `extra` ({ mp, rr, rt }).
// -> [{ id, name, sub, icon, unit, tier (0..4), tierId, tierName, tiers: [{ id, name, need }], value, next: { tier, id, name, need, remain, frac } | null }]
export function achievements(s, extra) {
  const safeS = s && typeof s === 'object' ? s : null;
  const safeExtra = extra && typeof extra === 'object' ? extra : null;
  return ACHIEVEMENT_TRACKS.map((tr) => {
    const value = Math.max(0, tr.value(safeS, safeExtra));
    const tiers = tr.thresholds.map((need, i) => ({ id: TIER_IDS[i], name: TIER_NAMES[i], need }));
    let tier = 0;
    for (let i = 0; i < tiers.length; i++) {
      if (value >= tiers[i].need) tier = i + 1;
      else break;
    }
    let next = null;
    if (tier < tiers.length) {
      const target = tiers[tier];
      const frac = target.need > 0 ? Math.max(0, Math.min(1, value / target.need)) : 0;
      next = {
        tier: tier + 1,
        id: target.id,
        name: target.name,
        need: target.need,
        remain: Math.max(1, target.need - value),
        frac,
      };
    }
    return {
      id: tr.id,
      name: tr.name,
      sub: tr.sub,
      icon: tr.icon,
      unit: tr.unit,
      tier,
      tierId: tier > 0 ? TIER_IDS[tier - 1] : null,
      tierName: tier > 0 ? TIER_NAMES[tier - 1] : null,
      tiers,
      value,
      next,
    };
  });
}

// -> { earned, total } across a computed achievement list
export function achievementTotals(list) {
  let earned = 0, total = 0;
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !Array.isArray(a.tiers)) continue;
    earned += Math.max(0, Math.min(a.tiers.length, int(a.tier)));
    total += a.tiers.length;
  }
  return { earned, total };
}

// Pick the closest unfinished achievement tier (highest progress fraction; ties prefer a lower tier, then track order).
// -> achievement item or null when all tracks are maxed (or list is empty)
export function nextGoal(list) {
  let best = null;
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !a.next || typeof a.next.frac !== 'number' || !Number.isFinite(a.next.frac)) continue;
    if (!best) { best = a; continue; }
    const diff = a.next.frac - best.next.frac;
    if (diff > 1e-9) best = a;
    else if (Math.abs(diff) <= 1e-9 && (a.next.tier | 0) < (best.next.tier | 0)) best = a;
  }
  return best;
}

// Last up to 10 matches (newest first) -> { pips (newest first), wins, losses, abandoned, bestStreak, currentStreak }
const VALID_RES = new Set(['won', 'lost', 'abandoned']);
export function recentForm(records) {
  const pips = [];
  let wins = 0, losses = 0, abandoned = 0;
  if (Array.isArray(records)) {
    for (const r of records) {
      if (pips.length >= 10) break;
      const res = r && typeof r.result === 'string' && VALID_RES.has(r.result) ? r.result : null;
      if (!res) continue;
      pips.push(res);
      if (res === 'won') wins++;
      else if (res === 'lost') losses++;
      else abandoned++;
    }
  }
  let bestStreak = 0, run = 0;
  for (const res of pips) {
    if (res === 'won') { run++; if (run > bestStreak) bestStreak = run; }
    else run = 0;
  }
  let currentStreak = 0;
  for (const res of pips) {
    if (res === 'won') currentStreak++;
    else break;
  }
  return { pips, wins, losses, abandoned, bestStreak, currentStreak };
}

export default { TIER_IDS, TIER_NAMES, ACHIEVEMENT_TRACKS, achievements, achievementTotals, nextGoal, recentForm };
