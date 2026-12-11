// R5.10.13, the hybrid ground (plan.md): rolling ground, and the height that reads (terraces of stacked rock, buttes,
// stacks, boulders, the stones at their feet) put there by models set into it. Lays out the ground's steps and where
// each model stands, each from its own stream (content/realtimeHybrid.ts), and answers how high a placed model's
// surface stands at a point, from its top-down shape (content/realtimeFootprints.ts, made from the model by
// tools/prop-footprints.mjs), turned and scaled as the view draws it. ground.ts stamps that into the rules' heights,
// so a body stops at the rock as drawn and stands on its top, and breaks it as rock (each model a chunk of its own,
// its integrity its volume × its kind's toughness). No React, no network.
import { Rng, hashSeed } from '../rng.ts';
import { RT_FOOT, RT_FOOTPRINTS } from '../../content/realtimeFootprints.ts';
import { noise, planOf, type RtFloorPlan } from './plan.ts';
import {
  RT_PROP_TOUGH,
  type RtHybrid,
  type RtRange,
  type RtRoll,
  type RtWalls,
} from '../../content/realtimeHybrid.ts';

/** A model placed on the hybrid ground. */
export interface RtProp {
  layer: string;
  name: string;
  /**
   * Its pivot on the map (metres), the height its own zero stands at, its turn (the view's yaw), its scale up (`s`), and
   * across and deep (`sx`, `sz`: each its own, so no two of a model look alike; `sx` below 0 is it mirrored).
   */
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  sx: number;
  sz: number;
  /** How far it reaches from its pivot (metres), and its top over the map's zero. */
  r: number;
  top: number;
  /** How tough its rock is (RT_PROP_TOUGH), and whether it never breaks. */
  tough: number;
  solid: boolean;
  /** Drawn only (the backdrop past the map's edge): not stamped into the rules' rock, so it has no chunk. */
  scenery?: boolean;
  /** Its chunk in the rules' rock (set by ground.ts as it stamps it). */
  chunk?: number;
}

/** A footprint unpacked: its bounds and the highest its surface stands in each cell (NaN where nothing does). */
interface Foot {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  top: Float32Array;
}
const feet = new Map<string, Foot | null>();
/** A model's footprint, or null if it has none (run tools/prop-footprints.mjs). */
export function footOf(name: string): Foot | null {
  let f = feet.get(name);
  if (f !== undefined) return f;
  const fp = RT_FOOTPRINTS[name];
  if (!fp) f = null;
  else {
    const bytes = atob(fp.top);
    const top = new Float32Array(RT_FOOT * RT_FOOT);
    for (let k = 0; k < top.length; k++) {
      const q = bytes.charCodeAt(k);
      top[k] = q === 0 ? NaN : fp.y0 + ((q - 1) / 254) * (fp.y1 - fp.y0);
    }
    f = { x0: fp.x0, x1: fp.x1, z0: fp.z0, z1: fp.z1, y0: fp.y0, y1: fp.y1, top };
  }
  feet.set(name, f);
  return f;
}

/** How tough a model's rock is, by its name (RT_PROP_TOUGH; 1 if none matches). */
export const toughOf = (name: string) => RT_PROP_TOUGH.find(([p]) => name.startsWith(p))?.[1] ?? 1;

/** How high a placed model's surface stands at (x, y) on the map, or NaN off it. */
export function propHeight(p: RtProp, x: number, y: number): number {
  const f = footOf(p.name);
  if (!f) return NaN;
  const dx = x - p.x;
  const dy = y - p.y;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  // (the view turns a model's (x, z) to (x c + z s, z c − x s): undone here)
  const lx = (dx * c - dy * s) / p.sx;
  const lz = (dx * s + dy * c) / p.sz;
  const i = Math.floor(((lx - f.x0) / (f.x1 - f.x0)) * RT_FOOT);
  const j = Math.floor(((lz - f.z0) / (f.z1 - f.z0)) * RT_FOOT);
  if (i < 0 || j < 0 || i >= RT_FOOT || j >= RT_FOOT) return NaN;
  return p.z + f.top[j * RT_FOOT + i]! * p.s;
}

/**
 * A placed model's own volume (cubic metres), from its footprint: how much rock it is, wherever it stands (Jan: "Each
 * one will have its own hp based on size and type"), so one half sunk into a step is no weaker for it.
 */
export function propVolume(p: RtProp): number {
  const f = footOf(p.name);
  if (!f) return 0;
  const cell = ((f.x1 - f.x0) / RT_FOOT) * ((f.z1 - f.z0) / RT_FOOT);
  // (the footprint's own sum, once a model kind)
  let v = footVolume.get(f);
  if (v === undefined) {
    v = 0;
    for (const t of f.top) if (!Number.isNaN(t)) v += t - f.y0;
    footVolume.set(f, v);
  }
  return v * cell * Math.abs(p.sx) * p.s * p.sz;
}
const footVolume = new WeakMap<Foot, number>();

/**
 * Whether (x, y) lies in a placed model's square: a quick no before propHeight, which is NaN outside it anyway (its
 * footprint's every corner lies within its r of its pivot).
 */
const reaches = (p: RtProp, x: number, y: number) =>
  Math.abs(x - p.x) <= p.r + 1e-6 && Math.abs(y - p.y) <= p.r + 1e-6;

/** The square a placed model covers on the map (x0, y0, x1, y1). */
export const propBox = (p: RtProp): [number, number, number, number] => [
  p.x - p.r,
  p.y - p.r,
  p.x + p.r,
  p.y + p.r,
];

/** The rolling ground's height at a point (metres, 0 at its lowest), held near level round the starts. */
export function rollOf(roll: RtRoll, seed: number, starts: readonly (readonly [number, number])[]) {
  const salt = hashSeed(`realtime/hybrid/roll/${seed >>> 0}`) | 0;
  const raw = (x: number, y: number) =>
    roll.high *
    ((1 - roll.fine) * noise(salt, x / roll.size, y / roll.size) +
      roll.fine * noise(salt ^ 0x5bd1e995, x / roll.fineSize, y / roll.fineSize));
  return levelStarts(raw, starts, roll.flatStarts);
}

/** A height held at each start's own within `flat` metres of it, easing back to its own over the next `flat`. */
function levelStarts(
  raw: (x: number, y: number) => number,
  starts: readonly (readonly [number, number])[],
  flat: number,
) {
  const settle = settler(raw, starts, flat);
  return (x: number, y: number) => settle(x, y, raw(x, y));
}

/** levelStarts' hold, given the height `h` raw has at (x, y). */
function settler(
  raw: (x: number, y: number) => number,
  starts: readonly (readonly [number, number])[],
  flat: number,
) {
  const at = starts.map(([x, y]) => raw(x, y));
  // (a point surely past 2 flat of a start, by its squared distance and a margin no rounding reaches, is let be)
  const far = 4 * flat * flat * (1 + 1e-9);
  return (x: number, y: number, h: number) => {
    for (let i = 0; i < starts.length; i++) {
      const dx = x - starts[i]![0];
      const dy = y - starts[i]![1];
      if (dx * dx + dy * dy > far) continue;
      const d = Math.hypot(dx, dy) / flat;
      if (d < 2) {
        const t = d <= 1 ? 1 : 1 - (d - 1) * (d - 1) * (3 - 2 * (d - 1));
        h += (at[i]! - h) * t;
      }
    }
    return h;
  };
}

const roll = (rng: Rng, r: RtRange) => r[0] + (r[1] - r[0]) * rng.next();

/** One step of a terrace: which side of the floor, its height, where its line runs, and where its ramps are. */
export interface RtStep {
  /** −1 north (−y), 1 south (+y); its place counting out from the floor (0 the floor's own edge). */
  side: number;
  k: number;
  high: number;
  /** It goes down away from the floor (RtWalls.southDown): its face looks out, away from the floor. */
  down: boolean;
  /** How far from the map's middle line its face stands at x (metres, always more than the step before). */
  at: (x: number) => number;
  /** The middles (x) of its ramps. */
  ramps: number[];
}

/** The terraces' steps, each side's from its own stream. */
export function stepsOf(w: RtWalls, seed: number, half: number): RtStep[] {
  const out: RtStep[] = [];
  for (const side of [-1, 1]) {
    const rng = new Rng(hashSeed(`realtime/hybrid/${seed >>> 0}/steps/${side}`));
    let prev: (x: number) => number = () => 0;
    const count = side < 0 ? w.north : w.south;
    for (let k = 0; k < count; k++) {
      const depth = k === 0 ? w.floor * half : roll(rng, w.depth);
      const swells = w.wobble.map(([a, l]) => [a, l, rng.next() * Math.PI * 2] as const);
      const before = prev;
      // (the last x asked kept: each step outside counts out from this one, so the ground's every point asks it again)
      let lastX = NaN;
      let lastAt = 0;
      const at = (x: number) => {
        if (x === lastX) return lastAt;
        let swell = 0;
        for (const [a, l, ph] of swells) swell = swell + a * Math.sin((x / l) * Math.PI * 2 + ph);
        lastX = x;
        return (lastAt = before(x) + Math.max(3, depth + swell));
      };
      const ramps: number[] = [];
      const r = w.ramp;
      if (r)
        for (
          let x = -half * 1.2 + r.every * (0.3 + rng.next() * 0.6);
          x < half * 1.2;
          x += r.every * (0.75 + rng.next() * 0.5)
        )
          ramps.push(x);
      out.push({ side, k, high: roll(rng, w.step), down: side > 0 && !!w.southDown, at, ramps });
      prev = at;
    }
  }
  return out;
}

/** Where along a step a ramp is: 0 none, 1 in the ramp, between at its edges. */
const rampAt = (s: RtStep, w: RtWalls, x: number) => {
  // (the ramps run in order along x: only those within reach of x can count, found by halving)
  const r = s.ramps;
  if (!r.length) return 0;
  const reach = w.ramp!.wide / 2 + 1.5 + 1e-6;
  let lo = 0;
  let hi = r.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (r[m]! < x - reach) lo = m + 1;
    else hi = m;
  }
  let most = 0;
  for (let i = lo; i < r.length && r[i]! <= x + reach; i++) {
    const d = Math.abs(x - r[i]!) - w.ramp!.wide / 2;
    most = Math.max(most, d <= 0 ? 1 : d < 1.5 ? 1 - d / 1.5 : 0);
  }
  return most;
};

/** A bucket's key as a number (text keys cost the layout seconds at Nascent Soul's tens of thousands of models). */
const bucketKey = (bx: number, by: number) => (bx + 32768) * 65536 + (by + 32768);

/**
 * Models by the bucket their middle stands in, to ask what stands near a point without asking every model laid (the
 * layout asked each new one against all before it: minutes at Core Formation's thousands). Each is kept once; the
 * small in 16 m buckets, the big (a giant reaches a hundred metres) in 128 m ones, so a small one's question doesn't
 * reach as far as the biggest's reach.
 */
class Near<T extends { x: number; y: number; r: number } = RtProp> {
  private readonly tiers = [
    { B: 16, upTo: 16, most: 0, at: new Map<number, T[]>() },
    { B: 128, upTo: Infinity, most: 0, at: new Map<number, T[]>() },
  ];
  add(p: T) {
    const t = this.tiers.find((t) => p.r <= t.upTo)!;
    t.most = Math.max(t.most, p.r);
    const k = bucketKey(Math.floor(p.x / t.B), Math.floor(p.y / t.B));
    const list = t.at.get(k);
    if (list) list.push(p);
    else t.at.set(k, [p]);
  }
  /**
   * Whether any model passes `test`, of those whose reach comes within `reach` of (x, y): `test` must fail for every
   * model farther (its middle more than its own r and `reach` away), so the answer is as asking them all.
   */
  some(x: number, y: number, reach: number, test: (o: T) => boolean): boolean {
    for (const t of this.tiers) {
      if (!t.at.size) continue;
      // (as far as the biggest of the tier reaches, and a metre spare, so no rounding at a bucket's edge leaves one out)
      const q = Math.max(0, reach) + t.most + 1;
      const B = t.B;
      for (let by = Math.floor((y - q) / B); by <= Math.floor((y + q) / B); by++)
        for (let bx = Math.floor((x - q) / B); bx <= Math.floor((x + q) / B); bx++) {
          const list = t.at.get(bucketKey(bx, by));
          if (list) for (const o of list) if (test(o)) return true;
        }
    }
    return false;
  }
}

/** The ground under everything: the rolling ground, and the terraces' steps on it. */
export function groundOf(
  h: RtHybrid,
  seed: number,
  half: number,
  starts: readonly (readonly [number, number])[],
) {
  const rolling = rollOf(h.roll, seed, starts);
  // (a planned ground: the steps by distance from the floor its layout lays, RtPlan)
  if (h.plan) {
    const plan = planOf(h.plan, seed, half, starts);
    const carved = (x: number, y: number) => rolling(x, y) + plan.rise(x, y);
    const at = levelStarts(carved, starts, h.roll.flatStarts);
    const row = (xs: readonly number[], y: number, out: Float64Array) => {
      for (let j = 0; j < xs.length; j++) out[j] = at(xs[j]!, y);
      return out;
    };
    return { at, row, steps: [] as RtStep[], plan };
  }
  const w = h.walls;
  const steps = w ? stepsOf(w, seed, half) : [];
  // (steps going down: the whole ground stands their heights higher, so their bottom is at zero, never under it)
  const lift = steps.reduce((a, s) => a + (s.down ? s.high : 0), 0);
  const n = steps.length;
  /** The ground at (x, y), each step's line and ramp there given (in `lines` and `ramps` from `o`, a step each). */
  const onSteps = (x: number, y: number, lines: Float64Array, ramps: Float64Array, o: number) => {
    let v = rolling(x, y) + lift;
    const side = y < 0 ? -1 : 1;
    const d = Math.abs(y);
    for (let i = 0; i < n; i++) {
      const s = steps[i]!;
      if (s.side !== side) continue;
      const line = lines[o + i]!;
      // (the step climbs over `climb` metres behind its line, inside the rock that stands in front of it)
      const hard = Math.min(1, Math.max(0, (d - line) / w!.climb));
      const ramp = ramps[o + i]!;
      const run = w!.ramp?.run ?? 1;
      const soft = ramp > 0 ? Math.min(1, Math.max(0, (d - (line - run / 2)) / run)) : 0;
      v += (s.down ? -s.high : s.high) * (hard * (1 - ramp) + soft * ramp);
    }
    return v;
  };
  const lines1 = new Float64Array(n);
  const ramps1 = new Float64Array(n);
  const stepped = (x: number, y: number) => {
    const side = y < 0 ? -1 : 1;
    for (let i = 0; i < n; i++)
      if (steps[i]!.side === side) {
        lines1[i] = steps[i]!.at(x);
        ramps1[i] = rampAt(steps[i]!, w!, x);
      }
    return onSteps(x, y, lines1, ramps1, 0);
  };
  // (R5.10.16: the starts held level on the steps too, as the rolling ground holds them: on a small arena's narrow
  // floor a step's climb or a ramp's run reaches them; where the steps stand clear of them this changes nothing)
  const settle = settler(stepped, starts, h.roll.flatStarts);
  /**
   * The ground along a row: at each of `xs` at y, into `out`. As `at` asks each, but the steps' lines and ramps along
   * the xs found once for every row asked along them (the cover's walk asks millions of points, row after row).
   */
  let along: { xs: readonly number[]; lines: Float64Array; ramps: Float64Array } | null = null;
  const row = (xs: readonly number[], y: number, out: Float64Array) => {
    if (along?.xs !== xs) {
      const lines = new Float64Array(xs.length * n);
      const ramps = new Float64Array(xs.length * n);
      xs.forEach((x, j) => {
        for (let i = 0; i < n; i++) {
          lines[j * n + i] = steps[i]!.at(x);
          ramps[j * n + i] = rampAt(steps[i]!, w!, x);
        }
      });
      along = { xs, lines, ramps };
    }
    for (let j = 0; j < xs.length; j++) {
      const x = xs[j]!;
      out[j] = settle(x, y, onSteps(x, y, along.lines, along.ramps, j * n));
    }
    return out;
  };
  return {
    at: (x: number, y: number) => settle(x, y, stepped(x, y)),
    row,
    steps,
    plan: undefined as RtFloorPlan | undefined,
  };
}

/** Where every model of a ground's hybrid stands: the terraces' rows first, then its layers (biggest first). */
export function layoutHybrid(
  h: RtHybrid,
  seed: number,
  half: number,
  starts: readonly (readonly [number, number])[],
  ground: ReturnType<typeof groundOf>,
): RtProp[] {
  const out: RtProp[] = [];
  const laid = new Near();
  /** Lays a model: kept, and (unless it is the backdrop's) known to what is laid after it. */
  const keep = (p: RtProp) => {
    out.push(p);
    if (!p.scenery) laid.add(p);
  };
  const reachOf = (name: string, sx: number, sz: number) => {
    const f = footOf(name);
    // (to its farthest corner: turned, a corner reaches past its sides)
    return f
      ? Math.hypot(
          Math.abs(sx) * Math.max(Math.abs(f.x0), Math.abs(f.x1)),
          sz * Math.max(Math.abs(f.z0), Math.abs(f.z1)),
        )
      : 0;
  };
  /**
   * A model of height `high` with its foot at `base`, centred at (x, y), if it has a footprint: `wide` and `deep` are
   * how much wider and deeper than its own shape at that height (1 its own), `mirror` flips it across.
   */
  const makeAt = (
    layer: string,
    name: string,
    x: number,
    y: number,
    base: number,
    high: number,
    yaw: number,
    solid = false,
    wide = 1,
    deep = 1,
    mirror = false,
  ): RtProp | null => {
    const f = footOf(name);
    if (!f) return null;
    const s = high / Math.max(0.01, f.y1 - f.y0);
    const sx = s * wide * (mirror ? -1 : 1);
    const sz = s * deep;
    // (the footprint's middle on (x, y): a model's pivot needn't be its middle)
    const mx = ((f.x0 + f.x1) / 2) * sx;
    const mz = ((f.z0 + f.z1) / 2) * sz;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const px = x - (mx * c + mz * sn);
    const py = y - (mz * c - mx * sn);
    const z = base - f.y0 * s;
    return {
      layer,
      name,
      x: px,
      y: py,
      z,
      yaw,
      s,
      sx,
      sz,
      r: reachOf(name, sx, sz),
      top: z + f.y1 * s,
      tough: toughOf(name),
      solid,
    };
  };
  /** Rolls a model's own stretch (from `range`, each way) and whether it is mirrored. */
  const variant = (rng: Rng, range: RtRange = [1, 1]) =>
    [roll(rng, range), roll(rng, range), rng.next() < 0.5] as const;
  /** The same, its foot sunk `sink` of its height into the ground there. */
  const make = (
    layer: string,
    name: string,
    x: number,
    y: number,
    high: number,
    sink: number,
    yaw: number,
    solid = false,
    v: readonly [number, number, boolean] = [1, 1, false],
  ) => makeAt(layer, name, x, y, ground.at(x, y) - sink * high, high, yaw, solid, v[0], v[1], v[2]);
  const clearOfStarts = (x: number, y: number, r: number, clear: number) =>
    starts.every(([sx, sy]) => Math.hypot(x - sx, y - sy) - r > clear);

  // the terraces: along each step's line, rocks overlapping, stacked in rows to its height, each row set back
  const w = h.walls;
  if (w) {
    const R = w.rows;
    for (const s of ground.steps) {
      const rng = new Rng(hashSeed(`realtime/hybrid/${seed >>> 0}/rows/${s.side}/${s.k}`));
      const pick = (list: readonly string[]) =>
        list[Math.min(list.length - 1, Math.floor(rng.next() * list.length))]!;
      // (each step its own character, so no two read alike: Danxia's bedded walls, blocky buttresses, a spired crown)
      const style = w.styles.length ? w.styles[Math.floor(rng.next() * w.styles.length)]! : null;
      const pieces = style?.pieces ?? R.pieces;
      const tops = style?.top ?? R.top;
      const rows = Math.max(1, Math.ceil(s.high / R.high));
      const rowH = s.high / rows;
      for (let x = -half * 1.15; x < half * 1.15;) {
        const ramp = rampAt(s, w, x);
        // (the way the step faces: its line's slope, turned toward the floor; a step going down faces out, its face
        // where the ground has finished falling)
        const e = 0.5;
        const slope = (s.at(x + e) - s.at(x - e)) / (2 * e);
        const l = Math.hypot(1, slope);
        const face = s.down ? -1 : 1;
        const nx = (face * slope) / l;
        const ny = (-face * s.side) / l;
        const lx = x;
        const ly = s.side * (s.at(x) + (s.down ? w.climb : 0));
        const lower = ground.at(lx + nx * 1.5, ly + ny * 1.5);
        let width = 3;
        for (let r = 0; r < rows; r++) {
          const last = r === rows - 1;
          const name = pick(last ? tops : pieces);
          // (a crown rock now and then rises well past the lip, a spire: Danxia's and Zhangjiajie's crenellated tops)
          const spire =
            last && style?.spire && rng.next() < style.spire.odds ? roll(rng, style.spire.rise) : 0;
          const high = rowH * (r === 0 ? 1.35 : 1.25) + (last ? roll(rng, R.rise) : 0) + spire;
          const yaw = Math.atan2(nx, ny) + (rng.next() * 2 - 1) * R.turn;
          const jog = (rng.next() - 0.5) * 0.4;
          const [wide, deep, mirror] = variant(rng, spire ? style!.spire!.wide : R.stretch);
          const probe = makeAt('walls', name, 0, 0, 0, high, yaw, false, wide, deep, mirror);
          if (!probe) continue;
          const into = probe.r * R.back - R.ahead + r * R.setback;
          const px = lx - nx * into + ny * jog * probe.r;
          const py = ly - ny * into - nx * jog * probe.r;
          const base = lower + r * rowH - R.sink * high;
          if (ramp > 0.5 || !clearOfStarts(px, py, probe.r, 4)) continue;
          const p = makeAt('walls', name, px, py, base, high, yaw, false, wide, deep, mirror);
          if (!p) continue;
          keep(p);
          if (r === 0) width = 2 * p.r * 0.75;
        }
        x += Math.max(1.5, width * roll(rng, R.spacing));
      }
    }
  }

  // a planned ground's walls (RtPlan): along each step's line, where a point's distance from the floor is the step's
  // face, rocks stacked in rows to the step's height there as the terraces' are, each facing the floor, walked along
  // the line a share of their width apart, never the same piece beside itself (Bad North's rule); a ramp's stretch
  // left open
  const P = ground.plan;
  const plan = h.plan;
  if (P && plan) {
    const R = plan.rows;
    const lim = half * 1.05;
    const pts: [number, number, number][] = [];
    const last = P.faces[P.faces.length - 1]!;
    for (let y = -lim; y < lim; y += 1)
      for (let x = -lim; x < lim; x += 1) {
        const d = P.d(x, y);
        if (d > -1 && d < last + 1) pts.push([x, y, d]);
      }
    P.faces.forEach((face, k) => {
      const rng = new Rng(hashSeed(`realtime/hybrid/${seed >>> 0}/plan/rows/${k}`));
      const pick = (list: readonly string[]) =>
        list[Math.min(list.length - 1, Math.floor(rng.next() * list.length))]!;
      const own = plan.styles.length
        ? plan.styles[Math.floor(rng.next() * plan.styles.length)]!
        : null;
      const line = pts.filter(([, , d]) => Math.abs(d - face) < 0.5);
      // (its points chained into runs along the line, each walked from a seeded start: the next rock a share of this
      // one's width on, as the terraces' rows walk theirs)
      const used = new Uint8Array(line.length);
      const walk: { x: number; y: number; along: number }[] = [];
      // (the line's points by 2.6 m bucket, in their own order: the nearest unused point within 2.5 m is in a point's
      // own bucket or one beside it, where asking every point of the line each step was the square of ten thousand)
      const BK = 2.6;
      const buckets = new Map<number, number[]>();
      line.forEach(([x, y], i) => {
        const key = bucketKey(Math.floor(x / BK), Math.floor(y / BK));
        const list = buckets.get(key);
        if (list) list.push(i);
        else buckets.set(key, [i]);
      });
      const order = line.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      for (const s of order) {
        if (used[s]) continue;
        let c = s;
        let along = 0;
        used[c] = 1;
        walk.push({ x: line[c]![0], y: line[c]![1], along: 0 });
        for (;;) {
          let best = -1;
          let bd = 2.5;
          const cx = Math.floor(line[c]![0] / BK);
          const cy = Math.floor(line[c]![1] / BK);
          for (let by = cy - 1; by <= cy + 1; by++)
            for (let bx = cx - 1; bx <= cx + 1; bx++) {
              const list = buckets.get(bucketKey(bx, by));
              if (!list) continue;
              for (const i of list) {
                if (used[i]) continue;
                const dd = Math.hypot(line[i]![0] - line[c]![0], line[i]![1] - line[c]![1]);
                // (the nearest, and of two as near the earlier in the line, as walking the whole line found)
                if (dd < bd || (dd === bd && i < best)) {
                  bd = dd;
                  best = i;
                }
              }
            }
          if (best < 0) break;
          used[best] = 1;
          along += bd;
          c = best;
          walk.push({ x: line[c]![0], y: line[c]![1], along });
        }
      }
      const front: { x: number; y: number; w: number; names: string[] }[] = [];
      let next = 0;
      for (const { x, y, along } of walk) {
        // (a new run starts at 0)
        if (along === 0) next = 0;
        if (along < next) continue;
        next = along + 3;
        const at = P.wall(x, y);
        if (at.ramp > 0.5) continue;
        const high = P.highAt(k, x, y);
        // (the way the face looks: down the floor's distance, toward it)
        const e = 0.5;
        const gx = (P.d(x + e, y) - P.d(x - e, y)) / (2 * e);
        const gy = (P.d(x, y + e) - P.d(x, y - e)) / (2 * e);
        const gl = Math.hypot(gx, gy) || 1;
        const nx = -gx / gl;
        const ny = -gy / gl;
        const style = plan.styles.find((s) => s.name === at.kind.style) ?? own;
        const rows = Math.max(1, Math.ceil(high / R.high));
        const rowH = high / rows;
        const lower = ground.at(x + nx * 1.5, y + ny * 1.5);
        const names: string[] = [];
        const beside = front.filter((q) => Math.hypot(q.x - x, q.y - y) < 14);
        let w0 = 0;
        for (let r = 0; r < rows; r++) {
          const top = r === rows - 1;
          const list = top ? (style?.top ?? R.top) : (style?.pieces ?? R.pieces);
          let name = pick(list);
          for (let t = 0; t < 3 && beside.some((q) => q.names[r] === name); t++) name = pick(list);
          const spire =
            top && style?.spire && rng.next() < style.spire.odds ? roll(rng, style.spire.rise) : 0;
          const tall = rowH * (r === 0 ? 1.35 : 1.25) + (top ? roll(rng, R.rise) : 0) + spire;
          const yaw = Math.atan2(nx, ny) + (rng.next() * 2 - 1) * R.turn;
          const jog = (rng.next() - 0.5) * 0.4;
          const [wide, deep, mirror] = variant(rng, spire ? style!.spire!.wide : R.stretch);
          const probe = makeAt('walls', name, 0, 0, 0, tall, yaw, false, wide, deep, mirror);
          if (!probe) continue;
          if (r === 0) {
            w0 = 2 * probe.r * 0.75;
            const apart = roll(rng, R.spacing);
            // (where two runs meet, not one on another)
            if (front.some((q) => Math.hypot(q.x - x, q.y - y) < Math.min(q.w, w0) * apart * 0.6))
              break;
            next = along + Math.max(1.5, w0 * apart);
          }
          const into = probe.r * R.back - R.ahead + r * R.setback;
          const px = x - nx * into + ny * jog * probe.r;
          const py = y - ny * into - nx * jog * probe.r;
          if (!clearOfStarts(px, py, probe.r, 4)) {
            if (r === 0) break;
            continue;
          }
          const p = makeAt(
            'walls',
            name,
            px,
            py,
            lower + r * rowH - R.sink * tall,
            tall,
            yaw,
            false,
            wide,
            deep,
            mirror,
          );
          if (!p) continue;
          keep(p);
          names[r] = name;
        }
        if (names.length) front.push({ x, y, w: w0, names });
      }
    });
  }

  for (const L of h.layers) {
    if (!L.pieces.length) continue;
    const rng = new Rng(hashSeed(`realtime/hybrid/${seed >>> 0}/${L.id}`));
    const pick = (list: readonly string[]) =>
      list[Math.min(list.length - 1, Math.floor(rng.next() * list.length))]!;
    // its band: the square ring between `from` and `to` of the half width (or its box), as many as its area holds; on a
    // planned ground, where it stands against the floor (`near`, `sections`) in its box or the map
    const zone =
      P && L.near
        ? (x: number, y: number) => {
            const d = P.d(x, y);
            return (
              d >= L.near![0] &&
              d <= L.near![1] &&
              (!L.sections || L.sections.includes(P.kind(x, y).name))
            );
          }
        : null;
    const outer = zone ? half : L.to * half;
    const inner = zone ? 0 : L.from * half;
    const box = L.area?.map((v) => v * half);
    let spread = box
      ? (box[1]! - box[0]!) * (box[3]! - box[2]!)
      : 4 * (outer * outer - inner * inner);
    if (zone) {
      // (its zone's area, counted on a 2 m grid)
      const [x0, x1, y0, y1] = box ?? [-half, half, -half, half];
      let n = 0;
      // (the same points as ever, a row's xs stepped as they were; but a run of them 30 m long that the plan can
      // rule wholly in or out of the band is counted without asking each: the backdrop's box alone is over a
      // million points at Core Formation, nearly all far from the floor's edge)
      const xs: number[] = [];
      for (let x = x0! + 1; x < x1!; x += 2) xs.push(x);
      const RUN = 16;
      const [lo, hi] = L.near!;
      for (let y = y0! + 1; y < y1!; y += 2)
        for (let i = 0; i < xs.length; i += RUN) {
          const j = Math.min(xs.length, i + RUN) - 1;
          const r = (xs[j]! - xs[i]!) / 2 + 0.01;
          const e = P!.edge((xs[i]! + xs[j]!) / 2, y);
          const least = e - r + P!.sway[0];
          const most = e + r + P!.sway[1];
          if (most < lo || least > hi) continue;
          if (!L.sections && least >= lo && most <= hi) n += j - i + 1;
          else for (let q = i; q <= j; q++) if (zone(xs[q]!, y)) n++;
        }
      spread = n * 4;
    }
    const want = L.count ? Math.round(roll(rng, L.count)) : Math.round(spread / L.per);
    const spot = (): [number, number] | null => {
      if (box) {
        const x = box[0]! + rng.next() * (box[1]! - box[0]!);
        const y = box[2]! + rng.next() * (box[3]! - box[2]!);
        return !zone || zone(x, y) ? [x, y] : null;
      }
      const x = (rng.next() * 2 - 1) * outer;
      const y = (rng.next() * 2 - 1) * outer;
      if (zone) return zone(x, y) ? [x, y] : null;
      return Math.max(Math.abs(x), Math.abs(y)) < inner ? null : [x, y];
    };
    // (a zone is a thin place: a spot is looked for that many times more)
    const tries = zone ? 40 : 1;
    const own = new Near();
    /** One of the layer's models at (x, y), `high` tall, if it fits; its heap round its foot. */
    const place = (x: number, y: number, high: number): RtProp | null => {
      const yaw = rng.next() * Math.PI * 2;
      const name = pick(L.pieces);
      const v = variant(rng, L.stretch);
      const made = make(L.id, name, x, y, high, L.sink, yaw, !!L.solid, v);
      if (!made) return null;
      let p: RtProp = made;
      if (L.scenery) {
        // (wholly past the map's edge: drawn rock a body could walk into but not meet would be a lie)
        if (Math.abs(x) - p.r < half && Math.abs(y) - p.r < half) return null;
        if (own.some(x, y, p.r + L.gap, (o) => Math.hypot(o.x - x, o.y - y) - o.r - p.r < L.gap))
          return null;
        p.scenery = true;
        own.add(p);
        keep(p);
        return p;
      }
      if (!clearOfStarts(x, y, p.r, L.clear)) return null;
      if (own.some(x, y, p.r + L.gap, (o) => Math.hypot(o.x - x, o.y - y) - o.r - p.r < L.gap))
        return null;
      if (
        !L.over &&
        laid.some(
          x,
          y,
          p.r * 0.5,
          (o) => !o.scenery && o.layer !== L.id && Math.hypot(o.x - x, o.y - y) < o.r + p.r * 0.5,
        )
      )
        return null;
      // (off a step's edge: what stands on a ledge stands on one ledge, not over the drop; the rim stands where it will)
      if (!L.solid && !L.over) {
        const under = [0, 1, 2, 3].map((a) =>
          ground.at(x + Math.cos(a * 1.571) * p.r * 0.6, y + Math.sin(a * 1.571) * p.r * 0.6),
        );
        if (Math.max(...under) - Math.min(...under) > 1.5) return null;
      } else if (!L.solid && P) {
        // (on a planned ground, one standing over the rows stands from the lowest ground under it, against the cliff it
        // stands at, never hung over the drop)
        const low = Math.min(
          ground.at(x, y),
          ...[0, 1, 2, 3].map((a) =>
            ground.at(x + Math.cos(a * 1.571) * p.r * 0.6, y + Math.sin(a * 1.571) * p.r * 0.6),
          ),
        );
        p = makeAt(L.id, name, x, y, low - L.sink * high, high, yaw, false, v[0], v[1], v[2]) ?? p;
      }
      own.add(p);
      keep(p);
      // the small ones at its foot
      if (!L.heap) return p;
      const many = Math.round(L.heap.count[0] + (L.heap.count[1] - L.heap.count[0]) * rng.next());
      for (let m = 0; m < many; m++) {
        const k = L.heap.scale[0] + (L.heap.scale[1] - L.heap.scale[0]) * rng.next();
        const ang = rng.next() * Math.PI * 2;
        const dist = p.r * 0.75 + rng.next() * L.heap.spread;
        const hx = x + Math.cos(ang) * dist;
        const hy = y + Math.sin(ang) * dist;
        const q = make(
          L.id,
          pick(L.heap.pieces ?? L.pieces),
          hx,
          hy,
          high * k,
          L.sink,
          rng.next() * Math.PI * 2,
          false,
          variant(rng, [0.8, 1.3]),
        );
        if (q && clearOfStarts(hx, hy, q.r, L.clear / 2)) keep(q);
      }
      return p;
    };
    // (on a planned ground, its landmarks where the layout puts them, as many as it rolls)
    if (L.marks && P) {
      const spots = [...P.marks];
      for (let i = spots.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [spots[i], spots[j]] = [spots[j]!, spots[i]!];
      }
      for (const [x, y] of spots.slice(0, want)) place(x, y, roll(rng, L.high));
      continue;
    }
    const C = L.cluster;
    if (!C) {
      for (let n = 0, got = 0; n < want * tries && got < want; n++) {
        const at = spot();
        if (!at) continue;
        got++;
        place(at[0], at[1], roll(rng, L.high));
      }
      continue;
    }
    // grouped: each group's middle clear of the others', its tallest standing there (a group whose peak can't stand
    // isn't one), its lesser round it
    const middles = new Near<{ x: number; y: number; r: number }>();
    let groups = 0;
    for (let n = 0; n < want * 8 * tries && groups < want; n++) {
      const at = spot();
      if (
        !at ||
        middles.some(at[0], at[1], C.apart, (m) => Math.hypot(m.x - at[0], m.y - at[1]) < C.apart)
      )
        continue;
      const peak = L.high[0] + (L.high[1] - L.high[0]) * (0.75 + 0.25 * rng.next());
      if (!place(at[0], at[1], peak)) continue;
      middles.add({ x: at[0], y: at[1], r: 0 });
      groups++;
      const size = Math.round(roll(rng, C.size)) - 1;
      let made = 0;
      for (let m = 0; m < size * 3 && made < size; m++) {
        const ang = rng.next() * Math.PI * 2;
        const dist = C.radius * Math.sqrt(rng.next());
        const high = Math.max(
          L.high[0] * 0.6,
          peak * (C.under ?? 0.7) * (0.45 + 0.55 * rng.next()),
        );
        if (place(at[0] + Math.cos(ang) * dist, at[1] + Math.sin(ang) * dist, high)) made++;
      }
    }
  }

  // rock on ground too steep to walk that nothing covers (a ramp's sides, a gap in a row): so what can't be walked
  // up reads as rock
  const cover = w?.cover ?? plan?.cover;
  if (cover) coverSteep(cover, seed, half, ground, out, makeAt, clearOfStarts);
  return dropBuried(h.rake ? rake(out, h.rake, ground, half) : out);
}

/**
 * Metres of the arena's ground a model hides behind it (north, the way the camera looks), the most down any of three
 * lines across it: a sight line at the camera's tilt grazing its surface, marched north, over ground lower than it.
 */
function hidden(p: RtProp, t: number, ground: { at: (x: number, y: number) => number }, R: number) {
  const step = 0.5;
  // (a sight line falls 1 / tan(tilt) metres for every metre north)
  const fall = step / Math.max(0.05, Math.tan((t * Math.PI) / 180));
  const [x0, y0, x1, y1] = propBox(p);
  let most = 0;
  for (const x of [x0 * 0.75 + x1 * 0.25, (x0 + x1) / 2, x0 * 0.25 + x1 * 0.75]) {
    let line = -Infinity;
    let n = 0;
    for (let y = y1; y > y0 - 200; y -= step) {
      line -= fall;
      const s = propHeight(p, x, y);
      const g = ground.at(x, y);
      if (s > g) {
        line = Math.max(line, s);
        continue;
      }
      if (line <= g) {
        if (y < y0) break;
        continue;
      }
      if (Math.hypot(x, y) < R) n += step;
    }
    most = Math.max(most, n);
  }
  return most;
}

/** RtRake: each model hiding too much of the ground behind it scaled down till it doesn't, or left out. */
function rake(
  props: RtProp[],
  k: { tilt: number; hide: number; least: number },
  ground: { at: (x: number, y: number) => number },
  half: number,
): RtProp[] {
  const R = half / 1.15;
  const out: RtProp[] = [];
  for (const p of props) {
    if (p.scenery || hidden(p, k.tilt, ground, R) <= k.hide) {
      out.push(p);
      continue;
    }
    const f = footOf(p.name)!;
    // (scaled about its footprint's middle, its foot where it stood)
    const c = Math.cos(p.yaw);
    const sn = Math.sin(p.yaw);
    const mid = (sx: number, sz: number) => {
      const mx = ((f.x0 + f.x1) / 2) * sx;
      const mz = ((f.z0 + f.z1) / 2) * sz;
      return [mx * c + mz * sn, mz * c - mx * sn] as const;
    };
    const [ox, oy] = mid(p.sx, p.sz);
    const cx = p.x + ox;
    const cy = p.y + oy;
    const base = p.z + f.y0 * p.s;
    let kept: RtProp | null = null;
    for (let m = 0.85; m >= k.least; m *= 0.85) {
      const sx = p.sx * m;
      const sz = p.sz * m;
      const s = p.s * m;
      const [nx, ny] = mid(sx, sz);
      const z = base - f.y0 * s;
      const q: RtProp = {
        ...p,
        x: cx - nx,
        y: cy - ny,
        s,
        sx,
        sz,
        z,
        r: p.r * m,
        top: z + f.y1 * s,
      };
      if (hidden(q, k.tilt, ground, R) <= k.hide) {
        kept = q;
        break;
      }
    }
    if (kept) out.push(kept);
  }
  return out;
}

/**
 * The models left out that stand almost wholly inside others (Jan: "Overlapping is fine but too much of it and it looks
 * ugly"): one whose top is under another's surface over all its footprint (`BURIED` of it) is drawn for nothing,
 * and its triangles cost the frame. All of it, its edges too: a rock whose top is under the row above it still faces
 * the step with its front, over the ground's climb. The lowest go first, each judged against what is left.
 */
const BURIED = 0.98;
export function dropBuried(props: RtProp[]): RtProp[] {
  const B = 8;
  const near = new Map<number, RtProp[]>();
  for (const p of props) {
    if (p.scenery) continue;
    for (let by = Math.floor((p.y - p.r) / B); by <= Math.floor((p.y + p.r) / B); by++)
      for (let bx = Math.floor((p.x - p.r) / B); bx <= Math.floor((p.x + p.r) / B); bx++) {
        const k = bucketKey(bx, by);
        const list = near.get(k);
        if (list) list.push(p);
        else near.set(k, [p]);
      }
  }
  const gone = new Set<RtProp>();
  const order = props.filter((p) => !p.solid && !p.scenery).sort((a, b) => a.top - b.top);
  for (const p of order) {
    const f = footOf(p.name)!;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    // (how many of its footprint's points are asked, first: once so many are open that the rest can't bury it, it
    // isn't, and the rest needn't be asked; most models are seen, and most of their points open)
    const all = sampled(f);
    let under = 0;
    let open = 0;
    for (let j = 0; j < RT_FOOT && (all - open) / all > BURIED; j += 2)
      for (let i = 0; i < RT_FOOT; i += 2) {
        const t = f.top[j * RT_FOOT + i]!;
        if (Number.isNaN(t)) continue;
        if ((all - open) / all <= BURIED) break;
        const lx = (f.x0 + ((i + 0.5) / RT_FOOT) * (f.x1 - f.x0)) * p.sx;
        const lz = (f.z0 + ((j + 0.5) / RT_FOOT) * (f.z1 - f.z0)) * p.sz;
        const x = p.x + lx * c + lz * s;
        const y = p.y + lz * c - lx * s;
        const h = p.z + t * p.s;
        const others = near.get(bucketKey(Math.floor(x / B), Math.floor(y / B))) ?? [];
        if (
          others.some(
            (o) => o !== p && reaches(o, x, y) && !gone.has(o) && propHeight(o, x, y) > h + 0.3,
          )
        )
          under++;
        else open++;
      }
    if (all && under / all > BURIED) gone.add(p);
  }
  return gone.size ? props.filter((p) => !gone.has(p)) : props;
}

/** How many of a footprint's points dropBuried asks (every other cell each way, where the footprint is). */
const sampledOf = new WeakMap<Foot, number>();
function sampled(f: Foot): number {
  let n = sampledOf.get(f);
  if (n !== undefined) return n;
  n = 0;
  for (let j = 0; j < RT_FOOT; j += 2)
    for (let i = 0; i < RT_FOOT; i += 2) if (!Number.isNaN(f.top[j * RT_FOOT + i]!)) n++;
  sampledOf.set(f, n);
  return n;
}

/** The rock laid over the ground's steep places nothing covers, each from the cover's stream. */
function coverSteep(
  cover: RtWalls['cover'],
  seed: number,
  half: number,
  ground: ReturnType<typeof groundOf>,
  out: RtProp[],
  makeAt: (
    layer: string,
    name: string,
    x: number,
    y: number,
    base: number,
    high: number,
    yaw: number,
    solid?: boolean,
    wide?: number,
    deep?: number,
    mirror?: boolean,
  ) => RtProp | null,
  clearOfStarts: (x: number, y: number, r: number, clear: number) => boolean,
) {
  const rng = new Rng(hashSeed(`realtime/hybrid/${seed >>> 0}/cover`));
  // what stands where, by 8 m bucket, to ask whether a point is covered
  const B = 8;
  const near = new Map<number, RtProp[]>();
  const add = (p: RtProp) => {
    for (let by = Math.floor((p.y - p.r) / B); by <= Math.floor((p.y + p.r) / B); by++)
      for (let bx = Math.floor((p.x - p.r) / B); bx <= Math.floor((p.x + p.r) / B); bx++) {
        const k = bucketKey(bx, by);
        const list = near.get(k);
        if (list) list.push(p);
        else near.set(k, [p]);
      }
  };
  out.forEach((p) => p.scenery || add(p));
  const covered = (x: number, y: number, h: number) =>
    (near.get(bucketKey(Math.floor(x / B), Math.floor(y / B))) ?? []).some(
      (p) => reaches(p, x, y) && propHeight(p, x, y) > h + 0.5,
    );
  const STEP = 1;
  const e = 1;
  const steep = 0.9;
  const placed = new Near();
  // (each height asked once, a row at a time: a point's neighbours are the rows' and the row's own. The xs and ys are
  // stepped as the walk steps them, and a neighbour is taken from a row only where it is the very same number, so
  // every height is as asked before: Core Formation asked the ground 12 million times here)
  const xs: number[] = [];
  for (let x = -half; ; x += STEP) {
    xs.push(x);
    if (!(x < half)) break;
  }
  const last = xs.length - 1;
  const row = (y: number) => ground.row(xs, y, new Float64Array(xs.length));
  let before: Float64Array | null = null;
  let beforeY = NaN;
  let here: Float64Array | null = null;
  for (let y = -half; y < half; y += STEP) {
    here ??= row(y);
    const next = row(y + e);
    const below = y - e === beforeY ? before : null;
    for (let i = 0; i < last; i++) {
      const x = xs[i]!;
      const h = here[i]!;
      const left = i > 0 && x - e === xs[i - 1] ? here[i - 1]! : ground.at(x - e, y);
      const gx = (here[i + 1]! - left) / (2 * e);
      const gy = (next[i]! - (below ? below[i]! : ground.at(x, y - e))) / (2 * e);
      const slope = Math.hypot(gx, gy);
      if (slope <= steep) continue;
      if (covered(x, y, h)) continue;
      if (placed.some(x, y, cover.gap, (p) => Math.hypot(p.x - x, p.y - y) < cover.gap)) continue;
      // as tall as the drop it stands on, over a few metres down its slope, and a little more
      const ux = -gx / slope;
      const uy = -gy / slope;
      const low = ground.at(x + ux * 3, y + uy * 3);
      const high = ground.at(x - ux * 3, y - uy * 3);
      const tall = Math.max(2, high - low + cover.rise);
      const name =
        cover.pieces[
          Math.min(cover.pieces.length - 1, Math.floor(rng.next() * cover.pieces.length))
        ]!;
      const yaw = Math.atan2(ux, uy) + (rng.next() - 0.5) * 0.8;
      const wide = 0.8 + rng.next() * 0.6;
      const deep = 0.8 + rng.next() * 0.6;
      const mirror = rng.next() < 0.5;
      const at = (bx: number, by: number) =>
        makeAt('cover', name, bx, by, low - 0.1 * tall, tall, yaw, false, wide, deep, mirror);
      const p = at(x, y);
      if (!p || !clearOfStarts(x, y, p.r, 3)) continue;
      placed.add(p);
      out.push(p);
      add(p);
    }
    // (the next row's y is this one's y + e, the very number the walk steps to)
    before = here;
    beforeY = y;
    here = next;
  }
}
