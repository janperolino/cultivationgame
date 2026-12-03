// R4.2 spike, the robe's folds: the bell drawn as cloth instead of a flat polygon (Jan, on the overhead sheet: "how
// would we do those folds?"). A ring mesh from the waist out past the hem; the fragment shader treats the cloth as a
// height field over (u round the waist, r out to the hem):
//   - each fold a rounded tube with a sharp crease between (|sin| profile), a few big folds at the waist that split
//     in two and two again toward the hem (6, 12, 24 round), uneven widths, curving as they go;
//   - the hem's springs twist the folds (the rim's sideways give, more toward the hem), so they sway with the cloth;
//   - lit per pixel from the rig's light, the bell sloping away under it: bright fold tops, dark creases, a silk sheen;
//   - the hem cut by the same folds (a wavy edge, not an arc), inked, with a trim band that follows it.
// Opaque, one draw, no textures yet: the painted sheet's colour can come in later as a texture sampled by (u, r).
import { Buffer, BufferUsage, Geometry, Mesh, Shader } from 'pixi.js';

/** Round the waist, and out from it (the last rings past the hem, for the folds to push the edge out). */
const AROUND = 96;
const OUT = 16;
/** How far past the rim the mesh reaches, as a share of the waist-to-rim length. */
export const FOLD_REACH = 1.12;
/** The look's knobs (live on window.__folds in dev): fold depth (m), the hem's wave, tier spacing, crease dark, shadow value. */
export const FOLD_KNOBS = { depth: 0.16, hemWave: 0.2, tierStep: 0.15, crease: 0.75, deep: 0.8 };
if (import.meta.env.DEV) (globalThis as unknown as { __folds?: unknown }).__folds = FOLD_KNOBS;

const vertex = `
in vec2 aPosition;
in vec2 aUV;
in vec4 aExtra;
out vec2 vUV;
out vec4 vExtra;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vExtra = aExtra;
}`;

const fragment = `
in vec2 vUV;
in vec4 vExtra;
out vec4 finalColor;
uniform vec3 uRobe;
uniform vec3 uTrim;
uniform vec3 uInk;
uniform vec2 uLight;
uniform float uTime;
uniform float uDepth;
uniform float uPx;
uniform float uTiers;
uniform vec4 uKnobs;
const float PI = 3.14159265;

// the folds' height at (u round, r out) for one tier (its own seed): 0 in a crease, 1 on a fold's top. A few big
// folds at the waist split in two toward the hem; their widths uneven and their lines curving.
float folds(float u, float r, float twist, float seed) {
  float w = u + twist * pow(r, 1.4) + seed * 0.37;
  w += 0.045 * sin(2.0 * PI * 2.0 * u + 1.3 + seed * 2.1) + 0.025 * sin(2.0 * PI * 3.0 * u + 0.4 + seed);
  w += 0.035 * r * r * sin(2.0 * PI * 1.0 * u + r * 2.5 + seed * 3.0);
  float a = pow(abs(sin(PI * 6.0 * w)), 0.6);
  float b = pow(abs(sin(PI * 12.0 * w + 0.5 * r)), 0.65);
  float c = pow(abs(sin(PI * 24.0 * w - 0.8 * r + 0.8)), 0.8);
  float h = mix(a, b, 0.6 * smoothstep(0.15, 0.7, r));
  h = mix(h, h * 0.85 + c * 0.15, smoothstep(0.6, 1.05, r));
  h += 0.05 * sin(uTime * 1.3 + u * 2.0 * PI * 3.0 + r * 4.0 + seed) * r;
  return h;
}

// a tier's hem at u: its base reach, pushed out by the fold tops and pulled in at the creases
float hem(float u, float base, float twist, float seed) {
  return base + uKnobs.x * base * (folds(u, base, twist, seed) - 0.55);
}

void main() {
  float u = vUV.x;
  float r = vUV.y;
  vec2 dir = normalize(vExtra.xy);
  float len = max(vExtra.z, 0.05);
  float twist = vExtra.w / (2.0 * PI);
  float aa = 1.5 / max(uPx * len, 1.0);

  // the tiers, outermost first: which one this pixel lies on is the innermost whose hem it is inside
  float tiers = clamp(uTiers, 1.0, 3.0);
  float seed = 0.0;
  float edge = hem(u, 0.97, twist, 0.0);
  float tier = 0.0;
  for (int k = 1; k < 3; k++) {
    if (float(k) >= tiers) break;
    float s = float(k) * 1.7;
    float base = 0.97 - uKnobs.y * float(k);
    float e = hem(u, base, twist * (1.0 - 0.25 * float(k)), s);
    if (r < e) {
      edge = e;
      seed = s;
      tier = float(k);
    }
  }
  // the tiers further in cast their shadow a little way out over this one
  float shade = 0.0;
  for (int k = 1; k < 3; k++) {
    if (float(k) >= tiers || float(k) <= tier) continue;
    float base = 0.97 - uKnobs.y * float(k);
    float e = hem(u, base, twist * (1.0 - 0.25 * float(k)), float(k) * 1.7);
    float d = r - e;
    if (d > 0.0) shade = max(shade, exp(-d / 0.05));
  }
  float alpha = 1.0 - smoothstep(edge - aa, edge, r);
  if (alpha <= 0.0) discard;
  float h = folds(u, r, twist, seed);

  // the surface: the bell sloping down and out, the folds standing off it (metres)
  float amp = uDepth * mix(0.45, 1.0, smoothstep(0.1, 0.9, r));
  float eu = 0.0015;
  float er = 0.01;
  float dhu = (folds(u + eu, r, twist, seed) - folds(u - eu, r, twist, seed)) / (2.0 * eu);
  float dhr = (folds(u, r + er, twist, seed) - folds(u, r - er, twist, seed)) / (2.0 * er);
  float arc = 2.0 * PI * max(r, 0.2) * len;
  float dzds = dhu * amp / arc;
  // each tier's cloth rolls over toward its hem
  float roll = smoothstep(edge - 0.12, edge, r) * 1.2;
  float dzdr = dhr * amp / len - mix(0.25, 1.1, r) - roll;
  vec3 rad = vec3(dir, 0.0);
  vec3 tng = vec3(-dir.y, dir.x, 0.0);
  vec3 n = normalize(vec3(0.0, 0.0, 1.0) - rad * dzdr - tng * dzds);
  vec3 l = normalize(vec3(uLight, 0.9));

  float diff = max(dot(n, l), 0.0) * 0.75 + 0.25;
  float ao = mix(1.0 - uKnobs.z, 1.0, smoothstep(0.0, 0.6, h));
  float sheen = pow(max(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0), 40.0);
  // the shadows cool and deepen the cloth's own colour rather than greying it
  vec3 deep = uRobe * uRobe * vec3(0.55, 0.5, 0.7) * uKnobs.w;
  float lit = diff * ao * (1.0 - 0.55 * shade);
  vec3 col = mix(deep, uRobe * 1.08, lit) + vec3(0.35) * sheen * ao * (1.0 - shade);
  // under the torso the cloth falls in its own shadow
  col *= mix(0.6, 1.0, smoothstep(0.05, 0.35, r));

  // a trim band that follows the wavy hem, lit like the cloth, and the ink round the edge
  float bw = 0.035 / len;
  float band = smoothstep(edge - 2.2 * bw - aa, edge - 2.2 * bw, r) - smoothstep(edge - bw - aa, edge - bw, r);
  // the trim on the outermost hem only; the tiers over it show by their edge and shadow
  col = mix(col, uTrim * (0.35 + 0.8 * lit) + vec3(0.4) * sheen, band * 0.95 * step(tier, 0.5));
  float ink = smoothstep(edge - 0.018 / len - aa, edge - 0.018 / len, r);
  col = mix(col, uInk, ink * mix(0.85, 0.45, step(0.5, tier)));

  finalColor = vec4(col * alpha, alpha);
}`;

const rgb = (c: number): [number, number, number] => [
  ((c >> 16) & 255) / 255,
  ((c >> 8) & 255) / 255,
  (c & 255) / 255,
];

/** The robe's bell as folded cloth: set its colours, then shape it each frame from the waist and the rim. */
export class RobeFolds {
  readonly mesh: Mesh<Geometry, Shader>;
  private readonly pos = new Float32Array((AROUND + 1) * (OUT + 1) * 2);
  private readonly extra = new Float32Array((AROUND + 1) * (OUT + 1) * 4);
  private readonly posBuf: Buffer;
  private readonly extraBuf: Buffer;
  private readonly uniforms: {
    uRobe: Float32Array;
    uTrim: Float32Array;
    uInk: Float32Array;
    uLight: Float32Array;
    uTime: number;
    uDepth: number;
    uPx: number;
    uTiers: number;
    uKnobs: Float32Array;
  };

  constructor() {
    const uv = new Float32Array((AROUND + 1) * (OUT + 1) * 2);
    const idx: number[] = [];
    for (let j = 0; j <= OUT; j++)
      for (let i = 0; i <= AROUND; i++) {
        const v = j * (AROUND + 1) + i;
        uv[v * 2] = i / AROUND;
        uv[v * 2 + 1] = (j / OUT) * FOLD_REACH;
        if (i < AROUND && j < OUT) {
          const a = v;
          const b = v + 1;
          const c = v + AROUND + 1;
          const d = c + 1;
          idx.push(a, b, d, a, d, c);
        }
      }
    const usage = BufferUsage.VERTEX | BufferUsage.COPY_DST;
    this.posBuf = new Buffer({ data: this.pos, usage });
    this.extraBuf = new Buffer({ data: this.extra, usage });
    const geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.posBuf, format: 'float32x2' },
        aUV: { buffer: new Buffer({ data: uv, usage: BufferUsage.VERTEX }), format: 'float32x2' },
        aExtra: { buffer: this.extraBuf, format: 'float32x4' },
      },
      indexBuffer: new Uint32Array(idx),
    });
    const shader = Shader.from({
      gl: { vertex, fragment },
      resources: {
        robe: {
          uRobe: { value: new Float32Array(3), type: 'vec3<f32>' },
          uTrim: { value: new Float32Array(3), type: 'vec3<f32>' },
          uInk: { value: new Float32Array(3), type: 'vec3<f32>' },
          uLight: { value: new Float32Array(2), type: 'vec2<f32>' },
          uTime: { value: 0, type: 'f32' },
          uDepth: { value: 0.09, type: 'f32' },
          uPx: { value: 300, type: 'f32' },
          uTiers: { value: 1, type: 'f32' },
          uKnobs: { value: new Float32Array(4), type: 'vec4<f32>' },
        },
      },
    });
    this.uniforms = shader.resources.robe.uniforms;
    this.mesh = new Mesh({ geometry, shader });
  }

  setColours(robe: number, trim: number, ink: number, tiers = 1) {
    this.uniforms.uTiers = tiers;
    this.uniforms.uRobe.set(rgb(robe));
    this.uniforms.uTrim.set(rgb(trim));
    this.uniforms.uInk.set(rgb(ink));
  }

  /**
   * Shapes the cloth: the waist's centre and half-sizes (local metres), the rim's points round from the front (local,
   * as the rig's springs leave them) and each one's sideways give from its rest (radians), the light's direction in the figure's frame, the clock.
   */
  shape(
    wx: number,
    wy: number,
    waistD: number,
    waistW: number,
    rim: number[],
    twist: number[],
    lx: number,
    ly: number,
    t: number,
  ) {
    const n = rim.length / 2;
    const at = (k: number) => {
      const m = ((k % n) + n) % n;
      return [rim[m * 2]!, rim[m * 2 + 1]!] as const;
    };
    for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2;
      // the rim at this angle: a Catmull-Rom curve through the springs' nodes
      const f = (i / AROUND) * n;
      const k = Math.floor(f);
      const s = f - k;
      const p0 = at(k - 1);
      const p1 = at(k);
      const p2 = at(k + 1);
      const p3 = at(k + 2);
      const cr = (q: 0 | 1) =>
        0.5 *
        (2 * p1[q] +
          (-p0[q] + p2[q]) * s +
          (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * s * s +
          (-p0[q] + 3 * p1[q] - 3 * p2[q] + p3[q]) * s * s * s);
      const rx = cr(0);
      const ry = cr(1);
      const x0 = wx + Math.cos(a) * waistD;
      const y0 = wy + Math.sin(a) * waistW;
      const dx = rx - x0;
      const dy = ry - y0;
      const len = Math.hypot(dx, dy) || 1;
      const tw = twist[k % n]! * (1 - s) + twist[(k + 1) % n]! * s;
      for (let j = 0; j <= OUT; j++) {
        const r = (j / OUT) * FOLD_REACH;
        const v = j * (AROUND + 1) + i;
        this.pos[v * 2] = x0 + dx * r;
        this.pos[v * 2 + 1] = y0 + dy * r;
        this.extra[v * 4] = dx / len;
        this.extra[v * 4 + 1] = dy / len;
        this.extra[v * 4 + 2] = len;
        this.extra[v * 4 + 3] = tw;
      }
    }
    this.posBuf.update();
    this.extraBuf.update();
    this.uniforms.uLight[0] = lx;
    this.uniforms.uLight[1] = ly;
    this.uniforms.uTime = t;
    const K = FOLD_KNOBS;
    this.uniforms.uDepth = K.depth;
    this.uniforms.uKnobs.set([K.hemWave, K.tierStep, K.crease, K.deep]);
    // screen pixels a metre, from last frame's transform
    const wt = this.mesh.worldTransform;
    this.uniforms.uPx = Math.hypot(wt.a, wt.b) * (globalThis.devicePixelRatio || 1);
  }
}
