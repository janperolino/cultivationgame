/** Canvas affine matrices; compose(A, B) applies B first, then A. No image or filesystem state. */
export type Affine = readonly [number, number, number, number, number, number];
export type Point = readonly [number, number];
export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];
export function applyMatrix(m: Affine, p: Point): Point {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}
export function compose(a: Affine, b: Affine): Affine {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}
export function inverse(m: Affine): Affine {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-10) throw new Error('Singular art registration matrix');
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}
export function frameMatrix(
  f: { x: number; y: number; width: number; height: number },
  sourceWidth: number,
  sourceHeight: number,
): Affine {
  return [f.width / sourceWidth, 0, 0, f.height / sourceHeight, f.x, f.y];
}
/** Lift a correction in reference-crop pixels into its parent's painting-pixel coordinate system. */
export function liftCorrection(
  local: Affine,
  frame: { x: number; y: number; width: number; height: number },
  sourceWidth: number,
  sourceHeight: number,
): Affine {
  const place = frameMatrix(frame, sourceWidth, sourceHeight);
  return compose(place, compose(local, inverse(place)));
}
export type FitParameters = readonly [number, number, number, number, number];
export function centredMatrix(q: FitParameters, w: number, h: number): Affine {
  const [sx, sy, angle, tx, ty] = q,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return [
    sx * c,
    sx * s,
    -sy * s,
    sy * c,
    w / 2 + tx - (sx * c * w) / 2 + (sy * s * h) / 2,
    h / 2 + ty - (sx * s * w) / 2 - (sy * c * h) / 2,
  ];
}
/** Bounded deterministic coordinate descent. The scorer measures reference -> candidate sampling. */
export function fitAffine(
  w: number,
  h: number,
  score: (matrix: Affine) => number,
  limits: FitParameters,
  initialSteps: FitParameters,
) {
  let q: FitParameters = [1, 1, 0, 0, 0],
    matrix = IDENTITY,
    best = score(matrix);
  const before = best,
    steps = [...initialSteps];
  for (let round = 0; round < 90 && Math.max(steps[3]!, steps[4]!) > 0.12; round++) {
    let improved = false;
    for (let k = 0; k < 5; k++)
      for (const sign of [-1, 1]) {
        const candidate = [...q] as [number, number, number, number, number];
        candidate[k]! += sign * steps[k]!;
        if (Math.abs(candidate[k]! - (k < 2 ? 1 : 0)) > limits[k]! + 1e-9) continue;
        const m = centredMatrix(candidate, w, h),
          value = score(m);
        if (value > best + 1e-10) {
          q = candidate;
          matrix = m;
          best = value;
          improved = true;
        }
      }
    if (!improved) for (let i = 0; i < 5; i++) steps[i]! *= 0.5;
  }
  return {
    before,
    after: best,
    referenceToImage: matrix,
    imageToReference: inverse(matrix),
    parameters: q,
  };
}
