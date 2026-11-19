// The real-time fight drawn (plan.md, R0): the arena, the figures, the camera and the four looks,
// carried over from the mod's Technique Studio as a starting point (Jan, 2026-11-18) and redrawn
// for the ground. It reads the fight's state and the events of each step and draws; it never
// changes the fight. Every effect is a slot from the pools in fx.ts, so a frame creates nothing.
//
// The looks keep the Studio's settled beats (docs/atlas/STYLE-MOTION.md in the mod): a heavy windup
// that flows straight into the release, a punch at the release and at the landing, nothing appearing
// at once, impacts that settle over a second or two, and harm left on the foe (rime, burns, a cut).
// No hit-stop and no screen flashes: impact is shown on the spot.
import { Container, Graphics, Sprite, Texture, type Application } from 'pixi.js';
import { RT_ARTS, RT_BODY } from '../../content/realtime.ts';
import type { RtEvent, RtFight, RtFighter } from '../../core/realtime/fight.ts';
import { ALIGN, FxPool, GROW_OUT, makeAtlas, type FxAtlas } from './fx.ts';

const ICE = 0x96d2ff;
const ICE_PALE = 0xdcfbff;
const ICE_DEEP = 0x3c82d2;
const FIRE_HOT = 0xffe7a0;
const FIRE = 0xff8a2a;
const FIRE_DEEP = 0xc2341a;
const SMOKE = 0x2a2622;
const METAL = 0xe8f0ff;
const METAL_TINT = 0xa8c8ff;
const WATER = 0x5ab8ff;

const SIDE_COLOURS = [
  { robe: 0xd8dde6, trim: 0x4fb3a5, aura: 0x7fe0d0 },
  { robe: 0x6b2730, trim: 0xd9a441, aura: 0xff7a6a },
];

interface Figure {
  root: Container;
  body: Graphics;
  bars: Container;
  barBack: Sprite;
  barShield: Sprite;
  barHp: Sprite;
  flash: number;
  fade: number;
}

const tau = Math.PI * 2;

export class RtScene {
  readonly world = new Container();
  private readonly floor = new Graphics();
  private readonly figures: Figure[] = [];
  private readonly figureLayer = new Container();
  readonly glow: FxPool;
  readonly smoke: FxPool;
  private readonly atlas: FxAtlas;
  private readonly shotWas: boolean[] = [];
  private fight: RtFight | null = null;
  /** Camera: zoom over the arena's fit, the point it follows, and a small kick that settles. */
  /** How big the looks draw, over the body's true scale (the launcher's Look size slider). */
  lookScale = 2;
  zoom = 1;
  private camScale = 0;
  private camX = 0;
  private camY = 0;
  focus = -1;
  private kickX = 0;
  private kickY = 0;
  private t = 0;
  private rnd = 1;

  constructor(
    private readonly app: Application,
    poolSize = 6000,
  ) {
    this.atlas = makeAtlas();
    this.smoke = new FxPool(this.atlas, Math.floor(poolSize / 3), 'normal');
    this.glow = new FxPool(this.atlas, poolSize, 'add');
    this.world.addChild(this.floor, this.smoke.container, this.figureLayer, this.glow.container);
    app.stage.addChild(this.world);
  }

  private k(reach: number): number {
    return Math.sqrt(reach) * this.lookScale;
  }

  /** A cheap seeded-free jitter for looks only (the fight's rolls never come from here). */
  private r(): number {
    this.rnd = (this.rnd * 16807) % 2147483647;
    return this.rnd / 2147483647;
  }

  load(fight: RtFight, focus: number) {
    this.fight = fight;
    this.focus = focus;
    this.zoom = 1;
    this.camScale = 0;
    this.camX = 0;
    this.camY = 0;
    this.glow.clear();
    this.smoke.clear();
    this.shotWas.length = 0;
    for (const f of this.figures) f.root.destroy({ children: true });
    this.figures.length = 0;
    this.drawFloor(fight);
    for (const f of fight.fighters) this.figures.push(this.makeFigure(f));
  }

  private drawFloor(fight: RtFight) {
    const g = this.floor;
    g.clear();
    const R = fight.radius;
    if (fight.map === 'ground') {
      g.circle(0, 0, R + 30).fill({ color: 0x15130f });
      g.circle(0, 0, R).fill({ color: 0x24211b });
      // Flagstones: a grid sized to the arena, so a valley's stones are boulders' worth apart.
      const step = Math.max(2, R / 14);
      for (let x = -R; x <= R; x += step) {
        const h = Math.sqrt(Math.max(0, R * R - x * x));
        g.moveTo(x, -h).lineTo(x, h);
      }
      for (let y = -R; y <= R; y += step) {
        const w = Math.sqrt(Math.max(0, R * R - y * y));
        g.moveTo(-w, y).lineTo(w, y);
      }
      g.stroke({ color: 0x302b23, width: step * 0.04 });
      g.circle(0, 0, R).stroke({ color: 0x8a7a5a, width: R * 0.006, alpha: 0.7 });
    } else {
      g.circle(0, 0, R + 30).fill({ color: 0x0c1626 });
      g.circle(0, 0, R).fill({ color: 0x122238 });
      g.circle(0, 0, R).stroke({ color: 0x9ec6ff, width: R * 0.005, alpha: 0.35 });
    }
    // The retreat edge, dashed.
    const dashes = 72;
    for (let i = 0; i < dashes; i += 2) {
      const a0 = (i / dashes) * tau;
      const a1 = ((i + 1) / dashes) * tau;
      g.moveTo(Math.cos(a0) * R, Math.sin(a0) * R).arc(0, 0, R, a0, a1);
    }
    g.stroke({ color: 0xe8d9b0, width: R * 0.004, alpha: 0.5 });
  }

  private makeFigure(f: RtFighter): Figure {
    const col = SIDE_COLOURS[f.side % 2]!;
    const root = new Container();
    const body = new Graphics();
    const r = RT_BODY.radius;
    // Top-down: robe skirt, shoulders, head, and the sword in the right hand (facing +x).
    body.ellipse(-0.05, 0, r * 0.95, r * 1.05).fill({ color: col.robe });
    body.ellipse(0, 0, r * 0.55, r * 0.95).fill({ color: col.trim, alpha: 0.85 });
    body.circle(0.06, 0, r * 0.42).fill({ color: 0x1b1612 });
    body
      .moveTo(0.1, r * 0.75)
      .lineTo(r * 2.4, r * 0.55)
      .stroke({ color: 0xdfe8f0, width: 0.06 });
    root.addChild(body);
    const bars = new Container();
    const barBack = new Sprite(Texture.WHITE);
    const barShield = new Sprite(Texture.WHITE);
    const barHp = new Sprite(Texture.WHITE);
    barBack.tint = 0x000000;
    barBack.alpha = 0.5;
    barShield.tint = 0x8fd3ff;
    barHp.tint = f.side === 0 ? 0x6fe0b0 : 0xff6a5a;
    for (const s of [barBack, barShield, barHp]) {
      s.anchor.set(0, 0.5);
      bars.addChild(s);
    }
    this.figureLayer.addChild(root, bars);
    return { root, body, bars, barBack, barShield, barHp, flash: 0, fade: 1 };
  }

  /** Spawns the effects for one step's events. Called after every fixed step. */
  onEvents(events: readonly RtEvent[]) {
    const fight = this.fight;
    if (!fight) return;
    for (const e of events) {
      switch (e.kind) {
        case 'release':
          this.release(fight, e);
          break;
        case 'hit':
          this.hit(fight, e);
          break;
        case 'pop':
          this.pop(fight, e.rune, e.x, e.y);
          break;
        case 'dash':
          this.dashBurst(fight.fighters[e.fighter]!);
          break;
        case 'fall': {
          const f = fight.fighters[e.fighter]!;
          for (let i = 0; i < 18; i++) {
            const a = this.r() * tau;
            this.smoke
              .emit('puff', f.x, f.y)
              .vel(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 2)
              .last(1.6, 0.1)
              .size(0.6, 2.2)
              .alpha(0.4)
              .color(SMOKE);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  // ── Releases ────────────────────────────────────────────────────────────────

  private release(fight: RtFight, e: Extract<RtEvent, { kind: 'release' }>) {
    const f = fight.fighters[e.fighter]!;
    const k = this.k(f.reach);
    const ux = Math.cos(e.angle);
    const uy = Math.sin(e.angle);
    if (e.art === 'ice-shard') {
      // The muzzle burst: a white core, a star leaning down the line, a cone of grit, a breath of
      // mist, a small upright puff ring, and the circle kicked back and shrinking away.
      const x = e.x;
      const y = e.y;
      this.glow
        .emit('core', x, y)
        .last(0.12, 0)
        .size(0.9 * k, 1.4 * k)
        .alpha(1)
        .color(0xffffff);
      this.glow
        .emit('star', x + ux * 0.3, y + uy * 0.3)
        .last(0.16, 0)
        .size(0.9 * k, 1.3 * k)
        .turn(e.angle)
        .stretch(1.8)
        .color(ICE_PALE);
      for (let i = 0; i < 14; i++) {
        const a = e.angle + (this.r() - 0.5) * 0.7;
        const v = (6 + this.r() * 10) * k;
        this.glow
          .emit('chip', x, y)
          .vel(Math.cos(a) * v, Math.sin(a) * v, 6)
          .last(0.35 + this.r() * 0.2, 0)
          .size(0.1 * k, 0.04)
          .turn(this.r() * tau, 8)
          .color(ICE_PALE, ICE);
      }
      for (let i = 0; i < 4; i++) {
        const a = e.angle + (this.r() - 0.5) * 0.9;
        this.smoke
          .emit('puff', x, y)
          .vel(Math.cos(a) * 3 * k, Math.sin(a) * 3 * k, 3)
          .last(0.9, 0.1)
          .size(0.4 * k, 1.4 * k)
          .alpha(0.35)
          .color(0xcfe8ff);
      }
      this.glow
        .emit('ring', x, y)
        .last(0.32, 0)
        .size(0.3 * k, 1.5 * k)
        .alpha(0.7)
        .color(ICE_PALE)
        .flag(GROW_OUT);
      this.glow
        .emit('rune', x - ux * 0.2, y - uy * 0.2)
        .vel(-ux * 3 * k, -uy * 3 * k, 6)
        .last(0.3, 0)
        .size(1.4 * k, 0.6 * k)
        .alpha(0.8)
        .turn(this.t * 2)
        .color(ICE);
      this.kick(f, -ux * 0.06, -uy * 0.06);
    } else if (e.art === 'crescent') {
      // The cut leaves: a bright arc from the shoulder, sparks off the edge, a push of air.
      const s = 1 + e.hold;
      this.glow
        .emit('core', e.x, e.y)
        .last(0.1, 0)
        .size(0.7 * k * s, 1.1 * k * s)
        .color(0xffffff);
      for (let i = 0; i < 8 + Math.floor(e.hold * 10); i++) {
        const a = e.angle + (this.r() - 0.5) * 1.6;
        const v = (5 + this.r() * 8) * k;
        this.glow
          .emit('streak', e.x, e.y)
          .vel(Math.cos(a) * v, Math.sin(a) * v, 5)
          .last(0.25, 0)
          .size(0.35 * k, 0.1)
          .stretch(1)
          .flag(ALIGN)
          .color(METAL, METAL_TINT);
      }
      this.smoke
        .emit('puff', e.x + ux * 0.6, e.y + uy * 0.6)
        .vel(ux * 4 * k, uy * 4 * k, 4)
        .last(0.5, 0.1)
        .size(0.6 * k, 1.6 * k * s)
        .alpha(0.18)
        .color(0xd8e4f0);
    } else if (e.art === 'kindling-ring') {
      // The release: a white disc, a flare, two rings rolling out and slowing, motes and sparks.
      const R = RT_ARTS['kindling-ring'].range * f.reach;
      this.glow
        .emit('core', f.x, f.y)
        .last(0.08, 0)
        .size(1.6 * k, 2.2 * k)
        .color(0xffffff);
      this.glow
        .emit('dot', f.x, f.y)
        .last(0.25, 0)
        .size(2.5 * k, 4 * k)
        .alpha(0.8)
        .color(FIRE_HOT, FIRE);
      this.glow
        .emit('ring', f.x, f.y)
        .last(0.6, 0)
        .size(0.6, R * 1.6)
        .alpha(0.8)
        .color(FIRE_HOT, FIRE_DEEP)
        .flag(GROW_OUT);
      this.glow
        .emit('ring', f.x, f.y)
        .last(0.6, 0)
        .size(0.6, R)
        .alpha(0.6)
        .color(0xffffff, FIRE)
        .flag(GROW_OUT);
      for (let i = 0; i < 40; i++) {
        const a = this.r() * tau;
        const v = (3 + this.r() * 9) * k;
        this.glow
          .emit(i % 3 ? 'dot' : 'chip', f.x, f.y)
          .vel(Math.cos(a) * v, Math.sin(a) * v, 4)
          .last(0.4 + this.r() * 0.5, 0)
          .size(0.18 * k, 0.04)
          .color(FIRE_HOT, FIRE_DEEP)
          .turn(this.r() * tau, 6);
      }
    }
  }

  // ── Hits: harm shown on the foe ─────────────────────────────────────────────

  private hit(fight: RtFight, e: Extract<RtEvent, { kind: 'hit' }>) {
    const target = fight.fighters[e.fighter]!;
    const by = fight.fighters[e.by]!;
    const k = this.k(by.reach);
    const ux = Math.cos(e.angle);
    const uy = Math.sin(e.angle);
    const fig = this.figures[e.fighter];
    if (fig) fig.flash = 1;
    if (e.art === 'ice-shard') {
      // A white core, a two-stage star leaning the way it flew, the sliver breaking into three
      // shards that skid off, grit sprayed back off the face, a puff of mist. The rime comes after
      // (drawn while the chill holds).
      this.glow
        .emit('core', e.x, e.y)
        .last(0.08, 0)
        .size(1 * k, 1.6 * k)
        .color(0xffffff);
      this.glow
        .emit('star', e.x, e.y)
        .last(0.14, 0)
        .size(1 * k, 1.6 * k)
        .turn(e.angle)
        .stretch(1.8)
        .color(ICE_PALE);
      this.glow
        .emit('star', e.x, e.y)
        .last(0.4, 0.1)
        .size(1.2 * k, 2 * k)
        .turn(e.angle + 0.8)
        .alpha(0.6)
        .color(ICE);
      for (let i = 0; i < 3; i++) {
        const a = e.angle + (i - 1) * 0.9 + (this.r() - 0.5) * 0.3;
        const v = (5 + this.r() * 4) * k;
        this.glow
          .emit('shard', e.x, e.y)
          .vel(Math.cos(a) * v, Math.sin(a) * v, 3.5)
          .last(0.9, 0)
          .size(0.45 * k, 0.3 * k)
          .turn(a, (this.r() - 0.5) * 10)
          .color(ICE_PALE, ICE_DEEP);
      }
      for (let i = 0; i < 16; i++) {
        const a = e.angle + Math.PI + (this.r() - 0.5) * 1.8;
        const v = (3 + this.r() * 8) * k;
        this.glow
          .emit('chip', e.x, e.y)
          .vel(Math.cos(a) * v, Math.sin(a) * v, 5)
          .last(0.4 + this.r() * 0.4, 0)
          .size(0.09 * k, 0.03)
          .turn(this.r() * tau, 10)
          .color(ICE_PALE, ICE);
      }
      this.smoke
        .emit('puff', e.x, e.y)
        .vel(ux * 0.6, uy * 0.6, 1)
        .last(1.4, 0.1)
        .size(0.6 * k, 2 * k)
        .alpha(0.4)
        .color(0xe0f4ff);
      this.kick(target, ux * 0.08, uy * 0.08);
    } else if (e.art === 'crescent') {
      // Metal: a cut drawn across the foe, a spray of sparks along the cut's way, a glow that hangs.
      const across = e.angle + Math.PI / 2 + (this.r() - 0.5) * 0.6;
      this.glow
        .emit('streak', target.x, target.y)
        .last(0.5, 0)
        .size(1.6 * k, 1.8 * k)
        .turn(across)
        .stretch(1)
        .color(0xffffff, METAL_TINT);
      this.glow
        .emit('core', e.x, e.y)
        .last(0.1, 0)
        .size(0.8 * k, 1.3 * k)
        .color(0xffffff);
      for (let i = 0; i < 18; i++) {
        const a = e.angle + (this.r() - 0.5) * 1.2;
        const v = (6 + this.r() * 12) * k;
        this.glow
          .emit('streak', e.x, e.y)
          .vel(Math.cos(a) * v, Math.sin(a) * v, 5)
          .last(0.3 + this.r() * 0.3, 0)
          .size(0.3 * k, 0.08)
          .stretch(1)
          .flag(ALIGN)
          .color(0xfff4d8, 0xff9a40);
      }
      for (let i = 0; i < 6; i++) {
        const a = e.angle + (this.r() - 0.5) * 0.8;
        this.smoke
          .emit('puff', target.x, target.y)
          .vel(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 2)
          .last(1.2, 0.1)
          .size(0.2 * k, 0.7 * k)
          .alpha(0.5)
          .color(0x7a1010);
      }
      this.glow
        .emit('dot', e.x, e.y)
        .last(1.2, 0.05)
        .size(1.2 * k, 1.6 * k)
        .alpha(0.35)
        .color(METAL_TINT);
      this.kick(target, ux * 0.1, uy * 0.1);
    } else if (e.art === 'kindling-ring') {
      this.glow
        .emit('core', target.x, target.y)
        .last(0.1, 0)
        .size(1.1 * k, 1.6 * k)
        .color(0xffffff);
      this.kick(target, ux * 0.06, uy * 0.06);
    }
  }

  // ── The Kindling Ring's pillars ─────────────────────────────────────────────

  private pop(fight: RtFight, rune: number, x: number, y: number) {
    const r = fight.runes[rune]!;
    const owner = fight.fighters[r.owner]!;
    const k = this.k(owner.reach);
    // The foot: a white flash, a warm light that hangs, sparks thrown out, a scorch left behind.
    this.glow
      .emit('core', x, y)
      .last(0.08, 0)
      .size(1.4 * k, 2 * k)
      .color(0xffffff);
    this.glow
      .emit('dot', x, y)
      .last(0.6, 0.05)
      .size(3 * k, 3.6 * k)
      .alpha(0.7)
      .color(FIRE_HOT, FIRE_DEEP);
    for (let i = 0; i < 20; i++) {
      const a = this.r() * tau;
      const v = (3 + this.r() * 9) * k;
      this.glow
        .emit('chip', x, y)
        .vel(Math.cos(a) * v, Math.sin(a) * v, 3)
        .last(0.5 + this.r() * 0.5, 0)
        .size(0.1 * k, 0.03)
        .turn(this.r() * tau, 9)
        .color(FIRE_HOT, FIRE_DEEP);
    }
    if (fight.map === 'ground')
      this.smoke
        .emit('dot', x, y)
        .last(5, 0.02)
        .size(r.radius * 1.4, r.radius * 1.6)
        .alpha(0.55)
        .color(0x0a0806);
  }

  private dashBurst(f: RtFighter) {
    const k = this.k(f.reach);
    this.glow
      .emit('ring', f.x, f.y)
      .last(0.5, 0)
      .size(0.4 * k, 2.2 * k)
      .alpha(0.6)
      .color(ICE_PALE, WATER)
      .flag(GROW_OUT);
    for (let i = 0; i < 18; i++) {
      const a = this.r() * tau;
      const v = (2 + this.r() * 5) * k;
      this.glow
        .emit('drop', f.x, f.y)
        .vel(Math.cos(a) * v, Math.sin(a) * v, 4)
        .last(0.5, 0)
        .size(0.12 * k, 0.05)
        .stretch(1)
        .flag(ALIGN)
        .color(ICE_PALE, WATER);
    }
  }

  private kick(f: RtFighter, x: number, y: number) {
    if (f.index !== this.focus) return;
    this.kickX += x * 10;
    this.kickY += y * 10;
  }

  // ── Every frame: what is held, flying or lingering ──────────────────────────

  frame(dt: number) {
    const fight = this.fight;
    if (!fight) return;
    this.t += dt;
    const live = 1 / 60;
    for (const f of fight.fighters) {
      if (!f.alive || f.fled) continue;
      const k = this.k(f.reach);
      const cast = f.cast;
      if (cast) {
        const ux = Math.cos(f.facing);
        const uy = Math.sin(f.facing);
        if (cast.art === 'ice-shard') {
          // The gather: the rune circle in front, born small and dim, taking shape; motes curl in,
          // few then many; over the last third it pulls in tighter and brighter, the heart whitening.
          const q = Math.min(1, cast.t / cast.windup);
          const cx = f.x + ux * 1.1 * k;
          const cy = f.y + uy * 1.1 * k;
          const born = Math.min(1, q / 0.4);
          const tight = q > 0.66 ? 1 - (q - 0.66) * 0.6 : 1;
          this.glow
            .emit('rune', cx, cy)
            .last(live * 1.5, 0)
            .size(1.5 * k * (0.35 + 0.65 * born) * tight)
            .alpha(0.25 + 0.6 * q)
            .turn(this.t * 1.5)
            .stretch(0.45)
            .color(ICE);
          this.glow
            .emit('dot', cx, cy)
            .last(live * 1.5, 0)
            .size(0.6 * k * (0.3 + q))
            .alpha(0.4 + 0.6 * q)
            .color(q > 0.66 ? 0xffffff : ICE_PALE);
          this.glow
            .emit('shard', cx, cy)
            .last(live * 1.5, 0)
            .size(0.5 * k * q, 0.3 * k * q)
            .turn(f.facing)
            .alpha(q)
            .color(q > 0.8 ? 0xffffff : ICE_PALE);
          const rate = 6 + 40 * q ** 2.4;
          if (this.r() < rate * dt) {
            const a = this.r() * tau;
            const d = 1.4 * k;
            this.glow
              .emit('dot', cx + Math.cos(a) * d, cy + Math.sin(a) * d)
              .vel(-Math.cos(a + 0.6) * d * 3, -Math.sin(a + 0.6) * d * 3, 5)
              .last(0.28, 0.2)
              .size(0.15 * k, 0.05)
              .color(ICE_PALE);
          }
        } else if (cast.art === 'crescent') {
          // The hold: the blade drawn back over the shoulder, its light building; it never sits
          // still, swaying as the hold grows, and flows straight into the cut at release.
          const held = Math.max(0, cast.t - cast.windup) / RT_ARTS.crescent.hold!.max;
          const q = Math.min(1, cast.t / cast.windup) * 0.5 + Math.min(1, held) * 0.5;
          const back = f.facing + Math.PI * (0.55 + 0.1 * Math.sin(this.t * 9));
          const bx = f.x + Math.cos(back) * 0.7 * k;
          const by = f.y + Math.sin(back) * 0.7 * k;
          this.glow
            .emit('crescent', bx, by)
            .last(live * 1.5, 0)
            .size(1.2 * k * (0.6 + q * 0.7))
            .turn(back)
            .stretch(0.5)
            .alpha(0.25 + 0.6 * q)
            .color(METAL_TINT);
          this.glow
            .emit('dot', bx, by)
            .last(live * 1.5, 0)
            .size(0.5 * k * (0.5 + q))
            .alpha(0.3 + 0.5 * q)
            .color(0xffffff);
          if (this.r() < (5 + 30 * q) * dt) {
            const a = this.r() * tau;
            this.glow
              .emit('dot', bx + Math.cos(a) * 1.2 * k, by + Math.sin(a) * 1.2 * k)
              .vel(-Math.cos(a) * 3 * k, -Math.sin(a) * 3 * k, 4)
              .last(0.3, 0.2)
              .size(0.12 * k, 0.04)
              .color(METAL);
          }
        } else if (cast.art === 'kindling-ring') {
          // The gather: streaks rushing in from all round, slowing as they arrive; a ball with a
          // white heart swelling; a ring closing on it.
          const q = Math.min(1, cast.t / cast.windup);
          for (let i = 0; i < 3; i++) {
            const a = this.r() * tau;
            const d = (1.5 + this.r() * 1.8) * k;
            this.glow
              .emit('streak', f.x + Math.cos(a) * d, f.y + Math.sin(a) * d)
              .vel(-Math.cos(a) * d * 6, -Math.sin(a) * d * 6, 9)
              .last(0.15, 0.3)
              .size(0.5 * k, 0.2)
              .stretch(1)
              .flag(ALIGN)
              .color(FIRE_HOT, FIRE);
          }
          this.glow
            .emit('dot', f.x, f.y)
            .last(live * 1.5, 0)
            .size(0.4 * k * (1 + 3.5 * q * q))
            .alpha(0.8)
            .color(FIRE_HOT);
          this.glow
            .emit('core', f.x, f.y)
            .last(live * 1.5, 0)
            .size(0.3 * k * (1 + 2 * q))
            .color(0xffffff);
          this.glow
            .emit('ring', f.x, f.y)
            .last(live * 1.5, 0)
            .size(3 * k * (1 - 0.65 * q))
            .alpha(0.3 + 0.5 * q)
            .color(FIRE);
        }
      }
      // The dash: a stream of drops and ribbons of water along the curve, the figure inside the flow.
      if (f.dash) {
        const sp = Math.hypot(f.vx, f.vy);
        for (let i = 0; i < 3; i++) {
          const a = this.r() * tau;
          this.glow
            .emit('drop', f.x + Math.cos(a) * 0.3 * k, f.y + Math.sin(a) * 0.3 * k)
            .vel(-f.vx * 0.15 + Math.cos(a) * 1.5, -f.vy * 0.15 + Math.sin(a) * 1.5, 3)
            .last(0.45, 0)
            .size(0.12 * k, 0.04)
            .flag(ALIGN)
            .color(ICE_PALE, WATER);
        }
        this.glow
          .emit('streak', f.x, f.y)
          .vel(f.vx * 0.05, f.vy * 0.05, 6)
          .last(0.3, 0)
          .size(Math.min(1.5, sp * 0.04) * k, 0.5)
          .stretch(1)
          .flag(ALIGN)
          .alpha(0.5)
          .color(WATER, ICE_DEEP);
        this.smoke
          .emit('puff', f.x, f.y)
          .vel(0, 0, 2)
          .last(0.7, 0.1)
          .size(0.4 * k, 1.2 * k)
          .alpha(0.15)
          .color(0xbfe4ff);
      }
      // Harm left on the foe: rime while chilled, flames licking while burning.
      if (f.chillT > 0) {
        const a = Math.min(1, f.chillT / 0.4);
        this.glow
          .emit('dot', f.x, f.y)
          .last(live * 1.5, 0)
          .size(1.3)
          .alpha(0.35 * a)
          .color(ICE);
        if (this.r() < 10 * dt) {
          const ang = this.r() * tau;
          this.glow
            .emit('star', f.x + Math.cos(ang) * 0.4, f.y + Math.sin(ang) * 0.4)
            .last(0.6, 0.2)
            .size(0.2, 0.35)
            .turn(this.r())
            .alpha(0.7)
            .color(ICE_PALE);
        }
      }
      if (f.burnT > 0 && this.r() < 18 * dt) {
        const ang = this.r() * tau;
        const x = f.x + Math.cos(ang) * 0.35;
        const y = f.y + Math.sin(ang) * 0.35;
        this.glow
          .emit('flame', x, y)
          .vel(Math.cos(ang) * 0.8, Math.sin(ang) * 0.8 - 0.6, 2)
          .last(0.45, 0.2)
          .size(0.35, 0.15)
          .turn(ang + Math.PI / 2)
          .color(FIRE_HOT, FIRE_DEEP);
        if (this.r() < 0.3)
          this.smoke
            .emit('puff', x, y)
            .vel(0, -0.8, 1)
            .last(1.2, 0.2)
            .size(0.2, 0.8)
            .alpha(0.3)
            .color(SMOKE);
      }
    }

    // What flies: shards with their thin cold streak, crescents bowing as they cut, then dissipating.
    for (let i = 0; i < fight.shots.length; i++) {
      const s = fight.shots[i]!;
      const was = this.shotWas[i] ?? false;
      this.shotWas[i] = s.active;
      const owner = fight.fighters[s.owner]!;
      const k = this.k(owner.reach);
      const angle = Math.atan2(s.vy, s.vx);
      if (!s.active) {
        if (was && s.art === 'crescent')
          this.dissipate(s.x, s.y, s.vx, s.vy, angle + s.tilt, s.radius, k);
        continue;
      }
      if (s.art === 'ice-shard') {
        this.glow
          .emit('shard', s.x, s.y)
          .last(live * 1.5, 0)
          .size(0.6 * k, 0.6 * k)
          .turn(angle)
          .color(ICE_PALE);
        this.glow
          .emit('dot', s.x, s.y)
          .last(live * 1.5, 0)
          .size(0.7 * k)
          .alpha(0.5)
          .color(ICE);
        this.glow
          .emit('streak', s.x - Math.cos(angle) * 0.5 * k, s.y - Math.sin(angle) * 0.5 * k)
          .last(0.12, 0)
          .size(1.4 * k, 0.6 * k)
          .turn(angle)
          .stretch(1)
          .alpha(0.5)
          .color(ICE, ICE_DEEP);
        this.glow
          .emit('star', s.x + Math.cos(angle) * 0.3 * k, s.y + Math.sin(angle) * 0.3 * k)
          .last(live * 1.5, 0)
          .size(0.35 * k)
          .turn(this.t * 6)
          .alpha(0.8);
      } else if (s.art === 'crescent') {
        const u = s.t / s.life;
        const w = s.radius * 2.4;
        const rot = angle + s.tilt;
        // Wide side toward the foe; it bows harder as it flies (the seeded bend).
        this.glow
          .emit('crescent', s.x, s.y)
          .last(live * 1.5, 0)
          .size(w * (0.85 + 0.15 * s.bend))
          .turn(rot)
          .stretch(0.55 + 0.25 * s.bend)
          .alpha(0.75)
          .color(METAL_TINT);
        this.glow
          .emit('crescent', s.x, s.y)
          .last(live * 1.5, 0)
          .size(w * 0.9)
          .turn(rot)
          .stretch(0.35)
          .alpha(0.9 - 0.3 * u)
          .color(0xffffff);
        if (this.r() < 0.7) {
          const side = this.r() < 0.5 ? 1 : -1;
          const tx = s.x + Math.cos(rot + side * 1.25) * w * 0.45;
          const ty = s.y + Math.sin(rot + side * 1.25) * w * 0.45;
          this.glow
            .emit('dot', tx, ty)
            .vel(s.vx * 0.1, s.vy * 0.1, 4)
            .last(0.35, 0)
            .size(0.15 * k, 0.04)
            .color(METAL);
        }
      }
    }

    // The Kindling Ring's runes in flight, then their pillars standing toward the camera.
    for (const r of fight.runes) {
      if (!r.active) continue;
      const owner = fight.fighters[r.owner]!;
      const k = this.k(owner.reach);
      if (!r.popped) {
        const flight = RT_ARTS['kindling-ring'].ring!.flight;
        const u = Math.min(1, r.t / flight);
        const e = 1 - (1 - u) ** 3;
        const bob = Math.sin(this.t * 14 + r.pop * 40) * 0.08;
        const x = r.x0 + (r.x - r.x0) * e;
        const y = r.y0 + (r.y - r.y0) * e + bob;
        const white = r.pop - r.t < 0.06 || r.t < 0.05;
        this.glow
          .emit('sigil', x, y)
          .last(live * 1.5, 0)
          .size(0.7 * k)
          .turn(this.t * 3)
          .color(white ? 0xffffff : FIRE_HOT);
        this.glow
          .emit('dot', x, y)
          .last(live * 1.5, 0)
          .size(0.9 * k)
          .alpha(0.5)
          .color(FIRE);
        if (this.r() < 0.4)
          this.glow
            .emit('dot', x, y)
            .vel(0, 0, 0)
            .last(0.3, 0)
            .size(0.15 * k, 0.04)
            .color(FIRE_HOT, FIRE_DEEP);
      } else {
        // A stack of slices from the foot toward the camera, each a little bigger and leaning out
        // from the caster: a fountain seen from above. It roars 0.3 s, then falls in 0.15 s.
        const since = r.t - r.pop;
        const roar = 0.3;
        const fall = 0.15;
        if (since > roar + fall) continue;
        const rise = Math.min(1, since / 0.12);
        const open = 1 + 0.45 * Math.exp(-7 * since);
        const h = since < roar ? 1 - (1 - rise) ** 3 : 1 - ((since - roar) / fall) ** 2;
        const dx = r.x - r.x0;
        const dy = r.y - r.y0;
        const dl = Math.hypot(dx, dy) || 1;
        const lx = dx / dl;
        const ly = dy / dl;
        const slices = 7;
        for (let j = 0; j < slices; j++) {
          const v = (j / (slices - 1)) * h;
          const size = r.radius * (0.9 + v * 0.9) * open * (0.95 + 0.1 * Math.sin(this.t * 40 + j));
          const ox = lx * v * r.radius * 0.9;
          const oy = ly * v * r.radius * 0.9;
          const col = j < 2 ? FIRE_HOT : j < 5 ? FIRE : FIRE_DEEP;
          this.glow
            .emit('dot', r.x + ox, r.y + oy)
            .last(live * 1.5, 0)
            .size(size)
            .alpha(0.32)
            .color(col);
        }
        this.glow
          .emit('core', r.x, r.y)
          .last(live * 1.5, 0)
          .size(r.radius * 0.9 * h)
          .alpha(0.8)
          .color(0xffffff);
        if (this.r() < 0.8) {
          const a = this.r() * tau;
          const out = 2 + this.r() * 3;
          this.glow
            .emit('flame', r.x + lx * h * r.radius, r.y + ly * h * r.radius)
            .vel(lx * out * k + Math.cos(a), ly * out * k + Math.sin(a), 2.5)
            .last(0.5, 0.15)
            .size(0.7 * k, 0.3 * k)
            .turn(Math.atan2(ly, lx) + Math.PI / 2)
            .color(FIRE_HOT, FIRE_DEEP);
          this.smoke
            .emit('puff', r.x + lx * h * r.radius * 1.4, r.y + ly * h * r.radius * 1.4)
            .vel(lx * 1.5, ly * 1.5, 1)
            .last(1.6, 0.15)
            .size(0.6 * k, 2.2 * k)
            .alpha(0.35)
            .color(SMOKE);
        }
      }
    }

    this.glow.update(dt);
    this.smoke.update(dt);
    this.drawFigures(fight, dt);
    this.camera(fight, dt);
  }

  /** A crescent whose cut is done drifts on, slowing, and breaks up along its length (Jan, 11-16). */
  private dissipate(
    x: number,
    y: number,
    vx: number,
    vy: number,
    rot: number,
    radius: number,
    k: number,
  ) {
    const w = radius * 2.4;
    this.glow
      .emit('crescent', x, y)
      .vel(vx * 0.4, vy * 0.4, 4)
      .last(0.6, 0)
      .size(w, w * 1.1)
      .turn(rot)
      .stretch(0.45)
      .alpha(0.6)
      .color(METAL_TINT, 0x4060a0);
    for (let i = 0; i < 10; i++) {
      const v = (i / 9 - 0.5) * 2.4;
      const px = x + Math.cos(rot + v) * w * 0.4;
      const py = y + Math.sin(rot + v) * w * 0.4;
      this.glow
        .emit('dot', px, py)
        .vel(vx * 0.3 + (this.r() - 0.5) * 2, vy * 0.3 + (this.r() - 0.5) * 2, 3)
        .last(0.5 + this.r() * 0.3, 0)
        .size(0.18 * k, 0.03)
        .color(METAL, METAL_TINT);
    }
  }

  private drawFigures(fight: RtFight, dt: number) {
    // Figures keep a least size on screen, so a Core Formation valley still shows who is where.
    const ppm = this.world.scale.x;
    const least = Math.max(1, 16 / (RT_BODY.radius * 2 * ppm));
    for (const f of fight.fighters) {
      const fig = this.figures[f.index]!;
      if (!f.alive || f.fled) fig.fade = Math.max(0, fig.fade - dt * (f.fled ? 3 : 0.6));
      const sway = f.cast ? Math.sin(this.t * 7 + f.index) * 0.08 : 0;
      fig.root.position.set(f.x, f.y);
      fig.root.rotation = f.facing + sway;
      fig.root.scale.set(least * (f.alive ? 1 : 1.1));
      fig.root.alpha = fig.fade * (f.dash ? 0.45 : 1);
      fig.flash = Math.max(0, fig.flash - dt * 6);
      fig.body.tint = fig.flash > 0 ? 0xffffff : f.alive ? 0xffffff : 0x666666;
      fig.body.alpha = 1;
      if (fig.flash > 0.5) fig.body.tint = 0xfff0e0;
      // The aura: soft light under a living fighter, its side's colour.
      if (f.alive && !f.fled) {
        const col = SIDE_COLOURS[f.side % 2]!;
        this.glow
          .emit('dot', f.x, f.y)
          .last(1 / 40, 0)
          .size(1.8 * least * this.k(f.reach))
          .alpha(0.18 + fig.flash * 0.5)
          .color(fig.flash > 0 ? 0xffffff : col.aura);
      }
      // Bars over the head.
      const w = 1.4 * least;
      const y = f.y - 1.1 * least;
      fig.bars.visible = f.alive && !f.fled;
      fig.bars.position.set(f.x - w / 2, y);
      fig.barBack.width = w;
      fig.barBack.height = 0.22 * least;
      fig.barShield.width = (w * f.shield) / f.shieldMax;
      fig.barShield.height = 0.08 * least;
      fig.barShield.y = -0.06 * least;
      fig.barHp.width = (w * f.hp) / f.hpMax;
      fig.barHp.height = 0.08 * least;
      fig.barHp.y = 0.05 * least;
    }
  }

  private camera(fight: RtFight, dt: number) {
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const fit = Math.min(W, H) / (2 * (fight.radius + 2));
    const me = fight.fighters[this.focus];
    // A duel frames you and your foe with room round you, never wider than the whole arena; the
    // wheel scales that framing (out to the arena, in close). The stress test fits the arena.
    let want = fit;
    let tx = 0;
    let ty = 0;
    if (me) {
      let foe: RtFighter | null = null;
      let bd = Infinity;
      for (const o of fight.fighters) {
        if (o.side === me.side || !o.alive || o.fled) continue;
        const d = (o.x - me.x) ** 2 + (o.y - me.y) ** 2;
        if (d < bd) {
          bd = d;
          foe = o;
        }
      }
      const room = 7 * me.reach;
      const half = foe ? Math.max(room * 1.4, Math.sqrt(bd) / 2 + room) : room * 1.4;
      tx = foe ? (me.x + foe.x) / 2 : me.x;
      ty = foe ? (me.y + foe.y) / 2 : me.y;
      want = Math.max(fit, Math.min(W, H) / (2 * half));
    }
    want = Math.max(fit, want * this.zoom);
    const ease = 1 - Math.exp(-dt * 3);
    this.camScale = this.camScale > 0 ? this.camScale + (want - this.camScale) * ease : want;
    const scale = this.camScale;
    // As the view widens toward the whole arena, the centre slides to the arena's middle.
    const wide = Math.min(1, Math.max(0, (scale - fit) / (fit * 0.5)));
    this.camX += (tx * wide - this.camX) * (this.camScale === want ? 1 : ease * 2);
    this.camY += (ty * wide - this.camY) * (this.camScale === want ? 1 : ease * 2);
    const decay = Math.exp(-dt * 12);
    this.kickX *= decay;
    this.kickY *= decay;
    this.world.scale.set(scale);
    this.world.position.set(
      W / 2 - (this.camX + this.kickX / fit) * scale,
      H / 2 - (this.camY + this.kickY / fit) * scale,
    );
  }

  /** A point on the canvas, in the arena's metres. */
  toWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.world.position.x) / this.world.scale.x,
      y: (sy - this.world.position.y) / this.world.scale.y,
    };
  }

  get liveParticles(): number {
    return this.glow.live + this.smoke.live;
  }

  destroy() {
    this.world.destroy({ children: true });
  }
}
