// The Zustand store that bridges core and UI: it owns the open slot, runs the loop, autosaves,
// and holds the slot's tab lock so two tabs never autosave over each other.
import { create } from 'zustand';
import { streetSlow } from './street.ts';
import type { HourKind } from '../content/hours.ts';
import { playDay, resolveCard, type CardCheck } from '../core/cards.ts';
import { createLife, createNextLife, type Creation } from '../core/creation.ts';
import type { Seat } from '../core/attention.ts';
import { LADDERS, type LadderId } from '../core/cultivation.ts';
import { sceneBonus } from '../core/scene.ts';
import {
  attemptLastChance,
  breakThrough,
  endLife,
  feedStones,
  followRoutine as followRoutineHours,
  giveHours,
  learn,
  moveRead,
  practice,
  readCopy,
  setPlan as setLifePlan,
  stopPracticing,
  switchMethod,
  takeItem,
  takeOff,
  unqueueRead,
  wearItem,
} from '../core/life.ts';
import type { EquipSlot } from '../content/items.ts';
import {
  advance,
  catchUpInSlices,
  setDayLength,
  setSpeed as setMapSpeed,
  TICK_MS,
  type OfflineResult,
} from '../core/loop.ts';
import { seePerson } from '../core/people.ts';
import { gains, openScreen, see, type SeenKind } from '../core/seen.ts';
import { makeSave, SaveError } from '../core/save/format.ts';
import { exportFileName } from '../core/save/file.ts';
import { SaveSlots, type SlotId, type SlotSummary } from '../core/save/slots.ts';
import { rerollGlass, withPlayer, type GameState } from '../core/state.ts';
import { forgetSavedRoutine, saveRoutine } from '../core/wheel.ts';
import type { HintId } from '../content/firsts.ts';
import { hintDone, nextHint } from './hints.ts';
import { guideHold } from './guide.ts';
import { noteCodex } from '../core/codex.ts';
import { noteGuides, unguidedStart } from '../core/guides.ts';
import { noteQuests } from '../core/journal.ts';
import {
  attemptOf,
  endScene,
  sceneDue,
  sceneRolled,
  startScene,
  useScene,
  warnThenStart,
} from './scene.ts';
import { catchNow, figureOnScreen, startSeatInput, tickSeat } from './seat.ts';
import { AWAY } from '../core/attention.ts';
import { deckHeld } from '../core/cards.ts';
import { canPayUpkeep, startSeclusion, stopSeclusion, whyNotSeclude } from '../core/seclusion.ts';
import { loadSettings, saveSettings } from './settings.ts';
import { technique } from '../content/techniques.ts';
import { intentRisen, stageName as intentName } from '../core/intent.ts';
import { ensureMap, mapOf } from '../core/map/travel.ts';
import { areaAt } from '../core/map/region.ts';
import { encounterTemplate } from '../content/encounters/index.ts';
import { cue } from './cues.ts';
import { momentsOf } from './sound/moments.ts';
import { cueGains, deltas, lowStonesRearms, lowStonesWords, type Delta } from './feel.ts';
import { useNav } from './nav.ts';
import { useRtOpen } from './realtime/open.ts';
import { clearSquare } from './square.ts';
import {
  clearToasts,
  dismissToast,
  leftSlots,
  raiseStartToasts,
  raiseNotice,
  raiseToast,
  raiseToasts,
  shownHint,
  stonesRanOut,
} from './toasts.ts';

export const AUTOSAVE_MS = 30_000;
/**
 * A gap between ticks counts for at most this: a sleeping laptop or a frozen tab passes no time,
 * since nothing passes while you aren't there (design § How time passes).
 */
const MAX_TICK_GAP_MS = 1_000;

/**
 * The screens where the clock runs: the map and its places, the seat, the abode and the crafts.
 * The menus (Routine, the Bag, Character, People and the rest) hold it while they're open.
 */
export const CLOCK_SCREENS: ReadonlySet<string> = new Set([
  'cultivate',
  'world',
  'dwelling',
  'crafts',
]);

/** Why the clock stands still: you paused it, or a card came in on the map. */
export type PauseWhy = 'you' | 'card';

/** Offline time applied on return, with the state it started from, for the coming-back card. */
export interface AwaySummary extends OfflineResult {
  before: GameState;
  /** A seclusion's card rather than the dev console's time away; `stopped` says why it ended. */
  secluded?: boolean;
}

/** What a resolved card said happened, shown until dismissed. */
export interface CardOutcomeView {
  /** The card it came from; a card that goes on stays waiting under this uid. */
  uid: number;
  title: string;
  /** The card goes on to a further step once this is read. */
  goesOn: boolean;
  text: string;
  pass: boolean | null;
  /** Your attribute against the card's number, and the verdict. */
  check?: CardCheck;
  /** What the choice gave or took (F1), shown as +n in the square. */
  gains: Delta[];
}

export type Phase =
  | 'loading' // opening storage
  | 'no-slot' // nothing open; Settings picks a slot
  | 'busy' // the slot is open in another tab
  | 'playing'
  | 'lost'; // another tab took this slot over

export interface GameStore {
  phase: Phase;
  slot: SlotId | null;
  game: GameState | null;
  /** Real time of the last write to storage. */
  savedAt: number | null;
  /** Time applied while away (the dev console's), for the coming-back card; null once dismissed. */
  away: AwaySummary | null;
  /** The clock stands still until you play it again, and why; the session's, never saved. */
  paused: PauseWhy | null;
  /** A message for the player: a backup was loaded, an import failed, and so on. */
  notice: string | null;
  slots: SlotSummary[];
  /** Whether the browser agreed to keep this site's storage; null if it can't say. */
  persisted: boolean | null;
  /** The `?speed=` debug multiplier. */
  speed: number;
  /** Character creation in progress: for an empty slot, or the next life after a death. */
  creating: { slot: SlotId; next: boolean } | null;
  /** The last card resolved, until dismissed. */
  cardOutcome: CardOutcomeView | null;

  init(): Promise<void>;
  openSlot(slot: SlotId): Promise<void>;
  takeOver(): Promise<void>;
  /** Opens character creation for an empty slot. */
  beginCreation(slot: SlotId): void;
  cancelCreation(): void;
  /** Starts the life creation decided: a first life, or the next one after a death. */
  finishCreation(creation: Creation): Promise<void>;
  /** Resolves a waiting card with a choice; returns why not, or null. */
  /** `play` plays a sure fight on the stage rather than let it resolve (Fights you play). */
  chooseCard(uid: number, index: number, title: string, play?: boolean): string | null;
  dismissCardOutcome(): void;
  /** Saves now; each breakthrough saves with `rewindPoint` set. */
  saveNow(opts?: { rewindPoint?: boolean }): Promise<void>;
  /** Changes the auto setting for minor breakthroughs, or burning stones in qi hours. */
  setPlan(patch: Partial<GameState['player']['plan']>): void;
  /** Gives hours of the day wheel to a kind of work; returns why not, or null. */
  setHours(hours: readonly number[], kind: HourKind): string | null;
  /** Sets the whole wheel to a routine's hours; returns why not, or null. */
  followRoutine(hours: readonly HourKind[]): string | null;
  /** Saves the wheel under a name; returns why not, or null. */
  saveRoutine(name: string): string | null;
  forgetRoutine(name: string): void;
  /** Attempts a ladder's next breakthrough, minor or major, at once, laying offerings on a major. */
  breakThrough(ladder: LadderId, offerings?: readonly string[]): void;
  /**
   * Plays a ladder's next breakthrough as a scene on Cultivate's figure, laying offerings on a
   * major; false when it can't.
   */
  beginScene(ladder: LadderId, offerings?: readonly string[]): boolean;
  /** Learns a tree node with insight; returns why not, or null. */
  learnNode(id: string): string | null;
  /** Puts a technique in the first free practice slot; the reason when it can't go. */
  practice(id: string): string | null;
  /** Takes a technique out of its practice slot. */
  stopPractice(id: string): void;
  /** Adds a copy to the end of the reading queue (core/reading.ts); the reason when it can't. */
  readCopy(id: string): string | null;
  /** Takes a copy out of the reading queue; it keeps its progress. */
  unqueue(id: string): void;
  /** Moves a queued copy one place up (−1) or down (+1). */
  moveQueued(id: string, by: -1 | 1): void;
  /** Wears an item from the Bag; returns why not, or null. */
  wear(id: string): string | null;
  /** Takes off what a gear square or treasure slot holds. */
  takeOff(slot: EquipSlot, id?: string): void;
  /** Eats or drinks one of an item, out of a fight. */
  eat(id: string): void;
  /** Feeds an artifact spirit stones to deepen the bond. */
  feedStones(id: string, stones: number): void;
  /**
   * Applies a rules change to the open life at once (the Combat screen's turns run here); false
   * when no life is open in this tab.
   */
  applyLife(change: (s: GameState) => GameState): boolean;
  /** Climbs a ladder with another known method, or with none; returns why not, or null. */
  setMethod(ladder: LadderId, id: string | null): string | null;
  /** At the lifespan edge: the last breakthrough, or the end of the life if it fails. */
  lastChance(): void;
  /** At the lifespan edge: accept the end. */
  letGo(): void;
  /** The pointer or a finger passes (x, y) in the figure's units, drawing in an orb there. */
  catchOrb(x: number, y: number, inPlace: boolean): void;
  /** Pauses the clock, or plays it on. */
  togglePause(): void;
  /** Goes into seclusion, the clock's top speed, when it can (core/seclusion.ts). */
  seclude(): void;
  /** Ends seclusion by your own hand: its card tells what passed. */
  openEyes(): void;
  /** Picks the map's speed among those the life has opened; saved with the slot. */
  pickSpeed(x: number): void;
  /** Sets a map day's real length at normal speed; saved with the slot. */
  pickDayLength(ms: number): void;
  /** The player read someone's page: their news is no longer fresh. */
  seePerson(id: string): void;
  /** The player selected new things on their screen: their glow goes (core/seen.ts). */
  see(kind: SeenKind, ids: readonly string[]): void;
  /** The player opened a screen: its menu dot clears. */
  openScreen(screen: string): void;
  /** A hint was acted on or dismissed: this life won't be shown it again. */
  markHint(id: HintId): void;
  /** Settings' Show hints: on or off for this life. */
  setHints(on: boolean): void;
  /** Settings' Show hints again: the life forgets the hints it was shown. */
  replayHints(): void;
  /** A new pattern for the life's glass. */
  rerollGlass(): void;
  /** After a death: opens creation for a new life in the same slot, with the chronicle kept. */
  beginNextLife(): void;
  exportSlot(slot: SlotId): Promise<void>;
  importSlot(slot: SlotId, file: File): Promise<void>;
  clearSlot(slot: SlotId): Promise<void>;
  rewind(): Promise<void>;
  dismissAway(): void;
  dismissNotice(): void;
  /** Dev console: sets the clock multiplier, kept in the URL so a reload keeps it. */
  setSpeed(speed: number): void;
  /**
   * The travel map: applies a change from core/map (a course, a routine, a pin); a change that can
   * fail returns its reason, which comes back here. Returns null when it held.
   */
  mapAct(
    change: (
      s: GameState,
    ) =>
      GameState | { ok: true; state: GameState } | { ok: false; reason: string; state?: GameState },
  ): string | null;
  /** Dev console: replaces the game with what `change` makes of it, and saves. */
  devApply(change: (s: GameState) => GameState): string | null;
  /** Dev console: applies real time as if the tab had been closed, with the coming-back card. */
  devAway(ms: number): string | null;
}

function speedFromUrl(): number {
  try {
    const v = Number(new URLSearchParams(window.location.search).get('speed'));
    return Number.isFinite(v) && v > 0 ? Math.min(v, 1_000_000) : 1;
  } catch {
    return 1;
  }
}

function message(e: unknown): string {
  return e instanceof SaveError || e instanceof Error ? e.message : String(e);
}

let saves: SaveSlots | null = null;
function db(): SaveSlots {
  saves ??= new SaveSlots();
  return saves;
}

// The running session: loop timers and the tab lock for the open slot.
let tickTimer: ReturnType<typeof setInterval> | null = null;
let autosaveTimer: ReturnType<typeof setInterval> | null = null;
let lastTick = 0;
/** A long time away is being caught up, a slice at a time: the ticks wait for it. */
let catching = false;
/** The seclusion running: the life as it went in and the real time it has run, for its card. */
let seclusionFrom: { before: GameState; ms: number } | null = null;
/** Lets the page draw between a catch-up's slices. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
let releaseLock: (() => void) | null = null;
let holdsLock = false;
let initStarted: Promise<void> | null = null;

const lockName = (slot: SlotId) => `severed-heaven-slot-${slot}`;
/** A reloading tab can still hold its lock for a moment, so a busy slot is retried before the notice. */
const LOCK_RETRIES = [150, 350, 700];

// Slot changes run one at a time, so two of them never race for the same lock.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * True while time away is applied, or a rewind or reload swaps the life: what that brings raises
 * no toasts, since the coming-back card tells it.
 */
let quiet = false;
function quietly(fn: () => void) {
  quiet = true;
  try {
    fn();
  } finally {
    quiet = false;
  }
}

export const useGame = create<GameStore>()((set, get) => {
  function stopLoop() {
    if (tickTimer) clearInterval(tickTimer);
    if (autosaveTimer) clearInterval(autosaveTimer);
    tickTimer = autosaveTimer = null;
  }

  /** Sets the new state; a breakthrough on the way saves at once, as a rewind point. */
  function update(next: GameState) {
    const before = get().game;
    set({ game: next });
    if (before && next.glass.flares > before.glass.flares)
      void get().saveNow({ rewindPoint: true });
  }

  /**
   * Catches a long time away up in slices while the abode shows as opening, so the page never
   * freezes, then shows what happened. Dropped if the slot changed meanwhile.
   */
  async function catchUpAway(from: GameState, savedAt: number, now: number) {
    const slot = get().slot;
    catching = true;
    set({ phase: 'loading' });
    try {
      const away = await catchUpInSlices(from, savedAt, now, { step: playDay, pause });
      if (get().slot !== slot) return;
      // Caught up: saves may go again, the breakthrough's rewind point among them.
      catching = false;
      quietly(() => {
        set({ phase: 'playing', away: { ...away, before: from } });
        update(away.state);
      });
      void get().saveNow();
    } catch (e) {
      // A day step that throws leaves the game where it was rather than on the loading screen.
      set({ phase: 'playing', notice: `The time away could not be caught up: ${message(e)}` });
    } finally {
      catching = false;
      lastTick = Date.now();
    }
  }

  function tick() {
    const { game, speed, paused } = get();
    if (!game || catching) return;
    const now = Date.now();
    const gap = Math.min(MAX_TICK_GAP_MS, Math.max(0, now - lastTick));
    lastTick = now;
    // Nothing passes while the tab is hidden, the clock is paused or a menu is open.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (paused) return;
    const here = useNav.getState().here;
    if (here && !CLOCK_SCREENS.has(here)) return;
    // A fight holds the clock, and the seat with it, until it ends (Fights you play), and so does a
    // scene you went into (P3.9) or the real-time prototype (?rt).
    if (game.fight || game.goin || useRtOpen.getState().open) return;
    // A veil holds the clock while it waits (core/guides.ts); the first orb's runs at half, the
    // breath with it, since orbs need motion.
    const hold = guideHold(game);
    const { seat, state } = tickSeat(game, (hold === 'half' ? gap / 2 : gap) / 1000 / streetSlow());
    const ms = hold === 'held' ? 0 : hold === 'half' ? gap / 2 : gap;
    // At Cultivate's figure the seat keeps its own pace, a year an hour; elsewhere the map's clock
    // runs at its day length and speed. Street time: on a place's screens it runs ×12 slower
    // (P3.9b), never stronger.
    // The seat's months drink stones as seclusion's do (Jan's call), free through the opening while
    // the first lesson is out; a pouch that can't pay a day sits at the plain rate on the map's clock.
    const secluded = !!state.time.secluded;
    const atSeat = !secluded && figureOnScreen() && seat.attended;
    const free = deckHeld(state);
    const paid = atSeat && (free || canPayUpkeep(state));
    const pace = secluded ? 'secluded' : paid ? 'seat' : 'map';
    const realMs = (ms * speed) / streetSlow();
    const r = advance(state, realMs, {
      step: playDay,
      seat: secluded ? undefined : atSeat && !paid ? AWAY : seat,
      pace,
      upkeep: paid && !free,
    });
    update(r.state);
    if (secluded) {
      seclusionFrom ??= { before: state, ms: 0 };
      seclusionFrom.ms += r.usedMs;
      if (r.stopped) endSeclusion(r.state, r.stopped);
    } else seclusionFrom = null;
    // In seclusion what can wait queues for its card; the clock stops only once it ends.
    if (!r.state.time.secluded) pauseForCards(state, r.state);
    playScene(seat);
  }

  /** Seclusion has ended: its card tells what passed, and why it stopped. */
  function endSeclusion(after: GameState, why: string) {
    const from = seclusionFrom;
    seclusionFrom = null;
    if (!from) return;
    const days = after.calendar.day - from.before.calendar.day;
    set({
      away: {
        before: from.before,
        state: after,
        days,
        usedMs: from.ms,
        awayMs: from.ms,
        countedMs: from.ms,
        atEdge: false,
        stopped: why,
        secluded: true,
      },
    });
    void get().saveNow();
  }

  /** A card that comes in while you play stops the clock until you play it on (jan-notes). */
  function pauseForCards(before: GameState, after: GameState) {
    if (after.cards.pending.length === 0) return;
    const had = new Set(before.cards.pending.map((p) => p.uid));
    if (after.cards.pending.some((p) => !had.has(p.uid))) set({ paused: 'card' });
  }

  /**
   * Rolls a breakthrough scene that has run its wind-up and race, with what it caught. At the
   * figure, a step that always holds plays a scene of its own on any ladder, since the auto
   * setting leaves it one.
   */
  function playScene(seat: Seat) {
    const { game } = get();
    const due = sceneDue(game);
    if (due && game) {
      const r = breakThrough(game, due.ladder, {
        scene: sceneBonus(due.scene),
        offerings: due.offerings,
      });
      if (!r.attempted) return endScene();
      update(r.state);
      if (!r.success) void get().saveNow();
      sceneRolled({ success: r.success, major: r.major, odds: r.odds });
      return;
    }
    // Never over the breakthrough panel while you lay offerings; a warning stands over the figure
    // for a few seconds before the scene starts by itself (F1).
    const { play, panel, warn } = useScene.getState();
    if (game && seat.scene === 'ready' && !play && !panel) {
      const certain = LADDERS.find((which) => {
        const attempt = attemptOf(game, which);
        return attempt && !attempt.major && attempt.odds >= 1;
      });
      warnThenStart(game, certain ?? null);
    } else if (warn && !play) useScene.setState({ warn: null });
  }

  function startLoop() {
    stopLoop();
    lastTick = Date.now();
    tickTimer = setInterval(tick, TICK_MS);
    autosaveTimer = setInterval(() => void get().saveNow(), AUTOSAVE_MS);
  }

  /** Releases the lock and stops the loop, after a last save if this tab still owns the slot. */
  async function closeSession() {
    if (holdsLock && get().game) await get().saveNow();
    stopLoop();
    holdsLock = false;
    releaseLock?.();
    releaseLock = null;
  }

  /** Takes the slot's lock; `steal` takes it from another tab. False if another tab holds it. */
  function acquireLock(slot: SlotId, steal: boolean): Promise<boolean> {
    if (!('locks' in navigator)) return Promise.resolve((holdsLock = true));
    return new Promise((resolve) => {
      navigator.locks
        .request(lockName(slot), steal ? { steal: true } : { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve(false);
            return;
          }
          holdsLock = true;
          resolve(true);
          return new Promise<void>((r) => (releaseLock = r));
        })
        .catch(() => {
          // Another tab stole the lock: stop at once, without saving over its progress.
          if (get().slot !== slot || !holdsLock) return;
          holdsLock = false;
          releaseLock = null;
          stopLoop();
          set({ phase: 'lost' });
        });
    });
  }

  /** Loads the slot, applies offline time and starts the loop. Needs the lock. */
  async function play(slot: SlotId) {
    const loaded = await db().load(slot);
    if (!loaded) {
      set({ phase: 'no-slot', slot: null, game: null });
      return;
    }
    // Nothing passed while the game was closed (design § How time passes): the life opens where
    // it was saved.
    set({
      phase: 'playing',
      slot,
      // A seclusion saved as it ran ends there: it needs you at the screen.
      game: stopSeclusion(loaded.save.state),
      savedAt: loaded.save.savedAt,
      away: null,
      paused: null,
      notice: loaded.warning ?? null,
    });
    saveSettings({ activeSlot: slot });
    await get().saveNow();
    startLoop();
  }

  async function refreshSlots() {
    set({ slots: await db().list() });
  }

  async function openSlotNow(slot: SlotId) {
    if (get().slot === slot && get().phase === 'playing') return;
    await closeSession();
    set({ slot, game: null, away: null, phase: 'loading' });
    let locked = await acquireLock(slot, false);
    for (const ms of LOCK_RETRIES) {
      if (locked) break;
      await wait(ms);
      locked = await acquireLock(slot, false);
    }
    if (!locked) {
      set({ phase: 'busy' });
      return;
    }
    try {
      await play(slot);
    } catch (e) {
      await closeSession();
      set({ phase: 'no-slot', slot: null, notice: message(e) });
    }
    await refreshSlots();
  }

  async function init() {
    set({ speed: speedFromUrl() });
    startSeatInput();
    // Ask the browser to keep our storage; Safari clears unvisited sites after a week otherwise.
    if (navigator.storage?.persist) {
      navigator.storage
        .persisted()
        .then((p) => (p ? p : navigator.storage.persist()))
        .then((persisted) => set({ persisted }))
        .catch(() => set({ persisted: null }));
    }
    // Space pauses the clock and plays it on, as in a map game, unless you're typing.
    document.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t?.closest(
          'input, textarea, select, button, [role="button"], [tabindex], [contenteditable="true"]',
        )
      )
        return;
      // The real-time fight has Space of its own.
      const { phase, game } = get();
      if (phase !== 'playing' || !game || game.fight || useRtOpen.getState().open) return;
      e.preventDefault();
      get().togglePause();
    });
    // Leaving or hiding the tab saves, and the clock stands still until you come back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void get().saveNow();
    });
    window.addEventListener('pagehide', () => {
      const { game, slot } = get();
      // Mid catch-up the game is still the one before the time away; leaving the save as it was
      // keeps that time owed to the next load.
      if (game && slot && holdsLock && !catching) db().writeNow(slot, makeSave(game, Date.now()));
    });
    try {
      await refreshSlots();
    } catch (e) {
      set({ phase: 'no-slot', notice: `Storage is unavailable: ${message(e)}` });
      return;
    }
    const active = loadSettings().activeSlot;
    const slot = get().slots.find((s) => s.slot === active && !s.empty);
    if (slot) await serial(() => openSlotNow(slot.slot));
    else set({ phase: 'no-slot' });
  }

  return {
    phase: 'loading',
    slot: null,
    game: null,
    savedAt: null,
    away: null,
    paused: null,
    notice: null,
    slots: [],
    persisted: null,
    speed: 1,
    creating: null,
    cardOutcome: null,

    // React's strict mode runs the starting effect twice in development; the game starts once.
    init: () => (initStarted ??= init()),

    openSlot: (slot) => serial(() => openSlotNow(slot)),

    takeOver: () =>
      serial(async () => {
        const { slot } = get();
        if (!slot) return;
        set({ phase: 'loading' });
        await acquireLock(slot, true);
        await play(slot);
      }),

    beginCreation: (slot) => set({ creating: { slot, next: false } }),

    cancelCreation: () => set({ creating: null }),

    finishCreation: (creation) =>
      serial(async () => {
        const target = get().creating;
        if (!target) return;
        if (target.next) {
          const { game } = get();
          if (!game?.ended || !holdsLock || get().slot !== target.slot) return;
          set({ game: createNextLife(game, creation), away: null, creating: null });
          raiseStartToasts(get().game!);
          await get().saveNow({ rewindPoint: true });
          await refreshSlots();
          return;
        }
        const state = createLife(creation);
        await db().write(target.slot, makeSave(state, Date.now()), { rewindPoint: true });
        set({ creating: null });
        await refreshSlots();
        await openSlotNow(target.slot);
        // A new life holds everything seen; what testing day gave names itself once.
        const opened = get().game;
        if (opened) raiseStartToasts(opened);
      }),

    chooseCard(uid, index, title, play) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = resolveCard(game, uid, index, { play });
      if (!r.ok) return r.reason ?? 'That cannot be chosen.';
      update(r.state);
      get().markHint('cards');
      // A card met plays the clock on that it stopped.
      if (get().paused === 'card') set({ paused: null });
      // A fight takes the stage; its end resolves the card (Fights you play).
      if (r.fight) {
        void get().saveNow();
        return null;
      }
      const changed = deltas(game, r.state);
      cueGains(changed);
      set({
        cardOutcome: {
          uid,
          title,
          text: r.text,
          pass: r.pass,
          goesOn: !r.done,
          gains: changed,
          ...(r.check ? { check: r.check } : {}),
        },
      });
      void get().saveNow();
      return null;
    },

    dismissCardOutcome: () => set({ cardOutcome: null }),

    async saveNow(opts) {
      const { game, slot } = get();
      // Mid catch-up the game is still the one before the time away (see pagehide).
      if (!game || !slot || !holdsLock || catching) return;
      const savedAt = Date.now();
      const save = makeSave(game, savedAt);
      await db().write(slot, save, opts);
      // The slot's line in Settings follows each save rather than the last time the list was read.
      const line = db().summaryOf(slot, save);
      set((st) => ({ savedAt, slots: st.slots.map((x) => (x.slot === slot ? line : x)) }));
    },

    setPlan(patch) {
      const { game } = get();
      if (!game) return;
      set({ game: setLifePlan(game, patch) });
    },

    setHours(hours, kind) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = giveHours(game, hours, kind);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      if (kind === 'qi') get().markHint('qi-hours');
      return null;
    },

    followRoutine(hours) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = followRoutineHours(game, hours);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      return null;
    },

    saveRoutine(name) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = saveRoutine(game.player, name);
      if (!r.check.ok) return r.check.reason;
      set({ game: withPlayer(game, r.cultivator) });
      return null;
    },

    forgetRoutine(name) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: withPlayer(game, forgetSavedRoutine(game.player, name)) });
    },

    breakThrough(ladder, offerings = []) {
      const { game } = get();
      if (!game || !holdsLock) return;
      const r = breakThrough(game, ladder, { offerings });
      if (!r.attempted) return;
      update(r.state);
      get().markHint('breakthrough');
      if (!r.success) void get().saveNow();
    },

    beginScene(ladder, offerings = []) {
      const { game } = get();
      if (!game || !holdsLock) return false;
      const started = startScene(game, ladder, offerings);
      if (started) get().markHint('breakthrough');
      return started;
    },

    learnNode(id) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = learn(game, id);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      return null;
    },

    wear(id) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = wearItem(game, id);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      return null;
    },

    takeOff(slot, id) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: takeOff(game, slot, id) });
    },

    eat(id) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: takeItem(game, id) });
    },

    feedStones(id, stones) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: feedStones(game, id, stones) });
      cue('bag-stones');
    },

    applyLife(change) {
      const { game } = get();
      if (!game || !holdsLock || game.ended) return false;
      set({ game: change(game) });
      return true;
    },

    practice(id) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = practice(game, id);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      return null;
    },

    stopPractice(id) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: stopPracticing(game, id) });
    },

    readCopy(id) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = readCopy(game, id);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      cue('book-page');
      return null;
    },

    unqueue(id) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: unqueueRead(game, id) });
    },

    moveQueued(id, by) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: moveRead(game, id, by) });
    },

    setMethod(ladder, id) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = switchMethod(game, ladder, id);
      if (!r.check.ok) return r.check.reason;
      set({ game: r.state });
      return null;
    },

    lastChance() {
      const { game } = get();
      if (!game || !holdsLock) return;
      const r = attemptLastChance(game);
      update(r.state);
      if (!r.success) void get().saveNow();
    },

    letGo() {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: endLife(game) });
      void get().saveNow();
    },

    catchOrb(x, y, inPlace) {
      const { game } = get();
      if (!game || !holdsLock || game.ended) return;
      const next = catchNow(game, x, y, inPlace);
      if (next === game) return;
      set({ game: next });
      cue('feel-orb');
    },

    togglePause() {
      if (!get().game) return;
      set((s) => ({ paused: s.paused ? null : 'you' }));
    },

    seclude() {
      const { game } = get();
      if (!game || !holdsLock || whyNotSeclude(game)) return;
      seclusionFrom = { before: game, ms: 0 };
      set({ game: startSeclusion(game), paused: null, away: null });
      void get().saveNow();
    },

    openEyes() {
      const { game } = get();
      if (!game?.time.secluded) return;
      const next = stopSeclusion(game);
      set({ game: next });
      endSeclusion(next, 'You open your eyes.');
    },

    pickSpeed(x) {
      const { game } = get();
      if (!game || !holdsLock) return;
      // A speed picked in seclusion ends it, back to the map's clock at that speed.
      if (game.time.secluded) get().openEyes();
      const now = get().game!;
      const next = setMapSpeed(now, x);
      if (next === now && !game.time.secluded) return;
      // Picking a speed plays the clock on, as in a map game's speed buttons.
      set({ game: next, paused: null });
      void get().saveNow();
    },

    pickDayLength(ms) {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: setDayLength(game, ms) });
      void get().saveNow();
    },

    seePerson(id) {
      const { game } = get();
      if (!game || !holdsLock) return;
      const next = seePerson(game, id);
      if (next !== game) set({ game: next });
    },

    see(kind, ids) {
      const { game } = get();
      if (!game || !holdsLock) return;
      const next = see(game, kind, ids);
      if (next !== game) set({ game: next });
    },

    openScreen(screen) {
      const { game } = get();
      if (!game || !holdsLock) return;
      const next = openScreen(game, screen);
      if (next !== game) set({ game: next });
    },

    markHint(id) {
      const { game } = get();
      if (!game || !holdsLock || game.hints.shown.includes(id)) return;
      set({ game: { ...game, hints: { ...game.hints, shown: [...game.hints.shown, id] } } });
    },

    setHints(on) {
      const { game } = get();
      if (!game || !holdsLock) return;
      // Turning them off counts as an answer to the hint that says they can be.
      const shown = game.hints.shown.includes('hints-off')
        ? game.hints.shown
        : [...game.hints.shown, 'hints-off'];
      const next = { ...game, hints: { on, shown } };
      set({ game: on ? next : unguidedStart(next) });
    },

    replayHints() {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: { ...game, hints: { on: true, shown: [] } } });
    },

    rerollGlass() {
      const { game } = get();
      if (!game || !holdsLock) return;
      set({ game: rerollGlass(game) });
      void get().saveNow();
    },

    beginNextLife() {
      const { game, slot } = get();
      if (!game?.ended || !holdsLock || !slot) return;
      set({ creating: { slot, next: true } });
    },

    async exportSlot(slot) {
      try {
        if (slot === get().slot) await get().saveNow();
        const now = Date.now();
        const { bytes, save } = await db().exportSlot(slot, now);
        const url = URL.createObjectURL(
          new Blob([bytes as BlobPart], { type: 'application/gzip' }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = exportFileName(save.state.player.name, slot, new Date(now));
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } catch (e) {
        set({ notice: `Export failed: ${message(e)}` });
      }
      await refreshSlots();
    },

    importSlot: (slot, file) =>
      serial(async () => {
        const wasOpen = get().slot === slot;
        if (wasOpen) {
          await closeSession();
          set({ slot: null, game: null, phase: 'no-slot' });
        }
        try {
          const save = await db().importSlot(slot, new Uint8Array(await file.arrayBuffer()));
          set({ notice: `Imported ${save.state.player.name} into slot ${slot}.` });
        } catch (e) {
          set({ notice: `Import failed: ${message(e)}` });
        }
        await refreshSlots();
        if (wasOpen) await openSlotNow(slot);
      }),

    clearSlot: (slot) =>
      serial(async () => {
        if (get().slot === slot) {
          stopLoop();
          holdsLock = false;
          releaseLock?.();
          releaseLock = null;
          set({ slot: null, game: null, phase: 'no-slot', away: null });
        }
        await db().clear(slot);
        await refreshSlots();
      }),

    async rewind() {
      const { slot } = get();
      if (!slot || !holdsLock) return;
      // Paused, so an autosave can't land on top of the rewound save.
      stopLoop();
      endScene();
      try {
        await get().saveNow();
        const save = await db().rewind(slot, Date.now());
        quietly(() => set({ game: save.state, savedAt: save.savedAt, away: null }));
      } catch (e) {
        set({ notice: message(e) });
      }
      startLoop();
      await refreshSlots();
    },

    dismissAway: () => set({ away: null }),
    dismissNotice: () => set({ notice: null }),

    setSpeed(speed) {
      set({ speed });
      try {
        const url = new URL(window.location.href);
        if (speed === 1) url.searchParams.delete('speed');
        else url.searchParams.set('speed', String(speed));
        window.history.replaceState(null, '', url);
      } catch {
        // The URL is a convenience; the speed still holds for this session.
      }
    },

    mapAct(change) {
      const { game } = get();
      if (!game || !holdsLock) return 'This life is not open in this tab.';
      const r = change(ensureMap(game));
      if ('ok' in r) {
        // A refusal may still change the world (a keeper or a sergeant remembers).
        if (!r.ok) {
          if (r.state) set({ game: r.state });
          return r.reason;
        }
        set({ game: r.state });
      } else set({ game: r });
      return null;
    },

    devApply(change) {
      const { game } = get();
      if (!game || !holdsLock) return 'No life is open in this tab.';
      update(change(game));
      void get().saveNow();
      return null;
    },

    devAway(ms) {
      const { game } = get();
      if (!game || !holdsLock) return 'No life is open in this tab.';
      const now = Date.now();
      void catchUpAway(game, now - ms, now);
      return null;
    },
  };
});

// Every gift names itself in a toast as it comes (ui/toasts.ts): a change to the open life is
// checked for what it gained, unless it came from time away, a rewind or another life.
useGame.subscribe((now, was) => {
  // Quests step on, guides done in the state end, and the codex meets what the life has met
  // (core/journal.ts, core/guides.ts, core/codex.ts), after the change that called it.
  if (now.game && now.game !== was.game && !now.game.ended) {
    const game = now.game;
    const noted = noteCodex(noteGuides(noteQuests(game)));
    if (noted !== game)
      queueMicrotask(() => {
        if (useGame.getState().game === game) useGame.setState({ game: noted });
      });
  }
  if (now.slot !== was.slot || !now.game || now.game.lineage.life !== was.game?.lineage.life) {
    if (now.game !== was.game) {
      clearToasts();
      clearSquare();
      lowStonesArmed = true;
    }
    driveHints();
    return;
  }
  if (now.game !== was.game) driveHints();
  if (quiet || now.game === was.game || !was.game) return;
  raiseToasts(gains(was.game, now.game), now.game);
  const ranOut = stonesRanOut(was.game, now.game);
  if (ranOut) raiseToast('stones', ranOut);
  feelFor(was.game, now.game);
  for (const m of momentsOf(was.game, now.game)) cue(m);
  // A technique reaching Origin leaves its slot, which stays empty until the player fills it.
  for (const id of leftSlots(was.game, now.game)) {
    raiseToast('slot', `${technique(id).name} reached Origin and left its slot`, {
      screen: 'routine',
      tab: 'practice',
      select: id,
    });
  }
  // A stage of the Intent ladder opening is earned, not held, so it toasts by hand.
  for (const { dao, stage } of intentRisen(was.game.player, now.game.player)) {
    const st = intentName(dao, stage);
    raiseToast('intent', `${st.name} ${st.hanzi} wakes`, { screen: 'character' });
  }
});

/** The low-stones hint fires once on the way down, and again once the pouch has refilled (F1). */
let lowStonesArmed = true;

/**
 * The feel pass's moments in a change (F1): a card or an encounter arriving (S1's chime), an
 * encounter that stops your road while you're off the Map (the alert and its toast; on Cultivate
 * the square pops instead), and the pouch falling under a day's burn.
 */
function feelFor(was: GameState, now: GameState): void {
  if (now.cards.nextUid > was.cards.nextUid) cue('feel-arrive');
  const before = new Map((was.map?.encounters ?? []).map((e) => [e.id, e.state]));
  const stopped = (now.map?.encounters ?? []).filter(
    (e) => e.state === 'waiting' && before.get(e.id) !== 'waiting',
  );
  const fresh = (now.map?.encounters ?? []).some((e) => !before.has(e.id));
  if (fresh && stopped.length === 0) cue('feel-pass');
  const here = useNav.getState().here;
  for (const e of stopped) {
    cue('feel-alert');
    if (here === 'world' || here === 'cultivate') continue;
    const t = encounterTemplate(e.template);
    const map = mapOf(now);
    const where = map ? areaAt(map, e.at)?.name : undefined;
    raiseNotice(
      'road',
      t.title,
      e.how === 'sprung'
        ? 'Sprung on you; it waits.'
        : e.how === 'found'
          ? 'It found you first; it waits.'
          : 'It waits on your road.',
      {
        link: { screen: 'world' },
        open: { kind: 'encounter', id: e.id },
        ...(where ? { where } : {}),
      },
    );
  }
  if (lowStonesArmed) {
    const words = lowStonesWords(was, now, true);
    if (words) {
      lowStonesArmed = false;
      raiseNotice('pouch', 'Stones run low', words, { link: { screen: 'routine', tab: 'day' } });
    }
  } else if (lowStonesRearms(now)) lowStonesArmed = true;
}

/**
 * Hints, one at a time (ui/hints.ts): a hint showing stays until the player does what it says or
 * dismisses it, and the life then counts it shown; with none showing, the next the life hasn't
 * been shown rises. Turning hints off takes the one showing away, unmarked. Marking runs after the
 * change that called it, so the store isn't set from inside its own listener.
 */
function driveHints(): void {
  const { game, phase } = useGame.getState();
  const showing = shownHint();
  const on = phase === 'playing' && !!game && !game.ended && game.hints.on;
  if (showing?.hint) {
    if (!on || !game) return dismissToast(showing.key);
    if (!hintDone(game, showing.hint)) return;
    dismissToast(showing.key);
    const id = showing.hint;
    queueMicrotask(() => useGame.getState().markHint(id));
    return;
  }
  if (!on || !game) return;
  const next = nextHint(game);
  if (next) raiseToast('hint', next.text, next.to, next.id);
}

// A hot update would swap this store out from under the running game and its tab lock, so in
// development a change here reloads the page instead; pagehide saves first.
import.meta.hot?.dispose(() => window.location.reload());
