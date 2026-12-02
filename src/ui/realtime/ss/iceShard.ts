// Ice Shard, the new look (jlaxionships docs/atlas/fam_style_water_ice_shard.js, settled 11-12 with Jan's saved
// sliders: Overall size 1.45, Muzzle burst 1.6, Hit size 1.25), brought over line for line (plan.md, R1).
//   - the gather: the rune circle in front, two rune rings and a seal; frost motes curl in, more as it fills;
//     over the last third the circle pulls in tighter and brighter, the sliver in its heart whitening;
//   - the release: a muzzle burst on the spot (a white core, a star leaning down the line, a cone of grit, a
//     breath of mist, a small upright puff ring) and the circle kicks back and shrinks away;
//   - in flight only a thin cold streak and its point catching light;
//   - the hit: a white core, a two-stage star leaning the way it flew, the sliver breaking into three shards
//     that skid off, grit sprayed back, a puff of mist, a small kick, and rime that holds for the chill.
// What the rules decide (where the shard is, what it hit, when it ran out) comes from src/core/realtime; a
// shard that runs out ends in its own hit in the air, as the Studio's do.
import { RT_ARTS, RT_BODY, type RtPayload } from '../../../content/realtime.ts';
import type { RtEvent } from '../../../core/realtime/fight.ts';
import { Color, SpriteAPI, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, poly, type PathPt } from './motion.ts';
import { drawRime } from './fxkit.ts';
import { Look, air, type LookWorld, type Target } from './look.ts';

const WHITE = Color.WHITE;
const TINT = new Color(150, 210, 255);
const PALE = new Color(205, 238, 255);
const DEEP = new Color(60, 130, 210);
const FROST = new Color(230, 248, 255);
const RIME_PAL = { deep: DEEP, hot: FROST, pale: PALE };
const SQUASH = 0.32;
const FADE = 0.35;
/** The circle's brightness (the Studio's "Cast circle brightness", JlaxCircleFx.circleAlpha, 0.4). */
const CIRCLE_A = 0.4;

interface Mote {
  a0: number;
  r0: number;
  age: number;
  life: number;
  spin: number;
}
interface Bit {
  kind: 'grit' | 'mist' | 'shard';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  drag: number;
  s?: number;
  a?: number;
  va?: number;
  l?: number;
  w?: number;
}
interface Fx {
  kind: 'muzzle' | 'core' | 'star' | 'rime' | 'ring';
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
  r?: number;
  delay?: number;
  col?: Color;
  drift?: number;
}
interface Shot {
  slot: number;
  t: number;
  pos: Vec;
  head: number;
  hist: PathPt[];
  done: boolean;
}

export class IceShardLook extends Look {
  private readonly ring = new SpriteAPI('rune_ring');
  private readonly sprite = new SpriteAPI('ice_shard');
  private bits: Bit[] = [];
  private motes: Mote[] = [];
  private fx: Fx[] = [];
  private shots: Shot[] = [];
  private moteAcc = 0;
  private after = -1;
  private rel: { x: number; y: number; f: number } | null = null;
  private clock = 0;
  private wasGathering = false;

  constructor(w: LookWorld, fi: number) {
    super(w, 'ice-shard', fi);
  }

  size() {
    return (
      this.knob('size', 1.1, 0.5, 2.5, { label: 'Sliver size', unit: '×', step: 0.05 }) *
      this.big('size')
    );
  }
  burst() {
    return (
      this.knob('burst', 1.5, 0, 2.5, { label: 'Muzzle burst', unit: '×', step: 0.05 }) *
      this.big('launch')
    );
  }
  hitSize() {
    return (
      this.knob('hitSize', 1.15, 0.4, 2.5, { label: 'Hit size', unit: '×', step: 0.05 }) *
      this.big('hit')
    );
  }
  rimeTime() {
    return (
      this.knob(
        'rime',
        (RT_ARTS['ice-shard'].forms[0]!.parts[0] as RtPayload).chill!.seconds,
        0.3,
        4,
        {
          label: 'Rime lasts',
          unit: 's',
          step: 0.1,
        },
      ) * this.big('linger')
    );
  }
  kick() {
    return this.knob('kick', 1, 0, 3, { label: 'Camera kick', unit: '×', step: 0.1 });
  }
  sw() {
    return this.sprite.getWidth() * this.size();
  }
  sh() {
    return this.sprite.getHeight() * this.size();
  }
  /** The circle's middle: in front toward the aim, where the rules loose the shard from. */
  centre() {
    const l = this.loc();
    const f = this.facing();
    const d = (RT_BODY.radius + 0.6) * U;
    return { x: l.x + fcos(f) * d, y: l.y + fsin(f) * d, f };
  }
  /** The circle's width (the Studio's: the body's radius × 1.3, by Forming size; here by the realm too). */
  width(e: number) {
    return 10 * 1.3 * (0.35 + 0.65 * e) * this.big('gather') * Math.sqrt(this.fighter.reach);
  }
  /** The gather's charge, 0 to 1 over the windup; −1 when not gathering. */
  charge() {
    const c = this.fighter.cast;
    if (!c || c.art !== 'ice-shard' || !this.fighter.alive) return -1;
    return clamp(c.t / Math.max(0.01, c.windup));
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'release' && e.art === 'ice-shard' && e.fighter === this.fi)
      this.onRelease(e.body, (e.angle * 180) / Math.PI);
    else if (e.kind === 'hit' && e.art === 'ice-shard' && e.by === this.fi) {
      // The nearest of this caster's shards in flight is the one that landed.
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
    const c = this.centre();
    const B = this.burst();
    const S = this.size();
    this.after = 0;
    this.rel = { x: c.x, y: c.y, f };
    this.shots.push({ slot, t: 0, pos: { x: c.x, y: c.y }, head: f, hist: [], done: false });
    this.fx.push({ kind: 'muzzle', x: c.x, y: c.y, f, t: 0, life: 0.12, K: B * S });
    if (B > 0) {
      this.rings(c.x, c.y, f, 13 * S * B, 1, 0.4, PALE, 6); // the push: a small puff ring at the muzzle
      for (let i = 0; i < Math.round(12 * B); i++) {
        // the frost cone: grit spat forward
        const a = f + (this.R() - 0.5) * 50;
        const sp = (150 + this.R() * 200) * Math.sqrt(B);
        this.bits.push({
          kind: 'grit',
          x: c.x,
          y: c.y,
          vx: fcos(a) * sp,
          vy: fsin(a) * sp,
          age: 0,
          life: 0.2 + this.R() * 0.18,
          drag: 5,
        });
      }
      for (let i = 0; i < Math.round(4 * B); i++) {
        // and a breath of mist
        const a = f + (this.R() - 0.5) * 60;
        const sp = 40 + this.R() * 70;
        this.bits.push({
          kind: 'mist',
          x: c.x + fcos(f) * 4,
          y: c.y + fsin(f) * 4,
          vx: fcos(a) * sp,
          vy: fsin(a) * sp,
          age: 0,
          life: 0.35 + this.R() * 0.25,
          s: (6 + this.R() * 4) * S * B,
          drag: 3,
        });
      }
    }
  }

  /** Upright rings across f that roll out fast and settle (the style runner's rings). */
  private rings(
    x: number,
    y: number,
    f: number,
    r: number,
    n: number,
    life: number,
    col: Color,
    drift: number,
  ) {
    for (let i = 0; i < n; i++)
      this.fx.push({
        kind: 'ring',
        x,
        y,
        f,
        r: r * (1 - i * 0.3),
        delay: i * 0.12,
        t: 0,
        life: life + i * 0.12,
        col,
        drift,
        K: 1,
      });
  }

  hit(tgt: Target, at: Vec, f: number) {
    const K = this.hitSize() * this.size();
    const tl = tgt.getLocation();
    const ox = at.x - tl.x;
    const oy = at.y - tl.y;
    this.fx.push({ kind: 'core', x: 0, y: 0, tgt, ox, oy, f, t: 0, life: 0.07, K });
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
    if (!tgt.air)
      this.fx.push({
        kind: 'rime',
        x: 0,
        y: 0,
        tgt,
        ox: ox - fcos(f) * 2,
        oy: oy - fsin(f) * 2,
        f,
        t: 0,
        life: this.rimeTime() + 0.5,
        K,
        seed: Math.floor(this.clock * 17) % 89,
      });
    // the sliver breaks: three shards skidding off along the hull, one each side and one back
    const L = this.sh() * 0.5;
    const W = this.sw() * 0.5;
    const dirs: [number, number][] = [
      [f + 100 + this.R() * 30, 0.4],
      [f - 100 - this.R() * 30, 0.35],
      [f + 180 + (this.R() - 0.5) * 40, 0.3],
    ];
    for (const [a, len] of dirs) {
      const sp = (90 + this.R() * 80) * K;
      this.bits.push({
        kind: 'shard',
        x: at.x,
        y: at.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.55 + this.R() * 0.3,
        drag: 3.2,
        a: f + (this.R() - 0.5) * 60,
        va: (this.R() < 0.5 ? -1 : 1) * (300 + this.R() * 400),
        l: L * len * 2,
        w: W * 0.9,
      });
    }
    for (let i = 0; i < 12; i++) {
      // grit sprayed back off the struck face, a few on through
      const through = i < 3;
      const a = through ? f + (this.R() - 0.5) * 50 : f + 180 + (this.R() - 0.5) * 130;
      const sp = (80 + this.R() * 160) * K;
      this.bits.push({
        kind: 'grit',
        x: at.x,
        y: at.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.25 + this.R() * 0.3,
        drag: 4,
      });
    }
    for (let i = 0; i < 3; i++) {
      const a = f + 180 + (this.R() - 0.5) * 120;
      const sp = 20 + this.R() * 40;
      this.bits.push({
        kind: 'mist',
        x: at.x - fcos(f) * 4,
        y: at.y - fsin(f) * 4,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        age: 0,
        life: 0.6 + this.R() * 0.4,
        s: 8 * K,
        drag: 2,
      });
    }
    if (this.kick() > 0) this.shake(1.6 * this.kick(), 0.12); // a small kick for a small spell
  }

  step(amount: number) {
    this.clock += amount;
    if (this.after >= 0) this.after += amount;
    const q = this.charge();
    if (q >= 0) {
      if (!this.wasGathering) {
        this.motes = [];
        this.moteAcc = 0;
      }
      // motes curl in: a few at first, more at the end
      this.moteAcc += (6 + 40 * Math.pow(q, 2.4)) * amount;
      while (this.moteAcc >= 1) {
        this.moteAcc -= 1;
        this.motes.push({
          a0: this.R() * 360,
          r0: 18 + this.R() * 16,
          age: 0,
          life: 0.16 + this.R() * 0.1,
          spin: (this.R() < 0.5 ? -1 : 1) * (100 + this.R() * 80),
        });
      }
    }
    this.wasGathering = q >= 0;
    for (const m of this.motes) m.age += amount;
    this.motes = this.motes.filter((m) => m.life > m.age);
    for (const b of this.bits) {
      b.age += amount;
      if (b.age < 0) continue;
      b.x += b.vx * amount;
      b.y += b.vy * amount;
      const k = Math.max(0, 1 - b.drag * amount);
      b.vx *= k;
      b.vy *= k;
      if (b.va) {
        b.a! += b.va * amount;
        b.va *= k;
      }
    }
    this.bits = this.bits.filter((b) => b.life > b.age);
    for (const m of this.fx) m.t += amount;
    this.fx = this.fx.filter((m) => m.life > m.t);
    // the shards in flight follow the rules' shot; one that ends without a hit plays its hit in the air
    const fight = this.w.fight;
    for (const s of this.shots) {
      if (s.done) continue;
      const r = fight.bodies[s.slot];
      const mine = r && r.active && r.owner === this.fi && r.art === 'ice-shard' && r.t >= s.t;
      if (!mine) {
        s.done = true;
        this.hit(air(s.pos.x, s.pos.y, s.head), s.pos, s.head);
        continue;
      }
      s.t = r.t;
      s.pos = { x: r.x * U, y: r.y * U };
      s.head = (Math.atan2(r.vy, r.vx) * 180) / Math.PI;
      s.hist.unshift({ x: s.pos.x, y: s.pos.y });
      if (s.hist.length > 30) s.hist.pop();
    }
    this.shots = this.shots.filter((s) => !s.done);
  }

  busy() {
    return (
      this.charge() >= 0 ||
      this.shots.length > 0 ||
      this.fx.length > 0 ||
      this.bits.length > 0 ||
      (this.after >= 0 && this.after < FADE)
    );
  }

  private drawCircle(
    x: number,
    y: number,
    face: number,
    width: number,
    depth: number,
    a: number,
    e: number,
  ) {
    a *= CIRCLE_A;
    const ring = this.ring;
    ring.setAngle(face - 90);
    ring.setColor(TINT);
    ring.setAdditiveBlend();
    ring.setSize(width * 1.25, depth * 1.25);
    ring.setAlphaMult(a * 0.35);
    ring.renderAtCenter(x, y);
    ring.setSize(width, depth);
    ring.setAlphaMult(a * (0.75 + 0.25 * Math.sin(this.clock * 18)));
    ring.renderAtCenter(x, y);
    const c2 = width * 0.12;
    ring.setSize(width * 0.6, depth * 0.6);
    ring.setAlphaMult(a * 0.6 * e);
    ring.renderAtCenter(x + fcos(face) * c2, y + fsin(face) * c2);
  }
  private drawShard(x: number, y: number, f: number, w: number, h: number, a: number) {
    const s = this.sprite;
    s.setAngle(f - 90);
    s.setNormalBlend();
    s.setColor(WHITE);
    s.setSize(w, h);
    s.setAlphaMult(a);
    s.renderAtCenter(x, y);
  }

  draw(a: number, below: boolean) {
    if (below) return;
    const S = this.size();
    const W = this.sw();
    const H = this.sh();
    // the circle and the sliver in its heart, with the tension added
    const q = this.charge();
    if (q >= 0) {
      const c = this.centre();
      const e = q * q * (3 - 2 * q);
      const tight = M.ramp(clamp((q - 0.66) / 0.34)) * 0.12; // pulls in over the last third, brighter
      const w = this.width(e) * (1 - tight);
      const al = Math.min(1, q * 2) * (1 + 2 * tight);
      this.drawCircle(c.x, c.y, c.f, w, w * SQUASH * (0.6 + 0.4 * e), Math.min(1, al), e);
      const G = this.big('gather');
      for (const m of this.motes) {
        const u = m.age / m.life;
        const k = u * u;
        const r = m.r0 * S * G * (1 - k);
        const ang = m.a0 + m.spin * u;
        M.blob(
          c.x + fcos(ang) * r,
          c.y + fsin(ang) * r * 0.7,
          (4 + 6 * k) * S,
          1.8 * S,
          ang + 180 - Math.sign(m.spin) * 60,
          u > 0.6 ? FROST : TINT,
          a * Math.min(1, u * 3) * 0.85,
        );
      }
      this.drawShard(c.x, c.y, c.f, W * e, H * e, a * e);
      const hr = (10 + 14 * tight * 8) * S * e;
      M.blob(c.x, c.y, hr, hr, 0, WHITE, a * (0.25 + 0.5 * M.ramp(q)) * e); // the heart whitening
    }
    // after the release: the circle kicks back down the line and shrinks away (FADE s)
    if (this.after >= 0 && FADE > this.after && this.rel) {
      const u = this.after / FADE;
      const r = this.rel;
      const back =
        7 *
        S *
        this.burst() *
        (this.after < 0.06
          ? M.out(this.after / 0.06)
          : 1 - 0.4 * M.out((this.after - 0.06) / 0.29));
      const w = this.width(1) * (1 - 0.45 * M.out(u));
      this.drawCircle(
        r.x - fcos(r.f) * back,
        r.y - fsin(r.f) * back,
        r.f,
        w,
        w * SQUASH,
        a * (1 - u) * (1 - u) * 1.3,
        1,
      );
    }
    for (const p of this.bits) {
      // drawn under the sliver
      if (p.age < 0) continue;
      const u = p.age / p.life;
      if (p.kind === 'mist')
        M.blob(
          p.x,
          p.y,
          p.s! * (1 + u) * 2.2,
          p.s! * (1 + u) * 2.2,
          0,
          PALE,
          a * Math.min(1, u / 0.15) * Math.pow(1 - u, 1.5) * 0.35,
        );
      else if (p.kind === 'grit') {
        const ang = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
        const sp = Math.hypot(p.vx, p.vy);
        M.blob(p.x, p.y, (2 + sp * 0.02) * S, 1.6 * S, ang, u < 0.4 ? WHITE : FROST, a * (1 - u));
      } else {
        // a broken piece: a thin sliver of ice tumbling, glinting as it squares to the light
        const ca = fcos(p.a!);
        const sa = fsin(p.a!);
        const l = p.l! * 0.5;
        const w = p.w! * 0.5 * (0.35 + 0.65 * Math.abs(Math.cos(p.age * 9)));
        const fade = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
        poly(
          [
            [p.x + ca * l, p.y + sa * l],
            [p.x - sa * w, p.y + ca * w],
            [p.x - ca * l * 0.8, p.y - sa * l * 0.8],
            [p.x + sa * w, p.y - ca * w],
          ],
          PALE,
          a * fade,
        );
        M.blob(p.x + ca * l * 0.6, p.y + sa * l * 0.6, 3 * S, 3 * S, 0, WHITE, a * fade * 0.8);
      }
    }
    for (const b of this.shots) {
      const pts = M.along(b.hist, 46 * S); // only a thin cold streak behind it
      for (let i = 0; i < pts.length - 1; i++) {
        const k = 1 - pts[i]!.u;
        M.seg(
          pts[i]!.x,
          pts[i]!.y,
          pts[i + 1]!.x,
          pts[i + 1]!.y,
          0.9 * S,
          TINT,
          a * k * k * 0.7,
          false,
        );
      }
      this.drawShard(b.pos.x, b.pos.y, b.head, W, H, a);
      M.blob(
        b.pos.x + fcos(b.head) * H * 0.45,
        b.pos.y + fsin(b.head) * H * 0.45,
        7 * S,
        7 * S,
        0,
        WHITE,
        a * 0.6,
      ); // its point catching light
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
      if (m.kind === 'muzzle') {
        // the burst: a white core, a star leaning down the line of fire
        const K = m.K;
        const fd = 1 - u;
        M.blob(x, y, 30 * K * (0.7 + 0.3 * fd), 30 * K * (0.7 + 0.3 * fd), 0, WHITE, a * fd);
        M.blob(x, y, 56 * K, 40 * K, m.f, PALE, a * 0.6 * fd);
        for (const [off, len, wid] of [
          [0, 26, 5],
          [-28, 15, 3.5],
          [28, 15, 3.5],
          [-75, 8, 3],
          [75, 8, 3],
          [180, 7, 3],
        ] as const) {
          const ang = m.f + off;
          const L = len * K * (0.8 + 0.4 * u);
          M.blob(
            x + fcos(ang) * L * 0.5,
            y + fsin(ang) * L * 0.5,
            L * 1.4,
            wid * K * fd,
            ang,
            u < 0.4 ? WHITE : PALE,
            a * fd,
          );
        }
      } else if (m.kind === 'core') {
        M.blob(x, y, 28 * m.K, 28 * m.K, 0, WHITE, a * (1 - u));
        M.blob(x, y, 50 * m.K, 50 * m.K, 0, PALE, a * 0.6 * (1 - u));
      } else if (m.kind === 'star') {
        // stage one fat and white-hearted; stage two longer, thinner, cooler
        const two = m.t > 0.05;
        const len = two ? 1.25 : 1;
        const wid = two ? 0.55 : 1;
        const fade = two ? 1 - (m.t - 0.05) / 0.06 : 1;
        for (let i = 0; i < 7; i++) {
          const off = (i - 3) * 38 + (M.hash(i, m.seed) - 0.5) * 22;
          const lean = Math.pow(Math.max(0, fcos(off * 0.75)), 3);
          const L = (8 + 18 * lean) * (0.75 + 0.5 * M.hash(i, m.seed! + 1)) * len * m.K;
          const ang = m.f + off;
          M.blob(
            x + fcos(ang) * L * 0.5,
            y + fsin(ang) * L * 0.5,
            L * 1.5,
            4.5 * wid * m.K,
            ang,
            two ? PALE : FROST,
            a * fade * 0.9,
          );
          if (!two)
            M.blob(
              x + fcos(ang) * L * 0.3,
              y + fsin(ang) * L * 0.3,
              L * 0.8,
              2.2 * m.K,
              ang,
              WHITE,
              a,
            );
        }
      } else if (m.kind === 'rime') {
        if (m.tgt && !m.tgt.isAlive()) continue;
        drawRime(x, y, m.t, m.life, m.K, m.seed!, RIME_PAL, a);
      } else if (m.kind === 'ring') {
        if (m.delay! > m.t) continue;
        const uu = clamp((m.t - m.delay!) / (m.life - m.delay!));
        const e = 1 - Math.pow(1 - uu, 5);
        const rr = m.r! * (0.15 + 0.85 * e);
        const fade = uu < 0.4 ? 1 : Math.pow(1 - (uu - 0.4) / 0.6, 1.5);
        const back = m.drift! * e;
        M.ring(
          x - fcos(m.f) * back,
          y - fsin(m.f) * back,
          m.f,
          rr,
          0.32,
          rr * (0.32 - 0.14 * e),
          m.col!,
          a * 0.95 * fade,
        );
      }
    }
  }
}
