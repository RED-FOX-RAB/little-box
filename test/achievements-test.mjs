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
  // early player after a few matches: exactly every Bronz threshold
  const early = achievements({
    games: 5, wins: 3, totalTime: 7200, mp: 3, maxAge: 4, lastAge: 1,
    stats: { gathered: { food: 20000, wood: 15000, stone: 5000, gold: 10000 }, kills: 100, buildingsBuilt: 50, razed: 20, techs: 20 },
  });
  const byId = Object.fromEntries(early.map((a) => [a.id, a]));
  ok(early.every((a) => a.tier === 1 && a.tierId === 'bronze' && a.tierName === 'Bronz'), 'exact Bronz thresholds unlock tier 1 on every track');
  ok(byId.gathered.value === 50000 && byId.gathered.next.need === 1000000, 'gathered sum 50k -> Bronz, next 1M');
  ok(byId.maxAge.value === 1 && byId.maxAge.unit === 'count' && byId.maxAge.next.need === 10, 'Çağlar Fatihi counts matches that reached the last age');
  ok(achievementTotals(early).earned === 10, 'early player has 10 / 40 earned');

  // one match is no longer a tier: 1 game, 1 win, 30 kills, 6000 gathered
  const one = achievements({ games: 1, wins: 1, totalTime: 1500, mp: 1, maxAge: 2, stats: { gathered: { food: 6000 }, kills: 30, buildingsBuilt: 15, razed: 5, techs: 5 } });
  ok(achievementTotals(one).earned === 0, 'a single match earns nothing yet');

  // check exact tier boundaries on games: 5 -> Bronz, 49 -> Bronz, 50 -> Gümüş, 200 -> Altın, 600 -> Efsane
  const gTier = (n) => achievements({ games: n }).find((a) => a.id === 'games');
  ok(gTier(4).tier === 0, 'games 4 -> tier 0');
  ok(gTier(5).tier === 1 && gTier(5).tierId === TIER_IDS[0] && gTier(5).tierName === TIER_NAMES[0], 'games 5 -> Bronz');
  ok(gTier(49).tier === 1, 'games 49 -> still Bronz');
  ok(gTier(50).tier === 2 && gTier(50).tierId === TIER_IDS[1] && gTier(50).tierName === TIER_NAMES[1], 'games 50 -> Gümüş');
  ok(gTier(200).tier === 3 && gTier(200).tierId === TIER_IDS[2] && gTier(200).tierName === TIER_NAMES[2], 'games 200 -> Altın');
  ok(gTier(600).tier === 4 && gTier(600).tierId === TIER_IDS[3] && gTier(600).tierName === TIER_NAMES[3] && gTier(600).next === null, 'games 600 -> Efsane, next = null');

  // today's busiest player (owner's screenshot, 2026-12-04) lands around Gümüş / Altın, nothing Efsane
  const vet = achievements({
    games: 32, wins: 18, totalTime: 90000, mp: 14, maxAge: 4, lastAge: 12,
    stats: { gathered: { food: 4000000, wood: 3000000, stone: 1000000, gold: 1690000 }, kills: 19381, buildingsBuilt: 2868, razed: 2615, techs: 1120 },
  });
  ok(vet.every((a) => a.tier < 4), 'busiest player has no Efsane');
  ok(vet.find((a) => a.id === 'kills').tier === 3 && vet.find((a) => a.id === 'buildings').tier === 2, 'kills 19k -> Altın, buildings 2.9k -> Gümüş');

  // extra.mp merges with s.mp (takes the higher value)
  const mpExtra = achievements({ mp: 2 }, { mp: 31 }).find((a) => a.id === 'mp');
  ok(mpExtra.value === 31 && mpExtra.tier === 2, 'extra.mp overrides lower pub.s.mp');
  const mpPub = achievements({ mp: 130 }, { mp: 10 }).find((a) => a.id === 'mp');
  ok(mpPub.value === 130 && mpPub.tier === 3, 'higher pub.s.mp is kept over lower extra.mp');

  // a pub from before lastAge existed: reaching the last age counts as one match, a lower age as none
  ok(achievements({ maxAge: 4 }).find((a) => a.id === 'maxAge').value === 1, 'old pub with maxAge 4 -> 1 match');
  ok(achievements({ maxAge: 9 }).find((a) => a.id === 'maxAge').tier === 1, 'malformed high maxAge is only one match (Bronz)');
  ok(achievements({ maxAge: 3 }).find((a) => a.id === 'maxAge').value === 0, 'maxAge 3 -> 0 matches');
}

console.log('nextGoal');
{
  const list = achievements({
    games: 10, wins: 27, totalTime: 900, mp: 0, maxAge: 1,
    stats: { gathered: { food: 1000, wood: 0, stone: 0, gold: 0 }, kills: 10, buildingsBuilt: 5, razed: 1, techs: 1 },
  });
  const g = nextGoal(list);
  ok(g && g.id === 'wins' && g.next.tier === 2 && g.next.remain === 3 && Math.abs(g.next.frac - 0.9) < 1e-9, 'nextGoal picks wins at 27/30 (90%)');

  // tie-breaking on equal frac: prefer lower next.tier
  const tied = [
    { id: 'a', next: { tier: 3, frac: 0.5, remain: 10 } },
    { id: 'b', next: { tier: 1, frac: 0.5, remain: 5 } },
  ];
  ok(nextGoal(tied).id === 'b', 'nextGoal breaks equal-frac ties in favor of lower tier');

  // all maxed -> null
  const maxed = achievements({
    games: 999, wins: 999, totalTime: 2000000, mp: 999, maxAge: 4, lastAge: 999,
    stats: { gathered: { food: 40000000, wood: 0, stone: 0, gold: 0 }, kills: 99999, buildingsBuilt: 99999, razed: 99999, techs: 99999 },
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
