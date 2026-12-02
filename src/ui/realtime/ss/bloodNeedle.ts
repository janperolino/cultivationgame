// Blood Drop Needle, its Studio look (jlaxionships docs/atlas/fam_style_dem_blood_needle.js, round 5 of 11-14, with
// Jan's saved values: orb 7.6, eddy 24, wobble 2.1, hit star 1.15 lasting 0.3 s), brought over line for line as Ember
// Bolt was (plan.md, RA1's follow-up).
//   - the gather: blood drawn out of the palm in a tight upright eddy, a stream from the palm into a sphere of blood
//     hanging ahead of the hand (the Effect Shelf's water orb, made red: a see-through body, a lit rim, a current
//     turning inside, clots drifting, a shine, seven motes on tilted orbits, its belly sagging into a drip); small orbs
//     of blood drift in and drain into it; over the windup's last share (the Studio's hold) it trembles;
//   - the release: the kit's muzzle in blood (its puff ring left out: no rings on a needle, Jan's standing rule), the
//     stream whipping back into the palm, a flat flash as the orb tears free, blood thrown back off the palm;
//   - in flight: the orb's liquid build stretched by its speed and pinched to a point, a tail of beads wagging behind,
//     streaks of blood left in the air beside it, drops torn off its back that shrink and cool;
//   - the hit: the star leaning the way it flew (its four longest spikes fly on as crescents), the orb's skin thrown
//     open in lobes, blood spurting back out of the hole, and a wound that keeps dripping.
// What the rules decide (where the needle is, what it hit, when it ran out) comes from src/core/realtime; a needle that
// runs out plays its hit in the air, as the Studio's do.
import { RT_BODY } from '../../../content/realtime.ts';
import type { RtEvent } from '../../../core/realtime/fight.ts';
import { Color, SpriteAPI, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, type PathPt, type Pt } from './motion.ts';
import { Look, air, type LookWorld, type Target } from './look.ts';
import { Kit, PAL } from './fxkit.ts';

const ID = 'blood-drop-needle';
const TAU = Math.PI * 2;
const WHITE = Color.WHITE;
const CRIMSON = new Color(210, 25, 40);
const HOT = new Color(255, 120, 110);
const PINK = new Color(255, 150, 140);
const DEEP = new Color(130, 10, 25);
const DARK = new Color(55, 0, 8);
const MID = new Color(170, 18, 32);
/** An upright eddy, seen from above. */
const SQUASH = 0.34;
/** The light falls from the upper left of the screen, as the water orb's. */
const LIGHT = 135;
/** The Studio's hold (0.15 s of a 1.5 s forming) is the windup's last share here. */
const HOLD = 0.1;

const glow = new SpriteAPI('glow');
/** The dark body of blood (normal blend; it only reads over a figure or a glow), as fam_demonic_blood.js. */
function dark(x: number, y: number, w: number, h: number, f: number, col: Color, a: number) {
  if (a <= 0.003) return;
  glow.setNormalBlend();
  glow.setColor(col);
  glow.setSize(w, h);
  glow.setAngle(f);
  for (let left = a; left > 0.003; left -= 1) {
    glow.setAlphaMult(Math.min(1, left));
    glow.renderAtCenter(x, y);
  }
  glow.setAngle(0);
  glow.setAdditiveBlend();
}
/** A point held on a figure, in its own frame (it turns with the figure). */
const onShip = (s: Target, lx: number, ly: number) => {
  const l = s.getLocation();
  const f = s.getFacing();
  return { x: l.x + fcos(f) * lx - fsin(f) * ly, y: l.y + fsin(f) * lx + fcos(f) * ly };
};
const toShip = (s: Target, p: Vec) => {
  const l = s.getLocation();
  const f = s.getFacing();
  const dx = p.x - l.x;
  const dy = p.y - l.y;
  return { lx: fcos(f) * dx + fsin(f) * dy, ly: -fsin(f) * dx + fcos(f) * dy };
};

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  t: number;
  life: number;
  kind: 'drop' | 'torn';
}
interface Eddy {
  a0: number;
  r0: number;
  t: number;
  life: number;
  w: number;
}
interface Bead {
  a: number;
  d0: number;
  t: number;
  T: number;
  r: number;
  spin: number;
}
interface Spike {
  off: number;
  len: number;
  w: number;
}
interface Shard {
  off: number;
  r: number;
  v: number;
  arc: number;
}
interface Fx {
  kind: 'snap' | 'tear' | 'star' | 'burst' | 'wound';
  x: number;
  y: number;
  f: number;
  t: number;
  life: number;
  tgt?: Target;
  ox?: number;
  oy?: number;
  K?: number;
  L?: number;
  M?: number;
  st?: number;
  spikes?: Spike[];
  shards?: Shard[];
  R?: number;
  seed?: number;
  lx?: number;
  ly?: number;
  r?: number;
  acc?: number;
}
interface Shot {
  slot: number;
  t: number;
  pos: Vec;
  head: number;
  v: number;
  hist: PathPt[];
  done: boolean;
  dropAcc: number;
}
interface Mote {
  lx: number;
  ly: number;
  z: number;
}

export class BloodNeedleLook extends Look {
  private drops: Drop[] = [];
  private eddy: Eddy[] = [];
  private beads: Bead[] = [];
  private fx: Fx[] = [];
  private shots: Shot[] = [];
  private gulp = 0;
  private ph = 0;
  private clock = 0;
  private eddyAcc = 0;
  private beadAcc = 0;
  private dripAcc = 0;
  private wasGathering = false;
  private readonly kit: Kit;

  constructor(w: LookWorld, fi: number) {
    super(w, ID, fi);
    this.kit = new Kit(this, PAL.blood);
  }

  // fine detail (the big sliders do the forming, launch, impact and linger sizes)
  orbR() {
    return (
      this.knob('bead', 7.6, 3, 14, { label: 'Orb size', unit: 'u', step: 0.1 }) * this.big('size')
    );
  }
  eddySize() {
    return this.knob('eddy', 24, 6, 40, { label: 'Eddy size', unit: 'u', step: 0.5 });
  }
  wobble() {
    return this.knob('wobble', 2.1, 0, 4, { label: 'Skin wobble', unit: '×', step: 0.05 });
  }
  current() {
    return this.knob('current', 1, 0, 3, { label: 'Current inside', unit: '×', step: 0.05 });
  }
  stretch() {
    return this.knob('stretch', 0.6, 0, 1.5, {
      label: 'Stretched in flight',
      unit: '×',
      step: 0.05,
    });
  }
  sharpK() {
    return this.knob('sharp', 0.8, 0, 1, { label: 'Sharp point in flight', unit: '', step: 0.05 });
  }
  tailLen() {
    return this.knob('tail', 1, 0, 2.5, { label: 'Tail length', unit: '×', step: 0.05 });
  }
  streakK() {
    return this.knob('streaks', 1, 0, 2.5, { label: 'Blood streaks', unit: '×', step: 0.05 });
  }
  dropRate() {
    return this.knob('dropRate', 16, 0, 40, { label: 'Drops torn off', unit: '/s', step: 1 });
  }
  starSize() {
    return this.knob('star', 1.15, 0.3, 2.5, { label: 'Hit star size', unit: '×', step: 0.05 });
  }
  starTime() {
    return this.knob('starTime', 0.3, 0.03, 0.6, {
      label: 'Hit star lasts',
      unit: 's',
      step: 0.01,
    });
  }
  jet() {
    return this.knob('jet', 1, 0, 2.5, { label: 'Blood jet', unit: '×', step: 0.05 });
  }
  beadRate() {
    return this.knob('beads', 4, 0, 12, {
      label: 'Orbs of blood joining',
      unit: '/s',
      step: 0.5,
    });
  }
  woundTime() {
    return this.knob('wound', 2.4, 0.6, 5, { label: 'Wound drips for', unit: 's', step: 0.1 });
  }

  /** The hand: in front toward the aim, where the rules loose the needle from. */
  hand() {
    const l = this.loc();
    const f = this.facing();
    const d = (RT_BODY.radius + 0.3) * U;
    return { x: l.x + fcos(f) * d, y: l.y + fsin(f) * d, f };
  }
  /** The orb hangs out ahead of the hand, further as it swells. */
  orbAt(q: number) {
    const o = this.hand();
    const d = (6 + this.orbR() * 1.2) * (0.4 + 0.6 * M.out(q / 0.6));
    return { x: o.x + fcos(o.f) * d, y: o.y + fsin(o.f) * d, f: o.f, o };
  }
  /** The forming's charge, 0 to 1 over the windup; −1 when not forming. */
  charge() {
    const c = this.fighter.cast;
    if (!c || c.art !== ID || c.basic !== undefined || !this.fighter.alive) return -1;
    return clamp(c.t / Math.max(0.01, c.windup));
  }
  /** How far into the hold, 0 to 1 (−1 before it). */
  private holdAt(q: number) {
    return q > 1 - HOLD ? clamp((q - (1 - HOLD)) / HOLD) : -1;
  }
  private grow(q: number) {
    return M.out((q - 0.08) / 0.6) * (0.3 + 0.7 * M.ramp(q));
  }
  private drop(
    x: number,
    y: number,
    vx: number,
    vy: number,
    w: number,
    life: number,
    kind: Drop['kind'] = 'drop',
  ) {
    if (this.drops.length < 300) this.drops.push({ x, y, vx, vy, w, t: 0, life, kind });
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'release' && e.art === ID && e.fighter === this.fi) {
      this.onRelease(e.body, (e.angle * 180) / Math.PI);
    } else if (e.kind === 'hit' && e.art === ID && e.by === this.fi) {
      const at = { x: e.x * U, y: e.y * U };
      let best: Shot | null = null;
      let bd = Infinity;
      for (const s of this.shots) {
        if (s.done) continue;
        const d = Math.hypot(s.pos.x - at.x, s.pos.y - at.y);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      const f = best ? best.head : (e.angle * 180) / Math.PI;
      if (best) best.done = true;
      this.hit(this.w.target(e.fighter), at, f);
    }
  }

  private onRelease(slot: number, f: number) {
    const b = this.orbAt(1);
    const L = this.big('launch');
    this.shots.push({
      slot,
      t: 0,
      pos: { x: b.x, y: b.y },
      head: f,
      v: 0,
      hist: [],
      done: false,
      dropAcc: 0,
    });
    // the launch: Ice Shard's muzzle in blood (core, leaning star, grit, mist), and a burst of blood thrown back off
    // the palm as the orb tears free, the stream it hung on whipping back
    const had = this.kit.fx.length;
    this.kit.muzzle(b.x, b.y, f, 1.7);
    this.kit.fx = this.kit.fx.filter((m, i) => i < had || m.kind !== 'ring'); // no rings on a needle
    this.fx.push({
      kind: 'snap',
      x: b.o.x,
      y: b.o.y,
      f,
      t: 0,
      life: 0.2,
      L: b.x - b.o.x,
      M: b.y - b.o.y,
    });
    this.fx.push({ kind: 'tear', x: b.x, y: b.y, f, t: 0, life: 0.18, K: L * this.big('size') });
    for (let i = 0; i < Math.round(14 * Math.min(3, L)); i++) {
      const back = i % 3 !== 0;
      const a = f + (back ? 180 : 0) + (this.R() - 0.5) * (back ? 120 : 70);
      const s = (back ? 60 + this.R() * 120 : 150 + this.R() * 160) * Math.sqrt(L);
      this.drop(
        back ? b.o.x : b.x,
        back ? b.o.y : b.y,
        fcos(a) * s,
        fsin(a) * s,
        (1.2 + this.R() * 1.1) * this.big('size'),
        0.45 + this.R() * 0.35,
      );
    }
    this.shake(0.5, 0.14);
  }

  /** The look of the hit: on a figure, or at an air point where a needle that missed runs out. */
  hit(tgt: Target, at: Vec, f: number) {
    const K = this.starSize() * this.big('hit') * this.big('size');
    const J = this.jet() * this.big('hit');
    const Lg = this.big('linger');
    const tl = tgt.getLocation();
    const ox = at.x - tl.x;
    const oy = at.y - tl.y;
    const seed = Math.floor(this.R() * 997);
    const S = this.orbR();
    // sf/impact's eight spikes, longest along the flight, a little behind; the four longest fly on as crescents
    const spikes: Spike[] = [];
    for (let i = 0; i < 8; i++) {
      const off = i * 45 + (this.R() - 0.5) * 20;
      const cb = fcos(off);
      const len =
        (14 + this.R() * 6) *
        K *
        (1 + 1.8 * Math.pow(Math.max(0, cb), 3) + 0.6 * Math.pow(Math.max(0, -cb), 3));
      spikes.push({ off, len, w: (3 + this.R() * 1.2) * K });
    }
    const shards = spikes
      .slice()
      .sort((p, q) => q.len - p.len)
      .slice(0, 4)
      .map((s) => ({
        off: s.off + (this.R() - 0.5) * 16,
        r: s.len * 0.8,
        v: s.len * (5 + this.R() * 3),
        arc: 20 + this.R() * 14,
      }));
    const st = this.starTime() * Lg;
    this.fx.push({
      kind: 'star',
      x: 0,
      y: 0,
      tgt,
      ox,
      oy,
      f,
      t: 0,
      life: Math.max(st * 1.5, 0.2),
      st,
      spikes,
      shards,
      K,
    });
    // the orb bursts: its skin thrown open in lobes of blood, most of it on along the flight
    this.fx.push({
      kind: 'burst',
      x: 0,
      y: 0,
      tgt,
      ox,
      oy,
      f,
      t: 0,
      life: 0.35 * Math.sqrt(Lg),
      R: S * 1.3,
      K,
      seed,
    });
    for (let i = 0; i < Math.round(18 * Math.min(3, this.big('hit'))); i++) {
      const a = f + (this.R() - 0.5) * (i < 6 ? 70 : 300);
      const s = (120 + this.R() * 260) * Math.sqrt(K);
      this.drop(
        at.x,
        at.y,
        fcos(a) * s,
        fsin(a) * s,
        (1.4 + this.R() * 1.6) * this.big('size'),
        (0.5 + this.R() * 0.5) * Lg,
      );
    }
    // the jet: blood spurting back out of the hole, narrow, a few on through
    for (let i = 0; i < Math.round(16 * J); i++) {
      const back = i > 2;
      const a = f + (back ? 180 : 0) + (this.R() - 0.5) * (back ? 34 : 50);
      const s = (back ? 240 + this.R() * 300 : 70 + this.R() * 80) * Math.sqrt(J);
      this.drop(
        at.x,
        at.y,
        fcos(a) * s,
        fsin(a) * s,
        1.4 + this.R() * 1.6,
        (0.6 + this.R() * 0.8) * Lg,
      );
    }
    if (!tgt.air) {
      // only a body can hold a wound
      const o = toShip(tgt, at);
      this.fx.push({
        kind: 'wound',
        x: 0,
        y: 0,
        tgt,
        lx: o.lx,
        ly: o.ly,
        f,
        r: 9 * this.big('size'),
        t: 0,
        life: this.woundTime() * Lg,
        seed,
      });
    }
    this.shake(0.8, 0.18);
  }

  step(amount: number) {
    this.clock += amount;
    this.ph += amount;
    const q = this.charge();
    const gathering = q >= 0;
    const hold = this.holdAt(q) >= 0;
    const G = this.big('gather');
    if (gathering && !this.wasGathering) {
      this.eddy = [];
      this.beads = [];
      this.eddyAcc = 0;
      this.beadAcc = 0;
      this.dripAcc = 0;
    }
    this.wasGathering = gathering;
    this.kit.formStep(amount, Math.max(0, q), gathering, 1.3 * this.big('size'));
    this.kit.step(amount);
    if (gathering) {
      // blood drawn out of the palm into the eddy: a trickle, then a tight fast eddy (q^2.4)
      this.eddyAcc += (14 + 70 * Math.pow(q, 2.4)) * Math.sqrt(G) * amount * (hold ? 0.3 : 1);
      while (this.eddyAcc >= 1) {
        this.eddyAcc -= 1;
        this.eddy.push({
          a0: this.R() * 360,
          r0: this.eddySize() * G * (0.6 + this.R() * 0.5),
          t: 0,
          life: 0.3 + this.R() * 0.2,
          w: (1.4 + this.R() * 1.2) * Math.sqrt(G),
        });
      }
      // the drip: the orb's belly sags off its back and lets go every 1.5 s, once it is big enough
      this.dripAcc += amount;
      if (q > 0.45 && this.dripAcc > 1.5) {
        this.dripAcc = 0;
        const b = this.orbAt(q);
        const back = b.f + 180 + (this.R() - 0.5) * 40;
        const r = this.orbR() * this.grow(q);
        this.drop(
          b.x + fcos(back) * r * 1.2,
          b.y + fsin(back) * r * 1.2,
          fcos(back) * 18,
          fsin(back) * 18,
          r * 0.28,
          0.9,
          'torn',
        );
      }
      // small orbs of blood drift in on a curve, stretch into a drop toward the orb as they near it, and drain in
      this.beadAcc += this.beadRate() * amount * (q < 0.92 ? 1 : 0) * (hold ? 0.4 : 1);
      while (this.beadAcc >= 1) {
        this.beadAcc -= 1;
        this.beads.push({
          a: this.R() * 360,
          d0: this.orbR() * (3.2 + this.R() * 2.2) * Math.sqrt(G),
          t: 0,
          T: 0.5 + this.R() * 0.35,
          r: 0.22 + this.R() * 0.2,
          spin: (this.R() < 0.5 ? -1 : 1) * (40 + this.R() * 70),
        });
      }
    }
    for (const e of this.beads) e.t += amount;
    const kept: Bead[] = [];
    for (const e of this.beads) {
      if (e.t >= e.T) this.gulp = Math.min(1.5, this.gulp + 0.6);
      else kept.push(e);
    }
    this.beads = gathering ? kept : [];
    this.gulp *= Math.exp(-5 * amount);
    for (const e of this.eddy) e.t += amount;
    this.eddy = this.eddy.filter((e) => e.life > e.t);
    for (const d of this.drops) {
      d.t += amount;
      const k = Math.exp(-3 * amount);
      d.vx *= k;
      d.vy *= k;
      d.x += d.vx * amount;
      d.y += d.vy * amount;
    }
    this.drops = this.drops.filter((d) => d.life > d.t);
    for (const m of this.fx) {
      m.t += amount;
      if (m.kind === 'wound' && m.tgt && m.tgt.isAlive()) {
        // the wound keeps dripping (the burn)
        m.acc = (m.acc ?? 0) + amount;
        if (m.acc > 0.26 && m.life - m.t > 0.4) {
          m.acc = 0;
          const p = onShip(m.tgt, m.lx!, m.ly!);
          const l = m.tgt.getLocation();
          const a = (Math.atan2(p.y - l.y, p.x - l.x) * 180) / Math.PI + (this.R() - 0.5) * 60;
          this.drop(p.x, p.y, fcos(a) * 40, fsin(a) * 40, 2, 0.8);
        }
      }
    }
    this.fx = this.fx.filter((m) => m.life > m.t);
    // the needles follow the rules' body; one that ends without a hit plays its hit in the air
    const fight = this.w.fight;
    for (const b of this.shots) {
      if (b.done) continue;
      const r = fight.bodies[b.slot];
      const mine = r && r.active && r.owner === this.fi && r.art === ID && r.t >= b.t;
      if (!mine) {
        b.done = true;
        this.hit(air(b.pos.x, b.pos.y, b.head), b.pos, b.head);
        continue;
      }
      b.t = r.t;
      b.pos = { x: r.x * U, y: r.y * U };
      b.head = (Math.atan2(r.vy, r.vx) * 180) / Math.PI;
      b.v = Math.hypot(r.vx, r.vy) * U * this.fighter.tempo;
      b.hist.unshift({ x: b.pos.x, y: b.pos.y, f: b.head });
      if (b.hist.length > 40) b.hist.pop();
      // drops cling to its back until the air tears them off: they lag behind, slow, shrink and cool
      b.dropAcc += this.dropRate() * amount;
      const S = this.orbR();
      while (b.dropAcc >= 1) {
        b.dropAcc -= 1;
        const back = b.head + 180 + (this.R() - 0.5) * 40;
        const end = S * 1.2;
        const sp = b.v * (0.25 + this.R() * 0.2);
        const side = (this.R() - 0.5) * 60;
        this.drop(
          b.pos.x + fcos(back) * end,
          b.pos.y + fsin(back) * end,
          fcos(b.head) * sp + fcos(back + 90) * side,
          fsin(b.head) * sp + fsin(back + 90) * side,
          S * (0.25 + this.R() * 0.15),
          0.34 + this.R() * 0.16,
          'torn',
        );
      }
    }
    this.shots = this.shots.filter((b) => !b.done);
  }

  busy() {
    return (
      this.charge() >= 0 ||
      this.shots.length > 0 ||
      this.fx.length > 0 ||
      this.drops.length > 0 ||
      this.kit.busy()
    );
  }

  private drawDrops(a: number) {
    for (const d of this.drops) {
      const u = d.t / d.life;
      const sp = Math.hypot(d.vx, d.vy);
      const f = (Math.atan2(d.vy, d.vx) * 180) / Math.PI;
      if (d.kind === 'torn') {
        // a torn-off droplet: shrinks, cools from crimson to deep, winks out
        const w = d.w * (1 - 0.6 * u);
        M.blob(d.x, d.y, w * 2.8, w * 2.4, f, u < 0.3 ? CRIMSON : DEEP, a * (1 - u * u) * 0.9);
        if (u < 0.3) M.blob(d.x, d.y, w, w, 0, HOT, a * (1 - u / 0.3) * 0.7);
        continue;
      }
      const w = d.w * (1 - 0.55 * u);
      const fade = 1 - u * u;
      M.blob(d.x, d.y, w * 2.6 * (1 + sp / 140), w * 2, f, CRIMSON, a * fade * 0.8);
      dark(d.x, d.y, w * (1 + sp / 100), w * 0.75, f, DARK, a * fade * 0.8);
      if (sp > 50)
        M.blob(
          d.x + fcos(f) * w * 0.6,
          d.y + fsin(f) * w * 0.6,
          w * 0.9,
          w * 0.7,
          f,
          HOT,
          a * fade * 0.45,
        );
    }
  }

  /**
   * The sphere of blood, the water orb's build. (x, y) its middle, r its radius, f the way it faces (stretched along f
   * by st, 0 at rest), heat 0..1 how full it is, a the alpha, sharp how far its front is pinched to a point.
   */
  private orb(
    x: number,
    y: number,
    r: number,
    f: number,
    st: number,
    heat: number,
    a: number,
    sharp: number,
  ) {
    if (r < 0.3 || a <= 0.003) return;
    const W = this.wobble();
    const T = (this.ph / 3) * TAU;
    const sx = 1 + st;
    const sy = 1 / Math.sqrt(1 + st);
    const SH = sharp;
    // a point on the orb: lx along f (stretched), ly across; in flight the front half is pinched to a point
    const P = (lx: number, ly: number) => {
      if (SH > 0 && lx > 0) {
        const u = clamp(lx / r);
        ly *= 1 - SH * 0.85 * Math.pow(u, 1.2);
        lx *= 1 + SH * 1.1 * u * u;
      }
      return {
        x: x + fcos(f) * lx * sx - fsin(f) * ly * sy,
        y: y + fsin(f) * lx * sx + fcos(f) * ly * sy,
      };
    };
    // the skin wobbles, the back sagging into the drip before each one lets go
    const dt = (this.ph % 1.5) / 1.5;
    const sagK = dt < 0.5 ? clamp((dt - 0.1) / 0.4) : 0;
    const skin = (ang: number) => {
      const t = (ang * Math.PI) / 180;
      const sag = ((Math.pow(Math.max(0, -Math.cos(t)), 6) * 2.2) / 19) * sagK * (1 - st);
      return (
        r * (1 + ((Math.sin(t * 3 + T * 2) * 0.6 + Math.sin(t * 5 - T * 3) * 0.35) / 19) * W + sag)
      );
    };
    // its light round it, and the motes behind it (seven on tilted orbits)
    M.blob(x, y, r * 6.4, r * 6.4, 0, DEEP, a * (0.3 + 0.05 * Math.sin(T * 2)) * heat);
    const motes: Mote[] = [];
    for (let i = 0; i < 7; i++) {
      const an = (i / 7) * TAU + T * (i % 2 ? 1 : -1);
      const rr = r * (1 + (5 + (i % 3) * 3) / 19);
      const tilt = (i - 3) * 0.22;
      const lx = Math.cos(an) * rr;
      const z = Math.sin(an);
      motes.push({ lx: lx * Math.cos(tilt), ly: lx * Math.sin(tilt) + z * rr * 0.28, z });
    }
    for (const m of motes)
      if (m.z < 0) {
        const p = P(m.lx, m.ly);
        M.blob(p.x, p.y, r * 0.3, r * 0.3, 0, DEEP, a * 0.8 * heat);
      }
    // the body: see-through blood, dark at the heart, deeper away from the light, the light gathering low on the far
    // side inside it (the lens)
    dark(x, y, r * 1.9 * sx, r * 1.9 * sy, f, DARK, a * 0.85);
    M.blob(x, y, r * 2.2 * sx, r * 2.2 * sy, f, MID, a * 0.5);
    if (SH > 0) {
      // the nose: blood drawn out to a point ahead of the body
      const n = P(r * 0.95, 0);
      const L = r * (1 + SH * 1.1) * sx;
      M.blob(n.x, n.y, L * 1.6, r * 0.9 * sy * (1 - SH * 0.5), f, MID, a * 0.7);
      dark(n.x, n.y, L * 1.1, r * 0.6 * sy * (1 - SH * 0.5), f, DARK, a * 0.6);
      const tp = P(r, 0);
      M.blob(tp.x, tp.y, r * 0.9, r * 0.35, f, PINK, a * 0.8); // the wet glint on its point
    }
    const far = LIGHT + 180;
    const gx = fcos(far) * r * 0.42;
    const gy = fsin(far) * r * 0.42;
    M.blob(x + gx, y + gy, r * 1.3, r * 1.0, far, CRIMSON, a * 0.75);
    M.blob(x + gx * 1.15, y + gy * 1.15, r * 0.7, r * 0.5, far, HOT, a * 0.45 * heat);
    // the rim: lit where the light falls, crimson on the sides, deep beyond
    const N = 30;
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const ang = (i * 360) / N;
      const rr = skin(ang);
      const p = P(fcos(ang) * rr, fsin(ang) * rr);
      pts.push([p.x, p.y, ang]);
    }
    for (let i = 0; i < N; i++) {
      const p0 = pts[i]!;
      const p1 = pts[i + 1]!;
      const mid = (p0[2] + p1[2]) / 2;
      const wa = f + (Math.atan2(fsin(mid) * sy, fcos(mid) * sx) * 180) / Math.PI;
      const lit = fcos(wa - LIGHT);
      const col = lit > 0.55 ? PINK : lit > -0.25 ? CRIMSON : DEEP;
      M.seg(
        p0[0],
        p0[1],
        p1[0],
        p1[1],
        Math.max(0.7, r * 0.16),
        col,
        a * (lit > -0.25 ? 0.9 : 0.55),
        lit > 0.75,
      );
    }
    // the current inside: three streak rings on tilted planes, dashed, white-headed and bright in front, dark behind
    const C = this.current();
    if (C > 0)
      for (let k = 0; k < 3; k++) {
        const rr = r * (0.38 + 0.2 * k);
        const tilt = -0.5 + k * 0.35;
        const spin = T * (k % 2 ? -2 : 3) * C * (1 + heat) + k * 2;
        let prev: { x: number; y: number; dash: number } | null = null;
        for (let s = 0; s <= 1.0001; s += 0.04) {
          const an = spin + s * TAU;
          const lx = Math.cos(an) * rr;
          const z = Math.sin(an);
          const ly = lx * Math.sin(tilt) * 0.6 + z * rr * 0.62;
          const dash = (s * 3 + k * 0.3) % 1;
          const p = P(lx * Math.cos(tilt), ly);
          if (prev && dash < 0.62 && prev.dash < 0.62)
            M.seg(
              prev.x,
              prev.y,
              p.x,
              p.y,
              Math.max(0.5, r * 0.09),
              z > 0 ? (dash < 0.12 ? PINK : HOT) : DEEP,
              a * (z > 0 ? 0.8 : 0.5) * heat,
              z > 0 && dash < 0.1,
            );
          prev = { x: p.x, y: p.y, dash };
        }
      }
    // clots drifting through it, as the water orb's bubbles
    for (let i = 0; i < 8; i++) {
      const life = 1 + M.hash(i, 31) * 0.8;
      const age = (this.ph + M.hash(i, 37) * life) % life;
      const k = age / life;
      const lx = (M.hash(i, 41) - 0.5) * r + Math.sin(age * 4 + M.hash(i, 43) * 6.28) * r * 0.08;
      const ly = r * 0.6 - k * r * 1.2;
      if (Math.hypot(lx, ly) > r * 0.8) continue;
      const p = P(ly, lx);
      M.blob(
        p.x,
        p.y,
        r * 0.22,
        r * 0.22,
        0,
        k < 0.8 ? HOT : WHITE,
        a * 0.6 * heat * Math.sin(k * Math.PI),
      );
    }
    // the shine: a bright crescent up on the lit side, a glint there and a refracted glint low on the far side
    const arc: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const ang = LIGHT - 26 + (i * 52) / 8;
      const rr = r * 0.74;
      arc.push([x + fcos(ang) * rr * sx, y + fsin(ang) * rr * sy]);
    }
    M.line(arc, Math.max(0.6, r * 0.2), PINK, a * 0.85 * (0.4 + 0.6 * heat), true);
    M.blob(
      x + fcos(LIGHT + 8) * r * 0.75,
      y + fsin(LIGHT + 8) * r * 0.75,
      r * 0.3,
      r * 0.3,
      0,
      WHITE,
      a * 0.8,
    );
    M.blob(
      x + fcos(far + 10) * r * 0.68,
      y + fsin(far + 10) * r * 0.68,
      r * 0.24,
      r * 0.2,
      0,
      PINK,
      a * 0.7,
    );
    // where the lens brings the light to a point: a bright fleck, pulsing
    const pulse = 0.8 + 0.2 * Math.sin(T * 4);
    const fx = x + fcos(far - 8) * r * 0.5;
    const fy = y + fsin(far - 8) * r * 0.5;
    M.blob(fx, fy, r * 0.3, r * 0.3, 0, WHITE, a * 0.85 * heat);
    M.blob(fx, fy, r * 1.0, r * 1.0, 0, CRIMSON, a * 0.45 * pulse * heat);
    M.blob(x, y, r * 2.8, r * 2.8, 0, CRIMSON, a * 0.22 * heat);
    // the motes in front: white with a glow
    for (const m of motes)
      if (m.z >= 0) {
        const p = P(m.lx, m.ly);
        M.blob(p.x, p.y, r * 0.22, r * 0.22, 0, WHITE, a * 0.9 * heat);
        M.blob(p.x, p.y, r * 0.7, r * 0.7, 0, CRIMSON, a * 0.4 * heat);
      }
  }

  draw(a: number, below: boolean) {
    if (below) return;
    const q = this.charge();
    if (q >= 0) {
      const b = this.orbAt(q);
      const f = b.f;
      const h = this.holdAt(q);
      const hold = h >= 0;
      const G = this.big('gather');
      // the eddy: blood circling the palm on an upright oval (narrow from above), closing in as it goes
      for (const e of this.eddy) {
        const u = e.t / e.life;
        const r = e.r0 * (1 - M.ramp(u, 1.6));
        const ang = e.a0 + 600 * u * (1 + q);
        const ax = fcos(ang) * r;
        const ay = fsin(ang) * r * SQUASH;
        const tx = -fsin(ang);
        const ty = fcos(ang) * SQUASH;
        const x = b.o.x - fsin(f) * ax - fcos(f) * ay;
        const y = b.o.y + fcos(f) * ax - fsin(f) * ay;
        const ta =
          (Math.atan2(fcos(f) * tx - fsin(f) * ty, -fsin(f) * tx - fcos(f) * ty) * 180) / Math.PI;
        M.blob(
          x,
          y,
          (4 + 4 * q) * Math.sqrt(G),
          e.w * 0.8,
          ta,
          fsin(ang) > 0 ? CRIMSON : DEEP,
          a * Math.min(1, u * 5) * 0.85,
        );
      }
      // the stream from the palm into the orb, thinning as the orb takes it in
      const fill = M.out((q - 0.05) / 0.5);
      const neck = 1.6 * (1 - 0.6 * M.ramp(q)) * (hold ? 0.8 : 1);
      if (fill > 0.02)
        for (let i = 0; i < 6; i++) {
          const u = (i + 0.5) / 6;
          const sag = Math.sin(u * Math.PI) * 1.5 * Math.sin(this.clock * 9);
          const x = b.o.x + (b.x - b.o.x) * u - fsin(f) * sag;
          const y = b.o.y + (b.y - b.o.y) * u + fcos(f) * sag;
          M.blob(
            x,
            y,
            (Math.hypot(b.x - b.o.x, b.y - b.o.y) / 6) * 2.4,
            neck * 2.2,
            f,
            CRIMSON,
            a * fill * 0.9,
          );
        }
      // the kit's gather round the orb (Ice Shard's motes curling in, in blood) and the orb, born small, swelling,
      // trembling at the hold
      const tight = this.kit.formDraw(b.x, b.y, q, hold ? h : 0, 1.3 * this.big('size'), a * 0.9);
      const tr = hold ? Math.sin(this.clock * 70) * 0.6 : 0;
      // the orbs of blood joining it: near the skin each stretches into a drop toward the orb, a neck of blood swells
      // between them and it drains in, the orb swelling a touch (gulp)
      const Rm = this.orbR() * this.grow(q) * (1 - tight * 0.6) * (1 + 0.1 * this.gulp);
      for (const e of this.beads) {
        const u = clamp(e.t / e.T);
        const d = Rm + (e.d0 - Rm) * (1 - M.ramp(u, 1.3));
        const ang = e.a + e.spin * u;
        const ax = fcos(ang) * d;
        const ay = fsin(ang) * d * 0.55;
        const x = b.x - fsin(f) * ax - fcos(f) * ay;
        const y = b.y + fcos(f) * ax - fsin(f) * ay;
        const to = (Math.atan2(b.y - y, b.x - x) * 180) / Math.PI;
        const dist = Math.hypot(b.x - x, b.y - y);
        const r0 = e.r * this.orbR() * (0.6 + 0.4 * q);
        const m = clamp(1 - (dist - Rm) / (r0 * 3));
        const r = r0 * (1 - 0.75 * m * m) * Math.min(1, u * 6);
        if (m > 0)
          for (let i = 1; i <= 6; i++) {
            // the neck: full at both ends, pinched in the middle until it joins
            const s = i / 7;
            const w = (r * (1 - s) + Rm * 0.55 * s) * (1 - (1 - m) * 0.8 * Math.sin(s * Math.PI));
            const pull = s * (1 - (Rm / Math.max(Rm, dist)) * 0.6);
            M.blob(
              x + (b.x - x) * pull,
              y + (b.y - y) * pull,
              w * 2.1,
              w * 1.9,
              to,
              CRIMSON,
              a * Math.min(1, m * 2) * 0.95,
            );
          }
        this.orb(x, y, r, to, 0.45 * m, 0.25, a * Math.min(1, u * 5), 0);
      }
      this.orb(b.x - fsin(f) * tr, b.y + fcos(f) * tr, Rm, f, 0, 0.35 + 0.65 * M.ramp(q), a, 0);
      if (G !== 1)
        M.blob(b.x, b.y, this.orbR() * 7 * G * q, this.orbR() * 7 * G * q, 0, DEEP, a * 0.25 * q);
    }
    this.drawDrops(a);
    for (const b of this.shots) {
      if (b.done) continue;
      // a sharp drop of blood with the orb's liquid build, a tail along its path, streaks of blood beside it
      const S = this.orbR();
      const sp = clamp(b.v / 1100);
      const h = b.head;
      const TL = this.tailLen();
      const SK = this.streakK();
      // the streaks: thin lines of blood drawn out beside and behind it, the faster the longer, cooling as they thin
      const pts = M.along(b.hist, 140 * TL * sp);
      if (SK > 0)
        for (const [off, wd, al] of [
          [0, 1.3, 0.75],
          [-0.75, 0.7, 0.5],
          [0.75, 0.7, 0.5],
          [-1.3, 0.5, 0.3],
          [1.3, 0.5, 0.3],
        ] as const) {
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i]!;
            const p1 = pts[i + 1]!;
            const k = 1 - p0.u;
            const ang = (p0.f ?? h) + 90;
            const o = off * S * (0.6 + 0.6 * p0.u);
            M.seg(
              p0.x + fcos(ang) * o,
              p0.y + fsin(ang) * o,
              p1.x + fcos(ang) * o,
              p1.y + fsin(ang) * o,
              wd * SK,
              k > 0.6 ? CRIMSON : DEEP,
              a * k * al * (off === 0 ? 1 : k),
              false,
            );
          }
        }
      // the tail: blood pulled out behind it in a run of beads, tapering and cooling, wagging along its path
      const w = (this.clock * 360) / 0.8;
      for (let i = 7; i >= 1; i--) {
        const bk = M.back(b.hist, S * (0.9 + i * 0.75) * TL * (0.6 + 0.6 * sp));
        const rr = S * (0.62 - i * 0.07);
        if (!bk || rr <= 0.2) continue;
        const wag = (Math.sin(((w * 2 - i * 52) * Math.PI) / 180) * (0.2 + i * 0.12) * S) / 5;
        const bx = bk.x - fsin(h) * wag;
        const by = bk.y + fcos(h) * wag;
        const heat = 0.95 - i * 0.1;
        M.blob(bx, by, rr * 3.2, rr * 2.4, h, heat > 0.5 ? CRIMSON : DEEP, a * (0.55 + 0.4 * heat));
        dark(bx, by, rr * 1.6, rr * 1.2, h, DARK, a * 0.5);
        if (i < 3) M.blob(bx, by, rr * 1.4, rr * 0.8, h, HOT, a * 0.35);
      }
      // the drop: the orb's liquid build, stretched by its speed and pinched to a point
      this.orb(b.pos.x, b.pos.y, S, h, this.stretch() * sp, 1, a, this.sharpK());
    }
    this.kit.draw(a);
    for (const m of this.fx) {
      const u = clamp(m.t / m.life);
      let x = m.x;
      let y = m.y;
      if (m.tgt && m.kind !== 'wound') {
        const tl = m.tgt.getLocation();
        x = tl.x + m.ox!;
        y = tl.y + m.oy!;
      }
      if (m.kind === 'snap') {
        // the stream it hung on whips back into the palm
        const k = 1 - M.out(u);
        const wv = Math.sin(m.t * 60) * 2 * (1 - u);
        M.line(
          [
            [x, y],
            [x + m.L! * 0.5 * k - fsin(m.f) * wv, y + m.M! * 0.5 * k + fcos(m.f) * wv],
            [x + m.L! * k, y + m.M! * k],
          ],
          1.6 * (1 - u),
          CRIMSON,
          a * (1 - u),
          false,
        );
      } else if (m.kind === 'tear') {
        // the orb tearing free: a flat flash of blood across the line, opening
        const e = M.out(u);
        const w = (10 + 22 * e) * m.K!;
        const hh = (4 + 6 * e) * m.K!;
        M.blob(x, y, hh * 2, w * 2, m.f, CRIMSON, a * (1 - u) * 0.9);
        M.blob(x, y, hh, w * 0.8, m.f, PINK, a * (1 - u) * 0.8);
      } else if (m.kind === 'burst') {
        // the skin thrown open: a crown of blood lobes flung out, most on along the flight (no ring on a needle)
        const e = 1 - Math.pow(1 - u, 4);
        const K = m.K!;
        const R = m.R!;
        for (let i = 0; i < 9; i++) {
          const off = (i - 4) * 34 + (M.hash(i, m.seed!) - 0.5) * 18;
          const lean = 1 + 0.9 * Math.max(0, fcos(off));
          const ang = m.f + off;
          const rr = R * (0.6 + 2.6 * e * lean) * K;
          const w = R * (0.9 - 0.5 * u) * K;
          const l = w * (1.4 + 2.2 * e) * lean;
          M.blob(
            x + fcos(ang) * rr,
            y + fsin(ang) * rr,
            l * 2,
            w * 1.6,
            ang,
            u < 0.3 ? HOT : CRIMSON,
            a * (1 - u) * 0.85,
          );
          dark(
            x + fcos(ang) * rr * 0.8,
            y + fsin(ang) * rr * 0.8,
            l * 1.2,
            w * 0.8,
            ang,
            DARK,
            a * (1 - u) * 0.8,
          );
        }
        dark(x, y, R * 3 * K, R * 2.6 * K, m.f, DARK, a * (1 - u) * 0.9);
      } else if (m.kind === 'star') {
        const st = m.st!;
        const K = m.K!;
        if (m.t < st) {
          // two key frames: fat and white-hearted; then longer, thinner, cooler
          const two = m.t > st * 0.45;
          const len = two ? 1.25 : 1;
          const wid = two ? 0.55 : 1;
          const fade = two ? 1 - (m.t - st * 0.45) / (st * 0.55) : 1;
          for (const s of m.spikes!) {
            const ang = m.f + s.off;
            const L = s.len * len;
            M.blob(
              x + fcos(ang) * L * 0.5,
              y + fsin(ang) * L * 0.5,
              L * 1.4,
              s.w * wid,
              ang,
              two ? CRIMSON : HOT,
              a * fade,
            );
            if (!two)
              M.blob(
                x + fcos(ang) * L * 0.25,
                y + fsin(ang) * L * 0.25,
                L * 0.6,
                s.w * 0.5,
                ang,
                WHITE,
                a,
              );
          }
          M.blob(x, y, 9 * K, 9 * K, 0, two ? PINK : WHITE, a * fade);
        }
        const ct = st * 1.45;
        if (m.t > st * 0.45 && m.t < ct) {
          // the four longest spikes fly on as short crescents that cool
          const k = (m.t - st * 0.45) / (ct - st * 0.45);
          for (const s of m.shards!) {
            const ang = m.f + s.off;
            const r = s.r + s.v * (m.t - st * 0.45) * 0.5;
            const arc = s.arc * (1 - 0.4 * k);
            M.line(
              [
                [x + fcos(ang - arc / 2) * r, y + fsin(ang - arc / 2) * r],
                [x + fcos(ang) * r * 1.02, y + fsin(ang) * r * 1.02],
                [x + fcos(ang + arc / 2) * r, y + fsin(ang + arc / 2) * r],
              ],
              0.9 * (1 - k) + 0.3,
              k < 0.3 ? HOT : k < 0.6 ? CRIMSON : DEEP,
              a * (1 - k) * 0.8,
              false,
            );
          }
        }
        const pop = Math.exp(-m.t / 0.05);
        if (pop > 0.02) {
          M.blob(x, y, 44 * K + 12, 44 * K + 12, 0, CRIMSON, a * 0.9 * pop);
          M.blob(x, y, 16 * K + 4, 16 * K + 4, 0, WHITE, a * 0.7 * pop);
        }
      } else if (m.kind === 'wound' && m.tgt && m.tgt.isAlive()) {
        // the wound: wet and glowing, then a dark stain drying, runnels out from it
        const p = onShip(m.tgt, m.lx!, m.ly!);
        const wet = clamp(1 - m.t / 1.4);
        const fade = 1 - Math.pow(u, 1.6);
        const rr = m.r! * (0.6 + 0.4 * M.out(m.t / 0.4));
        const pulse = 0.8 + 0.2 * Math.sin(m.t * 9);
        M.blob(p.x, p.y, rr * 2.4, rr * 2.1, m.f, CRIMSON, a * fade * (0.25 + 0.4 * wet) * pulse);
        dark(p.x, p.y, rr * 1.5, rr * 1.2, m.f + 30, DARK, a * fade * 1.7);
        for (let i = 0; i < 3; i++) {
          const ang = m.f + 180 + (M.hash(i, m.seed!) - 0.5) * 140;
          const len = rr * (0.8 + M.hash(i, m.seed! + 2)) * M.out(m.t / 0.8);
          dark(
            p.x + fcos(ang) * len * 0.6,
            p.y + fsin(ang) * len * 0.6,
            len * 1.3,
            rr * 0.35,
            ang,
            DARK,
            a * fade * 1.3,
          );
        }
      }
    }
  }
}
