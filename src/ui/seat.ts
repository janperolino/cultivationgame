// The seat while you play (design § Attended seclusion): the session's attention, kept apart from
// the game so focus is never saved and the figure can read it every frame without re-rendering
// the screens. You attend while the tab is visible and you have touched it in the last few
// minutes; the store's loop ticks it with the game and hands the seat to the day step.
import { built } from '../core/guides.ts';
import { create } from 'zustand';
import { ATTENDED_INPUT_MS } from '../content/attention.ts';
import {
  AWAY,
  catchAt,
  keepOrbStream,
  seatOf,
  setStill,
  startAttention,
  tickAttention,
  type Attention,
  type Breath,
  type Seat,
} from '../core/attention.ts';
import { firstBreath } from '../core/life.ts';
import { handNow } from './furnace.ts';
import { lifeKey, scenePlaying, useScene } from './scene.ts';
import type { GameState } from '../core/state.ts';
import { hourOfDay } from '../core/wheel.ts';

interface SeatStore {
  /** The life the attention belongs to, so a new life or slot starts a fresh seat. */
  key: string | null;
  attention: Attention | null;
}

export const useSeat = create<SeatStore>()(() => ({ key: null, attention: null }));

let lastInput = 0;
/** When the seat's clock last moved, in page time; the figure runs it on between ticks. */
let tickedAt = 0;
/** The game ticks four times a second; never run the clock on further than this past a tick. */
const MAX_LEAD_S = 0.5;
/** The seat's clock's pace against the page's, as the last tick ran it (seatTime). */
let clockRate = 1;
/** The seat's time the figure was last shown, and when. */
let shown = { t: 0, at: 0 };
/** Further than this from where the figure is, the clock jumps rather than eases. */
const SNAP_S = 0.5;
let figureShown = 0;
const breathListeners = new Set<(b: Breath) => void>();

/** Every touch, key or wheel counts as being there. */
function noteInput() {
  lastInput = Date.now();
}

/** Listens for input once, so attending knows when you last touched the game. */
export function startSeatInput(): void {
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) {
    window.addEventListener(type, noteInput, { passive: true, capture: true });
  }
  noteInput();
}

/** Whether you attend now: the tab is visible and you touched it lately. */
export function attendingNow(now = Date.now()): boolean {
  const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
  return visible && now - lastInput < ATTENDED_INPUT_MS;
}

/** Cultivate's figure mounts and unmounts; orbs come only while it is on screen. */
export function showFigure(on: boolean): void {
  figureShown = Math.max(0, figureShown + (on ? 1 : -1));
}

/** Whether Cultivate's figure is on screen: the seat keeps its own pace there. */
export function figureOnScreen(): boolean {
  return figureShown > 0;
}

/** The attention for this life, started fresh when the life changes. */
function attentionFor(s: GameState): Attention {
  const { key, attention } = useSeat.getState();
  if (attention && key === lifeKey(s) && attention.who === s.player.id) return attention;
  const fresh = startAttention(s);
  useSeat.setState({ key: lifeKey(s), attention: fresh });
  return fresh;
}

/**
 * Moves the seat on by `dt` real seconds and returns the seat the day step reads, with the game's
 * orbs stream brought up to date. A life that has ended sits away.
 */
export function tickSeat(s: GameState, dt: number): { seat: Seat; state: GameState } {
  const playing = scenePlaying();
  const attended = !s.ended && attendingNow();
  // Orbs come once the first seclusion's guides have built that far (core/guides.ts).
  const atFigure = figureShown > 0 && !s.ended && built(s, 'orbs');
  // No new orbs come while a breakthrough scene holds the figure.
  const a = tickAttention(attentionFor(s), s.player, dt, {
    attended,
    figure: atFigure && !playing,
    hour: hourOfDay(s.calendar.day),
  });
  const now = performance.now();
  // How fast the seat's clock ran against the page's this tick: 1, or ½ while the first orb's
  // guide holds it at half; the figure runs on at the same pace between ticks.
  const gap = (now - tickedAt) / 1000;
  if (gap > 0 && gap < 1 && dt > 0) clockRate = Math.round(Math.min(1.5, dt / gap) * 4) / 4;
  tickedAt = now;
  useSeat.setState({ attention: a });
  if (s.ended) return { seat: AWAY, state: keepOrbStream(s, a) };
  const seat = seatOf(a, s.player);
  const scene = playing ? 'playing' : attended && atFigure ? 'ready' : undefined;
  const sceneLadder = playing ? useScene.getState().play?.ladder : undefined;
  // The steady hand while you sit at the furnace (K3), read by the bench.
  const hand = handNow(attended);
  return {
    seat: {
      ...seat,
      ...(scene ? { scene } : {}),
      ...(sceneLadder ? { sceneLadder } : {}),
      ...(hand !== undefined ? { hand } : {}),
    },
    state: keepOrbStream(s, a),
  };
}

/** A catch's result: the seat, the figure's animation, and the first catch's chronicle line. */
function apply(s: GameState, r: Breath): GameState {
  useSeat.setState({ attention: r.attention });
  for (const listen of breathListeners) listen(r);
  return r.caught.length && !r.wasted ? firstBreath(s) : s;
}

/**
 * The seat's clock now, in session seconds: the last tick's, run on by the page time since at the
 * tick's pace, so orbs move smoothly every frame rather than in the loop's quarter-second steps.
 * What the figure was last shown runs on and eases toward that, never stepping back, so a tick
 * that lands late or early, or a clock held at half, never jolts the orbs (Jan's playtest after
 * S1: they stuttered under the first orb's guide). A jump (a new life, time away) is taken at once.
 */
export function seatTime(a: Attention, now = performance.now()): number {
  const target = a.t + Math.min(MAX_LEAD_S, Math.max(0, (clockRate * (now - tickedAt)) / 1000));
  const run = shown.t + (clockRate * Math.max(0, now - shown.at)) / 1000;
  const t =
    Math.abs(target - run) > SNAP_S ? target : Math.max(shown.t, run + (target - run) * 0.15);
  shown = { t, at: now };
  return t;
}

/** The world day the figure last saw, when, and how fast it was moving, in days a second. */
let dayAt = { day: 0, at: 0, perSecond: 0 };

/** The figure notes each new world day, so the sun can run on smoothly between ticks. */
export function noteDay(day: number, now = performance.now()): void {
  if (day === dayAt.day) return;
  const dd = day - dayAt.day;
  const dt = (now - dayAt.at) / 1000;
  // A jump (a new life, a rewind, offline time) or a long stall moves the sun without running it on.
  const perSecond = dd > 0 && dd < 1 && dt > 0 && dt < 2 ? dd / dt : 0;
  dayAt = { day, at: now, perSecond };
}

/** The world day now, for the sun: the last day seen, run on for at most half a second. */
export function sunDay(now = performance.now()): number {
  return dayAt.day + dayAt.perSecond * Math.min(MAX_LEAD_S, Math.max(0, (now - dayAt.at) / 1000));
}

/** The pointer or a finger passes (x, y) in figure units; `inPlace` when orbs are drawn still. */
export function catchNow(s: GameState, x: number, y: number, inPlace: boolean): GameState {
  const a = attentionFor(s);
  if (!a.orbs.length) return s;
  // Catch where the orbs are drawn now, then hand the clock back to the loop.
  const r0 = catchAt({ ...a, t: seatTime(a) }, s.player, x, y, inPlace);
  const r = { ...r0, attention: { ...r0.attention, t: a.t } };
  return r.caught.length ? apply(s, r) : s;
}

/** Resting the pointer on the dantian. */
export function holdStill(s: GameState, still: boolean): void {
  const a = useSeat.getState().attention;
  if (a && a.who === s.player.id) useSeat.setState({ attention: setStill(a, still) });
}

/** The figure listens for breaths to draw the caught orbs flying in. */
export function onBreath(listen: (b: Breath) => void): () => void {
  breathListeners.add(listen);
  return () => breathListeners.delete(listen);
}
