// N3 Seeing the cast: the design's case at the market town (Elder Mo in to sell cores, the empty
// pill shelf, the struck bounty, the list, the teahouse's word and the road home), a door's
// standing, a duel announced and watched, gone into and missed, the announcement's cap, and Old
// Liu's ferry passing to his grandson.
import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR } from '../content/calendar.ts';
import { SEASON_DAYS } from '../content/cast.ts';
import { FAMILY, GATHERING } from '../content/castSeen.ts';
import { HOME_MAP_REGION } from '../content/map/index.ts';
import type { Nature } from '../content/personality.ts';
import {
  castTakings,
  castWord,
  doorStanding,
  hereNowRow,
  isNamed,
  listRank,
  listRows,
  placeTop,
  presentHere,
  rankLists,
  shopTrace,
  takenWords,
  traceBuy,
} from './castSeen.ts';
import { comingBackStory } from './comingBack.ts';
import { familiesTurn, holderIn, passedLines } from './families.ts';
import {
  announceSeason,
  heardOf,
  scheduleGathering,
  settleDue,
  watchGathering,
} from './gatherings.ts';
import { enterAt } from './map/gate.ts';
import { castOnRoad } from './map/encounters.ts';
import { placeById } from './map/region.ts';
import { ensureMap, mapOf } from './map/travel.ts';
import { seedRegion } from './regionalCast.ts';
import { memoriesOf, remember, type Kept } from './resolver/opinion.ts';
import { recordDeed } from './resolver/world.ts';
import { loadSave, makeSave } from './save/format.ts';
import { newLife, withPlayer, type GameState } from './state.ts';

const BW = HOME_MAP_REGION;
const FORT = 'pacified-fort';
const CITY = 'qm-shoukou-cheng';
const YEAR = DAYS_PER_YEAR;

const nature = (motives: Nature['motives'] = [], axes: Nature['axes'] = {}): Nature => ({
  motives,
  axes,
  quirks: [],
  voice: { register: 'plain', habit: '', topic: '' },
});

const life = (seed = 'seen'): GameState => {
  const s = ensureMap(
    newLife({ name: 'Han Li', seed, origin: { id: 'conscript', choice: 'along' } }),
  );
  return { ...s, map: { ...s.map!, notice: { n: 0, next: 1e9 } } };
};

const inside = (s: GameState, id: string): GameState => {
  const p = placeById(mapOf(s)!, id)!;
  const at = { ...s, map: { ...s.map!, at: [p.x, p.y] as [number, number], course: null } };
  const r = enterAt(at, mapOf(s)!, p);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

/** A made-up cast member of the Border Wilds at a realm, at a place this season. */
function withCast(s: GameState, id: string, k: Partial<Kept>): GameState {
  const day = s.calendar.day;
  const base: Kept = {
    name: id,
    nature: nature(),
    power: 'qm-tushou-men',
    home: FORT,
    template: 'cast-small-sect',
    seed: 11,
    realm: { realm: 'qi-condensation', stage: 8 },
    born: Math.floor(day / YEAR) - 20,
    region: BW,
    pedigree: 'small-sect',
    since: day,
    at: FORT,
  };
  return { ...s, world: { ...s.world, kept: { ...s.world.kept, [id]: { ...base, ...k } } } };
}

/** You have met them. */
const met = (s: GameState, id: string): GameState =>
  withPlayer(s, {
    ...s.player,
    people: {
      ...s.player.people,
      [id]: {
        met: s.calendar.day,
        place: FORT,
        realm: null,
        where: FORT,
        heard: s.calendar.day,
        seen: 0,
      },
    },
  });

/** The market town with Elder Mo, Lin Yue, Hu Wei and three you don't know, as the case has it. */
function marketTown(): GameState {
  let s = life();
  s = withCast(s, 'mo', {
    name: 'Elder Mo',
    realm: { realm: 'core-formation', stage: 1 },
    template: 'cast-small-sect',
  });
  s = withCast(s, 'lin', {
    name: 'Lin Yue',
    realm: { realm: 'foundation-establishment', stage: 1 },
  });
  s = withCast(s, 'hu', { name: 'Hu Wei', realm: { realm: 'qi-condensation', stage: 9 }, seed: 3 });
  for (const [i, r] of [
    ['a', 'foundation-establishment'],
    ['b', 'qi-condensation'],
    ['c', 'qi-condensation'],
  ] as const)
    s = withCast(s, `stranger-${i}`, { realm: { realm: r, stage: 2 }, seed: 20 + i.charCodeAt(0) });
  return met(s, 'mo');
}

describe('seeing the cast: a door’s standing', () => {
  it('seats a door up to the place’s top less its kind’s step', () => {
    // Pacified Fort's top is Foundation: its teahouse seats Qi Condensation, its upper room Foundation.
    expect(placeTop(FORT)).toBe('foundation-establishment');
    expect(doorStanding(FORT, 'teahouse')).toBe('qi-condensation');
    expect(doorStanding(FORT, 'trading', 'house')).toBe('foundation-establishment');
    expect(doorStanding(FORT, 'trading', 'changer')).toBe('qi-condensation');
    // The City of the Guarded Mouth (Nascent Soul): teahouses and refiners seat Core.
    expect(doorStanding(CITY, 'teahouse')).toBe('core-formation');
    expect(doorStanding(CITY, 'craft')).toBe('core-formation');
    expect(doorStanding(CITY, 'market')).toBe('foundation-establishment');
  });

  it('never sits a Core elder in a frontier town’s teahouse: he passes through on business', () => {
    const s = marketTown();
    const mo = presentHere(s, FORT).find((p) => p.id === 'mo')!;
    expect(mo.passing).toBe(true);
    expect(presentHere(s, FORT, 'teahouse').some((p) => p.id === 'mo')).toBe(false);
    expect(mo.doing).toMatch(/Elder Mo/);
  });
});

describe('seeing the cast: Here now', () => {
  it('names the people you know first and reads the rest', () => {
    const s = marketTown();
    const row = hereNowRow(s, FORT);
    expect(row.all).toHaveLength(6);
    expect(row.shown[0]!.id).toBe('mo');
    expect(row.shown[0]!.label).toBe('Elder Mo');
    const a = row.all.find((p) => p.id === 'stranger-a')!;
    expect(a.named).toBe(false);
    expect(a.label).toBe('a Foundation cultivator of the Beast-Butcher Gate');
    // Everyone's door seats them, or they're passing.
    for (const p of row.all) if (!p.passing) expect(doorStanding(FORT, p.door)).toBeTruthy();
  });

  it('names someone on a list: a list is renown reaching you', () => {
    let s = marketTown();
    expect(isNamed(s, 'hu')).toBe(false);
    s = rankLists(s, BW, 0);
    expect(listRank(s, 'hu')?.list).toBe('hidden');
    expect(isNamed(s, 'hu')).toBe(true);
    expect(presentHere(s, FORT).find((p) => p.id === 'hu')!.label).toBe('Hu Wei');
  });
});

describe('seeing the cast: the lists', () => {
  it('posts the Hidden Dragon and Earth lists by the sheet’s strength, you among them', () => {
    const s = rankLists(seedRegion(life(), BW), BW, 0);
    const hidden = listRows(s, BW, 'hidden');
    const earth = listRows(s, BW, 'earth');
    expect(hidden).toHaveLength(50);
    expect(earth).toHaveLength(30);
    expect(hidden.every((r) => r.realm.realm === 'qi-condensation')).toBe(true);
    expect(earth.every((r) => r.realm.realm === 'foundation-establishment')).toBe(true);
    // Stronger stands above: the first's stage is at least the last's.
    expect(hidden[0]!.realm.stage).toBeGreaterThanOrEqual(hidden[49]!.realm.stage);
    // Posted once a season: the same season reads the cache.
    expect(rankLists(s, BW, 0)).toBe(s);
  });
});

describe('seeing the cast: where they compete', () => {
  it('leaves its buy on the emptied shelf: the last Foundation Pill went yesterday', () => {
    let s = marketTown();
    s = {
      ...s,
      world: traceBuy(s.world, 'some-shop', 'lin', 'foundation-pill', s.calendar.day - 1),
    };
    expect(shopTrace(s, 'some-shop', 'foundation-pill')).toBe(
      'the last went yesterday to a Foundation cultivator of the Beast-Butcher Gate',
    );
    s = met(s, 'lin');
    expect(shopTrace(s, 'some-shop', 'foundation-pill')).toMatch(/to Lin Yue$/);
    s = { ...s, calendar: { ...s.calendar, day: s.calendar.day + 120 } };
    expect(shopTrace(s, 'some-shop', 'foundation-pill')).toBeNull();
  });

  it('strikes the board’s bounty: taken by Hu Wei, the hunter whose home it is', () => {
    let s = marketTown();
    s = met(s, 'hu');
    s = {
      ...s,
      world: recordDeed(
        s.world,
        {
          kind: 'hunt',
          actor: 'hu',
          victim: null,
          place: 'somewhere',
          power: null,
          witnesses: [],
          region: BW,
        },
        s.calendar.day,
      ).world,
    };
    const postings = [{ id: `${FORT}/0/0`, board: FORT, template: 'stone-ape-troop', band: 0 }];
    const bounty = (t: string) => [{ ...postings[0]!, template: t }];
    // A posting that isn't a bounty or a core hunt is never taken.
    expect(castTakings(s, postings).size).toBe(0);
    const t = castTakings(s, bounty('goal-bounty-deserter-camp')).get(postings[0]!.id)!;
    expect(t.who).toBe('hu');
    s = { ...s, calendar: { ...s.calendar, day: t.day + 9 } };
    expect(takenWords(s, t)).toBe('taken by Hu Wei, 9 days ago');
  });
});

describe('seeing the cast: word of a place', () => {
  it('tells what its own cast did this season: Elder Mo’s disciple died in the Black Marsh', () => {
    let s = marketTown();
    s = withCast(s, 'disciple', {
      name: 'Zhou Ming',
      died: { day: s.calendar.day, how: 'hunt', place: FORT },
    });
    s = {
      ...s,
      world: recordDeed(
        { ...s.world, people: { ...s.world.people, disciple: 'dead' } },
        {
          kind: 'death',
          actor: 'disciple',
          victim: 'disciple',
          place: FORT,
          power: null,
          witnesses: [],
          region: BW,
        },
        s.calendar.day,
      ).world,
    };
    const word = castWord(s, FORT);
    expect(word.some((w) => /died on a hunt/.test(w))).toBe(true);
  });
});

describe('seeing the cast: gatherings', () => {
  /** A duel between Hu Wei and Lin Yue, scheduled this season. */
  function duel(sworn = false) {
    let s = marketTown();
    const season = Math.floor(s.calendar.day / SEASON_DAYS);
    s = scheduleGathering(s, 'duel', ['hu', 'lin'], FORT, BW, season, sworn);
    s = announceSeason(s, BW, season);
    return { s, g: s.world.gatherings![0]!, season };
  }

  it('announces at most two a season, the most notable first, heard 20 to 40 days ahead', () => {
    let s = marketTown();
    const season = Math.floor(s.calendar.day / SEASON_DAYS);
    s = scheduleGathering(s, 'duel', ['stranger-b', 'stranger-c'], FORT, BW, season);
    s = scheduleGathering(s, 'duel', ['hu', 'lin'], FORT, BW, season);
    s = scheduleGathering(s, 'funeral', ['mo'], FORT, BW, season);
    s = announceSeason(s, BW, season);
    const announced = s.world.gatherings!.filter((g) => g.announced).map((g) => g.id);
    expect(announced).toHaveLength(GATHERING.announced);
    expect(announced).not.toContain(`duel:stranger-b:${season}`);
    for (const g of s.world.gatherings!) {
      expect(g.day - g.heard).toBeLessThanOrEqual(GATHERING.heard[1]);
      expect(g.heard).toBeGreaterThanOrEqual(season * SEASON_DAYS);
    }
  });

  it('is heard of on its heard day, then watched on its day at its place, a day’s insight paid', () => {
    const { s: s0, g } = duel();
    let s = { ...s0, calendar: { ...s0.calendar, day: g.heard } };
    expect(heardOf(s).map((x) => x.id)).toContain(g.id);
    s = inside({ ...s, calendar: { ...s.calendar, day: g.day } }, FORT);
    const insight = s.player.insight.earned;
    const r = watchGathering(s, g.id);
    if (typeof r === 'string') throw new Error(r);
    expect(r.lines).toHaveLength(3);
    expect(r.insight).toBeGreaterThan(0);
    expect(r.state.player.insight.earned).toBeGreaterThan(insight);
    const done = r.state.world.gatherings!.find((x) => x.id === g.id)!;
    expect(done.done?.won).toBeDefined();
    expect(watchGathering(r.state, g.id)).toBe('You watched it.');
  });

  it('is settled on its day whether you came or not: missed, it is word after', () => {
    const { s: s0, g } = duel(true);
    const s = settleDue({ ...s0, calendar: { ...s0.calendar, day: Math.floor(g.day) + 1 } });
    const done = s.world.gatherings!.find((x) => x.id === g.id)!;
    expect(done.done).toBeDefined();
    const loser = done.done!.won === 'hu' ? 'lin' : 'hu';
    expect(s.world.people[loser]).toBe('dead');
    expect(heardOf(s).some((x) => x.id === g.id)).toBe(false);
    expect(castWord(s, FORT).some((w) => /fought/.test(w) || /died/.test(w))).toBe(true);
  });

  it('is called off when one of its people left the cast since', () => {
    let s = marketTown();
    const season = Math.floor(s.calendar.day / SEASON_DAYS);
    s = scheduleGathering(s, 'wed', ['hu', 'lin'], FORT, BW, season);
    const g = s.world.gatherings![0]!;
    const kept = { ...s.world.kept };
    delete kept['lin'];
    s = settleDue({ ...s, world: { ...s.world, kept }, calendar: { day: Math.floor(g.day) + 1 } });
    expect(s.world.gatherings![0]!.done).toEqual({ lines: [] });
  });

  it('can be gone into on its day: both its people stand in the streets', async () => {
    const { s: s0, g } = duel();
    const s = inside({ ...s0, calendar: { ...s0.calendar, day: g.day } }, FORT);
    const { goInPlace } = await import('./goinPlace.ts');
    const doors = [{ id: 'stall', name: 'the free market', art: 'stall', group: 'market' }];
    const r = goInPlace(s, { place: placeById(mapOf(s)!, FORT)!, doors, door: null });
    if (typeof r === 'string') throw new Error(r);
    const ids = r.goin!.scene.actors.map((a) => a.id);
    expect(ids).toContain('hu');
    expect(ids).toContain('lin');
  });
});

describe('seeing the cast: the road home', () => {
  it('draws the cast travelling the road this season: Hu Wei coming back from the hunt', () => {
    let s = marketTown();
    const map = mapOf(s)!;
    const fort = placeById(map, FORT)!;
    const site = map.places.find(
      (p) => p.kind === 'site' && Math.hypot(p.x - fort.x, p.y - fort.y) < 4000,
    )!;
    s = withCast(s, 'hu', {
      name: 'Hu Wei',
      at: site.id,
      home: FORT,
      realm: { realm: 'qi-condensation', stage: 9 },
    });
    const mid: [number, number] = [(fort.x + site.x) / 2, (fort.y + site.y) / 2];
    expect(castOnRoad(s, map, mid)).toEqual(['hu']);
    // Met lately, they aren't drawn again.
    expect(castOnRoad(met(s, 'hu'), map, mid)).toEqual([]);
  });
});

describe('seeing the cast: mortals who age while you don’t', () => {
  const FERRY = 'keeper:grain-ford:ferry';

  it('works out who of the family holds the door in any year, three generations a Foundation life', () => {
    const first = holderIn(FERRY, 0);
    expect(first.gen).toBe(1);
    const later = holderIn(FERRY, 100);
    expect(later.gen).toBeGreaterThanOrEqual(2);
    expect(holderIn(FERRY, 100)).toEqual(later);
    const gens = new Set(Array.from({ length: 200 }, (_, y) => holderIn(FERRY, y).gen));
    expect(gens.size).toBeGreaterThanOrEqual(3);
  });

  it('passes Old Liu’s ferry to his heir: the strongest memory at a tenth, his story told', () => {
    let s = life();
    s = {
      ...s,
      world: {
        ...s.world,
        kept: {
          ...s.world.kept,
          [FERRY]: { name: 'Old Liu', nature: nature(), power: null, home: 'grain-ford' },
        },
      },
    };
    s = met(s, FERRY);
    s = {
      ...s,
      world: remember(
        s.world,
        {
          holder: FERRY,
          about: s.player.id,
          row: 'saved-life',
          what: 'you paid him in silver for a crossing',
        },
        s.calendar.day,
      ),
    };
    s = familiesTurn(s);
    const gen = s.world.kept[FERRY]!.gen!;
    // Forward until the door passes at least once; the clock runs on its own pace.
    const passes = (() => {
      for (let y = 1; y < 120; y++)
        if (holderIn(FERRY, Math.floor(s.calendar.day / YEAR) + y).gen > gen) return y;
      return 120;
    })();
    const before = s;
    let after = { ...s, calendar: { ...s.calendar, day: s.calendar.day + passes * YEAR } };
    after = familiesTurn(after);
    const k = after.world.kept[FERRY]!;
    expect(k.gen).toBeGreaterThan(gen);
    expect(k.name).not.toBe('Old Liu');
    expect(after.player.people[FERRY]).toBeUndefined();
    expect(after.player.people[`${FERRY}#${gen}`]).toBeDefined();
    const told = memoriesOf(after.world, FERRY, after.player.id, after.calendar.day);
    expect(told).toHaveLength(1);
    expect(told[0]!.memory.what).toMatch(
      /^my (father|grandfather|great-grandfather) said you paid him in silver/,
    );
    const was = memoriesOf(before.world, FERRY, before.player.id, before.calendar.day)[0]!.now;
    expect(Math.abs(told[0]!.memory.value)).toBeLessThanOrEqual(
      Math.abs(was) * FAMILY.share + 1e-9,
    );
    // The coming-back card names him, one line.
    expect(passedLines(after, before.calendar.day, after.calendar.day)).toEqual([
      `Old Liu of ${'Grain Ford'}; ${k.name} keeps the door now.`,
    ]);
    const story = comingBackStory(before, after);
    expect(
      story.sections.find((x) => x.heading === 'Those you knew who passed')?.lines,
    ).toHaveLength(1);
  });
});

describe('seeing the cast: the save', () => {
  it('keeps the lists, gatherings, traces and the passed (v59)', () => {
    let s = marketTown();
    const season = Math.floor(s.calendar.day / SEASON_DAYS);
    s = rankLists(s, BW, season);
    s = scheduleGathering(s, 'duel', ['hu', 'lin'], FORT, BW, season);
    s = { ...s, world: traceBuy(s.world, 'a-shop', 'lin', 'foundation-pill', s.calendar.day) };
    const back = loadSave(JSON.parse(JSON.stringify(makeSave(s, 0))));
    expect(back.state.world.lists?.[BW]?.season).toBe(season);
    expect(back.state.world.gatherings).toHaveLength(1);
    expect(back.state.world.traces?.['a-shop']?.who).toBe('lin');
  });
});
