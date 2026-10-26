// Mortals who age while you don't (People and ties' N3; design § The regional cast, Mortals who age
// while you don't). A mortal keeper is a family, not a face: seeded by their door with a holder's
// age on the world's first day, a mortal's span of 60 to 80 years a generation and an heir 22 to 32
// years after, the one you meet whoever of the family holds the door that year, worked out from the
// seed and the day with nothing ticked. Their id stays the door's; when the door passes, the holder
// you knew is kept apart as passed, and their strongest memory of you goes to the heir at a tenth,
// with its story, in a new voice. A Foundation life sees about three generations at one counter.
import { DAYS_PER_YEAR } from '../content/calendar.ts';
import { FAMILY, HEIR_REL, HEIR_STORY, ORDINALS } from '../content/castSeen.ts';
import { BORDER_WILDS_NAMES } from '../content/roster.ts';
import { KEEPER_SURNAMES } from '../content/shops.ts';
import { hasMet, nameOfPlace } from './castSeen.ts';
import { rollNature } from './resolver/nature.ts';
import { memoryShare, natureOf, type Kept, type Memory } from './resolver/opinion.ts';
import type { World } from './resolver/world.ts';
import { hashSeed, Rng } from './rng.ts';
import { withPlayer, type GameState } from './state.ts';

const yearOf = (day: number) => Math.floor(day / DAYS_PER_YEAR);

/** A mortal keeper the world keeps by their door: kept, no realm, no cast region, not passed. */
export function isFamilyKeeper(w: World, id: string): boolean {
  const k = w.kept[id];
  return id.startsWith('keeper:') && !id.includes('#') && !!k && !k.realm && !k.region;
}

export interface Holder {
  /** Their place in the family's line, the first being 1. */
  gen: number;
  /** The year they were born, in world years. */
  born: number;
  /** The year they die. */
  dies: number;
}

/** The family's line, generation by generation, from its seed: the same every time. */
function lineOf(id: string, upTo: number): Holder[] {
  const out: Holder[] = [];
  const first = new Rng(hashSeed(`family/${id}`));
  let born = -first.int(FAMILY.firstAge[0], FAMILY.firstAge[1]);
  for (let gen = 1; gen <= 200; gen++) {
    const rng = new Rng(hashSeed(`family/${id}/${gen}`));
    const dies = born + rng.int(FAMILY.span[0], FAMILY.span[1]);
    out.push({ gen, born, dies });
    if (born > upTo) break;
    born += rng.int(FAMILY.heirGap[0], FAMILY.heirGap[1]);
  }
  return out;
}

/**
 * Who holds the door in a year: the first holder until they die, or hand it over at 70 once their
 * heir is 40; then the heir, and so on down the line.
 */
export function holderIn(id: string, year: number): Holder {
  const line = lineOf(id, year);
  let i = 0;
  while (i + 1 < line.length) {
    const h = line[i]!;
    const heir = line[i + 1]!;
    const hands = Math.min(h.dies, Math.max(h.born + FAMILY.handOver, heir.born + FAMILY.heirOld));
    if (hands > year) break;
    i++;
  }
  return line[i]!;
}

/** The family's name: the written keeper's surname, else one seeded by the door. */
function surnameOf(id: string, k: Kept): string {
  const words = k.name.split(/\s+/);
  const sur = [...words].reverse().find((x) => (KEEPER_SURNAMES as readonly string[]).includes(x));
  return sur ?? new Rng(hashSeed(`family-name/${id}`)).pick(KEEPER_SURNAMES);
}

/** A holder's name by their age: "Young Liu", "Liu Shun", "Old Liu". */
export function holderName(id: string, k: Kept, h: Holder, year: number): string {
  const sur = surnameOf(id, k);
  const age = year - h.born;
  if (age >= FAMILY.oldAt) return `Old ${sur}`;
  if (age < FAMILY.youngUnder) return `Young ${sur}`;
  const given = new Rng(hashSeed(`family-given/${id}/${h.gen}`)).pick(BORDER_WILDS_NAMES.given);
  return `${sur} ${given}`;
}

/** "Liu, third of the ferry at Grain Ford": a family's line for This season. */
export function familyLine(w: World, id: string, day: number): string | null {
  const k = w.kept[id];
  if (!k || !isFamilyKeeper(w, id)) return null;
  const h = holderIn(id, yearOf(day));
  const sur = surnameOf(id, k);
  const nth = ORDINALS[h.gen - 1] ?? `${h.gen}th`;
  return `${sur}, ${nth} of the family to keep it${k.home ? ` at ${nameOfPlace(k.home)}` : ''}`;
}

/** The heir tells the story they were left: "my grandfather said you paid him in silver". */
function heirStory(m: Memory, gens: number): string {
  const rel = HEIR_REL[Math.min(HEIR_REL.length - 1, gens - 1)]!;
  const what = (m.what ?? m.note ?? 'helped the family once').replace(/^you /, '');
  return HEIR_STORY.replace('{rel}', rel).replace('{what}', what);
}

/**
 * A door passes (design § Mortals who age while you don't): the holder you knew is kept apart as
 * passed under the door's id and their generation, their page moving with them; the heir holds the
 * door's id with a new name and nature, and the strongest memory of you at a tenth, with its story.
 */
function passDoor(s: GameState, id: string, to: Holder, day: number): GameState {
  const w = s.world;
  const k = w.kept[id]!;
  const was = k.gen ?? to.gen - 1;
  const old = `${id}#${was}`;
  const you = s.player.id;
  const knew = hasMet(s, id);
  // The memory of you the heir was told, the strongest by what is left of it.
  const n = natureOf(w, id);
  const mine = w.memories
    .filter((m) => m.holder === id && m.about === you)
    .map((m) => ({ m, left: m.value * memoryShare(m, n, day) }))
    .sort((a, b) => Math.abs(b.left) - Math.abs(a.left))[0];
  const memories: Memory[] = w.memories.filter((m) => m.holder !== id);
  let next = w.next;
  if (mine && Math.abs(mine.left) >= 1) {
    memories.push({
      ...mine.m,
      id: next++,
      value: mine.left * FAMILY.share,
      day,
      known: [id],
      what: heirStory(mine.m, to.gen - was),
    });
  }
  const year = yearOf(day);
  const heir: Kept = {
    ...k,
    name: holderName(id, k, to, year),
    nature: rollNature(`${id}#${to.gen}`),
    born: to.born,
    gen: to.gen,
  };
  const voices = { ...w.voices };
  delete voices[id];
  const people = { ...s.player.people };
  if (people[id]) {
    people[old] = people[id]!;
    delete people[id];
  }
  const passedRow = knew
    ? [{ id: old, name: k.name, day, place: k.home ?? undefined, heir: id }]
    : [];
  const world: World = {
    ...w,
    kept: {
      ...w.kept,
      [id]: heir,
      ...(knew ? { [old]: { ...k, died: { day, how: 'age' as const, place: k.home ?? '' } } } : {}),
    },
    people: knew ? { ...w.people, [old]: 'dead' } : w.people,
    memories,
    voices,
    next,
    passed: [...(w.passed ?? []), ...passedRow.map((r) => clean(r))],
  };
  return withPlayer({ ...s, world }, { ...s.player, people });
}

const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Each kept mortal keeper's door, passed on to whoever of the family holds it now. */
export function familiesTurn(s: GameState, day = s.calendar.day): GameState {
  let state = s;
  const year = yearOf(day);
  for (const id of Object.keys(s.world.kept).sort()) {
    if (!isFamilyKeeper(state.world, id)) continue;
    const k = state.world.kept[id]!;
    const h = holderIn(id, year);
    if (k.gen === undefined) {
      // Kept before families were: whoever holds it now is who you met.
      state = {
        ...state,
        world: {
          ...state.world,
          kept: { ...state.world.kept, [id]: { ...k, gen: h.gen, born: k.born ?? h.born } },
        },
      };
      continue;
    }
    if (h.gen > k.gen) state = passDoor(state, id, h, day);
  }
  return state;
}

/** The people you knew of the cast who died between two days: noted for the coming-back card. */
export function notePassed(s: GameState, from: number, day: number): GameState {
  const w = s.world;
  const rows = Object.entries(w.kept)
    .filter(
      ([id, k]) =>
        !!k.region && !!k.died && k.died.day > from && k.died.day <= day && !!s.player.people[id],
    )
    .filter(([id]) => !(w.passed ?? []).some((p) => p.id === id))
    .map(([id, k]) => ({ id, name: k.name, day: k.died!.day, how: k.died!.how }));
  const kept = (w.passed ?? []).filter((p) => day - p.day <= 3 * DAYS_PER_YEAR);
  if (!rows.length && kept.length === (w.passed ?? []).length) return s;
  return { ...s, world: { ...w, passed: [...kept, ...rows] } };
}

/** The coming-back card's lines: the mortals you knew who passed, and the cast you knew who died. */
export function passedLines(s: GameState, from: number, to: number): string[] {
  return (s.world.passed ?? [])
    .filter((p) => p.day > from && p.day <= to)
    .map((p) => {
      if (p.heir) {
        const heir = s.world.kept[p.heir]?.name ?? 'the next of the family';
        const at = p.place ? ` of ${nameOfPlace(p.place)}` : '';
        return `${p.name}${at}; ${heir} keeps the door now.`;
      }
      const how =
        p.how === 'duel'
          ? 'in a duel'
          : p.how === 'hunt'
            ? 'on a hunt'
            : 'at the end of their years';
      return `${p.name}, ${how}.`;
    });
}
