// R5.11, fire in 3D (Jan, of the 2D fire: "isnt that good either"; his pick at the talk: painted flames). How stylized
// games paint fire: camera-facing cards whose shape is a teardrop eaten away by rising noise, its value cut into a few
// hard colour bands (the RiME talk's stylized fire, and the shaders that copied it), kept to a few cards to hold the
// overdraw down. Here: a card or two a burning patch of the rules' fire grid and a column of them up whatever stands
// and burns, all in one draw, and soft smoke puffs rising off them, another. Each card faces the eye but takes its
// depth as if it stood upright where it burns (as the figures do, upright.ts), so rock in front of a fire hides it and
// rock behind doesn't.
import * as THREE from 'three';
import { fireX, fireY, type RtGround } from '../../../core/realtime/ground.ts';
import { RAMP } from './look.ts';

/** How many flame cards and smoke puffs at most; a fire's cards past that are thinned evenly. */
const CAP = { flames: 420, smoke: 180, embers: 160 };
/** Smoke: puffs a second for each burning patch (up to `most`), how long one lives, and how fast it rises (m/s). */
const SMOKE = { each: 0.25, most: 10, life: [2.0, 3.0], rise: [1.3, 2.1], size: [0.9, 1.6], grow: 1.3 } as const;

/** A card that faces the eye, its depth taken as if it stood upright; `aPos` its foot, `aSize` its width and height. */
const CARD_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec2 aSize;
attribute float aSeed;
attribute float aFade;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
void main() {
  vUv = position.xy + vec2(0.5, 0.0);
  vSeed = aSeed;
  vFade = aFade;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 side = right * position.x * aSize.x;
  vec4 face = projectionMatrix * viewMatrix * vec4(aPos + side + up * position.y * aSize.y, 1.0);
  vec4 stand = projectionMatrix * viewMatrix * vec4(aPos + side + vec3(0.0, position.y * aSize.y, 0.0), 1.0);
  gl_Position = face;
  gl_Position.z = stand.z / stand.w * face.w;
}`;

const NOISE = /* glsl */ `
float fH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fH(i), fH(i + vec2(1.0, 0.0)), f.x), mix(fH(i + vec2(0.0, 1.0)), fH(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fB(vec2 p) { return fN(p) * 0.55 + fN(p * 2.1 + 1.7) * 0.3 + fN(p * 4.3 + 4.1) * 0.15; }`;

/**
 * A soft painted flame (Jan, of the first, banded one: "that fire doesnt match our style", the hard bands and the
 * spikes): a rounded body that tapers gently and sways, only its upper part licked by slow noise, its colour a smooth
 * run from a deep red edge through orange and yellow to a pale core, its edges soft. Its own light: the hour doesn't
 * dim it. (The cards are the ones a hand-painted flame sequence will play on, when Jan makes one.)
 */
const FLAME_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
${NOISE}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  float y = vUv.y;
  float t = uTime + vSeed * 7.0;
  // as a painter draws a fire: a soft rounded bed low down, and three tongues of their own heights rising from it,
  // each swaying and stretching on its own clock, the middle one tallest
  float x = vUv.x - 0.5;
  float bed = clamp(1.0 - length(vec2(x / 0.42, (y - 0.16) / 0.18)), 0.0, 1.0);
  float v = bed;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ph = vSeed * 3.0 + fi * 2.1;
    float cx = (fi - 1.0) * 0.17 + (fN(vec2(y * 1.5 - t * 1.3, ph)) - 0.5) * 0.14 * y;
    float h = (fi == 1.0 ? 0.92 : 0.62) * (0.8 + 0.25 * fN(vec2(t * 1.7, ph + 4.0)));
    float u = clamp(y / h, 0.0, 1.0);
    float w = (fi == 1.0 ? 0.2 : 0.15) * pow(sin(3.14159 * min(u * 1.6, 1.0) * 0.5 + 0.0001), 0.5) * pow(1.0 - u, 0.55);
    float k = clamp(1.0 - abs(x - cx) / max(w, 1e-3), 0.0, 1.0);
    v = max(v, k * (1.0 - 0.55 * u) * step(y, h));
  }
  // slow licks at the edges
  v *= 0.8 + 0.4 * fB(vec2(x * 3.0 + vSeed, y * 2.0 - t * 1.8));
  v *= vFade;
  float a = smoothstep(0.04, 0.38, v);
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.62, 0.13, 0.06), vec3(0.97, 0.45, 0.12), smoothstep(0.05, 0.4, v));
  c = mix(c, vec3(1.0, 0.76, 0.3), smoothstep(0.35, 0.7, v));
  c = mix(c, vec3(1.0, 0.95, 0.78), smoothstep(0.68, 0.95, v));
  gl_FragColor = vec4(lin(c) * 1.15, a * 0.92);
}`;

/** A painted glow round a fire: a soft warm halo laid over what is behind it, as a painter brushes light on. */
const GLOW_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
void main() {
  vec2 p = (vUv - vec2(0.5, 0.42)) * vec2(1.0, 1.25);
  float d = length(p) * 2.0;
  float flick = 0.85 + 0.15 * sin(uTime * 7.0 + vSeed * 13.0) * sin(uTime * 3.1 + vSeed * 5.0);
  float a = pow(max(1.0 - d, 0.0), 2.2) * flick * vFade;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vec3(1.0, 0.42, 0.12) * a * 0.38, 1.0);
}`;

/** An ember: a tiny bright speck rising off a fire, flickering out. */
const EMBER_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
void main() {
  float d = length(vUv - vec2(0.5)) * 2.0;
  float flick = 0.6 + 0.4 * sin(uTime * 17.0 + vSeed * 31.0);
  float a = pow(max(1.0 - d, 0.0), 1.6) * flick * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.22) * a * 1.6, 1.0);
}`;

/** A soft puff of smoke, lit by the hour's ramp (shade to half-light), thinning as it rises. */
const SMOKE_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uShade, uHalf;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
${NOISE}
void main() {
  vec2 p = vUv - vec2(0.5);
  float d = length(p * vec2(1.0, 1.15)) * 2.0;
  float n = fB(vUv * 2.4 + vec2(vSeed * 5.0, -uTime * 0.25));
  float a = (1.0 - smoothstep(0.35, 1.0, d + (n - 0.5) * 0.6)) * vFade;
  a = smoothstep(0.05, 0.35, a) * 0.32 * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uShade, uHalf, 0.35 + 0.3 * n) * 0.75, a);
}`;

/** A set of cards drawn in one call: their feet, sizes, seeds and fades, up to `cap`. */
class Cards {
  readonly mesh: THREE.Mesh;
  readonly pos: Float32Array;
  readonly size: Float32Array;
  readonly seed: Float32Array;
  readonly fade: Float32Array;
  private readonly geo: THREE.InstancedBufferGeometry;
  n = 0;

  constructor(
    private readonly cap: number,
    material: THREE.ShaderMaterial,
  ) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(cap * 3);
    this.size = new Float32Array(cap * 2);
    this.seed = new Float32Array(cap);
    this.fade = new Float32Array(cap);
    geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(this.size, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(this.seed, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aFade', new THREE.InstancedBufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = 0;
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Starts a frame's cards. */
  begin() {
    this.n = 0;
  }

  add(x: number, h: number, y: number, w: number, tall: number, seed: number, fade = 1) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = h;
    this.pos[i * 3 + 2] = y;
    this.size[i * 2] = w;
    this.size[i * 2 + 1] = tall;
    this.seed[i] = seed;
    this.fade[i] = fade;
  }

  /** Sends the frame's cards. */
  end() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const name of ['aPos', 'aSize', 'aSeed', 'aFade']) {
      const a = this.geo.getAttribute(name) as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

interface Puff {
  x: number;
  h: number;
  y: number;
  vx: number;
  vy: number;
  rise: number;
  size: number;
  age: number;
  life: number;
  seed: number;
}

/** A kind of rising bit: how many a second for each burning patch (up to `most`), how long one lives (s), how fast it
 *  rises and drifts (m/s), its size (m) and how much it grows over its life, and where it starts above the ground. */
interface Rising {
  each: number;
  most: number;
  life: readonly [number, number];
  rise: readonly [number, number];
  drift: number;
  size: readonly [number, number];
  grow: number;
  from: number;
}

/** Embers: small bright specks rising off the fire quickly, flickering out. */
const EMBERS: Rising = { each: 0.8, most: 24, life: [0.8, 1.6], rise: [2.2, 3.6], drift: 0.9, size: [0.07, 0.13], grow: -0.5, from: 0.4 };
const SMOKES: Rising = { ...SMOKE, drift: 0.3, from: 1.2 };

/** The fight's fire, its glow, its embers and its smoke, drawn in the 3D scene from the rules' fire grid. */
export class Flames3d {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly flames: Cards;
  private readonly glow: Cards;
  private readonly smoke: Cards;
  private readonly sparks: Cards;
  private readonly puffs: Puff[] = [];
  private readonly embers: Puff[] = [];
  private readonly owed = { smoke: 0, embers: 0 };
  private seed = 1;

  constructor(private readonly g: RtGround) {
    const card = (fragmentShader: string, extra: Record<string, THREE.IUniform> = {}, additive = false) =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, ...extra },
        vertexShader: CARD_VERT,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        ...(additive ? { blending: THREE.AdditiveBlending } : {}),
      });
    this.glow = new Cards(CAP.flames / 2, card(GLOW_FRAG, {}, true));
    this.flames = new Cards(CAP.flames, card(FLAME_FRAG));
    this.sparks = new Cards(CAP.embers, card(EMBER_FRAG, {}, true));
    this.smoke = new Cards(CAP.smoke, card(SMOKE_FRAG, { uShade: { value: RAMP.shade }, uHalf: { value: RAMP.half } }));
    // (the glow under the flames, the embers over them, the smoke over all)
    this.glow.mesh.renderOrder = 1;
    this.flames.mesh.renderOrder = 2;
    this.sparks.mesh.renderOrder = 3;
    this.smoke.mesh.renderOrder = 4;
    this.group.add(this.glow.mesh, this.flames.mesh, this.sparks.mesh, this.smoke.mesh);
  }

  private rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** The ground's height under a point (metres). */
  private heightAt(x: number, y: number) {
    const g = this.g;
    const i = Math.floor((x + g.half) / g.cell);
    const j = Math.floor((y + g.half) / g.cell);
    return i < 0 || j < 0 || i >= g.n || j >= g.n ? 0 : g.heights[j * g.n + i]!;
  }

  /** A flame, and every other one a glow round it. */
  private flame(x: number, h: number, y: number, w: number, tall: number, seed: number, fade = 1) {
    this.flames.add(x, h, y, w, tall, seed, fade);
    if (this.flames.n % 2 === 1) this.glow.add(x, h - tall * 0.25, y, w * 3.2, tall * 2.2, seed, fade);
  }

  /** Lays the frame's flames and moves the embers and smoke on (`dt` seconds). */
  sync(dt: number) {
    const g = this.g;
    this.time.value += dt;
    this.flames.begin();
    this.glow.begin();
    // the burning patches: a card or two each (thinned evenly past the cap), sized by how long each still burns
    const burning = g.burning.length;
    const stride = Math.max(1, Math.ceil((burning * 1.5) / CAP.flames));
    const c = g.fcell;
    for (let q = 0; q < burning; q += stride) {
      const cell = g.burning[q]!;
      const x = fireX(g, cell);
      const y = fireY(g, cell);
      const h = this.heightAt(x, y);
      const hot = Math.min(1, g.fire[cell]! / 1.2);
      const s = Math.sqrt(stride);
      const j = ((cell * 0.618) % 1) - 0.5;
      this.flame(x + j * c * 0.4, h, y - j * c * 0.3, c * 1.15 * s, c * (0.95 + 0.45 * hot) * s, cell * 0.37, 0.75 + 0.25 * hot);
      if (stride === 1 && hot > 0.4) this.flame(x - j * c * 0.5, h, y + j * c * 0.4, c * 0.85, c * 0.9, cell * 0.91, 0.85);
    }
    // what stands and burns: flames up its height
    for (const list of [g.things, g.dress])
      for (const t of list) {
        if (t.fire <= 0) continue;
        const wide = Math.max(Math.min(t.w, t.d) * 0.6, t.crown * 0.4, 0.6);
        const n = Math.max(2, Math.min(7, Math.round(t.h / 2.5)));
        for (let i = 0; i < n; i++) {
          const u = i / n;
          this.flame(t.x, t.base + t.h * u * 0.85, t.y, wide * (1.3 - 0.4 * u), wide * 1.5, t.id * 1.3 + i * 0.71);
        }
      }
    this.flames.end();
    this.glow.end();
    this.rising(this.embers, this.sparks, EMBERS, 'embers', dt, burning, CAP.embers);
    this.rising(this.puffs, this.smoke, SMOKES, 'smoke', dt, burning, CAP.smoke);
  }

  /** Bits off the burning patches, rising, drifting, growing or shrinking, fading in and out. */
  private rising(list: Puff[], cards: Cards, k: Rising, owed: 'smoke' | 'embers', dt: number, burning: number, cap: number) {
    const g = this.g;
    const span = (r: readonly [number, number]) => r[0] + this.rnd() * (r[1] - r[0]);
    if (burning) this.owed[owed] += Math.min(k.most, burning * k.each) * dt;
    while (this.owed[owed] >= 1 && list.length < cap) {
      this.owed[owed] -= 1;
      const cell = g.burning[Math.floor(this.rnd() * burning)]!;
      const x = fireX(g, cell) + (this.rnd() - 0.5) * g.fcell;
      const y = fireY(g, cell) + (this.rnd() - 0.5) * g.fcell;
      list.push({
        x,
        y,
        h: this.heightAt(x, y) + g.fcell * k.from,
        vx: (0.4 + this.rnd() * 0.6) * k.drift,
        vy: (this.rnd() - 0.5) * k.drift,
        rise: span(k.rise),
        size: span(k.size),
        age: 0,
        life: span(k.life),
        seed: this.rnd() * 10,
      });
    }
    if (this.owed[owed] > 1) this.owed[owed] = 1;
    cards.begin();
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        list.splice(i, 1);
        continue;
      }
      const u = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.h += p.rise * dt;
      const s = p.size * (1 + k.grow * u);
      // (in, then thinning away)
      cards.add(p.x, p.h - s * 0.5, p.y, s, s, p.seed, Math.min(1, u * 5) * (1 - u));
    }
    cards.end();
  }

  dispose() {
    for (const c of [this.flames, this.glow, this.sparks, this.smoke]) c.dispose();
    this.group.clear();
  }
}
