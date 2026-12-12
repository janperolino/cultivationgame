// The VFX library's player (docs/vfx/library.md): plays an effect (content/vfx.ts, a recipe of layers) at a point in
// the 3D scene, throwing each layer's pieces of its block when its time comes, moving them on, and laying them into the
// blocks' draws (blocks.ts), one draw a block for every effect playing. Lights are a fixed pool of real point lights
// (three recompiles every lit material when the count of lights changes, so the pool never grows or shrinks; an idle
// light is dark), and flames are handed to the fight's fire (world3d/flames.ts), so they are its tongues.
//
// Its randomness is its own seeded stream (mulberry32): it is only for looks, and never touches the rules' rolls.
import * as THREE from 'three';
import { mulberry32 } from '../../../core/rng.ts';
import {
  VFX_PALETTE_IDS,
  VFX_PALETTES,
  type VfxEffect,
  type VfxLayer,
  type VfxSpan,
} from '../../../content/vfx.ts';
import { BlockDraw, DRAWN_BLOCKS, VFX_U, type DrawnBlock } from './blocks.ts';
import type { Flames3d } from '../world3d/flames.ts';

/** How many real lights the effects share. */
const LIGHTS = 4;

/** Radians an upright ring or arc is tipped back from standing: the fight's camera tilts only up and down (45° from
 *  overhead since R5.10.34), so a hoop standing across the screen is edge-on to it, a line, however steep it is.
 *  Tipped like a shield held up, it reads as a hoop from every side. */
const TIP = 0.75;

/** Where an effect plays: the ground point under its heart, in the scene's own metres (x across, h the ground's
 *  height, y down the map), and the way it faces (radians, as a fighter's `facing`). */
export interface VfxAt {
  x: number;
  h: number;
  y: number;
  facing: number;
  /** How big it plays (1): its pieces' sizes, reaches and speeds, and its lights' reach (a big rock's dust). */
  scale?: number;
}

/** What a beat asks of the fight (World3d hands it on): its weight (0 to 1), where, and how far round it figures flash. */
export type VfxBeat = (weight: number, at: VfxAt, reach: number) => void;

interface Piece {
  block: DrawnBlock;
  x: number;
  /** Height above the map's zero (the ground under the heart plus its lift). */
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  gravity: number;
  drag: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  seed: number;
  pal: number;
  strength: number;
  shape: number;
  face: 'ground' | 'upright' | 'free';
  /** A mark's lie: the ground's slope where it fell (up turned to the ground's normal), or null on the flat. */
  tilt: THREE.Quaternion | null;
  /** Its turn about the way it faces, its spin (rad/s) and spin's axis, and its yaw (radians about up). */
  turn: number;
  spin: number;
  axis: THREE.Vector3;
  yaw: number;
}

interface Emitter {
  layer: VfxLayer;
  at: VfxAt;
  t: number;
  made: number;
  count: number;
}

interface LightSlot {
  light: THREE.PointLight;
  age: number;
  life: number;
  strength: number;
  seed: number;
  /** What it is held on (hold), or −1 for an effect's own light. */
  key: number;
}

const ZERO_Q = new THREE.Quaternion();

export class Vfx3d {
  readonly group = new THREE.Group();
  /** The fight's fire, for flame layers (set by the world once its fire is made). */
  flames: Flames3d | null = null;
  /** The ground's height (metres) at a point of the map, so a mark lies on the ground where it falls, along its slope
   *  (set by the world from the fight's ground); null: the effect's own height, flat. */
  groundAt: ((x: number, y: number) => number) | null = null;
  /** A beat layer's call to the fight (set by whoever plays effects in one: the kick, the hit-stop, the flash). */
  onBeat: VfxBeat | null = null;
  /** The way to the eye (the camera's, set by the world), so the puffs are drawn far to near. */
  readonly eye = new THREE.Vector3(0, 1, 0);
  private readonly draws = {} as Record<DrawnBlock, BlockDraw>;
  private readonly pieces: Piece[] = [];
  private readonly puffs: Piece[] = [];
  private readonly emitters: Emitter[] = [];
  private readonly lights: LightSlot[] = [];
  private rnd = mulberry32(0x5eed_f00d);
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly X = new THREE.Vector3(1, 0, 0);
  private readonly Y = new THREE.Vector3(0, 1, 0);
  private readonly Z = new THREE.Vector3(0, 0, 1);

  constructor() {
    for (const b of DRAWN_BLOCKS) {
      this.draws[b] = new BlockDraw(b);
      this.group.add(this.draws[b].mesh);
    }
  }

  /** Frames left to draw every block once (prime). */
  private primeLeft = 0;

  /**
   * 2026-12-11: every block drawn once on the next step, a piece of no size far under the ground, so its shader is
   * built and first used under the loading screen. The library was made by the first rock to break (rock dust, a few
   * seconds into most fights), and its blocks' shaders were compiled and first drawn there, mid-fight.
   */
  prime() {
    this.primeLeft = 1;
  }

  /** Makes the lights now (as the fight loads, so the recompile is under the loading screen, not mid-fight). */
  readyLights() {
    this.lightPool();
  }

  /** The pool of lights, made the first time an effect has one (adding lights recompiles every lit material once, so
   *  a fight whose effects have none, its rock dust, never pays it). */
  private lightPool(): LightSlot[] {
    if (!this.lights.length)
      for (let i = 0; i < LIGHTS; i++) {
        const light = new THREE.PointLight(0xffffff, 0, 8, 2);
        this.group.add(light);
        this.lights.push({ light, age: 1, life: 1, strength: 0, seed: 0, key: -1 });
      }
    return this.lights;
  }

  /** How many pieces are in the air now, and how many effects are still throwing. */
  get stats() {
    return { pieces: this.pieces.length, emitting: this.emitters.length };
  }

  /** Starts the next plays from the same rolls (so a replayed effect looks the same). */
  reseed(seed: number) {
    this.rnd = mulberry32(seed);
  }

  /** Plays an effect at a point. */
  play(effect: VfxEffect, at: VfxAt) {
    for (const layer of effect.layers)
      this.emitters.push({ layer, at, t: -(layer.at ?? 0), made: 0, count: layer.count ?? 1 });
  }

  /** How fast the effects run (the lab's slow motion; 1 in a fight). */
  timeScale = 1;

  setSpeed(s: number) {
    this.timeScale = s;
  }

  /** Moves everything on by `dt` seconds and lays this frame's draws. */
  step(dt: number) {
    dt *= this.timeScale;
    VFX_U.uTime.value += dt;
    let kept = 0;
    for (const e of this.emitters) {
      e.t += dt;
      if (e.t >= 0) {
        const over = e.layer.over ?? 0;
        const due = over > 0 ? Math.min(e.count, Math.ceil((e.count * e.t) / over)) : e.count;
        while (e.made < due) {
          this.spawn(e.layer, e.at);
          e.made++;
        }
      }
      if (e.made < e.count) this.emitters[kept++] = e;
    }
    this.emitters.length = kept;
    for (const b of DRAWN_BLOCKS) this.draws[b].begin();
    kept = 0;
    for (const p of this.pieces) {
      p.age += dt;
      if (p.age >= p.life) continue;
      this.pieces[kept++] = p;
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
        p.vz *= k;
      }
      p.vz -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.turn += p.spin * dt;
      if (p.block === 'puff') this.puffs.push(p);
      else this.lay(p);
    }
    this.pieces.length = kept;
    // (the puffs are see-through and write no depth, so they are laid far to near: one behind drawn over one in front
    // showed through it)
    if (this.puffs.length) {
      const e = this.eye;
      this.puffs.sort((a, b) => a.x * e.x + a.z * e.y + a.y * e.z - (b.x * e.x + b.z * e.y + b.y * e.z));
      for (const p of this.puffs) this.lay(p);
      this.puffs.length = 0;
    }
    if (this.primeLeft > 0) {
      this.primeLeft--;
      this.m.makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -1000, 0);
      for (const b of DRAWN_BLOCKS) this.draws[b].add(this.m, 0.5, 0, 0, 0, 0, 0, 0, 0);
    }
    for (const b of DRAWN_BLOCKS) this.draws[b].end();
    for (const l of this.lights) {
      l.age += dt;
      const u = Math.min(1, l.age / l.life);
      const flicker = 0.85 + 0.15 * Math.sin(VFX_U.uTime.value * 23 + l.seed * 50) * Math.sin(VFX_U.uTime.value * 7.3 + l.seed * 9);
      l.light.intensity = u >= 1 ? 0 : l.strength * (1 - u) * (1 - u) * flicker;
    }
  }

  private span(v: VfxSpan | undefined, or = 0): number {
    if (v === undefined) return or;
    if (typeof v === 'number') return v;
    return v[0] + this.rnd() * (v[1] - v[0]);
  }

  private spawn(l: VfxLayer, at: VfxAt) {
    const pal = VFX_PALETTE_IDS.indexOf(l.palette);
    const k = at.scale ?? 1;
    const life = Math.max(0.01, this.span(l.life));
    const size = this.span(l.size) * k;
    const radius = this.span(l.radius) * k;
    const lift = this.span(l.lift) * k;
    const speed = this.span(l.speed) * k;
    const up = this.span(l.up) * k;
    // where across the ground it starts, and which way it goes
    const a = this.rnd() * Math.PI * 2;
    let x = at.x + Math.cos(a) * radius;
    let y = at.y + Math.sin(a) * radius;
    let vx = 0;
    let vy = 0;
    let vz = up;
    switch (l.dir ?? 'none') {
      case 'out':
        vx = Math.cos(a) * speed;
        vy = Math.sin(a) * speed;
        break;
      case 'in': {
        const d = Math.hypot(at.x - x, at.y - y) || 1;
        const dz = -lift * 0.5;
        vx = ((at.x - x) / d) * speed;
        vy = ((at.y - y) / d) * speed;
        vz += dz;
        break;
      }
      case 'up':
        vz += speed;
        break;
      case 'forward': {
        const f = at.facing + (this.rnd() - 0.5) * (l.spread ?? 0.3) * 2;
        vx = Math.cos(f) * speed;
        vy = Math.sin(f) * speed;
        if (radius) {
          // (from the edge the effect reaches, the way it faces)
          x = at.x + Math.cos(f) * radius;
          y = at.y + Math.sin(f) * radius;
        }
        break;
      }
      case 'none':
        break;
    }
    if (l.dir === 'up' && l.spread) {
      const f = this.rnd() * Math.PI * 2;
      vx += Math.cos(f) * l.spread * speed * this.rnd();
      vy += Math.sin(f) * l.spread * speed * this.rnd();
    }
    const seed = this.rnd();
    const strength = l.strength ?? 1;
    if (l.block === 'beat') {
      this.onBeat?.(Math.min(1, strength), at, size);
      return;
    }
    if (l.block === 'light') return this.addLight(l, at, x, y, lift, life, size, strength, seed);
    if (l.block === 'flame') {
      this.flames?.piece(x, at.h, y, lift, vx, vy, vz, life, size, {
        upAcc: (Math.max(vz, 0.3) * 0.9) / life,
        end: l.grow ?? 0.4,
        sway: 0.06,
      });
      return;
    }
    const axis = new THREE.Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize();
    const face = l.face ?? (l.block === 'mark' ? 'ground' : 'free');
    // (a mark lies on the ground where it falls, turned to its slope: on a slope a flat disc cut into it)
    let z = at.h + lift;
    let tilt: THREE.Quaternion | null = null;
    const g = this.groundAt;
    if (l.block === 'mark' && g) {
      const e = 0.5;
      z = g(x, y) + lift;
      const n = new THREE.Vector3(-(g(x + e, y) - g(x - e, y)) / (2 * e), 1, -(g(x, y + e) - g(x, y - e)) / (2 * e)).normalize();
      if (n.y < 0.9999) tilt = new THREE.Quaternion().setFromUnitVectors(this.Y, n);
    }
    this.pieces.push({
      block: l.block,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      gravity: (l.gravity ?? 0) * k,
      drag: l.drag ?? 0,
      age: 0,
      life,
      size,
      grow: l.grow ?? 1,
      seed,
      pal,
      strength,
      shape: l.shape ?? (l.block === 'arc' ? Math.PI : l.block === 'ring' ? 0.25 : l.block === 'spark' ? 0.06 : 0),
      face,
      tilt,
      turn: l.block === 'shard' || l.block === 'puff' ? seed * Math.PI * 2 : 0,
      spin: this.span(l.spin) * (l.block === 'shard' && this.rnd() < 0.5 ? -1 : 1),
      axis,
      yaw: at.facing,
    });
  }

  private addLight(l: VfxLayer, at: VfxAt, x: number, y: number, lift: number, life: number, size: number, strength: number, seed: number) {
    // (the slot nearest its end)
    const pool = this.lightPool();
    let best = pool[0]!;
    for (const s of pool) if (s.age / s.life > best.age / best.life) best = s;
    best.age = 0;
    best.life = life;
    best.strength = strength;
    best.seed = seed;
    best.key = -1;
    const [core, body] = VFX_PALETTES[l.palette];
    best.light.color.set(core).lerp(new THREE.Color(body), 0.5);
    best.light.distance = size;
    best.light.position.set(x, at.h + lift, y);
  }

  /**
   * A light held on something that moves (a bolt in flight, R5.11b's converter): called each frame it shines, `key`
   * naming it, so it keeps one slot of the pool and follows; let go, it fades out in a tenth of a second.
   */
  hold(key: number, x: number, h: number, y: number, color: THREE.Color, strength: number, reach: number) {
    const pool = this.lightPool();
    let slot = pool.find((s) => s.key === key && s.age < s.life);
    if (!slot) {
      slot = pool[0]!;
      for (const s of pool) if (s.age / s.life > slot.age / slot.life) slot = s;
      slot.key = key;
      slot.seed = (key % 97) / 97;
    }
    slot.age = 0;
    slot.life = 0.1;
    slot.strength = strength;
    slot.light.color.copy(color);
    slot.light.distance = reach;
    slot.light.position.set(x, h, y);
  }

  /** Lays a piece into its block's draw. */
  private lay(p: Piece) {
    const u = p.age / p.life;
    const size = p.size * (1 + (p.grow - 1) * u);
    const q = this.q;
    const s = this.s;
    let z = p.z;
    // (a fighter's facing f points along (cos f, sin f) on the map, which is the scene's (cos f, 0, sin f); a turn
    // about up by −f carries the shapes' own +x there)
    this.q2.setFromAxisAngle(this.Y, -p.yaw);
    switch (p.block) {
      case 'glow':
      case 'spark':
        q.copy(ZERO_Q);
        s.setScalar(size);
        break;
      case 'puff':
        q.setFromAxisAngle(p.axis, p.turn);
        s.setScalar(size);
        break;
      case 'shard':
        q.setFromAxisAngle(p.axis, p.turn);
        s.setScalar(size);
        break;
      case 'mark':
        q.setFromAxisAngle(this.Y, p.seed * Math.PI * 2);
        if (p.tilt) q.premultiply(p.tilt);
        s.setScalar(size);
        z += 0.02;
        break;
      case 'ring': {
        const tall = size * p.shape;
        s.set(size, tall, size);
        if (p.face === 'upright') {
          // (its axis along the way it faces, tipped up by TIP: a hoop standing across the way, turning about its
          // axis. Standing straight, one facing across the screen was edge-on to the camera nearly overhead, a line)
          q.setFromAxisAngle(this.Y, p.turn);
          q.premultiply(this.tmp.setFromAxisAngle(this.Z, Math.PI / 2 - TIP));
          q.premultiply(this.q2);
        } else {
          // (standing on the ground round its heart, its foot a little under it)
          q.setFromAxisAngle(this.Y, p.turn);
          z += tall * 0.3;
        }
        break;
      }
      case 'arc':
        s.setScalar(size);
        if (p.face === 'upright') {
          // (in the upright plane through the way it faces, a vertical cut, tipped over by TIP so the camera sees it)
          q.setFromAxisAngle(this.X, Math.PI / 2 - TIP + p.turn);
          q.premultiply(this.q2);
        } else {
          q.setFromAxisAngle(this.Y, p.turn);
          q.premultiply(this.q2);
        }
        break;
    }
    // (an upright piece stands as it is: the figures' lean back to the eye is gone, R5.10.34, and the camera at 45°
    // sees height as it is)
    this.p.set(p.x, z, p.y);
    this.m.compose(this.p, q, s);
    this.draws[p.block].add(this.m, u, p.seed, p.pal, p.strength, p.shape, p.vx, p.vz, p.vy);
  }

  private readonly tmp = new THREE.Quaternion();

  /** Clears every piece and light (the lab's replay). */
  clear() {
    this.pieces.length = 0;
    this.emitters.length = 0;
    for (const l of this.lights) {
      l.age = l.life;
      l.light.intensity = 0;
    }
  }

  dispose() {
    for (const b of DRAWN_BLOCKS) this.draws[b].dispose();
    this.group.clear();
  }
}
