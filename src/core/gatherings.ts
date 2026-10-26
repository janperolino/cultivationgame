// Being there when it happens (People and ties' N3; design § The regional cast, Being there when it
// happens). A cast member's act that happens before others, a duel, a dao companions' oath or a
// funeral, takes a seeded day and place as its season turns. In the region you stand in the two most
// notable are announced and heard 20 to 40 days ahead, on Cultivate's Today line as Heard of with a
// seal you can pin; the rest are heard only after. On its day at its place it is a happening with
// Watch, engine-told with no key, and Go in. It is settled on its day whether you came or not, and
// nothing chides you for missing it. The cast never seeks you out: a gathering names only the cast.
import { SEASON_DAYS } from '../content/cast.ts';
import {
  GATHERING,
  GATHERING_WHERE,
  GATHERING_WORDS,
  WATCH_LINES,
  type GatheringKind,
} from '../content/castSeen.ts';
import { DAYS_PER_YEAR } from '../content/calendar.ts';
import { CATALOGS } from '../content/catalogs/index.ts';
import { INSIGHT_PER_STUDY_DAY } from '../content/cultivation.ts';
import { realm as realmInfo, realmIndex } from '../content/realms.ts';
import { isNamed, nameOfPlace, placeOfHome, readOf } from './castSeen.ts';
import { placeFacts } from './crowd.ts';
import { gainInsight, insightMultiplier } from './insight.ts';
import { keptNpc } from './kept.ts';
import { isOrganization, theName } from './orgs/identity.ts';
import { natureOf, lean, tiesOf } from './resolver/opinion.ts';
import type { Gathering, World } from './resolver/world.ts';
import { settleDuel, settleWed } from './regionalCast.ts';
import { hashSeed, Rng } from './rng.ts';
import { realmOf, withPlayer, type GameState } from './state.ts';
import { realmStageOf } from './who.ts';

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** How notable a gathering is: its strongest person's realm and stage. */
function notability(w: World, g: Gathering): number {
  return Math.max(
    ...g.who.map((id) => {
      const r = w.kept[id]?.realm;
      return r ? realmIndex(r.realm) * 10 + r.stage : 0;
    }),
  );
}

/**
 * A gathering takes its seeded day in the season and its place: the act's place, seeded by the
 * person and the season. Heard 20 to 40 days ahead, never before the season opens.
 */
export function scheduleGathering(
  s: GameState,
  kind: GatheringKind,
  who: string[],
  place: string,
  region: string,
  season: number,
  sworn = false,
): GameState {
  const id = `${kind}:${who[0]}:${season}`;
  if (s.world.gatherings?.some((g) => g.id === id)) return s;
  const rng = new Rng(hashSeed(`gathering/${id}`));
  const start = season * SEASON_DAYS;
  const day = start + rng.int(GATHERING.dayIn[0], GATHERING.dayIn[1]) + 10 / 24;
  const heard = Math.max(start, day - rng.int(GATHERING.heard[0], GATHERING.heard[1]));
  const g: Gathering = {
    id,
    kind,
    who,
    // On the map: a kingdom's gathering at its seat town.
    place: placeOfHome(region, place) ?? place,
    region,
    day,
    heard,
    announced: false,
    ...(sworn ? { sworn } : {}),
  };
  return { ...s, world: { ...s.world, gatherings: [...(s.world.gatherings ?? []), g] } };
}

/** The season's two most notable gatherings in a region are announced (design's cap). */
export function announceSeason(s: GameState, region: string, season: number): GameState {
  const all = s.world.gatherings ?? [];
  const mine = all.filter(
    (g) => g.region === region && Math.floor(g.day / SEASON_DAYS) === season && !g.done,
  );
  const top = new Set(
    [...mine]
      .sort((a, b) => notability(s.world, b) - notability(s.world, a) || (a.id < b.id ? -1 : 1))
      .slice(0, GATHERING.announced)
      .map((g) => g.id),
  );
  if (!top.size) return s;
  return {
    ...s,
    world: {
      ...s.world,
      gatherings: all.map((g) => (top.has(g.id) ? { ...g, announced: true } : g)),
    },
  };
}

/** Its people's names as you would say them: named once you know them, else their read. */
function who(s: GameState, id: string): string {
  return isNamed(s, id) ? (s.world.kept[id]?.name ?? id) : readOf(s.world, id);
}

/** "Hu Wei against Lin Yue". */
export function gatheringTitle(s: GameState, g: Gathering): string {
  return GATHERING_WORDS[g.kind].heard
    .replace('{a}', capital(who(s, g.who[0]!)))
    .replace('{b}', who(s, g.who[1] ?? g.who[0]!));
}

/** "below the watchtower at Pacified Fort". */
export function gatheringWhere(g: Gathering): string {
  const at = placeFacts(g.place).at;
  const w = GATHERING_WHERE[g.kind];
  const spot = w[at] ?? w.else!;
  return `${spot} at ${nameOfPlace(g.place)}`;
}

/** Gatherings word of which has reached you, not yet held: the Today line's Heard of. */
export function heardOf(s: GameState, day = s.calendar.day): Gathering[] {
  const region = s.map?.region;
  return (s.world.gatherings ?? []).filter(
    (g) =>
      g.announced &&
      g.region === region &&
      g.heard <= day &&
      !g.done &&
      day < Math.floor(g.day) + 1,
  );
}

/** The gatherings on today at a place: its happening, with Watch and Go in. */
export function gatheringsToday(s: GameState, placeId: string, day = s.calendar.day): Gathering[] {
  return (s.world.gatherings ?? []).filter(
    (g) => g.place === placeId && Math.floor(g.day) === Math.floor(day),
  );
}

/** Pins a gathering's seal on the map, or takes it off: nothing owed either way. */
export function pinGathering(s: GameState, id: string, on = true): GameState {
  return {
    ...s,
    world: {
      ...s.world,
      gatherings: (s.world.gatherings ?? []).map((g) => (g.id === id ? { ...g, pinned: on } : g)),
    },
  };
}

/**
 * A fighter's art by name, for the telling: one of their power's written techniques, seeded by the
 * person (as P3.9 names a power's cultivators' arts), else their own sheet's.
 */
function artOf(w: World, id: string): string {
  const power = w.kept[id]?.power;
  const own = power
    ? CATALOGS.filter((c) => c.at === power).flatMap((c) => c.techniques ?? [])
    : [];
  if (own.length) return `the ${new Rng(hashSeed(`art/${id}`)).pick(own).name}`;
  const n = keptNpc(w, id);
  const t = n ? Object.values(n.combatant.techniques)[0]?.technique : undefined;
  return t && !/^(path|second|sweeping) art$|^blast$/.test(t.name)
    ? `the ${t.name}`
    : 'their own art';
}

/** The engine's telling of a settled gathering, a few lines (design: both natures and arts read). */
function tellOf(s: GameState, g: Gathering, won: string): string[] {
  const w = s.world;
  const [a, b] = [g.who[0]!, g.who[1] ?? g.who[0]!];
  const fill = (t: string, extra: Record<string, string> = {}) => {
    let out = t
      .replace(/\{a\}/g, capital(who(s, a)))
      .replace(/\{b\}/g, who(s, b))
      .replace(/\{art_a\}/g, artOf(w, a))
      .replace(/\{art_b\}/g, artOf(w, b));
    for (const [k, v] of Object.entries(extra)) out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
    return out;
  };
  const k = w.kept[a];
  const power = k?.power && isOrganization(k.power) ? theName(k.power) : 'their own';
  if (g.kind === 'duel') {
    const lost = won === a ? b : a;
    const bold = lean(natureOf(w, a), 'nerve') >= 0;
    const ra = realmStageOf(s, won);
    const rb = realmStageOf(s, lost);
    const close =
      realmIndex(ra.realm) * 10 + ra.stage - (realmIndex(rb.realm) * 10 + rb.stage) <= 1;
    return [
      fill(bold ? WATCH_LINES.duelOpen.bold : WATCH_LINES.duelOpen.wary),
      fill(close ? WATCH_LINES.duelTurn.close : WATCH_LINES.duelTurn.clear, {
        w: capital(who(s, won)),
        art_w: artOf(w, won),
      }),
      fill(g.sworn ? WATCH_LINES.duelEnd.sworn : WATCH_LINES.duelEnd.spared, {
        w: capital(who(s, won)),
        l: who(s, lost),
      }),
    ];
  }
  if (g.kind === 'wed') return WATCH_LINES.wed.map((t) => fill(t, { power: capital(power) }));
  const dead = w.kept[a];
  const kin =
    tiesOf(w, a)
      .filter(
        (t) => (t.kind === 'kin' || t.kind === 'dao-companion') && w.people[t.other] !== 'dead',
      )
      .map((t) => who(s, t.other))[0] ?? 'a single disciple';
  const years =
    dead?.born !== undefined ? Math.max(1, Math.round(g.day / DAYS_PER_YEAR - dead.born)) : 100;
  return WATCH_LINES.funeral.map((t) =>
    fill(t, {
      power: capital(power),
      realm: dead?.realm ? realmInfo(dead.realm.realm).name : 'the path',
      years: String(years),
      kin,
    }),
  );
}

/** Settles a gathering: the duel on the combat verdict, the oath taken, the dead laid to rest. */
export function settleGathering(s: GameState, id: string): GameState {
  const g = s.world.gatherings?.find((x) => x.id === id);
  if (!g || g.done) return s;
  let state = s;
  let won: string | undefined;
  if (g.kind === 'duel') {
    const r = settleDuel(state, g.who[0]!, g.who[1]!, g.place, g.day, !!g.sworn);
    state = r.state;
    won = r.won || undefined;
  } else if (g.kind === 'wed') {
    state = settleWed(state, g.who[0]!, g.who[1]!, g.place, g.day);
  }
  // Called off when someone of it has left the cast since (dropped at the year's turn): no telling.
  const whole = g.who.every((x) => !!s.world.kept[x]);
  const lines =
    whole && (won !== undefined || g.kind !== 'duel') ? tellOf(state, g, won ?? '') : [];
  return {
    ...state,
    world: {
      ...state.world,
      gatherings: (state.world.gatherings ?? []).map((x) =>
        x.id === id ? { ...x, done: { ...(won ? { won } : {}), lines } } : x,
      ),
    },
  };
}

/** Every gathering whose day has ended is settled; one a season past its day is dropped. */
export function settleDue(s: GameState, day = s.calendar.day): GameState {
  const all = s.world.gatherings;
  if (!all?.length) return s;
  let state = s;
  for (const g of all)
    if (!g.done && day >= Math.floor(g.day) + 1) state = settleGathering(state, g.id);
  const kept = (state.world.gatherings ?? []).filter((g) => day - g.day <= GATHERING.keptDays);
  return kept.length === state.world.gatherings!.length
    ? state
    : { ...state, world: { ...state.world, gatherings: kept } };
}

export interface Watched {
  state: GameState;
  lines: string[];
  /** Insight gained, for a fight at or above your realm. */
  insight: number;
}

/**
 * Watch (design § Being there when it happens): you stand at its place on its day, and the engine
 * tells it in a few lines, both sides' natures and arts read; a fight at or above your realm pays a
 * day's study of insight, as a lecture pays two. It is settled as you watch.
 */
export function watchGathering(s: GameState, id: string): Watched | string {
  const g = s.world.gatherings?.find((x) => x.id === id);
  if (!g) return 'Nothing is happening here.';
  if (Math.floor(g.day) !== Math.floor(s.calendar.day)) return 'It isn’t today.';
  const here = s.map?.inside ?? null;
  if (here !== g.place) return `It is at ${nameOfPlace(g.place)}.`;
  if (g.watched) return 'You watched it.';
  let state = g.done ? s : settleGathering(s, id);
  const done = state.world.gatherings!.find((x) => x.id === id)!;
  let insight = 0;
  if (g.kind === 'duel') {
    const mine = realmIndex(realmOf(s.player));
    const top = Math.max(...g.who.map((x) => realmIndex(realmStageOf(state, x).realm)));
    if (top >= mine) {
      insight =
        INSIGHT_PER_STUDY_DAY *
        realmInfo(realmOf(state.player)).insightRate *
        insightMultiplier(state.player) *
        GATHERING.insightDays;
      state = withPlayer(state, gainInsight(state.player, insight));
    }
  }
  state = {
    ...state,
    world: {
      ...state.world,
      gatherings: state.world.gatherings!.map((x) => (x.id === id ? { ...x, watched: true } : x)),
    },
  };
  return { state, lines: done.done?.lines ?? [], insight };
}
