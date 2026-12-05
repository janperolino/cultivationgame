// R5.7, the depth study (Jan, of the painted canyon: "its the depth that i love"): what a painter does to show
// elevation, measured off the painting against the layout it was painted over, and drawn back in flat colour from
// the layout alone. If the flat ground has the painting's depth, a procedural ground can have it too; whatever it
// lacks names the cue still missing.
//
// The cues, each read from the heights:
//  - height: high ground warmer and lighter, low ground cooler and hazier;
//  - the lip: how far a top is from the edge it drops off (the warm rim);
//  - the foot: how far a top is from a cliff rising out of it (the dark seam, the scree);
//  - occlusion: how much the ground around stands over it (crevices, corners);
//  - shadow: whether the sun's ray to it is blocked;
//  - on a face: how far down from its lip, and whether it turns toward the sun or away.
// The painting is fitted as a sum of one curve per cue, in log colour (so each cue darkens or lightens by a factor),
// for tops and faces apart. The curves are the painter's rules in numbers, and the flat ground is drawn from them.
import { SUN } from './view.ts';

/** Bins of each cue: its range and how many. */
export const BINS = {
  height: { max: 1, n: 16 },
  lip: { max: 16, n: 32 },
  foot: { max: 16, n: 32 },
  ao: { max: 1, n: 12 },
  down: { max: 40, n: 40 },
  facing: { max: 1, n: 8 },
} as const;
export type Cue = keyof typeof BINS;
const TOP_CUES: Cue[] = ['height', 'lip', 'foot', 'ao'];
const FACE_CUES: Cue[] = ['height', 'down', 'facing', 'ao'];

/** Every pixel of the picture, as the layout puts it: what it shows (0 nothing, 1 a top, 2 a face) and its cues. */
export type StudyLayers = {
  px: number;
  kind: Uint8Array;
  shadow: Uint8Array;
  cue: Record<Cue, Float32Array>;
  /** The ground's own cues on a grid of G × G over the map (metres to a lip, to a foot, occlusion), for the shader. */
  grid: { G: number; lip: Float32Array; foot: Float32Array; ao: Float32Array };
};

/** A cue's bin for a value (facing runs −1 to 1). */
function bin(c: Cue, v: number): number {
  const b = BINS[c];
  const t = c === 'facing' ? (v + 1) / 2 : v / b.max;
  return Math.max(0, Math.min(b.n - 1, Math.floor(t * b.n)));
}

/**
 * The layers of the ground at lean k, drawn as the texture is (the same column walk: each column from the near edge
 * back, every point drawn where its height lifts it, the rows it climbs over being its face).
 */
export function studyLayers(height: (x: number, y: number) => number, half: number, peak: number, k: number, px: number): StudyLayers {
  const m = (half * 2) / px;
  // the cues of the ground itself, on a grid of its own (0.4 m or so)
  const G = 512;
  const c = (half * 2) / G;
  const H = new Float32Array(G * G);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) H[j * G + i] = height(-half + (i + 0.5) * c, -half + (j + 0.5) * c);
  const at = (i: number, j: number) => H[Math.max(0, Math.min(G - 1, j)) * G + Math.max(0, Math.min(G - 1, i))]!;
  // a lip drops 1.5 m or more within a cell or two; a foot has that much rising beside it
  const DROP = 1.5;
  const lipSeed = new Uint8Array(G * G);
  const footSeed = new Uint8Array(G * G);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const h = at(i, j);
      for (const [di, dj] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
        const n = at(i + di, j + dj);
        if (n < h - DROP) lipSeed[j * G + i] = 1;
        if (n > h + DROP) footSeed[j * G + i] = 1;
      }
    }
  const lipD = distance(lipSeed, G, c);
  const footD = distance(footSeed, G, c);
  // occlusion: over 8 directions, the steepest rise within 1 to 8 m, as a share of straight up
  const ao = new Float32Array(G * G);
  const dirs = Array.from({ length: 8 }, (_, a) => [Math.cos((a * Math.PI) / 4), Math.sin((a * Math.PI) / 4)] as const);
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const h = at(i, j);
      let sum = 0;
      for (const [dx, dy] of dirs) {
        let worst = 0;
        for (const r of [1, 2, 4, 8]) {
          const n = at(i + Math.round((dx * r) / c), j + Math.round((dy * r) / c));
          worst = Math.max(worst, Math.atan((n - h) / r) / (Math.PI / 2));
        }
        sum += worst;
      }
      ao[j * G + i] = sum / dirs.length;
    }
  /** A grid's value at (x, y), bilinear, so the cues have no steps. */
  const read = (a: Float32Array, x: number, y: number) => {
    const fx = Math.max(0, Math.min(G - 1.001, (x + half) / c - 0.5));
    const fy = Math.max(0, Math.min(G - 1.001, (y + half) / c - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const q = j * G + i;
    return (a[q]! * (1 - u) + a[q + 1]! * u) * (1 - v) + (a[q + G]! * (1 - u) + a[q + G + 1]! * u) * v;
  };

  const sl = Math.hypot(SUN.x, SUN.y);
  const sx = -SUN.x / sl;
  const sy = -SUN.y / sl;
  const rise = 1 / SUN.k;
  const shaded = (x: number, y: number, z: number) => {
    const far = Math.min(80, (peak - z) / rise + c);
    for (let d = c * 2; d < far; d += c * 2) if (height(x + sx * d, y + sy * d) > z + d * rise + 0.05) return 1;
    return 0;
  };

  const n = px * px;
  const L: StudyLayers = {
    px,
    kind: new Uint8Array(n),
    shadow: new Uint8Array(n),
    cue: {
      height: new Float32Array(n),
      lip: new Float32Array(n),
      foot: new Float32Array(n),
      ao: new Float32Array(n),
      down: new Float32Array(n),
      facing: new Float32Array(n),
    },
    grid: { G, lip: lipD, foot: footD, ao },
  };
  const top = Math.max(peak, 1);
  for (let p = 0; p < px; p++) {
    const x = -half + (p + 0.5) * m;
    let horizon = px;
    for (let wy = px - 1; wy >= 0 && horizon > 0; wy--) {
      const y = -half + (wy + 0.5) * m;
      const h = height(x, y);
      const row = Math.round(wy - (h * k) / m);
      if (row >= horizon) continue;
      const lip = read(lipD, x, y);
      const foot = read(footD, x, y);
      const occ = read(ao, x, y);
      const gx = (height(x + c, y) - height(x - c, y)) / (2 * c);
      const gy = (height(x, y + c) - height(x, y - c)) / (2 * c);
      const gl = Math.hypot(gx, gy) || 1;
      const facing = -(gx * sx + gy * sy) / gl;
      const topShade = shaded(x, y, h);
      for (let r = Math.max(0, row); r < horizon; r++) {
        const q = r * px + p;
        const down = ((r - row) * m) / k;
        const face = down > 0.6;
        const z = face ? h - down : h;
        L.kind[q] = face ? 2 : 1;
        L.cue.height[q] = Math.max(0, z) / top;
        L.cue.lip[q] = lip;
        L.cue.foot[q] = foot;
        L.cue.ao[q] = occ;
        L.cue.down[q] = down;
        L.cue.facing[q] = facing;
        // (a face's shadow at its own height, a step out from the rock toward the eye)
        L.shadow[q] = face ? shaded(x, y + c * 2, z) : topShade;
      }
      horizon = row;
    }
  }
  return L;
}

/** Metres to the nearest seed cell (a two-pass chamfer), at most the cue's range. */
function distance(seed: Uint8Array, G: number, c: number): Float32Array {
  const d = new Float32Array(G * G).map((_, i) => (seed[i] ? 0 : 1e9));
  const a = c;
  const b = c * Math.SQRT2;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const q = j * G + i;
      let v = d[q]!;
      if (i > 0) v = Math.min(v, d[q - 1]! + a);
      if (j > 0) v = Math.min(v, d[q - G]! + a);
      if (i > 0 && j > 0) v = Math.min(v, d[q - G - 1]! + b);
      if (i < G - 1 && j > 0) v = Math.min(v, d[q - G + 1]! + b);
      d[q] = v;
    }
  for (let j = G - 1; j >= 0; j--)
    for (let i = G - 1; i >= 0; i--) {
      const q = j * G + i;
      let v = d[q]!;
      if (i < G - 1) v = Math.min(v, d[q + 1]! + a);
      if (j < G - 1) v = Math.min(v, d[q + G]! + a);
      if (i < G - 1 && j < G - 1) v = Math.min(v, d[q + G + 1]! + b);
      if (i > 0 && j < G - 1) v = Math.min(v, d[q + G - 1]! + b);
      d[q] = v;
    }
  return d.map((v) => Math.min(v, 1e3));
}

/** One curve per cue and channel (log colour), and the base and the shadow's step, for tops and for faces. */
export type StudyFit = Record<
  'top' | 'face',
  { base: number[]; shadow: number[]; curves: Partial<Record<Cue, number[][]>>; count: number }
>;

/** How much of the painting's broad light the fit explains (R² of luminance against the painting softened), and over how many pixels. */
export type StudyScore = { top: number; face: number; all: number };

/**
 * Fits the painting (RGBA, the picture's size) as the sum of the cues' curves, by backfitting: each curve in turn set
 * to the mean of what the others leave. Pixels the painter left near black (the arena's outer walls) are skipped.
 */
export function fitStudy(L: StudyLayers, paint: Uint8ClampedArray): StudyFit {
  const n = L.px * L.px;
  const lc = (v: number) => Math.log(v + 8);
  const fit = {} as StudyFit;
  for (const part of ['top', 'face'] as const) {
    const kind = part === 'top' ? 1 : 2;
    const cues = part === 'top' ? TOP_CUES : FACE_CUES;
    const idx: number[] = [];
    for (let q = 0; q < n; q++) {
      if (L.kind[q] !== kind) continue;
      const o = q * 4;
      if (paint[o]! + paint[o + 1]! + paint[o + 2]! < 75) continue;
      idx.push(q);
    }
    const bins = cues.map((cu) => Int16Array.from(idx, (q) => bin(cu, L.cue[cu][q]!)));
    const curves = cues.map((cu) => Array.from({ length: 3 }, () => new Float64Array(BINS[cu].n)));
    const shadow = [0, 0, 0];
    const base = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const y = Float64Array.from(idx, (q) => lc(paint[q * 4 + ch]!));
      base[ch] = y.reduce((s, v) => s + v, 0) / Math.max(1, y.length);
      // (the prediction kept as a running sum: each curve's part taken out while it is fitted, and put back)
      const pred = new Float64Array(y.length).fill(base[ch]!);
      for (let round = 0; round < 8; round++) {
        for (let c = 0; c < cues.length; c++) {
          const sum = new Float64Array(BINS[cues[c]!].n);
          const cnt = new Float64Array(sum.length);
          const bc = bins[c]!;
          const curve = curves[c]![ch]!;
          for (let i = 0; i < idx.length; i++) {
            const b = bc[i]!;
            pred[i] = pred[i]! - curve[b]!;
            sum[b] = sum[b]! + y[i]! - pred[i]!;
            cnt[b] = cnt[b]! + 1;
          }
          let mean = 0;
          let all = 0;
          for (let b = 0; b < sum.length; b++) {
            curve[b] = cnt[b]! >= 40 ? sum[b]! / cnt[b]! : 0;
            mean += curve[b]! * cnt[b]!;
            all += cnt[b]!;
          }
          // (centred, so the base keeps the mean)
          if (all) for (let b = 0; b < curve.length; b++) if (cnt[b]! >= 40) curve[b] = curve[b]! - mean / all;
          // empty bins take their nearest neighbour's value, so the drawing has no holes
          for (let b = 1; b < curve.length; b++) if (cnt[b]! < 40) curve[b] = curve[b - 1]!;
          for (let i = 0; i < idx.length; i++) pred[i] = pred[i]! + curve[bc[i]!]!;
        }
        let ss = 0;
        let sc = 0;
        for (let i = 0; i < idx.length; i++)
          if (L.shadow[idx[i]!]) {
            pred[i] = pred[i]! - shadow[ch]!;
            ss += y[i]! - pred[i]!;
            sc++;
          }
        shadow[ch] = sc >= 40 ? ss / sc : 0;
        for (let i = 0; i < idx.length; i++) if (L.shadow[idx[i]!]) pred[i] = pred[i]! + shadow[ch]!;
      }
    }
    fit[part] = {
      base,
      shadow,
      curves: Object.fromEntries(cues.map((cu, c) => [cu, curves[c]!.map((a) => Array.from(a, (v) => +v.toFixed(3)))])),
      count: idx.length,
    };
  }
  return fit;
}

/** A curve read between its bins' centres (linear), so the drawing has no steps. */
function smoothCurve(c: Cue, curve: number[], v: number): number {
  const b = BINS[c];
  const t = (c === 'facing' ? (v + 1) / 2 : v / b.max) * b.n - 0.5;
  const i = Math.max(0, Math.min(b.n - 1, Math.floor(t)));
  const u = Math.max(0, Math.min(1, t - i));
  return curve[i]! * (1 - u) + curve[Math.min(b.n - 1, i + 1)]! * u;
}

/** The flat ground drawn from the cues alone (RGBA, the picture's size). */
export function drawStudy(L: StudyLayers, fit: StudyFit): Uint8ClampedArray {
  const n = L.px * L.px;
  const out = new Uint8ClampedArray(n * 4);
  for (let q = 0; q < n; q++) {
    const o = q * 4;
    out[o + 3] = 255;
    const kind = L.kind[q];
    if (!kind) continue;
    const f = kind === 1 ? fit.top : fit.face;
    for (let ch = 0; ch < 3; ch++) {
      let s = f.base[ch]! + (L.shadow[q] ? f.shadow[ch]! : 0);
      for (const [cu, curve] of Object.entries(f.curves) as [Cue, number[][]][]) s += smoothCurve(cu, curve[ch]!, L.cue[cu][q]!);
      out[o + ch] = Math.exp(s) - 8;
    }
  }
  return out;
}

/** R² of the drawing's luminance against the painting's, both softened by a box of `r` pixels (texture isn't depth). */
export function scoreStudy(L: StudyLayers, paint: Uint8ClampedArray, drawn: Uint8ClampedArray, r = 6): StudyScore {
  const px = L.px;
  const lum = (a: Uint8ClampedArray) => {
    const v = new Float32Array(px * px);
    for (let q = 0; q < v.length; q++) v[q] = 0.3 * a[q * 4]! + 0.59 * a[q * 4 + 1]! + 0.11 * a[q * 4 + 2]!;
    return box(v, px, r);
  };
  const P = lum(paint);
  const D = lum(drawn);
  const score = (want: number) => {
    let mp = 0;
    let n = 0;
    for (let q = 0; q < P.length; q++)
      if ((want ? L.kind[q] === want : L.kind[q]) && P[q]! > 25) {
        mp += P[q]!;
        n++;
      }
    mp /= n || 1;
    let res = 0;
    let tot = 0;
    for (let q = 0; q < P.length; q++)
      if ((want ? L.kind[q] === want : L.kind[q]) && P[q]! > 25) {
        res += (P[q]! - D[q]!) ** 2;
        tot += (P[q]! - mp) ** 2;
      }
    return +(1 - res / (tot || 1)).toFixed(3);
  };
  return { top: score(1), face: score(2), all: score(0) };
}

/** A box blur of radius r, rows then columns. */
function box(v: Float32Array, px: number, r: number): Float32Array {
  const a = new Float32Array(v.length);
  const b = new Float32Array(v.length);
  for (let j = 0; j < px; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += v[j * px + Math.max(0, Math.min(px - 1, i))]!;
    for (let i = 0; i < px; i++) {
      a[j * px + i] = s / (2 * r + 1);
      s += v[j * px + Math.min(px - 1, i + r + 1)]! - v[j * px + Math.max(0, i - r)]!;
    }
  }
  for (let i = 0; i < px; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += a[Math.max(0, Math.min(px - 1, j)) * px + i]!;
    for (let j = 0; j < px; j++) {
      b[j * px + i] = s / (2 * r + 1);
      s += a[Math.min(px - 1, j + r + 1) * px + i]! - a[Math.max(0, j - r) * px + i]!;
    }
  }
  return b;
}
