// How the map's camera moves: no DOM and no clock of its own, so it runs in tests and can move
// into src/ui/map with the rest of the preview. The camera is a world point held at the centre of
// the open part of the screen, and a scale in screen pixels per li.
//
// Four motions, one at a time:
// - a drag holds the grabbed world point under the pointer, with nothing smoothed in between;
// - letting go of a moving drag glides on and slows;
// - the wheel eases the scale toward a target, holding the point under the pointer still;
// - a flight carries the camera to a named view over a set time.
// Any new input replaces the motion under way, so the map never fights the hand.

export interface Cam {
  x: number;
  y: number;
  scale: number;
}
export type Pt = readonly [number, number];
/** The open part of the screen the map is framed in: its centre and size, in screen pixels. */
export interface Frame {
  cx: number;
  cy: number;
  w: number;
  h: number;
}
export interface Limits {
  /** The world the camera may show: [x0, y0, x1, y1]. */
  bounds: readonly [number, number, number, number];
  minScale: number;
  maxScale: number;
}

/** Tunables, in one place. Times are milliseconds, speeds screen pixels a second. */
export const FEEL = {
  /** Wheel: scale change per unit of deltaY. A mouse notch is about 100 units. */
  wheel: 0.002,
  /** Trackpad pinch (a wheel event with ctrl held) sends far smaller deltas. */
  pinch: 0.01,
  /** The most one wheel event may ask for, so a free-spinning wheel cannot leap. */
  wheelCap: 240,
  /** How fast the scale closes on its target: about 63% of the way each this-many ms. */
  zoomEase: 75,
  /** How long a glide takes to lose about 63% of its speed. */
  glideEase: 280,
  /** A release slower than this does not glide. */
  glideFrom: 90,
  glideStop: 12,
  glideMost: 5200,
  /** A flight's length: a base, more per e-fold of scale, more per screen pixel crossed. */
  flyBase: 260,
  flyPerFold: 150,
  flyPerPixel: 0.14,
  flyMost: 950,
  /** How much of the frame may show past the world's edge, as a share of the frame. */
  edgeSlack: 0.18,
} as const;

type Motion =
  | { kind: 'zoom'; at: Pt; world: Pt; target: number }
  | { kind: 'glide'; vx: number; vy: number }
  | { kind: 'fly'; from: Cam; to: Cam; start: number | null; ms: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Keeps the scale in range and the world from sliding out of the frame. */
export function clampCam(cam: Cam, frame: Frame, limits: Limits): Cam {
  const scale = clamp(cam.scale, limits.minScale, limits.maxScale);
  const axis = (v: number, lo: number, hi: number, size: number) => {
    const half = (size / scale) * (0.5 - FEEL.edgeSlack);
    const a = lo + half,
      b = hi - half;
    return a > b ? (lo + hi) / 2 : clamp(v, a, b);
  };
  const [x0, y0, x1, y1] = limits.bounds;
  return { x: axis(cam.x, x0, x1, frame.w), y: axis(cam.y, y0, y1, frame.h), scale };
}

/** The scale factor one wheel event asks for. */
export function wheelFactor(ev: { deltaY: number; deltaMode: number; ctrlKey: boolean }): number {
  const unit = ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 300 : 1;
  const delta = clamp(ev.deltaY * unit, -FEEL.wheelCap, FEEL.wheelCap);
  return Math.exp(-delta * (ev.ctrlKey ? FEEL.pinch : FEEL.wheel));
}

/**
 * Where a flight is, `t` of the way along (0 to 1, already eased). The scale moves evenly in
 * ratio, and the centre moves so the whole flight reads as one zoom about a fixed screen point
 * rather than a pan with a zoom laid over it.
 */
export function flightAt(from: Cam, to: Cam, t: number): Cam {
  const scale = from.scale * (to.scale / from.scale) ** t;
  const same = Math.abs(Math.log(to.scale / from.scale)) < 0.01;
  const w = same ? t : (1 / scale - 1 / from.scale) / (1 / to.scale - 1 / from.scale);
  return { x: from.x + (to.x - from.x) * w, y: from.y + (to.y - from.y) * w, scale };
}

export function flightMs(from: Cam, to: Cam): number {
  const folds = Math.abs(Math.log(to.scale / from.scale));
  const pixels = Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.scale, to.scale);
  return Math.min(FEEL.flyMost, FEEL.flyBase + FEEL.flyPerFold * folds + FEEL.flyPerPixel * pixels);
}

export function createMapCamera(cam: Cam, frame: Frame, limits: Limits) {
  let motion: Motion | null = null;
  let last: number | null = null;

  const set = (next: Cam) => Object.assign(cam, clampCam(next, frame, limits));
  const toWorld = (p: Pt, c: Cam = cam): Pt => [
    (p[0] - frame.cx) / c.scale + c.x,
    (p[1] - frame.cy) / c.scale + c.y,
  ];
  /** The camera that shows `world` at screen point `at`, at `scale`. */
  const holding = (world: Pt, at: Pt, scale: number): Cam => ({
    x: world[0] - (at[0] - frame.cx) / scale,
    y: world[1] - (at[1] - frame.cy) / scale,
    scale,
  });
  const begin = (next: Motion | null) => {
    motion = next;
    last = null;
  };

  return {
    cam,
    toWorld,
    toScreen: (p: Pt): Pt => [
      (p[0] - cam.x) * cam.scale + frame.cx,
      (p[1] - cam.y) * cam.scale + frame.cy,
    ],
    get moving() {
      return motion !== null;
    },
    /** The motion under way, if any. */
    get motion(): Motion['kind'] | null {
      return motion?.kind ?? null;
    },
    /** Where the camera will rest once the motion under way has finished. */
    get target(): Cam {
      if (motion?.kind === 'fly') return motion.to;
      if (motion?.kind === 'zoom')
        return clampCam(holding(motion.world, motion.at, motion.target), frame, limits);
      return { ...cam };
    },
    /** The screen changed shape, or the world's limits did. */
    reframe(nextFrame: Frame, nextLimits: Limits) {
      Object.assign(frame, nextFrame);
      Object.assign(limits, nextLimits);
      if (motion?.kind === 'fly') motion.to = clampCam(motion.to, frame, limits);
      set(cam);
    },
    /** There at once, with no motion. */
    jump(to: Partial<Cam>) {
      begin(null);
      set({ ...cam, ...to });
    },
    /** A drag: `world` is the point that was grabbed, `at` where the pointer is now. */
    dragTo(world: Pt, at: Pt) {
      if (motion?.kind === 'zoom') {
        motion.world = world;
        motion.at = at;
      } else begin(null);
      set(holding(world, at, cam.scale));
    },
    /** The drag let go, moving at this many screen pixels a second. */
    release(vx: number, vy: number) {
      if (motion?.kind === 'zoom') return;
      const speed = Math.hypot(vx, vy);
      if (speed < FEEL.glideFrom) return begin(null);
      const k = Math.min(1, FEEL.glideMost / speed);
      begin({ kind: 'glide', vx: vx * k, vy: vy * k });
    },
    /** Eased zoom about a screen point. Calls made while it eases add up. */
    zoomAt(factor: number, at: Pt) {
      const from = motion?.kind === 'zoom' ? motion.target : cam.scale;
      const target = clamp(from * factor, limits.minScale, limits.maxScale);
      begin({ kind: 'zoom', at, world: toWorld(at), target });
    },
    /** Travel to a view. `ms` overrides the length worked out from the distance. */
    flyTo(to: Partial<Cam>, ms?: number) {
      const end = clampCam({ ...this.target, ...to }, frame, limits);
      begin({ kind: 'fly', from: { ...cam }, to: end, start: null, ms: ms ?? flightMs(cam, end) });
    },
    /** Finish the motion under way now. */
    settle() {
      const end = this.target;
      begin(null);
      set(end);
    },
    /** Advance to `now` (ms). True while there is more motion to come. */
    step(now: number): boolean {
      if (!motion) return false;
      const dt = last === null ? 16 : Math.min(64, now - last);
      last = now;
      if (motion.kind === 'fly') {
        motion.start ??= now - dt;
        const t = clamp((now - motion.start) / Math.max(1, motion.ms), 0, 1);
        // Short hops answer at once; long flights also ease away from where they began.
        set(flightAt(motion.from, motion.to, motion.ms > 480 ? easeInOut(t) : easeOut(t)));
        if (t >= 1) begin(null);
      } else if (motion.kind === 'zoom') {
        const gap = Math.log(motion.target / cam.scale);
        const done = Math.abs(gap) < 0.002;
        const scale = done ? motion.target : cam.scale * Math.exp(gap * (1 - Math.exp(-dt / FEEL.zoomEase)));
        set(holding(motion.world, motion.at, scale));
        if (done) begin(null);
      } else {
        const before = { ...cam };
        set({ ...cam, x: cam.x - (motion.vx * dt) / 1000 / cam.scale, y: cam.y - (motion.vy * dt) / 1000 / cam.scale });
        const fade = Math.exp(-dt / FEEL.glideEase);
        // An edge takes away the speed that ran into it.
        if (cam.x === before.x) motion.vx = 0;
        if (cam.y === before.y) motion.vy = 0;
        motion.vx *= fade;
        motion.vy *= fade;
        if (Math.hypot(motion.vx, motion.vy) < FEEL.glideStop) begin(null);
      }
      return motion !== null;
    },
  };
}
export type MapCamera = ReturnType<typeof createMapCamera>;

/** The speed a drag is moving at when it lets go, from its last few pointer samples. */
export function releaseSpeed(
  samples: readonly { t: number; x: number; y: number }[],
  now: number,
): Pt {
  const recent = samples.filter((s) => now - s.t <= 110);
  const first = recent[0],
    end = recent.at(-1);
  // A pointer that stopped before letting go was placing the map, not throwing it.
  if (!first || !end || now - end.t > 55 || end.t - first.t < 18) return [0, 0];
  const dt = (end.t - first.t) / 1000;
  return [(end.x - first.x) / dt, (end.y - first.y) / dt];
}
