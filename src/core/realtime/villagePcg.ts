// Multi-Variant Organic Road-First Village PCG + Packed Wuxia Rooftop Ward Grammar + Sealed-Wall Siheyuan Grammar.
// Pure deterministic PCG shared by core/realtime/ground.ts (colliding buildings & walls) and
// ui/realtime/world3d/village.ts (meandering cobblestone road mask, rotated ashlar courtyard paving,
// 90-degree corner piers, market stalls, lantern colonnades, shopfront clutter, and overhead garlands).
import { Rng, hashSeed } from '../rng.ts';
import type { RtThingKind } from '../../content/realtimeGround.ts';

export type VillageVariantId = 'hamlet' | 'street' | 'town' | 'city';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OrientedRect {
  cx: number;
  cy: number;
  w: number;
  h: number;
  ang: number;
}

export interface RoadPath {
  /** Polyline control points [x, y] defining a village thoroughfare, main boulevard, or hutong track. */
  pts: [number, number][];
  /** Half-width in metres of the cobblestone thoroughfare. */
  halfW: number;
  /** Optional prominence boost (0.9..1.0) so major avenues read unmistakably through dense rooftops. */
  strength?: number;
}

export type EdgeSide = 'N' | 'S' | 'E' | 'W';

export interface VillageThingPlan {
  kind: RtThingKind;
  x: number;
  y: number;
  ang: number;
  w?: number;
  d?: number;
  h?: number;
  gate?: boolean;
}

export interface VillageParcel {
  box: OrientedRect;
  front: EdgeSide;
  kind: 'plaza' | 'siheyuan' | 'temple';
}

export interface VillagePlan {
  variant: VillageVariantId;
  villageRadius: number;
  plaza: Rect;
  roadPaths: RoadPath[];
  parcels: VillageParcel[];
  /** Exact 90-degree wall-to-wall & wall-to-corner dressed-stone pier coordinates (plus pier yaw). */
  corners: [number, number, number][];
  gates: { x: number; y: number; ang: number }[];
  alleys: { x: number; y: number; span: number; ang: number }[];
  stalls: { x: number; y: number; ang: number }[];
  /** Bespoke street & boulevard lantern post positions [x, y, yaw] lining each variant's main avenues. */
  lanterns: [number, number, number][];
  things: VillageThingPlan[];
}

const HALF_PI = Math.PI / 2;
const WALL_D = 0.72;

type Interval = [number, number];

function normalizeVariant(v?: string): VillageVariantId {
  if (v === 'hamlet' || v === 'street' || v === 'town' || v === 'city') return v;
  return 'street';
}

/** Distance from point (x, y) to line segment (ax, ay)-(bx, by). */
function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** Returns true if (x, y) lies on or right next to a planned cobblestone thoroughfare or central plaza. */
export function isOnVillageRoad(plan: VillagePlan, x: number, y: number, pad = 1.6): boolean {
  if (
    x >= plan.plaza.x0 - pad &&
    x <= plan.plaza.x1 + pad &&
    y >= plan.plaza.y0 - pad &&
    y <= plan.plaza.y1 + pad
  ) {
    return true;
  }
  for (const path of plan.roadPaths) {
    const pts = path.pts;
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k]!;
      const [bx, by] = pts[k + 1]!;
      if (segDist(x, y, ax, ay, bx, by) <= path.halfW + pad) return true;
    }
  }
  return false;
}

function subtractIntervals(a0: number, a1: number, holes: Interval[]): Interval[] {
  let spans: Interval[] = [[a0, a1]];
  for (const [h0, h1] of holes) {
    const next: Interval[] = [];
    for (const [s0, s1] of spans) {
      if (h1 <= s0 || h0 >= s1) {
        next.push([s0, s1]);
      } else {
        if (h0 > s0) next.push([s0, h0]);
        if (h1 < s1) next.push([h1, s1]);
      }
    }
    spans = next;
  }
  return spans.filter(([s0, s1]) => s1 - s0 >= 0.85);
}

/** Transforms a local point (lx, ly) inside a compound rotated by `rot` around (ox, oy) to world coords. */
function rotPt(ox: number, oy: number, lx: number, ly: number, rot: number): [number, number] {
  if (Math.abs(rot) < 1e-5) return [ox + lx, oy + ly];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [ox + lx * c - ly * s, oy + lx * s + ly * c];
}

/** Emits exact-length wall segments along a compound's local axis-aligned edge, then rotates into world space. */
function sealEdgeLocal(
  outThings: VillageThingPlan[],
  outCorners: [number, number, number][],
  outGates: { x: number; y: number; ang: number }[],
  ox: number,
  oy: number,
  rot: number,
  axis: 'H' | 'V',
  fixedCoord: number,
  a0: number,
  a1: number,
  holes: Interval[],
  localFaceAng: number,
  wantGate: boolean,
) {
  const open = subtractIntervals(a0, a1, holes);
  const worldAng = localFaceAng + rot;

  const emitPlain = (s0: number, s1: number) => {
    const len = s1 - s0;
    if (len < 0.85) return;
    const segs = len > 16.5 ? Math.ceil(len / 13.5) : 1;
    const step = len / segs;
    for (let i = 0; i < segs; i++) {
      const u0 = s0 + i * step;
      const u1 = u0 + step;
      const mid = (u0 + u1) * 0.5;
      const lx = axis === 'H' ? mid : fixedCoord;
      const ly = axis === 'H' ? fixedCoord : mid;
      const [wx, wy] = rotPt(ox, oy, lx, ly, rot);
      outThings.push({ kind: 'wall', x: wx, y: wy, ang: worldAng, w: step, d: WALL_D });
      if (i > 0) {
        const [px, py] = rotPt(ox, oy, axis === 'H' ? u0 : fixedCoord, axis === 'H' ? fixedCoord : u0, rot);
        outCorners.push([px, py, rot]);
      } else if (step > 10.5) {
        outCorners.push([wx, wy, rot]);
      }
    }
  };

  let gateIdx = -1;
  if (wantGate && open.length) {
    let bestLen = 0;
    for (let i = 0; i < open.length; i++) {
      const l = open[i]![1] - open[i]![0];
      if (l >= 7.2 && l > bestLen) {
        bestLen = l;
        gateIdx = i;
      }
    }
  }

  for (let i = 0; i < open.length; i++) {
    const [s0, s1] = open[i]!;
    const len = s1 - s0;
    if (i === gateIdx) {
      const gateW = Math.min(len, 10.0);
      const mid = (s0 + s1) * 0.5;
      const g0 = mid - gateW * 0.5;
      const g1 = mid + gateW * 0.5;
      const lx = axis === 'H' ? mid : fixedCoord;
      const ly = axis === 'H' ? fixedCoord : mid;
      const [gx, gy] = rotPt(ox, oy, lx, ly, rot);
      outThings.push({ kind: 'wall', x: gx, y: gy, ang: worldAng, w: gateW, d: WALL_D, gate: true });
      outGates.push({ x: gx, y: gy, ang: worldAng });
      emitPlain(s0, g0);
      emitPlain(g1, s1);
    } else {
      emitPlain(s0, s1);
    }
  }
}

/** Recursive BSP block subdivision with organic split ratios. */
function subdivideBlock(rect: Rect, front: EdgeSide, rng: Rng, maxW = 35, maxH = 29): { rect: Rect; front: EdgeSide }[] {
  const w = rect.x1 - rect.x0;
  const h = rect.y1 - rect.y0;
  if (w <= maxW && h <= maxH) return [{ rect, front }];
  const splitX = w >= h && w >= 35;
  const splitY = !splitX && h >= 29;
  if (splitX) {
    const t = 0.43 + rng.next() * 0.14;
    const xm = rect.x0 + w * t;
    return [
      ...subdivideBlock({ x0: rect.x0, y0: rect.y0, x1: xm - 1.4, y1: rect.y1 }, front, rng, maxW, maxH),
      ...subdivideBlock({ x0: xm + 1.4, y0: rect.y0, x1: rect.x1, y1: rect.y1 }, front, rng, maxW, maxH),
    ];
  }
  if (splitY) {
    const t = 0.43 + rng.next() * 0.14;
    const ym = rect.y0 + h * t;
    return [
      ...subdivideBlock({ x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: ym - 1.4 }, front, rng, maxW, maxH),
      ...subdivideBlock({ x0: rect.x0, y0: ym + 1.4, x1: rect.x1, y1: rect.y1 }, front, rng, maxW, maxH),
    ];
  }
  return [{ rect, front }];
}

/**
 * Builds an organically rotated, watertight Chinese Siheyuan compound inside a parcel:
 * Rotating the entire compound (houses + exact-length sealed walls + 90-degree corner piers + yard floor)
 * by a gentle seeded angle (±4°..±12°) breaks the rigid Manhattan grid while keeping every corner sealed!
 */
function populateSiheyuanParcel(
  parcel: Rect,
  front: EdgeSide,
  rng: Rng,
  outParcels: VillageParcel[],
  outThings: VillageThingPlan[],
  outCorners: [number, number, number][],
  outGates: { x: number; y: number; ang: number }[],
  tiltRange: [number, number] = [0.065, 0.18],
) {
  const pad = 1.1 + rng.next() * 1.1;
  const pw = parcel.x1 - parcel.x0 - pad * 2;
  const ph = parcel.y1 - parcel.y0 - pad * 2;
  if (pw < 14.5 || ph < 13.5) return;

  const ox = (parcel.x0 + parcel.x1) * 0.5 + (rng.next() - 0.5) * 1.4;
  const oy = (parcel.y0 + parcel.y1) * 0.5 + (rng.next() - 0.5) * 1.4;
  const tiltMag = tiltRange[0] + rng.next() * (tiltRange[1] - tiltRange[0]);
  const rot = (rng.next() < 0.5 ? -1 : 1) * tiltMag;

  outParcels.push({ box: { cx: ox, cy: oy, w: pw, h: ph, ang: rot }, front, kind: 'siheyuan' });

  const x0 = -pw * 0.5;
  const x1 = pw * 0.5;
  const y0 = -ph * 0.5;
  const y1 = ph * 0.5;

  const holesN: Interval[] = [];
  const holesS: Interval[] = [];
  const holesW: Interval[] = [];
  const holesE: Interval[] = [];
  const cornerOccupied = { NW: false, NE: false, SW: false, SE: false };

  const mainW = Math.min(11.4, Math.max(8.2, pw * 0.44));
  const mainD = 6.1;
  const mainH = mainW > 10.2 ? 6.6 : 5.4;
  const wingW = Math.min(9.2, Math.max(7.4, ph * 0.42));
  const wingD = 5.6;

  const pushLocal = (kind: RtThingKind, lx: number, ly: number, localAng: number, w?: number, d?: number, h?: number) => {
    const [wx, wy] = rotPt(ox, oy, lx, ly, rot);
    outThings.push({ kind, x: wx, y: wy, ang: localAng + rot, w, d, h });
  };

  if (front === 'S' || front === 'E' || front === 'W') {
    const hx = Math.max(x0 + mainW * 0.5 + 0.5, Math.min(x1 - mainW * 0.5 - 0.5, (rng.next() - 0.5) * 3.0));
    const hy = y0 + mainD * 0.5;
    pushLocal('house', hx, hy, 0, mainW, mainD, mainH);
    holesN.push([hx - mainW * 0.5 - 0.1, hx + mainW * 0.5 + 0.1]);
    if (hx - mainW * 0.5 <= x0 + 0.8) {
      holesW.push([y0, y0 + mainD + 0.1]);
      cornerOccupied.NW = true;
    }
    if (hx + mainW * 0.5 >= x1 - 0.8) {
      holesE.push([y0, y0 + mainD + 0.1]);
      cornerOccupied.NE = true;
    }
    if (pw >= 23.5) {
      const side = hx > 0 ? -1 : 1;
      const w2 = 8.2;
      const hx2 = hx + side * ((mainW + w2) * 0.5 + 1.5);
      if (hx2 - w2 * 0.5 >= x0 + 0.4 && hx2 + w2 * 0.5 <= x1 - 0.4) {
        pushLocal('house', hx2, y0 + 5.7 * 0.5, 0, w2, 5.7, 5.2);
        holesN.push([hx2 - w2 * 0.5 - 0.1, hx2 + w2 * 0.5 + 0.1]);
      }
    }
    if (ph >= 15.5 && pw >= 16.5) {
      const wingEast = front === 'W' ? true : front === 'E' ? false : rng.next() < 0.5;
      const wy = Math.min(y1 - wingW * 0.5 - 0.7, Math.max(y0 + mainD + wingW * 0.5 + 0.6, 1.0));
      if (wy - wingW * 0.5 >= y0 + mainD + 0.3 && wy + wingW * 0.5 <= y1 - 0.4) {
        if (wingEast) {
          pushLocal('house', x1 - wingD * 0.5, wy, HALF_PI, wingW, wingD, 5.2);
          holesE.push([wy - wingW * 0.5 - 0.1, wy + wingW * 0.5 + 0.1]);
        } else {
          pushLocal('house', x0 + wingD * 0.5, wy, -HALF_PI, wingW, wingD, 5.2);
          holesW.push([wy - wingW * 0.5 - 0.1, wy + wingW * 0.5 + 0.1]);
        }
      }
    }
  } else {
    const hx = Math.max(x0 + mainW * 0.5 + 0.5, Math.min(x1 - mainW * 0.5 - 0.5, (rng.next() - 0.5) * 3.0));
    const hy = y1 - mainD * 0.5;
    pushLocal('house', hx, hy, Math.PI, mainW, mainD, mainH);
    holesS.push([hx - mainW * 0.5 - 0.1, hx + mainW * 0.5 + 0.1]);
    if (pw >= 23.5) {
      const side = hx > 0 ? -1 : 1;
      const w2 = 8.2;
      const hx2 = hx + side * ((mainW + w2) * 0.5 + 1.5);
      if (hx2 - w2 * 0.5 >= x0 + 0.4 && hx2 + w2 * 0.5 <= x1 - 0.4) {
        pushLocal('house', hx2, y1 - 5.7 * 0.5, Math.PI, w2, 5.7, 5.2);
        holesS.push([hx2 - w2 * 0.5 - 0.1, hx2 + w2 * 0.5 + 0.1]);
      }
    }
    if (ph >= 15.5 && pw >= 16.5) {
      const wingEast = rng.next() < 0.5;
      const wy = Math.max(y0 + wingW * 0.5 + 0.7, Math.min(y1 - mainD - wingW * 0.5 - 0.6, -1.0));
      if (wy + wingW * 0.5 <= y1 - mainD - 0.3 && wy - wingW * 0.5 >= y0 + 0.4) {
        if (wingEast) {
          pushLocal('house', x1 - wingD * 0.5, wy, HALF_PI, wingW, wingD, 5.2);
          holesE.push([wy - wingW * 0.5 - 0.1, wy + wingW * 0.5 + 0.1]);
        } else {
          pushLocal('house', x0 + wingD * 0.5, wy, -HALF_PI, wingW, wingD, 5.2);
          holesW.push([wy - wingW * 0.5 - 0.1, wy + wingW * 0.5 + 0.1]);
        }
      }
    }
  }

  const inset = WALL_D * 0.5;
  const cPad = WALL_D * 0.62;
  sealEdgeLocal(outThings, outCorners, outGates, ox, oy, rot, 'H', y0 + inset, x0 + inset + cPad, x1 - inset - cPad, holesN, Math.PI, front === 'N');
  sealEdgeLocal(outThings, outCorners, outGates, ox, oy, rot, 'H', y1 - inset, x0 + inset + cPad, x1 - inset - cPad, holesS, 0, front === 'S');
  sealEdgeLocal(outThings, outCorners, outGates, ox, oy, rot, 'V', x0 + inset, y0 + inset + cPad, y1 - inset - cPad, holesW, HALF_PI, front === 'W');
  sealEdgeLocal(outThings, outCorners, outGates, ox, oy, rot, 'V', x1 - inset, y0 + inset + cPad, y1 - inset - cPad, holesE, -HALF_PI, front === 'E');

  const addCorner = (lx: number, ly: number) => {
    const [wx, wy] = rotPt(ox, oy, lx, ly, rot);
    outCorners.push([wx, wy, rot]);
  };
  if (!cornerOccupied.NW) addCorner(x0 + inset, y0 + inset);
  if (!cornerOccupied.NE) addCorner(x1 - inset, y0 + inset);
  if (!cornerOccupied.SW) addCorner(x0 + inset, y1 - inset);
  if (!cornerOccupied.SE) addCorner(x1 - inset, y1 - inset);

  const treeY = front === 'N' ? y0 + ph * 0.36 : y1 - ph * 0.36;
  if (rng.next() < 0.85) {
    pushLocal('tree', (rng.next() - 0.5) * 4.0, treeY, 0);
  }
  if (rng.next() < 0.34) {
    pushLocal('cart', rng.next() < 0.5 ? -3.0 : 3.0, (rng.next() - 0.5) * 2.2, (rng.next() - 0.5) * 0.9);
  }
}

/**
 * Packs a dense Wuxia Rooftop Ward engineered for roof-to-roof qinggong combat (RT_QINGGONG.range = 9 m, up = 6 m):
 * - Tight eave-to-eave leap spacing (1.7..3.8 m) across 2 to 3 interlocking rooftop tiers
 * - Cascading heights (4.9..5.7 m 1-story shops & tea-houses <-> 6.8..7.6 m 2-story balcony inns)
 * - Subtle organic block tilt + staggered street setbacks so rooflines undulate naturally without encroaching on main roads
 * - Oriented ashlar courtyard paving underneath (matched to exact ward rotation via zone.a) + overhead alley lantern garlands
 */
function populateRooftopWard(
  rect: Rect,
  front: 'N' | 'S',
  rot: number,
  style: 'town' | 'city',
  rng: Rng,
  outParcels: VillageParcel[],
  outThings: VillageThingPlan[],
  outAlleys: { x: number; y: number; span: number; ang: number }[],
  outStalls: { x: number; y: number; ang: number }[],
) {
  const rawW = rect.x1 - rect.x0;
  const rawH = rect.y1 - rect.y0;
  // Shrink safely so rotated corners stay well clear of adjacent wide Main Roads
  const sinA = Math.sin(Math.abs(rot));
  const pw = rawW - rawH * sinA * 0.95 - 0.8;
  const ph = rawH - rawW * sinA * 0.95 - 0.8;
  if (pw < 14.5 || ph < 12.5) return;

  const ox = (rect.x0 + rect.x1) * 0.5;
  const oy = (rect.y0 + rect.y1) * 0.5;

  outParcels.push({
    box: { cx: ox, cy: oy, w: pw + 0.6, h: ph + 0.6, ang: rot },
    front,
    kind: 'siheyuan',
  });

  const pushLocal = (kind: RtThingKind, lx: number, ly: number, localAng: number, w?: number, d?: number, h?: number) => {
    const [wx, wy] = rotPt(ox, oy, lx, ly, rot);
    outThings.push({ kind, x: wx, y: wy, ang: localAng + rot, w, d, h });
  };

  // Build rows from the street-facing edge inward (dir = +1 when front is N / top, -1 when front is S / bottom)
  const dir = front === 'N' ? 1 : -1;
  const streetEdgeY = front === 'N' ? -ph * 0.5 : ph * 0.5;
  const streetFaceAng = front === 'N' ? Math.PI : 0;
  const inwardFaceAng = front === 'N' ? 0 : Math.PI;

  const rows: { centerY: number; depth: number; isFront: boolean; isMid: boolean }[] = [];
  let cursor = 0;
  let rowIdx = 0;
  while (rowIdx < 4) {
    const depth = rowIdx === 0 ? (style === 'city' ? 6.4 : 6.1) : 5.7;
    if (cursor + depth > ph + 0.3) break;
    const centerY = streetEdgeY + dir * (cursor + depth * 0.5);
    rows.push({ centerY, depth, isFront: rowIdx === 0, isMid: rowIdx === 1 });
    // Narrow qinggong-jumpable lane/pocket yard gap between rows (2.5..3.9 m!)
    const rowGap = rowIdx === 0 ? (style === 'city' ? 2.9 : 3.2) : 2.6;
    cursor += depth + rowGap;
    rowIdx++;
  }

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    const rowItems: { w: number; h: number; face: number; stagger: number; gapAfter: number }[] = [];
    let span = 0;
    let col = 0;
    const maxSpan = pw - 0.7;
    while (span < maxSpan - 6.8) {
      const rem = maxSpan - span;
      let wantTall = row.isFront
        ? (col + r) % 2 === 0 || (style === 'city' && rng.next() < 0.65)
        : rng.next() < (style === 'city' ? 0.42 : 0.32);
      if (rem < 9.4) wantTall = false;
      const minW = wantTall ? 9.4 : 7.0;
      const maxW = wantTall ? (style === 'city' ? 11.6 : 10.8) : 9.6;
      if (rem < minW) break;
      let w = minW + rng.next() * (maxW - minW);
      if (w > rem) w = rem;
      // If leftover after this building cannot fit another house, stretch cleanly to reach the ward corner
      if (rem - w < 8.6) w = Math.min(maxW + 1.4, rem);

      const stagger = row.isFront ? (rng.next() - 0.5) * 1.05 : (rng.next() - 0.5) * 0.8;
      const h = wantTall ? 6.8 + rng.next() * 0.85 : 5.0 + rng.next() * 0.75;
      const face = row.isFront
        ? streetFaceAng
        : r === rows.length - 1
          ? inwardFaceAng
          : col % 2 === 0
            ? streetFaceAng
            : inwardFaceAng;
      const gap = 1.85 + rng.next() * (style === 'city' ? 1.4 : 1.7);
      rowItems.push({ w, h, face, stagger, gapAfter: gap });
      span += w + gap;
      col++;
    }

    if (!rowItems.length) continue;
    const totalUsed =
      rowItems.reduce((s, it) => s + it.w, 0) +
      rowItems.slice(0, -1).reduce((s, it) => s + it.gapAfter, 0);
    // Distribute any small leftover slack across inter-house gaps (keeping every gap <= 3.6 m qinggong-jumpable!)
    const extra = Math.max(0, maxSpan - totalUsed);
    const gapBoost = rowItems.length > 1 ? Math.min(1.1, extra / (rowItems.length - 1)) : 0;
    const finalUsed = totalUsed + gapBoost * Math.max(0, rowItems.length - 1);
    let x = -finalUsed * 0.5;

    for (let i = 0; i < rowItems.length; i++) {
      const it = rowItems[i]!;
      const cx = x + it.w * 0.5;
      const cy = row.centerY + it.stagger;
      const microAng = (rng.next() - 0.5) * 0.045;
      pushLocal('house', cx, cy, it.face + microAng, it.w, row.depth, it.h);

      const gap = it.gapAfter + gapBoost;
      // Overhead crimson lantern garland anchored directly between adjacent street-fronting rooftops!
      if (row.isFront && i < rowItems.length - 1 && gap >= 2.0 && gap <= 4.0 && rng.next() < 0.62) {
        const [ax, ay] = rotPt(ox, oy, x + it.w + gap * 0.5, streetEdgeY + dir * 1.4, rot);
        outAlleys.push({ x: ax, y: ay, span: gap + 0.8, ang: rot });
      }
      if (row.isFront && rng.next() < 0.45) {
        const [sx, sy] = rotPt(ox, oy, cx + (rng.next() - 0.5) * 2.5, streetEdgeY - dir * 1.15, rot);
        outStalls.push({ x: sx, y: sy, ang: streetFaceAng + rot });
      }
      x += it.w + gap;
    }
  }

  // Single tucked blossom/shade tree peeking up from a rear pocket courtyard if room allows
  if (rows.length >= 2 && rng.next() < 0.65) {
    const midY = (rows[0]!.centerY + rows[1]!.centerY) * 0.5;
    pushLocal('tree', (rng.next() - 0.5) * (pw * 0.45), midY, 0);
  }
}

/** Helper to stamp evenly spaced lantern posts along both sides of a straight or curved thoroughfare. */
function pushRoadLanterns(
  out: [number, number, number][],
  pts: [number, number][],
  offset: number,
  spacing: number,
  skipFn?: (x: number, y: number) => boolean,
) {
  let acc = spacing * 0.4;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const roadAng = Math.atan2(dy, dx);
    let d = acc;
    while (d <= len) {
      const px = ax + ux * d;
      const py = ay + uy * d;
      for (const side of [-1, 1]) {
        const lx = px + nx * offset * side;
        const ly = py + ny * offset * side;
        if (!skipFn || !skipFn(lx, ly)) {
          out.push([lx, ly, -roadAng + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)]);
        }
      }
      d += spacing;
    }
    acc = d - len;
  }
}

// ── VARIANT 1: HAMLET (Small, Quiet Pastoral Crossroads Hamlet) ──────────────────────────────────────────────────

function planHamlet(seed: number, R: number): VillagePlan {
  const rng = new Rng(hashSeed(`realtime/village-hamlet-v1/${seed >>> 0}`));
  const V = Math.min(R * 0.58, 60);
  const plaza: Rect = { x0: -15.5, y0: -10.5, x1: 15.5, y1: 10.5 };

  const roadPaths: RoadPath[] = [
    {
      halfW: 3.9,
      strength: 0.9,
      pts: [
        [-R - 10, -3.5],
        [-58, 1.5],
        [-32, -1.8],
        [-14, 0.8],
        [4, 2.4],
        [24, -1.0],
        [56, 2.6],
        [R + 10, -1.5],
      ],
    },
    {
      halfW: 3.6,
      strength: 0.88,
      pts: [
        [3.5, -10.0],
        [4.2, 2.6],
        [0.4, 14.0],
        [2.2, 34.0],
        [-2.5, R + 8],
      ],
    },
  ];

  const things: VillageThingPlan[] = [];
  const corners: [number, number, number][] = [];
  const gates: { x: number; y: number; ang: number }[] = [];
  const parcels: VillageParcel[] = [{ box: { cx: 0, cy: 0, w: 31, h: 21, ang: 0 }, front: 'S', kind: 'plaza' }];
  const alleys: { x: number; y: number; span: number; ang: number }[] = [];
  const stalls: { x: number; y: number; ang: number }[] = [];
  const lanterns: [number, number, number][] = [
    [-14.2, -9.2, -Math.PI * 0.25],
    [14.2, -9.2, Math.PI * 1.25],
    [-14.2, 9.2, Math.PI * 0.25],
    [14.2, 9.2, Math.PI * 0.75],
    [-26.5, -5.2, 0],
    [26.5, 5.2, Math.PI],
  ];

  // Intimate Crossroads Hamlet core: 1 welcoming 2-story roadside tavern + 3 humble timber cottages
  things.push({ kind: 'house', x: -3.2, y: -13.8, ang: 0.04, w: 11.4, d: 6.4, h: 6.9 });
  things.push({ kind: 'house', x: 11.8, y: -12.6, ang: -0.07, w: 9.0, d: 5.8, h: 5.3 });
  things.push({ kind: 'house', x: -18.2, y: -4.2, ang: -HALF_PI + 0.09, w: 9.2, d: 5.8, h: 5.2 });
  things.push({ kind: 'house', x: 18.4, y: 3.6, ang: HALF_PI - 0.08, w: 9.2, d: 5.8, h: 5.3 });
  things.push({ kind: 'house', x: -9.8, y: 13.6, ang: Math.PI - 0.05, w: 9.4, d: 5.8, h: 5.4 });
  things.push({ kind: 'tower', x: 17.5, y: 13.8, ang: 0.12, w: 4.4, d: 4.4, h: 15.5 });

  // Stone well, rustic cargo cart & courtyard blossom trees
  things.push({ kind: 'well', x: 5.4 + (rng.next() - 0.5) * 1.2, y: 3.6 + (rng.next() - 0.5) * 1.0, ang: 0 });
  things.push({ kind: 'cart', x: -11.4, y: 6.4, ang: -0.35 });
  things.push({ kind: 'tree', x: -13.2, y: -12.8, ang: 0 });
  things.push({ kind: 'tree', x: 13.2, y: 10.6, ang: 0 });
  things.push({ kind: 'tree', x: 4.8, y: -17.8, ang: 0 });

  stalls.push(
    { x: 14.0, y: -5.8, ang: HALF_PI + 0.08 },
    { x: -13.8, y: 7.4, ang: -HALF_PI - 0.06 },
  );
  alleys.push({ x: -15.6, y: 3.2, span: 7.2, ang: HALF_PI });

  // 4 loosely scattered, gently tilted outer farmstead siheyuan compounds dissolving into rural meadow
  const farmBlocks: { rect: Rect; front: EdgeSide }[] = [
    { rect: { x0: -49.5, y0: -25.5, x1: -24.5, y1: -6.2 }, front: 'S' },
    { rect: { x0: 25.0, y0: -26.5, x1: 50.5, y1: -6.5 }, front: 'S' },
    { rect: { x0: -48.0, y0: 7.2, x1: -23.5, y1: 27.5 }, front: 'N' },
    { rect: { x0: 10.5, y0: 20.5, x1: 37.5, y1: 42.5 }, front: 'N' },
  ];
  for (const fb of farmBlocks) {
    const cx = (fb.rect.x0 + fb.rect.x1) * 0.5;
    const cy = (fb.rect.y0 + fb.rect.y1) * 0.5;
    if (Math.hypot(cx, cy) > R * 0.78) continue;
    populateSiheyuanParcel(fb.rect, fb.front, rng, parcels, things, corners, gates, [0.09, 0.21]);
  }

  return { variant: 'hamlet', villageRadius: V, plaza, roadPaths, parcels, corners, gates, alleys, stalls, lanterns, things };
}

// ── VARIANT 2: STREET (Approved Organic Market Village — Medium) ─────────────────────────────────────────────────

function planStreet(seed: number, R: number): VillagePlan {
  const rng = new Rng(hashSeed(`realtime/village-pcg-v3/${seed >>> 0}`));
  const V = Math.min(R * 0.90, 118);

  const plaza: Rect = { x0: -22.0, y0: -13.0, x1: 22.0, y1: 13.0 };

  const roadPaths: RoadPath[] = [
    {
      halfW: 4.5,
      pts: [
        [-V - 14, -2.5],
        [-72, 1.4],
        [-44, -1.2],
        [-22, 1.2],
        [-8, 3.2],
        [7.6, 5.2],
        [17.5, 2.2],
      ],
    },
    {
      halfW: 4.3,
      pts: [
        [28.5, 2.0],
        [44, -1.4],
        [72, 1.8],
        [V + 14, -1.0],
      ],
    },
    {
      halfW: 4.6,
      pts: [
        [7.4, -13.0],
        [7.8, -4.0],
        [7.4, 5.4],
        [1.2, 11.5],
        [-0.6, 22.0],
        [1.8, 42.0],
        [-2.0, V + 12],
      ],
    },
    {
      halfW: 3.1,
      pts: [
        [-34.5, -V],
        [-33.0, -34.0],
        [-32.2, -14.0],
        [-31.6, 1.0],
        [-32.8, 22.0],
        [-30.5, 48.0],
        [-33.0, V],
      ],
    },
    {
      halfW: 3.1,
      pts: [
        [33.5, -V],
        [32.2, -32.0],
        [32.6, -10.0],
        [32.0, 12.0],
        [33.8, 34.0],
        [31.5, V],
      ],
    },
    {
      halfW: 3.0,
      pts: [
        [-V, -27.5],
        [-52.0, -26.0],
        [-24.0, -27.2],
        [0.0, -26.4],
        [28.0, -27.5],
        [56.0, -25.8],
        [V, -27.2],
      ],
    },
    {
      halfW: 3.0,
      pts: [
        [-V, 26.8],
        [-48.0, 27.6],
        [-20.0, 26.2],
        [4.0, 27.4],
        [34.0, 26.0],
        [V, 27.2],
      ],
    },
  ];

  const things: VillageThingPlan[] = [];
  const corners: [number, number, number][] = [];
  const gates: { x: number; y: number; ang: number }[] = [];
  const parcels: VillageParcel[] = [{ box: { cx: 0, cy: 0, w: 44, h: 26, ang: 0 }, front: 'S', kind: 'plaza' }];
  const alleys: { x: number; y: number; span: number; ang: number }[] = [];
  const stalls: { x: number; y: number; ang: number }[] = [];
  const lanterns: [number, number, number][] = [
    [-20.4, -11.4, -Math.PI * 0.25],
    [20.4, -11.4, Math.PI * 1.25],
    [-20.4, 11.4, Math.PI * 0.25],
    [20.4, 11.4, Math.PI * 0.75],
    [-35.2, -5.8, 0],
    [-35.2, 5.8, Math.PI],
    [35.2, -5.8, 0],
    [35.2, 5.8, Math.PI],
    [-52.0, -5.8, 0],
    [52.0, 5.8, Math.PI],
    [-6.4, 22.8, Math.PI * 0.5],
    [6.4, 22.8, -Math.PI * 0.5],
  ];

  const inset = WALL_D * 0.5;
  const cPad = WALL_D * 0.62;

  things.push({ kind: 'house', x: -16.8, y: -15.4, ang: 0.03, w: 10.2, d: 6.2, h: 5.8 });
  things.push({ kind: 'house', x: -4.8, y: -17.0, ang: 0.0, w: 12.4, d: 7.0, h: 7.0 });
  things.push({ kind: 'house', x: 17.0, y: -15.6, ang: -0.04, w: 10.0, d: 6.2, h: 5.6 });
  sealEdgeLocal(
    things, corners, gates, 0, 0, 0, 'H', -13.5 - inset, -22.0 - inset + cPad, 22.0 + inset - cPad,
    [[-22.0, -11.4], [-11.1, 1.6], [11.8, 22.0]], 0, true,
  );

  things.push({ kind: 'house', x: 24.8, y: 2.8, ang: HALF_PI - 0.03, w: 10.2, d: 6.2, h: 5.6 });
  things.push({ kind: 'tower', x: 24.4, y: 15.6, ang: 0.05, w: 4.8, d: 4.8, h: 17.5 });
  sealEdgeLocal(
    things, corners, gates, 0, 0, 0, 'V', 21.8 + inset, -13.5 - inset + cPad, 13.2 + inset - cPad,
    [[-2.5, 8.0]], HALF_PI, false,
  );

  things.push({ kind: 'house', x: -25.4, y: -6.8, ang: -HALF_PI + 0.04, w: 9.8, d: 6.2, h: 5.6 });
  sealEdgeLocal(
    things, corners, gates, 0, 0, 0, 'V', -21.8 - inset, -13.5 - inset + cPad, 13.2 + inset - cPad,
    [[-11.8, -1.8], [-1.8, 5.8]], -HALF_PI, false,
  );

  things.push({ kind: 'house', x: -10.6, y: 16.6, ang: Math.PI - 0.04, w: 10.2, d: 6.2, h: 5.6 });
  things.push({ kind: 'house', x: 11.8, y: 15.6, ang: Math.PI + 0.03, w: 10.2, d: 6.2, h: 5.6 });
  sealEdgeLocal(
    things, corners, gates, 0, 0, 0, 'H', 13.2 + inset, -21.8 - inset + cPad, 21.8 + inset - cPad,
    [[-15.8, -5.4], [-5.4, 6.6], [6.6, 17.0]], Math.PI, false,
  );

  corners.push(
    [-21.8 - inset, -13.5 - inset, 0],
    [21.8 + inset, -13.5 - inset, 0],
    [-21.8 - inset, 13.2 + inset, 0],
    [21.8 + inset, 13.2 + inset, 0],
    [-21.8 - inset, 5.8, 0],
  );

  things.push({ kind: 'well', x: 7.4 + (rng.next() - 0.5) * 1.4, y: 5.4 + (rng.next() - 0.5) * 1.0, ang: 0 });
  things.push({ kind: 'cart', x: 17.2, y: 2.0, ang: 0.28 });
  things.push({ kind: 'cart', x: -16.6, y: 8.6, ang: -0.42 });
  things.push({ kind: 'tree', x: -18.0, y: 10.0, ang: 0 });
  things.push({ kind: 'tree', x: 7.4, y: -20.2, ang: 0 });
  things.push({ kind: 'tree', x: -19.2, y: -21.2, ang: 0 });
  things.push({ kind: 'tree', x: 18.8, y: 19.8, ang: 0 });

  stalls.push(
    { x: 20.4, y: -8.2, ang: HALF_PI + 0.06 },
    { x: 20.5, y: -4.8, ang: HALF_PI - 0.05 },
    { x: -20.4, y: 9.4, ang: -HALF_PI + 0.08 },
    { x: -42.5, y: -6.8, ang: 0.08 },
    { x: -50.5, y: 6.6, ang: Math.PI - 0.09 },
    { x: 43.0, y: -6.4, ang: -0.07 },
    { x: 51.0, y: 6.8, ang: Math.PI + 0.08 },
  );

  alleys.push(
    { x: -22.16, y: 2.0, span: 7.6, ang: HALF_PI },
    { x: 0.6, y: 13.56, span: 12.0, ang: 0 },
    { x: -32.2, y: -6.8, span: 7.0, ang: 0.04 },
  );

  if (V >= 54) {
    const hallRect: Rect = { x0: -28.0, y0: -57.5, x1: 28.0, y1: -30.5 };
    parcels.push({ box: { cx: 0, cy: -44.0, w: 56.0, h: 27.0, ang: 0 }, front: 'S', kind: 'temple' });
    things.push({ kind: 'hall', x: 0, y: -44.5, ang: 0 });
    sealEdgeLocal(things, corners, gates, 0, 0, 0, 'H', hallRect.y1 - inset, hallRect.x0 + inset + cPad, hallRect.x1 - inset - cPad, [], 0, true);
    sealEdgeLocal(things, corners, gates, 0, 0, 0, 'V', hallRect.x0 + inset, hallRect.y0 + inset + cPad, hallRect.y1 - inset - cPad, [], HALF_PI, false);
    sealEdgeLocal(things, corners, gates, 0, 0, 0, 'V', hallRect.x1 - inset, hallRect.y0 + inset + cPad, hallRect.y1 - inset - cPad, [], -HALF_PI, false);
    corners.push(
      [hallRect.x0 + inset, hallRect.y0 + inset, 0],
      [hallRect.x1 - inset, hallRect.y0 + inset, 0],
      [hallRect.x0 + inset, hallRect.y1 - inset, 0],
      [hallRect.x1 - inset, hallRect.y1 - inset, 0],
    );
    things.push({ kind: 'tree', x: -20.5, y: -35.2, ang: 0 });
    things.push({ kind: 'tree', x: 20.5, y: -35.2, ang: 0 });

    if (V >= 66) {
      const pagOx = -51.0;
      const pagOy = -44.0;
      const pagRot = -0.08;
      parcels.push({ box: { cx: pagOx, cy: pagOy, w: 28.5, h: 26.0, ang: pagRot }, front: 'S', kind: 'temple' });
      things.push({ kind: 'pagoda', x: pagOx, y: pagOy, ang: pagRot });
      sealEdgeLocal(things, corners, gates, pagOx, pagOy, pagRot, 'H', 13.0 - inset, -14.25 + inset + cPad, 14.25 - inset - cPad, [], 0, true);
      sealEdgeLocal(things, corners, gates, pagOx, pagOy, pagRot, 'V', -14.25 + inset, -13.0 + inset + cPad, 13.0 - inset - cPad, [], HALF_PI, false);
      sealEdgeLocal(things, corners, gates, pagOx, pagOy, pagRot, 'V', 14.25 - inset, -13.0 + inset + cPad, 13.0 - inset - cPad, [], -HALF_PI, false);
      for (const [lx, ly] of [
        [-14.25 + inset, -13.0 + inset],
        [14.25 - inset, -13.0 + inset],
        [-14.25 + inset, 13.0 - inset],
        [14.25 - inset, 13.0 - inset],
      ] as const) {
        const [wx, wy] = rotPt(pagOx, pagOy, lx, ly, pagRot);
        corners.push([wx, wy, pagRot]);
      }
      things.push({ kind: 'tree', x: pagOx + 8.0, y: pagOy + 7.2, ang: 0 });
    }
  }

  const rawBlocks: { rect: Rect; front: EdgeSide }[] = [];
  const innerEdge = Math.min(V - 4, 68.0);
  const outerEdge = Math.min(V - 4, 110.0);

  if (innerEdge > 50) {
    rawBlocks.push({ rect: { x0: -innerEdge, y0: -23.5, x1: -36.5, y1: -5.4 }, front: 'S' });
    rawBlocks.push({ rect: { x0: -innerEdge + 1.5, y0: 5.4, x1: -36.0, y1: 23.5 }, front: 'N' });
    rawBlocks.push({ rect: { x0: 36.2, y0: -23.2, x1: innerEdge, y1: -5.4 }, front: 'S' });
    rawBlocks.push({ rect: { x0: 36.8, y0: 5.4, x1: innerEdge - 1.0, y1: 23.5 }, front: 'N' });
  }
  if (V > 48) {
    const southMax = Math.min(V - 4, 58.0);
    rawBlocks.push({ rect: { x0: -29.0, y0: 30.5, x1: -5.6, y1: southMax }, front: 'N' });
    rawBlocks.push({ rect: { x0: 6.4, y0: 30.2, x1: 29.2, y1: southMax }, front: 'N' });
  }
  if (innerEdge > 52 && V > 54) {
    const midY = Math.min(V - 4, 58.0);
    rawBlocks.push({ rect: { x0: 36.2, y0: -midY, x1: innerEdge, y1: -30.5 }, front: 'S' });
    rawBlocks.push({ rect: { x0: -innerEdge, y0: 30.5, x1: -36.0, y1: midY }, front: 'N' });
    rawBlocks.push({ rect: { x0: 36.8, y0: 30.2, x1: innerEdge, y1: midY }, front: 'N' });
  }
  if (outerEdge > 88) {
    rawBlocks.push({ rect: { x0: -outerEdge, y0: -23.0, x1: -73.0, y1: -5.4 }, front: 'S' });
    rawBlocks.push({ rect: { x0: -outerEdge, y0: 5.4, x1: -73.0, y1: 23.0 }, front: 'N' });
    rawBlocks.push({ rect: { x0: 73.0, y0: -23.0, x1: outerEdge, y1: -5.4 }, front: 'S' });
    rawBlocks.push({ rect: { x0: 73.0, y0: 5.4, x1: outerEdge, y1: 23.0 }, front: 'N' });
  }
  if (V >= 74) {
    things.push({ kind: 'tower', x: -39.2, y: -21.2, ang: -0.10, w: 4.4, d: 4.4, h: 16.5 });
    things.push({ kind: 'tower', x: 39.6, y: 21.0, ang: 0.12, w: 4.4, d: 4.4, h: 16.5 });
  }

  const subParcels = rawBlocks
    .flatMap((b) => subdivideBlock(b.rect, b.front, rng))
    .filter(({ rect }) => {
      const cx = (rect.x0 + rect.x1) * 0.5;
      const cy = (rect.y0 + rect.y1) * 0.5;
      return Math.hypot(cx, cy) < R * 0.88;
    })
    .sort((a, b) => {
      const da = Math.hypot((a.rect.x0 + a.rect.x1) * 0.5, (a.rect.y0 + a.rect.y1) * 0.5);
      const db = Math.hypot((b.rect.x0 + b.rect.x1) * 0.5, (b.rect.y0 + b.rect.y1) * 0.5);
      return da - db;
    });

  for (const sp of subParcels) {
    populateSiheyuanParcel(sp.rect, sp.front, rng, parcels, things, corners, gates);
  }

  return { variant: 'street', villageRadius: V, plaza, roadPaths, parcels, corners, gates, alleys, stalls, lanterns, things };
}

// ── VARIANT 3: TOWN (Packed Wuxia Rooftop Market Town — Qinggong Roof-to-Roof!) ──────────────────────────────────

function planTown(seed: number, R: number): VillagePlan {
  const rng = new Rng(hashSeed(`realtime/village-town-v1/${seed >>> 0}`));
  const V = Math.min(R * 0.93, 122);
  const plaza: Rect = { x0: -13.0, y0: -9.5, x1: 13.0, y1: 9.5 };

  // Unmistakable wide golden-cobblestone Main Avenue & Cross-Street slicing cleanly through the packed rooftop sea!
  const mainEW: [number, number][] = [
    [-V - 14, -1.2],
    [-68, 0.9],
    [-34, -0.7],
    [0, 0.4],
    [34, -0.6],
    [68, 1.0],
    [V + 14, -0.8],
  ];
  const crossNS: [number, number][] = [
    [-0.8, -V - 10],
    [0.6, -54],
    [-0.5, -26],
    [0.4, 0],
    [-0.6, 28],
    [1.0, 58],
    [-0.5, V + 10],
  ];

  const roadPaths: RoadPath[] = [
    { halfW: 5.7, strength: 0.98, pts: mainEW },
    { halfW: 4.7, strength: 0.96, pts: crossNS },
    // Secondary outer loop lanes defining outer rooftop wards clearly
    {
      halfW: 3.1,
      strength: 0.86,
      pts: [
        [-45.0, -V * 0.85],
        [-44.2, -34.0],
        [-45.2, 0.0],
        [-44.0, 34.0],
        [-45.0, V * 0.85],
      ],
    },
    {
      halfW: 3.1,
      strength: 0.86,
      pts: [
        [45.0, -V * 0.85],
        [44.2, -34.0],
        [45.2, 0.0],
        [44.0, 34.0],
        [45.0, V * 0.85],
      ],
    },
    {
      halfW: 3.0,
      strength: 0.85,
      pts: [
        [-V * 0.85, -39.5],
        [-28.0, -38.8],
        [0.0, -39.5],
        [28.0, -38.8],
        [V * 0.85, -39.5],
      ],
    },
    {
      halfW: 3.0,
      strength: 0.85,
      pts: [
        [-V * 0.85, 39.5],
        [-28.0, 38.8],
        [0.0, 39.5],
        [28.0, 38.8],
        [V * 0.85, 39.5],
      ],
    },
  ];

  const coreThings: VillageThingPlan[] = [];
  const wardThings: VillageThingPlan[] = [];
  const corners: [number, number, number][] = [];
  const gates: { x: number; y: number; ang: number }[] = [];
  const parcels: VillageParcel[] = [{ box: { cx: 0, cy: 0, w: 26, h: 19, ang: 0 }, front: 'S', kind: 'plaza' }];
  const alleys: { x: number; y: number; span: number; ang: number }[] = [];
  const stalls: { x: number; y: number; ang: number }[] = [];
  const lanterns: [number, number, number][] = [];

  // Continuous glowing lantern colonnade framing both Main Thoroughfares so roads read instantly!
  const inCross = (x: number, y: number) => Math.abs(x) < 10.5 && Math.abs(y) < 10.5;
  pushRoadLanterns(lanterns, mainEW, 6.9, 15.0, (x, y) => inCross(x, y) || Math.abs(Math.abs(x) - 44.6) < 4.5);
  pushRoadLanterns(lanterns, crossNS, 5.9, 15.0, (x, y) => inCross(x, y) || Math.abs(Math.abs(y) - 39.2) < 4.5);

  // Iconic Crossroads Market focal landmarks (well off to the corner so duel center stays wide open)
  coreThings.push({ kind: 'well', x: 6.4, y: 5.8, ang: 0 });
  coreThings.push({ kind: 'cart', x: -7.8, y: -5.6, ang: 0.22 });
  coreThings.push({ kind: 'cart', x: 24.0, y: -6.4, ang: -0.14 });
  coreThings.push({ kind: 'cart', x: -24.5, y: 6.2, ang: 0.18 });

  // Rising Watchtower perches at key intersection corners + 5-Tier Pagoda overlooking the north quarter
  coreThings.push({ kind: 'tower', x: -10.8, y: -11.4, ang: -0.05, w: 4.5, d: 4.5, h: 17.0 });
  coreThings.push({ kind: 'tower', x: 10.8, y: 11.4, ang: 0.06, w: 4.5, d: 4.5, h: 17.0 });
  if (V >= 64) {
    coreThings.push({ kind: 'pagoda', x: 16.5, y: -49.5, ang: 0.04 });
    parcels.push({ box: { cx: 16.5, cy: -49.5, w: 22, h: 20, ang: 0.04 }, front: 'S', kind: 'temple' });
    coreThings.push({ kind: 'tower', x: -49.5, y: 11.2, ang: -0.06, w: 4.4, d: 4.4, h: 16.2 });
    coreThings.push({ kind: 'tower', x: 49.5, y: -11.2, ang: 0.06, w: 4.4, d: 4.4, h: 16.2 });
  }

  // Keep wide Main Avenue & Cross-Street majestically open to the sky (crimson garlands drape narrow hutong slits!)

  // Market stalls tucking organically along the wide Main Avenue sidewalks
  for (const sx of [-28, -16, 18, 30, -56, 56]) {
    stalls.push(
      { x: sx, y: -6.9, ang: 0.04 },
      { x: sx + 4.5, y: 6.9, ang: Math.PI - 0.04 },
    );
  }

  // Dense Qinggong Rooftop Wards packed around the Main Avenue & Cross-Street!
  const wards: { rect: Rect; front: 'N' | 'S'; rot: number }[] = [
    // 4 Inner Core Rooftop Quadrants (framed cleanly past the NW & SE corner Watchtowers — zero corner gaps!)
    { rect: { x0: -40.5, y0: -35.0, x1: -14.2, y1: -8.2 }, front: 'S', rot: -0.05 },
    { rect: { x0: 8.4, y0: -35.0, x1: 40.5, y1: -8.2 }, front: 'S', rot: 0.045 },
    { rect: { x0: -40.5, y0: 8.2, x1: -8.4, y1: 35.0 }, front: 'N', rot: 0.045 },
    { rect: { x0: 14.2, y0: 8.2, x1: 40.5, y1: 35.0 }, front: 'N', rot: -0.05 },
    // 4 Flanking East & West Main Avenue Rooftop Wards
    { rect: { x0: -82.0, y0: -35.0, x1: -49.5, y1: -8.4 }, front: 'S', rot: 0.06 },
    { rect: { x0: -82.0, y0: 8.4, x1: -49.5, y1: 35.0 }, front: 'N', rot: -0.05 },
    { rect: { x0: 49.5, y0: -35.0, x1: 82.0, y1: -8.4 }, front: 'S', rot: -0.06 },
    { rect: { x0: 49.5, y0: 8.4, x1: 82.0, y1: 35.0 }, front: 'N', rot: 0.05 },
    // North & South Outer Wards along the Cross-Street
    { rect: { x0: -40.5, y0: -67.0, x1: -8.4, y1: -43.5 }, front: 'S', rot: -0.06 },
    { rect: { x0: -40.5, y0: 43.5, x1: -8.4, y1: 68.0 }, front: 'N', rot: 0.06 },
    { rect: { x0: 8.4, y0: 43.5, x1: 40.5, y1: 68.0 }, front: 'N', rot: -0.05 },
  ];

  for (const w of wards) {
    const cx = (w.rect.x0 + w.rect.x1) * 0.5;
    const cy = (w.rect.y0 + w.rect.y1) * 0.5;
    if (Math.hypot(cx, cy) > R * 0.92) continue;
    populateRooftopWard(w.rect, w.front, w.rot, 'town', rng, parcels, wardThings, alleys, stalls);
  }

  // Sort ward rooftops inside-out by distance from the crossroads so dense inner blocks always fill completely!
  wardThings.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  const things = [...coreThings, ...wardThings];

  return { variant: 'town', villageRadius: V, plaza, roadPaths, parcels, corners, gates, alleys, stalls, lanterns, things };
}

// ── VARIANT 4: CITY (Grand Imperial Walled Quarter — Monumental Boulevard + Ultra-Packed Rooftops!) ──────────────

function planCity(seed: number, R: number): VillagePlan {
  const rng = new Rng(hashSeed(`realtime/village-city-v1/${seed >>> 0}`));
  const V = Math.min(R * 0.95, 134);
  const plaza: Rect = { x0: -16.0, y0: -11.0, x1: 16.0, y1: 11.0 };

  // Unmistakable monumental Grand Imperial Boulevard & Ceremonial Processional Way!
  const grandEW: [number, number][] = [
    [-V - 14, 0],
    [-46, 0],
    [0, 0],
    [46, 0],
    [V + 14, 0],
  ];
  const procNS: [number, number][] = [
    [0, -31.5],
    [0, 0],
    [0, 44.5],
    [0, V + 12],
  ];
  const westAve: [number, number][] = [
    [-46.0, -V * 0.88],
    [-46.0, 0],
    [-46.0, V * 0.88],
  ];
  const eastAve: [number, number][] = [
    [46.0, -V * 0.88],
    [46.0, 0],
    [46.0, V * 0.88],
  ];
  const southRing: [number, number][] = [
    [-V * 0.88, 44.5],
    [0, 44.5],
    [V * 0.88, 44.5],
  ];

  const roadPaths: RoadPath[] = [
    { halfW: 6.9, strength: 1.0, pts: grandEW }, // Grand 14 m Imperial East-West Boulevard
    { halfW: 5.8, strength: 1.0, pts: procNS }, // Grand 12 m Processional Way to Ancestral Palace
    { halfW: 4.2, strength: 0.94, pts: westAve }, // West Imperial Cross-Avenue
    { halfW: 4.2, strength: 0.94, pts: eastAve }, // East Imperial Cross-Avenue
    { halfW: 3.9, strength: 0.92, pts: southRing }, // South Market Ring Street
    {
      halfW: 3.4,
      strength: 0.88,
      pts: [
        [-V * 0.85, -35.0],
        [-46.0, -35.0],
        [-28.0, -35.0],
      ],
    },
    {
      halfW: 3.4,
      strength: 0.88,
      pts: [
        [28.0, -35.0],
        [46.0, -35.0],
        [V * 0.85, -35.0],
      ],
    },
  ];

  const coreThings: VillageThingPlan[] = [];
  const wardThings: VillageThingPlan[] = [];
  const corners: [number, number, number][] = [];
  const gates: { x: number; y: number; ang: number }[] = [];
  const parcels: VillageParcel[] = [{ box: { cx: 0, cy: 0, w: 32, h: 22, ang: 0 }, front: 'S', kind: 'plaza' }];
  const alleys: { x: number; y: number; span: number; ang: number }[] = [];
  const stalls: { x: number; y: number; ang: number }[] = [];
  const lanterns: [number, number, number][] = [];

  // Stately Imperial Lantern Colonnades framing the Grand Boulevard & Ceremonial Processional Way
  const inCentral = (x: number, y: number) => Math.abs(x) < 10.5 && Math.abs(y) < 10.5;
  pushRoadLanterns(lanterns, grandEW, 8.0, 14.0, (x, y) => inCentral(x, y) || Math.abs(Math.abs(x) - 46.0) < 6.0);
  pushRoadLanterns(lanterns, procNS, 7.0, 14.0, (x, y) => inCentral(x, y) || Math.abs(y - 44.5) < 5.5);

  const inset = WALL_D * 0.5;
  const cPad = WALL_D * 0.62;

  // 1. GRAND IMPERIAL ANCESTRAL PALACE PRECINCT crowning the North end of the Processional Way!
  if (V >= 58) {
    const palRect: Rect = { x0: -28.0, y0: -59.0, x1: 28.0, y1: -31.5 };
    parcels.push({ box: { cx: 0, cy: -45.25, w: 56.0, h: 27.5, ang: 0 }, front: 'S', kind: 'temple' });
    coreThings.push({ kind: 'hall', x: 0, y: -46.0, ang: 0 });
    // Sealed imperial palace courtyard walls + Ceremonial Gatehouse Archway dead-center on Processional Way!
    sealEdgeLocal(coreThings, corners, gates, 0, 0, 0, 'H', palRect.y1 - inset, palRect.x0 + inset + cPad, palRect.x1 - inset - cPad, [], 0, true);
    sealEdgeLocal(coreThings, corners, gates, 0, 0, 0, 'V', palRect.x0 + inset, palRect.y0 + inset + cPad, palRect.y1 - inset - cPad, [], HALF_PI, false);
    sealEdgeLocal(coreThings, corners, gates, 0, 0, 0, 'V', palRect.x1 - inset, palRect.y0 + inset + cPad, palRect.y1 - inset - cPad, [], -HALF_PI, false);
    corners.push(
      [palRect.x0 + inset, palRect.y0 + inset, 0],
      [palRect.x1 - inset, palRect.y0 + inset, 0],
      [palRect.x0 + inset, palRect.y1 - inset, 0],
      [palRect.x1 - inset, palRect.y1 - inset, 0],
    );
    coreThings.push({ kind: 'tree', x: -20.5, y: -36.5, ang: 0 });
    coreThings.push({ kind: 'tree', x: 20.5, y: -36.5, ang: 0 });

    // Twin 5-Tier Imperial Pagodas flanking the Ancestral Palace symmetrically!
    if (V >= 68) {
      coreThings.push({ kind: 'pagoda', x: -36.5, y: -47.0, ang: 0 });
      coreThings.push({ kind: 'pagoda', x: 36.5, y: -47.0, ang: 0 });
      parcels.push({ box: { cx: -36.5, cy: -47.0, w: 14.5, h: 16.0, ang: 0 }, front: 'S', kind: 'temple' });
      parcels.push({ box: { cx: 36.5, cy: -47.0, w: 14.5, h: 16.0, ang: 0 }, front: 'S', kind: 'temple' });
    }
  }

  // 2. Four Corner Imperial Watchtowers guarding the Grand Boulevard & Cross-Avenues
  coreThings.push({ kind: 'tower', x: -11.5, y: -12.0, ang: 0, w: 4.8, d: 4.8, h: 18.0 });
  coreThings.push({ kind: 'tower', x: 11.5, y: -12.0, ang: 0, w: 4.8, d: 4.8, h: 18.0 });
  coreThings.push({ kind: 'tower', x: -53.0, y: 12.0, ang: 0, w: 4.6, d: 4.6, h: 17.0 });
  coreThings.push({ kind: 'tower', x: 53.0, y: 12.0, ang: 0, w: 4.6, d: 4.6, h: 17.0 });

  // Central Imperial Crossroad focal props (keep main center clear for duels!)
  coreThings.push({ kind: 'well', x: 9.2, y: 7.4, ang: 0 });
  coreThings.push({ kind: 'cart', x: -19.5, y: 7.2, ang: 0.12 });
  coreThings.push({ kind: 'cart', x: 26.0, y: -7.2, ang: -0.15 });

  // Vibrant Market Stalls lining both promenades of the Grand Boulevard (wide avenues remain open to the sky!)
  for (const sx of [-32, -21, 21, 32, -62, -74, 62, 74]) {
    stalls.push(
      { x: sx, y: -8.0, ang: 0 },
      { x: sx + 3.5, y: 8.0, ang: Math.PI },
    );
  }

  // 3. ULTRA-PACKED MULTI-TIER IMPERIAL ROOFTOP WARDS flanking the Grand Boulevard & Cross-Avenues!
  const wards: { rect: Rect; front: 'N' | 'S'; rot: number }[] = [
    // Inner Boulevard Wards (immediate dense multi-story rooftops framing the Grand Boulevard!)
    { rect: { x0: -40.5, y0: -29.8, x1: -14.8, y1: -9.4 }, front: 'S', rot: 0.0 },
    { rect: { x0: 14.8, y0: -29.8, x1: 40.5, y1: -9.4 }, front: 'S', rot: 0.0 },
    { rect: { x0: -40.5, y0: 9.4, x1: -8.8, y1: 39.2 }, front: 'N', rot: 0.025 },
    { rect: { x0: 8.8, y0: 9.4, x1: 40.5, y1: 39.2 }, front: 'N', rot: -0.025 },
    // Outer East & West Boulevard Wards (3-deep dense rooftop sea!)
    { rect: { x0: -88.0, y0: -30.5, x1: -51.5, y1: -9.4 }, front: 'S', rot: -0.035 },
    { rect: { x0: -88.0, y0: 9.4, x1: -51.5, y1: 39.2 }, front: 'N', rot: 0.035 },
    { rect: { x0: 51.5, y0: -30.5, x1: 88.0, y1: -9.4 }, front: 'S', rot: 0.035 },
    { rect: { x0: 51.5, y0: 9.4, x1: 88.0, y1: 39.2 }, front: 'N', rot: -0.035 },
    // South Market Ring Outer Wards
    { rect: { x0: -40.5, y0: 49.5, x1: -8.8, y1: 78.0 }, front: 'N', rot: -0.04 },
    { rect: { x0: 8.8, y0: 49.5, x1: 40.5, y1: 78.0 }, front: 'N', rot: 0.04 },
    // Far NW & NE Outer Imperial Quarters
    { rect: { x0: -84.0, y0: -64.0, x1: -51.5, y1: -39.8 }, front: 'S', rot: 0.04 },
    { rect: { x0: 51.5, y0: -64.0, x1: 84.0, y1: -39.8 }, front: 'S', rot: -0.04 },
  ];

  for (const w of wards) {
    const cx = (w.rect.x0 + w.rect.x1) * 0.5;
    const cy = (w.rect.y0 + w.rect.y1) * 0.5;
    if (Math.hypot(cx, cy) > R * 0.94) continue;
    populateRooftopWard(w.rect, w.front, w.rot, 'city', rng, parcels, wardThings, alleys, stalls);
  }

  // Prioritize inner & boulevard-fronting rooftops first so the central imperial skyline is packed to the brim!
  wardThings.sort((a, b) => {
    const scoreA = Math.hypot(a.x * 0.85, a.y * 1.15);
    const scoreB = Math.hypot(b.x * 0.85, b.y * 1.15);
    return scoreA - scoreB;
  });
  const things = [...coreThings, ...wardThings];

  return { variant: 'city', villageRadius: V, plaza, roadPaths, parcels, corners, gates, alleys, stalls, lanterns, things };
}

/**
 * Generates a deterministic Chinese village layout for the requested variant:
 *  - `hamlet`: Small quiet pastoral crossroads hamlet dissolving quickly into rural meadow
 *  - `street`: Medium organic Market Village with meandering lanes & angled sealed-wall siheyuan compounds
 *  - `town`:   Large packed Wuxia rooftop town built for qinggong roof-to-roof chasing with unmistakable Main Avenues
 *  - `city`:   Massive Imperial Walled Quarter with sweeping Grand Boulevard, Ancestral Palace, Twin Pagodas & ultra-packed wards
 */
export function planVillage(seed: number, R: number, variant?: string): VillagePlan {
  const v = normalizeVariant(variant);
  if (v === 'hamlet') return planHamlet(seed, R);
  if (v === 'town') return planTown(seed, R);
  if (v === 'city') return planCity(seed, R);
  return planStreet(seed, R);
}
