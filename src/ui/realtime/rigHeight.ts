// Visual height only: simulation and collision coordinates are unchanged.
export const RIG_HEIGHT = { hem: 0.06, waist: 0.9, shoulder: 1.4, head: 1.7 };

/** The figure layer cancels camera squash. Project locally so its parent can still rotate it. */
export function projectRigPoint(x: number, y: number, z: number, facing: number, tilt: number) {
  const a = (Math.max(0, Math.min(65, tilt)) * Math.PI) / 180;
  const c = Math.cos(facing),
    s = Math.sin(facing);
  const dy = (x * s + y * c) * (Math.cos(a) - 1) - z * Math.sin(a);
  return { x: x + dy * s, y: y + dy * c };
}

export function handHeight(drop: number) {
  return RIG_HEIGHT.shoulder - 0.5 * Math.max(0, Math.min(1, drop));
}

/** Interpolate along an animated chain, including arms and hanging hair. */
export function chainHeight(
  x: number,
  y: number,
  points: readonly number[],
  heights: readonly number[],
) {
  let distance = Infinity,
    height = heights[0] ?? 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i]!,
      ay = points[i + 1]!;
    const dx = points[i + 2]! - ax,
      dy = points[i + 3]! - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
    if (d < distance) {
      distance = d;
      const h = heights[i / 2] ?? 0;
      height = h + ((heights[i / 2 + 1] ?? h) - h) * t;
    }
  }
  return height;
}
