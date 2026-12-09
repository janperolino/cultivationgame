// R5.11, fire in 3D. Jan turned down four fires made of a few big cards (hard bands; then spikes, fireballs, crowns:
// "that still aint it") and pointed at three he likes: an anime fire pack's bright curling shapes with sparks, a
// Blender fire of many small flickering licks, and a low-poly campfire of small bright pieces rising, shrinking and
// reddening, with embers and dark smoke over it. All three make a fire out of many small bits, not a few big shapes.
// So here each burning patch of the rules' fire grid keeps throwing out small flame pieces that rise and sway, shrink,
// and go from a pale yellow through orange to a deep red as they age; where they crowd the fire is dense and bright,
// and its outline is never one drawn shape. Over them a soft glow, embers and smoke; under them the fire's light on
// the ground (marks.ts). Every piece faces the eye but takes its depth as if it stood upright where it is (as the
// figures do, upright.ts), so rock in front of a fire hides it and rock behind doesn't. One draw for each kind.
import * as THREE from 'three';
import { fireX, fireY, type RtGround } from '../../../core/realtime/ground.ts';
import { RAMP } from './look.ts';

/** How many flame pieces, glows, smoke puffs and embers at most. */
const CAP = { flames: 2400, glow: 160, smoke: 200, embers: 320, runes: 96 };
/** Smoke: puffs a second for each burning patch (up to `most`), how long one lives, and how fast it rises (m/s). */
const SMOKE = {
  each: 0.5,
  most: 16,
  life: [2.5, 4.0],
  rise: [1.0, 1.6],
  size: [0.35, 0.6],
  grow: 0.9,
} as const;
/**
 * A flame piece: how many a second a burning patch throws (fewer each when many burn, so the whole holds `CAP`), how
 * long one lives (s), how fast it rises (m/s, faster as it goes by `lift`), its size at birth (in cells) and the share
 * of it left at its end, and how far it sways (m).
 */
const PIECE = {
  each: 80,
  life: [0.45, 0.8],
  rise: [0.55, 1.1],
  lift: 1.5,
  size: [0.2, 0.32],
  end: 0.25,
  sway: 0.12,
} as const;

/**
 * A card that faces the eye. `aPos` is the ground under it, `aLift` how high above that it is, `aSize` its width and
 * height. Its height is drawn up the screen, leaning back to the eye as the figures do (the camera looks nearly
 * straight down, so a fire rising in true height shrank to a third and every fire was a ball), and its depth is taken
 * as if it stood upright where it is, so rock in front hides it and rock behind doesn't.
 */
const CARD_VERT = /* glsl */ `
attribute vec3 aPos;
attribute float aLift;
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
  float tall = aLift + position.y * aSize.y;
  vec4 face = projectionMatrix * viewMatrix * vec4(aPos + side + up * tall, 1.0);
  vec4 stand = projectionMatrix * viewMatrix * vec4(aPos + side + vec3(0.0, tall, 0.0), 1.0);
  gl_Position = face;
  gl_Position.z = stand.z / stand.w * face.w;
}`;

const NOISE = /* glsl */ `
float fH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fH(i), fH(i + vec2(1.0, 0.0)), f.x), mix(fH(i + vec2(0.0, 1.0)), fH(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/**
 * A flame piece, a soft lick (Jan, of the low-poly chunks: "i dont like how low poly it reads"; his pick: soft flame
 * licks): a rounded glowing foot narrowing up into a soft, blurred, rounded tip, curling a little, a halo round it.
 * Its colour by its age (`vFade` here runs from 0 at its birth to 1 at its end): a pale yellow heart when new,
 * yellow, then orange as it rises and fades; where licks crowd the fire is one bright soft mass. Its own light.
 */
const FLAME_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
${NOISE}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  float u = vFade;
  float y = vUv.y;
  // (a gentle curl, stronger up the lick)
  float x = vUv.x - 0.5 + (fN(vec2(y * 2.0 - uTime * 2.2, vSeed * 17.0)) - 0.5) * 0.22 * y;
  // a round foot low down, narrowing to a rounded tip that never comes to a point
  float w = mix(0.3, 0.07, smoothstep(0.25, 0.95, y));
  float d = y < 0.28 ? length(vec2(x, y - 0.28) / vec2(0.3, 0.26)) : abs(x) / w + smoothstep(0.85, 1.0, y) * 0.8;
  float body = 1.0 - smoothstep(0.35, 1.0, d);
  float glow = 1.0 - smoothstep(0.9, 1.7, d);
  float fade = 1.0 - smoothstep(0.55, 1.0, u);
  float a = max(body, glow * glow * 0.45) * fade;
  if (a < 0.02) discard;
  vec3 c = mix(vec3(1.0, 0.86, 0.42), vec3(1.0, 0.6, 0.15), smoothstep(0.0, 0.4, u));
  c = mix(c, vec3(0.94, 0.33, 0.07), smoothstep(0.4, 0.9, u));
  // (its heart hotter than its rim)
  c = mix(c, vec3(1.0, 0.95, 0.75), (1.0 - smoothstep(0.0, 0.6, d)) * (1.0 - u) * 0.55);
  gl_FragColor = vec4(lin(c) * 1.15, a);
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

/** An ember: a small soft glint rising off a fire, flickering out. */
const EMBER_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
void main() {
  float d = length(vUv - vec2(0.5)) / 0.18;
  float flick = 0.65 + 0.35 * sin(uTime * 17.0 + vSeed * 31.0);
  float a = max(1.0 - smoothstep(0.3, 1.0, d), (1.0 - smoothstep(1.0, 2.6, d)) * 0.3) * flick * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.3) * a * 1.8, 1.0);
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
  float n = fN(vUv * 3.0 + vec2(vSeed * 5.0, -uTime * 0.3)) * 0.6 + fN(vUv * 6.0 + vSeed) * 0.4;
  float d = length(p * vec2(1.0, 1.1)) * 2.0 + (n - 0.5) * 0.5;
  float a = (1.0 - smoothstep(0.3, 1.0, d)) * 0.55 * vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uShade, uHalf, 0.4 + 0.3 * n) * 0.8, a);
}`;

/**
 * A rune (Jan, of Kindling Ring: "i like how the kindling ring was runes. You can make that less pixelly right?"): a
 * glyph cut as a carved rune is, a stem and two branches off it, each rune its own by its seed, drawn as clean strokes
 * with a soft glow round them. It heats as it flies (`vFade` here is its heat, 0 to 1): a dark red, orange, gold, then
 * white just before it strikes.
 */
const RUNE_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
varying float vFade;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
float rh(float n) { return fract(sin(n) * 43758.5453); }
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
void main() {
  vec2 p = (vUv - vec2(0.5)) * 2.0;
  float heat = vFade;
  // a stem, and two branches off it at seeded heights, each to a seeded side and slant
  float d = seg(p, vec2(0.0, -0.72), vec2(0.0, 0.72));
  for (int k = 0; k < 2; k++) {
    float fk = float(k) + 1.0;
    float at = -0.45 + rh(vSeed * 3.1 + fk * 7.7) * 0.9;
    float side = rh(vSeed * 5.3 + fk * 2.9) < 0.5 ? -1.0 : 1.0;
    float slant = (rh(vSeed * 1.7 + fk * 4.3) - 0.35) * 0.9;
    d = min(d, seg(p, vec2(0.0, at), vec2(side * 0.5, at + slant)));
  }
  float pulse = 0.9 + 0.1 * sin(uTime * 11.0 + vSeed * 9.0);
  float stroke = 1.0 - smoothstep(0.05, 0.11, d);
  float glow = exp(-d * 6.0) * 0.55;
  float a = max(stroke, glow) * pulse;
  if (a < 0.02) discard;
  vec3 c = mix(vec3(0.55, 0.1, 0.05), vec3(1.0, 0.45, 0.1), smoothstep(0.0, 0.4, heat));
  c = mix(c, vec3(1.0, 0.8, 0.3), smoothstep(0.4, 0.8, heat));
  c = mix(c, vec3(1.0, 0.97, 0.88), smoothstep(0.85, 1.0, heat));
  // (the stroke's heart hotter than its glow)
  c = mix(c, mix(c, vec3(1.0, 0.95, 0.8), 0.45), stroke);
  gl_FragColor = vec4(lin(c) * 1.2, a);
}`;

/** A set of cards drawn in one call: their feet, sizes, seeds and fades, up to `cap`. */
class Cards {
  readonly mesh: THREE.Mesh;
  readonly pos: Float32Array;
  readonly lift: Float32Array;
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
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3),
    );
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new Float32Array(cap * 3);
    this.lift = new Float32Array(cap);
    this.size = new Float32Array(cap * 2);
    this.seed = new Float32Array(cap);
    this.fade = new Float32Array(cap);
    geo.setAttribute(
      'aPos',
      new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setAttribute(
      'aLift',
      new THREE.InstancedBufferAttribute(this.lift, 1).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setAttribute(
      'aSize',
      new THREE.InstancedBufferAttribute(this.size, 2).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setAttribute(
      'aSeed',
      new THREE.InstancedBufferAttribute(this.seed, 1).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setAttribute(
      'aFade',
      new THREE.InstancedBufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage),
    );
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

  /** A card over the ground at (x, h, y), `lift` metres up. */
  add(
    x: number,
    h: number,
    y: number,
    lift: number,
    w: number,
    tall: number,
    seed: number,
    fade = 1,
  ) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = h;
    this.pos[i * 3 + 2] = y;
    this.lift[i] = lift;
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
    for (const name of ['aPos', 'aLift', 'aSize', 'aSeed', 'aFade']) {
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

/** A piece, a spark or a puff in flight: over the ground at (x, h, y), `lift` up, moving as it goes. */
interface Bit {
  x: number;
  /** The ground under it, and how high above that it is. */
  h: number;
  lift: number;
  y: number;
  /** Its speed across (m/s), and how fast it loses it (1/s); its speed up and how fast that grows (m/s, m/s²). */
  vx: number;
  vy: number;
  drag: number;
  up: number;
  upAcc: number;
  /** Its size at its birth (m), and the share of it left at its end. */
  size: number;
  end: number;
  /** How far it sways from side to side as it ages (m). */
  sway: number;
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

/** Embers: small bright square sparks rising in a column off the fire, flickering out. */
const EMBERS: Rising = {
  each: 3,
  most: 80,
  life: [1.0, 2.4],
  rise: [1.6, 3.0],
  drift: 0.6,
  size: [0.14, 0.24],
  grow: -0.4,
  from: 0.8,
};
const SMOKES: Rising = { ...SMOKE, drift: 0.35, from: 1.8 };

/** Where fire comes from this frame: a point on the ground (or up a burning thing) and the radius it spreads over. */
interface Source {
  x: number;
  y: number;
  /** The ground under it, and how high above that it is (up a burning thing). */
  h: number;
  lift: number;
  r: number;
}

/** How a bit an art throws moves: its speed up's growth (m/s², negative falls), its drag (1/s), what is left of it at
 *  its end, and its sway (m). */
export interface Throw {
  upAcc?: number;
  drag?: number;
  end?: number;
  sway?: number;
}

/**
 * The fight's fire, its glow, its embers and its smoke, drawn in the 3D scene from the rules' fire grid; and the same
 * flame pieces, sparks, smoke and glows for what the arts throw (arts.ts): one draw for each kind for all of them.
 */
export class Flames3d {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly flames: Cards;
  private readonly glow: Cards;
  private readonly smoke: Cards;
  private readonly sparks: Cards;
  private readonly runeCards: Cards;
  /** The runes the arts asked for this frame: x, ground, y, lift, size, seed, heat. */
  private readonly runes: number[] = [];
  private readonly pieces: Bit[] = [];
  private readonly puffs: Bit[] = [];
  private readonly embers: Bit[] = [];
  /** The glows the arts asked for this frame: x, ground, y, lift, size, strength. */
  private readonly glows: number[] = [];
  private readonly owed = { pieces: 0, smoke: 0, embers: 0 };
  private seed = 1;

  constructor(private readonly g: RtGround) {
    const card = (
      fragmentShader: string,
      extra: Record<string, THREE.IUniform> = {},
      additive = false,
    ) =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, ...extra },
        vertexShader: CARD_VERT,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        ...(additive ? { blending: THREE.AdditiveBlending } : {}),
      });
    this.glow = new Cards(CAP.glow, card(GLOW_FRAG, {}, true));
    this.runeCards = new Cards(CAP.runes, card(RUNE_FRAG));
    this.flames = new Cards(CAP.flames, card(FLAME_FRAG));
    this.sparks = new Cards(CAP.embers, card(EMBER_FRAG, {}, true));
    this.smoke = new Cards(
      CAP.smoke,
      card(SMOKE_FRAG, { uShade: { value: RAMP.shade }, uHalf: { value: RAMP.half } }),
    );
    // (the glow under the flames, the embers over them, the smoke over all)
    this.glow.mesh.renderOrder = 1;
    this.flames.mesh.renderOrder = 2;
    this.sparks.mesh.renderOrder = 3;
    this.smoke.mesh.renderOrder = 4;
    this.runeCards.mesh.renderOrder = 5;
    this.group.add(this.glow.mesh, this.flames.mesh, this.sparks.mesh, this.smoke.mesh, this.runeCards.mesh);
  }

  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  span(r: readonly [number, number]) {
    return r[0] + this.rnd() * (r[1] - r[0]);
  }

  /** The ground's height under a point (metres). */
  heightAt(x: number, y: number) {
    const g = this.g;
    const i = Math.floor((x + g.half) / g.cell);
    const j = Math.floor((y + g.half) / g.cell);
    return i < 0 || j < 0 || i >= g.n || j >= g.n ? 0 : g.heights[j * g.n + i]!;
  }

  private bit(
    x: number,
    h: number,
    y: number,
    lift: number,
    vx: number,
    vy: number,
    up: number,
    life: number,
    size: number,
    o: Throw = {},
  ): Bit {
    return {
      x,
      h,
      y,
      lift,
      vx,
      vy,
      drag: o.drag ?? 0,
      up,
      upAcc: o.upAcc ?? 0,
      size,
      end: o.end ?? 0.3,
      sway: o.sway ?? 0,
      age: 0,
      life,
      seed: this.rnd(),
    };
  }

  /** A flame piece an art throws (coloured by its age as the fire's are). */
  piece(
    x: number,
    h: number,
    y: number,
    lift: number,
    vx: number,
    vy: number,
    up: number,
    life: number,
    size: number,
    o?: Throw,
  ) {
    if (this.pieces.length < CAP.flames)
      this.pieces.push(this.bit(x, h, y, lift, vx, vy, up, life, size, o));
  }

  /** A spark an art throws. */
  spark(
    x: number,
    h: number,
    y: number,
    lift: number,
    vx: number,
    vy: number,
    up: number,
    life: number,
    size: number,
    o?: Throw,
  ) {
    if (this.embers.length < CAP.embers)
      this.embers.push(this.bit(x, h, y, lift, vx, vy, up, life, size, { end: 0.6, ...o }));
  }

  /** A puff of smoke an art throws. */
  puff(
    x: number,
    h: number,
    y: number,
    lift: number,
    vx: number,
    vy: number,
    up: number,
    life: number,
    size: number,
    o?: Throw,
  ) {
    if (this.puffs.length < CAP.smoke)
      this.puffs.push(this.bit(x, h, y, lift, vx, vy, up, life, size, { end: 2.2, ...o }));
  }

  /** A glow an art lays this frame: `size` metres across, `k` its strength (1 the fire's). */
  /** A rune an art lays this frame, centred `lift` up, `size` metres tall, its glyph by `seed`, `heat` 0 to 1. */
  rune(x: number, h: number, y: number, lift: number, size: number, seed: number, heat: number) {
    this.runes.push(x, h, y, lift, size, seed, heat);
  }

  light(x: number, h: number, y: number, lift: number, size: number, k: number) {
    this.glows.push(x, h, y, lift, size, k);
  }

  /** What burns now: each burning patch, and each standing thing on fire as a few spots up its height. */
  private sources(): Source[] {
    const g = this.g;
    const out: Source[] = [];
    // (two clumps a patch, each at its own fixed spot in it: pieces pour from a tight base, so a clump is one fire)
    for (const cell of g.burning)
      for (let k = 0; k < 2; k++) {
        const a = ((cell * 0.618 + k * 0.5) % 1) * Math.PI * 2;
        const x = fireX(g, cell) + Math.cos(a) * g.fcell * 0.28;
        const y = fireY(g, cell) + Math.sin(a) * g.fcell * 0.28;
        out.push({ x, y, h: this.heightAt(x, y), lift: 0, r: g.fcell * 0.22 });
      }
    for (const list of [g.things, g.dress])
      for (const t of list) {
        if (t.fire <= 0) continue;
        const wide = Math.max(Math.min(t.w, t.d) * 0.3, t.crown * 0.2, 0.3);
        const n = Math.max(2, Math.min(6, Math.round(t.h / 2.5)));
        for (let i = 0; i < n; i++)
          out.push({ x: t.x, y: t.y, h: t.base, lift: (t.h * 0.85 * i) / n, r: wide });
      }
    return out;
  }

  /** Throws the frame's new flame pieces and moves every piece, glow, ember and puff on (`dt` seconds). */
  sync(dt: number) {
    const g = this.g;
    this.time.value += dt;
    const src = this.sources();
    const c = g.fcell;
    // new pieces, from the sources at random, the rate shared out so the whole stays under the cap
    if (src.length) {
      const life = (PIECE.life[0] + PIECE.life[1]) / 2;
      const each = Math.min(PIECE.each, CAP.flames / life / src.length);
      this.owed.pieces += each * src.length * dt;
      while (this.owed.pieces >= 1 && this.pieces.length < CAP.flames) {
        this.owed.pieces -= 1;
        const s = src[Math.floor(this.rnd() * src.length)]!;
        const a = this.rnd() * Math.PI * 2;
        const d = Math.sqrt(this.rnd()) * s.r;
        const rise = this.span(PIECE.rise);
        const pl = this.span(PIECE.life);
        this.pieces.push(
          this.bit(
            s.x + Math.cos(a) * d,
            s.h,
            s.y + Math.sin(a) * d,
            s.lift,
            0,
            0,
            rise,
            pl,
            this.span(PIECE.size) * c,
            {
              upAcc: (rise * PIECE.lift) / pl,
              end: PIECE.end,
              sway: PIECE.sway,
            },
          ),
        );
      }
    }
    if (this.owed.pieces > 1) this.owed.pieces = 1;
    // (oldest first, so the new bright pieces at a fire's heart are drawn over the old red ones)
    // (a lick stands taller than it is wide)
    this.move(this.pieces, this.flames, dt, (u) => u, false, 1.6);
    // a glow round each source (thinned evenly past the cap), breathing with the fire, and the arts' glows
    const gl = this.glow;
    gl.begin();
    const stride = Math.max(1, Math.ceil(src.length / CAP.glow));
    for (let i = 0; i < src.length; i += stride) {
      const s = src[i]!;
      const k = Math.sqrt(stride);
      gl.add(s.x, s.h, s.y, s.lift - c * 0.6 * k, c * 3.2 * k, c * 3.4 * k, i * 0.37, 0.9);
    }
    const q = this.glows;
    for (let i = 0; i < q.length; i += 6) {
      const size = q[i + 4]!;
      gl.add(q[i]!, q[i + 1]!, q[i + 2]!, q[i + 3]! - size * 0.42, size, size, i * 0.13, q[i + 5]!);
    }
    q.length = 0;
    gl.end();
    const rc = this.runeCards;
    const rq = this.runes;
    rc.begin();
    for (let i = 0; i < rq.length; i += 7) {
      const size = rq[i + 4]!;
      rc.add(rq[i]!, rq[i + 1]!, rq[i + 2]!, rq[i + 3]! - size * 0.5, size, size, rq[i + 5]!, rq[i + 6]!);
    }
    rq.length = 0;
    rc.end();
    this.rising(this.embers, EMBERS, 'embers', CAP.embers, dt);
    this.rising(this.puffs, SMOKES, 'smoke', CAP.smoke, dt);
    // (in, then thinning away)
    const inOut = (u: number) => Math.min(1, u * 5) * (1 - u);
    this.move(this.embers, this.sparks, dt, inOut, true);
    this.move(this.puffs, this.smoke, dt, inOut, true);
  }

  /** Moves a list of bits on and lays them as cards; `fade` turns a bit's age (0 to 1) into its card's fade. */
  private move(
    list: Bit[],
    cards: Cards,
    dt: number,
    fade: (u: number) => number,
    centred = false,
    tall = 1,
  ) {
    cards.begin();
    let kept = 0;
    const t = this.time.value;
    for (const p of list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      list[kept++] = p;
      const u = p.age / p.life;
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.up += p.upAcc * dt;
      p.lift += p.up * dt;
      const s = p.size * (1 + (p.end - 1) * u);
      const sway = p.sway ? Math.sin(t * 5 + p.seed * 40) * p.sway * u : 0;
      cards.add(
        p.x + sway,
        p.h,
        p.y,
        centred ? p.lift - s * 0.5 : p.lift,
        s,
        s * tall,
        p.seed * (centred ? 10 : 1),
        fade(u),
      );
    }
    list.length = kept;
    cards.end();
  }

  /** Bits off the burning patches into `list`. */
  private rising(list: Bit[], k: Rising, owed: 'smoke' | 'embers', cap: number, dt: number) {
    const g = this.g;
    const burning = g.burning.length;
    if (burning) this.owed[owed] += Math.min(k.most, burning * k.each) * dt;
    while (this.owed[owed] >= 1 && list.length < cap && burning) {
      this.owed[owed] -= 1;
      const cell = g.burning[Math.floor(this.rnd() * burning)]!;
      const x = fireX(g, cell) + (this.rnd() - 0.5) * g.fcell;
      const y = fireY(g, cell) + (this.rnd() - 0.5) * g.fcell;
      list.push(
        this.bit(
          x,
          this.heightAt(x, y),
          y,
          g.fcell * k.from,
          (0.4 + this.rnd() * 0.6) * k.drift,
          (this.rnd() - 0.5) * k.drift,
          this.span(k.rise),
          this.span(k.life),
          this.span(k.size),
          {
            end: 1 + k.grow,
          },
        ),
      );
    }
    if (this.owed[owed] > 1) this.owed[owed] = 1;
  }

  dispose() {
    for (const c of [this.flames, this.glow, this.sparks, this.smoke, this.runeCards]) c.dispose();
    this.group.clear();
  }
}
