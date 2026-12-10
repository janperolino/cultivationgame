// R5.11b's converter, its first piece (plan.md; Jan, 2026-12-09: "i already like how most of the 2d projectiles look
// ... They just have to be more 3d. But stylized", and of the 2D ones, "some of them are very low res though and the
// pixels are very obvious"): the looks ported from the mod (ss/) keep their code, their recipe and their timing, and
// their drawing calls are drawn in the 3D scene instead of the 2D layer. A look's soft blob (M.blob), drawn in 2D as a
// 32-pixel glow sprite stretched over a metre or more, is here a glowing ellipsoid whose light is worked out per pixel,
// so it is sharp at any size; an upright ring (M.ring) a real hoop; its particles real ones. And each sits at its true
// depth in the scene, so rock and figures nearer the eye hide it.
//
// Where a point goes: the looks draw in the 2D world's "lifted" plane, where a thing h metres up is drawn h·k higher
// up the map (k the view's lean; scene.ts lift). Every point on the camera's ray through a drawn point lands on the
// same pixel, so the converter only picks how deep along that ray: at the height of the nearest body or fighter (the
// bolt it is the tail of, the chest it gathers at), else the ground's. The scene answers that (`place`).
import * as THREE from 'three';
import type { Color as SsColor, Particles, RawSink, Region, Vec } from '../ss/engine.ts';
import type { AlongPt, Pt } from '../ss/motion.ts';
import { U, atlas, regionUV } from '../ss/engine.ts';
import { Scars3d } from './scars3d.ts';

/** The scene's answer: the 3D point (metres: x across, h up, y down the map) a look's drawn point (u) stands for. */
export type LookPlace = (xu: number, yu: number, out: { x: number; h: number; y: number }) => void;

const BLOB_VERT = /* glsl */ `
attribute vec4 aCol;
varying vec4 vCol;
varying vec3 vN;
varying vec3 vV;
void main() {
  vCol = aCol;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // (an ellipsoid's normal: the sphere's, through the inverse of its stretch)
  mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
  vN = normalize(transpose(inverse(m)) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  // (drawn a little toward the eye, by its own height: the camera is orthographic, so on the same pixels, and a glow
  // at the ground's height, as Kindling Ring's runes skim, is not cut in half by the ground; Niagara's camera offset)
  vec4 vp = viewMatrix * wp;
  vp.z += 1.5 * length(instanceMatrix[1].xyz);
  gl_Position = projectionMatrix * vp;
}`;

/** (Every added light here is raised to 2.2: the 2D layer added its light to the screen's sRGB values and the scene
 *  adds in linear light, where a faint tail is many times brighter once shown, so a rune's glow came out a broad orange
 *  ball; this is the 2D one's light over a dark ground, the same as it was.)
 *
 *  The 2D glow sprite's soft round falloff, worked out from how squarely the ellipsoid faces the eye: as sharp at any
 *  size as the screen is. `ADD` adds its light (the looks' blobs and hit particles); else it is laid over (smoke). */
const BLOB_FRAG = /* glsl */ `
varying vec4 vCol;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
  // (ρ², the drawn point's distance from the middle, squared: 1 − f²; a bell, 1 at the heart and 0 at the rim)
  float g = max(0.0, (exp(-3.0 * (1.0 - f * f)) - 0.0498) / 0.9502);
  #ifdef ADD
  gl_FragColor = vec4(vCol.rgb * pow(max(vCol.a * g, 0.0), 2.2), 1.0);
  #else
  gl_FragColor = vec4(vCol.rgb, vCol.a * g);
  #endif
}`;

/** An upright ring: a disc across the way it faces, lit only in a soft band round radius r, `aRing` (r, w) over the
 *  disc's own radius: brightest at r, fading in over w inside it and quickly outside (the 2D ring's three bands). */
const RING_VERT = /* glsl */ `
attribute vec4 aCol;
attribute vec2 aRing;
varying vec4 vCol;
varying vec2 vRing;
varying vec2 vP;
void main() {
  vCol = aCol;
  vRing = aRing;
  vP = position.xy;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const RING_FRAG = /* glsl */ `
varying vec4 vCol;
varying vec2 vRing;
varying vec2 vP;
void main() {
  float d = length(vP);
  float r = vRing.x;
  float w = max(vRing.y, 1e-3);
  float a = d < r ? smoothstep(r - w, r, d) : 1.0 - smoothstep(r, r + w * 0.25, d);
  gl_FragColor = vec4(vCol.rgb * pow(max(vCol.a * a * a, 0.0), 2.2), 1.0);
}`;

/** A line or a ribbon (M.line, M.seg, M.ribbon): a strip down the path, turned to face the eye and widened in the
 *  view (the camera is orthographic, so a metre is a metre: the way shipped engines draw trails and beams), its light
 *  worked out across it per pixel, so it is sharp at any size, and drawn toward the eye by its half-width, so one
 *  skimming the ground is not cut by it. */
const STRIP_VERT = /* glsl */ `
attribute vec3 aTan;
attribute vec4 aCol;
attribute vec4 aStrip;
varying vec4 vCol;
varying vec3 vStrip;
void main() {
  vCol = aCol;
  // (aStrip: the side, -1 or 1; the half-width in metres; the profile, 0 a ribbon, 1 a line; the core's share)
  vStrip = vec3(aStrip.x, aStrip.z, aStrip.w);
  vec4 vp = viewMatrix * modelMatrix * vec4(position, 1.0);
  vec2 t = (mat3(viewMatrix) * mat3(modelMatrix) * aTan).xy;
  float l = length(t);
  vec2 n = l > 1e-6 ? vec2(-t.y, t.x) / l : vec2(0.0, 1.0);
  vp.xy += n * aStrip.x * aStrip.y;
  vp.z += 1.5 * aStrip.y;
  gl_Position = projectionMatrix * vp;
}`;
/** A ribbon is bright along its middle and fades to nothing at its edges (the 2D one's alpha, a to 0); a line is the
 *  2D one's three bands, a faint one three times its width, the line, and a white-hot core, each edge a pixel soft. */
const STRIP_FRAG = /* glsl */ `
varying vec4 vCol;
varying vec3 vStrip;
void main() {
  float d = abs(vStrip.x);
  vec3 c;
  if (vStrip.y < 0.5) c = vCol.rgb * pow(max(vCol.a * (1.0 - d), 0.0), 2.2);
  else {
    float e = max(fwidth(vStrip.x), 1e-4);
    float band = 1.0 - smoothstep(1.0 - e, 1.0, d);
    float line = 1.0 - smoothstep(1.0 / 3.0 - e, 1.0 / 3.0 + e, d);
    float core = vStrip.z > 0.0 ? 1.0 - smoothstep(vStrip.z - e, vStrip.z + e, d) : 0.0;
    c = pow(max((pow(max(vCol.rgb, 0.0), vec3(1.0 / 2.2)) * (0.28 * band + 0.85 * line) + vec3(0.9 * core)) * vCol.a, 0.0), vec3(2.2));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

/** The frame's lines and ribbons: one indexed draw, filled again each frame. */
class Strips {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly tan: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private readonly strip: THREE.BufferAttribute;
  private readonly index: THREE.BufferAttribute;
  private nv = 0;
  private ni = 0;

  constructor(
    private readonly cap: number,
    order: number,
  ) {
    const geo = new THREE.BufferGeometry();
    const dyn = (n: number) => {
      const b = new THREE.BufferAttribute(new Float32Array(cap * n), n);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.pos = dyn(3);
    this.tan = dyn(3);
    this.col = dyn(4);
    this.strip = dyn(4);
    this.index = new THREE.BufferAttribute(new Uint32Array(cap * 3), 1);
    this.index.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aTan', this.tan);
    geo.setAttribute('aCol', this.col);
    geo.setAttribute('aStrip', this.strip);
    geo.setIndex(this.index);
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: STRIP_VERT,
      fragmentShader: STRIP_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30 + order;
  }

  begin() {
    this.nv = 0;
    this.ni = 0;
  }

  /** Room for a path of n points this frame? */
  room(n: number) {
    return this.nv + n * 2 <= this.cap && this.ni + (n - 1) * 6 <= this.cap * 3;
  }

  /** A path's point i, at (x, h, y) m, its way along the path (tx, th, ty), half-width w m, its colour and alpha, the
   *  profile (0 a ribbon, 1 a line) and the core's share of the half-width (0 none). */
  point(i: number, x: number, h: number, y: number, tx: number, th: number, ty: number, w: number, c: SsColor, a: number, prof: number, core: number) {
    LIN.setRGB(c.r / 255, c.g / 255, c.b / 255, THREE.SRGBColorSpace);
    const P = this.pos.array as Float32Array;
    const T = this.tan.array as Float32Array;
    const C = this.col.array as Float32Array;
    const S = this.strip.array as Float32Array;
    // (never below 0: a spark faded past its end gave a negative alpha, and the line's pow of it drew black spikes)
    const al = Math.max(0, Math.min(1, a) * (c.a / 255));
    for (let side = -1; side <= 1; side += 2) {
      const v = this.nv++;
      P[v * 3] = x;
      P[v * 3 + 1] = h;
      P[v * 3 + 2] = y;
      T[v * 3] = tx;
      T[v * 3 + 1] = th;
      T[v * 3 + 2] = ty;
      C[v * 4] = LIN.r;
      C[v * 4 + 1] = LIN.g;
      C[v * 4 + 2] = LIN.b;
      C[v * 4 + 3] = al;
      S[v * 4] = side;
      S[v * 4 + 1] = w;
      S[v * 4 + 2] = prof;
      S[v * 4 + 3] = core;
    }
    if (i > 0) {
      const I = this.index.array as Uint32Array;
      const b = this.nv - 4;
      I[this.ni++] = b;
      I[this.ni++] = b + 1;
      I[this.ni++] = b + 2;
      I[this.ni++] = b + 1;
      I[this.ni++] = b + 3;
      I[this.ni++] = b + 2;
    }
  }

  end() {
    this.mesh.geometry.setDrawRange(0, this.ni);
    if (!this.ni) return;
    for (const [b, n] of [
      [this.pos, 3],
      [this.tan, 3],
      [this.col, 4],
      [this.strip, 4],
    ] as const) {
      b.needsUpdate = true;
      b.clearUpdateRanges();
      b.addUpdateRange(0, this.nv * n);
    }
    this.index.needsUpdate = true;
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, this.ni);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** The sprites and GL11 shapes the looks and the scene draw (engine.ts RawSink): the 2D batch's own shader, in the
 *  scene. Straight colour and the atlas' straight texture; added light raised to 2.2 as the glows' is, laid-over colour
 *  as it was; drawn a little toward the eye so a shape lying at the ground's height isn't buried in it. */
const TRI_VERT = /* glsl */ `
attribute vec2 aUv;
attribute vec4 aCol;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vUv = aUv;
  vCol = aCol;
  vec4 vp = viewMatrix * modelMatrix * vec4(position, 1.0);
  vp.z += 0.3;
  gl_Position = projectionMatrix * vp;
}`;
const TRI_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(uMap, vUv);
  vec3 c = pow(max(t.rgb * vCol.rgb, 0.0), vec3(2.2));
  float a = max(t.a * vCol.a, 0.0);
  #ifdef ADD
  gl_FragColor = vec4(c * pow(a, 2.2), 1.0);
  #else
  gl_FragColor = vec4(c, a);
  #endif
}`;

/** The frame's sprite quads and GL11 shapes of one blend: plain triangles, filled again each frame. */
class Tris {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private n = 0;

  constructor(
    private readonly cap: number,
    add: boolean,
    map: { value: THREE.Texture | null },
    order: number,
  ) {
    const geo = new THREE.BufferGeometry();
    const dyn = (k: number) => {
      const b = new THREE.BufferAttribute(new Float32Array(cap * k), k);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.pos = dyn(3);
    this.uv = dyn(2);
    this.col = dyn(4);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aUv', this.uv);
    geo.setAttribute('aCol', this.col);
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: TRI_VERT,
      fragmentShader: TRI_FRAG,
      uniforms: { uMap: map },
      defines: add ? { ADD: 1 } : {},
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...(add ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : {}),
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30 + order;
  }

  begin() {
    this.n = 0;
  }

  room(k: number) {
    return this.n + k <= this.cap;
  }

  /** A vertex at (x, h, y) m, its UV, straight colour 0..1 and alpha. */
  vert(x: number, h: number, y: number, u: number, v: number, r: number, g: number, b: number, a: number) {
    const i = this.n++;
    const P = this.pos.array as Float32Array;
    const T = this.uv.array as Float32Array;
    const C = this.col.array as Float32Array;
    P[i * 3] = x;
    P[i * 3 + 1] = h;
    P[i * 3 + 2] = y;
    T[i * 2] = u;
    T[i * 2 + 1] = v;
    C[i * 4] = r;
    C[i * 4 + 1] = g;
    C[i * 4 + 2] = b;
    C[i * 4 + 3] = Math.max(0, Math.min(1, a));
  }

  end() {
    this.mesh.geometry.setDrawRange(0, this.n);
    if (!this.n) return;
    for (const [b, k] of [
      [this.pos, 3],
      [this.uv, 2],
      [this.col, 4],
    ] as const) {
      b.needsUpdate = true;
      b.clearUpdateRanges();
      b.addUpdateRange(0, this.n * k);
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** One kind of drawn piece this frame: an instanced draw filled again each frame. */
class Draw {
  readonly mesh: THREE.InstancedMesh;
  private readonly col: THREE.InstancedBufferAttribute;
  private readonly ring: THREE.InstancedBufferAttribute | null;
  private n = 0;

  constructor(geo: THREE.BufferGeometry, vert: string, frag: string, add: boolean, cap: number, ring = false, order = 0) {
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.col.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCol', this.col);
    this.ring = ring ? new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2) : null;
    if (this.ring) {
      this.ring.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aRing', this.ring);
    }
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      defines: add ? { ADD: 1 } : {},
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...(add ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : {}),
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 30 + order;
  }

  begin() {
    this.n = 0;
  }

  add(m: THREE.Matrix4, c: SsColor, a: number, r = 0, w = 0) {
    if (this.n >= this.col.count) return;
    const i = this.n++;
    this.mesh.setMatrixAt(i, m);
    // (the looks' colours are the screen's, sRGB; the scene works in linear)
    LIN.setRGB(c.r / 255, c.g / 255, c.b / 255, THREE.SRGBColorSpace);
    const ca = this.col.array as Float32Array;
    ca[i * 4] = LIN.r;
    ca[i * 4 + 1] = LIN.g;
    ca[i * 4 + 2] = LIN.b;
    ca[i * 4 + 3] = a * (c.a / 255);
    if (this.ring) {
      const ra = this.ring.array as Float32Array;
      ra[i * 2] = r;
      ra[i * 2 + 1] = w;
    }
  }

  end() {
    this.mesh.count = this.n;
    if (!this.n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, this.n * 16);
    this.col.needsUpdate = true;
    this.col.clearUpdateRanges();
    this.col.addUpdateRange(0, this.n * 4);
    if (this.ring) {
      this.ring.needsUpdate = true;
      this.ring.clearUpdateRanges();
      this.ring.addUpdateRange(0, this.n * 2);
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const LIN = new THREE.Color();
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** A particle the looks threw (the engine's hit, smooth, smoke and dust kinds), in the scene's metres. */
interface P3 {
  x: number;
  h: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  dur: number;
  size: number;
  end: number;
  bright: number;
  ramp: number;
  hold: number;
  drag: number;
  col: SsColor;
  add: boolean;
  /** The engine's hit kind: a white-hot heart a third its size. */
  hot: boolean;
}

/**
 * The looks drawn in 3D: what their drawing calls and their particles make this frame, in four instanced draws (the
 * added blobs, the laid-over smoke, the rings, and the white hearts of hot particles over the rest).
 */
export class Looks3d implements RawSink {
  readonly group = new THREE.Group();
  /** Where a look's drawn point is in the scene (set by the scene: it knows what is lifted and how high). */
  place: LookPlace = (xu, yu, out) => {
    out.x = xu / U;
    out.h = 0;
    out.y = yu / U;
  };
  private readonly glow: Draw;
  private readonly smoke: Draw;
  private readonly rings: Draw;
  private readonly strips = new Strips(24000, 3);
  /** The atlas the sprites are cut from (engine.ts), once it is drawn. */
  private readonly map: { value: THREE.Texture | null } = { value: null };
  private readonly laid = new Tris(30000, false, this.map, -1);
  private readonly lit = new Tris(30000, true, this.map, 2);
  /** The scars a fight leaves on the ground (the scene adds them as the rules say). */
  readonly scars = new Scars3d();
  private readonly pathPts: { x: number; h: number; y: number }[] = [];
  private readonly parts: P3[] = [];
  private readonly at = { x: 0, h: 0, y: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly Y = new THREE.Vector3(0, 1, 0);
  /** The particles' stand-in for the engine's (ss/engine.ts Particles), handed to a look drawn in 3D. */
  readonly particles: Particles;

  constructor() {
    const sphere = () => new THREE.IcosahedronGeometry(1, 2);
    this.smoke = new Draw(sphere(), BLOB_VERT, BLOB_FRAG, false, 1500, false, 0);
    this.glow = new Draw(sphere(), BLOB_VERT, BLOB_FRAG, true, 6000, false, 1);
    this.rings = new Draw(new THREE.CircleGeometry(1, 64), RING_VERT, RING_FRAG, true, 200, true, 2);
    this.group.add(this.smoke.mesh, this.glow.mesh, this.rings.mesh, this.strips.mesh, this.laid.mesh, this.lit.mesh, this.scars.mesh);
    this.laid.mesh.visible = this.lit.mesh.visible = false;
    void atlas().then((c) => {
      const t = new THREE.CanvasTexture(c);
      // (the 2D batch's UVs count down from the top, as Pixi's do; the colours are converted in the shader)
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      this.map.value = t;
      this.laid.mesh.visible = this.lit.mesh.visible = true;
    });
    const spawn = (loc: Vec, vel: Vec | null, size: number, end: number, bright: number, ramp: number, hold: number, dur: number, col: SsColor, add: boolean, drag: number, hot: boolean) => {
      this.place(loc.x, loc.y, this.at);
      this.parts.push({
        x: this.at.x,
        h: this.at.h,
        y: this.at.y,
        vx: (vel?.x ?? 0) / U,
        vy: (vel?.y ?? 0) / U,
        age: 0,
        dur: Math.max(0.01, dur),
        size,
        end,
        bright,
        ramp,
        hold,
        drag,
        col,
        add,
        hot,
      });
    };
    // (the kinds a look throws, with the engine's own sizes and fades: Particles.add*)
    this.particles = {
      addHitParticle: (loc: Vec, vel: Vec | null, size: number, bright: number, dur: number, col: SsColor) =>
        spawn(loc, vel, size, size, bright, 0, -1, dur, col, true, 0, true),
      addSmoothParticle: (loc: Vec, vel: Vec | null, size: number, bright: number, dur: number, col: SsColor) =>
        spawn(loc, vel, size, size, bright, 0, -1, dur, col, true, 0, false),
      addSmokeParticle: (loc: Vec, vel: Vec | null, size: number, opacity: number, dur: number, col: SsColor) =>
        spawn(loc, vel, size, size * 2, opacity, 0.1, 0.1, dur, col, false, 0, false),
      addDustParticle: (loc: Vec, vel: Vec, size: number, end: number, opacity: number, dur: number, col: SsColor, drag: number) =>
        spawn(loc, vel, size, end, opacity, 0.08, 0.2, dur, col, false, drag, false),
      spawnExplosion: (loc: Vec, vel: Vec | null, col: SsColor, size: number, dur: number) =>
        spawn(loc, vel, size * 0.5, size * 1.1, 1, 0.1, 0.2, dur, col, true, 0, false),
    } as unknown as Particles;
  }

  /** Starts the frame's draws (before the looks draw). */
  begin() {
    this.glow.begin();
    this.smoke.begin();
    this.rings.begin();
    this.strips.begin();
    this.laid.begin();
    this.lit.begin();
  }

  /** A sprite of the atlas (Batch.quad, in u: centre, size, turn in degrees): lying level at the depth it stands for,
   *  as the 2D one lay on the map. */
  quad(reg: Region, x: number, y: number, w: number, h: number, deg: number, r: number, g: number, b: number, a: number, add: boolean) {
    const t = add ? this.lit : this.laid;
    if (a <= 0.002 || !t.room(6)) return;
    this.place(x, y, this.at);
    const [u0, v0, u1, v1] = regionUV(reg);
    const rad = (deg * Math.PI) / 180;
    const cs = Math.cos(rad) / U;
    const sn = Math.sin(rad) / U;
    const hx = w / 2;
    const hy = h / 2;
    const { x: X, h: H, y: Y } = this.at;
    // corners A (−hx, −hy), B (hx, −hy), C (hx, hy), D (−hx, hy): the width along (cos, sin), the height across it
    const c = (sx: number, sy: number, u: number, v: number) =>
      t.vert(X + sx * hx * cs - sy * hy * sn, H, Y + sx * hx * sn + sy * hy * cs, u, v, r, g, b, a);
    c(-1, -1, u0, v0);
    c(1, -1, u1, v0);
    c(1, 1, u1, v1);
    c(-1, -1, u0, v0);
    c(1, 1, u1, v1);
    c(-1, 1, u0, v1);
  }

  /** A GL11 shape just ended (n vertices of x, y, r, g, b, a in u; the mode as GL's): untextured, placed by its middle
   *  and lying level there, as the 2D one lay on the map. */
  prim(p: Float32Array, n: number, mode: number, add: boolean) {
    if (n < 3) return;
    const t = add ? this.lit : this.laid;
    const tris = mode === 4 ? Math.floor(n / 3) : mode === 7 ? Math.floor(n / 4) * 2 : n - 2;
    if (!t.room(tris * 3)) return;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      cx += p[i * 6]!;
      cy += p[i * 6 + 1]!;
    }
    cx /= n;
    cy /= n;
    this.place(cx, cy, this.at);
    const { x: X, h: H, y: Y } = this.at;
    const [wu0, wv0, wu1, wv1] = regionUV('white');
    const u = (wu0 + wu1) / 2;
    const v = (wv0 + wv1) / 2;
    const vt = (i: number) => {
      const o = i * 6;
      t.vert(X + (p[o]! - cx) / U, H, Y + (p[o + 1]! - cy) / U, u, v, p[o + 2]!, p[o + 3]!, p[o + 4]!, p[o + 5]!);
    };
    const tri = (a: number, b: number, c: number) => {
      vt(a);
      vt(b);
      vt(c);
    };
    // (GL_TRIANGLES 4, GL_QUADS 7, GL_TRIANGLE_FAN 6 and GL_POLYGON 9 round the first, strips 5 and quad strips 8 along)
    if (mode === 4) for (let i = 0; i + 2 < n; i += 3) tri(i, i + 1, i + 2);
    else if (mode === 7)
      for (let i = 0; i + 3 < n; i += 4) {
        tri(i, i + 1, i + 2);
        tri(i, i + 2, i + 3);
      }
    else if (mode === 6 || mode === 9) for (let i = 1; i + 1 < n; i++) tri(0, i, i + 1);
    else for (let i = 0; i + 2 < n; i++) tri(i, i + 1, i + 2);
  }

  /** A look's soft line (M.line, in u: the line's width w; the faint band round it three times as wide). */
  line(pts: readonly Pt[], w: number, col: SsColor, a: number, core: boolean) {
    const n = pts.length;
    if (n < 2 || a <= 0.003 || !this.strips.room(n)) return;
    const half = (w * 1.5) / U;
    const share = core ? Math.max(0.6, w * 0.35) / 2 / (w * 1.5) : 0;
    this.path(n, (i) => pts[i]![0], (i) => pts[i]![1], () => half, () => col, () => a, 1, share);
  }

  /** A look's soft ribbon (M.ribbon: its half-width, colour and alpha along it, u 0 at the head). */
  ribbon(pts: readonly AlongPt[], w: (u: number) => number, col: (u: number) => SsColor, a: (u: number) => number) {
    const n = pts.length;
    if (n < 2 || !this.strips.room(n)) return;
    this.path(n, (i) => pts[i]!.x, (i) => pts[i]!.y, (i) => w(pts[i]!.u) / U, (i) => col(pts[i]!.u), (i) => a(pts[i]!.u), 0, 0);
  }

  private path(
    n: number,
    px: (i: number) => number,
    py: (i: number) => number,
    w: (i: number) => number,
    col: (i: number) => SsColor,
    a: (i: number) => number,
    prof: number,
    core: number,
  ) {
    const P = this.pathPts;
    while (P.length < n) P.push({ x: 0, h: 0, y: 0 });
    for (let i = 0; i < n; i++) this.place(px(i), py(i), P[i]!);
    for (let i = 0; i < n; i++) {
      const p = P[i]!;
      const q = P[Math.min(n - 1, i + 1)]!;
      const o = P[Math.max(0, i - 1)]!;
      this.strips.point(i, p.x, p.h, p.y, q.x - o.x, q.h - o.h, q.y - o.y, w(i), col(i), a(i), prof, core);
    }
  }

  /** A look's soft blob (M.blob, in u: its place, its length along f, its width, f in degrees): a glowing ellipsoid
   *  lying level at the depth it stands for, as deep as it is wide. */
  blob(x: number, y: number, w: number, h: number, f: number, col: SsColor, a: number) {
    this.place(x, y, this.at);
    this.ellipsoid(this.glow, this.at, w / 2 / U, h / 2 / U, f, col, a);
  }

  /** A look's ring across f (M.ring, in u: radius r, the band's width w). `asp` is the 2D squash of an upright hoop
   *  seen from above, which a real one standing there shows; a ring drawn round (asp 1, Kindling Ring's rolling out)
   *  lies on the ground, as the 2D one did. */
  ring(x: number, y: number, f: number, r: number, asp: number, w: number, col: SsColor, a: number) {
    if (a <= 0 || r <= 0) return;
    this.place(x, y, this.at);
    const R = (r + w * 0.3) / U;
    const fr = (f * Math.PI) / 180;
    if (asp >= 0.999) this.q.setFromAxisAngle(X_AXIS, -Math.PI / 2);
    // (the disc's face turned along f: its own +z to the way it faces, standing)
    else this.q.setFromAxisAngle(this.Y, Math.PI / 2 - fr);
    this.p.set(this.at.x, this.at.h, this.at.y);
    this.s.set(R, R, R);
    this.m.compose(this.p, this.q, this.s);
    this.rings.add(this.m, col, Math.min(1, a), r / U / R, w / U / R);
  }

  private ellipsoid(d: Draw, at: { x: number; h: number; y: number }, rx: number, rz: number, f: number, col: SsColor, a: number) {
    if (a <= 0.003 || rx <= 0 || rz <= 0) return;
    // (a facing f points along (cos f, sin f) on the map, the scene's (cos f, 0, sin f): a turn about up by −f)
    this.q.setFromAxisAngle(this.Y, (-f * Math.PI) / 180);
    this.p.set(at.x, at.h, at.y);
    this.s.set(rx, Math.min(rx, rz), rz);
    this.m.compose(this.p, this.q, this.s);
    d.add(this.m, col, Math.min(1, a));
  }

  /** Moves the particles on by `dt` (the looks' seconds) and lays them into the frame's draws. */
  step(dt: number) {
    let kept = 0;
    for (const p of this.parts) {
      p.age += dt;
      if (p.age >= p.dur) continue;
      this.parts[kept++] = p;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
    }
    this.parts.length = kept;
  }

  /** Lays the particles into the draws and ends the frame. */
  end() {
    for (const p of this.parts) {
      const t = p.age / p.dur;
      const h = p.hold < 0 ? p.ramp : p.hold;
      const fade = p.ramp > 0 && t < p.ramp ? t / p.ramp : t < h ? 1 : Math.max(0, (1 - t) / Math.max(1e-4, 1 - h));
      const a = Math.min(1, fade * p.bright);
      const r = ((p.size + (p.end - p.size) * t) / 2 / U) * (p.add ? 1 : 1.1);
      this.at.x = p.x;
      this.at.h = p.h;
      this.at.y = p.y;
      this.ellipsoid(p.add ? this.glow : this.smoke, this.at, r, r, 0, p.col, a);
      if (p.hot) this.ellipsoid(this.glow, this.at, r * 0.35, r * 0.35, 0, WHITE, a * 0.8);
    }
    this.glow.end();
    this.smoke.end();
    this.rings.end();
    this.strips.end();
    this.laid.end();
    this.lit.end();
  }

  clear() {
    this.parts.length = 0;
  }

  dispose() {
    this.glow.dispose();
    this.smoke.dispose();
    this.rings.dispose();
    this.strips.dispose();
    this.laid.dispose();
    this.lit.dispose();
    this.scars.dispose();
    this.map.value?.dispose();
  }
}

const WHITE = { r: 255, g: 255, b: 255, a: 255 } as SsColor;
