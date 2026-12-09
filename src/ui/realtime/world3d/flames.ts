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
const CAP = { flames: 420, smoke: 180 };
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
 * A painted flame: a teardrop that sways and licks upward, eaten by rising noise, in four hard bands (deep red,
 * orange, yellow, a pale core). Its own light: the hour doesn't dim it.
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
  float x = vUv.x - 0.5 + (fN(vec2(y * 2.2 - t * 1.6, vSeed * 9.0)) - 0.5) * 0.3 * y;
  float width = 0.44 * pow(1.0 - y, 0.7) * (0.7 + 0.3 * smoothstep(0.0, 0.18, y));
  // (falling off from the middle, so the rising noise carves the outline into tongues, not a blade)
  float body = pow(clamp(1.0 - abs(x) / max(width, 1e-3), 0.0, 1.0), 0.6);
  float e = fB(vec2(vUv.x * 3.2 + vSeed * 5.0, y * 2.4 - t * 2.3));
  float e2 = fN(vec2(vUv.x * 7.0 - vSeed * 3.0, y * 5.0 - t * 3.6));
  float v = (body * (0.42 + 0.75 * e + 0.28 * e2) - y * 0.42) * vFade;
  float a = smoothstep(0.1, 0.14, v);
  if (a < 0.01) discard;
  vec3 c = v > 0.6 ? vec3(1.0, 0.94, 0.72) : v > 0.42 ? vec3(1.0, 0.74, 0.24) : v > 0.26 ? vec3(0.96, 0.44, 0.12) : vec3(0.66, 0.15, 0.07);
  gl_FragColor = vec4(lin(c), a);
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

/** The fight's fire and its smoke, drawn in the 3D scene from the rules' fire grid and what burns on it. */
export class Flames3d {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly flames: Cards;
  private readonly smoke: Cards;
  private readonly puffs: Puff[] = [];
  private owed = 0;
  private seed = 1;

  constructor(private readonly g: RtGround) {
    const flameMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time },
      vertexShader: CARD_VERT,
      fragmentShader: FLAME_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const smokeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uShade: { value: RAMP.shade }, uHalf: { value: RAMP.half } },
      vertexShader: CARD_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.flames = new Cards(CAP.flames, flameMat);
    this.smoke = new Cards(CAP.smoke, smokeMat);
    // (smoke drawn after the flames: it rises over them)
    this.flames.mesh.renderOrder = 2;
    this.smoke.mesh.renderOrder = 3;
    this.group.add(this.flames.mesh, this.smoke.mesh);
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

  /** Lays the frame's flames and moves the smoke on (`dt` seconds). */
  sync(dt: number) {
    const g = this.g;
    this.time.value += dt;
    const fl = this.flames;
    fl.begin();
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
      fl.add(x + j * c * 0.4, h, y - j * c * 0.3, c * 0.85 * s, c * (0.75 + 0.55 * hot) * s, cell * 0.37, 0.75 + 0.25 * hot);
      if (stride === 1 && hot > 0.4) fl.add(x - j * c * 0.5, h, y + j * c * 0.4, c * 0.6, c * 0.85, cell * 0.91, 0.85);
    }
    // what stands and burns: flames up its height
    for (const list of [g.things, g.dress])
      for (const t of list) {
        if (t.fire <= 0) continue;
        const wide = Math.max(Math.min(t.w, t.d) * 0.6, t.crown * 0.4, 0.6);
        const n = Math.max(2, Math.min(7, Math.round(t.h / 2.5)));
        for (let i = 0; i < n; i++) {
          const u = i / n;
          fl.add(t.x, t.base + t.h * u * 0.85, t.y, wide * (1.0 - 0.35 * u), wide * 1.4, t.id * 1.3 + i * 0.71);
        }
      }
    fl.end();
    this.stepSmoke(dt, burning);
  }

  /** Puffs off the burning patches, rising, growing and thinning. */
  private stepSmoke(dt: number, burning: number) {
    const g = this.g;
    if (burning) this.owed += Math.min(SMOKE.most, burning * SMOKE.each) * dt;
    while (this.owed >= 1 && this.puffs.length < CAP.smoke) {
      this.owed -= 1;
      const cell = g.burning[Math.floor(this.rnd() * burning)]!;
      const x = fireX(g, cell) + (this.rnd() - 0.5) * g.fcell;
      const y = fireY(g, cell) + (this.rnd() - 0.5) * g.fcell;
      const life = SMOKE.life[0] + this.rnd() * (SMOKE.life[1] - SMOKE.life[0]);
      this.puffs.push({
        x,
        y,
        h: this.heightAt(x, y) + g.fcell * 1.2,
        vx: 0.35 + this.rnd() * 0.3,
        vy: (this.rnd() - 0.5) * 0.3,
        rise: SMOKE.rise[0] + this.rnd() * (SMOKE.rise[1] - SMOKE.rise[0]),
        size: SMOKE.size[0] + this.rnd() * (SMOKE.size[1] - SMOKE.size[0]),
        age: 0,
        life,
        seed: this.rnd() * 10,
      });
    }
    if (this.owed > 1) this.owed = 1;
    const sm = this.smoke;
    sm.begin();
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs.splice(i, 1);
        continue;
      }
      const u = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.h += p.rise * dt;
      const s = p.size * (1 + SMOKE.grow * u);
      // (in, then thinning away)
      sm.add(p.x, p.h - s * 0.5, p.y, s, s, p.seed, Math.min(1, u * 5) * (1 - u));
    }
    sm.end();
  }

  dispose() {
    this.flames.dispose();
    this.smoke.dispose();
    this.group.clear();
  }
}
