// R4.2, the rig's finish: paints the figure R4's rig poses (rig.ts) as lit, textured meshes (finish.ts), bottom to
// top: the dash's smear, the shadow, the feet, the robe's bell with its folds, embroidery and hem, an open coat, the
// sleeves, the torso, the arms and hands, the ribbons, the hair, the head and what sits on it. Everything is in the
// figure's local metres (x forward, y to the right), with the light turned into that frame, so a figure turning
// under a fixed sun lights from the same side of the screen.
//
// The folds (Jan wanted the cloth's folds to re-form as it moves): the hem is scalloped by a fixed pattern of folds
// tied to the cloth, deepened where the rim's springs crowd the cloth in toward the waist and smoothed where they pull
// it out; each fold's sides face the light or away from it, so they show as lit ridges and shaded valleys running
// from the waist to the hem, and they bunch, fan and stream as the springs do.
import {
  hasHair,
  HAIR,
  type SheetPiece,
  wearOf,
  NO_INK,
  REGION,
  SHEET,
  UNLIT,
  rgb,
  type Cloth,
  type LitBatch,
  type Region,
} from './finish.ts';
import {
  HAIR_SHAPES,
  HILT,
  PANELS,
  pieceOf,
  type HairStyle,
  type Outfit,
  type PanelSpec,
  type Ripple,
  type Trail,
} from './outfits.ts';

const CLOTH: Record<Cloth, Region> = {
  silk: REGION.silk,
  brocade: REGION.brocade,
  hemp: REGION.hemp,
  kasaya: REGION.kasaya,
};

const SKIN = 0xe0bc98;
const SHOE = 0x1d1916;
const TAU = Math.PI * 2;
/** Black hair lifted a little, so its sheen and strands show under the light. */
const hairOf = (c: number) => {
  const [r, g, b] = rgb(c);
  const k = (x: number, add: number) => Math.round(Math.min(1, x * 0.75 + add) * 255);
  return (k(r, 0.13) << 16) | (k(g, 0.12) << 8) | k(b, 0.12);
};

/** The painted hair's own dark brown, for the head under its crown's wisps. */
const PAINTED_HAIR = 0x2a211d;

/** R5.3: metres up the body each part sits, for the figure's lean with the view (rig.ts, Rig.lean). */
export const HEIGHTS = { hip: 0.9, waist: 0.95, chest: 1.36, shoulder: 1.4, head: 1.62 };
/** R5.3: how high what's carried sits, hilt then tip (a sword slung down the back, one hung at the hip). */
export const GEAR_H = {
  sword: [1.5, 0.85],
  swordbox: [1.5, 0.9],
  waistSword: [1.02, 0.72],
} as const;
/** R5.3, the layers a leaned figure's parts lie in (finish.ts, LitBatch.layer), lowest first: what's on the ground
 *  and the inner robe; the skirt's panels, tier by tier and the far side before the near; the hem and what hangs at
 *  the hips; the far sleeve; what hangs behind the body from the eye; the trunk; the near sleeve; a drape on the
 *  near side; the chest and what's on it; ribbons; hair down a back turned to the eye; the head. */
const LAYER = {
  ground: 0,
  panels: 10,
  hem: 20,
  farArm: 30,
  behind: 31,
  trunk: 32,
  arm: 34,
  drape: 36,
  chest: 40,
  ribbons: 50,
  hair: 60,
  head: 70,
};
/** R5.3: the flat rig flares the robe past its real cut and lays a carried sword out along the ground, to show from
 *  straight above; leaned, the lean shows the depth, so at 20° and past it the bell keeps this share of its reach, a
 *  train this share of its length, and a slung sword this share of its run along the ground (the rest is its drop). */
const LEAN_BELL = 0.64;
const LEAN_TRAIN = 0.4;
const LEAN_GEAR = 0.5;
/** How far off side-on a part is before it counts as on the far side from the eye. */
const FAR = -0.3;

/** What the rig hands the painter each frame, all in local metres. */
export interface FinishPose {
  /** R5.3: the share of its reach along the ground what hangs keeps at this moment (1 from straight above). */
  keep?: number;
  /** R5.3: the lean, as how far a point a metre up is drawn from where it stands (local metres; none from straight
   *  above). The rig has already lifted the chest, the arms and what hangs; the finish lifts the skirt, the legs and
   *  what it places itself. */
  up?: [number, number];
  outfit: Outfit;
  /** The side's colour, shown on the hems. */
  trim: number;
  /** The light's direction on the ground, in the local frame. */
  lx: number;
  ly: number;
  /** The robe's rim (x, y pairs) and its rest shape's (for how crowded the cloth is). */
  rim: number[];
  rest: number[];
  /** R4.2: the robe's cloth, row by row from the waist to the hem (each row every column's node), when it runs as
   *  cloth; and the waist row's share of the bell's reach. Without it the bell is the rim scaled in from the hem. */
  cloth?: number[][];
  clothV: number;
  /** R4.2: the hair's strands, each from its root at the nape (when the hair runs as strands). */
  strands?: number[][];
  tX: number;
  tY: number;
  /** The torso's twist (radians). */
  tw: number;
  joints: { sx: number; sy: number; ex: number; ey: number; hx: number; hy: number }[];
  /** Each sleeve's outer edge from the elbow to the cuff (x, y pairs), right then left. */
  sleeves: number[][];
  /** The line each sleeve hangs from (rig.ts sleeveLine), and how far each arm hangs (0 out, 1 down). */
  sleeveLines: number[][];
  drop: number[];
  hair: number[];
  ribbons: number[][];
  /** The outfit's trails (outfits.ts Trail), each from its root; and the wind's lag on a veil. */
  trails: number[][];
  drift: [number, number];
  feet: [number, number][];
  ghosts: { pts: number[]; fade: number }[];
  shadow: { x: number; y: number; alpha: number };
  stepping: number;
  clock: number;
  /** R4.3: the figure's own number, for how its cloth hangs unevenly. */
  seed: number;
  headX: number;
  /** The head's shift off the torso's line, local metres (the figure leaned with the view: rig.ts, lean). */
  headOff?: [number, number];
  headR: number;
  bunR: number;
  torsoD: number;
  torsoW: number;
  armW: number;
  hand: number;
}

const mix = (
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A closed Catmull-Rom curve through `pts` (x, y pairs), `m` samples. */
function closedCurve(pts: number[], m: number): Float64Array {
  const n = pts.length / 2;
  const out = new Float64Array(m * 2);
  for (let j = 0; j < m; j++) {
    const t = (j / m) * n;
    const i = Math.floor(t);
    const f = t - i;
    for (let k = 0; k < 2; k++) {
      const p0 = pts[((i - 1 + n) % n) * 2 + k]!;
      const p1 = pts[(i % n) * 2 + k]!;
      const p2 = pts[((i + 1) % n) * 2 + k]!;
      const p3 = pts[((i + 2) % n) * 2 + k]!;
      out[j * 2 + k] =
        0.5 *
        (2 * p1 +
          (-p0 + p2) * f +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f +
          (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
    }
  }
  return out;
}

/** An open Catmull-Rom curve through `pts` (x, y pairs), `per` samples a span, ends included. */
function openCurve(pts: number[], per: number): number[] {
  const n = pts.length / 2;
  if (n < 2) return pts.slice();
  const at = (i: number, k: number) => pts[clamp(i, 0, n - 1) * 2 + k]!;
  const out: number[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let s = 0; s < per; s++) {
      const f = s / per;
      for (let k = 0; k < 2; k++) {
        const p0 = at(i - 1, k);
        const p1 = at(i, k);
        const p2 = at(i + 1, k);
        const p3 = at(i + 2, k);
        out.push(
          0.5 *
            (2 * p1 +
              (-p0 + p2) * f +
              (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f +
              (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f),
        );
      }
    }
  out.push(pts[(n - 1) * 2]!, pts[(n - 1) * 2 + 1]!);
  return out;
}

/** A polyline (x, y pairs) as a function of its length's share, 0 to 1. */
function along(pts: number[]): (t: number) => [number, number] {
  const n = pts.length / 2;
  const acc = [0];
  for (let i = 1; i < n; i++)
    acc.push(
      acc[i - 1]! + Math.hypot(pts[i * 2]! - pts[i * 2 - 2]!, pts[i * 2 + 1]! - pts[i * 2 - 1]!),
    );
  const total = acc[n - 1]! || 1;
  return (t: number) => {
    const d = clamp(t, 0, 1) * total;
    let i = 1;
    while (i < n - 1 && acc[i]! < d) i++;
    const seg = acc[i]! - acc[i - 1]! || 1;
    const f = clamp((d - acc[i - 1]!) / seg, 0, 1);
    return [
      pts[(i - 1) * 2]! + (pts[i * 2]! - pts[(i - 1) * 2]!) * f,
      pts[(i - 1) * 2 + 1]! + (pts[i * 2 + 1]! - pts[(i - 1) * 2 + 1]!) * f,
    ];
  };
}

/** The folds' pattern round the bell (cloth-fixed, uneven like real folds), about −1 to 1. */
const fold = (a: number) =>
  (Math.sin(5 * a + 0.4) + 0.7 * Math.sin(8 * a + 2.1) + 0.4 * Math.sin(13 * a + 4)) / 2.1;

/** The painted garment sheets on (P in the gallery flips them, to compare with the code-made cloth). */
export const PAINTED = { on: true };
/** A painted piece's tint: the sheet carries its own colour, the vertex only shades it (the under robe a little
 *  darker, so it sits back). */
const PAINT_OVER: [number, number, number] = [1, 1, 1];
const PAINT_UNDER: [number, number, number] = [0.78, 0.8, 0.84];
/** A painted hem's underside, turned up: the same cloth, in its own shadow. */
const PAINT_UNDERSIDE: [number, number, number] = [0.74, 0.75, 0.8];
/** How each cloth's edges ripple when the outfit doesn't say: organza in fine deep waves that roll right over, the
 *  heavier cloths barely. */
const RIPPLE: Record<Cloth, Ripple> = {
  silk: { amp: 0.065, count: 2.2, roll: 0.04, always: 0.6, round: 12, lobe: 0.09 },
  brocade: { amp: 0.015, count: 1.6, roll: 0.025, lobe: 0.025 },
  hemp: { amp: 0.018, count: 1.6, roll: 0.02, lobe: 0.03 },
  kasaya: { amp: 0.012, count: 1.4, roll: 0.02, lobe: 0.02 },
};
/** R4.3: how many tiers each cloth's skirt hangs in (Jan's concepts: sheer layers stepped one over the other). */
const TIERS: Record<Cloth, number> = { silk: 3, brocade: 2, hemp: 1, kasaya: 1 };
/** How much shorter each tier is than the one under it. */
const TIER_STEP = 0.19;
/** R4.3: how far down a painted piece its cloth is plain, before the embroidery. The tiers over the lowest are cut
 *  from there, so a skirt carries its motifs once, not once a tier (Jan, once the folds read: "the texture just reads
 *  as noise ... the shapes in the texture should be bigger and fewer"). */
const PLAIN_TO = 0.4;

/** The cloth's own folds, coded (O in the gallery flips them, to compare with flat cloth and Sol's painted sheet). */
export const FOLDS = { on: false };
/** How deep each cloth folds: organza in many soft deep folds, the heavier cloths stiffer. */
const FOLD_DEPTH: Record<Cloth, number> = { silk: 1, brocade: 0.55, hemp: 0.7, kasaya: 0.5 };
/** About how many folds run round a whole skirt. */
const FOLDS_ROUND = 8;

/** Embroidery, ribbons and the shoulders' puffs; off while the cloth's forms are judged on their own. */
export const DECOR = { on: false };

export function paintFinish(b: LitBatch, p: FinishPose) {
  const o = p.outfit;
  const emb = DECOR.on ? o.embroidery : undefined;
  // R5.3, the lean: how far a metre of height draws up the screen, and the way to the eye along the ground
  const UX = p.up?.[0] ?? 0;
  const UY = p.up?.[1] ?? 0;
  const leanK = Math.hypot(UX, UY);
  const leaned = leanK > 0.02;
  const EX = leaned ? -UX / leanK : 0;
  const EY = leaned ? -UY / leanK : 0;
  /** How much a direction on the ground points at the eye (1 toward it, −1 away; 0 from straight above). */
  const near = (dx: number, dy: number) => (dx * EX + dy * EY) / (Math.hypot(dx, dy) || 1);
  /** Whether what hangs down the back is behind the body from the eye. */
  const backFar = near(-1, 0) < FAR;
  // where the chest stands on the ground (the rig lifted it)
  /** How far the lean has come in (0 from straight above, 1 at 20° and past it). */
  const leanIn = Math.min(1, leanK / 0.36);
  const BK = 1 - (1 - LEAN_BELL) * leanIn;
  const TK = 1 - (1 - LEAN_TRAIN) * leanIn;
  const GK = 1 - (1 - LEAN_GEAR) * leanIn;
  const gX = p.tX - UX * HEIGHTS.chest;
  const gY = p.tY - UY * HEIGHTS.chest;
  /** R4.2: what the outfit wears from the painted garment sheets, piece by piece (outfits.ts, `wear`); a piece it
   *  doesn't wear stays the code-made cloth. The batch composes them, dyed, into this figure's own sheet. */
  const wearing = PAINTED.on ? wearOf(o) : {};
  b.setWear(wearing);
  const wears = (piece: SheetPiece) => wearing[piece] !== undefined;
  const anyWorn = Object.keys(wearing).length > 0;
  /** The hair's painted sheet (hair/<style>.png), when there is one. */
  // the painted hair (one sheet of dark hair for now, every style cut from it; other colours drawn in code until
  // the hair dyes as cloth does)
  const [hr, hg, hb] = rgb(o.hairCol);
  const hairSheet =
    o.hair === 'bald' ? '' : hasHair(o.hair) ? o.hair : (HAIR_SHAPES[o.hair].paint ?? '');
  const hairPainted = PAINTED.on && hasHair(hairSheet) && hr + hg + hb < 0.6;
  b.setHair(hairPainted ? hairSheet : '');
  /** A piece of the sheet when it's worn, else the cloth given. */
  const sheetOr = (piece: SheetPiece, fallback: number) => (wears(piece) ? SHEET[piece] : fallback);
  const cloth = CLOTH[o.cloth];
  const lc = [0, 0, 0];
  /** The normal and sheen the next vertex carries (set by lit), and whether parts get their ink line. */
  const cur: [number, number, number, number] = [0, 0, 1, UNLIT];
  /** The folds the next vertex carries (across, down, the direction across runs on the ground, strength + 10 × gauze):
   *  none unless set. */
  const fl: [number, number, number, number] = [0, 0, 0, 0];
  /** Coded folds on this outfit's cloth (not over a painted sheet, which carries its own). */
  const foldK = FOLDS.on && !anyWorn ? FOLD_DEPTH[o.cloth] : 0;
  let inkOn = false;
  const put = (
    out: Float32Array,
    i: number,
    x: number,
    y: number,
    u: number,
    v: number,
    c: number[],
    a: number,
    line = 0,
  ) => {
    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = u;
    out[i + 3] = v;
    out[i + 4] = c[0]!;
    out[i + 5] = c[1]!;
    out[i + 6] = c[2]!;
    out[i + 7] = a;
    out[i + 8] = cur[0];
    out[i + 9] = cur[1];
    out[i + 10] = cur[2];
    out[i + 11] = cur[3];
    // the ink runs round a part's edge, where its fill fades out; and down a fold, where asked
    out[i + 12] = inkOn ? (a === 0 ? 1 : 0) : NO_INK;
    out[i + 13] = line;
    out[i + 14] = fl[0];
    out[i + 15] = fl[1];
    out[i + 16] = fl[2];
    out[i + 17] = fl[3];
    fl[0] = fl[1] = fl[2] = fl[3] = 0;
    cur[0] = 0;
    cur[1] = 0;
    cur[2] = 1;
    cur[3] = UNLIT;
  };
  /** Shades a colour at a normal given by its ground part (hx, hy, any length up to 1) and how upright it is. */
  const lit = (
    c: [number, number, number],
    hx: number,
    hy: number,
    nz: number,
    shine = 0,
    tight = 18,
  ) => {
    const h = Math.hypot(hx, hy) || 1;
    const k = Math.sqrt(Math.max(0, 1 - nz * nz)) / h;
    cur[0] = hx * k;
    cur[1] = hy * k;
    cur[2] = nz;
    // a tighter shine paints a narrower band: fold it into the sheen's strength
    cur[3] = shine * Math.min(1, 14 / Math.max(6, tight)) * 1.4;
    lc[0] = c[0];
    lc[1] = c[1];
    lc[2] = c[2];
    return lc;
  };

  /**
   * A dome: an ellipse (rx forward, ry across, turned by rot) shaded as a rounded top, its texture polar (u round,
   * v out), its edge fading out. `flat` keeps the edge from turning all the way down (a hat's brim, a shoe).
   */
  const dome = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    col: number,
    region: number,
    opts: {
      shine?: number;
      tight?: number;
      flat?: number;
      uRep?: number;
      vRep?: number;
      cone?: boolean;
      alpha?: number;
    } = {},
  ) => {
    // a sheet's piece seen from above: laid flat over the dome, its top edge forward
    const planar = region >= SHEET.inner;
    const c3 = planar ? PAINT_OVER : rgb(col);
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    const seg = 24;
    const rings = [0, 0.35, 0.65, 0.85, 1, 1.07];
    const flat = opts.flat ?? 0.15;
    const alpha = opts.alpha ?? 1;
    b.grid(seg + 1, rings.length, region, (i, j, out, k) => {
      const a = (i / seg) * TAU;
      const r = rings[j]!;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const lx = ca * rx * r;
      const ly = sa * ry * r;
      const x = cx + lx * cr - ly * sr;
      const y = cy + lx * sr + ly * cr;
      // the normal: a dome's tilts out more toward its edge; a cone's (a hat) evenly
      const tilt = opts.cone ? (r < 0.2 ? r * 2.5 : 0.5) * 0.9 : Math.min(1, r) * (1 - flat);
      const nx = ca * cr - sa * sr;
      const ny = ca * sr + sa * cr;
      const nz = Math.sqrt(Math.max(0.02, 1 - tilt * tilt));
      const c = lit(c3, nx, ny, nz, opts.shine ?? 0, opts.tight ?? 18);
      const rr = Math.min(1, r);
      put(
        out,
        k,
        x,
        y,
        planar ? 0.5 + 0.5 * sa * rr : (i / seg) * (opts.uRep ?? 1),
        planar ? 0.5 - 0.5 * ca * rr : rr * (opts.vRep ?? 1),
        c,
        r > 1 ? 0 : alpha,
      );
    });
  };

  /**
   * A band from a to b, `w` wide, its edges fading out; `nz` how upright its face is, and how it rounds across
   * (`round` 0 flat, 1 a tube).
   */
  const band = (
    pts: number[],
    wa: number,
    wb: number,
    col: number,
    region: number,
    opts: {
      /** A sheet's piece: its length runs along u (a strip: a collar, a scarf, a belt) or down v (a trouser leg). */
      sheet?: 'u' | 'v';
      /** The share of the piece across it this band wears (a strand of hair its slice of the fall). */
      slice?: [number, number];
      round?: number;
      shine?: number;
      tight?: number;
      vRep?: number;
      uRep?: number;
      twist?: number;
      profile?: (u: number) => number;
      alpha?: number;
    } = {},
  ) => {
    const n = pts.length / 2;
    if (n < 2) return;
    const c3 = opts.sheet ? PAINT_OVER : rgb(col);
    const across = [-0.62, -0.5, 0, 0.5, 0.62];
    const round = opts.round ?? 1;
    let len = 0;
    b.grid(across.length, n, region, (i, j, out, k) => {
      const x = pts[j * 2]!;
      const y = pts[j * 2 + 1]!;
      const jp = Math.max(0, j - 1);
      const jn = Math.min(n - 1, j + 1);
      let dx = pts[jn * 2]! - pts[jp * 2]!;
      let dy = pts[jn * 2 + 1]! - pts[jp * 2 + 1]!;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      if (i === 0 && j > 0) len += Math.hypot(x - pts[(j - 1) * 2]!, y - pts[(j - 1) * 2 + 1]!);
      const w = (wa + (wb - wa) * (j / (n - 1))) * (opts.profile ? opts.profile(j / (n - 1)) : 1);
      const s = across[i]!;
      const px = -dy;
      const py = dx;
      // a ribbon twists along its length (glints where it turns to the light); a tube rounds across
      const tw = opts.twist ? Math.sin(j * 0.9 + opts.twist) * 0.9 : 0;
      const side = clamp(s * 2, -1, 1) * round + tw;
      const nz = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, side * side) * 0.8));
      const c = lit(c3, px * side, py * side, nz, opts.shine ?? 0, opts.tight ?? 18);
      const along = j / (n - 1);
      const sl = opts.slice ?? [0, 1];
      const acrossT = sl[0] + (sl[1] - sl[0]) * clamp(s / 1.1 + 0.5, 0, 1);
      put(
        out,
        k,
        x + px * w * s,
        y + py * w * s,
        opts.sheet === 'u' ? along : opts.sheet === 'v' ? acrossT : (s + 0.5) * (opts.uRep ?? 1),
        opts.sheet === 'u' ? acrossT : opts.sheet === 'v' ? along : (opts.vRep ?? 0) * len,
        c,
        Math.abs(s) > 0.55 ? 0 : (opts.alpha ?? 1),
      );
    });
  };

  // ── R4.2: what it carries, and what trails off it ──
  const onBody = (dx: number, dy: number, h = HEIGHTS.chest): [number, number] => {
    const c = Math.cos(p.tw);
    const sn = Math.sin(p.tw);
    const lift = h - HEIGHTS.chest;
    return [p.tX + dx * c - dy * sn + UX * lift, p.tY + dx * sn + dy * c + UY * lift];
  };
  /** A sheathed sword from its hilt h to its tip t (in the body's frame): the grip and pommel beyond the hilt, the
   *  guard across, the scabbard with its fittings. */
  const sword = (
    h: readonly [number, number],
    t: [number, number],
    col: number,
    fit: number,
    w: number,
    hs: readonly [number, number],
  ) => {
    const dx = (t[0] - h[0]) * GK;
    const dy = (t[1] - h[1]) * GK;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const P = (f: number, s2 = 0) =>
      onBody(h[0] + ux * f - uy * s2, h[1] + uy * f + ux * s2, hs[0] + ((hs[1] - hs[0]) * f) / d);
    const mid = onBody(h[0] + dx / 2, h[1] + dy / 2, (hs[0] + hs[1]) / 2);
    b.blob(
      mid[0] - p.lx * 0.04,
      mid[1] - p.ly * 0.04,
      d * 0.55,
      w * 1.6,
      Math.atan2(dy, dx) + p.tw,
      0x000000,
      0.35,
    );
    band([...P(0.03), ...P(d)], w, w * 0.85, col, REGION.flat, { shine: 0.55, tight: 22 });
    band([...P(0.03), ...P(0.09)], w * 1.08, w * 1.08, fit, REGION.flat, { shine: 0.9, tight: 26 });
    band([...P(d - 0.06), ...P(d)], w * 0.95, w * 0.85, fit, REGION.flat, {
      shine: 0.9,
      tight: 26,
    });
    band([...P(0, -w * 1.6), ...P(0, w * 1.6)], 0.018, 0.018, fit, REGION.flat, {
      shine: 0.9,
      tight: 26,
    });
    band([...P(0), ...P(-0.1)], w * 0.7, w * 0.7, 0x3a2a20, REGION.hemp, { vRep: 10, shine: 0.2 });
    const pm = P(-0.11);
    dome(pm[0], pm[1], 0.018, 0.018, 0, fit, REGION.flat, { shine: 0.9, tight: 26 });
  };
  const gear = (where: 'back' | 'hips') => {
    for (const g of o.gear ?? []) {
      const fit = g.col2 ?? 0xd4ae5a;
      if (where === 'back' && g.kind === 'sword')
        sword(HILT.sword, [-0.5, -0.2], g.col, fit, 0.03, GEAR_H.sword);
      else if (where === 'back' && g.kind === 'swordbox') {
        // a long box across the back, the hilt standing out of its top end
        const h = HILT.swordbox;
        const [ha, hz] = GEAR_H.swordbox;
        const a = onBody(h[0] - 0.04, h[1] - 0.015, ha);
        const z = onBody(h[0] + (-0.5 - h[0]) * GK, h[1] + (-0.16 - h[1]) * GK, hz);
        const sh = onBody(
          (h[0] - 0.5) / 2 - p.lx * 0.05,
          (h[1] - 0.16) / 2 - p.ly * 0.05,
          (ha + hz) / 2,
        );
        b.blob(
          sh[0],
          sh[1],
          Math.hypot(z[0] - a[0], z[1] - a[1]) * 0.55,
          0.11,
          Math.atan2(z[1] - a[1], z[0] - a[0]),
          0x000000,
          0.4,
        );
        band([...a, ...z], 0.12, 0.11, g.col, REGION.brocade, {
          round: 0.25,
          shine: 0.25,
          tight: 12,
          vRep: 2,
        });
        const a8 = [a[0] + (z[0] - a[0]) * 0.08, a[1] + (z[1] - a[1]) * 0.08];
        const z8 = [z[0] + (a[0] - z[0]) * 0.08, z[1] + (a[1] - z[1]) * 0.08];
        band([...a, ...a8], 0.125, 0.125, fit, REGION.flat, { round: 0.3, shine: 0.8 });
        band([...z8, ...z], 0.115, 0.115, fit, REGION.flat, { round: 0.3, shine: 0.8 });
        // the strap over the right shoulder
        band([...onBody(0.06, 0.2), ...onBody(-0.06, 0.02)], 0.022, 0.022, 0x2a2018, REGION.hemp, {
          shine: 0.1,
        });
        const hd = onBody(h[0], h[1], ha);
        dome(hd[0], hd[1], 0.02, 0.02, 0, fit, REGION.flat, { shine: 0.9, tight: 26 });
      } else if (where === 'back' && g.kind === 'mirror') {
        const [mx, my] = onBody(p.torsoD * 0.55, 0);
        dome(mx, my, 0.075, 0.085, p.tw, fit, REGION.flat, { shine: 0.9, tight: 24, flat: 0.5 });
        dome(mx, my, 0.06, 0.07, p.tw, g.col, REGION.flat, { shine: 1, tight: 40, flat: 0.6 });
      } else if (where === 'hips' && g.kind === 'waistSword')
        sword(HILT.waistSword, [-0.5, -0.32], g.col, fit, 0.028, GEAR_H.waistSword);
      else if (where === 'hips' && g.kind === 'gourd') {
        const [ax, ay] = onBody(-0.13, 0.24, HEIGHTS.hip - 0.08);
        const [bx, by] = onBody(-0.06, 0.22, HEIGHTS.hip);
        b.blob(ax - p.lx * 0.04, ay - p.ly * 0.04, 0.07, 0.065, 0, 0x000000, 0.4);
        dome(ax, ay, 0.06, 0.058, 0, g.col, REGION.flat, { shine: 0.5, tight: 14 });
        dome(bx, by, 0.04, 0.038, 0, g.col, REGION.flat, { shine: 0.5, tight: 14 });
        dome(bx + 0.03, by, 0.014, 0.014, 0, fit, REGION.flat, { shine: 0.3 });
      }
    }
  };
  /** A trail, along its chain: a silk ribbon twisting, a plume swelling and tapering, a tassel's cord, knot and
   *  fringe. */
  const trail = (t: Trail, pts: number[], i: number) => {
    if (pts.length < 6) return;
    const curve = openCurve(pts, 3);
    if (t.kind === 'ribbon')
      band(curve, t.width, t.width * 0.7, t.col, REGION.silk, {
        round: 0.25,
        twist: p.clock * 3 + i * 2,
        shine: 0.55,
        tight: 16,
        vRep: 2,
        uRep: 0.4,
      });
    else if (t.kind === 'plume')
      band(curve, t.width, t.width, t.col, REGION.hair, {
        round: 1,
        shine: 0.3,
        tight: 12,
        vRep: 3,
        uRep: 0.5,
        profile: (u) =>
          0.35 + 0.75 * Math.sin(Math.min(1, u * 1.3 + 0.1) * Math.PI) * (1 - 0.6 * u),
      });
    else {
      const m = curve.length / 2;
      const k = Math.max(1, Math.floor(m * 0.4));
      band(curve.slice(0, k * 2 + 2), 0.008, 0.008, t.col, REGION.flat, { shine: 0.3 });
      dome(curve[k * 2]!, curve[k * 2 + 1]!, 0.016, 0.016, 0, t.col, REGION.flat, { shine: 0.6 });
      band(curve.slice(k * 2), t.width * 0.3, t.width, t.col, REGION.hair, {
        round: 1,
        shine: 0.25,
        vRep: 4,
        uRep: 0.6,
      });
    }
  };

  // ── the dash's smear ──
  for (const gh of p.ghosts) {
    const m = gh.pts.length / 2;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < m; i++) {
      cx += gh.pts[i * 2]! / m;
      cy += gh.pts[i * 2 + 1]! / m;
    }
    const white = [1, 1, 1];
    b.grid(m + 1, 3, REGION.flat, (i, j, out, k) => {
      const ii = i % m;
      const r = [0, 0.9, 1.08][j]!;
      put(
        out,
        k,
        cx + (gh.pts[ii * 2]! - cx) * r,
        cy + (gh.pts[ii * 2 + 1]! - cy) * r,
        0,
        0,
        white,
        j === 2 ? 0 : 0.2 * gh.fade,
      );
    });
  }

  // ── the bell's shape: the rim smoothed, its folds, and how crowded the cloth is at each point ──
  const M = 72;
  const P = closedCurve(p.rim, M);
  const nRim = p.rim.length / 2;
  const cx = gX * 0.5 - 0.04;
  const cy = gY * 0.5;
  const crowd: number[] = [];
  for (let i = 0; i < nRim; i++) {
    const live = Math.hypot(p.rim[i * 2]! - cx, p.rim[i * 2 + 1]! - cy);
    const rest = Math.hypot(p.rest[i * 2]! + 0.04, p.rest[i * 2 + 1]!) || 1;
    crowd.push(live / rest);
  }
  const Q = new Float64Array(M * 2);
  const D = new Float64Array(M * 2);
  const Fv = new Float64Array(M);
  const Av = new Float64Array(M);
  for (let j = 0; j < M; j++) {
    const t = (j / M) * nRim;
    const i = Math.floor(t);
    const s = crowd[i % nRim]! + (crowd[(i + 1) % nRim]! - crowd[i % nRim]!) * (t - i);
    let dx = P[j * 2]! - cx;
    let dy = P[j * 2 + 1]! - cy;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    D[j * 2] = dx;
    D[j * 2 + 1] = dy;
    // crowded in, the cloth bunches into deeper folds; pulled out, it smooths
    const A = clamp(
      0.024 + 0.08 * Math.max(0, 1 - s) - 0.02 * Math.max(0, s - 1) + 0.01 * p.stepping,
      0.004,
      0.055,
    );
    const F = fold((j / M) * TAU);
    Av[j] = A;
    Fv[j] = F;
    Q[j * 2] = P[j * 2]! + dx * A * F;
    Q[j * 2 + 1] = P[j * 2 + 1]! + dy * A * F;
  }
  // the scalloped hem's outward normals (each fold's sides face apart)
  const N2 = new Float64Array(M * 2);
  for (let j = 0; j < M; j++) {
    const a = ((j - 1 + M) % M) * 2;
    const c = ((j + 1) % M) * 2;
    const tx = Q[c]! - Q[a]!;
    const ty = Q[c + 1]! - Q[a + 1]!;
    let nx = ty;
    let ny = -tx;
    if (nx * D[j * 2]! + ny * D[j * 2 + 1]! < 0) {
      nx = -nx;
      ny = -ny;
    }
    const d = Math.hypot(nx, ny) || 1;
    N2[j * 2] = nx / d;
    N2[j * 2 + 1] = ny / d;
  }
  // the cloth's rows smoothed round like the rim (the last row is the rim itself)
  const rowsC = p.cloth ? p.cloth.map((row) => closedCurve(row, M)) : null;
  const V0 = p.clothV;
  /** A point of the bell at ring v (0 the waist, 1 the hem) and column j: down the cloth's column when it runs as
   *  cloth (so the cloth bends and lags along its length), else straight in from the rim. */
  /** R5.3: how high the skirt's cloth is at `ve` of the way out from the body to a full hem on the ground: tucked up
   *  under the chest inside the waist ring, then falling as a bell, steep off the waist and flaring to the hem. A
   *  shorter piece ends short of 1, so its hem hangs above the ground. */
  const skirtH = (ve: number) => {
    if (!leaned) return 0;
    if (ve <= V0) return HEIGHTS.waist + 0.1 * (1 - ve / V0);
    return HEIGHTS.waist * Math.pow(1 - Math.min(1, (ve - V0) / (1 - V0)), 1.3);
  };
  const bellAt = (j: number, v: number, scale = 1, ve = v * scale): [number, number] => {
    const bl = smooth(0.15, 1, v);
    const ox = (Q[j * 2]! - P[j * 2]!) * bl;
    const oy = (Q[j * 2 + 1]! - P[j * 2 + 1]!) * bl;
    const h = skirtH(ve);
    const lx = UX * h;
    const ly = UY * h;
    if (!rowsC) {
      const qx = P[j * 2]! + ox;
      const qy = P[j * 2 + 1]! + oy;
      return [cx + (qx - cx) * v * scale * BK + lx, cy + (qy - cy) * v * scale * BK + ly];
    }
    let px: number;
    let py: number;
    if (v <= V0) {
      const r0 = rowsC[0]!;
      const t = v / V0;
      px = cx + (r0[j * 2]! - cx) * t;
      py = cy + (r0[j * 2 + 1]! - cy) * t;
    } else if (v >= 1) {
      const last = rowsC[rowsC.length - 1]!;
      px = cx + (last[j * 2]! - cx) * v;
      py = cy + (last[j * 2 + 1]! - cy) * v;
    } else {
      const f = ((v - V0) / (1 - V0)) * (rowsC.length - 1);
      const r = Math.min(rowsC.length - 2, Math.floor(f));
      const t = f - r;
      const a = rowsC[r]!;
      const b2 = rowsC[r + 1]!;
      px = a[j * 2]! + (b2[j * 2]! - a[j * 2]!) * t;
      py = a[j * 2 + 1]! + (b2[j * 2 + 1]! - a[j * 2 + 1]!) * t;
    }
    px += ox;
    py += oy;
    return [cx + (px - cx) * scale * BK + lx, cy + (py - cy) * scale * BK + ly];
  };
  /** The bell's surface normal there: out and down near the waist, flaring up toward the hem; the folds' sides. */
  const bellNormal = (j: number, v: number): [number, number, number] => {
    const bl = smooth(0.1, 1, v);
    const hx = D[j * 2]! * (1 - bl) + N2[j * 2]! * bl;
    const hy = D[j * 2 + 1]! * (1 - bl) + N2[j * 2 + 1]! * bl;
    return [hx, hy, 0.26 + 0.56 * Math.pow(v, 1.4)];
  };

  // ── the shadow on the ground, soft ──
  {
    const black = [0, 0, 0];
    const sx = p.shadow.x;
    const sy = p.shadow.y;
    // (R5.3: leaned, a figure with no robe to the ground stands on its own feet's shadow, not its hem's: drawn in
    // under the feet)
    const bare = o.innerRobe === false ? leanIn : 0;
    const fx = ((p.feet[0]![0] + p.feet[1]![0]) / 2) * 0.7;
    const fy = (p.feet[0]![1] + p.feet[1]![1]) / 2;
    const ox = cx + (fx - cx) * bare;
    const oy = cy + (fy - cy) * bare;
    const sk = 0.95 * BK * (1 - 0.4 * bare);
    b.grid(M + 1, 3, REGION.flat, (i, j, out, k) => {
      const jj = i % M;
      const r = [0, 0.9, 1.12][j]!;
      put(
        out,
        k,
        ox + sx + (P[jj * 2]! - cx) * r * sk,
        oy + sy + (P[jj * 2 + 1]! - cy) * r * sk,
        0,
        0,
        black,
        j === 2 ? 0 : p.shadow.alpha * (j === 0 ? 1.15 : 0.85),
      );
    });
  }

  // from here on every part gets its ink line
  inkOn = true;

  // (R5.3: the flat rig steps a foot far out so it shows past the hem; leaned, the leg shows, so the step is its real
  // length)
  const feet = p.feet.map(([x, y]): [number, number] => [
    0.04 + (x - 0.04) * (1 - 0.3 * leanIn),
    y,
  ]);
  // ── the legs: drawn first, so a long robe covers them and a short one, a slit or a split shows them. Each leg
  // its own (trousers, shorts, a bare leg; a boot up from the foot), so the two can differ ──
  const paintLegs = () => {
    if (!o.legs) return;
    /** R5.3: a leg is a thigh and a shin: the hip, the knee a little forward of the line between, the ankle behind
     *  the foot's middle; leaned, each at its own height. */
    const KNEE = 0.48;
    const ANKLE = 0.07;
    const hx = cx + 0.03;
    const mids: number[] = [];
    for (let s = 0; s < 2; s++) {
      const wear = o.legs[s]!;
      const side = s === 0 ? 1 : -1;
      const [fx, fy] = feet[s]!;
      const hy = side * (0.085 + 0.012 * leanIn);
      const ax = fx - 0.035 * leanIn;
      const kx = (hx + ax) / 2 + 0.05 * leanIn;
      const ky = (hy + fy) / 2;
      const wide = wear.wide ?? 1;
      const at = (t: number): [number, number] => {
        const up = t < 0.5;
        const f = up ? t / 0.5 : (t - 0.5) / 0.5;
        const x = up ? hx + (kx - hx) * f : kx + (ax - kx) * f;
        const y = up ? hy + (ky - hy) * f : ky + (fy - ky) * f;
        const h = Math.max(
          0,
          up ? HEIGHTS.hip + (KNEE - HEIGHTS.hip) * f : KNEE + (ANKLE - KNEE) * f,
        );
        return [x + UX * h, y + UY * h];
      };
      mids.push(...at(0.3));
      const leg = (
        t0: number,
        t1: number,
        col: number,
        region: number,
        w0: number,
        w1: number,
        piece?: SheetPiece,
      ) => {
        const pts: number[] = [];
        for (let i = 0; i <= 6; i++) pts.push(...at(t0 + ((t1 - t0) * i) / 6));
        if (piece !== undefined && wears(piece))
          band(pts, w0, w1, col, SHEET[piece], { round: 1, shine: 0.05, tight: 10, sheet: 'v' });
        else band(pts, w0, w1, col, region, { round: 1, shine: 0.05, tight: 10, vRep: 2 });
      };
      const cloth2 = CLOTH[o.cloth];
      // (from above a trouser leg is drawn wide to show past the hem; leaned, it is a leg's width, tapering)
      const th = (0.17 - 0.02 * leanIn) * wide;
      const sh = (0.13 - 0.03 * leanIn) * wide;
      // the thigh, the shin, then the boot over the shin
      if (wear.kind === 'bare') leg(0, 1, SKIN, REGION.flat, 0.13, 0.09);
      else if (wear.kind === 'shorts') {
        leg(0.35, 1, SKIN, REGION.flat, 0.11, 0.09);
        leg(0, 0.45, wear.col, cloth2, th, th * 0.9, 'trousers');
      } else leg(0, 1, wear.col, cloth2, th, sh, 'trousers');
      if (wear.boot !== undefined)
        leg(
          1 - (wear.bootTo ?? 0.45),
          1.02,
          wear.boot,
          REGION.flat,
          0.12,
          0.11 - 0.01 * leanIn,
          'boot',
        );
    }
    if (leaned) {
      // the dark between the thighs, so two legs read as two; then the hips they hang from
      const mx = (mids[0]! + mids[2]!) / 2;
      const my = (mids[1]! + mids[3]!) / 2;
      b.blob(mx, my, 0.14, 0.035, Math.atan2(-UY, -UX), 0x000000, 0.45 * leanIn);
      const w0 = o.legs[0]!;
      const hipCol = w0.kind === 'bare' ? o.robe : w0.col;
      dome(hx + UX * HEIGHTS.hip, UY * HEIGHTS.hip, 0.1, 0.165, 0, hipCol, CLOTH[o.cloth], {
        shine: 0.04,
        tight: 8,
        flat: 0.2,
        uRep: 3,
        vRep: 0.6,
      });
    }
  };

  // ── the feet ──
  // a foot stepping out ahead is hidden under the robe's front (the sheet's view is from behind the shoulders)
  const hemFront = 0.3 * o.front * 0.8;
  const paintFeet = () => {
    for (const [fx0, fy0] of feet) {
      // (a fighter in trousers shows its feet: no robe to hide them)
      const hidden = o.innerRobe !== false;
      let fx = hidden ? Math.min(fx0, hemFront) : fx0;
      let fy = fy0;
      // and any foot stays under the robe whichever way it steps: walking backward the hem streams ahead and its back
      // pulls in, so a foot stepping back would show bare (Jan: "the legs suddenly start showing")
      const dx = fx - cx;
      const dy = fy - cy;
      const d = Math.hypot(dx, dy);
      if (hidden && d > 1e-6) {
        let best = 0;
        let bd = -2;
        for (let j = 0; j < M; j++) {
          const k = (D[j * 2]! * dx + D[j * 2 + 1]! * dy) / d;
          if (k > bd) {
            bd = k;
            best = j;
          }
        }
        const r = Math.hypot(P[best * 2]! - cx, P[best * 2 + 1]! - cy) * 0.82 * BK - 0.09;
        if (d > r) {
          const s = Math.max(0, r) / d;
          fx = cx + dx * s;
          fy = cy + dy * s;
        }
      }
      dome(fx, fy, 0.09, 0.048, 0, SHOE, REGION.flat, { shine: 0.25, tight: 12, flat: 0.3 });
    }
  };
  // (R5.3: from above a foot lies over its leg's end; leaned, the shin comes down onto the foot)
  if (leaned) {
    paintFeet();
    paintLegs();
  } else {
    paintLegs();
    paintFeet();
  }

  // ── the robe: a dark inner robe, then separate panels over it, each its own piece of cloth (a review of the last
  // pass: "the character still reads as one continuous curtain"). The panels differ in width, length and hem (pointed,
  // rounded, cut on a slant), fan out to the sides as well as back, and overlap; the inner robe shows dark in the
  // notches between their hems. Each panel is lit as its own curved sheet, and casts a soft shadow on what it lies
  // over, so the shading says which piece is on top ──
  const robe = rgb(o.robe);
  const inner = rgb(o.inner);
  const under =
    o.under !== undefined
      ? rgb(o.under)
      : mix(robe, [robe[0] * 0.6, robe[1] * 0.66, robe[2] * 0.8], 0.85);
  const sheer = o.cloth === 'silk';
  const dark: [number, number, number] = [under[0] * 0.5, under[1] * 0.53, under[2] * 0.62];
  /** How far the robe spreads out to the sides, on top of its train behind. */
  const SPREAD = 0.2;
  /** A point of the robe between columns (jf fractional), at ring v, the bell scaled, drawn out behind and aside. */
  const reach = (jf: number, v: number, scale: number, train: number): [number, number] => {
    const j0 = Math.floor(jf);
    const f = jf - j0;
    const a = ((j0 % M) + M) % M;
    const c = (a + 1) % M;
    const dx = D[a * 2]! * (1 - f) + D[c * 2]! * f;
    const dy = D[a * 2 + 1]! * (1 - f) + D[c * 2 + 1]! * f;
    const k =
      scale *
      (1 +
        train * TK * Math.pow(Math.max(0, -dx), 1.5) +
        SPREAD * Math.abs(dy) * smooth(0.3, 1, v));
    const [x0, y0] = bellAt(a, v, k, v * scale);
    const [x1, y1] = bellAt(c, v, k, v * scale);
    return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
  };
  /** The column facing a direction (0 ahead, π behind, positive toward +y). */
  const facing = (ang: number) => {
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    let best = 0;
    let bd = -2;
    for (let j = 0; j < M; j++) {
      const d = D[j * 2]! * ux + D[j * 2 + 1]! * uy;
      if (d > bd) {
        bd = d;
        best = j;
      }
    }
    // between columns, so a panel slides round as the body turns instead of stepping column to column (Jan: "a little
    // twitchy, especially when turning to face the cursor")
    const at = (j: number) => {
      const k = ((j % M) + M) % M;
      return D[k * 2]! * ux + D[k * 2 + 1]! * uy;
    };
    const a = at(best - 1);
    const c = at(best + 1);
    const den = a - 2 * bd + c;
    return best + (den < -1e-9 ? clamp((0.5 * (a - c)) / den, -0.5, 0.5) : 0);
  };
  /** A column's value between columns (a fractional j, wrapping). */
  const lerpCol = (arr: Float64Array, jf: number) => {
    const j0 = Math.floor(jf);
    const f = jf - j0;
    const a = ((j0 % M) + M) % M;
    return arr[a]! * (1 - f) + arr[(a + 1) % M]! * f;
  };
  /** The nearest column to a fractional one. */
  const lerpColIndex = (jf: number) => ((Math.round(jf) % M) + M) % M;
  // the inner robe: whole, dark, plain (none at all over trousers: a split robe or a jacket shows the legs)
  if (o.innerRobe !== false) {
    const pInner = wears('inner');
    const len = o.innerRobe?.length ?? 1.02;
    const skirt = o.innerRobe?.col !== undefined ? rgb(o.innerRobe.col) : dark;
    const R = [0, 0.3, 0.55, 0.75, 0.9, 1, 1.03];
    b.grid(M + 1, R.length, pInner ? SHEET.inner : cloth, (i, j, out, k) => {
      const jj = i % M;
      const v = R[j]!;
      const vv = Math.min(1, v);
      const [x, y] = reach(jj, v, len, 0.45);
      const [hx, hy, nz] = bellNormal(jj, vv);
      const c = lit(pInner ? PAINT_UNDER : skirt, hx, hy, nz, 0.03, 10);
      fl[0] = (i / M) * FOLDS_ROUND * Math.PI * 2;
      fl[1] = vv;
      fl[2] = Math.atan2(D[jj * 2]!, -D[jj * 2 + 1]!);
      fl[3] = foldK * 0.8;
      if (pInner) put(out, k, x, y, i / M, vv, c, v > 1 ? 0 : 1);
      else put(out, k, x, y, (i / M) * 10, vv * 3, c, v > 1 ? 0 : 1);
    });
  }
  // the panels, as the outfit lists them (outfits.ts, PanelSpec): each hangs from its own direction, its own width and
  // length, its hem cut its own way; the edges ripple and the hem rolls over to show its underside (Jan, on Sol's
  // scholar: the edges shouldn't be flat)
  const rip = o.ripple ?? RIPPLE[o.cloth];
  // the waves come only where the cloth is pushed together and folds (Jan: "cloth makes those waves cuz of folding, not
  // staying in those shapes always"): where the hem is crowded in (walking backward, turning, a sleeve or the wind
  // pressing it) it ripples and rolls over; where it hangs free or is drawn out, it lies flat
  const flow = 0;
  const ripAmp = rip.amp;
  const V = [0.06, 0.22, 0.42, 0.6, 0.75, 0.85, 0.92, 0.96, 0.985, 1, 1.02];
  /** How many tiers a panel hangs in. */
  const tiersOf = (spec: PanelSpec) =>
    Math.max(1, spec.tiers ?? (spec.col !== undefined ? 1 : TIERS[o.cloth]));
  /** R4.3: tier `tier` of `tiers` (0 the longest, lowest). */
  const panel = (
    spec: PanelSpec,
    col: [number, number, number],
    alpha: number,
    seed0: number,
    tier = 0,
    tiers = 1,
  ) => {
    const seed = seed0 + tier * 5.3;
    /** Shade on the tiers below the top one: they sit under it. */
    const sunk = tiers > 1 ? 0.88 + (0.12 * tier) / (tiers - 1) : 1;
    const jc = facing((spec.at / 180) * Math.PI);
    const cols = (spec.width / 360) * M * 0.5;
    /** The waves across this panel, and the columns it needs to draw them. */
    const waves = rip.round !== undefined ? (spec.width / 360) * rip.round : rip.count;
    const nU = clamp(Math.ceil(waves * 5), 14, 40);
    const U: number[] = [-1.08];
    for (let i = 0; i <= nU; i++) U.push(-1 + (2 * i) / nU);
    U.push(1.08);
    const piece = SHEET[pieceOf(spec)];
    const pPanel = wears(pieceOf(spec));
    /** The folds across this panel (s runs u × ridges), and whether it's sheer gauze. */
    const ridges = Math.max(2, (spec.width / 360) * FOLDS_ROUND) * Math.PI;
    const gauze =
      foldK > 0 && (spec.alpha !== undefined ? spec.alpha < 1 : sheer && !spec.inner) ? 1 : 0;
    const { hem, depth } = spec;
    const len = spec.length * (1 - TIER_STEP * tier);
    const train = (spec.train ?? 0) * (1 - 0.22 * tier);
    const always = rip.always ?? 0;
    const lobeAmp = rip.lobe ?? 0;
    /** The outline's broad lobes at u: each tier and each figure hangs its own way. */
    const lobe = (u: number) => {
      const th = ((jc + u * cols) / M) * TAU;
      const ph = p.seed * 2.39 + tier * 1.7;
      return 0.6 * Math.sin(3 * th + ph) + 0.4 * Math.sin(5 * th + ph * 1.9 + 1.3);
    };
    // the column order runs one way or the other round the body: a slanted hem is longer on its side toward the back
    const jr = Math.round(jc);
    const tx = D[((jr + 1) % M) * 2]! - D[((jr - 1 + M) % M) * 2]!;
    const ty = D[((jr + 1) % M) * 2 + 1]! - D[((jr - 1 + M) % M) * 2 + 1]!;
    const tl = Math.hypot(tx, ty) || 1;
    const backward = tx / tl < 0 ? 1 : -1;
    /** Which way u runs across the panel, on the ground (the folds tilt that way). */
    const acrossAng = Math.atan2(ty, tx);
    const hemAt = (u: number) =>
      hem === 'point'
        ? depth * (Math.pow(1 - Math.min(1, Math.abs(u)), 1.4) - 0.35)
        : hem === 'round'
          ? depth * (Math.sqrt(Math.max(0, 1 - u * u)) - 0.6)
          : hem === 'torn'
            ? depth *
              (0.6 * Math.abs(Math.sin(u * 9.3 + seed)) +
                0.4 * Math.abs(Math.sin(u * 23.1 + seed * 3)) -
                0.5)
            : depth * u * backward;
    /** How folded the cloth is at u: 0 hanging free, 1 crowded right in (the bell's own crowding there). */
    const crowded = (u: number) => smooth(0.03, 0.055, lerpCol(Av, jc + u * cols));
    /** How much the hem ruffles at u: silk always some, and every cloth deeper where it folds. */
    const folded = (u: number) => always + (1 - always) * crowded(u);
    /** The hem's wave at u: up to 1 at a crest, where the cloth rolls over most; two sizes of wave, so no two
     *  ruffles match. */
    const wave = (u: number) =>
      (0.68 * Math.sin(u * waves * Math.PI + seed * 2.7 + flow) +
        0.32 * Math.sin(u * waves * Math.PI * 1.83 + seed * 4.1)) *
      folded(u);
    /** How far up from the hem the ruffle's flutes run. */
    const fluteFrom = always > 0 ? 0.5 : 0.72;
    const pointAt = (u: number, v: number, grow: number): [number, number] => {
      const uc = clamp(u, -1, 1);
      // the sides waver down their length, more toward the hem
      const sideWave =
        Math.sign(u) *
        smooth(0.7, 1, Math.abs(u)) *
        rip.amp *
        2.5 *
        folded(u) *
        v *
        Math.sin(v * 7 + seed * 1.9 + flow * 0.8);
      const w = cols * (1.2 - 0.55 * Math.min(1, v)) * grow;
      const lenK =
        len *
        (1 +
          hemAt(uc) * smooth(0.5, 1, v) +
          ripAmp * wave(uc) * smooth(fluteFrom, 1, v) +
          lobeAmp * lobe(uc) * smooth(0.35, 1, v)) *
        (grow > 1 ? 1.015 : 1);
      return reach(jc + (u + sideWave) * w, v, lenK, train);
    };
    // its shadow on what lies under it, thrown away from the light
    const sx = -p.lx * 0.045;
    const sy = -p.ly * 0.045;
    const black = [0, 0, 0];
    // (a shadow is soft: half the hem's columns draw it, and a sheer tier's only the rows near its hem, where it
    // shows; R4.3's tiers made the skirt's shadows a third of a figure's work)
    const US = U.filter((_, i) => i % 2 === 0 || i === U.length - 1);
    const VS = always > 0 ? [0.55, 0.75, 0.9, 0.97, 1.02] : V;
    b.grid(US.length, VS.length, REGION.flat, (i, j, out, k) => {
      const u = US[i]! * 1.06;
      const v = VS[j]!;
      const [x, y] = pointAt(u, v, 1.08);
      const edge = i === 0 || i === US.length - 1 || j === VS.length - 1 || (always > 0 && j === 0);
      // a sheer tier throws a faint shadow, and only from near its hem: the cloth over the one under it lets light by
      const shade = always > 0 ? 0.3 * smooth(0.55, 0.92, v) : 0.6 * smooth(0.1, 0.5, v);
      put(out, k, x + sx, y + sy, 0, 0, black, edge ? 0 : shade * alpha);
    });
    /** The panel's normal at (u, v): a curved sheet, lit along one side and shaded along the other, one soft fold
     *  down it, and the ripple's waves turning toward and away from the light along the hem. */
    const normal = (u: number, vv: number): [number, number, number] => {
      const jj = ((Math.round(jc + u * cols) % M) + M) % M;
      const fold = 0.35 * Math.sin(u * Math.PI * 1.4 + seed);
      const ripple =
        0.9 *
        Math.cos(u * waves * Math.PI + seed * 2.7 + flow) *
        folded(u) *
        smooth(fluteFrom, 1, vv);
      const across = clamp(u * 1.3 + fold + ripple, -1.6, 1.6);
      const out1 = 0.35 + 0.65 * vv;
      return [
        D[jj * 2]! * out1 + (tx / tl) * across,
        D[jj * 2 + 1]! * out1 + (ty / tl) * across,
        clamp(0.18 + 0.4 * Math.pow(vv, 1.2) - 0.12 * u * u, 0.08, 0.95),
      ];
    };
    b.grid(U.length, V.length, pPanel ? piece : cloth, (i, j, out, k) => {
      const u = U[i]!;
      const v = V[j]!;
      const vv = Math.min(1, v);
      const [x, y] = pointAt(u, v, 1);
      const [hx, hy, nz] = normal(u, vv);
      const c = lit(pPanel ? PAINT_OVER : col, hx, hy, nz, sheer ? 0.22 : 0.05, 10);
      // tucked under the waist it goes darker
      // and a sheer hem catches the light along its very edge
      const ao =
        (0.72 + 0.28 * smooth(0, 0.45, vv)) *
        sunk *
        (1 + (always > 0 ? 0.25 : 0) * smooth(0.95, 0.99, vv));
      fl[0] = u * ridges + seed * 7;
      fl[1] = vv;
      fl[2] = acrossAng;
      fl[3] = foldK + 10 * gauze;
      c[0]! *= ao;
      c[1]! *= ao;
      c[2]! *= ao;
      const edge = i === 0 || i === U.length - 1 || j === V.length - 1;
      // only the lowest tier carries the painted motifs and hem band: the ones over it are cut from the plain cloth
      const pv = ((vv - V[0]!) / (1 - V[0]!)) * (tier === 0 ? 1 : PLAIN_TO);
      if (pPanel) put(out, k, x, y, (u + 1) / 2, pv, c, edge ? 0 : alpha);
      else put(out, k, x, y, (jc / M) * 10 + u * 1.2 + seed, vv * 3, c, edge ? 0 : alpha);
    });
    // the hem rolled over: a strip of the cloth's underside turned up along it, widest at each wave's crest, its
    // crease catching the light
    if (rip.roll > 0) {
      const R = [0, 0.35, 1];
      const underTint = pPanel
        ? PAINT_UNDERSIDE
        : mix(col, [col[0] * 0.55, col[1] * 0.58, col[2] * 0.66], 0.8);
      b.grid(U.length - 2, R.length, pPanel ? piece : cloth, (i, j, out, k) => {
        const u = U[i + 1]!;
        const r = R[j]!;
        const crest = Math.max(0, wave(u));
        const base = foldK > 0 && sheer ? 0.5 : 0.25;
        const tw = rip.roll * (base + (1 - base) * crest) * smooth(0, 0.25, 1 - Math.abs(u));
        const v = 1 - r * tw;
        const [x, y] = pointAt(u, v, 1);
        const [hx, hy] = normal(u, 1);
        // the crease faces up into the light; the turned-back cloth faces out and down
        const c = lit(underTint, hx, hy, r === 0 ? 0.75 : 0.3, sheer ? 0.3 : 0.05, 10);
        if (r === 0) {
          c[0] = Math.min(1, c[0]! * 1.18);
          c[1] = Math.min(1, c[1]! * 1.18);
          c[2] = Math.min(1, c[2]! * 1.18);
        }
        const a = r === 1 || tw < 0.004 ? 0 : alpha * (r === 0 ? 0.95 : 0.9);
        fl[0] = u * ridges + seed * 7;
        fl[1] = 1;
        fl[2] = acrossAng;
        fl[3] = foldK * 0.6;
        const pv = (1 - r * 0.12) * (tier === 0 ? 1 : PLAIN_TO);
        if (pPanel) put(out, k, x, y, (u + 1) / 2, pv, c, a);
        else put(out, k, x, y, (jc / M) * 10 + u * 1.2 + seed, 2.9 + r * 0.1, c, a);
      });
    }
  };
  {
    const a = sheer ? 0.94 : 1;
    // from the front round to the back, so the pieces behind (nearest the eye) lie over the ones before them
    const specs = o.panels ?? PANELS;
    // R4.3: tier by tier, the longest first all the way round, so each shorter tier lies whole over the one under it
    const most = specs.reduce((n, s) => Math.max(n, tiersOf(s)), 1);
    for (let back = most - 1; back >= 0; back--)
      specs.forEach((s, i) => {
        const n = tiersOf(s);
        // a panel in fewer tiers joins the last rounds, so its top lies with the others' tops
        const tier = n - 1 - back;
        if (tier < 0) return;
        // R5.3: within a tier, the far side from the eye first, so the near side's panels lie over it
        const ang = (s.at / 180) * Math.PI;
        b.layer(
          LAYER.panels +
            (most - 1 - back) +
            (leaned ? 0.45 * (near(Math.cos(ang), Math.sin(ang)) + 1) : 0),
        );
        panel(
          s,
          s.col !== undefined ? rgb(s.col) : s.inner ? inner : mix(robe, under, s.tone ?? 0),
          (s.inner ? 1 : a) * (s.alpha ?? 1),
          0.3 + i * 1.37,
          tier,
          n,
        );
      });
  }
  b.layer(LAYER.hem);
  // the embroidery over the lower robe and its hem band, then the side's edge
  const hemBand = (
    scale: number,
    from: number,
    j0: number,
    j1: number,
    emb: number | undefined,
  ) => {
    if (emb !== undefined) {
      const g = rgb(emb);
      const rows = [from, from + (1 - from) * 0.35, from + (1 - from) * 0.7, 1];
      b.grid(j1 - j0 + 1, rows.length, REGION.embroidery, (i, j, out, k) => {
        const jj = (j0 + i) % M;
        const v = rows[j]!;
        const [x, y] = bellAt(jj, v, scale);
        const [hx, hy, nz] = bellNormal(jj, v);
        const c = lit(g, hx, hy, nz, 0.55, 22);
        put(out, k, x, y, ((j0 + i) / M) * 5, j / (rows.length - 1), c, 1);
      });
    }
    const t3 = rgb(p.trim);
    const rows = [0.972, 0.978, 1, 1.012];
    b.grid(j1 - j0 + 1, rows.length, REGION.fret, (i, j, out, k) => {
      const jj = (j0 + i) % M;
      const v = rows[j]!;
      const [x, y] = bellAt(jj, v, scale);
      const [hx, hy, nz] = bellNormal(jj, Math.min(1, v));
      const c = lit(t3, hx, hy, nz + 0.1, 0.2, 14);
      put(out, k, x, y, ((j0 + i) / M) * 24, (j / 3) * 0.12, c, j === 0 || j === 3 ? 0 : 1);
    });
  };

  // an open outer coat over the back and sides, open at the front
  if (o.coat !== undefined) {
    const j0 = Math.ceil((Math.acos(0.3) / TAU) * M);
    const j1 = M - j0;
    const coat = rgb(o.coat);
    const rows = [0.18, 0.4, 0.6, 0.75, 0.87, 0.95, 1];
    const scale = 0.95;
    b.grid(j1 - j0 + 1, rows.length, CLOTH.brocade, (i, j, out, k) => {
      const jj = j0 + i;
      const v = rows[j]!;
      const [x, y] = bellAt(jj, v, scale);
      const [hx, hy, nz] = bellNormal(jj, v);
      const c = lit(coat, hx, hy, nz, 0.06, 10);
      const valley = Math.max(0, -Fv[jj]!) * (Av[jj]! / 0.04) * v;
      const ao = 1 - 0.3 * valley;
      c[0]! *= ao;
      c[1]! *= ao;
      c[2]! *= ao;
      // its open front edges fade, as the hem does
      const edge = Math.min(i, j1 - j0 - i);
      put(out, k, x, y, (jj / M) * 10, v * 3, c, edge === 0 ? 0.0 : 1);
    });
    hemBand(scale, 0.8, j0, j1, emb);
  }

  gear('hips');

  // ── the arms and sleeves: a sleeved arm is a wide fall of cloth from the shoulder to the cuff, wrapped round the
  // arm and dropping to its outer edge (the springs'); a bare arm is a tube ──
  /** Whether the arm on side s wears a sleeve (an outfit may bare one arm and sleeve the other). */
  const sleevedAt = (s: number) => o.sleeves * (o.sleeveSides?.[s] ?? 1) > 0.05;
  const sleeveSize = (s: number) => o.sleeves * (o.sleeveSides?.[s] ?? 1);
  const sleeve = rgb(o.sleeve);
  const hands: [number, number, number, number][] = [];
  const pSleeve = wears('sleeve');
  const sleeveRip = o.ripple ?? RIPPLE[o.cloth];
  /** R5.3: whether the arm on side s is on the far side of the body from the eye (it lies under the trunk). */
  const armFar = (s: number) => leaned && near(0, s === 0 ? 1 : -1) < FAR;
  for (let s = 0; s < 2; s++) {
    b.layer(armFar(s) ? LAYER.farArm : LAYER.arm);
    const j = p.joints[s]!;
    const fa = Math.atan2(j.hy - j.ey, j.hx - j.ex);
    // the hand comes out of the cuff a little past the wrist
    hands.push([j.hx + Math.cos(fa) * 0.025, j.hy + Math.sin(fa) * 0.025, fa, s]);
    // the arm's (or its sleeve's) shadow on what lies under it
    const line = p.sleeveLines[s]!;
    const sleeved = sleevedAt(s);
    const [sx0, sy0, , , sx2, sy2] = sleeved ? line : [j.ex, j.ey, 0, 0, j.hx, j.hy];
    const sideOut = sleeved ? (s === 0 ? 1 : -1) * 0.06 : 0;
    b.blob(
      (sx0! + sx2!) / 2 - p.lx * 0.05,
      (sy0! + sy2!) / 2 + sideOut - p.ly * 0.05,
      Math.hypot(sx2! - sx0!, sy2! - sy0!) * 0.65 + 0.08,
      sleeved ? 0.17 * Math.min(1.3, sleeveSize(s)) : p.armW * 1.4,
      Math.atan2(sy2! - sy0!, sx2! - sx0!),
      0x000000,
      0.3 * (1 - 0.65 * leanIn),
    );
    if (!sleeved) continue;
    const side = s === 0 ? 1 : -1;
    const O = p.sleeves[s]!;
    // the inner edge runs along the arm; the outer from just off the shoulder through the springs to the cuff
    const inner = along(openCurve(p.sleeveLines[s]!, 4));
    // (R5.3: leaned, the cloth off the shoulder falls from it, as the rest of the hanging edge does)
    const off = 0.15 * Math.min(1.3, sleeveSize(s));
    const kp = p.keep ?? 1;
    const fall = leaned ? off * Math.sqrt(Math.max(0, 1.35 * 1.35 - kp * kp)) : 0;
    const shoulderOut = [j.sx - 0.01 - UX * fall, j.sy + side * off * kp - UY * fall];
    // a bell sleeve: the outer edge runs on past the last spring, so the cuff is a broad mouth, not a point
    const end = [(O[4]! + line[4]!) / 2 - 0.09 * (p.keep ?? 1), (O[5]! + line[5]!) / 2];
    const outer = along(openCurve([...shoulderOut, ...O, ...end], 4));
    /** The most a wing's fan adds past the springs' edge: by the sleeve's size, not by how far a sudden move has
     *  thrown the edge (stretching that with the fan drew the cloth folded back on itself). */
    const fanMost = 0.2 * Math.min(1.6, sleeveSize(s));
    const at = (t: number, w: number): [number, number] => {
      const [ix, iy] = inner(t);
      const [ox, oy] = outer(t);
      if (w <= 1) return [ix + (ox - ix) * w, iy + (oy - iy) * w];
      const dl = Math.hypot(ox - ix, oy - iy) || 1;
      const k = 1 + (Math.min(dl, fanMost) * (w - 1)) / dl;
      return [ix + (ox - ix) * k, iy + (oy - iy) * k];
    };
    // the sleeve's own shadow on the robe, thrown away from the light, so white over white still reads as two pieces
    // (R5.3: leaned, a hanging sleeve stands off the skirt with air under it, so its shadow there is faint)
    const airy = 1 - 0.65 * leanIn;
    {
      const black = [0, 0, 0];
      const TT = [0, 0.2, 0.4, 0.6, 0.8, 1, 1.04];
      const WW = [-0.2, -0.1, 0.3, 0.7, 1.05, 1.15];
      const ox = -p.lx * 0.05 - 0.02;
      const oy = -p.ly * 0.05 + side * 0.02;
      b.grid(WW.length, TT.length, REGION.flat, (wi, ti, out, k) => {
        const [x, y] = at(Math.min(1, TT[ti]!), WW[wi]!);
        const edge = wi === 0 || wi === WW.length - 1 || ti === 0 || ti === TT.length - 1;
        put(out, k, x + ox, y + oy, 0, 0, black, edge ? 0 : 0.5 * airy);
      });
    }
    // the recess under the arm: a narrow dark gap where the sleeve's inner edge meets the body and robe
    {
      const black = [0, 0, 0];
      const across = [-1, -0.4, 0, 0.4, 1];
      const TT = [0.08, 0.25, 0.45, 0.65, 0.85, 1];
      b.grid(across.length, TT.length, REGION.flat, (ai, ti, out, k) => {
        const t = TT[ti]!;
        const [x, y] = at(t, -0.06 + across[ai]! * 0.12);
        const a = Math.abs(across[ai]!) === 1 || ti === 0 ? 0 : 0.55 * (1 - 0.4 * t) * (1 - leanIn);
        put(out, k, x, y, 0, 0, black, a);
      });
    }
    // R4.3: a wide silk sleeve spreads like a wing (Jan's concepts): its hanging edge fans out past the springs, more
    // toward the cuff, ruffles all along, and hangs in tiers, the longest under; the other cloths keep the one fall
    const wing = sleeveRip.always !== undefined ? clamp((sleeveSize(s) - 0.7) * 0.9, 0, 0.8) : 0;
    const sTiers = wing > 0.15 ? Math.min(3, TIERS[o.cloth]) : 1;
    const T =
      wing > 0
        ? [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 0.94, 1]
        : [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1];
    const W =
      wing > 0
        ? [
            -0.12, -0.06, 0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.87, 0.94,
            1, 1.06,
          ]
        : [-0.12, -0.06, 0, 0.1, 0.2, 0.4, 0.6, 0.78, 0.92, 1, 1.06];
    for (let tier = 0; tier < sTiers; tier++) {
      /** How far this tier's edge reaches (the top one the springs' own edge, each under it further out). */
      const reachK = 1 + wing * (0.35 + 0.3 * (sTiers - 1 - tier));
      const sunk = sTiers > 1 ? 0.88 + (0.12 * tier) / (sTiers - 1) : 1;
      const sAlpha = wing > 0 ? 0.93 : 1;
      /** The hanging edge's ruffle along the sleeve, as a share of its drop. */
      const ruffle = (t: number) =>
        wing > 0
          ? sleeveRip.amp *
            1.6 *
            (0.68 * Math.sin(t * 15 + s * 2.1 + tier * 3.3 + p.seed) +
              0.32 * Math.sin(t * 27 + s + tier * 1.9)) *
            smooth(0.05, 0.3, t)
          : 0;
      if (wing > 0) {
        // each tier's faint shadow on the one under it
        const black = [0, 0, 0];
        const ox = -p.lx * 0.03;
        const oy = -p.ly * 0.03;
        const WW = [0.5, 0.7, 0.9, 1, 1.08];
        b.grid(WW.length, T.length, REGION.flat, (wi, ti, out, k) => {
          const t = T[ti]!;
          const w = WW[wi]! * reachK * (1 + ruffle(t)) * (0.55 + 0.45 * smooth(0, 0.5, t));
          const [x, y] = at(t, w);
          const edge = wi === 0 || wi === WW.length - 1 || ti === 0 || ti === T.length - 1;
          put(out, k, x + ox, y + oy, 0, 0, black, edge ? 0 : 0.28);
        });
      }
      b.grid(W.length, T.length, pSleeve ? SHEET.sleeve : cloth, (wi, ti, out, k) => {
        const t = T[ti]!;
        const w = W[wi]!;
        // the fan opens along the sleeve: snug at the shoulder, full at the cuff
        const fan = w > 0 ? reachK * (0.55 + 0.45 * smooth(0, 0.5, t)) * (1 + ruffle(t) * w) : 1;
        let [x, y] = at(t, wing > 0 ? w * fan : w);
        const [ix, iy] = inner(t);
        const [ox, oy] = outer(t);
        let ax = ox - ix;
        let ay = oy - iy;
        const al = Math.hypot(ax, ay) || 1;
        ax /= al;
        ay /= al;
        const [gx, gy] = inner(Math.min(1, t + 0.05));
        const [g0x, g0y] = inner(Math.max(0, t - 0.05));
        const gl = Math.hypot(gx - g0x, gy - g0y) || 1;
        const ww = Math.max(0, w);
        if (wing > 0) {
          // the cuff's mouth: a broad curve longer toward the hanging edge, ruffled across like a skirt's hem
          const mouth =
            wing *
            (0.16 * Math.sin(Math.min(1, ww) * Math.PI * 0.75) +
              sleeveRip.amp *
                1.3 *
                (0.68 * Math.sin(ww * 13 + s * 1.3 + tier * 2.9 + p.seed * 1.7) +
                  0.32 * Math.sin(ww * 23 + tier))) *
            smooth(0.6, 1, t) *
            (1 + 0.5 * (sTiers - 1 - tier));
          x += ((gx - g0x) / gl) * mouth;
          y += ((gy - g0y) / gl) * mouth;
        }
        // folds run along the sleeve, deeper toward its hanging edge
        const f =
          Math.sin(ww * 7.5 + t * 3 + s * 1.7) * 0.55 * ww +
          (wing > 0
            ? 0.8 * Math.cos(t * 15 + s * 2.1 + tier * 3.3 + p.seed) * smooth(0.5, 1, ww)
            : 0);
        // over the arm the cloth faces up; inward of it, it rounds down the other way; outward it drops
        const hx0 = w < 0 ? -ax : ax;
        const hy0 = w < 0 ? -ay : ay;
        const hx = hx0 * Math.cos(f) + ((gx - g0x) / gl) * Math.sin(f);
        const hy = hy0 * Math.cos(f) + ((gy - g0y) / gl) * Math.sin(f);
        const nz = w < 0 ? 0.95 + w * 0.9 : clamp(0.95 - 0.7 * ww, 0.2, 0.95);
        const c = lit(
          pSleeve ? PAINT_OVER : sleeve,
          hx,
          hy,
          nz,
          o.cloth === 'silk' ? 0.14 : 0.04,
          9,
        );
        // the inside of the drop goes darker toward its edge (the cloth turning under)
        const ao =
          wing > 0
            ? (0.7 + 0.3 * smooth(-0.1, 0.18, w)) * sunk * (1 + 0.25 * smooth(0.9, 1, ww))
            : (1 - 0.18 * smooth(0.75, 1, ww)) * (0.62 + 0.38 * smooth(-0.1, 0.18, w));
        c[0]! *= ao;
        c[1]! *= ao;
        c[2]! *= ao;
        const a = w < -0.11 || w > 1.01 ? 0 : sAlpha;
        // a tier under the top one is cut from the cloth above the cuff's band
        const pt = tier === sTiers - 1 ? t : t * PLAIN_TO;
        if (pSleeve) put(out, k, x, y, (w + 0.12) / 1.13, pt, c, a);
        else put(out, k, x, y, (w + 0.3) * 1.2, t * 2.2, c, a);
      });
    }
    // R5.3: leaned, the arm shows inside its sleeve: a round of cloth from the shoulder down the arm to the cuff,
    // which the fall hangs from (from above the fall alone was the sleeve)
    if (leaned) {
      const sz = Math.min(1.4, sleeveSize(s));
      band(
        openCurve(p.sleeveLines[s]!, 4),
        0.118 + 0.015 * sz,
        0.1 + 0.04 * sz,
        o.sleeve,
        pSleeve ? SHEET.sleeve : cloth,
        {
          round: 1,
          shine: o.cloth === 'silk' ? 0.14 : 0.04,
          tight: 9,
          sheet: pSleeve ? 'v' : undefined,
          slice: [0.02, 0.32],
          vRep: 2,
          alpha: leanIn,
        },
      );
    }
    // the cuff: embroidery, then the side's edge
    const [cx0, cy0] = inner(0.9);
    const [cx1, cy1] = inner(1);
    const cgx = cx1 - cx0;
    const cgy = cy1 - cy0;
    // (a wing sleeve's cuff is its ruffled mouth: no straight band across it)
    if (wing > 0) continue;
    if (emb !== undefined) {
      const g = rgb(emb);
      const rows = [0.8, 0.87, 0.94, 1];
      b.grid(8, rows.length, REGION.embroidery, (wi, ti, out, k) => {
        const w = -0.26 + (wi / 7) * 1.26;
        const [x, y] = at(rows[ti]!, w);
        const c = lit(g, cgx, cgy, 0.62, 0.6, 18);
        put(out, k, x, y, w * 1.4, ti / 3, c, 1);
      });
    }
    const t3 = rgb(p.trim);
    b.grid(8, 3, REGION.fret, (wi, ti, out, k) => {
      const w = -0.26 + (wi / 7) * 1.26;
      const [x, y] = at([0.965, 0.99, 1.012][ti]!, w);
      const c = lit(t3, cgx, cgy, 0.65, 0.25, 14);
      put(out, k, x, y, w * 4, ti * 0.05, c, ti === 2 ? 0 : 1);
    });
  }

  // ── the drapes: cloth hung from the shoulders, not the waist (a cloak over both, a cape or a kasaya over one): its
  // top along the shoulders (to the nape when it's over one), its hem out on the robe's rim across the span it
  // covers, so it trails as the robe does ──
  for (const dr of o.drapes ?? []) {
    // (a cloak down a back turned from the eye hangs behind the body)
    const mid = ((dr.span[0] + dr.span[1]) / 360) * Math.PI;
    b.layer(leaned && near(Math.cos(mid), Math.sin(mid)) < FAR ? LAYER.behind : LAYER.drape);
    const pDrape = wears('drape');
    const nape: [number, number] = [p.tX - 0.07, p.tY];
    const sh = (s: number): [number, number] => [p.joints[s]!.sx - 0.02, p.joints[s]!.sy];
    const top: [number, number][] =
      dr.from === 'both'
        ? [sh(0), nape, sh(1)]
        : dr.from === 'right'
          ? [sh(0), nape]
          : [nape, sh(1)];
    const topAt = (u: number): [number, number] => {
      const f = u * (top.length - 1);
      const i = Math.min(top.length - 2, Math.floor(f));
      const t = f - i;
      return [
        top[i]![0] + (top[i + 1]![0] - top[i]![0]) * t,
        top[i]![1] + (top[i + 1]![1] - top[i]![1]) * t,
      ];
    };
    const a0 = (dr.span[0] / 180) * Math.PI;
    const a1 = (dr.span[1] / 180) * Math.PI;
    const j0 = facing(a0);
    let j1 = facing(a1);
    // the columns run the way the span does
    const step = a1 > a0 ? 1 : -1;
    const dirJ = facing(a0 + 0.05 * step) - j0;
    const sgn = ((dirJ + M / 2 + M) % M) - M / 2 >= 0 ? 1 : -1;
    let len = (j1 - j0) * sgn;
    while (len < 0) len += M;
    j1 = j0 + len * sgn;
    const seed = dr.span[0] * 0.13;
    const hemOf = (u: number) => {
      const w = u * 2 - 1;
      return dr.hem === 'torn'
        ? dr.depth *
            (0.6 * Math.abs(Math.sin(w * 9.3 + seed)) +
              0.4 * Math.abs(Math.sin(w * 23.1 + seed * 3)) -
              0.5)
        : dr.hem === 'point'
          ? dr.depth * (Math.pow(1 - Math.abs(w), 1.4) - 0.35)
          : dr.depth * (Math.sqrt(Math.max(0, 1 - w * w)) - 0.6);
    };
    const col = rgb(dr.col);
    const UU: number[] = [];
    for (let i = 0; i <= 16; i++) UU.push(i / 16);
    const VV = [0, 0.2, 0.4, 0.6, 0.78, 0.9, 0.97, 1, 1.02];
    const pointAt = (u: number, v: number, grow: number): [number, number] => {
      const jf = j0 + (j1 - j0) * u;
      const [bx, by] = reach(
        jf,
        Math.min(1, v),
        dr.length * (1 + hemOf(u)) * grow,
        dr.train ?? 0.3,
      );
      const [tx2, ty2] = topAt(u);
      // the cloth hangs from the shoulders and falls out over the robe to its hem
      const k = Math.pow(Math.min(1, v), 0.85);
      return [tx2 + (bx - tx2) * k, ty2 + (by - ty2) * k];
    };
    const black = [0, 0, 0];
    b.grid(UU.length, VV.length, REGION.flat, (i, j, out, k) => {
      const [x, y] = pointAt(UU[i]!, VV[j]!, 1.03);
      const edge = i === 0 || i === UU.length - 1 || j === VV.length - 1;
      put(
        out,
        k,
        x - p.lx * 0.045,
        y - p.ly * 0.045,
        0,
        0,
        black,
        edge ? 0 : 0.55 * smooth(0.05, 0.4, VV[j]!),
      );
    });
    b.grid(UU.length, VV.length, sheetOr('drape', CLOTH[dr.cloth ?? o.cloth]), (i, j, out, k) => {
      const u = UU[i]!;
      const v = VV[j]!;
      const vv = Math.min(1, v);
      const [x, y] = pointAt(u, v, 1);
      const jj = lerpColIndex(j0 + (j1 - j0) * u);
      const fold = 0.4 * Math.sin(u * 9 + seed);
      const out1 = 0.3 + 0.7 * vv;
      const c = lit(
        pDrape ? PAINT_OVER : col,
        D[jj * 2]! * out1 + fold * D[jj * 2 + 1]!,
        D[jj * 2 + 1]! * out1 - fold * D[jj * 2]!,
        clamp(0.8 - 0.5 * vv, 0.15, 0.9),
        0.05,
        10,
      );
      const ao = 0.8 + 0.2 * smooth(0, 0.3, vv);
      c[0]! *= ao;
      c[1]! *= ao;
      c[2]! *= ao;
      const edge = i === 0 || i === UU.length - 1 || j === VV.length - 1;
      if (pDrape) put(out, k, x, y, u, vv, c, edge ? 0 : 1);
      else put(out, k, x, y, u * 4 + seed, vv * 3, c, edge ? 0 : 1);
    });
  }

  // ── R5.3, the trunk: leaned, the body shows between the waist and the shoulders, a short column in the robe's
  // cloth with the sash round its foot; from straight above the chest covers it ──
  if (leaned) {
    b.layer(LAYER.trunk);
    const wx = (cx + gX) / 2 + UX * HEIGHTS.waist;
    const wy = (cy + gY) / 2 + UY * HEIGHTS.waist;
    // how wide the body is across the line of sight: the chest's ellipse and the waist's, turned with the torso
    const nf = -EY * Math.cos(p.tw) + EX * Math.sin(p.tw);
    const ns = EY * Math.sin(p.tw) + EX * Math.cos(p.tw);
    const wTop = 2 * Math.hypot(p.torsoD * 1.1 * nf, p.torsoW * 1.04 * ns);
    const wFoot = 2 * Math.hypot(0.1 * nf, 0.15 * ns);
    const pts: number[] = [];
    for (let i = 0; i <= 4; i++)
      pts.push(p.tX + ((wx - p.tX) * i) / 4, p.tY + ((wy - p.tY) * i) / 4);
    b.blob(wx, wy, wFoot * 0.6, wFoot * 0.6, 0, 0x000000, 0.35);
    const trunkCol = o.coat ?? o.robe;
    // Carry the painted cloth down to the waist, instead of an untextured cylinder
    // between the shoulder cap and skirt. The waist narrows under the wrapped sash.
    band(
      pts,
      wTop,
      wFoot,
      trunkCol,
      sheetOr('torso', o.coat !== undefined ? CLOTH.brocade : cloth),
      {
        sheet: wears('torso') ? 'v' : undefined,
        round: 0.65,
        shine: 0.05,
        tight: 8,
        uRep: 2,
        vRep: 4,
      },
    );
    if (o.sash !== undefined) {
      const sx = wx + (p.tX - wx) * 0.12;
      const sy = wy + (p.tY - wy) * 0.12;
      const hw = wFoot * 0.52;
      band(
        [sx + EY * hw, sy - EX * hw, sx, sy + 0, sx - EY * hw, sy + EX * hw],
        0.07,
        0.07,
        o.sash,
        sheetOr('belt', REGION.kasaya),
        { round: 0.5, shine: 0.05, vRep: 3, uRep: 0.3, sheet: wears('belt') ? 'u' : undefined },
      );
    }
  }
  b.layer(LAYER.chest);

  // the upper body's shadow on the robe and sleeves, away from the light
  b.blob(
    p.tX - p.lx * 0.07,
    p.tY - p.ly * 0.07,
    p.torsoD * 2.1,
    p.torsoW * 1.45,
    p.tw,
    0x000000,
    0.34,
  );

  // ── the torso: a dome across the shoulders, the collar crossing at the front; a narrow dark gap round it parts it
  // from the sleeves ──
  // (R5.3: leaned, the gap would hang in the air past the shoulders: it keeps under the chest)
  const gap = 1.3 - 0.24 * leanIn;
  b.blob(p.tX, p.tY, p.torsoD * gap, p.torsoW * gap, p.tw, 0x000000, 0.48);
  const torsoCol = o.coat ?? o.robe;
  dome(
    p.tX,
    p.tY,
    p.torsoD * 1.1,
    p.torsoW * 1.04,
    p.tw,
    torsoCol,
    sheetOr('torso', o.coat !== undefined ? CLOTH.brocade : cloth),
    {
      shine: 0.06,
      tight: 8,
      flat: 0.25,
      uRep: 4,
      vRep: 0.6,
    },
  );
  {
    // the crossed collar (jiaoling), the inner robe's white over the outer
    const fx = p.tX + p.torsoD * 0.92;
    const c = Math.cos(p.tw);
    const s = Math.sin(p.tw);
    const rot = (x: number, y: number) => [
      p.tX + (x - p.tX) * c - (y - p.tY) * s,
      p.tY + (x - p.tX) * s + (y - p.tY) * c,
    ];
    const collarCol = o.sash !== undefined ? o.inner : 0xf2efe8;
    const right = [
      ...rot(fx, p.tY - 0.1),
      ...rot(p.tX + 0.05, p.tY + 0.01),
      ...rot(p.tX + 0.01, p.tY + 0.06),
    ];
    const left = [
      ...rot(fx, p.tY + 0.1),
      ...rot(p.tX + 0.06, p.tY - 0.02),
      ...rot(p.tX + 0.03, p.tY - 0.05),
    ];
    if (wears('collar')) {
      band(left, 0.05, 0.04, collarCol, SHEET.collar, { round: 0.5, shine: 0.1, sheet: 'u' });
      band(right, 0.055, 0.045, collarCol, SHEET.collar, { round: 0.5, shine: 0.1, sheet: 'u' });
    } else {
      band(left, 0.05, 0.04, collarCol, REGION.silk, { round: 0.5, shine: 0.1 });
      band(right, 0.055, 0.045, collarCol, REGION.silk, { round: 0.5, shine: 0.1 });
      band(right, 0.022, 0.02, emb ?? p.trim, REGION.fret, {
        round: 0.3,
        shine: 0.4,
        vRep: 12,
      });
    }
  }
  if (o.sash !== undefined) {
    const c = Math.cos(p.tw);
    const s = Math.sin(p.tw);
    const a = [p.tX + 0.06, p.tY + p.torsoW * 0.98];
    const z = [p.tX - 0.07, p.tY - p.torsoW * 0.72];
    const pts = [a, [(a[0]! + z[0]!) / 2 + 0.03, (a[1]! + z[1]!) / 2], z].flatMap(([x, y]) => [
      p.tX + (x! - p.tX) * c - (y! - p.tY) * s,
      p.tY + (x! - p.tX) * s + (y! - p.tY) * c,
    ]);
    band(openCurve(pts, 4), 0.08, 0.075, o.sash, sheetOr('belt', REGION.kasaya), {
      round: 0.6,
      shine: 0.05,
      vRep: 3,
      uRep: 0.3,
      sheet: wears('belt') ? 'u' : undefined,
    });
  }

  // armour on the shoulders (R4.3; Jan, on R4.2's fan of gold-rimmed plates: "the general's pauldrons look dum"): a
  // cap over the shoulder and lames stepping down the upper arm from under it, each no wider than the arm's own
  // armour, the gilt showing only along each plate's lower edge
  if (o.pauldrons)
    for (let s = 0; s < 2; s++) {
      if (o.pauldrons.only !== undefined && o.pauldrons.only !== s) continue;
      const j = p.joints[s]!;
      const side = s === 0 ? 1 : -1;
      const k = o.pauldrons.size;
      const fl = o.pauldrons.flare ?? 1;
      const al = Math.hypot(j.ex - j.sx, j.ey - j.sy) || 1;
      // down the arm, turned a little out to the side so the plates still show with the arm hanging
      let dx = (j.ex - j.sx) / al;
      let dy = (j.ey - j.sy) / al + side * 0.6;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl;
      const ang = Math.atan2(dy, dx);
      for (let l = o.pauldrons.lames - 1; l >= 0; l--) {
        const down = (0.015 + l * 0.05 * fl) * k;
        const px = j.sx - 0.01 + dx * down;
        const py = j.sy + dy * down;
        const rx = 0.07 * k * (1 - l * 0.08);
        const ry = 0.1 * k * (1 - l * 0.1);
        if (o.pauldrons.trim !== undefined)
          // (smaller than the plate and slid down the arm, so only a sliver of it clears the plate's lower edge)
          dome(
            px + dx * 0.02,
            py + dy * 0.02,
            rx * 0.84,
            ry * 0.84,
            ang,
            o.pauldrons.trim,
            REGION.flat,
            {
              shine: 0.7,
              tight: 24,
              flat: 0.8,
            },
          );
        // the plates wear the torso's painted lacquer when there is one, so they match the painted armour
        dome(px, py, rx, ry, ang, o.pauldrons.col, sheetOr('torso', REGION.brocade), {
          shine: 0.3,
          tight: 14,
          flat: 0.6,
        });
      }
    }

  // what it carries on its back and chest, then what trails off it (the crown's after the head)
  // (R5.3: what's slung down the back, and a tassel at a far hip, hang behind the body from the eye)
  b.layer(backFar ? LAYER.behind : LAYER.chest);
  gear('back');
  for (let i = 0; i < p.trails.length; i++) {
    const at = o.trails![i]!.at;
    if (at === 'crown') continue;
    const far = at === 'waistR' ? armFar(0) : at === 'waistL' ? armFar(1) : backFar;
    b.layer(far ? LAYER.behind : LAYER.chest);
    trail(o.trails![i]!, p.trails[i]!, i);
  }
  b.layer(LAYER.chest);

  // puffed shoulders: the sleeve's cloth gathered at each shoulder, its band in the trim and a knot of gold
  if (DECOR.on && !o.pauldrons)
    for (let s = 0; s < 2; s++) {
      if (!sleevedAt(s)) continue;
      const j = p.joints[s]!;
      const side = s === 0 ? 1 : -1;
      const px = j.sx - 0.02;
      const py = j.sy + side * 0.035;
      dome(px, py, 0.11 * Math.min(1.2, sleeveSize(s) + 0.2), 0.085, 0, o.sleeve, cloth, {
        shine: sheer ? 0.35 : 0.06,
        tight: 12,
        flat: 0.1,
        uRep: 5,
        vRep: 0.6,
      });
      band(
        [px + 0.07, py - side * 0.03, px, py + side * 0.035, px - 0.08, py - side * 0.01],
        0.022,
        0.022,
        p.trim,
        REGION.flat,
        { round: 0.6, shine: 0.3 },
      );
      if (emb !== undefined)
        dome(px + 0.005, py + side * 0.05, 0.016, 0.016, 0, emb, REGION.flat, {
          shine: 0.9,
          tight: 24,
        });
    }

  // a bare arm: a tube with its wrist wrapped
  for (let s = 0; s < 2; s++) {
    if (sleevedAt(s)) continue;
    {
      // (R5.3: leaned, an arm lies with its side of the body: the far one under the trunk)
      if (leaned) b.layer(armFar(s) ? LAYER.farArm : LAYER.arm);
      const j = p.joints[s]!;
      const w = 0.85;
      band([j.sx, j.sy, j.ex, j.ey], p.armW * 1.45 * w, p.armW * 1.2 * w, SKIN, REGION.flat, {
        shine: 0.22,
        tight: 12,
      });
      band([j.ex, j.ey, j.hx, j.hy], p.armW * 1.2 * w, p.armW * 1.35 * w, SKIN, REGION.flat, {
        shine: 0.22,
        tight: 12,
      });
      const ax = j.hx + (j.ex - j.hx) * 0.18;
      const ay = j.hy + (j.ey - j.hy) * 0.18;
      const bx = j.hx + (j.ex - j.hx) * 0.38;
      const by = j.hy + (j.ey - j.hy) * 0.38;
      band([ax, ay, bx, by], p.armW * 1.35, p.armW * 1.3, o.wrap ?? 0xe2dacb, REGION.hemp, {
        vRep: 6,
      });
      // ink on the skin: dark bands round the upper arm
      if (o.tattoo?.[s])
        for (const f of [0.25, 0.45, 0.62]) {
          const cx = j.sx + (j.ex - j.sx) * f;
          const cy = j.sy + (j.ey - j.sy) * f;
          const dx = (j.ex - j.sx) * 0.06;
          const dy = (j.ey - j.sy) * 0.06;
          band(
            [cx - dx, cy - dy, cx + dx, cy + dy],
            p.armW * 1.25,
            p.armW * 1.2,
            o.tattoo[s]!,
            REGION.flat,
            {
              alpha: 0.75,
            },
          );
        }
    }
  }
  // the hands: out of the cuffs; a sleeved arm hanging down hides its hand in the sleeve
  for (const [hx, hy, fa, s] of hands) {
    if (leaned) b.layer(armFar(s) ? LAYER.farArm : LAYER.arm);
    // (R5.3: leaned, a hanging hand shows below the cuff of a sleeve that isn't wide enough to swallow it)
    const peek = sleeveSize(s) < 1 ? leanIn : 0;
    const a = sleevedAt(s) ? Math.max(peek, 1 - smooth(0.4, 0.85, p.drop[s]!)) : 1;
    // a hand half hidden in its sleeve carries no line
    inkOn = a > 0.98;
    // (R5.3: leaned, a hanging hand is seen from its side: narrow, lying along the forearm, its heel in the cuff)
    const hang = leaned ? leanIn * smooth(0.3, 0.8, p.drop[s]!) : 0;
    const j = p.joints[s]!;
    const along = Math.atan2(j.hy - j.ey, j.hx - j.ex);
    const back = sleevedAt(s) ? 0.035 * hang : 0;
    if (a > 0.02)
      dome(
        hx - Math.cos(along) * back,
        hy - Math.sin(along) * back,
        p.hand * (1 - 0.1 * hang),
        p.hand * (0.92 - 0.37 * hang),
        hang > 0.5 ? along : fa,
        SKIN,
        REGION.flat,
        { shine: 0.18, tight: 10, alpha: a },
      );
    inkOn = true;
  }
  b.layer(LAYER.chest);

  // ── the ribbons: silk, twisting as they trail (glints where they turn to the light) ──
  // (a scarf is cloth, not decoration: it shows with the decoration off)
  if (o.ribbons) {
    const rb = o.ribbons;
    const scarf = !!rb.garment;
    b.layer(backFar && !scarf ? LAYER.behind : LAYER.ribbons);
    const painted = scarf && wears('scarf');
    const region = painted ? SHEET.scarf : scarf ? cloth : REGION.silk;
    for (let r = 0; r < 2; r++) {
      if (!scarf && rb.only !== undefined && rb.only !== r) continue;
      const pts = p.ribbons[r]!;
      if (pts.length < 4) continue;
      const w = rb.width ?? 0.07;
      // a scarf's tail: pinched where it leaves the knot, opening into the cloth, turning as it trails (narrow where
      // it shows its edge), a little narrower toward its end
      const tail = (u: number) =>
        (0.5 + 0.5 * smooth(0, 0.18, u)) *
        (1 - 0.25 * u) *
        (0.4 + 0.6 * Math.abs(Math.cos(u * 3.4 - p.clock * 2.2 + r * 1.3)));
      const curve = openCurve(pts, 3);
      band(curve, w, w * 0.65, rb.col, region, {
        sheet: painted ? 'u' : undefined,
        alpha: scarf ? 1 : 0.72,
        round: 0.25,
        twist: p.clock * 3 + r * 2,
        shine: 0.55,
        tight: 16,
        vRep: 2,
        uRep: 0.4,
        profile: scarf ? tail : undefined,
      });
      if (scarf) {
        // its fringe: loose threads past the cut end, swaying a little
        const m = curve.length / 2;
        const ex = curve[(m - 1) * 2]!;
        const ey = curve[(m - 1) * 2 + 1]!;
        const ddx = ex - curve[(m - 2) * 2]!;
        const ddy = ey - curve[(m - 2) * 2 + 1]!;
        const dd = Math.hypot(ddx, ddy) || 1;
        const ux = ddx / dd;
        const uy = ddy / dd;
        const half = w * 0.65 * tail(1) * 0.45;
        for (let t = 0; t < 7; t++) {
          const s = (t / 6) * 2 - 1;
          const ox = ex - uy * half * s;
          const oy = ey + ux * half * s;
          const len = 0.03 + 0.012 * Math.sin(t * 2.7 + r);
          const sway = 0.15 * Math.sin(p.clock * 3 + t * 1.3);
          const fx = ux * Math.cos(sway) - uy * Math.sin(sway);
          const fy = uy * Math.cos(sway) + ux * Math.sin(sway);
          band([ox, oy, ox + fx * len, oy + fy * len], 0.007, 0.004, rb.col, REGION.flat, {
            round: 0.5,
            shine: 0.3,
          });
        }
      }
    }
    if (scarf) {
      // the scarf wound round the neck, a thick gathered roll over the collar, and its knot where the tails leave
      const nx = p.tX + p.headX * 0.55;
      const ring: number[] = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ring.push(nx + Math.cos(a) * p.headR * 0.95, p.tY + Math.sin(a) * p.headR * 1.12);
      }
      band(ring, 0.075, 0.075, rb.col, region, {
        sheet: painted ? 'u' : undefined,
        round: 1,
        shine: 0.35,
        tight: 14,
      });
      const k = p.ribbons[rb.only ?? 0]!;
      // the knot: a short fat roll of the same cloth across where the tails leave it
      const kx = k[0]!;
      const ky = k[1]!;
      const tx = (k[2] ?? kx) - kx;
      const ty = (k[3] ?? ky) - ky;
      const td = Math.hypot(tx, ty) || 1;
      const ax = -ty / td;
      const ay = tx / td;
      band(
        [kx - ax * 0.045, ky - ay * 0.045, kx + ax * 0.045, ky + ay * 0.045],
        0.06,
        0.06,
        rb.col,
        region,
        {
          sheet: painted ? 'u' : undefined,
          round: 1,
          shine: 0.45,
          tight: 16,
        },
      );
    }
  }

  // ── the hair down the back, the head's shadow, the head and what sits on it ──
  const hx0 = p.tX + p.headX + (p.headOff?.[0] ?? 0);
  const hy0 = p.tY + (p.headOff?.[1] ?? 0);
  b.layer(backFar ? LAYER.behind : LAYER.hair);
  if (o.hair !== 'bald' && o.hairLen > 0 && p.strands) {
    // R4.2, the hair as 2D rigs build it (Live2D's back piece painted whole, on a Spine-like bone chain): one piece
    // down the back, rooted inside the skull so the crown covers its root, no wider there than the head, widest
    // lower down, tapering to its tip; twin tails a piece each side
    const shape = HAIR_SHAPES[o.hair];
    const [w0, wm, w1] = shape.w;
    const widthAt = (u: number) =>
      (u < shape.widest
        ? w0 + (wm - w0) * smooth(0, shape.widest, u)
        : wm + (w1 - wm) * smooth(shape.widest, 1, u)) *
      (shape.braid ? 0.75 + 0.25 * Math.abs(Math.cos(u * Math.PI * 7)) : 1);
    const breadth = p.headR * 2;
    const pieces = shape.from === 'sides' ? [p.strands[0], p.strands[2]] : [p.strands[1]];
    for (const pts of pieces) {
      if (!pts || pts.length < 4) continue;
      const curve = openCurve(pts, 3);
      if (hairPainted) {
        // the painting's own ragged edges and flyaways make the silhouette (the band only bends it): its piece kept
        // at its painted proportions down the hair's length, narrowed for a style that borrows a fuller painting
        const own = HAIR_SHAPES[hairSheet as Exclude<HairStyle, 'bald'>] ?? shape;
        const w = ((o.hairLen * 0.75) / 1.1) * (wm / own.w[1]);
        band(curve, w, w, 0xffffff, HAIR.fall, {
          sheet: 'v',
          round: 1,
          shine: 0.15,
          tight: 16,
        });
      } else
        band(curve, breadth, breadth, hairOf(o.hairCol), REGION.hair, {
          round: 1,
          shine: 0.4,
          tight: 16,
          vRep: 3,
          uRep: wm * 2,
          profile: widthAt,
        });
    }
  } else if (o.hair !== 'bald' && o.hairLen > 0 && p.hair.length >= 4) {
    // long hair in fine strands, not one mass (Jan's target: it falls straight down the back to the robe, glossy,
    // its strands parting toward their ends): nine locks side by side, swaying a little out of step
    const curve = openCurve(p.hair, 3);
    const m = curve.length / 2;
    const LOCKS = 9;
    for (let li = 0; li < LOCKS; li++) {
      const off = (li / (LOCKS - 1) - 0.5) * 0.85;
      const ph = li * 2.3;
      const len = 0.78 + 0.22 * Math.abs(Math.sin(li * 1.7 + 0.4));
      const n = Math.max(2, Math.round(m * len));
      const lock: number[] = [];
      for (let i = 0; i < n; i++) {
        const u = i / (m - 1);
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(m - 1, i + 1);
        const dx = curve[i1 * 2]! - curve[i0 * 2]!;
        const dy = curve[i1 * 2 + 1]! - curve[i0 * 2 + 1]!;
        const d = Math.hypot(dx, dy) || 1;
        // gathered at the nape, fanning a little lower down, waving
        const o2 =
          (off * (0.55 + 0.7 * u) + 0.05 * u * Math.sin(p.clock * 1.6 + ph + u * 6)) * o.hairW;
        lock.push(curve[i * 2]! - (dy / d) * o2, curve[i * 2 + 1]! + (dx / d) * o2);
      }
      const w = o.hairW * (li % 2 === 0 ? 0.24 : 0.2);
      band(lock, w, w, hairOf(o.hairCol), REGION.hair, {
        round: 1,
        shine: 0.4,
        tight: 16,
        vRep: 3,
        uRep: 0.5,
        profile: (u) =>
          (0.85 + 0.3 * Math.sin(Math.min(1, u * 2) * (Math.PI / 2))) * Math.pow(1 - u, 0.5),
      });
    }
  }
  const headR = o.hat === 'hood' ? p.headR * 1.35 : p.headR;
  b.layer(LAYER.head);
  // the head's shadow on the back (none over painted hair: it would ring the crown where the hair runs on)
  if (!hairPainted)
    b.blob(hx0 - p.lx * 0.05, hy0 - p.ly * 0.05, headR * 1.9, headR * 1.8, 0, 0x000000, 0.32);
  if (o.hat === 'hood') {
    // the hood's peak, falling back, then its crown
    const peak = [hx0 - headR * 0.3, hy0, hx0 - headR * 1.15, hy0, hx0 - headR * 1.6, hy0];
    band(peak, headR * 1.3, headR * 0.2, o.hatCol ?? o.robe, cloth, {
      round: 1,
      shine: 0.03,
      vRep: 2,
    });
    dome(hx0, hy0, headR, headR * 0.98, 0, o.hatCol ?? o.robe, cloth, {
      flat: 0.1,
      uRep: 3,
      vRep: 0.8,
      shine: 0.03,
    });
  } else if (o.hair === 'bald') {
    dome(hx0, hy0, headR, headR * 0.96, 0, SKIN, REGION.flat, {
      shine: 0.35,
      tight: 14,
      flat: 0.05,
    });
    // a monk's ordination marks
    for (const [dx, dy] of [
      [0.03, -0.03],
      [0.03, 0.03],
      [-0.02, 0],
    ] as const)
      b.blob(hx0 + dx, hy0 + dy, 0.012, 0.012, 0, 0x7a4a2a, 0.9);
  } else {
    const hairCol = hairOf(o.hairCol);
    // the crown: painted, its wisps reaching past the skull over a dark head; else strands from the parting
    if (hairPainted) {
      dome(hx0, hy0, headR * 0.9, headR * 0.88, 0, PAINTED_HAIR, REGION.flat, {
        shine: 0.2,
        flat: 0.05,
      });
      dome(hx0, hy0, headR * 1.3, headR * 1.27, Math.PI, hairCol, HAIR.crown, {
        shine: 0.3,
        tight: 22,
      });
    } else
      dome(hx0, hy0, headR, headR * 0.97, Math.PI, hairCol, REGION.hair, {
        shine: 0.4,
        tight: 22,
        flat: 0.05,
        uRep: 3,
        vRep: 0.9,
      });
    // its buns: a topknot or a tail's tie, or one each side for twin tails (painted hair has its own in the crown)
    const shape = HAIR_SHAPES[o.hair];
    const buns: [number, number, number][] =
      shape.buns === 2 && !hairPainted
        ? [-1, 1].map((sd) => [hx0 - p.headR * 0.3, hy0 + sd * p.headR * 0.8, p.bunR * 0.75])
        : shape.buns === 1 && !hairPainted
          ? [[hx0 - (shape.from === 'bun' ? p.headR * 0.35 : 0.01), hy0, p.bunR]]
          : [];
    for (const [bx, by, br] of buns)
      dome(
        bx,
        by,
        br * (hairPainted ? 1.3 : 1),
        br * (hairPainted ? 1.3 : 1),
        Math.PI,
        hairCol,
        hairPainted ? HAIR.crown : REGION.hair,
        {
          shine: 0.45,
          tight: 20,
          uRep: 2,
          vRep: 0.6,
        },
      );
  }
  // A tilted camera sees the face below the crown. Previously every facing showed
  // only the top-of-head disc, making the standing figure read as a faceless pawn.
  // Fade the face out toward the back; keep the true overhead rendering intact.
  const faceVisible = leanIn * smooth(-0.25, 0.5, near(1, 0));
  if (faceVisible > 0.01 && o.hat !== 'hood' && o.hat !== 'helm') {
    const fx = hx0 + headR * 0.48;
    const fy = hy0;
    const chinX = fx - UX * 0.2;
    const chinY = fy - UY * 0.2;
    band(
      [chinX - UX * 0.055, chinY - UY * 0.055, chinX, chinY],
      headR * 0.65,
      headR * 0.8,
      SKIN,
      REGION.flat,
      { alpha: faceVisible, round: 0.55 },
    );
    band(
      [fx - UX * 0.035, fy - UY * 0.035, fx - UX * 0.11, fy - UY * 0.11, chinX, chinY],
      headR * 1.4,
      headR * 0.75,
      SKIN,
      REGION.flat,
      {
        alpha: faceVisible,
        round: 0.65,
        shine: 0.02,
        profile: (v) => 1 + 0.12 * Math.sin(v * Math.PI),
      },
    );
    // A small warm plane suggests the nose without high-contrast cartoon eyes.
    dome(
      fx + headR * 0.22 - UX * 0.12,
      fy - UY * 0.12,
      headR * 0.19,
      headR * 0.22,
      0,
      0xe9c8a6,
      REGION.flat,
      { alpha: faceVisible * 0.7, shine: 0 },
    );
  }
  const gold = o.hatCol ?? p.trim;
  switch (o.hat) {
    case 'guan': {
      // a small crown over the topknot, its pin through it
      band([hx0 - 0.01, hy0 - 0.1, hx0 - 0.01, hy0 + 0.1], 0.018, 0.018, gold, REGION.flat, {
        shine: 0.8,
        tight: 30,
      });
      dome(hx0, hy0, 0.05, 0.04, 0, gold, REGION.fret, {
        shine: 0.9,
        tight: 26,
        flat: 0.2,
        uRep: 2,
        vRep: 0.5,
      });
      break;
    }
    case 'lotus': {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        dome(
          hx0 + Math.cos(a) * 0.045,
          hy0 + Math.sin(a) * 0.045,
          0.04,
          0.026,
          a,
          gold,
          REGION.flat,
          {
            shine: 0.8,
            tight: 24,
            flat: 0.1,
          },
        );
      }
      dome(hx0, hy0, 0.038, 0.038, 0, gold, REGION.flat, { shine: 1, tight: 30 });
      break;
    }
    case 'douli': {
      // a broad straw hat: its shadow over the shoulders, the woven cone, its peak
      b.blob(hx0 - p.lx * 0.08, hy0 - p.ly * 0.08, 0.34, 0.34, 0, 0x000000, 0.4);
      dome(hx0, hy0, 0.3, 0.3, 0, gold, REGION.straw, {
        cone: true,
        shine: 0.12,
        tight: 8,
        uRep: 1,
        vRep: 1.1,
      });
      dome(hx0, hy0, 0.035, 0.035, 0, 0x6b5434, REGION.straw, {
        shine: 0.2,
        uRep: 0.5,
        vRep: 0.3,
      });
      break;
    }
    case 'headband': {
      const ring: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * TAU;
        ring.push(hx0 + Math.cos(a) * headR * 0.93, hy0 + Math.sin(a) * headR * 0.93);
      }
      band(ring, 0.034, 0.034, gold, REGION.hemp, { round: 0.6, shine: 0.1, vRep: 6 });
      break;
    }
    case 'hood':
      break;
    case 'mili': {
      // the veil first, hung all round the brim and streaming back with the wind's lag, then the broad flat hat
      const R = 0.28;
      const veil = rgb(o.hatCol2 ?? 0xf4f2ee);
      const VV = [0, 0.5, 1];
      b.grid(33, VV.length, REGION.silk, (i, j, out, k) => {
        const a = (i / 32) * TAU;
        const v = VV[j]!;
        const r = R * (0.96 + 0.22 * v);
        const sway = 0.012 * Math.sin(a * 5 + p.clock * 2.2) * v;
        // (R5.3: leaned, the veil hangs from the brim: its lower edge half a metre down)
        const x = hx0 + Math.cos(a) * (r + sway) + p.drift[0] * 1.6 * v - UX * 0.5 * v;
        const y = hy0 + Math.sin(a) * (r + sway) + p.drift[1] * 1.6 * v - UY * 0.5 * v;
        const c = lit(veil, Math.cos(a), Math.sin(a), 0.5 - 0.2 * v, 0.3, 10);
        put(out, k, x, y, (i / 32) * 6, v, c, j === VV.length - 1 ? 0 : 0.5);
      });
      b.blob(hx0 - p.lx * 0.08, hy0 - p.ly * 0.08, 0.3, 0.3, 0, 0x000000, 0.35);
      dome(hx0, hy0, R, R, 0, gold, REGION.straw, {
        flat: 0.75,
        shine: 0.1,
        tight: 8,
        vRep: 1.1,
      });
      dome(hx0, hy0, 0.09, 0.09, 0, gold, REGION.straw, { shine: 0.15, tight: 10 });
      break;
    }
    case 'futou': {
      // a black cap, and its two long stiff wings straight out to the sides, a little behind
      for (const side of [1, -1]) {
        const w = [hx0 - 0.04, hy0 + side * 0.06, hx0 - 0.06, hy0 + side * 0.46];
        const sh = w.map((v, i) => v - (i % 2 === 0 ? p.lx : p.ly) * 0.05);
        band(sh, 0.03, 0.03, 0x000000, REGION.flat, { alpha: 0.35 });
        band(w, 0.026, 0.03, gold, REGION.flat, { round: 0.3, shine: 0.5, tight: 20 });
        dome(w[2]!, w[3]!, 0.03, 0.026, 0, gold, REGION.flat, { shine: 0.6, flat: 0.5 });
      }
      dome(hx0, hy0, headR * 1.05, headR * 1.02, 0, gold, REGION.flat, { shine: 0.35, tight: 14 });
      dome(hx0 - 0.04, hy0, headR * 0.6, headR * 0.7, 0, gold, REGION.flat, {
        shine: 0.45,
        tight: 16,
      });
      break;
    }
    case 'phoenix': {
      // a gold crown: wings swept back and out on both sides in feathers, a jewel at the front
      for (const side of [1, -1])
        for (let f = 0; f < 4; f++) {
          const a = Math.PI - side * (0.55 + f * 0.28);
          const len = 0.2 - f * 0.025;
          const x0 = hx0 - 0.01;
          const y0 = hy0 + side * 0.03;
          band(
            [
              x0,
              y0,
              x0 + Math.cos(a) * len * 0.6,
              y0 + Math.sin(a) * len * 0.6 + side * 0.02,
              x0 + Math.cos(a) * len,
              y0 + Math.sin(a) * len,
            ],
            0.03,
            0.012,
            gold,
            REGION.fret,
            { round: 0.4, shine: 0.9, tight: 26 },
          );
        }
      dome(hx0, hy0, 0.06, 0.055, 0, gold, REGION.fret, { shine: 0.9, tight: 26, flat: 0.2 });
      dome(hx0 + 0.05, hy0, 0.02, 0.02, 0, o.hatCol2 ?? 0xc23a4a, REGION.flat, {
        shine: 1,
        tight: 40,
      });
      break;
    }
    case 'circlet': {
      const ring: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * TAU;
        ring.push(hx0 + Math.cos(a) * headR * 0.95, hy0 + Math.sin(a) * headR * 0.95);
      }
      band(ring, 0.016, 0.016, gold, REGION.flat, { round: 1, shine: 0.9, tight: 28 });
      dome(hx0 + headR * 0.95, hy0, 0.022, 0.018, 0, o.hatCol2 ?? 0x4fb39a, REGION.flat, {
        shine: 1,
        tight: 40,
      });
      break;
    }
    case 'helm': {
      // a war helm: the guard down the neck, the bowl, a gilt ridge from brow to nape
      const g2 = o.hatCol2 ?? 0xd4ae5a;
      // (the guard and bowl wear the torso's painted lacquer when there is one, matching the armour)
      const lacquer = sheetOr('torso', REGION.flat);
      dome(hx0 - 0.07, hy0, headR * 1.05, headR * 1.45, 0, gold, lacquer, {
        shine: 0.5,
        tight: 18,
        flat: 0.5,
      });
      // a gilt rim round the bowl, so the helm reads apart from the lacquered shoulders
      dome(hx0, hy0, headR * 1.2, headR * 1.16, 0, g2, REGION.flat, {
        shine: 0.8,
        tight: 24,
        flat: 0.8,
      });
      dome(hx0, hy0, headR * 1.12, headR * 1.08, 0, gold, lacquer, { shine: 0.7, tight: 22 });
      band([hx0 + headR * 1.05, hy0, hx0 - headR * 1.2, hy0], 0.022, 0.018, g2, REGION.flat, {
        round: 1,
        shine: 0.9,
        tight: 28,
      });
      dome(hx0 + headR * 0.9, hy0, 0.022, 0.03, 0, g2, REGION.flat, { shine: 0.9, tight: 28 });
      break;
    }
    default:
      if (o.hair === 'loose' && o.hatCol !== undefined)
        // a hairpin's ornament
        dome(hx0 - 0.03, hy0 + 0.06, 0.024, 0.024, 0, o.hatCol, REGION.flat, {
          shine: 0.9,
          tight: 26,
        });
  }
  // the crown's trails: a helm's plume, a crown's ribbons, over the hat
  for (let i = 0; i < p.trails.length; i++)
    if (o.trails![i]!.at === 'crown') trail(o.trails![i]!, p.trails[i]!, i);
}
