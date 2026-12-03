// R3, the view test (plan.md): the angled view's maths and the height on the ground, drawn only. The rules never read
// any of this: fighters walk through the stone and a fall costs nothing. R5 makes terrain real once Jan has picked a
// view; this is how height reads, not how it plays.
//
// The camera is an orthographic one tilted back from straight down by `tilt` (0 is top-down). The world container is
// squashed by cos(tilt) on y, so the floor and every Studio look lie on the ground like decals; a height z then sits
// z·tan(tilt) up the container's y, which comes out on screen as z·sin(tilt), as it would in a real tilted camera.
import { Graphics } from 'pixi.js';

/** Degrees: the 3/4 preset V flips to, the slider's top and a [ or ] step (R4: the rig lies flat under any tilt). */
export const VIEW = { preset: 50, max: 65, step: 5 };

/** Metres a second squared a drawn fall runs on (a little above the world's, so a drop reads snappy). */
const GRAVITY = 20;
/** Metres a second a figure climbs onto higher ground (a hop, not a teleport). */
const CLIMB = 14;

export interface Terrain {
  /** A raised ledge, an ellipse whose rim is a cliff: its centre, half-widths and height, in metres. */
  ledge: { x: number; y: number; a: number; b: number; h: number };
  /** A round hill, a gaussian mound. */
  hill: { x: number; y: number; r: number; h: number };
  /**
   * A standing stone that topples: base, width, height, the way it falls, its lean (0 standing to π/2 down) and how
   * fast that grows. `landed` is set the frame it hits the ground.
   */
  stone: {
    x: number;
    y: number;
    w: number;
    h: number;
    dir: number;
    lean: number;
    spin: number;
    falling: boolean;
    landed: boolean;
  };
}

/** The test arena's ground, laid out by the arena's radius so every realm's arena has the same three things. */
export function makeTerrain(R: number): Terrain {
  return {
    ledge: { x: -0.32 * R, y: -0.3 * R, a: 0.3 * R, b: 0.17 * R, h: 0.13 * R },
    hill: { x: 0.34 * R, y: 0.28 * R, r: 0.26 * R, h: 0.16 * R },
    stone: {
      x: 0.36 * R,
      y: -0.34 * R,
      w: Math.max(0.7, 0.035 * R),
      h: 0.2 * R,
      dir: 0,
      lean: 0,
      spin: 0,
      falling: false,
      landed: false,
    },
  };
}

/** The ground's height under a point: the ledge's top inside its rim, the hill's slope, else 0. */
export function groundAt(t: Terrain, x: number, y: number): number {
  const L = t.ledge;
  const inLedge = ((x - L.x) / L.a) ** 2 + ((y - L.y) / L.b) ** 2 <= 1;
  const H = t.hill;
  const d2 = ((x - H.x) ** 2 + (y - H.y) ** 2) / (H.r * H.r);
  const hill = d2 < 2.2 ? H.h * Math.exp(-2 * d2) : 0;
  return Math.max(inLedge ? L.h : 0, hill);
}

/** Starts the stone falling the way `dir` points (radians on the ground). No-op once it moves. */
export function topple(t: Terrain, dir: number) {
  const s = t.stone;
  if (s.falling || s.lean > 0) return;
  s.dir = dir;
  s.falling = true;
  s.lean = 0.06;
  s.spin = 0;
}

/** Stands the stone back up (T again, to watch it fall twice). */
export function raiseStone(t: Terrain) {
  Object.assign(t.stone, { lean: 0, spin: 0, falling: false, landed: false });
}

/** Steps the stone's fall: a rod tipping about its base. Returns true the frame it lands. */
export function stepStone(t: Terrain, dt: number): boolean {
  const s = t.stone;
  if (!s.falling) return false;
  s.spin += ((1.5 * GRAVITY) / s.h) * Math.sin(s.lean) * dt;
  s.lean += s.spin * dt;
  if (s.lean >= Math.PI / 2) {
    s.lean = Math.PI / 2;
    s.falling = false;
    s.landed = true;
    return true;
  }
  return false;
}

/** A figure's drawn height, kept from frame to frame: walks up, falls off, leaps. */
export interface Lift {
  z: number;
  vz: number;
}

/**
 * Steps a figure's drawn height over the ground at (x, y). `leap` is a leap under way (u 0 to 1, and the ground it
 * left and lands on) for an arc over it. Returns the speed it landed at, or 0.
 */
export function stepLift(
  lift: Lift,
  ground: number,
  dt: number,
  leap: { u: number; from: number; to: number; length: number } | null,
): number {
  if (leap) {
    const arc = 4 * Math.min(6, Math.max(1.2, leap.length * 0.28)) * leap.u * (1 - leap.u);
    lift.z = Math.max(ground, leap.from + (leap.to - leap.from) * leap.u + arc);
    lift.vz = 0;
    return 0;
  }
  if (lift.z < ground) {
    lift.z = Math.min(ground, lift.z + CLIMB * dt);
    lift.vz = 0;
    return 0;
  }
  if (lift.z - ground > 0.25 || lift.vz < 0) {
    lift.vz -= GRAVITY * dt;
    lift.z += lift.vz * dt;
    if (lift.z <= ground) {
      const hit = -lift.vz;
      lift.z = ground;
      lift.vz = 0;
      return hit;
    }
    return 0;
  }
  lift.z = ground;
  lift.vz = 0;
  return 0;
}

const FLOOR = 0x24211b;
const RIM = 0x8a7a5a;
/** The sun the top-down view's shadows fall from: down and to the right, a share of a thing's height long. */
export const SUN = { x: 0.55, y: 0.75, k: 0.45 };

const n = 56;

/**
 * Draws the ledge and the hill, in the world container's metres, for a view whose heights sit k = tan(tilt) up its
 * y. Redrawn only when the tilt changes. At k = 0 height reads only by shading, rims and shadows, as a map would.
 */
export function drawTerrain(g: Graphics, t: Terrain, k: number, topDown: number) {
  g.clear();
  const L = t.ledge;
  const H = t.hill;
  // the shadows the sun throws, which carry the height when looking straight down
  g.ellipse(L.x + SUN.x * L.h * SUN.k, L.y + SUN.y * L.h * SUN.k, L.a, L.b).fill({
    color: 0x000000,
    alpha: 0.32 * topDown,
  });
  // the hill: a stack of contour rings, each up its own height
  const rings = 7;
  for (let i = 0; i < rings; i++) {
    const z = (H.h * i) / rings;
    const r = i === 0 ? H.r * 1.45 : H.r * Math.sqrt(-Math.log(z / H.h) / 2);
    const shade = 0x24 + Math.round((i / rings) * 0x22);
    const col = (shade << 16) | ((shade - 3) << 8) | (shade - 10);
    g.circle(H.x, H.y - z * k, r).fill({ color: i === 0 ? FLOOR : col });
    g.circle(H.x, H.y - z * k, r).stroke({ color: 0x5c5240, width: 0.08, alpha: 0.6 });
  }
  // the ledge: its cliff face toward the camera (the near half of its rim, ground to top), then its top
  if (k > 0.001) {
    g.moveTo(L.x + L.a, L.y);
    for (let i = 0; i <= n / 2; i++) {
      const a = (i / (n / 2)) * Math.PI;
      g.lineTo(L.x + Math.cos(a) * L.a, L.y + Math.sin(a) * L.b);
    }
    for (let i = n / 2; i >= 0; i--) {
      const a = (i / (n / 2)) * Math.PI;
      g.lineTo(L.x + Math.cos(a) * L.a, L.y + Math.sin(a) * L.b - L.h * k);
    }
    g.closePath().fill({ color: 0x1a1712 });
    // strata down the face
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      const x = L.x + Math.cos(a) * L.a;
      const y = L.y + Math.sin(a) * L.b;
      g.moveTo(x, y - L.h * k * 0.08).lineTo(x, y - L.h * k * 0.92);
    }
    g.stroke({ color: 0x2f2a21, width: 0.12 });
  }
  const top = L.y - L.h * k;
  g.ellipse(L.x, top, L.a, L.b).fill({ color: 0x3a352a });
  g.ellipse(L.x, top, L.a, L.b).stroke({ color: RIM, width: 0.14, alpha: 0.8 });
  // hachures round the rim, a map's mark for a cliff
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = L.x + Math.cos(a) * L.a;
    const y = top + Math.sin(a) * L.b;
    g.moveTo(x, y).lineTo(x + Math.cos(a) * 0.6, y + Math.sin(a) * 0.6);
  }
  g.stroke({ color: RIM, width: 0.07, alpha: 0.35 + 0.4 * topDown });
}

/** Draws the standing stone (in the figures' layer, sorted with them) and its shadow (on the ground). */
export function drawStone(g: Graphics, shadow: Graphics, t: Terrain, k: number, topDown: number) {
  const s = t.stone;
  g.clear();
  shadow.clear();
  const reach = Math.sin(s.lean) * s.h;
  const tx = s.x + Math.cos(s.dir) * reach;
  const ty = s.y + Math.sin(s.dir) * reach;
  const tz = Math.cos(s.lean) * s.h;
  // its shadow: along the sun when it stands tall, under it once it lies
  shadow
    .moveTo(s.x, s.y)
    .lineTo(tx + SUN.x * tz * SUN.k, ty + SUN.y * tz * SUN.k)
    .stroke({
      color: 0x000000,
      width: s.w * 1.1,
      alpha: 0.35 * Math.max(topDown, 0.4),
      cap: 'round',
    });
  const px = tx;
  const py = ty - tz * k;
  const dx = px - s.x;
  const dy = py - s.y;
  const len = Math.hypot(dx, dy);
  const hw = s.w / 2;
  if (s.landed) {
    // broken where it struck: three pieces with gaps
    for (let i = 0; i < 3; i++) {
      const a0 = i / 3 + 0.03;
      const a1 = (i + 1) / 3 - 0.03;
      g.moveTo(s.x + dx * a0, s.y + dy * a0)
        .lineTo(s.x + dx * a1, s.y + dy * a1)
        .stroke({ color: 0x4a4438, width: s.w, cap: 'butt' });
    }
    return;
  }
  if (len > 0.01) {
    const nx = (-dy / len) * hw;
    const ny = (dx / len) * hw;
    g.poly([s.x + nx, s.y + ny, px + nx, py + ny, px - nx, py - ny, s.x - nx, s.y - ny]).fill({
      color: 0x4a4438,
    });
    g.moveTo(s.x + nx * 0.3, s.y + ny * 0.3)
      .lineTo(px + nx * 0.3, py + ny * 0.3)
      .stroke({ color: 0x5e5646, width: 0.08 });
  }
  // the top face, round as seen at this tilt
  g.ellipse(px, py, hw, hw).fill({ color: 0x7a705c });
  g.ellipse(px, py, hw, hw).stroke({ color: 0x2a251d, width: 0.08 });
}

/** The sun's offset for a thing z above its ground, scaled down as the view tilts (the tilt shows the gap itself). */
export function sunOffset(z: number, topDown: number) {
  return { x: SUN.x * z * SUN.k * topDown, y: SUN.y * z * SUN.k * topDown };
}
