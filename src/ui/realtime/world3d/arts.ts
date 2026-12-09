// R5.11, the arts' looks into 3D, one at a time (Jan, at the talk: Kindling Ring first, in the fire's style, each
// rebuilt in the scene and judged before the next). An art's look here reads the rules as its 2D look did (the cast's
// windup, the release, its bodies in flight at their true heights, where each pops, whom it hits) and throws the
// fire's low-poly chunks, sparks, smoke and glows (flames.ts) instead of drawing in the 2D layer. What an art has here
// its 2D look no longer draws (scene.ts IN_3D).
import type { RtEvent, RtFight } from '../../../core/realtime/fight.ts';
import type { Flames3d } from './flames.ts';

/** The arts drawn here, in 3D; the rest stay in the 2D layer for now. (Kindling Ring's chunk version is off, 2026-12-09,
 *  Jan: back to its own look with the runes, "Not the 3d one btw ... those ones just looked like crosses"; it comes
 *  to 3D through R5.11b's converter, keeping its design. The code stays, unused, until that lands.) */
export const IN_3D: ReadonlySet<string> = new Set<string>();

/**
 * Kindling Ring's numbers, in metres and seconds. The gather: chunks rush in from a ring round the caster to a ball
 * at its hand, more as the windup fills. The release: a flash, sparks flung out, a ring of fire rolling out low. Each
 * rune: a comet of chunks at its true height. Each strike: a column of fire roaring up, sparks, a flash, smoke after.
 * A foe it hits: flames licking up its body while it burns.
 */
const KINDLE = {
  gather: {
    from: [0.9, 1.7],
    rate: [500, 1000],
    arrive: 0.26,
    size: [0.16, 0.26],
    hand: 0.45,
    chest: 1.3,
  },
  ball: { rate: 140, size: [0.18, 0.42], life: 0.16, glow: [0.8, 2.6] },
  release: { sparks: 60, ring: 40, ringSpeed: 7, flash: 3.6, flashLife: 0.3 },
  rune: { rate: 160, life: [0.2, 0.34], size: [0.2, 0.3], glow: 1.6 },
  column: {
    pieces: 120,
    up: [5, 10],
    life: [0.45, 0.85],
    size: [0.28, 0.48],
    sparks: 45,
    flash: 4.5,
    smoke: 7,
  },
  burn: { time: 2.2, rate: 26, size: [0.18, 0.3] },
} as const;

/** A glow that lasts a little while (a flash), fading out. */
interface Flash {
  x: number;
  h: number;
  y: number;
  lift: number;
  size: number;
  t: number;
  life: number;
}

/** A fighter burning from a hit, for how long more. */
interface Burn {
  fighter: number;
  left: number;
}

export class Arts3d {
  private readonly flashes: Flash[] = [];
  private readonly burns: Burn[] = [];
  /** The pieces each caster's gather and each rune owe, carried between frames. */
  private readonly owed = new Map<string, number>();

  /** A flash's real light on the ground, rock and figures round it (the world plays the VFX library's fire light):
   *  where, and how big (1: the release's). */
  onLight: ((x: number, h: number, y: number, size: number) => void) | null = null;

  constructor(private readonly fx: Flames3d) {}

  private span(r: readonly [number, number]) {
    return this.fx.span(r);
  }

  /** How many to throw this frame at `rate` a second, for `key` (fractions carried over). */
  private count(key: string, rate: number, dt: number) {
    const v = (this.owed.get(key) ?? 0) + rate * dt;
    const n = Math.floor(v);
    this.owed.set(key, v - n);
    return n;
  }

  /** What happened in the fight's last step. */
  event(e: RtEvent, fight: RtFight) {
    if (!IN_3D.has('kindling-ring')) return;
    if (e.kind === 'release' && e.art === 'kindling-ring')
      this.kindleRelease(fight, e.fighter, e.x, e.y);
    else if (e.kind === 'pop' && fight.bodies[e.body]?.art === 'kindling-ring')
      this.kindleColumn(e.x, e.y);
    else if (e.kind === 'hit' && e.art === 'kindling-ring') {
      const b = this.burns.find((x) => x.fighter === e.fighter);
      if (b) b.left = KINDLE.burn.time;
      else this.burns.push({ fighter: e.fighter, left: KINDLE.burn.time });
    }
  }

  /** Moves the arts' looks on by `dt` seconds, throwing what they throw this frame. */
  step(fight: RtFight, dt: number) {
    if (!IN_3D.has('kindling-ring')) return;
    const fx = this.fx;
    const K = KINDLE;
    // the gather: chunks rushing in to a ball at the hand, more and bigger as the windup fills
    for (const f of fight.fighters) {
      const c = f.cast;
      if (!f.alive || !c || c.art !== 'kindling-ring') continue;
      const k = Math.min(1, c.t / Math.max(0.01, c.windup));
      const hx = f.x + Math.cos(f.facing) * K.gather.hand;
      const hy = f.y + Math.sin(f.facing) * K.gather.hand;
      const chest = K.gather.chest;
      for (
        let i = this.count(
          `g${f.index}`,
          K.gather.rate[0] + (K.gather.rate[1] - K.gather.rate[0]) * k,
          dt,
        );
        i > 0;
        i--
      ) {
        const a = fx.rnd() * Math.PI * 2;
        const d = this.span(K.gather.from);
        const sx = f.x + Math.cos(a) * d;
        const sy = f.y + Math.sin(a) * d;
        const sl = chest + (fx.rnd() - 0.5) * 1.4;
        const t = K.gather.arrive;
        fx.piece(
          sx,
          f.z,
          sy,
          sl,
          (hx - sx) / t,
          (hy - sy) / t,
          (chest - sl) / t,
          t,
          this.span(K.gather.size),
          { end: 0.5 },
        );
      }
      for (let i = this.count(`b${f.index}`, K.ball.rate, dt); i > 0; i--) {
        const j = 0.08 + 0.12 * k;
        fx.piece(
          hx + (fx.rnd() - 0.5) * j,
          f.z,
          hy + (fx.rnd() - 0.5) * j,
          chest - 0.1 + (fx.rnd() - 0.5) * j,
          0,
          0,
          0.6,
          K.ball.life,
          K.ball.size[0] + (K.ball.size[1] - K.ball.size[0]) * k,
          { end: 0.6 },
        );
      }
      fx.light(
        hx,
        f.z,
        hy,
        chest,
        K.ball.glow[0] + (K.ball.glow[1] - K.ball.glow[0]) * k,
        0.6 + 0.4 * k,
      );
    }
    // each rune in flight: a comet of chunks at its true height, the trail left where it was
    for (let bi = 0; bi < fight.bodies.length; bi++) {
      const b = fight.bodies[bi]!;
      if (!b.active || b.art !== 'kindling-ring') continue;
      const ground = fx.heightAt(b.x, b.y);
      const lift = Math.max(0.2, b.z - ground);
      for (let i = this.count(`r${bi}`, K.rune.rate, dt); i > 0; i--)
        fx.piece(
          b.x + (fx.rnd() - 0.5) * 0.18,
          ground,
          b.y + (fx.rnd() - 0.5) * 0.18,
          lift - 0.12 + (fx.rnd() - 0.5) * 0.18,
          (fx.rnd() - 0.5) * 0.6,
          (fx.rnd() - 0.5) * 0.6,
          0.5,
          this.span(K.rune.life),
          this.span(K.rune.size),
          { end: 0.2 },
        );
      fx.light(b.x, ground, b.y, lift, K.rune.glow, 0.8);
    }
    // a foe burning: flames licking up its body
    for (let i = this.burns.length - 1; i >= 0; i--) {
      const br = this.burns[i]!;
      br.left -= dt;
      const f = fight.fighters[br.fighter];
      if (br.left <= 0 || !f) {
        this.burns.splice(i, 1);
        continue;
      }
      const k = Math.min(1, br.left / 0.6);
      for (let n = this.count(`u${br.fighter}`, K.burn.rate * k, dt); n > 0; n--) {
        const a = fx.rnd() * Math.PI * 2;
        const r = 0.2 + fx.rnd() * 0.2;
        fx.piece(
          f.x + Math.cos(a) * r,
          f.z,
          f.y + Math.sin(a) * r,
          0.2 + fx.rnd() * 1.2,
          0,
          0,
          1.4,
          0.4,
          this.span(K.burn.size),
          {
            upAcc: 2,
            end: 0.2,
            sway: 0.1,
          },
        );
      }
    }
    // the flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i]!;
      fl.t += dt;
      if (fl.t >= fl.life) {
        this.flashes.splice(i, 1);
        continue;
      }
      const u = fl.t / fl.life;
      fx.light(fl.x, fl.h, fl.y, fl.lift, fl.size * (0.7 + 0.5 * u), 1.6 * (1 - u) * (1 - u));
    }
    // (runes gone, carry no debt)
    for (const key of this.owed.keys())
      if (key[0] === 'r' && !fight.bodies[Number(key.slice(1))]?.active) this.owed.delete(key);
  }

  /** The release: a flash at the hand, sparks flung out, a ring of fire rolling out low over the ground. */
  private kindleRelease(fight: RtFight, fi: number, x: number, y: number) {
    const fx = this.fx;
    const K = KINDLE.release;
    const f = fight.fighters[fi];
    const h = f?.z ?? fx.heightAt(x, y);
    const chest = KINDLE.gather.chest;
    this.flashes.push({ x, h, y, lift: chest, size: K.flash, t: 0, life: K.flashLife });
    this.onLight?.(x, h, y, 1);
    for (let i = 0; i < K.sparks; i++) {
      const a = fx.rnd() * Math.PI * 2;
      const sp = 4 + fx.rnd() * 5;
      fx.spark(
        x,
        h,
        y,
        chest,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        1 + fx.rnd() * 3,
        0.4 + fx.rnd() * 0.5,
        0.12 + fx.rnd() * 0.1,
        {
          upAcc: -7,
          drag: 2.5,
        },
      );
    }
    for (let i = 0; i < K.ring; i++) {
      const a = (i / K.ring) * Math.PI * 2 + fx.rnd() * 0.2;
      fx.piece(
        x,
        h,
        y,
        0.15,
        Math.cos(a) * K.ringSpeed,
        Math.sin(a) * K.ringSpeed,
        0.8,
        0.32,
        0.3 + fx.rnd() * 0.15,
        {
          drag: 3,
          end: 0.3,
        },
      );
    }
  }

  /** A rune strikes: a column of fire roars up where it popped, sparks spray, a flash, then smoke. */
  private kindleColumn(x: number, y: number) {
    const fx = this.fx;
    const K = KINDLE.column;
    const h = fx.heightAt(x, y);
    this.flashes.push({ x, h, y, lift: 1.2, size: K.flash, t: 0, life: 0.35 });
    this.onLight?.(x, h, y, 1.25);
    for (let i = 0; i < K.pieces; i++) {
      const r = Math.sqrt(fx.rnd()) * 0.4;
      const a = fx.rnd() * Math.PI * 2;
      fx.piece(
        x + Math.cos(a) * r,
        h,
        y + Math.sin(a) * r,
        fx.rnd() * 0.4,
        Math.cos(a) * 0.6,
        Math.sin(a) * 0.6,
        this.span(K.up),
        this.span(K.life),
        this.span(K.size),
        {
          upAcc: -6,
          end: 0.25,
          sway: 0.15,
        },
      );
    }
    for (let i = 0; i < K.sparks; i++) {
      const a = fx.rnd() * Math.PI * 2;
      const sp = 1.5 + fx.rnd() * 3;
      fx.spark(
        x,
        h,
        y,
        0.5,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        4 + fx.rnd() * 6,
        0.6 + fx.rnd() * 0.8,
        0.12 + fx.rnd() * 0.1,
        {
          upAcc: -5,
          drag: 1.2,
        },
      );
    }
    for (let i = 0; i < K.smoke; i++)
      fx.puff(
        x + (fx.rnd() - 0.5) * 0.8,
        h,
        y + (fx.rnd() - 0.5) * 0.8,
        2 + fx.rnd() * 1.5,
        0.3,
        (fx.rnd() - 0.5) * 0.3,
        1.2 + fx.rnd() * 0.6,
        2.2 + fx.rnd(),
        0.5 + fx.rnd() * 0.3,
      );
  }
}
