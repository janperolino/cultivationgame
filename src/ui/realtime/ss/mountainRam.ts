// Mountain Ram (jlaxionships: the movement art rework's ram, docs/atlas/fam_arts_rework.js R.ram, drawn by JlaxArtMotion
// .stepRam, shatter and drawRam in fam_arts.js, with the stone, dust and grit of Three Peaks Hang in Heaven and
// JlaxDashStats.impact's flash), brought over line for line (plan.md, RA2). Its look block is the row's in arts.json
// (jlax_ram), Jan's saved sliders: brace 0.35 s, charge 0.38 s, the rest at the Studio's own.
//   - the brace: dust spirals in to a point ahead of the shoulder, a gold glint, and twelve rocks fly in to the corners
//     of a wedge of stone, two rough slabs in a V ("rectangular looking ish slabs ... in a V", Jan), that punches
//     out to size with a gold vein of Qi breathing down each;
//   - the charge: dust thrown back at the push-off and a ring at the feet; behind the wedge, its point hot as it
//     drives, grit chipping off it and dust streaming out behind the shoulders;
//   - the blow: the flash (a hot burst, a white core, sparks thrown along the blow), the wedge shatters into chunks
//     that tumble off, dust bursts and an upright shock ring rolls out; then dust scuffed up as it is thrown back.
//     A charge that meets no one crumbles where it runs out; a brace broken off crumbles where it stands.
// What the rules decide comes from src/core/realtime: the brace is the windup (fighter.cast), the charge the dash
// (fighter.dash, straight, eased in and out where the mod sped up the whole way), the blow its `hit` event and the
// rebound the fighter's own velocity (the mod's push). The mod sized the wedge for a frigate; here it is half that,
// for a cultivator about 0.9 m across, so the V wraps the front of the body and its point reaches the foe it meets.
import type { RtEvent } from '../../../core/realtime/fight.ts';
import { Color, DETAIL, GL11, U, type Vec } from './engine.ts';
import { M, clamp, fcos, fsin, hash, type Pt } from './motion.ts';
import { Look, type LookWorld } from './look.ts';

const ID = 'mountain-ram';
/** The mod's frigate to a cultivator 0.9 m across. */
const SHIP = 0.5;
/**
 * The blow's flash, rings and dust by a frigate's blast against its hull, a share of SHIP: a burst of 200 u round a
 * ship some 80 u long is a cultivator's 40 u, not the wedge's half.
 */
const BLAST = 0.4;
const RING = 0.55;
/** Mountain Ram's colour (arts.json: [255, 190, 120]). */
const COLOUR = new Color(255, 190, 120);
// Three Peaks' stone (fam_arts.js): its dark, its side, its lit faces low and high, its dust and gold.
type Rgb = readonly [number, number, number];
const STONE_DARK: Rgb = [0.13, 0.1, 0.08];
const STONE_SIDE: Rgb = [0.24, 0.18, 0.13];
const STONE_LO: Rgb = [0.3, 0.23, 0.16];
const STONE_HI: Rgb = [0.68, 0.55, 0.38];
const EARTH_DUST = new Color(205, 158, 92);
const EARTH_GOLD = new Color(255, 214, 120);
const DUST_SMOKE = new Color(130, 100, 70);
// The wedge (u, the mod's): the V's point, its back, how far its sides spread, a slab's thickness, out of true, and
// the wedge's centre ahead of the body's.
const RAM_TIP = 26;
const RAM_BACK = -12;
const RAM_SPREAD = 20;
const RAM_THICK = 9;
const RAM_ROUGH = 2.5;
const RAM_CENTRE = 10;

/** Slab s's (−1, +1) six corners: outer face tip, middle, back; inner face back, middle, tip (along, across). */
function ramSlab(s: number): Pt[] {
  const tx = RAM_TIP;
  const ty = s * 2;
  const bx = RAM_BACK;
  const by = s * RAM_SPREAD;
  const dx = bx - tx;
  const dy = by - ty;
  const L = Math.hypot(dx, dy);
  const nx = (-dy / L) * s; // n points out of the V
  const ny = (dx / L) * s;
  const h = RAM_THICK / 2;
  const mx = (tx + bx) / 2;
  const my = (ty + by) / 2;
  return [
    [tx + nx * h, ty + ny * h],
    [mx + nx * h * 1.1, my + ny * h * 1.1],
    [bx + nx * h, by + ny * h],
    [bx - nx * h, by - ny * h],
    [mx - nx * h * 0.9, my - ny * h * 0.9],
    [tx - nx * h * 0.6, ty - ny * h * 0.6],
  ];
}
const RAM_SLABS = [ramSlab(-1), ramSlab(1)] as const;

/** A fan of triangles in normal blend: solid stone, not light (Three Peaks' fill). */
function stoneFill(cx: number, cy: number, pts: readonly Pt[], cc: Rgb, ec: Rgb, a: number) {
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glBegin(GL11.GL_TRIANGLE_FAN);
  GL11.glColor4f(cc[0], cc[1], cc[2], a);
  GL11.glVertex2f(cx, cy);
  for (let k = 0; k <= pts.length; k++) {
    const p = pts[k % pts.length]!;
    GL11.glColor4f(ec[0], ec[1], ec[2], a);
    GL11.glVertex2f(p[0], p[1]);
  }
  GL11.glEnd();
  GL11.glEnable(GL11.GL_TEXTURE_2D);
}

/** Faceted stone over a fan of corners: each facet shaded by which way it faces the light (from lightAngle). */
function stoneFacets(
  cx: number,
  cy: number,
  pts: readonly Pt[],
  lightAngle: number,
  seed: number,
  a: number,
) {
  GL11.glDisable(GL11.GL_TEXTURE_2D);
  GL11.glBlendFunc(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA);
  GL11.glBegin(GL11.GL_TRIANGLES);
  for (let k = 0; k < pts.length; k++) {
    const p0 = pts[k]!;
    const p1 = pts[(k + 1) % pts.length]!;
    const mid = (Math.atan2((p0[1] + p1[1]) / 2 - cy, (p0[0] + p1[0]) / 2 - cx) * 180) / Math.PI;
    const lit = 0.5 + 0.5 * fcos(mid - lightAngle);
    const w = Math.pow(lit, 1.6) * (0.85 + 0.3 * hash(k, seed + 11));
    GL11.glColor4f(
      STONE_LO[0] + (STONE_HI[0] - STONE_LO[0]) * w,
      STONE_LO[1] + (STONE_HI[1] - STONE_LO[1]) * w,
      STONE_LO[2] + (STONE_HI[2] - STONE_LO[2]) * w,
      a,
    );
    GL11.glVertex2f(cx, cy);
    GL11.glVertex2f(p0[0], p0[1]);
    GL11.glVertex2f(p1[0], p1[1]);
  }
  GL11.glEnd();
  GL11.glEnable(GL11.GL_TEXTURE_2D);
}

/** A craggy rock (a chunk, a chip): a dark rim under faceted stone, n corners round (x, y). */
function rock(x: number, y: number, r: number, rot: number, seed: number, a: number, n: number) {
  if (a <= 0.01 || r <= 0.3) return;
  const pts: Pt[] = [];
  const rim: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const ang = rot + (k * 360) / n + (hash(k, seed) - 0.5) * 30;
    const rr = r * (0.62 + 0.5 * hash(k, seed + 7));
    pts.push([x + fcos(ang) * rr, y + fsin(ang) * rr]);
    rim.push([x + fcos(ang) * rr * 1.12, y + fsin(ang) * rr * 1.12]);
  }
  stoneFill(x, y, rim, STONE_DARK, STONE_SIDE, a);
  stoneFacets(x, y, pts, 150 + rot * 0.2, seed, a);
}

/** Dust spiralling in to the wedge: its start angle and radius, age and life. */
interface Mote {
  a0: number;
  r0: number;
  t: number;
  life: number;
}
/** A rock flying in to its corner of the wedge. */
interface Gather {
  a0: number;
  r0: number;
  k: number;
  delay: number;
  sz: number;
}
/** Grit, or a chunk of the wedge, tumbling off. */
interface Stone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  r: number;
  seed: number;
  t: number;
  life: number;
  chunk: boolean;
}
interface Ring {
  x: number;
  y: number;
  r: number;
  w: number;
  t: number;
  life: number;
  col: Color;
}

type Phase = 'none' | 'brace' | 'charge' | 'after';

export class MountainRamLook extends Look {
  private phase: Phase = 'none';
  private clock = 0;
  private seed = 0;
  /** The heading, degrees: the facing through the brace, the charge's line after. */
  private f = 0;
  /** How far the brace got (0 to 1) and the charge (0 to 1). */
  private braceU = 0;
  private chargeU = 0;
  private moteAcc = 0;
  private bits: Mote[] = [];
  private gather: Gather[] = [];
  private stones: Stone[] = [];
  private rings: Ring[] = [];
  /** Seconds left of the rebound's scuffing, and its accumulator. */
  private skid = 0;
  private skidAcc = 0;

  constructor(w: LookWorld, fi: number) {
    super(w, ID, fi);
  }

  // The rework's knobs (R.ram), each at the row's look value. The brace's and the charge's times are the rules'
  // (the windup and the dash), so they are not sliders here.
  wedgeSize() {
    return this.knob('wedgeSize', 1, 0.5, 2.5, { label: 'Wedge size', unit: '×', step: 0.05 });
  }
  slabRough() {
    return this.knob('slabRough', RAM_ROUGH, 0, 8, {
      label: 'Slabs out of true (rough stone)',
      unit: 'u',
      step: 0.5,
    });
  }
  dust() {
    return this.knob('dust', 1, 0, 3, { label: 'Dust', unit: '×', step: 0.1 });
  }
  grit() {
    return this.knob('grit', 1, 0, 3, { label: 'Grit chipping off', unit: '×', step: 0.1 });
  }
  chunks() {
    return this.knob('chunks', 1, 0, 3, { label: 'Chunks at the blow', unit: '×', step: 0.1 });
  }
  rebound() {
    return this.knob('rebound', 1, 0, 2, {
      label: 'Rebound off the hull (dust as it is thrown back)',
      unit: '×',
      step: 0.05,
    });
  }
  /** The mod's units to ours: a cultivator's, times Overall size. */
  S() {
    return SHIP * this.big('size');
  }
  private smoke(at: Vec, vx: number, vy: number, size: number, op: number, dur: number) {
    this.w.particles.addSmokeParticle(
      { x: at.x, y: at.y },
      { x: vx, y: vy },
      size,
      op,
      dur,
      DUST_SMOKE,
      () => this.R(),
    );
  }
  /** The wedge's centre, and its point (u). */
  private centre(): Vec {
    const at = this.loc();
    const d = RAM_CENTRE * this.S();
    return { x: at.x + fcos(this.f) * d, y: at.y + fsin(this.f) * d };
  }
  private tip(): Vec {
    const at = this.loc();
    const d = (RAM_CENTRE + RAM_TIP * this.wedgeSize()) * this.S();
    return { x: at.x + fcos(this.f) * d, y: at.y + fsin(this.f) * d };
  }

  /** The brace begins: the dust and the rocks that will make the wedge. */
  private beginBrace() {
    this.phase = 'brace';
    this.seed = this.R() * 100;
    this.braceU = 0;
    this.chargeU = 0;
    this.moteAcc = 0;
    this.bits = [];
    this.gather = [];
    this.skid = 0;
    for (let i = 0; i < 12; i++)
      this.gather.push({
        a0: this.R() * 360,
        r0: 55 + this.R() * 45,
        k: i,
        delay: this.R() * 0.25,
        sz: 2.5 + this.R() * 2,
      });
  }

  onEvent(e: RtEvent) {
    if (e.kind === 'windup' && e.art === ID && e.fighter === this.fi) {
      this.f = this.facing();
      this.beginBrace();
    } else if (e.kind === 'dash' && e.fighter === this.fi && this.fighter.dash?.art === ID) {
      // the push-off: dust thrown back, a ring at the feet, and it goes
      const d = this.fighter.dash;
      this.f = (Math.atan2(d.y1 - d.y0, d.x1 - d.x0) * 180) / Math.PI;
      if (this.phase !== 'brace') this.beginBrace();
      this.phase = 'charge';
      this.braceU = 1;
      const S = this.S();
      const at = this.loc();
      const back = { x: at.x - fcos(this.f) * 8 * S, y: at.y - fsin(this.f) * 8 * S };
      const L = this.big('launch');
      for (let i = 0; i < Math.round(10 * L * this.dust()); i++) {
        const a = this.f + 180 + (this.R() - 0.5) * 80;
        const sp = (60 + this.R() * 140) * S;
        this.smoke(
          back,
          fcos(a) * sp,
          fsin(a) * sp,
          (18 + this.R() * 16) * S,
          0.35,
          0.8 + this.R() * 0.5,
        );
      }
      this.rings.push({
        x: at.x - fcos(this.f) * 10 * S,
        y: at.y - fsin(this.f) * 10 * S,
        r: 36 * S,
        w: 6 * S,
        t: 0,
        life: 0.6,
        col: EARTH_DUST,
      });
    } else if (e.kind === 'hit' && e.art === ID && e.by === this.fi) {
      // the blow: the flash, the wedge shatters, and it is thrown back
      const S = this.S();
      const H = this.big('hit');
      const at = { x: e.x * U, y: e.y * U };
      const a = e.angle;
      const P = this.w.particles;
      P.spawnExplosion(at, null, COLOUR, 150 * S * BLAST * H, 0.45, () => this.R());
      P.addHitParticle(at, null, 200 * S * BLAST * H, 1, 0.18, Color.WHITE);
      P.addSmoothParticle(at, null, 260 * S * BLAST * H, 0.6, 0.35, COLOUR);
      for (let i = 0; i < 18; i++) {
        const s = a + (this.R() - 0.5) * 2.2;
        const sp = (200 + this.R() * 300) * S;
        P.addHitParticle(
          at,
          { x: Math.cos(s) * sp, y: Math.sin(s) * sp },
          (6 + this.R() * 6) * S * BLAST * H,
          1,
          0.3 + this.R() * 0.3,
          COLOUR,
        );
      }
      this.f = (a * 180) / Math.PI;
      this.shatter(this.tip(), 1);
      this.shake(2 * Math.sqrt(H), 0.22);
      this.phase = 'after';
      this.skid = 0.45 * this.big('linger');
      this.skidAcc = 0;
    } else if (
      (e.kind === 'break' || e.kind === 'cancel') &&
      e.art === ID &&
      e.fighter === this.fi &&
      this.phase === 'brace'
    ) {
      // a brace broken off: what of the wedge had gathered crumbles where it stands
      if (this.braceU > 0.25) this.shatter(this.centre(), 0.3 * this.braceU);
      this.phase = 'after';
    }
  }

  /** The wedge breaks (power 1 on a blow, less where a charge runs out): chunks, dust, a shock ring. */
  private shatter(at: Vec, power: number) {
    const S = this.S();
    const K = this.big('hit');
    const f = this.f;
    const n = Math.round((3 + 6 * power) * this.chunks() * Math.max(0.4, DETAIL.k));
    for (let i = 0; i < n; i++) {
      // chunks thrown off to the sides of the blow and back, tumbling
      const a = f + 180 + (this.R() < 0.5 ? -1 : 1) * (40 + this.R() * 100);
      const sp = (80 + this.R() * 200) * (0.5 + 0.5 * power) * S * K;
      this.stones.push({
        x: at.x,
        y: at.y,
        vx: fcos(a) * sp,
        vy: fsin(a) * sp,
        rot: this.R() * 360,
        spin: (this.R() - 0.5) * 500,
        r: (4 + this.R() * 5) * (0.7 + 0.3 * power) * S * this.wedgeSize(),
        seed: 40 + i * 3.1 + this.seed,
        t: 0,
        life: (1.4 + this.R() * 0.8) * this.big('linger'),
        chunk: true,
      });
    }
    for (let i = 0; i < Math.round((14 * power + 4) * this.dust()); i++) {
      // the dust of it
      const a = this.R() * 360;
      const sp = (30 + this.R() * 110) * S * K;
      this.smoke(
        at,
        fcos(a) * sp,
        fsin(a) * sp,
        (24 + this.R() * 30 * power) * S * RING * K,
        0.4,
        1.4 + this.R() * 0.8,
      );
    }
    if (power < 1) this.w.particles.addHitParticle(at, null, 60 * S, 0.8, 0.15, EARTH_GOLD);
    this.rings.push({
      x: at.x,
      y: at.y,
      r: (70 + 60 * power) * S * RING * K,
      w: 6 * S * K,
      t: 0,
      life: 0.9,
      col: EARTH_GOLD,
    });
  }

  step(amount: number) {
    this.clock += amount;
    const fi = this.fighter;
    const S = this.S();
    if (this.phase === 'brace') {
      const c = fi.cast;
      if (c && c.art === ID && c.basic === undefined && fi.alive) {
        this.f = this.facing();
        const u = clamp(c.t / Math.max(0.01, c.windup));
        this.braceU = u;
        // dust drawn in, more and more as the brace runs out
        this.moteAcc += (6 + 40 * M.ramp(u)) * amount * this.dust() * DETAIL.k;
        while (this.moteAcc >= 1) {
          this.moteAcc -= 1;
          this.bits.push({
            a0: this.R() * 360,
            r0: 50 + this.R() * 60,
            t: 0,
            life: 0.3 + this.R() * 0.2,
          });
        }
      } else if (fi.dash?.art !== ID) {
        // gone without a release or a break (it fell): the wedge crumbles
        if (this.braceU > 0.25) this.shatter(this.centre(), 0.3 * this.braceU);
        this.phase = 'after';
      }
    } else if (this.phase === 'charge') {
      const d = fi.dash;
      if (d && d.art === ID) {
        const u = clamp(d.t / Math.max(0.01, d.seconds));
        this.chargeU = u;
        const tip = this.tip();
        const ux = fcos(this.f);
        const uy = fsin(this.f);
        if (this.R() < (10 + 40 * u) * amount * this.grit() * DETAIL.k) {
          // grit chipping off the wedge, thrown back and out
          const side = this.R() < 0.5 ? -1 : 1;
          const a = this.f + 180 + side * (30 + this.R() * 50);
          const sp = (60 + this.R() * 120) * S;
          const sz = (1.5 + this.R() * 2.5) * S * this.wedgeSize();
          this.stones.push({
            x: tip.x - ux * 14 * S,
            y: tip.y - uy * 14 * S,
            vx: fcos(a) * sp,
            vy: fsin(a) * sp,
            rot: this.R() * 360,
            spin: (this.R() - 0.5) * 600,
            r: sz,
            seed: sz * 13 + this.R() * 50,
            t: 0,
            life: 0.6 + this.R() * 0.5,
            chunk: false,
          });
        }
        if (this.R() < 18 * amount * this.dust() * DETAIL.k) {
          // dust streaming out behind the shoulders
          const side = this.R() < 0.5 ? -1 : 1;
          const a = this.f + 180 + side * (20 + this.R() * 40);
          const sp = (30 + this.R() * 60) * S;
          const p = this.loc();
          this.smoke(
            { x: p.x + uy * side * 10 * S, y: p.y - ux * side * 10 * S },
            fcos(a) * sp,
            fsin(a) * sp,
            (14 + this.R() * 14) * S,
            0.28,
            0.9 + this.R() * 0.5,
          );
        }
      } else {
        // nothing met: the wedge crumbles where the charge runs out
        this.shatter(this.tip(), 0.45);
        this.phase = 'after';
      }
    }
    if (this.skid > 0) {
      // thrown back off the foe: dust scuffed up at the feet, thrown on the way it charged
      this.skid -= amount;
      const sp0 = Math.hypot(fi.vx, fi.vy);
      this.skidAcc += 40 * amount * this.rebound() * DETAIL.k * Math.min(1, sp0 / 2);
      const p = this.loc();
      while (this.skidAcc >= 1) {
        this.skidAcc -= 1;
        const side = this.R() < 0.5 ? -1 : 1;
        const a = this.f + side * (25 + this.R() * 55);
        const sp = (30 + this.R() * 70) * S;
        this.smoke(
          {
            x: p.x + fsin(this.f) * side * 8 * S + fcos(this.f) * 6 * S,
            y: p.y - fcos(this.f) * side * 8 * S + fsin(this.f) * 6 * S,
          },
          fcos(a) * sp,
          fsin(a) * sp,
          (10 + this.R() * 12) * S,
          0.3,
          0.7 + this.R() * 0.4,
        );
      }
    }
    // what flies: the dust motes, the grit, the chunks (drag, no gravity: seen from above), the rings
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!;
      b.t += amount;
      if (b.t > b.life) this.bits.splice(i, 1);
    }
    const drag = Math.pow(0.3, amount);
    for (let i = this.stones.length - 1; i >= 0; i--) {
      const g = this.stones[i]!;
      g.t += amount;
      g.x += g.vx * amount;
      g.y += g.vy * amount;
      g.vx *= drag;
      g.vy *= drag;
      g.rot += g.spin * amount;
      if (g.chunk) g.spin *= Math.pow(0.6, amount);
      if (g.t > g.life) this.stones.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.t += amount;
      if (r.t > r.life) this.rings.splice(i, 1);
    }
    if (
      this.phase === 'after' &&
      this.skid <= 0 &&
      this.stones.length === 0 &&
      this.rings.length === 0 &&
      this.bits.length === 0
    )
      this.phase = 'none';
  }

  busy() {
    return this.phase !== 'none';
  }

  draw(a: number, below: boolean) {
    if (this.phase === 'none') return;
    const f = this.f;
    if (below) {
      // on the ground: the grit, the chunks tumbling off (fading at the end), the rings across the line
      for (const g of this.stones) {
        const u = g.t / g.life;
        if (g.chunk) {
          const fade = u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35;
          M.blob(g.x, g.y, g.r * 3, g.r * 3, 0, EARTH_GOLD, 0.15 * fade * (1 - u) * a);
          rock(g.x, g.y, g.r, g.rot, g.seed, fade * a, 7);
        } else {
          const fade = 1 - Math.max(0, (u - 0.6) / 0.4);
          rock(g.x, g.y, g.r, g.rot, g.seed, fade * a, 4);
        }
      }
      for (const r of this.rings) {
        // upright rings across the line, rolling out and settling
        const u = r.t / r.life;
        const q = 1 - Math.pow(1 - u, 4);
        M.ring(
          r.x,
          r.y,
          f,
          r.r * (0.2 + 0.8 * q),
          0.32,
          Math.max(1, r.w * (1 - q)),
          r.col,
          (1 - u) * 0.9 * a,
        );
      }
      return;
    }
    const S = this.S();
    const ux = fcos(f);
    const uy = fsin(f);
    const c0 = this.centre();
    const cx = c0.x;
    const cy = c0.y;
    const k = this.wedgeSize() * S;
    const rough = this.slabRough();
    // corner i of the two slabs (0-5 the left one, 6-11 the right), each a little out of true
    const corner = (i: number): Pt => {
      const w = RAM_SLABS[i < 6 ? 0 : 1][i % 6]!;
      const ja = (hash(i, this.seed) - 0.5) * 2 * rough;
      const jc = (hash(i, this.seed + 3) - 0.5) * 2 * rough;
      return [
        cx + (ux * (w[0] + ja) - uy * (w[1] + jc)) * k,
        cy + (uy * (w[0] + ja) + ux * (w[1] + jc)) * k,
      ];
    };
    const G = this.big('gather');
    for (const b of this.bits) {
      // dust spiralling in to the wedge (Three Peaks' forming dust)
      const u = b.t / b.life;
      const q = u * u;
      const r = b.r0 * (1 - q) * S * G;
      const ang = b.a0 + 70 * u;
      M.blob(
        cx + fcos(ang) * r,
        cy + fsin(ang) * r,
        (6 + 6 * q) * S * 1.6, // dust, not stone: kept big enough to see
        4 * S * 1.6,
        ang + 90,
        q > 0.6 ? EARTH_GOLD : EARTH_DUST,
        Math.min(1, u * 3) * 0.9 * a,
      );
    }
    if (this.phase !== 'brace' && this.phase !== 'charge') return;
    const u = this.phase === 'brace' ? this.braceU : 1;
    const shape = M.out((u - 0.25) / 0.45);
    const grow = this.phase === 'brace' ? M.pop((u - 0.55) / 0.45, 0.14) : 1;
    if (u < 1) {
      // the glint
      const g = (10 + 14 * M.out(u / 0.35)) * S;
      M.blob(
        cx,
        cy,
        g,
        g,
        0,
        EARTH_GOLD,
        0.9 * M.out(u / 0.35) * (1 - Math.max(0, (u - 0.5) / 0.4)) * a,
      );
    }
    for (const g of this.gather) {
      // the rocks flying in to their corners
      const v = clamp((u - g.delay) / 0.6);
      if (v >= 1) continue;
      const c = corner(g.k);
      const ang = g.a0 + 120 * v;
      const rr = g.r0 * (1 - M.ramp(v, 2)) * S * G;
      rock(
        c[0] + fcos(ang) * rr,
        c[1] + fsin(ang) * rr,
        g.sz * (0.6 + 0.6 * v) * S,
        g.a0 + 300 * v,
        g.k + this.seed,
        Math.min(1, v * 4) * a,
        5,
      );
    }
    const al = clamp((u - 0.2) / 0.3) * a;
    const s = 0.15 + 0.35 * shape + 0.5 * grow;
    if (al <= 0.01) return;
    const charge = this.phase === 'charge' ? this.chargeU : 0;
    M.blob(cx, cy, 80 * k * s, 60 * k * s, f, EARTH_GOLD, al * (0.12 + 0.25 * charge));
    for (let sl = 0; sl < 2; sl++) {
      // the two slabs of the V, each its own faceted block of stone
      const pts: Pt[] = [];
      const rim: Pt[] = [];
      let mx = 0;
      let my = 0;
      for (let i = 0; i < 6; i++) {
        const c = corner(sl * 6 + i);
        const px = cx + (c[0] - cx) * s;
        const py = cy + (c[1] - cy) * s;
        pts.push([px, py]);
        rim.push([px - ux * 3 * k, py - uy * 3 * k]);
        mx += px / 6;
        my += py / 6;
      }
      stoneFill(mx - ux * 3 * k, my - uy * 3 * k, rim, STONE_DARK, STONE_SIDE, al); // its depth, under and behind
      stoneFacets(mx, my, pts, f + 150, this.seed + sl * 5, al);
      // a gold vein of Qi down the slab's length, breathing
      const p0 = pts[0]!;
      const p2 = pts[2]!;
      const p3 = pts[3]!;
      const p5 = pts[5]!;
      M.line(
        [
          [(p0[0] + p5[0]) / 2, (p0[1] + p5[1]) / 2],
          [mx + (hash(sl, this.seed) - 0.5) * 3 * S, my],
          [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2],
        ],
        Math.max(0.6, 0.8 * k * 2),
        EARTH_GOLD,
        al * (0.45 + 0.4 * u) * (0.75 + 0.25 * Math.sin(this.clock * 9 + sl)),
        false,
      );
    }
    const tp = corner(0);
    const tx = cx + (tp[0] - cx) * s;
    const ty = cy + (tp[1] - cy) * s;
    M.blob(tx, ty, 30 * k * s, 18 * k * s, f, EARTH_GOLD, al * (0.2 + 0.6 * charge)); // the point of the V, hot as it drives
  }
}
