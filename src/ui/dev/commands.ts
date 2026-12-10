// The dev console's commands: testing shortcuts that change the open life through the same rules
// the game uses where they can (time runs through the day step, breakthroughs roll their odds,
// cards go through the feed), and set numbers directly where testing needs a jump. Dev builds only.
import { addStanding } from '../../core/resolver/opinion.ts';
import { hasQuest, quest } from '../../content/quests.ts';
import { finishAllGuides } from '../../core/guides.ts';
import { takeQuest } from '../../core/journal.ts';
import { standingOf } from '../../core/resolver/world.ts';
import { huntOf, seeUse } from '../../core/guarded.ts';
import { actorFromCultivator, plainActor } from '../../core/resolver/actor.ts';
import { DAYS_PER_MONTH, DAYS_PER_YEAR } from '../../content/calendar.ts';
import { BOND_IDS, type BondId } from '../../content/bonds.ts';
import {
  ENCOUNTERS,
  encounterTemplate,
  hasEncounterTemplate,
} from '../../content/encounters/index.ts';
import { contact } from '../../core/map/encounters.ts';
import { backerDev, fightDev, goInDev } from '../goin.ts';
import { useRtOpen } from '../realtime/open.ts';
import { ensureMap, getDevPace, hereWords, mapOf, setDevPace } from '../../core/map/travel.ts';
import { enterAt } from '../../core/map/gate.ts';
import { raise } from '../../core/map/fog.ts';
import { placeById } from '../../core/map/region.ts';
import { LANDMARK_STATES, type Encounter, type LandmarkState } from '../../core/map/schema.ts';
import { go } from '../nav.ts';
import { HOME_REGION } from '../../content/resolver.ts';
import { makeBond } from '../../core/resolver/followers.ts';
import { addFame } from '../../core/resolver/names.ts';
import { SEAT_IDS, type SeatId } from '../../content/organizations.ts';
import { hasJob, job, JOBS } from '../../content/jobs.ts';
import { BRANCHES } from '../../content/hours.ts';
import {
  CRAFT_IDS,
  RECIPES,
  STARTER_TOOLS,
  hasRecipe,
  recipe,
  type CraftId,
} from '../../content/crafts.ts';
import { slipId } from '../../content/catalogs/index.ts';
import { CROPS, seedId } from '../../content/farming.ts';
import { takePlot } from '../../core/farming.ts';
import { fieldsHere } from '../../core/map/fields.ts';
import { veinsOf } from '../../core/map/veins.ts';
import { jobsView, quitJob, takeJob } from '../../core/jobs.ts';
import {
  addBalance,
  allowanceOf,
  becomeGuest,
  guardedKnown,
  houseOf,
  membership,
  setSeat,
  donate,
  innerTrial,
  isOrganization,
  joinPower,
  leavePower,
  membershipsView,
  takeLesson,
  engageProtector,
  organization,
  rangeWords,
  realmStageOf,
  seatRanges,
  seatTitle,
  theName,
} from '../../core/organizations.ts';
import { CARDS, card, hasCard } from '../../content/cards/index.ts';
import { CRAFT_DECK, craftWords } from '../../core/craftDeck.ts';
import { openCommissions } from '../../core/commissions.ts';
import { COMBAT_DAO_IDS, isCombatDao } from '../../content/daos.ts';
import { LADDERS, type LadderId } from '../../content/cultivation.ts';
import { COPY_KINDS, copyId, copyTitle, hasCopy } from '../../content/copies.ts';
import { hasItem, item, ITEMS, variantId } from '../../content/items.ts';
import { hasManual, MANUALS } from '../../content/manuals.ts';
import { TREES, treeNode } from '../../content/trees/index.ts';
import { registerManuals } from '../../content/nodes.ts';
import { hasMethod, METHODS } from '../../content/methods.ts';
import { hasRoutine, ROUTINES } from '../../content/routines.ts';
import { hasTechnique, TECHNIQUES } from '../../content/techniques.ts';
import { playDay, resolveByDefault } from '../../core/cards.ts';
import { barSize, majorCheck } from '../../core/cultivation.ts';
import { gainInsight } from '../../core/insight.ts';
import { capstoneOf, intentMoment, intentStage, readyingTier } from '../../core/intent.ts';
import {
  attentionFactor,
  heatLimit,
  heatUnsettled,
  inhaling,
  orbPosition,
} from '../../core/attention.ts';
import {
  breakThrough,
  gainCopy,
  gainManual,
  gainMethod,
  gainRoutine,
  gainTechnique,
  practice,
  readCopy,
} from '../../core/life.ts';
import { advance, daysPerRealMs } from '../../core/loop.ts';
import { madeUpLife } from '../../core/fixtures/madeUpLife.ts';
import { madeUpManuals } from '../../core/fixtures/madeUpManuals.ts';
import { addItem, ageYears, daysLived, withPlayer, type GameState } from '../../core/state.ts';
import { toolsHeld } from '../../core/crafts.ts';
import { dwellingName, dwellingPlaceName, readSite } from '../../core/dwellings.ts';
import { bandAt } from '../../core/map/depth.ts';
import { arrayBand } from '../../core/arrays.ts';
import { RAIDERS } from '../../content/dwellings.ts';
import { formatDays, formatLadder, formatNumber } from '../format.ts';
import { screens } from '../screens.ts';
import { useSeat } from '../seat.ts';
import type { GameStore } from '../store.ts';
import { shop, SHOP_KIND_INFO, SHOPS } from '../../content/shops.ts';
import { marketSum, restAt, restOf, whyOf } from '../../core/making.ts';
import { priceWords, purseWords } from '../../core/purse.ts';
import { addCraftFame } from '../../core/craftRenown.ts';
import { buy, haggle, repair, sell, shelf, type ShopResult } from '../../core/shops.ts';
import {
  addProsperity,
  goodName,
  market,
  MARKETS,
  prosperityOf,
  prosperityWord,
  reachOf,
  seenIn,
  shopLots,
  shopPurse,
  shopTiers,
  supplyOf,
  thingOfGood,
  writtenProsperity,
} from '../../core/markets.ts';
import { soundConsole } from '../sound/index.ts';

export type Output = string | string[];

// `shelf`'s made-up manuals are known from the start in dev builds, before any save loads, so a
// life the command filled reloads with its bookcase whole. Production builds never hold them.
const MADE_UP = madeUpManuals(150);
if (import.meta.env.DEV) registerManuals(MADE_UP.manuals);

import {
  listRank,
  listRows,
  nameOfPlace,
  presentHere,
  rankLists,
  rankWords,
  realmWords,
} from '../../core/castSeen.ts';
import { holderIn } from '../../core/families.ts';
import { remember } from '../../core/resolver/opinion.ts';
import { HOME_MAP_REGION } from '../../content/map/index.ts';
import { SEASON_DAYS } from '../../content/cast.ts';

/** A kept person's name for a console line. */
const g0Name = (s: GameState, id: string) => s.world.kept[id]?.name ?? id;

interface Command {
  usage: string;
  help: string;
  run(args: string[], store: GameStore): Output;
}

const UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };

/**
 * "90s", "30m", "2h" are real time; "10d" and "2y" are game days and years on the current clock.
 * A bare number is minutes.
 */
export function parseTime(text: string | undefined, s: GameState): number | null {
  const m = /^(\d+(?:\.\d+)?)(ms|s|m|h|d|y)?$/.exec(text?.trim() ?? '');
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] ?? 'm';
  if (unit === 'd') return n / daysPerRealMs(s);
  if (unit === 'y') return (n * DAYS_PER_YEAR) / daysPerRealMs(s);
  return n * UNITS[unit]!;
}

const isLadder = (x: string | undefined): x is LadderId => LADDERS.includes(x as LadderId);

/** Applies a change to the open life, or says why it can't. */
function apply(store: GameStore, change: (s: GameState) => GameState, done: Output): Output {
  const err = store.devApply(change);
  return err ?? done;
}

function needGame(store: GameStore): GameState {
  if (!store.game) throw new Error('No life is open. Start or open one in Settings.');
  return store.game;
}

function summary(s: GameState, speed: number): string[] {
  const p = s.player;
  return [
    `${p.name}, ${formatLadder(p.qi)}; body ${formatLadder(p.body)}; soul ${formatLadder(p.soul)}`,
    `age ${ageYears(p, s.calendar.day).toFixed(2)} · day ${Math.floor(s.calendar.day)} · ${formatDays(daysLived(p, s.calendar.day))} lived`,
    `qi bar ${formatNumber(p.qi.bar)} / ${formatNumber(barSize(p.qi))} · insight ${formatNumber(p.insight.current)} (earned ${formatNumber(p.insight.earned)}) · stones ${formatNumber(p.stones)}`,
    `origin ${p.origin ? `${p.origin.id}/${p.origin.choice}` : 'none'} · root ${p.root} (${p.rootElements.join(', ')}) · talents ${p.talents.join(', ') || 'none'}`,
    `cards waiting: ${s.cards.pending.map((c) => c.card).join(', ') || 'none'} · clock ×${speed}`,
  ];
}

/** A raid card's words and vars at your first claimed site, as the month's raid would set them. */
function raidWords(s: GameState, id: string) {
  if (id !== 'raid-beast' && id !== 'raid-thieves') return null;
  const d = s.player.dwellings.find((x) => x.held === 'claimed');
  if (!d) return null;
  const r = readSite(s, d);
  const here = s.map?.inside === d.place && !s.map.course ? 1 : 0;
  return {
    words: {
      site: dwellingName(s, d).toLowerCase(),
      where: dwellingPlaceName(s, d),
      _place: d.place,
    },
    vars: { here, band: id === 'raid-beast' ? (r?.beastRaider ?? 0) : (r?.raider ?? 0) },
  };
}

export const COMMANDS: Record<string, Command> = {
  rt: {
    usage: 'rt',
    help: 'Opens the real-time fight prototype (also ?rt in the URL): a duel and the stress test.',
    run() {
      useRtOpen.getState().setOpen(true);
      return 'Real-time fight opened. Esc in a fight goes back to its launcher; Close shuts it.';
    },
  },
  mapspike: {
    usage: 'mapspike',
    help: 'Opens the busy-map spike (plan.md, RS) by reloading at ?map-spike, where the dev server isolates the page for SharedArrayBuffer.',
    run() {
      location.search = '?map-spike';
      return 'Reloading at ?map-spike…';
    },
  },
  help: {
    usage: 'help [command]',
    help: 'Lists the commands, or explains one.',
    run([name]) {
      if (name) {
        const c = COMMANDS[name];
        return c ? [c.usage, c.help] : `No command "${name}".`;
      }
      return Object.values(COMMANDS).map((c) => `${c.usage.padEnd(30)} ${c.help}`);
    },
  },
  sound: {
    usage: 'sound [cue]',
    help: 'Shows what music and ambience play now, or plays an effect from the cue table.',
    run: ([id]) => soundConsole(id),
  },
  speed: {
    usage: 'speed [n]',
    help: 'Shows or sets the clock multiplier (1 is real time). Kept in the URL.',
    run([n], store) {
      if (n === undefined) return `Clock ×${store.speed}.`;
      const v = Number(n);
      if (!Number.isFinite(v) || v <= 0 || v > 1_000_000) return 'Give a number above 0.';
      store.setSpeed(v);
      return `Clock ×${v}: a real minute is ${formatNumber(v)} minutes of play.`;
    },
  },
  skip: {
    usage: 'skip <time>',
    help: 'Plays time forward online: 90s, 30m, 2h real, or 10d, 2y of game time.',
    run([t], store) {
      const s = needGame(store);
      const ms = parseTime(t, s);
      if (ms === null) return 'Give a time like 30m, 2h, 10d or 1y.';
      const r = advance(s, ms, { step: playDay });
      const err = store.devApply(() => r.state);
      if (err) return err;
      const edge = r.atEdge ? ' Time stopped at the lifespan edge.' : '';
      return `Skipped ${formatDays(r.days)}: qi at ${formatLadder(r.state.player.qi)}.${edge}`;
    },
  },
  away: {
    usage: 'away <time>',
    help: 'Leaves and comes back after that much real time (offline, capped at 12h): the coming-back card.',
    run([t], store) {
      const s = needGame(store);
      const ms = parseTime(t, s);
      if (ms === null) return 'Give a time like 30m or 4h.';
      return store.devAway(ms) ?? 'Back from seclusion; see Cultivate.';
    },
  },
  insight: {
    usage: 'insight <n>',
    help: 'Adds insight, spendable and earned.',
    run([n], store) {
      const v = Number(n);
      if (!Number.isFinite(v) || v <= 0) return 'Give a positive number.';
      return apply(store, (s) => withPlayer(s, gainInsight(s.player, v)), `Insight +${v}.`);
    },
  },
  stones: {
    usage: 'stones <n>',
    help: 'Adds spirit stones (negative takes them away).',
    run([n], store) {
      const v = Number(n);
      if (!Number.isFinite(v)) return 'Give a number.';
      return apply(
        store,
        (s) => withPlayer(s, { ...s.player, stones: Math.max(0, s.player.stones + v) }),
        `Stones ${v >= 0 ? '+' : ''}${v}.`,
      );
    },
  },
  meet: {
    usage: 'meet [template] [band]',
    help: 'Lists the encounter templates; with an id, it meets you where you stand now (P3.7), settled by your stance or waiting.',
    run([id, b], store) {
      if (!id)
        return ENCOUNTERS.map(
          (t) =>
            `${t.id}: ${t.kind}${t.goal ? ` (${t.goal})` : ''}, bands ${t.bands[0]}–${t.bands[1]}`,
        );
      if (!hasEncounterTemplate(id)) return `No template ${id}.`;
      return apply(
        store,
        (s0) => {
          const s = ensureMap(s0);
          const t = encounterTemplate(id);
          const enc: Encounter = {
            id: `dev-${Math.floor(s.calendar.day * 1000)}`,
            template: id,
            seed: Math.floor(s.calendar.day * 7919) % 2147483647,
            band: b !== undefined && Number.isFinite(Number(b)) ? Number(b) : t.bands[0],
            at: [s.map!.at[0], s.map!.at[1]],
            meetAt: null,
            state: 'sensed',
            how: 'seen',
            tried: [],
            day: s.calendar.day,
            where: hereWords(s),
          };
          // You're there: a fight your stance isn't sure of is played or waits (Fights you play).
          return contact(
            { ...s, map: { ...s.map!, encounters: [...s.map!.encounters, enc] } },
            enc.id,
            true,
          );
        },
        `Met ${id}.`,
      );
    },
  },
  goin: {
    usage: 'goin <template|here|streets|door id|fight|backer>',
    help: 'Goes into a scene (P3.9) on your OpenRouter key: an encounter template set down where you stand, Go in here, or inside a place its streets or a door by its id (P3.9b).',
    run([id, ...rest], store) {
      if (!id)
        return [
          'goin here',
          'goin fight [who] (in a scene: attack someone there)',
          'goin backer [who] (in a scene: give someone a backer two realms up, and hurt them)',
          'goin streets (inside a place)',
          'goin <door id> (inside a place: inn, teahouse, stall, elders…)',
          ...ENCOUNTERS.map((t) => `goin ${t.id} (${t.kind})`),
        ];
      const s0 = needGame(store);
      // Inside a scene (P3.9c): a fight with someone in your frame, or a backer for them.
      if (id === 'fight') return fightDev(rest[0]) ?? 'A fight.';
      if (id === 'backer') return backerDev(rest[0]) ?? 'They have a backer now.';
      if (s0.map?.inside && !hasEncounterTemplate(id) && id !== 'here')
        return goInDev(id === 'streets' ? 'place:' : `place:${id}`) ?? `Going in: ${id}.`;
      if (id !== 'here' && !hasEncounterTemplate(id)) return `No template ${id}.`;
      const s = needGame(store);
      if (!s.map) store.devApply(ensureMap);
      return goInDev(id) ?? `Going in: ${id}.`;
    },
  },
  at: {
    usage: 'at <place id>',
    help: 'Stands you at a place on the map, outside it, with no course.',
    run([id], store) {
      const s = needGame(store);
      const map = s && mapOf(ensureMap(s));
      const p = map && id ? placeById(map, id) : null;
      if (!p) return `No place ${id ?? ''} on the map.`;
      return apply(
        store,
        (g) => {
          const m = ensureMap(g);
          // Seen in your fog, so the Map offers to go in (the crafts checkpoint's note).
          const life = raise(m.map!, p.id, 'seen');
          return { ...m, map: { ...life, at: [p.x, p.y], course: null, inside: null } };
        },
        `At ${p.name}.`,
      );
    },
  },
  cast: {
    usage: 'cast [place id]',
    help: 'Lists the cast here now (N3): named or read, their realm, the door they sit at, passing through.',
    run([id], store) {
      const s = needGame(store);
      const at = id ?? s.map?.inside ?? null;
      if (!at) return 'Stand inside a place, or give one.';
      const here = presentHere(s, at);
      if (!here.length) return `Nobody of the cast is at ${nameOfPlace(at)} this season.`;
      return here.map(
        (p) =>
          `${p.id}: ${p.label}${p.named ? '' : ' (read)'} · ${realmWords(p.realm)} · ${p.door}${p.passing ? ' · passing' : ''}${p.rank ? ` · ${rankWords(p.rank)}` : ''}`,
      );
    },
  },
  castat: {
    usage: 'castat <cast id> [place id]',
    help: 'Moves a cast member to a place this season (N3), your place by default: Here now shows them there.',
    run([who, id], store) {
      const s = needGame(store);
      const at = id ?? s.map?.inside ?? null;
      if (!who || !s.world.kept[who]?.region) return 'Give a cast member’s id (see `cast`).';
      if (!at) return 'Stand inside a place, or give one.';
      return apply(
        store,
        (g) => ({
          ...g,
          world: { ...g.world, kept: { ...g.world.kept, [who]: { ...g.world.kept[who]!, at } } },
        }),
        `${g0Name(s, who)} is at ${nameOfPlace(at)} this season.`,
      );
    },
  },
  meetcast: {
    usage: 'meetcast <cast id>',
    help: 'They have met you (N3): an evening spent with you, so their name shows on Here now.',
    run([who], store) {
      const s = needGame(store);
      if (!who || !s.world.kept[who]) return 'Give a kept id (see `cast`).';
      return apply(
        store,
        (g) => ({
          ...g,
          world: remember(
            g.world,
            { holder: who, about: g.player.id, row: 'company', known: [who, g.player.id] },
            g.calendar.day,
          ),
        }),
        `${g0Name(s, who)} has met you.`,
      );
    },
  },
  lists: {
    usage: 'lists',
    help: 'Posts the region’s Hidden Dragon and Earth lists now (N3), as a season’s turn would.',
    run(_, store) {
      const s = needGame(store);
      const region = s.map?.region ?? HOME_MAP_REGION;
      const out = apply(
        store,
        (g) => {
          const lists = { ...g.world.lists };
          delete lists[region];
          const fresh = { ...g, world: { ...g.world, lists } };
          return rankLists(fresh, region, Math.floor(g.calendar.day / SEASON_DAYS));
        },
        'Posted.',
      );
      const g = store.game ?? s;
      const you = listRank(g, g.player.id);
      return [
        typeof out === 'string' ? out : 'Posted.',
        `Hidden Dragon: ${listRows(g, region, 'hidden')
          .slice(0, 5)
          .map((r) => `${r.n} ${r.label}`)
          .join(', ')}`,
        `Earth: ${listRows(g, region, 'earth')
          .slice(0, 5)
          .map((r) => `${r.n} ${r.label}`)
          .join(', ')}`,
        you ? `You: ${rankWords(you)}` : 'You aren’t on a list yet.',
      ];
    },
  },
  gather: {
    usage: 'gather <duel|wed|funeral> [days] [id] [id]',
    help: 'Announces a gathering at your place in that many days (N3), heard now: two of the cast here by default, the strongest first.',
    run([kind, d, a, b], store) {
      const s = needGame(store);
      const at = s.map?.inside;
      if (!at) return 'Stand inside a place first.';
      if (kind !== 'duel' && kind !== 'wed' && kind !== 'funeral')
        return 'Give duel, wed or funeral.';
      const here = presentHere(s, at).map((p) => p.id);
      const who = [a ?? here[0], b ?? here[1]].filter((x): x is string => !!x);
      if (who.length < (kind === 'funeral' ? 1 : 2))
        return 'Not enough of the cast here (see `cast`, `castat`).';
      const days = Number(d ?? 0);
      return apply(
        store,
        (g) => {
          const season = Math.floor(g.calendar.day / SEASON_DAYS);
          const id = `${kind}:${who[0]}:dev${Math.floor(g.calendar.day)}`;
          const day = Math.floor(g.calendar.day) + days + 10 / 24;
          const ga = {
            id,
            kind,
            who: kind === 'funeral' ? [who[0]!] : who.slice(0, 2),
            place: at,
            region: g.map?.region ?? HOME_MAP_REGION,
            day,
            heard: g.calendar.day,
            announced: true,
          } as const;
          void season;
          return {
            ...g,
            world: {
              ...g.world,
              gatherings: [...(g.world.gatherings ?? []), { ...ga, who: [...ga.who] }],
            },
          };
        },
        `Announced: ${kind} of ${who.join(' and ')} at ${nameOfPlace(at)} in ${days} days.`,
      );
    },
  },
  family: {
    usage: 'family <keeper id> [years]',
    help: 'Who of a mortal keeper’s family holds the door now and in that many years (N3).',
    run([id, y], store) {
      const s = needGame(store);
      if (!id) return 'Give a keeper id, keeper:<shop> or keeper:<place>:<door>.';
      const year = Math.floor(s.calendar.day / DAYS_PER_YEAR);
      const out: string[] = [];
      for (const dy of [0, Number(y ?? 30), Number(y ?? 30) * 2]) {
        const h = holderIn(id, year + dy);
        out.push(`in ${dy} years: generation ${h.gen}, ${year + dy - h.born} years old`);
      }
      return out;
    },
  },
  in: {
    usage: 'in <place id>',
    help: 'Stands you at a place and goes in through its gate, as Enter would (A6: a gate shut to you is looked at from the World).',
    run([id], store) {
      const s = needGame(store);
      const map = s && mapOf(ensureMap(s));
      const p = map && id ? placeById(map, id) : null;
      if (!p || !map) return `No place ${id ?? ''} on the map.`;
      let why: string | null = null;
      const out = apply(
        store,
        (g) => {
          const m = ensureMap(g);
          const life = raise(m.map!, p.id, 'seen');
          const there = {
            ...m,
            map: { ...life, at: [p.x, p.y] as [number, number], course: null, inside: null },
          };
          const r = enterAt(there, map, p);
          if (!r.ok) why = r.reason;
          return r.ok ? r.state : there;
        },
        `Inside ${p.name}.`,
      );
      return why ? `At ${p.name}: ${why}` : out;
    },
  },
  fast: {
    usage: 'fast [n | off]',
    help: 'Travels n times as far a day on the map (×10 unless told); off turns it back. Not saved.',
    run([n]) {
      if (n === 'off') {
        setDevPace(1);
        return 'Travel at your own pace.';
      }
      const v = n === undefined ? (getDevPace() === 1 ? 10 : 1) : Number(n);
      if (!Number.isFinite(v) || v <= 0 || v > 10_000) return 'Give a number above 0, or off.';
      setDevPace(v);
      return v === 1 ? 'Travel at your own pace.' : `Travel ×${v}: a day covers ${v} days of road.`;
    },
  },
  reveal: {
    usage: 'reveal [all]',
    help: 'Shows the whole region: every area and place Seen; all takes the hidden sites too.',
    run([which], store) {
      const s = needGame(store);
      const map = s && mapOf(ensureMap(s));
      if (!map) return 'No map yet.';
      const withHidden = which === 'all';
      return apply(
        store,
        (g) => {
          const m = ensureMap(g);
          let life = raise(m.map!, map.id, 'seen');
          for (const a of map.areas) life = raise(life, a.id, 'seen');
          for (const p of map.places) if (withHidden || !p.hidden) life = raise(life, p.id, 'seen');
          return { ...m, map: life };
        },
        `${map.name}: all Seen${withHidden ? ', hidden sites and all' : ''}.`,
      );
    },
  },
  standing: {
    usage: 'standing <power id> [n]',
    help: 'Reads a power’s standing with you; with n, adds a row of n (a tribute row, fading a season).',
    run([id, n], store) {
      const s = needGame(store);
      if (!id || !isOrganization(id)) return 'Name a power: standing qm-baijiang-zong 20.';
      const house = houseOf(id);
      const day = s.calendar.day;
      const read = (w: typeof s.world) => {
        const st = standingOf(w, house, s.player.id, day);
        return `${theName(house)}: ${st.word} (${Math.round(st.total)}).`;
      };
      if (n === undefined) return read(s.world);
      const v = Number(n);
      if (!Number.isFinite(v)) return 'Give a number.';
      const world = addStanding(
        s.world,
        { power: house, about: s.player.id, row: 'tribute', value: v },
        day,
      );
      return apply(store, (g) => ({ ...g, world }), read(world));
    },
  },
  org: {
    usage:
      'org [power id] [join [birth|adoption|marriage] | leave [to <id>] | trial | donate <low> | seat <seat> | points <n> | guest | lesson | protector | mark <copy> | hunt]',
    help: 'Your memberships; with an id, its type, seats, treatment and allowances, and joins, leaves, sits the inner trial, donates stones, sets your seat, adds to your balance, takes a guest elder seat, buys an elder’s lesson or a protector there (O1 to O3); marks your face for one of its guarded copies, as an elder saw it, or reads its hunt (O5).',
    run([id, verb, arg, to], store) {
      const s = needGame(store);
      const you = s.player.id;
      if (!id) {
        const rows = membershipsView(s, s.player.id);
        if (!rows.length) return 'You belong to no power.';
        return rows.map(
          (m) =>
            `${m.power}: ${m.title.name} ${m.title.hanzi} · ${m.balance} ${m.currency}${m.trial ? ` · ${m.trial}` : ''} · ${m.allowance}${m.dwelling ? ` · ${m.dwelling}` : ''}${m.quota ? ` · ${m.quota}` : ''}${m.leave ? ` · ${m.leave}` : ''}${m.protector ? ' · protector' : ''}`,
        );
      }
      if (!isOrganization(id)) return `${id} is no organization.`;
      const day = s.calendar.day;
      if (verb === 'join') {
        const by = arg === 'birth' || arg === 'adoption' || arg === 'marriage' ? arg : undefined;
        const r = joinPower(s.world, you, id, day, {
          you: true,
          realm: realmStageOf(s, s.player.id),
          by,
        });
        return r.ok
          ? apply(store, (g) => ({ ...g, world: r.world }), `Joined ${theName(id)}.`)
          : r.why;
      }
      if (verb === 'leave') {
        const r = leavePower(s.world, you, id, day, {
          you: true,
          to: arg === 'to' ? to : undefined,
          knows: guardedKnown(s.player, id),
        });
        if (!r.parting) return 'You don’t belong to it.';
        return apply(
          store,
          (g) => ({ ...g, world: r.world }),
          `Left: ${r.parting.kind}, ${r.parting.why}.`,
        );
      }
      if (verb === 'trial') {
        const r = innerTrial(s, s.player.id, id);
        if (!r.ok) return r.why;
        const words = r.passed
          ? `${r.verdict}: ${r.yours.toFixed(1)} against ${r.theirs.toFixed(1)}, the inner seat is yours; ranked ${r.rank} of the outer disciples who sat it${r.pill ? ', a Foundation Pill' : ''}.`
          : `short: ${r.yours.toFixed(1)} against ${r.theirs.toFixed(1)}.`;
        return apply(store, () => r.state, words);
      }
      if (verb === 'donate') {
        const r = donate(s, s.player.id, id, { stones: Number(arg) });
        return r.ok ? apply(store, () => r.state, `+${r.points} to ${theName(id)}.`) : r.why;
      }
      if (verb === 'seat') {
        if (!membership(s.world, you, houseOf(id))) return 'You don’t belong to it.';
        const seat = SEAT_IDS.find((k) => k === arg);
        if (!seat) return `A seat: ${SEAT_IDS.join(', ')}.`;
        return apply(
          store,
          (g) => ({ ...g, world: setSeat(g.world, you, id, seat) }),
          `Seated ${seat}.`,
        );
      }
      if (verb === 'points') {
        if (!membership(s.world, you, houseOf(id))) return 'You don’t belong to it.';
        const n = Number(arg);
        if (!Number.isFinite(n)) return 'Give a number.';
        return apply(
          store,
          (g) => ({ ...g, world: addBalance(g.world, you, id, n) }),
          `+${n} to your balance.`,
        );
      }
      if (verb === 'lesson' || verb === 'protector') {
        const r =
          verb === 'lesson' ? takeLesson(s, s.player.id, id) : engageProtector(s, s.player.id, id);
        const words =
          verb === 'lesson'
            ? 'An elder teaches you a day.'
            : 'An elder stands by your next breakthrough.';
        return r.ok ? apply(store, () => r.state, words) : r.why;
      }
      if (verb === 'mark') {
        const thing = arg ?? guardedKnown(s.player, id)[0];
        if (!thing) return 'Name one of its guarded copies: org <id> mark method:butcher-saber.';
        // A grand elder of the power, who knows every chapter, sees it.
        const elder = {
          ...plainActor({
            id: 'dev:elder',
            name: 'a grand elder',
            side: 'them',
            realm: { realm: 'mahayana', stage: 1 },
          }),
          power: houseOf(id),
        };
        const r = seeUse(s.world, actorFromCultivator(s), [thing], [elder], { place: 'dev' }, day);
        if (!r.seen.length) return `${theName(id)} saw nothing it could hold against you.`;
        return apply(store, (g) => ({ ...g, world: r.world }), `Marked by ${theName(id)}.`);
      }
      if (verb === 'hunt') return `${theName(id)} hunts at chapter ${huntOf(s.world, id, day)}.`;
      if (verb === 'guest') {
        const r = becomeGuest(s, s.player.id, id);
        return r.ok ? apply(store, () => r.state, `A guest elder of ${theName(id)}.`) : r.why;
      }
      const o = organization(id);
      const ranges = seatRanges(id);
      const holder = realmStageOf(s, s.player.id).realm;
      const monthly = (k: SeatId) => {
        const lower = k === 'outer' || k === 'inner' || k === 'true';
        const a = allowanceOf(id, k, lower ? holder : ranges[k].to.realm);
        return `${a.stones} low${a.pills ? ` and ${a.pills === 1 ? 'a pill' : `${a.pills} pills`}` : ''} a month`;
      };
      return [
        `${o.name} ${o.hanzi}: ${o.type}, ${o.treatment}${o.branchOf ? `, a branch of ${o.branchOf}` : ''}`,
        `  joins by ${o.preset.join.join(', ')} · ${o.preset.currency.name} · leaves ${o.preset.leave.words}`,
        `  gives ${o.gives.join(', ')}`,
        ...SEAT_IDS.slice()
          .reverse()
          .map(
            (k) =>
              `  ${seatTitle(id, k).name} ${seatTitle(id, k).hanzi}: ${rangeWords(ranges[k])} · ${monthly(k)}`,
          ),
      ];
    },
  },
  job: {
    usage: 'job [<job id> [take | leave]]',
    help: 'Your jobs and their shifts kept and missed; with an id, takes it or leaves it by its giver’s rule (O4). `job all` lists every job.',
    run([id, verb], store) {
      const s = needGame(store);
      if (!id) {
        const rows = jobsView(s, s.player.id);
        if (!rows.length) return 'You hold no job.';
        return rows.map(
          (j) =>
            `${j.id}: ${j.name} ${j.hanzi} for ${j.giver} · ${j.shift.map((h) => BRANCHES[h]!.hanzi).join('')} · ${j.pay} · kept ${j.kept}, missed ${j.missed} this month${j.here ? '' : ' · away from the post'}`,
        );
      }
      if (id === 'all')
        return JOBS.map(
          (j) =>
            `${j.id}: ${j.name} · ${j.place ?? 'on the road'} · ${j.power ?? 'no power'}${j.seat ? ` from ${j.seat}` : ''}`,
        );
      if (!hasJob(id)) return `No job ${id}; \`job all\` lists them.`;
      const r = verb === 'leave' ? quitJob(s, s.player.id, id) : takeJob(s, s.player.id, id);
      if (!r.ok) return r.reason;
      return apply(store, () => r.state, `${verb === 'leave' ? 'Left' : 'Took'} ${job(id).name}.`);
    },
  },
  purse: {
    usage: 'purse <low|mid|high|top|taels> <n>',
    help: 'Adds stones of a grade, or silver taels.',
    run([grade, n], store) {
      const v = Number(n);
      if (!Number.isFinite(v)) return 'Give a grade and a number.';
      return apply(
        store,
        (s) => {
          const p = s.player;
          if (grade === 'taels') return withPlayer(s, { ...p, silver: Math.max(0, p.silver + v) });
          if (grade === 'low') return withPlayer(s, { ...p, stones: Math.max(0, p.stones + v) });
          if (grade !== 'mid' && grade !== 'high' && grade !== 'top') return s;
          const h = { ...p.higherStones, [grade]: Math.max(0, p.higherStones[grade] + v) };
          return withPlayer(s, { ...p, higherStones: h });
        },
        `${grade} ${v >= 0 ? '+' : ''}${v}.`,
      );
    },
  },
  shop: {
    usage: 'shop [id] [buy <slot> [n] | sell <thing> [n] | haggle | repair <thing>]',
    help: 'Lists the shops; with an id, its shelf this month, and buys, sells, haggles or mends there.',
    run([id, verb, arg, n], store) {
      if (!id) return SHOPS.map((x) => `${x.id}: ${x.name} (${x.kind})`);
      if (!SHOPS.some((x) => x.id === id)) return `No shop ${id}.`;
      const s = needGame(store);
      const act = (r: ShopResult, done: string): Output =>
        r.ok ? apply(store, () => r.state, done) : r.reason;
      if (verb === 'buy')
        return act(
          buy(s, s.player.id, id, Number(arg), n ? Number(n) : undefined),
          `Bought from line ${arg}.`,
        );
      if (verb === 'sell' && arg)
        return act(sell(s, s.player.id, id, arg, n ? Number(n) : 1), `Sold ${arg}.`);
      if (verb === 'haggle') {
        const r = haggle(s, s.player.id, id);
        return act(r, `Haggled: ${Math.round((r.off ?? 0) * 100)}% off today.`);
      }
      if (verb === 'repair' && arg) return act(repair(s, s.player.id, id, arg), `Mended ${arg}.`);
      const ware = (t: string) => (hasCopy(t) ? copyTitle(t) : item(t).name);
      const silver = SHOP_KIND_INFO[shop(id).kind].money === 'silver';
      const cost = (p: number) => (silver ? `${p} taels` : priceWords(p));
      return [
        `${shop(id).name}, this month · you hold ${purseWords(s.player)}`,
        ...shelf(s, s.player.id, id).map(
          (l) =>
            `  ${l.slot}. ${ware(l.thing)} ×${l.n} (${l.thing}): ${cost(l.price)} each${l.standing ? (l.endless ? ' · stands all month' : ' · on the shelf') : ''}`,
        ),
      ];
    },
  },
  prosper: {
    usage: 'prosper <place id> [±n]',
    help: 'Shows a place’s prosperity, or moves it by n; it eases back a step a year.',
    run([id, n], store) {
      if (!id) return 'Give a place: a town’s id or an atlas place’s.';
      const s = needGame(store);
      const day = s.calendar.day;
      const words = (w: typeof s.world) => {
        const p = prosperityOf(w, id, day);
        const was = writtenProsperity(id);
        return `${id}: ${prosperityWord(p)} (${p})${p === was ? '' : `, written ${prosperityWord(was)} (${was})`}`;
      };
      if (n === undefined) return words(s.world);
      const v = Number(n);
      if (!Number.isInteger(v)) return 'Give a whole number, like +2 or -1.';
      const world = addProsperity(s.world, id, v, day);
      return apply(store, (g) => ({ ...g, world }), words(world));
    },
  },
  market: {
    usage: 'market [town or place id]',
    help: 'Lists the markets; with an id, its prosperity, needs, line of why, monthly sum, reach, shops, the copies it made and the supplies moved off their rest.',
    run([id], store) {
      const s = needGame(store);
      const day = s.calendar.day;
      const month = Math.floor(day / DAYS_PER_MONTH);
      const line = (m: (typeof MARKETS)[number]) =>
        `${m.id}: ${m.name} (${m.kind}, ${prosperityWord(prosperityOf(s.world, m.id, day))})`;
      if (!id) return MARKETS.map(line);
      const m = market(id);
      if (!m) return `No market ${id}.`;
      const off = Object.keys(s.world.supply[m.id] ?? {});
      return [
        line(m),
        `  needs: ${m.needs.join(', ') || 'nothing written'}`,
        `  why: ${whyOf(s.world, m, day) ?? 'nothing is off'}`,
        '  the monthly sum, furthest off first (used, made, carried a month; rest):',
        ...[...marketSum(s.world, m, month).goods.values()]
          .map((g) => ({ g, rest: restAt(g, month) }))
          .sort((a, b) => Math.abs(Math.log(b.rest / 100)) - Math.abs(Math.log(a.rest / 100)))
          .slice(0, 8)
          .map(
            ({ g, rest }) =>
              `    ${goodName(g.thing)} (${g.need}): ${Math.round(g.used)} used ×${g.pressure}, ${Math.round(g.made)} made, ${Math.round(g.carried)} carried; ${Math.round(rest)}%`,
          ),
        `  reaches: ${
          reachOf(m)
            .map((o) => o.name)
            .join(', ') || 'only its own goods'
        }`,
        ...m.shops.map((sid) => {
          const sh = shop(sid);
          const purse = shopPurse(s.world, sh, day);
          const money =
            SHOP_KIND_INFO[sh.kind].money === 'silver' ? `${purse} taels` : priceWords(purse);
          return `  ${sh.door.split('/').at(-1)} · ${sid}: ${sh.name}, purse ${money}, ${shopLots(s.world, sh, day)} display lots, tiers ${shopTiers(sh).join(', ')}`;
        }),
        `  copies made here: ${
          Object.keys(s.world.copied[m.id] ?? {})
            .map(copyTitle)
            .join(', ') || 'none'
        }`,
        ...(off.length ? ['  supplies moved:'] : ['  every supply at its rest']),
        ...off.map((good) => {
          const thingId = thingOfGood(good);
          const seen = seenIn(s.world, m, thingId);
          const now = Math.round(supplyOf(s.world, m, thingId, day));
          const rest = restOf(s.world, m, thingId, month);
          const at = rest !== null ? `rest ${Math.round(rest)}%` : `written ${seen.supply}%`;
          return `    ${goodName(thingId)} (${good}): ${now}%, ${at} (${seen.source})`;
        }),
      ];
    },
  },
  follow: {
    usage: 'follow <person> [pay|loyalty|fear|goal]',
    help: "Makes someone you've met follow you (P3.4b); pay asks 30 stones a month.",
    run([id, kind], store) {
      if (!id) return 'Give a person id, like old-sha.';
      const bond = (kind ?? 'loyalty') as BondId;
      if (!BOND_IDS.includes(bond)) return `A bond is one of ${BOND_IDS.join(', ')}.`;
      return apply(
        store,
        (s) => ({
          ...s,
          world: makeBond(
            s.world,
            {
              follower: id,
              leader: s.player.id,
              kind: bond,
              wage: bond === 'pay' ? 30 : undefined,
            },
            s.calendar.day,
          ),
        }),
        `${id} follows you (${bond}).`,
      );
    },
  },
  fame: {
    usage: 'fame <renown|infamy> <points>',
    help: 'Adds points of renown or infamy in the Border Wilds (P3.4b).',
    run([kind, n], store) {
      if (kind !== 'renown' && kind !== 'infamy') return 'Say renown or infamy.';
      const v = Number(n);
      if (!Number.isFinite(v)) return 'Give a number.';
      return apply(
        store,
        (s) => ({
          ...s,
          world: addFame(s.world, s.player.id, HOME_REGION, kind, v, s.calendar.day),
        }),
        `${kind === 'renown' ? 'Renown' : 'Infamy'} +${v}.`,
      );
    },
  },
  grade: {
    usage: 'grade <craft> <n>',
    help: 'Certifies a craft grade, 1 to 9, as if at the Myriad Crafts Guild (K6); 0 takes it away.',
    run([craft, n], store) {
      if (!craft || !(CRAFT_IDS as readonly string[]).includes(craft))
        return `Name a craft: ${CRAFT_IDS.join(', ')}.`;
      const v = Number(n);
      if (!Number.isInteger(v) || v < 0 || v > 9) return 'Give a grade from 0 to 9.';
      return apply(
        store,
        (s) => {
          const grades = { ...s.player.crafts.grades };
          if (v === 0) delete grades[craft];
          else grades[craft] = { grade: v, day: s.calendar.day, at: 'qm-wanyi-hui' };
          return withPlayer(s, { ...s.player, crafts: { ...s.player.crafts, grades } });
        },
        v === 0 ? `No grade in ${craft}.` : `${craft}: grade ${v} certified.`,
      );
    },
  },
  craftfame: {
    usage: 'craftfame <craft> <points>',
    help: 'Adds points of craft renown in the Border Wilds (K6): level 3 at 4 points, 6 at 16, 9 at 37.',
    run([craft, n], store) {
      if (!craft || !(CRAFT_IDS as readonly string[]).includes(craft))
        return `Name a craft: ${CRAFT_IDS.join(', ')}.`;
      const v = Number(n);
      if (!Number.isFinite(v)) return 'Give a number.';
      return apply(
        store,
        (s) =>
          withPlayer(s, addCraftFame(s.player, HOME_REGION, craft as CraftId, v, s.calendar.day)),
        `${craft} renown +${v}.`,
      );
    },
  },
  item: {
    usage: 'item <id> [n]',
    help: 'Adds an item by id, one unless told.',
    run([id, n], store) {
      if (!id) return 'Give an item id, like foundation-pill.';
      const v = n === undefined ? 1 : Number(n);
      if (!hasItem(id)) return `No item ${id}.`;
      if (!Number.isInteger(v)) return 'Give a whole number.';
      return apply(store, (s) => withPlayer(s, addItem(s.player, id, v)), `${id} +${v}.`);
    },
  },
  craft: {
    usage: 'craft [recipe] [mastery batches]',
    help: 'Sets up a crafter (K1, K4): its craft’s crude tool (a clay furnace, an iron forge, a wolf-hair brush), the recipe known (the Qi-Gathering Pill unless told), inputs for five batches, four Craft hours from 辰 when the wheel has none, and the family at that many batches when told (run again, it only restocks). `craft iron-sword` makes a refiner, `craft ember-talisman` a talisman master, `craft gathering-flags` an array master.',
    run([id, batches], store) {
      const r = id ?? 'qi-gathering-pill';
      if (!hasRecipe(r)) return `No recipe ${r}: ${RECIPES.map((x) => x.output).join(', ')}.`;
      // Run again to restock, it keeps the mastery and the wheel you have (review 2026-10-21).
      const n = batches === undefined ? null : Number(batches);
      if (n !== null && (!Number.isFinite(n) || n < 0)) return 'Give a number of batches.';
      return apply(
        store,
        (s) => {
          const rec = recipe(r);
          const tool = STARTER_TOOLS[rec.craft] ?? 'crude-clay-furnace';
          // A tool only when you carry none of its craft: run again, it restocks the inputs alone.
          let c = toolsHeld(s.player, rec.craft).length ? s.player : addItem(s.player, tool, 1);
          for (const i of rec.inputs) c = addItem(c, i.thing, i.count * 5);
          const node = `${slipId(r)}-node`;
          if (!c.nodes.includes(node)) c = { ...c, nodes: [...c.nodes, node] };
          if (n !== null)
            c = {
              ...c,
              crafts: { ...c.crafts, mastery: { ...c.crafts.mastery, [rec.family]: n } },
            };
          c = {
            ...c,
            flags: c.flags.includes('hours-craft') ? c.flags : [...c.flags, 'hours-craft'],
          };
          const wheel = c.wheel.includes('craft')
            ? c.wheel
            : c.wheel.map((k, i) => (i >= 4 && i < 8 && k !== 'sleep' ? 'craft' : k));
          return withPlayer(s, { ...c, wheel });
        },
        `A crafter: ${r}, inputs for five batches, Craft hours from 辰 to 未.`,
      );
    },
  },
  herbs: {
    usage: 'herbs [n]',
    help: 'Adds n of every herb, material and beast part that carries properties (ten unless told), to throw in on a craft page’s Experiment tab (K7).',
    run([n], store) {
      const v = n === undefined ? 10 : Number(n);
      if (!Number.isInteger(v) || v <= 0) return 'Give a whole number.';
      return apply(
        store,
        (s) => {
          let c = s.player;
          for (const it of ITEMS) if (it.uses.ingredient) c = addItem(c, it.id, v);
          return withPlayer(s, c);
        },
        `${v} of every ingredient.`,
      );
    },
  },
  farm: {
    usage: 'farm [years]',
    help: 'Sets up a spirit farmer (K8): every crop known, three packets of each, spirit soil, earth milk, Spring-Rain and pest-warding talismans, and a bought plot where you stand if it is a village or town. `farm 100` ages every sown bed a hundred years instead.',
    run([n], store) {
      if (n !== undefined) {
        const y = Number(n);
        if (!Number.isFinite(y) || y < 0) return 'Give a number of years.';
        return apply(
          store,
          (s) => {
            const plots = s.player.crafts.plots.map((pl) => ({
              ...pl,
              beds: pl.beds.map((b) => (b ? { ...b, grown: b.grown + y * DAYS_PER_YEAR } : b)),
            }));
            return withPlayer(s, { ...s.player, crafts: { ...s.player.crafts, plots } });
          },
          `Every sown bed is ${y} years older.`,
        );
      }
      return apply(
        store,
        (s0) => {
          const s = ensureMap(s0);
          let c = s.player;
          const nodes = new Set(c.nodes);
          nodes.add('farming-spirit-rice-seal');
          for (const crop of Object.keys(CROPS)) {
            if (hasRecipe(crop)) nodes.add(`${slipId(crop)}-node`);
            c = addItem(c, seedId(crop), 3);
          }
          c = { ...c, nodes: [...nodes], stones: c.stones + 200 };
          c = addItem(addItem(c, 'spirit-soil', 2), variantId('earth-milk', 'purple'), 1);
          c = addItem(addItem(c, variantId('earth-milk', 'green'), 2), 'spring-rain-talisman', 2);
          c = addItem(c, 'pest-warding-talisman', 2);
          const here = fieldsHere(s);
          if (here) c = takePlot(c, here, 'bought', s.calendar.day).cultivator;
          return withPlayer(s, c);
        },
        'A spirit farmer: every crop known, packets, boosters and 200 low; a bought plot if you stand at a village or town (`at spear-plow` first).',
      );
    },
  },
  vein: {
    usage: 'vein',
    help: 'Stands you on the nearest hidden vein (K9) and reads it into your map, so the Journey tab offers to claim it as a cave abode.',
    run(_, store) {
      const s = needGame(store);
      const m = ensureMap(s);
      const map = mapOf(m)!;
      const at = m.map!.at;
      const v = veinsOf(map, m.lineage.id)
        .filter((x) => !(m.map!.veins ?? []).includes(x.id))
        .sort(
          (a, b) => Math.hypot(a.x - at[0], a.y - at[1]) - Math.hypot(b.x - at[0], b.y - at[1]),
        )[0];
      if (!v) return 'Every vein in the region is read already.';
      return apply(
        store,
        (g) => {
          const t = ensureMap(g);
          const life = t.map!;
          return {
            ...t,
            map: {
              ...life,
              at: [v.x, v.y],
              course: null,
              inside: null,
              veins: [...(life.veins ?? []), v.id],
            },
          };
        },
        `On a tier ${v.tier} vein in ${map.areas.find((a) => a.id === v.area)?.name ?? v.area} (rating ${v.rating}).`,
      );
    },
  },
  trap: {
    usage: 'trap',
    help: 'Puts a beast of the land in your nearest trap on open ground in this region (K10), as if it walked in today, at the trap’s band where the land runs stronger; the Map’s own menu then offers to check it.',
    run(_, store) {
      const s = needGame(store);
      const at = s.map?.at ?? [0, 0];
      const g = s.player.grounds
        .filter((x) => x.region === s.map?.region && x.stones > 0)
        .sort(
          (a, b) =>
            Math.hypot(a.at[0] - at[0], a.at[1] - at[1]) -
            Math.hypot(b.at[0] - at[0], b.at[1] - at[1]),
        )[0];
      if (!g)
        return 'You have no running array on open ground in this region: `item snare-disc`, then lay it from the World screen.';
      return apply(
        store,
        (t) => {
          const map = mapOf(ensureMap(t))!;
          // Something the trap can hold: the land's band, or the trap's when the land runs stronger.
          const trap = arrayBand(g) + (item(g.item).uses.array?.beasts ?? 0);
          const band = Math.min(trap, Math.max(0, bandAt(map, g.at)));
          const held = { roster: RAIDERS.beast, band, since: Math.floor(t.calendar.day) };
          return withPlayer(t, {
            ...t.player,
            grounds: t.player.grounds.map((x) => (x.id === g.id ? { ...x, held } : x)),
          });
        },
        'Something walked in. Go and check it.',
      );
    },
  },
  pity: {
    usage: 'pity [misses]',
    help: 'Sets the misses on every set you have thrown in and missed to this many (90 unless told), so the next throw of it all but finds (K7).',
    run([n], store) {
      const v = n === undefined ? 90 : Number(n);
      if (!Number.isInteger(v) || v < 0) return 'Give a whole number.';
      return apply(
        store,
        (s) => {
          const pity = Object.fromEntries(Object.keys(s.player.crafts.pity).map((k) => [k, v]));
          return withPlayer(s, { ...s.player, crafts: { ...s.player.crafts, pity } });
        },
        `Every set missed now stands at ${v} misses.`,
      );
    },
  },
  quest: {
    usage: 'quest [id|guides]',
    help: 'Takes a quest (the test errand unless told; it is also offered at your home board), or "guides" ends every guide.',
    run([id], store) {
      if (id === 'guides')
        return apply(store, finishAllGuides, 'Every guide ended for the lineage.');
      const which = id ?? 'test-errand';
      if (!hasQuest(which)) return `No quest ${which}.`;
      const r = takeQuest(ensureMap(needGame(store)), which);
      if (!r.ok) return r.reason;
      return apply(store, () => r.state, `Taken: ${quest(which).title}.`);
    },
  },
  kit: {
    usage: 'kit',
    help: 'Adds one of every gear item, five Mending and Qi-Restoring Pills and three talismans.',
    run(_args, store) {
      return apply(
        store,
        (s) => {
          let c = s.player;
          for (const it of ITEMS) if (it.uses.equip) c = addItem(c, it.id, 1);
          c = addItem(addItem(c, 'spring-returning-pill', 5), 'qi-restoring-pill', 5);
          return withPlayer(s, addItem(c, 'ember-talisman', 3));
        },
        'Every gear item, pills and talismans added.',
      );
    },
  },
  pill: {
    usage: 'pill [qi|body|soul] [n]',
    help: "Adds a path's Foundation gate pills: the Foundation Pill unless told.",
    run([which, n], store) {
      const gates = {
        qi: 'foundation-pill',
        body: 'marrow-washing-pill',
        soul: 'soul-condensing-pill',
      };
      if (which && !(which in gates)) return COMMANDS.item!.run(['foundation-pill', which], store);
      const id = gates[(which ?? 'qi') as keyof typeof gates];
      return COMMANDS.item!.run([id, n ?? '1'], store);
    },
  },
  fill: {
    usage: 'fill [qi|body|soul] [percent]',
    help: 'Sets a bar, qi at 100% unless told; up to 150%.',
    run(args, store) {
      const which = isLadder(args[0]) ? args[0] : 'qi';
      const pct = Number((isLadder(args[0]) ? args[1] : args[0]) ?? 100);
      if (!Number.isFinite(pct) || pct < 0 || pct > 150) return 'Give a percent from 0 to 150.';
      return apply(
        store,
        (s) => {
          const l = s.player[which];
          return withPlayer(s, { ...s.player, [which]: { ...l, bar: (barSize(l) * pct) / 100 } });
        },
        `The ${which} bar is at ${pct}%.`,
      );
    },
  },
  up: {
    usage: 'up [n] [qi|body|soul]',
    help: 'Fills the bar past full and breaks through, n times, retrying failures; majors need what they need.',
    run(args, store) {
      const s = needGame(store);
      const which = (args.find(isLadder) as LadderId | undefined) ?? 'qi';
      const n = Number(args.find((a) => !isLadder(a)) ?? 1);
      if (!Number.isInteger(n) || n < 1 || n > 60) return 'Give a count from 1 to 60.';
      const lines: string[] = [];
      let next = s;
      for (let i = 0; i < n; i++) {
        let climbed = false;
        for (let tries = 0; tries < 30 && !climbed; tries++) {
          const l = next.player[which];
          next = withPlayer(next, {
            ...next.player,
            [which]: { ...l, bar: barSize(l) * 1.5, unsettledUntil: 0 },
          });
          const r = breakThrough(next, which);
          if (!r.attempted) {
            const m = majorCheck(next.player, which);
            lines.push(
              m
                ? `Stopped before ${m.target.name}: ${!m.gate ? 'no gate item (try pill)' : !m.insight ? `insight short of ${m.target.insightThreshold} earned` : 'not allowed yet'}.`
                : 'Nothing further to break through.',
            );
            i = n;
            break;
          }
          next = r.state;
          climbed = r.success;
        }
      }
      const err = store.devApply(() => next);
      if (err) return err;
      return [...lines, `${which} is at ${formatLadder(next.player[which])}.`];
    },
  },
  cards: {
    usage: 'cards',
    help: 'Lists every card id.',
    run: () => CARDS.map((c) => `${c.id.padEnd(34)} ${c.title}`),
  },
  card: {
    usage: 'card <id>',
    help: 'Puts a card in the feed now, whatever its trigger.',
    run([id], store) {
      if (!id || !hasCard(id)) return 'Give a card id (see cards).';
      return apply(
        store,
        (s0) => {
          const raid = raidWords(s0, id);
          // A raid's site waits on its card, as the month's raid marks it.
          const s = raid
            ? withPlayer(s0, {
                ...s0.player,
                dwellings: s0.player.dwellings.map((d) =>
                  d.place === raid.words._place
                    ? {
                        ...d,
                        raid: {
                          uid: s0.cards.nextUid,
                          kind: id === 'raid-beast' ? ('beast' as const) : ('thieves' as const),
                          band: raid.vars.band,
                        },
                      }
                    : d,
                ),
              })
            : s0;
          return {
            ...s,
            cards: {
              ...s.cards,
              pending: [
                ...s.cards.pending,
                {
                  uid: s.cards.nextUid,
                  card: id,
                  day: s.calendar.day,
                  // A craft card is set where its field or market is (K12), a raid at your first
                  // claimed site (the crafts checkpoint's note).
                  ...(card(id).deck === CRAFT_DECK ? { words: craftWords(s, card(id)) ?? {} } : {}),
                  ...(raid ?? {}),
                },
              ],
              drawn: { ...s.cards.drawn, [id]: s.calendar.day },
              nextUid: s.cards.nextUid + 1,
            },
          };
        },
        `${id} waits in the feed.`,
      );
    },
  },
  commission: {
    usage: 'commission',
    help: 'Puts what each open commission asks for in your Bag, at its floor (K12).',
    run(_, store) {
      return apply(
        store,
        (s) => {
          let c = s.player;
          for (const k of openCommissions(c)) c = addItem(c, variantId(k.thing, k.floor), k.n);
          return withPlayer(s, c);
        },
        'Your open commissions are filled in the Bag.',
      );
    },
  },
  settle: {
    usage: 'settle',
    help: 'Resolves every waiting card by its default choice.',
    run(_, store) {
      return apply(
        store,
        (s) => {
          let next = s;
          while (next.cards.pending.length)
            next = resolveByDefault(next, next.cards.pending[0]!.uid);
          return next;
        },
        'Every waiting card settled by default.',
      );
    },
  },
  method: {
    usage: 'method [id]',
    help: 'Hands over a method; without an id, lists them.',
    run([id], store) {
      if (!id)
        return METHODS.map((m) => `${m.id.padEnd(30)} ${m.ladder} · ${m.rarity} · tier ${m.tier}`);
      if (!hasMethod(id)) return `No method "${id}".`;
      return apply(store, (s) => gainMethod(s, id, 'is handed'), `Handed the ${id}.`);
    },
  },
  node: {
    usage: 'node <id|tree>',
    help: 'Learns a tree node and every node it grows from, free; a tree id learns its whole tree, to review a draft (K2).',
    run([id], store) {
      if (!id) return 'Give a node id, or a tree id like alchemy.';
      const whole = TREES.find((t) => t.id === id);
      if (!whole && !TREES.some((t) => t.nodes.some((n) => n.id === id))) return `No node ${id}.`;
      const want = new Set<string>();
      const walk = (n: string) => {
        if (want.has(n)) return;
        want.add(n);
        for (const r of treeNode(n).requires) walk(r);
      };
      for (const n of whole ? whole.nodes.map((x) => x.id) : [id]) walk(n);
      return apply(
        store,
        (s) => {
          const nodes = [
            ...s.player.nodes,
            ...[...want].filter((n) => !s.player.nodes.includes(n)),
          ];
          return withPlayer(s, { ...s.player, nodes });
        },
        `Learned ${want.size} node${want.size === 1 ? '' : 's'}.`,
      );
    },
  },
  manual: {
    usage: 'manual [id]',
    help: 'Hands over a loose manual; without an id, lists them.',
    run([id], store) {
      if (!id) return MANUALS.map((m) => `${m.id.padEnd(30)} ${m.kind} · ${m.rarity}`);
      if (!hasManual(id)) return `No manual "${id}".`;
      return apply(store, (s) => gainManual(s, id, 'is handed'), `Handed the ${id}.`);
    },
  },
  copy: {
    usage: 'copy [id]',
    help: 'Hands over a copy to read: manual:tide-counting, method:pine-wind, technique:rampart-palm. Without an id, lists the kinds.',
    run([id], store) {
      if (!id) {
        return [
          'manual:<id>     a loose manual (see manual)',
          'method:<id>     a method (see method)',
          'technique:<id>  a technique (see technique)',
        ];
      }
      // A bare manual, method or technique id takes the first kind that has it.
      const full = hasCopy(id) ? id : COPY_KINDS.map((k) => copyId(k, id)).find(hasCopy);
      if (!full) return `No copy "${id}".`;
      return apply(store, (s) => gainCopy(s, full, 'is handed'), `Handed a copy: ${full}.`);
    },
  },
  practice: {
    usage: 'practice <id>',
    help: 'Puts a known technique in the first free practice slot.',
    run([id], store) {
      const s = needGame(store);
      if (!id) return 'Give a technique id.';
      const r = practice(s, id);
      if (!r.check.ok) return r.check.reason;
      return apply(store, (g) => practice(g, id).state, `Practicing ${id}.`);
    },
  },
  queue: {
    usage: 'queue <copy>',
    help: 'Adds an owned copy to the end of the reading queue: manual:tide-counting, or a bare id.',
    run([id], store) {
      const s = needGame(store);
      if (!id) return 'Give a copy id.';
      const full = hasCopy(id) ? id : COPY_KINDS.map((k) => copyId(k, id)).find(hasCopy);
      if (!full) return `No copy "${id}".`;
      const r = readCopy(s, full);
      if (!r.check.ok) return r.check.reason;
      return apply(store, (g) => readCopy(g, full).state, `Queued ${full}.`);
    },
  },
  chronicle: {
    usage: 'chronicle',
    help: 'Writes a made-up long chronicle over the open life: Lan Shu before it, then this life to 46 through Foundation and 18 years of seclusion. Moves the calendar on; the cultivator stays.',
    run(_args, store) {
      return apply(store, madeUpLife, 'Wrote a made-up chronicle: two lives, 3,115 to 3,213.');
    },
  },
  shelf: {
    usage: 'shelf',
    help: 'Fills the bookcase with 150 made-up manuals, most finished. Dev builds only.',
    run(_args, store) {
      const made = MADE_UP;
      const add = (have: string[], more: string[]) => [...new Set([...have, ...more])];
      return apply(
        store,
        (s) =>
          withPlayer(s, {
            ...s.player,
            manuals: add(
              s.player.manuals,
              made.manuals.map((m) => m.id),
            ),
            nodes: add(s.player.nodes, made.learned),
          }),
        `Shelved ${made.manuals.length} made-up manuals.`,
      );
    },
  },
  seat: {
    usage: 'seat',
    help: 'Prints the seat: attending, the factor, focus, heat and the orbs in the cave.',
    run(_, store) {
      const s = needGame(store);
      const a = useSeat.getState().attention;
      if (!a) return 'The seat has not started.';
      const lines = [
        `${a.attended ? 'attending' : 'away'} · ×${attentionFactor(a, s.player).toFixed(2)} · focus ${Math.round(a.focus * 100)}% · heat ${a.heat.toFixed(2)} of ${heatLimit(s.player).toFixed(2)}${heatUnsettled(a) ? ' · unsettled' : ''}`,
        `${a.caught} drawn in, ${a.timed} on the inhale · ${inhaling(a.t) ? 'inhaling' : 'exhaling'} · next orb in ${Math.max(0, a.nextOrbAt - a.t).toFixed(1)} s`,
      ];
      for (const o of a.orbs) {
        const [x, y] = orbPosition(o, a.t);
        lines.push(
          `  orb ${o.id} ${o.tint} at (${x.toFixed(0)}, ${y.toFixed(0)}), fades in ${(o.fades - a.t).toFixed(1)} s`,
        );
      }
      return lines;
    },
  },
  orb: {
    usage: 'orb',
    help: 'Brings the next orb now, if the figure is on screen.',
    run() {
      const a = useSeat.getState().attention;
      if (!a) return 'The seat has not started.';
      useSeat.setState({ attention: { ...a, nextOrbAt: a.t } });
      return 'An orb drifts in.';
    },
  },
  technique: {
    usage: 'technique [id]',
    help: 'Teaches a technique; without an id, lists them.',
    run([id], store) {
      if (!id) return TECHNIQUES.map((t) => `${t.id.padEnd(30)} ${t.name}`);
      if (!hasTechnique(id)) return `No technique "${id}".`;
      return apply(store, (s) => gainTechnique(s, id, 'is taught'), `Taught ${id}.`);
    },
  },
  intent: {
    usage: 'intent <dao> [ready]',
    help: 'Learns the capstone that readies a Dao’s next Intent stage and breaks through with a moment; with ready, stops a moment away (the epiphany card can come).',
    run([dao, only], store) {
      if (!dao || !isCombatDao(dao)) return `Give a combat Dao: ${COMBAT_DAO_IDS.join(', ')}.`;
      return apply(
        store,
        (s) => {
          const p = s.player;
          const next = intentStage(p, dao) + 1;
          const cap = capstoneOf(dao, readyingTier(p, dao, next));
          if (!cap) return s;
          const ready = withPlayer(s, { ...p, nodes: [...new Set([...p.nodes, cap])] });
          return only === 'ready' ? ready : intentMoment(ready, dao, 'epiphany');
        },
        only === 'ready' ? `Ready in ${dao}.` : `A moment in ${dao}.`,
      );
    },
  },
  routine: {
    usage: 'routine [id]',
    help: 'Teaches a routine; without an id, lists them.',
    run([id], store) {
      if (!id) return ROUTINES.map((r) => `${r.id.padEnd(30)} ${r.name}`);
      if (!hasRoutine(id)) return `No routine "${id}".`;
      return apply(store, (s) => gainRoutine(s, id, 'is taught'), `Taught ${id}.`);
    },
  },
  unlock: {
    usage: 'unlock <screen|all>',
    help: 'Shows a screen in the menu before it is reached.',
    run([id], store) {
      const ids =
        id === 'all'
          ? [...screens.flatMap((x) => (x.unlock ? [x.unlock] : [])), 'techniques']
          : id
            ? [id]
            : [];
      if (!ids.length) return 'Give a screen id or all.';
      return apply(
        store,
        (s) => ({ ...s, unlocks: [...new Set([...s.unlocks, ...ids])] }),
        `Unlocked ${ids.join(', ')}.`,
      );
    },
  },
  state: {
    usage: 'state',
    help: 'Prints where the life stands.',
    run: (_, store) => summary(needGame(store), store.speed),
  },
  save: {
    usage: 'save',
    help: 'Saves now.',
    run(_, store) {
      void store.saveNow();
      return 'Saved.';
    },
  },
  riverbend: {
    usage: 'riverbend',
    help: 'Teleports to River-Bend City, enters it, and opens the Map screen.',
    run(_, store) {
      const s = needGame(store);
      const map = mapOf(ensureMap(s));
      const p = map ? placeById(map, 'qm-hewan-cheng') : null;
      if (!p || !map) return 'River-Bend City not found.';
      const msg = apply(
        store,
        (g) => {
          const m = ensureMap(g);
          const life = raise(m.map!, p.id, 'seen');
          return {
            ...m,
            unlocks: [...new Set([...m.unlocks, 'world'])],
            map: { ...life, at: [p.x, p.y] as [number, number], course: null, inside: p.id },
          };
        },
        'Entered River-Bend City.',
      );
      go('world');
      return msg;
    },
  },
  citystate: {
    usage: 'citystate <placeId> <thriving|normal|declining|ruined|razed|clear>',
    help: 'Overrides a settlement state on the world & city maps for testing.',
    run([placeId, state], store) {
      if (!placeId || !state) return 'Usage: citystate <placeId> <thriving|normal|declining|ruined|razed|clear>';
      if (state !== 'clear' && !LANDMARK_STATES.includes(state as LandmarkState)) {
        return `Unknown state "${state}". Try ${LANDMARK_STATES.join(', ')}, or clear.`;
      }
      return apply(
        store,
        (g) => {
          const m = ensureMap(g);
          const prev = { ...(m.map!.placeStates ?? {}) };
          if (state === 'clear') delete prev[placeId];
          else prev[placeId] = state as LandmarkState;
          return { ...m, map: { ...m.map!, placeStates: prev } };
        },
        state === 'clear' ? `Cleared state override for ${placeId}.` : `${placeId} → ${state}.`,
      );
    },
  },
  clear: {
    usage: 'clear',
    help: 'Clears the console.',
    run: () => [],
  },
};

/** Runs one line, returning what to print. */
export function runCommand(line: string, store: GameStore): Output {
  const [name, ...args] = line.trim().split(/\s+/);
  if (!name) return [];
  const c = COMMANDS[name.toLowerCase()];
  if (!c) return `Unknown command "${name}". Try help.`;
  try {
    return c.run(args, store);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
