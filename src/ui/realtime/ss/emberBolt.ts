// Ember Bolt, its recipe look (jlaxionships docs/atlas/fam_style_ember.js, with Jan's saved sliders: Overall size 1.15,
// Impact size 1.35), brought over line for line as R1 brought Ice Shard (plan.md, RA1's follow-up).
//   - the gather: a small red circle opens beside the hand, upright (a narrow oval from above); a spark lights at its
//     centre, motes curl in, a few at first and more at the end, and the spark swells to a churning ball; over the
//     windup's last stretch (the Studio's hold) the ball pulls back a hair, the circle brightens, tongues lick off it;
//   - the release: the circle flares, a small upright puff rolls off behind, embers spat back;
//   - in flight: a white heart with a bright leading edge, four tongues streaming back, six licks peeling off its sides,
//     puffs left behind that swell and cool and half turn to smoke, embers shed, light running down the tail;
//   - the hit: a white core for a blink, a star leaning the way it flew in two stages, fire spilling along the struck
//     side and turning to smoke, sparks thrown on past, then small flames licking for the burn.
// What the rules decide (where the bolt is, what it hit, when it ran out) comes from src/core/realtime; a bolt that
// runs out plays its hit in the air, as the Studio's do. The Studio's steering is the rules' aim help now.
import { RT_ARTS, RT_BODY, type RtPayload } from '../../../content/realtime.ts';
import type { RtEvent } from '../../../core/realtime/fight.ts';
import { Color, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, type PathPt } from './motion.ts';
import { Look, air, type LookWorld, type Target } from './look.ts';

const ID = 'ember-bolt';
/** The fire ramp, hottest first (pf/fireball's palette, smoothed): white, pale, yellow, orange, red, deep red. */
const HOT = [
  new Color(255, 255, 255),
  new Color(255, 243, 166),
  new Color(255, 194, 61),
  new Color(255, 138, 42),
  new Color(242, 86, 29),
  new Color(201, 40, 31),
  new Color(138, 31, 23),
] as const;
const SMOKE = new Color(86, 78, 92);
/** A colour along the ramp: u 0 is the hottest, 1 the coolest. */
function heat(u: number): Color {
  const x = clamp(u) * (HOT.length - 1);
  const i = Math.min(HOT.length - 2, Math.floor(x));
  const k = x - i;
  const a = HOT[i]!;
  const b = HOT[i + 1]!;
  return new Color(
    Math.round(a.r + (b.r - a.r) * k),
    Math.round(a.g + (b.g - a.g) * k),
    Math.round(a.b + (b.b - a.b) * k),
  );
}
/** A smooth wobble in −1..1 that never repeats in step: two sines of unrelated rates. */
const wob = (t: number, rate: number, seed: number) =>
  0.6 * Math.sin(t * rate + seed * 12.9) + 0.4 * Math.sin(t * rate * 1.73 + seed * 4.1);
const RING_R = 12;
const ASP = 0.3;
/** The Studio's cast-circle brightness (JlaxCircleFx.circleAlpha). */
const CIRCLE_A = 0.4;
/** The Studio's hold (0.08 s) is the windup's last share here: the ball pulls back and licks. */
const HOLD = 0.2;
/** The comet body: tongues rooted in the head [length, half-width, offset across], the longest behind. */
const BODY: readonly [number, number, number][] = [
  [30, 4.2, 0],
  [23, 4.4, -1.6],
  [22, 4.4, 1.6],
  [15, 4.6, 0],
];
/** The corona: thin licks peeling back off the head [angle on the head (0 the nose), length, half-width]. */
const CORONA: readonly [number, number, number][] = [
  [-75, 6, 1.1],
  [-103, 8, 1.2],
  [-132, 7, 1.1],
  [75, 6, 1.1],
  [103, 8, 1.2],
  [132, 7, 1.1],
];

interface Mote {
  a0: number;
  r0: number;
  age: number;
  life: number;
  spin: number;
}
interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  s: number;
  smoke: boolean;
  f: number;
}
interface Fx {
  kind: 'flare' | 'fizzle' | 'core' | 'star' | 'burn';
  x: number;
  y: number;
  tgt?: Target;
  ox?: number;
  oy?: number;
  f: number;
  t: number;
  life: number;
  K: number;
  seed?: number;
}
interface Bolt {
  slot: number;
  t: number;
  pos: Vec;
  head: number;
  age: number;
  hist: PathPt[];
  done: boolean;
  puffAcc: number;
  seed: number;
}

export class EmberBoltLook extends Look {
  private motes: Mote[] = [];
  private puffs: Puff[] = [];
  private fx: Fx[] = [];
  private bolts: Bolt[] = [];
  private moteAcc = 0;
  private clock = 0;
  private wasGathering = false;

  constructor(w: LookWorld, fi: number) {
    super(w, ID, fi);
  }

  size() {
    return (
      this.knob('size', 1, 0.5, 2.5, { label: 'Fireball size', unit: '×', step: 0.05 }) *
      this.big('size')
    );
  }
  tail() {
    return this.knob('tail', 1, 0.3, 2.5, { label: 'Tail length', unit: '×', step: 0.05 });
  }
  splash() {
    return (
      this.knob('splash', 1, 0.4, 2.5, { label: 'Hit size', unit: '×', step: 0.05 }) *
      this.big('hit')
    );
  }
  burnTime() {
    const burn = (RT_ARTS[ID].forms[0]!.parts[0] as RtPayload).burn!.seconds;
    return (
      this.knob('burn', burn, 0.5, 6, { label: 'Burn lasts', unit: 's', step: 0.1 }) *
      this.big('linger')
    );
  }
  /** The hand: in front toward the aim, where the rules loose the bolt from. */
  src() {
    const l = this.loc();
    const f = this.facing();
    const d = (RT_BODY.radius + 0.6) * U;
    return { x: l.x + fcos(f) * d, y: l.y + fsin(f) * d, f };
  }
  /** The gather's charge, 0 to 1 over the windup; −1 when not gathering. */
  charge() {
    const c = this.fighter.cast;
    if (!c || c.art !== ID || c.basic !== undefined || !this.fighter.alive) return -1;
    return clamp(c.t / Math.max(0.01, c.windup));
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'release' && e.art === ID && e.fighter === this.fi) {
      // only the full bolt: a spark of the string is the rules' small body, drawn as a small ball (see draw)
      this.onRelease(e.body, (e.angle * 180) / Math.PI);
    } else if (e.kind === 'hit' && e.art === ID && e.by === this.fi) {
      const at = { x: e.x * U, y: e.y * U };
      let best: Bolt | null = null;
      let bd = Infinity;
      for (const b of this.bolts) {
        if (b.done) continue;
        const d = Math.hypot(b.pos.x - at.x, b.pos.y - at.y);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      const f = best ? best.head : (e.angle * 180) / Math.PI;
      const S = best ? this.boltSize(best) : this.size();
      if (best) best.done = true;
      this.hitFx(this.w.target(e.fighter), at, f, S);
    }
  }

  /** A bolt's size: the full bolt's, or a spark of the string's by the size of its body. */
  private boltSize(b: Bolt) {
    const body = this.w.fight.bodies[b.slot];
    return body && body.basic ? this.size() * 0.45 : this.size();
  }

  private onRelease(slot: number, f: number) {
    const o = this.src();
    const body = this.w.fight.bodies[slot];
    const light = !!body?.basic;
    this.bolts.push({
      slot,
      t: 0,
      pos: { x: o.x, y: o.y },
      head: f,
      age: 0,
      hist: [],
      done: false,
      puffAcc: 0,
      seed: this.clock,
    });
    // a spark of the string gets the release too, smaller (the circle it leaves from is the scene's)
    const K = light ? 0.5 : 1;
    if (!light) this.fx.push({ kind: 'flare', x: o.x, y: o.y, f, t: 0, life: 0.3, K: 1 });
    const P = this.w.particles;
    const L = this.big('launch') * K;
    // the push: a small puff rolling off behind (the Studio's one ring), and embers spat back
    for (let n = 0; n < Math.round(5 * L); n++) {
      const a = f + 180 + (this.R() - 0.5) * 70;
      const s = 40 + this.R() * 90;
      P.addHitParticle(
        o,
        { x: fcos(a) * s, y: fsin(a) * s },
        3 + this.R() * 3,
        1,
        0.2 + this.R() * 0.2,
        HOT[3],
      );
    }
  }

  /** The hit's look (also where a bolt that missed runs out: tgt an air point, and then nothing is left burning). */
  hitFx(tgt: Target, at: Vec, f: number, S: number) {
    const K = this.splash() * S;
    const tl = tgt.getLocation();
    const ox = at.x - tl.x;
    const oy = at.y - tl.y;
    this.fx.push({ kind: 'core', x: 0, y: 0, tgt, ox, oy, f, t: 0, life: 0.06, K });
    this.fx.push({
      kind: 'star',
      x: 0,
      y: 0,
      tgt,
      ox,
      oy,
      f,
      t: 0,
      life: 0.11,
      K,
      seed: this.clock,
    });
    if (!tgt.air && S >= this.size() * 0.9)
      this.fx.push({
        kind: 'burn',
        x: 0,
        y: 0,
        tgt,
        ox,
        oy,
        f,
        t: 0,
        life: this.burnTime(),
        K,
        seed: this.clock + 5,
      });
    for (let i = 0; i < 9; i++) {
      // fire spilling along the struck side and back off it
      const side = this.R() < 0.5 ? -1 : 1;
      const a = f + 180 + side * (35 + this.R() * 75);
      const s = (40 + this.R() * 80) * K;
      this.puffs.push({
        x: at.x,
        y: at.y,
        vx: fcos(a) * s,
        vy: fsin(a) * s,
        age: -this.R() * 0.05,
        life: 0.28 + this.R() * 0.32,
        s: (2 + this.R() * 2.2) * K,
        smoke: this.R() < 0.6,
        f: this.R(),
      });
    }
    for (let i = 0; i < 6; i++) {
      // sparks thrown on past the hit
      const a = f + (this.R() - 0.5) * 80;
      const s = 160 + this.R() * 260;
      this.w.particles.addHitParticle(
        at,
        { x: fcos(a) * s, y: fsin(a) * s },
        2 + this.R() * 2.5,
        1,
        0.18 + this.R() * 0.22,
        this.R() < 0.5 ? HOT[1] : HOT[3],
      );
    }
  }

  step(amount: number) {
    this.clock += amount;
    const P = this.w.particles;
    const q = this.charge();
    if (q >= 0) {
      if (!this.wasGathering) {
        this.motes = [];
        this.moteAcc = 0;
      }
      // motes curl in: a few at first, more at the end
      this.moteAcc += (6 + 46 * Math.pow(q, 2.4)) * amount;
      while (this.moteAcc >= 1) {
        this.moteAcc -= 1;
        this.motes.push({
          a0: this.R() * 360,
          r0: 20 + this.R() * 20,
          age: 0,
          life: 0.2 + this.R() * 0.12,
          spin: (this.R() < 0.5 ? -1 : 1) * (110 + this.R() * 90),
        });
      }
    }
    this.wasGathering = q >= 0;
    for (const m of this.motes) m.age += amount;
    this.motes = this.motes.filter((m) => m.life > m.age);
    // the tail's puffs: left where they were thrown off, swelling and cooling; some die into smoke
    for (const p of this.puffs) {
      p.age += amount;
      p.x += p.vx * amount;
      p.y += p.vy * amount;
      p.vx *= 1 - 3 * amount;
      p.vy *= 1 - 3 * amount;
      if (p.age >= p.life && p.smoke)
        P.addSmokeParticle(
          { x: p.x, y: p.y },
          { x: p.vx * 0.5, y: p.vy * 0.5 },
          p.s * 5,
          0.35,
          0.3 + this.R() * 0.2,
          SMOKE,
          () => this.R(),
        );
    }
    this.puffs = this.puffs.filter((p) => p.life > p.age);
    for (const m of this.fx) m.t += amount;
    this.fx = this.fx.filter((m) => m.life > m.t);
    // the bolts follow the rules' body; one that ends without a hit plays its hit in the air
    const fight = this.w.fight;
    for (const b of this.bolts) {
      if (b.done) continue;
      const r = fight.bodies[b.slot];
      const mine = r && r.active && r.owner === this.fi && r.art === ID && r.t >= b.t;
      if (!mine) {
        b.done = true;
        this.fx.push({ kind: 'fizzle', x: b.pos.x, y: b.pos.y, f: b.head, t: 0, life: 0.35, K: 1 });
        this.hitFx(air(b.pos.x, b.pos.y, b.head), b.pos, b.head, this.boltSize(b));
        continue;
      }
      const S = this.boltSize(b);
      const moved = Math.hypot(r.x * U - b.pos.x, r.y * U - b.pos.y);
      b.t = r.t;
      b.age += amount;
      b.pos = { x: r.x * U, y: r.y * U };
      b.head = (Math.atan2(r.vy, r.vx) * 180) / Math.PI;
      b.hist.unshift({ x: b.pos.x, y: b.pos.y });
      if (b.hist.length > 30) b.hist.pop();
      // puffs thrown off by distance, so a faster bolt does not thin its tail; carried forward at 0.45 to 0.7 of
      // its speed, so the head outruns them slowly and they overlap into one torn tail
      const top = Math.hypot(r.vx, r.vy) * U * this.fighter.tempo;
      b.puffAcc += moved;
      while (b.puffAcc >= 4) {
        b.puffAcc -= 4;
        const back = b.head + (this.R() - 0.5) * 16;
        const s = top * (0.45 + this.R() * 0.25);
        this.puffs.push({
          x:
            b.pos.x -
            fcos(b.head) * (2 + this.R() * 6) * S +
            fcos(b.head + 90) * (this.R() - 0.5) * 6 * S,
          y:
            b.pos.y -
            fsin(b.head) * (2 + this.R() * 6) * S +
            fsin(b.head + 90) * (this.R() - 0.5) * 6 * S,
          vx: fcos(back) * s,
          vy: fsin(back) * s,
          age: 0,
          life: (0.14 + this.R() * 0.18) * this.tail(),
          s: (1.5 + this.R() * 1.5) * S,
          smoke: this.R() < 0.5,
          f: this.R(),
        });
      }
      if (this.R() < 26 * amount) {
        // embers the head outruns
        const a = b.head + 180 + (this.R() - 0.5) * 90;
        const s = 30 + this.R() * 90;
        P.addHitParticle(
          b.pos,
          { x: fcos(a) * s, y: fsin(a) * s },
          2 + this.R() * 3,
          1,
          0.25 + this.R() * 0.3,
          this.R() < 0.5 ? HOT[2] : HOT[4],
        );
      }
    }
    this.bolts = this.bolts.filter((b) => !b.done);
  }

  busy() {
    return (
      this.charge() >= 0 || this.bolts.length > 0 || this.fx.length > 0 || this.puffs.length > 0
    );
  }

  /** The fireball: tongues streaming back, licks peeling off its sides, a churning head with a bright leading edge. */
  private drawBall(
    x: number,
    y: number,
    f: number,
    S: number,
    a: number,
    stream: number,
    clock: number,
    seed: number,
  ) {
    const c = fcos(f);
    const s = fsin(f);
    const nx = -s;
    const ny = c;
    const R0 = 5 * S;
    if (stream > 0.01) {
      BODY.forEach(([len, w, dy], i) => {
        const L =
          len *
          S *
          this.tail() *
          stream *
          (0.82 + 0.25 * wob(clock, 9, seed + i)) *
          (1 + 0.3 * Math.max(0, wob(clock, 5.3, seed + i + 3)));
        const sway = wob(clock, 6.5, seed + i + 7) * 1.5 * S + dy * S * 0.5;
        const cx = x - c * L * 0.5 + nx * sway;
        const cy = y - s * L * 0.5 + ny * sway;
        M.blob(cx, cy, L * 1.25, w * 2.6 * S, f, HOT[4], a * 0.5);
        M.blob(
          x - c * L * 0.32 + nx * sway * 0.6,
          y - s * L * 0.32 + ny * sway * 0.6,
          L * 0.75,
          w * 1.5 * S,
          f,
          HOT[2],
          a * 0.55,
        );
      });
      CORONA.forEach(([ang, len, w], i) => {
        const L = len * S * stream * (0.7 + 0.4 * (0.5 + 0.5 * wob(clock, 13, seed + i + 20)));
        const rx = x + fcos(f + ang) * R0 * 0.85;
        const ry = y + fsin(f + ang) * R0 * 0.85;
        const dx = fcos(f + ang) * 0.55 - c;
        const dy2 = fsin(f + ang) * 0.55 - s;
        const dir = (Math.atan2(dy2, dx) * 180) / Math.PI;
        M.blob(
          rx + fcos(dir) * L * 0.5,
          ry + fsin(dir) * L * 0.5,
          L * 1.4,
          w * 2.4 * S,
          dir,
          HOT[3],
          a * 0.6,
        );
      });
    }
    const churn = 1 + 0.08 * wob(clock, 21, seed + 40);
    const back = 1 + 0.35 * stream;
    M.blob(
      x - c * R0 * 0.3 * stream,
      y - s * R0 * 0.3 * stream,
      R0 * 4.4 * back,
      R0 * 4.0,
      f,
      HOT[4],
      a * 0.5,
    ); // the halo
    M.blob(
      x - c * R0 * 0.2 * stream,
      y - s * R0 * 0.2 * stream,
      R0 * 2.7 * back * churn,
      (R0 * 2.5) / churn,
      f,
      HOT[2],
      a * 0.9,
    );
    M.blob(x + c * R0 * 0.15, y + s * R0 * 0.15, R0 * 1.5, R0 * 1.5, 0, HOT[1], a);
    M.blob(x + c * R0 * 0.25, y + s * R0 * 0.25, R0 * 0.9, R0 * 0.9, 0, Color.WHITE, a); // the white heart
    if (stream > 0.01)
      M.blob(
        x + c * R0 * 0.95,
        y + s * R0 * 0.95,
        R0 * 0.7,
        R0 * 2.1,
        f,
        HOT[1],
        a * 0.75 * stream,
      ); // the edge that cuts the air
  }

  draw(a: number, below: boolean) {
    if (below) return;
    const o = this.src();
    const S = this.size();
    const q = this.charge();
    for (const p of this.puffs) {
      // drawn first: the tail and the splash sit behind the fire
      if (p.age < 0) continue;
      const u = p.age / p.life;
      const r = p.s * (1 + 1.3 * u) * 3.2;
      M.blob(p.x, p.y, r * 1.5, r * 1.5, 0, heat(0.45 + 0.5 * u + 0.1 * p.f), a * (1 - u) * 0.6);
      M.blob(p.x, p.y, r * 0.8, r * 0.8, 0, heat(0.2 + 0.6 * u), a * (1 - u) * (1 - u) * 0.8);
    }
    if (q >= 0) {
      const f = o.f;
      const h = clamp((q - (1 - HOLD)) / HOLD);
      const open = M.out(q / 0.45);
      const bright = 0.35 + 0.45 * M.ramp(q) + 0.2 * h;
      const G = this.big('gather');
      // the circle: upright, so a narrow oval from above; a second ring inside it turning the other way
      M.ring(
        o.x,
        o.y,
        f,
        RING_R * S * G * (0.25 + 0.75 * open) * (1 + 0.06 * h),
        ASP,
        2.2 * S,
        HOT[5],
        a * bright * CIRCLE_A,
      );
      M.ring(
        o.x,
        o.y,
        f,
        RING_R * S * G * 0.55 * open,
        ASP,
        1.2 * S,
        HOT[4],
        a * CIRCLE_A * bright * 0.7 * clamp((q - 0.2) / 0.3),
      );
      for (const m of this.motes) {
        const u = m.age / m.life;
        const k = u * u;
        const r = m.r0 * S * G * (1 - k);
        const ang = m.a0 + m.spin * u;
        M.blob(
          o.x + fcos(ang) * r,
          o.y + fsin(ang) * r * 0.7,
          (5 + 8 * k) * S,
          2.2 * S,
          ang + 180 - Math.sign(m.spin) * 60,
          u > 0.6 ? HOT[2] : HOT[4],
          a * Math.min(1, u * 3) * 0.85,
        );
      }
      // the spark, then the ball it swells into; at the end it pulls back a hair and its tongues begin to lick
      const kindle = M.out(q / 0.3);
      const grow = M.ramp((q - 0.25) / 0.75, 1.6);
      const back = 3 * S * M.inout(h);
      const sc = S * (0.12 + 0.2 * kindle + 0.68 * grow);
      const breathe = 1 + 0.07 * Math.sin(this.clock * (18 + 20 * q)) * q;
      this.drawBall(
        o.x - fcos(f) * back,
        o.y - fsin(f) * back,
        f,
        sc * breathe,
        a * (0.35 + 0.65 * kindle),
        0.25 * grow + 0.2 * h,
        this.clock,
        1,
      );
    }
    for (const b of this.bolts) {
      if (b.done) continue;
      const BS = this.boltSize(b);
      const bob = wob(this.clock, 16, b.seed) * 0.7 * BS;
      const stream = clamp(0.45 + b.age / 0.12);
      const x = b.pos.x + fcos(b.head + 90) * bob;
      const y = b.pos.y + fsin(b.head + 90) * bob;
      // light running down the tail
      const pts = M.along(b.hist, 46 * BS * this.tail());
      for (let i = 0; i < pts.length - 1; i++) {
        const t = pts[i]!.u;
        M.blob(
          pts[i]!.x,
          pts[i]!.y,
          16 * BS * (1 - t) + 4,
          9 * BS * (1 - t) + 3,
          b.head,
          HOT[4],
          a * (1 - t) * 0.22,
        );
      }
      this.drawBall(x, y, b.head, BS, a, stream, this.clock, b.seed);
    }
    for (const m of this.fx) {
      const u = m.t / m.life;
      let x = m.x;
      let y = m.y;
      if (m.tgt) {
        const tl = m.tgt.getLocation();
        x = tl.x + m.ox!;
        y = tl.y + m.oy!;
      }
      if (m.kind === 'flare') {
        // the circle left behind: it flares at the release, opens a little and fades
        const e = M.out(u);
        M.ring(
          x,
          y,
          m.f,
          RING_R * S * (1 + 0.5 * e),
          ASP,
          2.2 * S * (1 - 0.6 * e),
          u < 0.25 ? HOT[2] : HOT[5],
          a * (1 - u) * (1 - u),
        );
        M.blob(x, y, 14 * S * (1 - u), 26 * S * (1 - 0.4 * u), m.f, HOT[3], a * 0.5 * (1 - u));
      } else if (m.kind === 'fizzle') {
        M.blob(x, y, 20 * S * (1 + u), 12 * S * (1 + u), m.f, HOT[5], a * 0.5 * (1 - u));
      } else if (m.kind === 'core') {
        M.blob(x, y, 30 * m.K, 30 * m.K, 0, Color.WHITE, a);
        M.blob(x, y, 54 * m.K, 54 * m.K, 0, HOT[2], a * 0.7);
      } else if (m.kind === 'star') {
        // sf/impact: stage one fat and white-hearted; stage two 25% longer, 45% thinner and a step cooler
        const two = m.t > 0.05;
        const len = two ? 1.25 : 1;
        const wid = two ? 0.55 : 1;
        const fade = two ? 1 - (m.t - 0.05) / 0.06 : 1;
        for (let i = 0; i < 7; i++) {
          const off = (i - 3) * 38 + (M.hash(i, m.seed!) - 0.5) * 22;
          const lean = Math.pow(Math.max(0, fcos(off * 0.75)), 3); // lopsided: longest the way it flew
          const L = (9 + 22 * lean) * (0.75 + 0.5 * M.hash(i, m.seed! + 1)) * len * m.K;
          const ang = m.f + off;
          M.blob(
            x + fcos(ang) * L * 0.5,
            y + fsin(ang) * L * 0.5,
            L * 1.5,
            5.5 * wid * m.K,
            ang,
            two ? HOT[2] : HOT[1],
            a * fade * 0.9,
          );
          if (!two)
            M.blob(
              x + fcos(ang) * L * 0.3,
              y + fsin(ang) * L * 0.3,
              L * 0.8,
              2.6 * m.K,
              ang,
              Color.WHITE,
              a,
            );
        }
      } else if (m.kind === 'burn') {
        // small flames licking on the struck side, dying down, and a glow under them
        const fade = 1 - Math.pow(u, 1.6);
        const rise = clamp(m.t / 0.25);
        M.blob(x, y, 30 * m.K, 30 * m.K, 0, HOT[5], a * 0.4 * fade);
        for (let i = 0; i < 4; i++) {
          const ang = M.hash(i, m.seed!) * 360;
          const d = (2 + M.hash(i, m.seed! + 1) * 7) * m.K;
          const lick = Math.abs(Math.sin(this.clock * (6 + i * 1.7) + i * 2));
          const dir = m.f + 180 + Math.sin(this.clock * 3.1 + i) * 25;
          const L = (6 + 7 * lick) * m.K * (1 - 0.4 * u);
          const bx = x + fcos(ang) * d;
          const by = y + fsin(ang) * d;
          M.blob(
            bx + fcos(dir) * L * 0.4,
            by + fsin(dir) * L * 0.4,
            L * 1.5,
            4.5 * m.K,
            dir,
            HOT[4],
            a * fade * rise * (0.4 + 0.4 * lick),
          );
          M.blob(
            bx + fcos(dir) * L * 0.2,
            by + fsin(dir) * L * 0.2,
            L * 0.8,
            2.4 * m.K,
            dir,
            HOT[2],
            a * fade * rise * (0.35 + 0.45 * lick),
          );
        }
      }
    }
  }
}
