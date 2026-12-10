// JlaxMotion, the mod's motion style guide as code (jlaxionships docs/atlas/fam_style.js), brought over line
// for line on the engine layer (plan.md, R1): eases, the overshoot pop, the launch kick, soft additive blobs,
// upright rings, soft lines, and trails by distance. The guide is always on here (the Studio's "without the
// guide" toggle is a comparison tool, not a look).
import { Color, DETAIL, GL11, SpriteAPI, type Vec } from './engine.ts';

export const clamp = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);
export const fcos = (deg: number) => Math.cos((deg * Math.PI) / 180);
export const fsin = (deg: number) => Math.sin((deg * Math.PI) / 180);
export const toDeg = (rad: number) => (rad * 180) / Math.PI;
export const toRad = (deg: number) => (deg * Math.PI) / 180;
export const hash = (a: number, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const smooth = (u: number) => {
  u = clamp(u);
  return u * u * (3 - 2 * u);
};
export const outBack = (u: number) => {
  u = clamp(u) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
};
export const outExpo = (u: number) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(u)));

/** A point of a path, newest first, with what the looks keep on it. */
export interface PathPt {
  x: number;
  y: number;
  f?: number;
}
export interface AlongPt {
  x: number;
  y: number;
  f?: number;
  u: number;
}
export type Pt = [number, number];

const glow = new SpriteAPI('glow');

/** Where a look drawn in 3D sends its drawing calls (R5.11b's converter, vfx/looks3d.ts): set by the scene while that
 *  look draws, null for the rest, which draw on the 2D layer as they always have. */
export interface LookSink {
  blob(x: number, y: number, w: number, h: number, f: number, col: Color, a: number): void;
  ring(x: number, y: number, f: number, r: number, asp: number, w: number, col: Color, a: number): void;
  /** M.line's soft line (a wide faint band, the line, a white-hot core when `core`); pts may be reused after. */
  line(pts: readonly Pt[], w: number, col: Color, a: number, core: boolean): void;
  /** M.ribbon's soft ribbon. */
  ribbon(pts: readonly AlongPt[], w: (u: number) => number, col: (u: number) => Color, a: (u: number) => number): void;
}
export const SINK: { to: LookSink | null } = { to: null };

/** Screen pixels a unit of the looks is drawn at (set by the scene each frame), for the lines' feathered edges. */
export const LOOK_PX = { u: 2 };

/**
 * Two-unit soft strip along pts (the Studio's strip()). GL state set by the caller. Its edges are feathered over about
 * a pixel and a half, fading to nothing: the 2D layer draws with no antialiasing, and a hard-edged band stepped along
 * every slant (Jan, of Kindling Ring: "The trail is too pixelly"); the same light, its edge soft.
 */
function strip(pts: readonly Pt[], width: number, c: Color, a: number) {
  if (pts.length < 2) return;
  const feather = 1.5 / Math.max(0.05, LOOK_PX.u);
  const half = width / 2;
  const inner = Math.max(0, half - feather / 2);
  const outer = half + feather / 2;
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  // (each side: the middle to the plateau's edge at full alpha, then the plateau's edge fading out)
  for (const [from, to, aFrom, aTo] of [
    [-inner, inner, a, a],
    [inner, outer, a, 0],
    [-inner, -outer, a, 0],
  ] as const) {
    if (to === from) continue;
    GL11.glBegin(GL11.GL_QUAD_STRIP);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[Math.min(pts.length - 1, i + 1)]!;
      const o = pts[Math.max(0, i - 1)]!;
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l;
      const ny = dx / l;
      GL11.glColor4f(r, g, b, aFrom);
      GL11.glVertex2f(p[0] + nx * from, p[1] + ny * from);
      GL11.glColor4f(r, g, b, aTo);
      GL11.glVertex2f(p[0] + nx * to, p[1] + ny * to);
    }
    GL11.glEnd();
  }
}

const pair: Pt[] = [
  [0, 0],
  [0, 0],
];

export const M = {
  /** Ease out (fast, then settling): appearing, arriving. */
  out(u: number) {
    u = clamp(u);
    return 1 - Math.pow(1 - u, 3);
  },
  /** Ease in (the gather's ramp): most of the change in the last third. q^2.4 by default. */
  ramp(u: number, p = 2.4) {
    return Math.pow(clamp(u), p);
  },
  inout(u: number) {
    u = clamp(u);
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  },
  /** A size that punches past and settles: 0 → 1 + over (at 60%) → 1, one bounce. */
  pop(u: number, over = 0.18) {
    u = clamp(u);
    if (u < 0.6) return (1 + over) * (1 - Math.pow(1 - u / 0.6, 3));
    const k = (u - 0.6) / 0.4;
    return 1 + over * (1 - k) * (1 - k);
  },
  /** A launched thing's speed multiplier: kick x at release, settling to 1 by u = 1. */
  launch(u: number, kick: number) {
    u = clamp(u);
    return 1 + (kick - 1) * (1 - u) * (1 - u);
  },
  hash,
  /** A soft additive blob, stretched along angle f (a smear when w > h). */
  blob(x: number, y: number, w: number, h: number, f: number, col: Color, a: number) {
    if (a <= 0.003) return;
    if (SINK.to) return SINK.to.blob(x, y, w, h, f, col, a);
    glow.setAdditiveBlend();
    glow.setColor(col);
    glow.setAlphaMult(Math.min(1, a));
    glow.setSize(w, h);
    glow.setAngle(f);
    glow.renderAtCenter(x, y);
  },
  /** An upright ring across direction f, as the top-down camera sees it. */
  ring(x: number, y: number, f: number, r: number, asp: number, w: number, col: Color, a: number) {
    if (a <= 0 || r <= 0) return;
    if (SINK.to) return SINK.to.ring(x, y, f, r, asp, w, col, a);
    GL11.glDisable(GL11.GL_TEXTURE_2D);
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
    const c = fcos(f);
    const s = fsin(f);
    const n = DETAIL.k < 1 ? Math.max(16, Math.round(56 * DETAIL.k)) : 56;
    const cr = col.r / 255;
    const cg = col.g / 255;
    const cb = col.b / 255;
    for (let band = 0; band < 3; band++) {
      const i0 = band === 0 ? r - w : band === 1 ? r - w * 0.2 : r;
      const i1 = band === 0 ? r - w * 0.2 : band === 1 ? r : r + w * 0.25;
      const al0 = band === 0 ? 0 : band === 1 ? 0.5 : 1;
      const al1 = band === 0 ? 0.5 : band === 1 ? 1 : 0;
      const wm = band === 0 ? 0 : band === 1 ? 0.6 : 0.8;
      const rr = cr + (1 - cr) * wm;
      const gg = cg + (1 - cg) * wm;
      const bb = cb + (1 - cb) * wm;
      const r0 = Math.max(0, i0);
      const r1 = Math.max(0, i1);
      GL11.glBegin(GL11.GL_TRIANGLE_STRIP);
      for (let k = 0; k <= n; k++) {
        const t = (k * 360) / n;
        const lit = 0.7 + 0.3 * fcos(t + 180);
        const ct = fcos(t);
        const st = fsin(t);
        const al0x = ct * r0 * asp;
        const ac0 = st * r0;
        const al1x = ct * r1 * asp;
        const ac1 = st * r1;
        GL11.glColor4f(rr, gg, bb, a * al0 * lit);
        GL11.glVertex2f(x + c * al0x - s * ac0, y + s * al0x + c * ac0);
        GL11.glColor4f(rr, gg, bb, a * al1 * lit);
        GL11.glVertex2f(x + c * al1x - s * ac1, y + s * al1x + c * ac1);
      }
      GL11.glEnd();
    }
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
    GL11.glEnable(GL11.GL_TEXTURE_2D);
  },
  /** An arc of an upright ellipse (a seal standing across direction f): from a0 to a1 degrees, 0 = its top. */
  uprightArc(
    x: number,
    y: number,
    f: number,
    r: number,
    asp: number,
    a0: number,
    a1: number,
    w: number,
    col: Color,
    a: number,
  ) {
    if (a <= 0 || a1 <= a0) return;
    const c = fcos(f);
    const s = fsin(f);
    const n = Math.max(2, Math.ceil((a1 - a0) / 6));
    const pts: Pt[] = [];
    for (let k = 0; k <= n; k++) {
      const t = a0 + ((a1 - a0) * k) / n;
      const along = -fcos(t) * r * asp;
      const across = fsin(t) * r;
      pts.push([x + c * along - s * across, y + s * along + c * across]);
    }
    this.line(pts, w, col, a);
  },
  /** A soft line: a wide faint band of the colour and a thin white-hot core. */
  line(pts: readonly Pt[], w: number, col: Color, a: number, core = true) {
    if (pts.length < 2 || a <= 0) return;
    if (SINK.to) return SINK.to.line(pts, w, col, a, core && DETAIL.k >= 0.6);
    GL11.glDisable(GL11.GL_TEXTURE_2D);
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
    if (DETAIL.k < 0.6)
      strip(pts, w * 1.6, col, a * 0.85); // a crowd: the band alone
    else {
      strip(pts, w * 3, col, a * 0.28);
      strip(pts, w, col, a * 0.85);
      if (core) strip(pts, Math.max(0.6, w * 0.35), Color.WHITE, a * 0.9);
    }
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
    GL11.glEnable(GL11.GL_TEXTURE_2D);
  },
  /** One segment of a soft line, without allocating (the hot loops: sparks, streaks, trails). */
  seg(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    w: number,
    col: Color,
    a: number,
    core = true,
  ) {
    pair[0]![0] = x0;
    pair[0]![1] = y0;
    pair[1]![0] = x1;
    pair[1]![1] = y1;
    this.line(pair, w, col, a, core);
  },
  /**
   * A soft ribbon along a path (M.along's points, u 0 at the head): one strip down its whole length, its half-width
   * `w(u)` and its alpha `a(u)` tapering as they go, its colour `col(u)`, bright along its middle and fading to nothing
   * at its edges. Additive. (A trail drawn as a seg per pair of points was a stack of hard-edged bands, square-ended,
   * overlapping at every joint: on a curve it stepped like bricks, and the 2D layer has no antialiasing to soften
   * an edge; Jan, of Kindling Ring's: "The trail is too pixelly".)
   */
  ribbon(pts: readonly AlongPt[], w: (u: number) => number, col: (u: number) => Color, a: (u: number) => number) {
    const n = pts.length;
    if (n < 2) return;
    if (SINK.to) return SINK.to.ribbon(pts, w, col, a);
    GL11.glDisable(GL11.GL_TEXTURE_2D);
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE);
    for (const side of [1, -1]) {
      GL11.glBegin(GL11.GL_QUAD_STRIP);
      for (let i = 0; i < n; i++) {
        const p = pts[i]!;
        const q = pts[Math.min(n - 1, i + 1)]!;
        const o = pts[Math.max(0, i - 1)]!;
        const dx = q.x - o.x;
        const dy = q.y - o.y;
        const l = Math.hypot(dx, dy) || 1;
        const half = w(p.u) * side;
        const c = col(p.u);
        GL11.glColor4f(c.r / 255, c.g / 255, c.b / 255, Math.min(1, a(p.u)));
        GL11.glVertex2f(p.x, p.y);
        GL11.glColor4f(c.r / 255, c.g / 255, c.b / 255, 0);
        GL11.glVertex2f(p.x - (dy / l) * half, p.y + (dx / l) * half);
      }
      GL11.glEnd();
    }
    GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
    GL11.glEnable(GL11.GL_TEXTURE_2D);
  },
  /** A path history (newest first) cut to its last maxLen units: [{x, y, u}], u 0 at the head, 1 at the tail. */
  along(hist: readonly PathPt[], maxLen: number): AlongPt[] {
    const out: AlongPt[] = [];
    let d = 0;
    for (let i = 0; i < hist.length; i++) {
      const h = hist[i]!;
      if (i > 0) d += Math.hypot(h.x - hist[i - 1]!.x, h.y - hist[i - 1]!.y);
      if (d > maxLen) break;
      out.push({ x: h.x, y: h.y, f: h.f, u: d / maxLen });
    }
    return out;
  },
  /** The point dist back along a history (an after-image's place), or null. */
  back(hist: readonly PathPt[], dist: number): Vec | null {
    let d = 0;
    for (let i = 1; i < hist.length; i++) {
      const a = hist[i - 1]!;
      const b = hist[i]!;
      const s = Math.hypot(b.x - a.x, b.y - a.y);
      if (d + s >= dist) {
        const k = (dist - d) / (s || 1);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
      d += s;
    }
    return null;
  },
};

/** Fills an untextured polygon (the looks' poly()). */
export function poly(pts: readonly Pt[], col: Color, a: number, add = false) {
  if (a <= 0.003) return;
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, add ? GL11.GL_ONE : GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glColor4f(col.r / 255, col.g / 255, col.b / 255, Math.min(1, a));
  GL11.glBegin(GL11.GL_TRIANGLE_FAN);
  for (const p of pts) GL11.glVertex2f(p[0], p[1]);
  GL11.glEnd();
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glEnable(GL11.GL_TEXTURE_2D);
}
