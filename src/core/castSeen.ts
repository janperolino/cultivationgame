// Seeing the cast (People and ties' N3; design § Professions, people and powers, The regional cast:
// Six ways you see them). The cast lives its own life and never seeks you out, so you meet it where
// it is: Here now on a place's screen, named once you know them or their renown has reached you and
// else a face with a read; the door they sit at by its standing, a Core elder only passing through a
// frontier town's teahouse; the Hidden Dragon and Earth lists on the boards; the last pill they bought
// off a shelf and the bounty they took; and what they did this season, as a place's word. Nothing
// here rolls but world content, seeded by the person, the place and the day.
import {
  CAST_LINES,
  DEATH_HOW,
  DOORS_BY_WANT,
  HERE_NOW_SHOWN,
  LIST_YARDSTICK,
  LISTS,
  SHOP_TRACE_DAYS,
  STANDING_PIECE_STEP,
  STANDING_STEP,
  STANDING_TOP,
  TAKEN_AFTER,
  TAKEN_GOALS,
  WORD_LINES,
  type ListId,
} from '../content/castSeen.ts';
import { SEASON_DAYS, type WantId } from '../content/cast.ts';
import { DAYS_PER_MONTH } from '../content/calendar.ts';
import { DOOR_KIND_OF, type DoorKindId } from '../content/doorKinds.ts';
import { encounterTemplate } from '../content/encounters/index.ts';
import { REGIONS, regionData } from '../content/map/index.ts';
import { NAME_KNOWN_AT } from '../content/resolver.ts';
import { template as rosterTemplate } from '../content/roster.ts';
import { REALMS, realm, realmIndex, stageName, type RealmId } from '../content/realms.ts';
import { fromCultivator } from './combat/combatant.ts';
import { fightEdge } from './combat/edge.ts';
import { generateCultivator } from './combat/generate.ts';
import type { Combatant } from './combat/combatant.ts';
import { placeFacts } from './crowd.ts';
import { bandOfRealm } from './map/depth.ts';
import { keptNpc } from './kept.ts';
import { isOrganization, theName } from './orgs/identity.ts';
import { fameOf } from './resolver/names.ts';
import { tiesOf } from './resolver/opinion.ts';
import type { RealmStage, World } from './resolver/world.ts';
import { hashSeed, Rng } from './rng.ts';
import type { GameState } from './state.ts';
import { realmStageOf } from './who.ts';

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The season a world day falls in (the cast's own count, from day 0). */
export const seasonOf = (day: number) => Math.floor(day / SEASON_DAYS);

/** Any place's name by its id: the region files' places and the written towns. */
export function nameOfPlace(id: string): string {
  for (const r of Object.values(REGIONS)) {
    const t = r.content.towns.find((x) => x.id === id);
    if (t) return t.name;
    const p = r.file.places.find((x) => x.id === id);
    if (p) return p.name;
  }
  return isOrganization(id) ? theName(id) : id;
}

/**
 * The place a home or whereabouts stands for on the map: a kingdom's people live in its seat town
 * (the March's at Pacified Fort), a sect's at its own seat, a place is itself.
 */
export function placeOfHome(
  region: string | undefined,
  id: string | null | undefined,
): string | null {
  if (!id) return null;
  return (region && regionData(region)?.content.homes[id]) || id;
}

/** Where a cast member stands this season, as a place on the map. */
export function standsAt(k: { region?: string; at?: string; home: string | null }): string | null {
  return placeOfHome(k.region, k.at ?? k.home);
}

// ── A door's standing ────────────────────────────────────────────────────────────────────────

/** The strongest realm a place keeps: its written top, else its kind's (a town Foundation). */
export function placeTop(placeId: string): RealmId {
  const f = placeFacts(placeId);
  return f.top ?? STANDING_TOP[f.at];
}

/**
 * The highest realm a door seats (N3's talk, Jan's "for now"): the place's top less its kind's step,
 * never under Qi Condensation. A trading house's upper room seats the top; its changer two under.
 */
export function doorStanding(placeId: string, kind: DoorKindId, piece?: string): RealmId {
  const own = piece ? STANDING_PIECE_STEP[piece.replace(/-\d+$/, '')] : undefined;
  const step = own ?? STANDING_STEP[kind];
  return REALMS[Math.max(0, realmIndex(placeTop(placeId)) - step)]!.id;
}

/** A door's kind by its piece on the sheet, a second firm of a kind ("house-2") as its kind. */
export function kindOfPiece(piece: string): DoorKindId | null {
  return DOOR_KIND_OF[piece] ?? DOOR_KIND_OF[piece.replace(/-\d+$/, '')] ?? null;
}

const seats = (standing: RealmId, r: RealmId) => realmIndex(r) <= realmIndex(standing);

// ── Who is here ──────────────────────────────────────────────────────────────────────────────

/** The want behind someone's act this season, read from the deeds it left. */
export function seasonWant(w: World, id: string, day: number): WantId {
  const from = seasonOf(day) * SEASON_DAYS;
  for (let i = w.deeds.length - 1; i >= 0; i--) {
    const d = w.deeds[i]!;
    if (d.day < from) break;
    if (d.actor !== id) continue;
    switch (d.kind) {
      case 'hunt':
      case 'trade':
        return 'greed';
      case 'join':
        return 'ambition';
      case 'duel':
        return 'revenge';
      case 'wed':
      case 'birth':
        return 'family';
      case 'journey':
        return 'curiosity';
    }
  }
  return 'home';
}

export interface Present {
  id: string;
  /** The door kind they are at, inside the place. */
  door: DoorKindId;
  /** Above every door the place seats: in the street on business, never sitting anywhere. */
  passing: boolean;
  named: boolean;
  /** Their name if named, else their read: "a Foundation cultivator of the Beast-Butcher Gate". */
  label: string;
  /** Their read, named or not. */
  read: string;
  realm: RealmStage;
  power: string | null;
  /** What brought them here this season, in a line. */
  doing: string;
  rank: { list: ListId; n: number } | null;
}

/**
 * Whether you have met someone: on your People screen, or they hold a memory of you (what P3.9b's
 * scenes and the road leave), the day of the last one.
 */
export function metDay(s: GameState, id: string): number | null {
  const r = s.player.people[id];
  let day = r ? r.heard : null;
  for (const m of s.world.memories)
    if (m.holder === id && m.about === s.player.id && (day === null || m.day > day)) day = m.day;
  return day;
}

export const hasMet = (s: GameState, id: string) => metDay(s, id) !== null;

/** Whether you know a cast member's name: met, on a list you can read, or their name carried here. */
export function isNamed(s: GameState, id: string): boolean {
  if (hasMet(s, id)) return true;
  if (listRank(s, id)) return true;
  const region = s.world.kept[id]?.region ?? s.map?.region ?? '';
  const day = s.calendar.day;
  return (
    Math.max(
      fameOf(s.world, id, region, 'renown', day),
      fameOf(s.world, id, region, 'infamy', day),
    ) >= NAME_KNOWN_AT
  );
}

/** A realm as a read says it: "a Foundation cultivator", "a Core cultivator". */
const READ_REALM: Partial<Record<RealmId, string>> = {
  'foundation-establishment': 'Foundation',
  'core-formation': 'Core',
};

/** "a Foundation cultivator of the Beast-Butcher Gate", "a Qi Condensation cultivator, no house". */
export function readOf(w: World, id: string): string {
  const k = w.kept[id];
  if (!k?.realm) return 'a mortal';
  const of =
    k.power && isOrganization(k.power) ? ` of ${theName(k.power)}` : ', of no house you can see';
  return `a ${READ_REALM[k.realm.realm] ?? realm(k.realm.realm).name} cultivator${of}`;
}

/** The cast at a place this season, dead or not: their whereabouts is the place. */
function castAt(w: World, placeId: string): string[] {
  const out: string[] = [];
  for (const [id, k] of Object.entries(w.kept)) {
    if (!k.region || !k.realm || w.people[id] === 'dead') continue;
    if (standsAt(k) === placeId) out.push(id);
  }
  return out.sort();
}

/** The door a cast member is at today: one their act goes to that seats them, seeded by the day. */
function doorFor(
  w: World,
  id: string,
  placeId: string,
  day: number,
): { door: DoorKindId; passing: boolean } {
  const k = w.kept[id]!;
  const want = seasonWant(w, id, day);
  const r = k.realm!.realm;
  const rng = new Rng(hashSeed(`door/${id}/${placeId}/${Math.floor(day)}`));
  // A hall and a training ground stand only at a power's own seat.
  const seat = !!placeFacts(placeId).power;
  const fit = (DOORS_BY_WANT[want] ?? DOORS_BY_WANT.home!).filter(
    (d) => (seat || (d !== 'hall' && d !== 'ground')) && seats(doorStanding(placeId, d), r),
  );
  if (fit.length) return { door: rng.pick(fit), passing: false };
  // Above everything the place seats: at its hall or its trading house's upper room, in passing.
  const power = placeFacts(placeId).power;
  return { door: power ? 'hall' : 'trading', passing: !seats(placeTop(placeId), r) };
}

/** A line of what someone is doing here, by their act and their station. */
export function doingLine(s: GameState, id: string, label: string, n = 0): string {
  const w = s.world;
  const k = w.kept[id]!;
  const day = s.calendar.day;
  const high = !!k.realm && !seats(placeTop(standsAt(k) ?? ''), k.realm.realm);
  const lines = high ? CAST_LINES.high! : (CAST_LINES[seasonWant(w, id, day)] ?? CAST_LINES.home!);
  const rng = new Rng(hashSeed(`doing/${id}/${Math.floor(day)}/${n}`));
  return capital(rng.pick(lines).replace('{name}', label));
}

/**
 * Who of the cast is here now (design § Six ways you see them, Here now): named once you know them,
 * else their read, people you know first, then by realm. A door narrows it to who sits there.
 */
export function presentHere(
  s: GameState,
  placeId: string,
  door: DoorKindId | null = null,
  day = s.calendar.day,
): Present[] {
  // The screens ask every tick: kept by the world and the day, since nothing here moves inside one.
  const key = `${placeId}|${door ?? ''}|${Math.floor(day)}|${Object.keys(s.player.people).length}`;
  let seen = PRESENT.get(s.world);
  if (!seen) PRESENT.set(s.world, (seen = new Map()));
  const hit = seen.get(key);
  if (hit) return hit;
  const all = presentNow(s, placeId, door, day);
  seen.set(key, all);
  return all;
}

const PRESENT = new WeakMap<World, Map<string, Present[]>>();

function presentNow(
  s: GameState,
  placeId: string,
  door: DoorKindId | null,
  day: number,
): Present[] {
  const w = s.world;
  const out: Present[] = [];
  for (const id of castAt(w, placeId)) {
    const k = w.kept[id]!;
    const at = doorFor(w, id, placeId, day);
    if (door && at.door !== door) continue;
    const named = isNamed(s, id);
    const read = readOf(w, id);
    const label = named ? k.name : read;
    out.push({
      id,
      door: at.door,
      passing: at.passing,
      named,
      label,
      read,
      realm: k.realm!,
      power: k.power,
      doing: doingLine(s, id, label),
      rank: listRank(s, id),
    });
  }
  const known = (p: Present) => (hasMet(s, p.id) ? 0 : p.named ? 1 : 2);
  const strength = (p: Present) => realmIndex(p.realm.realm) * 10 + p.realm.stage;
  return out.sort(
    (a, b) =>
      known(a) - known(b) || strength(b) - strength(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** Here now's row: the first seven, and how many more. */
export function hereNowRow(s: GameState, placeId: string, door: DoorKindId | null = null) {
  const all = presentHere(s, placeId, door);
  return {
    shown: all.slice(0, HERE_NOW_SHOWN),
    more: Math.max(0, all.length - HERE_NOW_SHOWN),
    all,
  };
}

/** Where a cast member is this season, in words, for their page and their card. */
export function whereaboutsLine(s: GameState, id: string): string | null {
  const k = s.world.kept[id];
  if (!k?.region) return null;
  if (k.died) return `died ${deathHow(s.world, id)}`;
  const at = standsAt(k);
  if (!at) return null;
  return at === placeOfHome(k.region, k.home)
    ? `at home, at ${nameOfPlace(at)}`
    : `at ${nameOfPlace(at)} this season`;
}

function deathHow(w: World, id: string): string {
  const d = w.kept[id]!.died!;
  return (DEATH_HOW[d.how] ?? DEATH_HOW.age!)
    .replace('{place}', nameOfPlace(d.place))
    .replace('{by}', d.by ? (w.kept[d.by]?.name ?? 'another') : 'another');
}

// ── The lists ────────────────────────────────────────────────────────────────────────────────

/** A list's yardstick: a roster cultivator at a fixed stage of the list's realm. */
function yardstick(list: ListId): Combatant {
  const y = LIST_YARDSTICK[list];
  const t = rosterTemplate(y.template);
  if (t.kind !== 'cultivator') throw new Error(`No cultivator ${y.template}`);
  return generateCultivator(t, LISTS[list].realm, y.stage, new Rng(hashSeed(`yardstick/${list}`)))
    .combatant;
}

/** A sheet's strength against the yardstick: what felling it would cost them over what it costs you. */
function strengthOf(c: Combatant, yard: Combatant): number {
  const e = fightEdge(c, [yard]);
  return Number.isFinite(e.ratio) ? e.ratio : 1e6;
}

/**
 * A region's lists as its season turns (design § The lists): its 50 strongest at Qi Condensation
 * and 30 at Foundation, by the sheet's strength; you are on one once you rank.
 */
export function rankLists(s: GameState, region: string, season: number): GameState {
  const w = s.world;
  if (w.lists?.[region]?.season === season) return s;
  const entries: Record<ListId, { id: string; n: number }[]> = { hidden: [], earth: [] };
  const yard = { hidden: yardstick('hidden'), earth: yardstick('earth') };
  const listOf = (r: RealmId): ListId | null =>
    r === LISTS.hidden.realm ? 'hidden' : r === LISTS.earth.realm ? 'earth' : null;
  for (const [id, k] of Object.entries(w.kept)) {
    if (k.region !== region || !k.realm || w.people[id] === 'dead') continue;
    const list = listOf(k.realm.realm);
    const npc = list && keptNpc(w, id);
    if (!list || !npc) continue;
    entries[list].push({ id, n: strengthOf({ ...npc.combatant, id }, yard[list]) });
  }
  // You, by your own sheet, in the region you stand in.
  const r = realmStageOf(s, s.player.id);
  const yours = listOf(r.realm);
  if (yours && (s.map?.region ?? region) === region)
    entries[yours].push({
      id: s.player.id,
      n: strengthOf(fromCultivator(s.player, 'you'), yard[yours]),
    });
  const top = (list: ListId) =>
    entries[list]
      .sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1))
      .slice(0, LISTS[list].size)
      .map((x) => x.id);
  return {
    ...s,
    world: {
      ...w,
      lists: { ...w.lists, [region]: { season, hidden: top('hidden'), earth: top('earth') } },
    },
  };
}

/** Someone's place on their region's list as it was posted, or null. */
export function listRank(s: GameState, id: string): { list: ListId; n: number } | null {
  const region = s.world.kept[id]?.region ?? s.map?.region;
  const l = region ? s.world.lists?.[region] : undefined;
  if (!l) return null;
  for (const list of ['hidden', 'earth'] as const) {
    const i = l[list].indexOf(id);
    if (i >= 0) return { list, n: i + 1 };
  }
  return null;
}

export interface ListRow {
  n: number;
  id: string;
  you: boolean;
  named: boolean;
  label: string;
  power: string | null;
  realm: RealmStage;
}

/** A list as the board shows it: named, since a list is renown reaching you. */
export function listRows(s: GameState, region: string, list: ListId): ListRow[] {
  const ids = s.world.lists?.[region]?.[list] ?? [];
  return ids.map((id, i) => {
    const you = id === s.player.id;
    const k = s.world.kept[id];
    return {
      n: i + 1,
      id,
      you,
      named: you || hasMet(s, id),
      label: you ? s.player.name : (k?.name ?? id),
      power: you ? null : (k?.power ?? null),
      realm: you
        ? realmStageOf(s, s.player.id)
        : (k?.realm ?? { realm: LISTS[list].realm, stage: 1 }),
    };
  });
}

/** "4th on the Hidden Dragon list". */
export function rankWords(r: { list: ListId; n: number }): string {
  const n = r.n;
  const th = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${th} on the ${LISTS[r.list].name}`;
}

// ── Traces, where they compete ───────────────────────────────────────────────────────────────

/** A cast member's buy lands on the shop's trace: read on its emptied lot for a season. */
export function traceBuy(w: World, shop: string, who: string, item: string, day: number): World {
  return { ...w, traces: { ...w.traces, [shop]: { who, item, day } } };
}

/** "the last went yesterday to an inner disciple of the Gate", for a lot of this item, or null. */
export function shopTrace(s: GameState, shop: string, item: string): string | null {
  const t = s.world.traces?.[shop];
  const day = s.calendar.day;
  if (!t || t.item !== item || day - t.day > SHOP_TRACE_DAYS) return null;
  const who = isNamed(s, t.who) ? s.world.kept[t.who]?.name : readOf(s.world, t.who);
  return `the last went ${agoWords(day - t.day)} to ${who ?? 'a cultivator'}`;
}

function agoWords(d: number): string {
  const n = Math.floor(d);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return 'last season';
}

/**
 * Who of the cast took a board's posting this month, and the day (design § They compete): its first
 * bounty or core hunt goes to the most notable hunter whose home is the board's place, whose
 * season's act was a hunt and whose realm reaches the posting's band. Read, never stored.
 */
export function castTakings(
  s: GameState,
  postings: readonly { id: string; board: string; template: string; band: number }[],
): Map<string, { who: string; day: number }> {
  const out = new Map<string, { who: string; day: number }>();
  const w = s.world;
  const monthStart = Math.floor(s.calendar.day / DAYS_PER_MONTH) * DAYS_PER_MONTH;
  const p = postings.find((x) => {
    const goal = encounterTemplate(x.template).goal;
    return !!goal && (TAKEN_GOALS as readonly string[]).includes(goal);
  });
  if (!p) return out;
  const hunters = Object.entries(w.kept)
    .filter(
      ([id, k]) =>
        !!k.region &&
        !!k.realm &&
        w.people[id] !== 'dead' &&
        placeOfHome(k.region, k.home) === p.board &&
        bandOfRealm(k.realm.realm, k.realm.stage) >= p.band &&
        w.deeds.some(
          (d) => d.actor === id && d.kind === 'hunt' && d.day >= monthStart - SEASON_DAYS,
        ),
    )
    .map(([id, k]) => ({ id, n: realmIndex(k.realm!.realm) * 10 + k.realm!.stage }))
    .sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1));
  const who = hunters[0];
  if (!who) return out;
  const rng = new Rng(hashSeed(`taken/${p.id}`));
  out.set(p.id, { who: who.id, day: monthStart + rng.int(TAKEN_AFTER[0], TAKEN_AFTER[1]) });
  return out;
}

/** "taken by Hu Wei, 9 days ago", or null while it still hangs. */
export function takenWords(
  s: GameState,
  t: { who: string; day: number } | undefined,
): string | null {
  if (!t || t.day > s.calendar.day) return null;
  const who = isNamed(s, t.who) ? s.world.kept[t.who]!.name : readOf(s.world, t.who);
  return `taken by ${who}, ${agoWords(s.calendar.day - t.day)}`;
}

// ── Word of a place ──────────────────────────────────────────────────────────────────────────

/**
 * What a place's own cast did this season and the last (design § Word of a place): a breakthrough
 * into a realm, a death, a duel, a new house, a companion, a child, a journey. Heard at the place and
 * its teahouse; rumors across regions stay with the living world.
 */
export function castWord(s: GameState, placeId: string, day = s.calendar.day): string[] {
  const w = s.world;
  const from = (seasonOf(day) - 1) * SEASON_DAYS;
  const ofHere = (id: string) => {
    const k = w.kept[id];
    return !!k?.region && (placeOfHome(k.region, k.home) === placeId || standsAt(k) === placeId);
  };
  const name = (id: string) => (isNamed(s, id) ? (w.kept[id]?.name ?? id) : readOf(w, id));
  const when = (d: number) => (seasonOf(d) === seasonOf(day) ? ' this season' : ' last season');
  const out: { kind: string; text: string }[] = [];
  for (let i = w.deeds.length - 1; i >= 0; i--) {
    const d = w.deeds[i]!;
    if (d.day < from) break;
    const who = d.kind === 'death' ? d.victim : d.actor;
    if (!who || !ofHere(who) || d.day > day) continue;
    const line = WORD_LINES[d.kind];
    if (!line) continue;
    let text = line.replace('{name}', name(who)).replace('{when}', when(d.day));
    if (d.kind === 'death') {
      text = text.replace('{how}', deathHow(w, who));
    } else if (d.kind === 'duel' && d.victim) {
      const won = w.deeds.some(
        (x) => x.kind === 'death' && x.victim === d.victim && x.day === d.day,
      )
        ? 'killed them'
        : (w.kept[who]?.hurt ?? -1) >= seasonOf(d.day) + 1
          ? 'lost'
          : 'won';
      text = text
        .replace('{other}', name(d.victim))
        .replace('{where}', ` at ${nameOfPlace(d.place)}`)
        .replace('{result}', won);
    } else if (d.kind === 'join') {
      text = text.replace(
        '{power}',
        d.power && isOrganization(d.power) ? theName(d.power) : 'another house',
      );
    } else if (d.kind === 'wed' && d.victim) {
      text = text.replace('{other}', name(d.victim));
    } else if (d.kind === 'journey') {
      text = text.replace('{place}', nameOfPlace(d.place));
    }
    out.push({ kind: d.kind, text });
  }
  // A breakthrough into a realm: the first stage reached since the season before.
  for (const id of Object.keys(w.kept).sort()) {
    const k = w.kept[id]!;
    if (!k.region || !k.realm || k.realm.stage !== 1 || !ofHere(id)) continue;
    if (k.realm.realm === 'qi-condensation' || (k.since ?? -1) < from || (k.since ?? 0) > day)
      continue;
    out.push({
      kind: 'breakthrough',
      text: WORD_LINES.breakthrough!.replace('{name}', name(id))
        .replace('{realm}', realm(k.realm.realm).name)
        .replace('{when}', when(k.since!)),
    });
  }
  // What a place talks of first: a death, a breakthrough, a duel, then the rest; one journey at most.
  const order = (kind: string) => {
    const i = WORD_ORDER.indexOf(kind);
    return i < 0 ? WORD_ORDER.length : i;
  };
  const sorted = out
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => order(a.kind) - order(b.kind) || a.i - b.i);
  const journey = sorted.findIndex((x) => x.kind === 'journey');
  return sorted
    .filter((x, i) => x.kind !== 'journey' || i === journey)
    .slice(0, WORD_SHOWN)
    .map((x) => x.text);
}

/** The kinds of word a place talks of first, and how many lines of it it keeps. */
const WORD_ORDER = ['death', 'breakthrough', 'duel', 'wed', 'join', 'birth', 'journey'];
const WORD_SHOWN = 6;

/** A cast line for Around you: someone here now at their act's small parts. */
export function aroundCastLine(s: GameState, placeId: string, n: number): string | null {
  const here = presentHere(s, placeId);
  if (!here.length) return null;
  const rng = new Rng(hashSeed(`around-cast/${placeId}/${Math.floor(s.calendar.day)}/${n}`));
  const p = rng.pick(here);
  return doingLine(s, p.id, p.label, n);
}

/** Their companion, if they have one: who walks the road with them. */
export function companionOf(w: World, id: string): string | null {
  const t = tiesOf(w, id).find(
    (x) => x.kind === 'dao-companion' && w.people[x.other] !== 'dead' && !!w.kept[x.other]?.realm,
  );
  return t?.other ?? null;
}

/** "Foundation, early", for a card. */
export function realmWords(r: RealmStage): string {
  return `${realm(r.realm).name}, ${stageName(r.realm, r.stage)}`;
}
