// Aevum - pure achievement & recent-form logic tests (src/achievements.js).
// Run: node test/achievements-test.mjs
import {
  TIER_IDS,
  TIER_NAMES,
  ACHIEVEMENT_TRACKS,
  achievements,
  achievementTotals,
  nextGoal,
  recentForm,
} from '../src/achievements.js';

let failed = 0;
const ok = (c, msg) => {
  if (c) console.log('  ok   ' + msg);
  else { failed++; console.log('  FAIL ' + msg); }
  return !!c;
};

console.log('Empty stats -> nothing earned');
{
  const list = achievements({
    games: 0, wins: 0, losses: 0, abandoned: 0, totalTime: 0, sp: 0, mp: 0, maxAge: 0,
    stats: { gathered: { food: 0, wood: 0, stone: 0, gold: 0 }, unitsTrained: 0, unitsLost: 0, kills: 0, buildingsBuilt: 0, buildingsLost: 0, razed: 0, techs: 0 },
  });
  ok(list.length === ACHIEVEMENT_TRACKS.length && list.length === 10, '10 achievement tracks returned');
  ok(list.every((a) => a.tier === 0 && a.tierId === null && a.tierName === null && a.value === 0), 'every track starts at tier 0 / value 0');
  ok(list.every((a) => a.tiers.length === 4 && a.next && a.next.tier === 1 && a.next.frac === 0), 'every track has 4 tiers and next = tier 1 at 0%');
  const tot = achievementTotals(list);
  ok(tot.earned === 0 && tot.total === 40, 'totals: 0 / 40 earned');
  const g = nextGoal(list);
  ok(g && g.id === 'games' && g.next.tier === 1, 'nextGoal picks first tier-1 track when all are at 0');
}

console.log('Thresholds & tiers');
{
  // early player: 2 matches, 1 win, 30 kills, 6000 gathered, 15 buildings, 5 techs, 5 razed, Bronze age, 30 min, 1 MP
  const early = achievements({
    games: 2, wins: 1, totalTime: 1800, mp: 1, maxAge: 1,
    stats: { gathered: { food: 2500, wood: 2000, stone: 500, gold: 1000 }, kills: 30, buildingsBuilt: 15, razed: 5, techs: 5 },
  });
  const byId = Object.fromEntries(early.map((a) => [a.id, a]));
  ok(byId.games.tier === 0 && byId.games.next.need === 3 && Math.abs(byId.games.next.frac - 2 / 3) < 1e-9, 'games 2 -> tier 0, 2/3 toward Bronz');
  ok(byId.wins.tier === 1 && byId.wins.tierId === 'bronze' && byId.wins.tierName === 'Bronz' && byId.wins.next.need === 10, 'wins 1 -> Bronz, next 10');
  ok(byId.kills.tier === 1 && byId.kills.value === 30, 'kills 30 -> Bronz');
  ok(byId.gathered.tier === 1 && byId.gathered.value === 6000, 'gathered sum 6000 -> Bronz');
  ok(byId.buildings.tier === 1 && byId.buildings.value === 15, 'buildings 15 (exact boundary) -> Bronz');
  ok(byId.techs.tier === 1 && byId.razed.tier === 1 && byId.maxAge.tier === 1 && byId.time.tier === 1 && byId.mp.tier === 1, 'exact Bronz thresholds unlock tier 1');
  const tot = achievementTotals(early);
  ok(tot.earned === 9 && tot.total === 40, 'early player has 9 / 40 earned');

  // check exact tier boundaries on games: 3 -> Bronz, 14 -> Bronz, 15 -> Gümüş, 50 -> Altın, 150 -> Efsane
  const gTier = (n) => achievements({ games: n }).find((a) => a.id === 'games');
  ok(gTier(2).tier === 0, 'games 2 -> tier 0');
  ok(gTier(3).tier === 1 && gTier(3).tierId === TIER_IDS[0] && gTier(3).tierName === TIER_NAMES[0], 'games 3 -> Bronz');
  ok(gTier(14).tier === 1, 'games 14 -> still Bronz');
  ok(gTier(15).tier === 2 && gTier(15).tierId === TIER_IDS[1] && gTier(15).tierName === TIER_NAMES[1], 'games 15 -> Gümüş');
  ok(gTier(50).tier === 3 && gTier(50).tierId === TIER_IDS[2] && gTier(50).tierName === TIER_NAMES[2], 'games 50 -> Altın');
  ok(gTier(150).tier === 4 && gTier(150).tierId === TIER_IDS[3] && gTier(150).tierName === TIER_NAMES[3] && gTier(150).next === null, 'games 150 -> Efsane, next = null');

  // extra.mp merges with s.mp (takes the higher value)
  const mpExtra = achievements({ mp: 2 }, { mp: 12 }).find((a) => a.id === 'mp');
  ok(mpExtra.value === 12 && mpExtra.tier === 2, 'extra.mp overrides lower pub.s.mp');
  const mpPub = achievements({ mp: 35 }, { mp: 10 }).find((a) => a.id === 'mp');
  ok(mpPub.value === 35 && mpPub.tier === 3, 'higher pub.s.mp is kept over lower extra.mp');

  // maxAge clamps to 4 even if malformed high value is passed
  const ageHi = achievements({ maxAge: 9 }).find((a) => a.id === 'maxAge');
  ok(ageHi.value === 4 && ageHi.tier === 4 && ageHi.next === null, 'maxAge clamped to 4 (Efsane)');
}

console.log('nextGoal');
{
  const list = achievements({
    games: 10, wins: 9, totalTime: 900, mp: 0, maxAge: 1,
    stats: { gathered: { food: 1000, wood: 0, stone: 0, gold: 0 }, kills: 10, buildingsBuilt: 5, razed: 1, techs: 1 },
  });
  const g = nextGoal(list);
  ok(g && g.id === 'wins' && g.next.tier === 2 && g.next.remain === 1 && Math.abs(g.next.frac - 0.9) < 1e-9, 'nextGoal picks wins at 9/10 (90%)');

  // tie-breaking on equal frac: prefer lower next.tier
  const tied = [
    { id: 'a', next: { tier: 3, frac: 0.5, remain: 10 } },
    { id: 'b', next: { tier: 1, frac: 0.5, remain: 5 } },
  ];
  ok(nextGoal(tied).id === 'b', 'nextGoal breaks equal-frac ties in favor of lower tier');

  // all maxed -> null
  const maxed = achievements({
    games: 999, wins: 999, totalTime: 999999, mp: 999, maxAge: 4,
    stats: { gathered: { food: 2000000, wood: 0, stone: 0, gold: 0 }, kills: 99999, buildingsBuilt: 99999, razed: 99999, techs: 99999 },
  });
  ok(achievementTotals(maxed).earned === 40 && nextGoal(maxed) === null, 'all maxed: 40/40 earned and nextGoal returns null');
  ok(nextGoal([]) === null && nextGoal(null) === null, 'nextGoal handles empty / null safely');
}

console.log('recentForm');
{
  const recs = [
    { result: 'won' }, { result: 'won' }, { result: 'lost' },
    { result: 'won' }, { result: 'won' }, { result: 'won' },
    { result: 'abandoned' }, { result: 'lost' }, { result: 'won' },
    { result: 'won' }, { result: 'won' }, { result: 'won' }, // 11th & 12th ignored (capped at 10)
  ];
  const f = recentForm(recs);
  ok(f.pips.length === 10, 'capped at 10 matches');
  ok(f.wins === 7 && f.losses === 2 && f.abandoned === 1, 'counts wins/losses/abandoned in first 10');
  ok(f.bestStreak === 3 && f.currentStreak === 2, 'bestStreak = 3, currentStreak = 2');
  const empty = recentForm([]);
  ok(empty.pips.length === 0 && empty.bestStreak === 0 && empty.currentStreak === 0, 'empty records handled');
}

console.log('Bad / missing input never throws');
{
  const inputs = [
    [null, null],
    [undefined, undefined],
    ['bad', 42],
    [{}, {}],
    [{ games: -5, wins: NaN, totalTime: Infinity, mp: '10', maxAge: -2, stats: null }, { mp: -3 }],
    [{ stats: { gathered: 'oops', kills: undefined, buildingsBuilt: -10, razed: NaN, techs: Infinity } }, undefined],
  ];
  let threw = false;
  for (const [s, ex] of inputs) {
    try {
      const list = achievements(s, ex);
      const tot = achievementTotals(list);
      const g = nextGoal(list);
      if (list.length !== 10 || tot.earned !== 0 || !g) threw = true;
    } catch (e) {
      threw = true;
      console.error(e);
    }
  }
  ok(!threw, 'malformed / missing / negative / NaN inputs do not throw and yield 0 earned');
  const badForm = recentForm([null, {}, { result: 'invalid' }, { result: 'won' }]);
  ok(badForm.pips.length === 1 && badForm.wins === 1 && badForm.bestStreak === 1, 'recentForm skips malformed entries');
  ok(recentForm(null).pips.length === 0 && achievementTotals(null).total === 0, 'helpers handle null cleanly');
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nALL OK');
process.exit(failed ? 1 : 0);
