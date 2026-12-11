// Shared 2D pan/zoom viewport math, camera easing, geometry helpers, and priority label placement
// used by both the World Map and nested City / POI Maps.
import type { Pt } from '../../core/map/geometry.ts';

export interface CameraView {
  x: number;
  y: number;
  /** Pixels per logical world unit (li on the world map, px on a city map). */
  k: number;
}

export interface LabelCandidate {
  pri: number;
  x: number;
  y: number;
  w: number;
  h: number;
  draw: () => void;
}

export const toScreen = (v: CameraView, W: number, H: number, p: Pt): [number, number] => [
  (p[0] - v.x) * v.k + W / 2,
  (p[1] - v.y) * v.k + H / 2,
];

export const toWorld = (
  v: CameraView,
  W: number,
  H: number,
  x: number,
  y: number,
): [number, number] => [(x - W / 2) / v.k + v.x, (y - H / 2) / v.k + v.y];

/** Zooms around a screen-space cursor position so the world point under the cursor stays fixed. */
export function zoomAround(
  cur: CameraView,
  W: number,
  H: number,
  sx: number,
  sy: number,
  factor: number,
  minK: number,
  maxK: number,
): CameraView {
  const before = toWorld(cur, W, H, sx, sy);
  const k = Math.max(minK, Math.min(maxK, cur.k * factor));
  const next = { ...cur, k };
  const after = toWorld(next, W, H, sx, sy);
  return {
    x: cur.x + before[0] - after[0],
    y: cur.y + before[1] - after[1],
    k,
  };
}

/** Clamps a camera view to world bounds and zoom limits. */
export function clampCamera(
  v: CameraView,
  bounds: readonly [number, number, number, number],
  minK: number,
  maxK: number,
): CameraView {
  return {
    x: Math.max(bounds[0], Math.min(bounds[2], v.x)),
    y: Math.max(bounds[1], Math.min(bounds[3], v.y)),
    k: Math.max(minK, Math.min(maxK, v.k)),
  };
}

/** Smoothly interpolates between two camera states. */
export function lerpCamera(a: CameraView, b: CameraView, t: number): CameraView {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    k: a.k + (b.k - a.k) * t,
  };
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws non-overlapping labels in priority order; priority >= forceThreshold always draws. */
export function placeLabels(
  labels: LabelCandidate[],
  forceThreshold = 90,
  held: readonly { x: number; y: number; w: number; h: number }[] = [],
): void {
  labels.sort((a, b) => b.pri - a.pri);
  // Room already held (the places' marks and names, ui/map/places.ts) is never written over.
  const taken: [number, number, number, number][] = held.map((b) => [b.x, b.y, b.x + b.w, b.y + b.h]);
  for (const l of labels) {
    const box: [number, number, number, number] = [l.x - 2, l.y - 2, l.x + l.w + 2, l.y + l.h + 2];
    if (
      l.pri < forceThreshold &&
      taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])
    )
      continue;
    taken.push(box);
    l.draw();
  }
}
