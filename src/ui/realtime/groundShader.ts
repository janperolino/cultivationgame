// R5.7, the ground drawn by rule on the GPU (Jan: "cant we have an algorithm that places those cliff faces properly in
// accordance to a rule? ... our shi looks flaat as hell", and "an important thing is the resolution. Our goal should
// be at that or higher res even"). The test of the cliff faces, over the depth study's flat colour:
//  - every screen pixel finds the ground it shows by marching the heights (the column walk of groundView.ts, done
//    per pixel, so the picture is as sharp as the screen, not 1440 px over the map);
//  - around every cliff the ground is blocks (Jan: "make it more blocky"): cells about 3.5 m across, each a
//    flat-topped prism at the layout's height there, so a slope becomes stepped ledges and a rim follows the
//    blocks' outlines; each wall a plane between two blocks, lit or dark by the way it turns, as the painting's are;
//  - a steep place is a face, painted from a strip cut out of the painted canyon (tools/face-cut.ts): along the
//    cliff by metres east, and down it by absolute height, so a stratum lies at the same height on every cliff;
//    lit warm in its top metre or two and darker below, by the study's measured curve;
//  - a flat place is coloured by the study's curves (height, lip, foot, occlusion), as depthStudy.ts draws it.
// Depth and hiding still come from the canvas (groundView.ts), which the warp moves by a metre at most.
import {
  BufferImageSource,
  Container,
  Geometry,
  GlProgram,
  ImageSource,
  Mesh,
  Shader,
  UniformGroup,
} from 'pixi.js';
import { BINS, type Cue, type StudyFit, type StudyLayers } from './depthStudy.ts';

/** The curves' rows in their texture, in this order. */
const ROWS: ['top' | 'face', Cue][] = [
  ['top', 'height'],
  ['top', 'lip'],
  ['top', 'foot'],
  ['top', 'ao'],
  ['face', 'height'],
  ['face', 'down'],
];
const CW = 40;

/** Metres the face strip covers: across (24.5 px a metre) and of height (15.8 px a metre, seen at 40°). */
const FACE_PX = { across: 24.5, height: 15.8 };

const VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPos = aPosition;
}`;

/** A curve's lookup for row r: its bins and range, as GLSL. */
const curveFns = ROWS.map(([, cue], r) => {
  const b = BINS[cue];
  return `float c${r}(float v, int ch) {
  float t = v / ${b.max.toFixed(1)} * ${b.n.toFixed(1)} - 0.5;
  float i = clamp(floor(t), 0.0, ${(b.n - 1).toFixed(1)});
  float u = clamp(t - i, 0.0, 1.0);
  float a = texelFetch(uCurves, ivec2(int(i), ${r}), 0)[ch];
  float b = texelFetch(uCurves, ivec2(int(min(i + 1.0, ${(b.n - 1).toFixed(1)})), ${r}), 0)[ch];
  return mix(a, b, u);
}`;
}).join('\n');

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uHeights;
uniform sampler2D uCues;
uniform sampler2D uCurves;
uniform sampler2D uFace;
uniform sampler2D uTop;
uniform vec4 uTopSize;   // metres the top patch covers, across and down
uniform sampler2D uCells;
uniform vec4 uCellsInfo; // metres a cell, cells a side
uniform vec4 uGround;  // half, k, peak, FN
uniform vec4 uGrid;    // G, face metres across, face metres of height, rough (m)
uniform vec4 uTopBase; // log colour
uniform vec4 uFaceBase;

${curveFns}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) - 0.5;
}
float hRaw(vec2 p) {
  float half_ = uGround.x;
  float fn = uGround.w;
  vec2 f = clamp((p + half_) / (2.0 * half_) * fn - 0.5, vec2(0.0), vec2(fn - 1.001));
  ivec2 i = ivec2(floor(f));
  vec2 u = f - floor(f);
  float a = texelFetch(uHeights, i, 0).r;
  float b = texelFetch(uHeights, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uHeights, i + ivec2(0, 1), 0).r;
  float d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// The blocks: cells about 3.5 m across (a jittered grid, one texel each: centre x, y, its block's height, and 1 where
// it is a block), the nearest two found among the 3 x 3 around. A cell is a block where the layout drops within it,
// so around every cliff the ground is flat-topped prisms with sheer walls between them, and elsewhere the layout.
void vor(vec2 p, out vec4 a, out vec4 b, out float d1, out float d2) {
  float S = uCellsInfo.x;
  int N = int(uCellsInfo.y);
  // (a little warp, so a block's outline isn't a clean polygon)
  vec2 w = p + uGrid.w * vec2(noise(p * 0.9), noise(p * 0.9 + 13.0));
  ivec2 g = ivec2(floor((w + uGround.x) / S));
  d1 = 1e9;
  d2 = 1e9;
  a = vec4(0.0);
  b = vec4(0.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      ivec2 q = clamp(g + ivec2(i, j), ivec2(0), ivec2(N - 1));
      vec4 c = texelFetch(uCells, q, 0);
      float d = distance(w, c.xy);
      if (d < d1) { d2 = d1; b = a; d1 = d; a = c; }
      else if (d < d2 && c.xy != a.xy) { d2 = d; b = c; }
    }
}
float H(vec2 p) {
  vec4 a; vec4 b; float d1; float d2;
  vor(p, a, b, d1, d2);
  return a.w > 0.5 ? a.z : hRaw(p);
}
vec4 cue(vec2 p) {
  float half_ = uGround.x;
  float g = uGrid.x;
  vec2 f = clamp((p + half_) / (2.0 * half_) * g - 0.5, vec2(0.0), vec2(g - 1.001));
  ivec2 i = ivec2(floor(f));
  vec2 u = f - floor(f);
  vec4 a = texelFetch(uCues, i, 0);
  vec4 b = texelFetch(uCues, i + ivec2(1, 0), 0);
  vec4 c = texelFetch(uCues, i + ivec2(0, 1), 0);
  vec4 d = texelFetch(uCues, i + ivec2(1, 1), 0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  float half_ = uGround.x;
  float k = uGround.y;
  float peak = max(uGround.z, 1.0);
  float X = vPos.x;
  float Y = vPos.y;
  // the ground this pixel shows: the southmost point whose drawn row (y − h·k) is at or above it
  float hi = min(half_, Y + peak * k + 0.01);
  float y = hi;
  float prev = hi;
  bool found = false;
  for (int i = 0; i < 200; i++) {
    if (y - H(vec2(X, y)) * k <= Y) { found = true; break; }
    prev = y;
    y -= 0.5;
    if (y < -half_) break;
  }
  if (!found) discard;
  float lo = y;
  float up = prev;
  for (int i = 0; i < 8; i++) {
    float mid = 0.5 * (lo + up);
    if (mid - H(vec2(X, mid)) * k <= Y) lo = mid; else up = mid;
  }
  vec2 p = vec2(X, lo);
  vec4 a; vec4 b; float d1; float d2;
  vor(p, a, b, d1, d2);
  float top = a.w > 0.5 ? a.z : hRaw(p);
  // the height this pixel shows: the ground at p, or a wall hanging under its rim (drawn at y - z*k = Y)
  float z = (lo - Y) / k;
  float down = top - z;
  vec3 col;
  // (the block in front, south: a step down to it under 0.6 m reads as ground, not a wall)
  vec4 s2; vec4 t2; float e1; float e2;
  vor(p + vec2(0.0, 0.4), s2, t2, e1, e2);
  float low = s2.w > 0.5 ? s2.z : hRaw(p + vec2(0.0, 0.4));
  if (down > 0.12 && top - low > 0.6) {
    // a wall: the plane between this block and the one in front, facing out from it
    vec2 n;
    if (s2.xy != a.xy) n = normalize(s2.xy - a.xy);
    else {
      float e = 0.3;
      vec2 g = vec2(hRaw(p + vec2(e, 0.0)) - hRaw(p - vec2(e, 0.0)), hRaw(p + vec2(0.0, e)) - hRaw(p - vec2(0.0, e)));
      n = length(g) > 0.0 ? -normalize(g) : vec2(0.0, 1.0);
    }
    // the strip along the wall, each block its own stretch of it, and down it by absolute height (strata level)
    vec2 t = vec2(-n.y, n.x);
    float u = dot(p, t) / uGrid.y + hash(a.xy) * 7.0;
    vec3 strip = texture(uFace, vec2(u, -z / uGrid.z)).rgb * 255.0;
    vec3 shade;
    for (int ch = 0; ch < 3; ch++) shade[ch] = exp(c5(down, ch) + c4(z / peak, ch));
    col = strip * shade;
    // strata: layers of uneven thickness by absolute height, a little lighter or darker, wavering along the wall
    float along = dot(p, t);
    float layer = noise(vec2(z * 1.1, along * 0.04)) + 0.5 * noise(vec2(z * 2.7 + 9.0, along * 0.09));
    col *= mix(vec3(0.88, 0.86, 0.88), vec3(1.07, 1.04, 1.0), smoothstep(-0.25, 0.3, layer));
    // a few vertical fractures, thin, uneven, and not every few metres
    float seg = floor(along / 4.3);
    float fx = abs(fract(along / 4.3 + 0.25 * noise(vec2(z * 0.3, seg))) - 0.5);
    float has = step(0.05, noise(vec2(seg * 1.7, 4.0)));
    col *= mix(vec3(1.0), vec3(0.6, 0.6, 0.68), has * smoothstep(0.478, 0.5, fx) * smoothstep(-0.3, 0.2, noise(vec2(z * 0.5, seg))));
    // lit by the way the plane turns: warm toward the light (upper left), cool and dark away from it
    // (the painting's walls take the light from the front left: a wall turned south or west is lit, east dark)
    float lit = smoothstep(-0.7, 0.75, dot(n, normalize(vec2(-0.7, 0.55))));
    col *= mix(vec3(0.6, 0.63, 0.72), vec3(1.22, 1.13, 1.02), lit);
    // a lit lip at its top, a dark cool seam at its foot
    col *= mix(vec3(1.22, 1.13, 1.0), vec3(1.0), smoothstep(0.0, 0.3, down));
    col *= mix(vec3(0.62, 0.66, 0.74), vec3(1.0), smoothstep(0.0, 0.7, z - low));
  } else {
    // the ground painted (a patch cut from the painting, fixed to the ground and running on across blocks),
    // shaded by the study's curves for its height, lip, foot and occlusion
    vec4 c = cue(p);
    vec2 tuv = p / uTopSize.xy;
    vec3 ground = texture(uTop, tuv).rgb * 255.0;
    for (int ch = 0; ch < 3; ch++) col[ch] = ground[ch] * exp(c0(top / peak, ch) + c1(c.r, ch) + c2(c.g, ch) + c3(c.b, ch));
    // a block's top: a warm lip along the edges it drops from
    if (a.w > 0.5 && b.z < top - 0.4) {
      float e = (d2 * d2 - d1 * d1) / (2.0 * max(distance(a.xy, b.xy), 0.01));
      col *= mix(vec3(1.0), vec3(1.2, 1.12, 1.0), 1.0 - smoothstep(0.08, 0.45, e));
    }
  }
  finalColor = vec4(clamp(col / 255.0, 0.0, 1.0), 1.0);
}`;

/** The ground drawn by rule: a quad over the map, its shader doing the rest. */
export class GroundShader {
  readonly view = new Container();
  private readonly heights: BufferImageSource;
  private mesh: Mesh<Geometry, Shader> | null = null;
  private readonly uniforms: UniformGroup;
  private dead = false;

  constructor(
    field: Float32Array,
    fn: number,
    private readonly half: number,
    peak: number,
    L: StudyLayers,
    fit: StudyFit,
    faceUrl: () => Promise<string>,
    topUrl: () => Promise<string>,
  ) {
    const heights = new BufferImageSource({ resource: field, width: fn, height: fn, format: 'r32float', scaleMode: 'nearest' });
    this.heights = heights;
    const G = L.grid.G;
    const cues = new Float32Array(G * G * 4);
    for (let i = 0; i < G * G; i++) {
      cues[i * 4] = L.grid.lip[i]!;
      cues[i * 4 + 1] = L.grid.foot[i]!;
      cues[i * 4 + 2] = L.grid.ao[i]!;
    }
    const curves = new Float32Array(CW * ROWS.length * 4);
    ROWS.forEach(([part, cue], r) => {
      const c = fit[part].curves[cue];
      if (!c) return;
      for (let b = 0; b < BINS[cue].n; b++) for (let ch = 0; ch < 3; ch++) curves[(r * CW + b) * 4 + ch] = c[ch]![b]!;
    });
    // the block cells: a jittered grid, each its centre, its block's height (the layout's at the centre), and whether
    // the layout drops more than 1.2 m within it (a block) or not (the layout as it is)
    const S = 8;
    const LEDGE = 5;
    const N = Math.ceil((half * 2) / S);
    const at = (x: number, y: number) => {
      const fx = Math.max(0, Math.min(fn - 1.001, ((x + half) / (half * 2)) * fn - 0.5));
      const fy = Math.max(0, Math.min(fn - 1.001, ((y + half) / (half * 2)) * fn - 0.5));
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const u = fx - i;
      const v = fy - j;
      const q = j * fn + i;
      return (field[q]! * (1 - u) + field[q + 1]! * u) * (1 - v) + (field[q + fn]! * (1 - u) + field[q + fn + 1]! * u) * v;
    };
    const cells = new Float32Array(N * N * 4);
    const rnd = (i: number, j: number, s: number) => {
      const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const cx = -half + (i + 0.15 + 0.7 * rnd(i, j, 1)) * S;
        const cy = -half + (j + 0.15 + 0.7 * rnd(i, j, 2)) * S;
        let lo = Infinity;
        let hi = -Infinity;
        for (let b = 0; b <= 4; b++)
          for (let a = 0; a <= 4; a++) {
            const h = at(-half + (i + a / 4) * S, -half + (j + b / 4) * S);
            lo = Math.min(lo, h);
            hi = Math.max(hi, h);
          }
        // (a block's height snapped to a ledge: the cliff's top or foot when near them, else a level LEDGE apart, so a
        // slope steps back in horizontal ledges as the painting's cliffs do, not a staircase of columns)
        const hc = at(cx, cy);
        const third = (hi - lo) / 3;
        const hb = hc > hi - Math.max(third, LEDGE / 2) ? hi : hc < lo + Math.max(third, LEDGE / 2) ? lo : Math.round(hc / LEDGE) * LEDGE;
        cells.set([cx, cy, hb, hi - lo > 1.2 ? 1 : 0], (j * N + i) * 4);
      }
    const uniforms = new UniformGroup({
      uGround: { value: new Float32Array([half, 0, peak, fn]), type: 'vec4<f32>' },
      uGrid: { value: new Float32Array([G, 0, 0, 0.35]), type: 'vec4<f32>' },
      uCellsInfo: { value: new Float32Array([S, N, 0, 0]), type: 'vec4<f32>' },
      uTopSize: { value: new Float32Array(4), type: 'vec4<f32>' },
      uTopBase: { value: new Float32Array([...fit.top.base, 0]), type: 'vec4<f32>' },
      uFaceBase: { value: new Float32Array([...fit.face.base, 0]), type: 'vec4<f32>' },
    });
    void (async () => {
      const load = async (url: () => Promise<string>) => {
        const i = new Image();
        i.src = await url();
        await i.decode();
        return i;
      };
      const [image, topImage] = await Promise.all([load(faceUrl), load(topUrl)]);
      if (this.dead) return;
      const topSource = new ImageSource({
        resource: topImage,
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        scaleMode: 'linear',
        autoGenerateMipmaps: true,
      });
      (uniforms.uniforms.uTopSize as Float32Array).set([topImage.width / 24.5, topImage.height / 18.8, 0, 0]);
      const face = new ImageSource({
        resource: image,
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        scaleMode: 'linear',
        autoGenerateMipmaps: true,
      });
      (uniforms.uniforms.uGrid as Float32Array).set([G, image.width / FACE_PX.across, image.height / FACE_PX.height, 0.35]);
      const shader = new Shader({
        glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'r5-7-ground' }),
        resources: {
          uHeights: heights,
          uCues: new BufferImageSource({ resource: cues, width: G, height: G, format: 'rgba32float', scaleMode: 'nearest', alphaMode: 'no-premultiply-alpha' }),
          uCurves: new BufferImageSource({ resource: curves, width: CW, height: ROWS.length, format: 'rgba32float', scaleMode: 'nearest', alphaMode: 'no-premultiply-alpha' }),
          uFace: face,
          uTop: topSource,
          uCells: new BufferImageSource({ resource: cells, width: N, height: N, format: 'rgba32float', scaleMode: 'nearest', alphaMode: 'no-premultiply-alpha' }),
          ground: uniforms,
        },
      });
      const h = this.half;
      const geometry = new Geometry({
        attributes: { aPosition: [-h, -h, h, -h, h, h, -h, h] },
        indexBuffer: [0, 1, 2, 0, 2, 3],
      });
      this.mesh = new Mesh({ geometry, shader });
      this.mesh.eventMode = 'none';
      this.view.addChild(this.mesh);
    })();
    this.uniforms = uniforms;
  }

  /** Each frame: the view's lean, and whether the heights changed (rock broke). */
  sync(k: number, changed: boolean) {
    const g = this.uniforms.uniforms.uGround as Float32Array;
    if (g[1] !== k) {
      g[1] = k;
      this.uniforms.update();
    }
    if (changed) this.heights.update();
  }

  destroy() {
    this.dead = true;
    this.view.destroy({ children: true });
  }
}
