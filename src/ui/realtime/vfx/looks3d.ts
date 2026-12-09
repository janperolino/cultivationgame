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
import type { Color as SsColor, Particles, Vec } from '../ss/engine.ts';
import { U } from '../ss/engine.ts';

/** The scene's answer: the 3D point (metres: x across, h up, y down the map) a look's drawn point (u) stands for. */
export type LookPlace = (xu: number, yu: number, out: { x: number; h: number; y: number }) => void;

/** The smallest a blob is drawn, its radius in screen pixels (BLOB_VERT). */
const MIN_PX = 3;
/** Screen pixels a metre is drawn at (set by the world each frame: World3d.view). */
export const LOOKS_U = { uPx: { value: 40 } };

const BLOB_VERT = /* glsl */ `
attribute vec4 aCol;
uniform float uPx;
varying vec4 vCol;
varying vec3 vN;
varying vec3 vV;
void main() {
  vCol = aCol;
  // (never under MIN_PX pixels across its radius: an ember of a few pixels covered one or two and flickered as hard
  // dots, Jan: "The trail is too pixelly". Drawn bigger, it is dimmed by the same area, so its light is the same)
  float r = max(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) * uPx;
  float k = max(1.0, ${MIN_PX.toFixed(1)} / max(r, 1e-3));
  vCol.a /= k * k;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position * k, 1.0);
  // (an ellipsoid's normal: the sphere's, through the inverse of its stretch)
  mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
  vN = normalize(transpose(inverse(m)) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

/** The 2D glow sprite's soft round falloff, worked out from how squarely the ellipsoid faces the eye: as sharp at any
 *  size as the screen is. `ADD` adds its light (the looks' blobs and hit particles); else it is laid over (smoke). */
const BLOB_FRAG = /* glsl */ `
varying vec4 vCol;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
  // (ρ², the drawn point's distance from the middle, squared: 1 − f²; a bell, 1 at the heart and 0 at the rim)
  float g = (exp(-3.0 * (1.0 - f * f)) - 0.0498) / 0.9502;
  #ifdef ADD
  gl_FragColor = vec4(vCol.rgb * vCol.a * g, 1.0);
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
  gl_FragColor = vec4(vCol.rgb * vCol.a * a * a, 1.0);
}`;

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
      uniforms: LOOKS_U,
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
export class Looks3d {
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
  private readonly parts: P3[] = [];
  private readonly at = { x: 0, h: 0, y: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly Y = new THREE.Vector3(0, 1, 0);
  private readonly X = new THREE.Vector3(1, 0, 0);
  private readonly tip = new THREE.Quaternion();
  /** The particles' stand-in for the engine's (ss/engine.ts Particles), handed to a look drawn in 3D. */
  readonly particles: Particles;

  constructor() {
    const sphere = () => new THREE.IcosahedronGeometry(1, 2);
    this.smoke = new Draw(sphere(), BLOB_VERT, BLOB_FRAG, false, 1500, false, 0);
    this.glow = new Draw(sphere(), BLOB_VERT, BLOB_FRAG, true, 6000, false, 1);
    this.rings = new Draw(new THREE.CircleGeometry(1, 64), RING_VERT, RING_FRAG, true, 200, true, 2);
    this.group.add(this.smoke.mesh, this.glow.mesh, this.rings.mesh);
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
  }

  /** A look's soft blob (M.blob, in u: its place, its length along f, its width, f in degrees): a glowing ellipsoid
   *  lying level at the depth it stands for, as deep as it is wide. */
  blob(x: number, y: number, w: number, h: number, f: number, col: SsColor, a: number) {
    this.place(x, y, this.at);
    this.ellipsoid(this.glow, this.at, w / 2 / U, h / 2 / U, f, col, a);
  }

  /** A look's upright ring across f (M.ring, in u: radius r, the band's width w, `asp` how wide the 2D look drew it
   *  along f against across: a hoop standing straight across the screen was a line to the camera nearly overhead, so
   *  it is tipped back just enough to show the oval the look was drawn as). */
  ring(x: number, y: number, f: number, r: number, asp: number, w: number, col: SsColor, a: number) {
    if (a <= 0 || r <= 0) return;
    this.place(x, y, this.at);
    const R = (r + w * 0.3) / U;
    const fr = (f * Math.PI) / 180;
    // (the disc's face turned along f: its own +z to the way it faces, standing; then tipped about its own across)
    this.q.setFromAxisAngle(this.Y, Math.PI / 2 - fr);
    this.q.multiply(this.tip.setFromAxisAngle(this.X, -Math.asin(Math.min(0.95, Math.max(0, asp)))));
    this.p.set(this.at.x, this.at.h, this.at.y);
    this.s.set(R, R, R);
    this.m.compose(this.p, this.q, this.s);
    this.rings.add(this.m, col, Math.min(1, a), r / U / R, w / U / R);
  }

  /** A soft shadow on the ground (metres: where, the ground's height there, its radius, how dark): a low dome of the
   *  laid-over draw, its lower half under the ground, so from above it is a round dark patch fading to its rim. */
  shadow(x: number, gh: number, y: number, r: number, a: number) {
    if (a <= 0.003) return;
    this.q.identity();
    this.p.set(x, gh, y);
    this.s.set(r, r * 0.35, r);
    this.m.compose(this.p, this.q, this.s);
    this.smoke.add(this.m, BLACK, a);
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
  }

  clear() {
    this.parts.length = 0;
  }

  dispose() {
    this.glow.dispose();
    this.smoke.dispose();
    this.rings.dispose();
  }
}

const WHITE = { r: 255, g: 255, b: 255, a: 255 } as SsColor;
const BLACK = { r: 0, g: 0, b: 0, a: 255 } as SsColor;
