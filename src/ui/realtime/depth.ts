// R5.2, depth (plan.md; Jan at R5's end: "the depth in our game is all fucked up still"): what rock nearer the eye
// hides. The view is an orthographic camera tilted back, so on one pixel's line of sight the point nearer the eye is
// always the one further south (larger y), whatever the heights: a point at (y, z) is drawn at y − z·k, and walking
// a line of sight toward the eye raises y and z together. So the rock's renderer (GroundView) writes, for every pixel
// of its picture, the y of the ground it drew there, and anything drawn over the rock with a y of its own is hidden
// where the rock's is larger. Its height doesn't enter: a shot given a height (R5.4) is drawn higher up the screen
// and keeps its y, and the same test hides it.
//
// Two more things keep the test honest. A margin: a figure's hem and a boulder's footprint reach a little south of
// the point that stands for them. And a floor: rock only hides what is above it, never what stands on it, so a
// sword reaching south over the ground a figure stands on (or down off its ledge) is never cut by that ground; the
// rock's height at a pixel is (its y − the pixel's own y) / k.
import { BufferImageSource, Matrix, UniformGroup, type Container } from 'pixi.js';

/** Pixels across the rock's picture, and so across its depth. */
export const ROCK_PX = 1440;

let rock: {
  data: Uint8Array;
  source: BufferImageSource;
  uniforms: UniformGroup;
  mat: Matrix;
  vals: Float32Array;
} | null = null;

/**
 * The rock's depth as the shaders read it, one for the screen: each texel the y of the ground drawn there, in 16
 * bits over the map (red high, green low), and the uniforms that map a vertex's place on the canvas to it (uRockMat)
 * and say how (uRock: the map's width and its north edge in metres, the view's k, and 1 while on).
 */
export function rockDepth() {
  if (rock) return rock;
  const data = new Uint8Array(ROCK_PX * ROCK_PX * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const source = new BufferImageSource({
    resource: data,
    width: ROCK_PX,
    height: ROCK_PX,
    format: 'rgba8unorm',
    scaleMode: 'nearest',
  });
  const mat = new Matrix();
  const vals = new Float32Array(4);
  const uniforms = new UniformGroup({
    uRockMat: { value: mat, type: 'mat3x3<f32>' },
    uRock: { value: vals, type: 'vec4<f32>' },
  });
  rock = { data, source, uniforms, mat, vals };
  return rock;
}

/** Writes texel i's ground y (metres, the map `half` each side of its middle). */
export function putDepth(i: number, y: number, half: number) {
  const r = rockDepth();
  const e = Math.round(Math.min(1, Math.max(0, (y + half) / (2 * half))) * 65535);
  r.data[i * 4] = e >> 8;
  r.data[i * 4 + 1] = e & 255;
}

/**
 * Each frame, after the camera moves: where the rock's picture is on the canvas (`sprite`, ROCK_PX texels square),
 * the map's half width and the view's k; off (nothing hidden) with no sprite, or looking straight down.
 */
export function syncRock(sprite: Container | null, half: number, k: number) {
  const r = rockDepth();
  if (!sprite || k <= 0.01) {
    if (r.vals[3] !== 0) {
      r.vals[3] = 0;
      r.uniforms.update();
    }
    return;
  }
  const m = sprite.getGlobalTransform(r.mat, false).invert();
  // (from the canvas to the picture's texels, then to 0..1)
  m.a /= ROCK_PX;
  m.b /= ROCK_PX;
  m.c /= ROCK_PX;
  m.d /= ROCK_PX;
  m.tx /= ROCK_PX;
  m.ty /= ROCK_PX;
  r.vals[0] = half * 2;
  r.vals[1] = -half;
  r.vals[2] = k;
  r.vals[3] = 1;
  r.uniforms.update();
}

/** The vertex shader's part: `rockUV(aPosition)` is where a vertex falls on the rock's picture. */
export const ROCK_VERT = `
uniform mat3 uRockMat;
vec2 rockUV(vec2 p) {
  return (uRockMat * (uWorldTransformMatrix * uTransformMatrix * vec3(p, 1.0))).xy;
}`;

/**
 * The fragment shader's part: `rockHides(uv, d)` is 1 where the rock drawn at uv is nearer the eye than a thing whose
 * y (its margin added) is d.x, standing on ground d.y metres high (its margin added).
 */
export const ROCK_FRAG = `
uniform sampler2D uDepth;
uniform vec4 uRock;
float rockHides(vec2 uv, vec2 d) {
  if (uRock.w < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  vec4 t = texture(uDepth, uv);
  float ry = (t.r * 65280.0 + t.g * 255.0) / 65535.0 * uRock.x + uRock.y;
  float py = uv.y * uRock.x + uRock.y;
  return (ry > d.x && ry - py > d.y * uRock.z) ? 1.0 : 0.0;
}`;

/** A y no rock is ever nearer than: what the looks with no depth of their own are given (never hidden). */
export const NEVER = 1e7;
