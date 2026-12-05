// R5.7, the ground drawn by rule on the GPU (Jan: "cant we have an algorithm that places those cliff faces properly in
// accordance to a rule? ... our shi looks flaat as hell", and "an important thing is the resolution. Our goal should
// be at that or higher res even"). The test of the cliff faces, over the depth study's flat colour:
//  - every screen pixel finds the ground it shows by marching the heights (the column walk of groundView.ts, done
//    per pixel, so the picture is as sharp as the screen, not 1440 px over the map);
//  - the rims are roughened by rule (the heights read through a warp of noise a few metres across), so a cliff's
//    edge breaks into buttresses and recesses instead of the layout's soft curve;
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
// the heights through a warp: rims broken into buttresses (a few metres) and ragged at a finer grain
vec2 warp(vec2 p) {
  float r = uGrid.w;
  return p + r * vec2(noise(p * 0.3), noise(p * 0.3 + 17.0)) + r * 0.45 * vec2(noise(p * 1.1 + 5.0), noise(p * 1.1 + 31.0));
}
float H(vec2 p) { return hRaw(warp(p)); }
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
  float h = H(p);
  float e = 0.2;
  vec2 g = vec2(H(p + vec2(e, 0.0)) - H(p - vec2(e, 0.0)), H(p + vec2(0.0, e)) - H(p - vec2(0.0, e))) / (2.0 * e);
  float steep = length(g);
  vec3 col;
  if (steep > 1.4) {
    // a face: its lip is up the slope, to the north
    float lipH = h;
    vec2 q = p;
    for (int i = 0; i < 40; i++) {
      q.y -= 0.25;
      float hq = H(q);
      lipH = max(lipH, hq);
      vec2 gq = vec2(H(q + vec2(e, 0.0)) - H(q - vec2(e, 0.0)), H(q + vec2(0.0, e)) - H(q - vec2(0.0, e))) / (2.0 * e);
      if (length(gq) < 1.0) break;
    }
    float down = max(0.0, lipH - h);
    // along the cliff: east for a face turned south, north for one turned east or west, blended between
    vec2 n = g / steep;
    float v = -h / uGrid.z;
    vec3 alongX = texture(uFace, vec2(X / uGrid.y, v)).rgb;
    vec3 alongY = texture(uFace, vec2(lo / uGrid.y + 0.37, v)).rgb;
    float wy = smoothstep(0.35, 0.75, abs(n.x));
    vec3 strip = mix(alongX, alongY, wy) * 255.0;
    // the strip's own colour, moved to the face's measured shade at its depth below the lip and its height
    vec3 shade;
    for (int ch = 0; ch < 3; ch++) shade[ch] = exp(c5(down, ch) + c4(h / peak, ch));
    col = strip * shade;
    // a crisp lit rim in the top half metre
    col *= mix(vec3(1.16, 1.1, 1.02), vec3(1.0), smoothstep(0.0, 0.35, down));
  } else {
    vec4 c = cue(p);
    for (int ch = 0; ch < 3; ch++)
      col[ch] = exp(uTopBase[ch] + c0(h / peak, ch) + c1(c.r, ch) + c2(c.g, ch) + c3(c.b, ch)) - 8.0;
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
    const uniforms = new UniformGroup({
      uGround: { value: new Float32Array([half, 0, peak, fn]), type: 'vec4<f32>' },
      uGrid: { value: new Float32Array([G, 0, 0, 1.1]), type: 'vec4<f32>' },
      uTopBase: { value: new Float32Array([...fit.top.base, 0]), type: 'vec4<f32>' },
      uFaceBase: { value: new Float32Array([...fit.face.base, 0]), type: 'vec4<f32>' },
    });
    void (async () => {
      const image = new Image();
      image.src = await faceUrl();
      await image.decode();
      if (this.dead) return;
      const face = new ImageSource({
        resource: image,
        addressModeU: 'repeat',
        addressModeV: 'mirror-repeat',
        scaleMode: 'linear',
        autoGenerateMipmaps: true,
      });
      (uniforms.uniforms.uGrid as Float32Array).set([G, image.width / FACE_PX.across, image.height / FACE_PX.height, 1.1]);
      const shader = new Shader({
        glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'r5-7-ground' }),
        resources: {
          uHeights: heights,
          uCues: new BufferImageSource({ resource: cues, width: G, height: G, format: 'rgba32float', scaleMode: 'nearest', alphaMode: 'no-premultiply-alpha' }),
          uCurves: new BufferImageSource({ resource: curves, width: CW, height: ROWS.length, format: 'rgba32float', scaleMode: 'nearest', alphaMode: 'no-premultiply-alpha' }),
          uFace: face,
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
