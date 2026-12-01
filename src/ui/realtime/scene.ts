// The real-time fight drawn (plan.md, R0 and R1): the arena, the figures, the camera and the four looks. It reads the
// fight's state and the events of each step and draws; it never changes the fight.
//
// R1: the looks are the mod's own (jlaxionships' Technique Studio, docs/atlas), brought over close to line for line on
// a stand-in for Starsector's engine (ss/engine.ts: GL11, sprites, the engine's particles, one batched mesh per blend
// run), with Jan's saved sliders: Iron Edge Sword's steel cut for the held crescent (ss/ironEdge.ts), Ice Shard
// (ss/iceShard.ts), the Kindling Ring with its homing runes (ss/kindling.ts) and Water Escape (ss/water.ts). They
// draw in the mod's units, 22.2 u to a metre, inside the world's metres.
import { Container, Graphics, Sprite, Texture, type Application } from 'pixi.js';
import { RT_BODY } from '../../content/realtime.ts';
import type { RtEvent, RtFight, RtFighter } from '../../core/realtime/fight.ts';
import { hashSeed, mulberry32 } from '../../core/rng.ts';
import { Batch, Color, DETAIL, Particles, Shakes, U, drawInto, type Vec } from './ss/engine.ts';
import { M } from './ss/motion.ts';
import { FighterTarget, type Look, type LookWorld, type Target } from './ss/look.ts';
import { IceShardLook } from './ss/iceShard.ts';
import { IronEdgeLook } from './ss/ironEdge.ts';
import { KindlingLook } from './ss/kindling.ts';
import { WaterEscapeLook } from './ss/water.ts';

const SIDE_COLOURS = [
  { robe: 0xd8dde6, trim: 0x4fb3a5, aura: new Color(127, 224, 208) },
  { robe: 0x6b2730, trim: 0xd9a441, aura: new Color(255, 122, 106) },
];
const SMOKE = new Color(42, 38, 34, 200);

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

/** Every look of one fighter. */
interface Kit {
  iron: IronEdgeLook;
  shard: IceShardLook;
  ring: KindlingLook;
  water: WaterEscapeLook;
  all: Look[];
}

const tau = Math.PI * 2;

export class RtScene implements LookWorld {
  readonly world = new Container();
  private readonly floor = new Graphics();
  private readonly figures: Figure[] = [];
  private readonly figureLayer = new Container();
  /** The looks' layers, in the mod's units: under the figures, and over them. */
  private readonly under = new Batch();
  private readonly over = new Batch();
  private readonly fxLayerUnder = new Container();
  private readonly fxLayerOver = new Container();
  readonly particles: Particles;
  private readonly shakes = new Shakes();
  private readonly kick: Vec = { x: 0, y: 0 };
  private kits: Kit[] = [];
  private targets: Target[] = [];
  fight!: RtFight;
  /** How big the looks draw, over the mod's own (the launcher's Look size slider). */
  lookScale = 1;
  zoom = 1;
  private camScale = 0;
  private camX = 0;
  private camY = 0;
  focus = -1;
  now = 0;
  private rand: () => number = Math.random;

  constructor(
    private readonly app: Application,
    poolSize = 6000,
  ) {
    this.particles = new Particles(poolSize);
    for (const [layer, batch] of [
      [this.fxLayerUnder, this.under],
      [this.fxLayerOver, this.over],
    ] as const) {
      layer.scale.set(1 / U);
      layer.addChild(batch.container);
    }
    this.world.addChild(this.floor, this.fxLayerUnder, this.figureLayer, this.fxLayerOver);
    app.stage.addChild(this.world);
  }

  /** Draws the looks' texture atlas; call once before load(). */
  async init() {
    await Promise.all([this.under.load(), this.over.load()]);
  }

  // ── LookWorld: what the ported looks ask of the fight ──
  rnd() {
    return this.rand();
  }
  shake(amp: number, dur: number, fighter: number) {
    // The camera kicks for the fighter it follows (every kick in a duel, which is all one view).
    if (this.focus >= 0 && fighter !== this.focus && this.fight.fighters.length > 2) return;
    this.shakes.shake(this.now, amp * this.lookScale, dur);
  }
  target(index: number): Target {
    return this.targets[index]!;
  }

  load(fight: RtFight, focus: number) {
    this.fight = fight;
    this.focus = focus;
    this.zoom = 1;
    this.camScale = 0;
    this.camX = 0;
    this.camY = 0;
    this.now = 0;
    // The looks roll from their own stream, keyed by the fight's seed: a seed replays the same looks too.
    this.rand = mulberry32(hashSeed(`realtime-looks/${fight.seed >>> 0}`));
    this.particles.clear();
    this.shakes.clear();
    for (const f of this.figures) {
      f.root.destroy({ children: true });
      f.bars.destroy({ children: true });
    }
    this.figures.length = 0;
    this.drawFloor(fight);
    this.targets = fight.fighters.map((f) => new FighterTarget(f));
    this.kits = fight.fighters.map((f) => {
      const iron = new IronEdgeLook(this, f.index);
      const shard = new IceShardLook(this, f.index);
      const ring = new KindlingLook(this, f.index);
      const water = new WaterEscapeLook(this, f.index);
      return { iron, shard, ring, water, all: [water, ring, iron, shard] };
    });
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
    // Top-down: robe skirt, shoulders, head (facing +x). The sword is the crescent's look's, in the hand.
    body.ellipse(-0.05, 0, r * 0.95, r * 1.05).fill({ color: col.robe });
    body.ellipse(0, 0, r * 0.55, r * 0.95).fill({ color: col.trim, alpha: 0.85 });
    body.circle(0.06, 0, r * 0.42).fill({ color: 0x1b1612 });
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

  /** Hands one step's events to the looks. Called after every fixed step. */
  onEvents(events: readonly RtEvent[]) {
    if (!this.fight) return;
    for (const e of events) {
      if (e.kind === 'hit') {
        const fig = this.figures[e.fighter];
        if (fig) fig.flash = 1;
      }
      if (e.kind === 'fall') {
        const f = this.fight.fighters[e.fighter]!;
        const at = { x: f.x * U, y: f.y * U };
        for (let i = 0; i < 18; i++) {
          const a = this.rand() * tau;
          this.particles.addSmokeParticle(
            at,
            { x: Math.cos(a) * 30, y: Math.sin(a) * 30 },
            20 + this.rand() * 30,
            0.5,
            1.6,
            SMOKE,
            this.rand,
          );
        }
      }
      for (const k of this.kits) {
        k.iron.onEvent(e);
        k.shard.onEvent(e);
        k.ring.onEvent(e);
      }
    }
  }

  /**
   * Draws a frame: dt in world seconds (the looks and particles), realDt in the player's seconds (the
   * camera's easing), which differ when the screen runs on your clock (R2).
   */
  frame(dt: number, realDt = dt) {
    const fight = this.fight;
    if (!fight) return;
    this.now += dt;
    // every piece of every look in a duel; thinned evenly in a crowd (ss/engine.ts DETAIL)
    let fighting = 0;
    for (const f of fight.fighters) if (f.alive && !f.fled) fighting++;
    DETAIL.k = fighting <= 6 ? 1 : Math.max(0.15, Math.sqrt(6 / fighting));
    this.particles.step(dt);
    // Each fighter's looks play on its own clock (R2), as its rules do.
    this.kits.forEach((k, i) => {
      const kdt = dt * (fight.fighters[i]?.tempo ?? 1);
      for (const l of k.all) l.step(kdt);
    });
    this.drawFigures(fight, dt);
    this.camera(fight, realDt);
    if (!this.over.ready) return;
    // the looks, under the figures and over them
    drawInto(this.under);
    this.under.begin();
    this.drawAuras(fight);
    for (const k of this.kits) for (const l of k.all) l.draw(1, true);
    this.under.end();
    drawInto(this.over);
    this.over.begin();
    for (const k of this.kits) for (const l of k.all) l.draw(1, false);
    this.particles.render(1);
    this.over.end();
    drawInto(null);
  }

  /** The aura: soft light under a living fighter, its side's colour. */
  private drawAuras(fight: RtFight) {
    for (const f of fight.fighters) {
      if (!f.alive || f.fled) continue;
      const fig = this.figures[f.index]!;
      const col = fig.flash > 0 ? Color.WHITE : SIDE_COLOURS[f.side % 2]!.aura;
      const r = 40 * Math.sqrt(f.reach) * this.figureScale();
      M.blob(
        f.x * U,
        f.y * U,
        r,
        r,
        0,
        col,
        (0.18 + fig.flash * 0.4) * (f.dash ? this.kits[f.index]!.water.bodyAlpha() : 1),
      );
    }
  }

  /** Figures keep a least size on screen, so a Core Formation valley still shows who is where. */
  private figureScale() {
    const ppm = this.world.scale.x || 1;
    return Math.max(1, 16 / (RT_BODY.radius * 2 * ppm));
  }

  private drawFigures(fight: RtFight, dt: number) {
    const least = this.figureScale();
    for (const f of fight.fighters) {
      const fig = this.figures[f.index]!;
      if (!f.alive || f.fled) fig.fade = Math.max(0, fig.fade - dt * (f.fled ? 3 : 0.6));
      const sway = f.cast ? Math.sin(this.now * 7 + f.index) * 0.05 : 0;
      fig.root.position.set(f.x, f.y);
      fig.root.rotation = f.facing + sway;
      fig.root.scale.set(least * (f.alive ? 1 : 1.1));
      fig.root.alpha = fig.fade * this.kits[f.index]!.water.bodyAlpha();
      fig.flash = Math.max(0, fig.flash - dt * 6);
      fig.body.tint = fig.flash > 0.5 ? 0xfff0e0 : f.alive ? 0xffffff : 0x666666;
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

  /** The look viewer's still camera: a point and the metres from it to the nearer edge. */
  fixedView: { x: number; y: number; half: number } | null = null;

  private camera(fight: RtFight, dt: number) {
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    if (this.fixedView) {
      const v = this.fixedView;
      const scale = Math.min(W, H) / (2 * v.half);
      this.shakes.offset(this.now, this.kick);
      this.world.scale.set(scale);
      this.world.position.set(
        W / 2 - (v.x + this.kick.x / U) * scale,
        H / 2 - (v.y + this.kick.y / U) * scale,
      );
      return;
    }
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
      // Human scale (R2): the room round you is the same at every realm, so a higher realm's arts
      // reach off the screen rather than the view zooming out to make them look the same.
      const room = 7;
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
    // The camera kick (Studio.shake): u in the world, a nudge of the view, never a freeze or a flash.
    this.shakes.offset(this.now, this.kick);
    this.world.scale.set(scale);
    this.world.position.set(
      W / 2 - (this.camX + this.kick.x / U) * scale,
      H / 2 - (this.camY + this.kick.y / U) * scale,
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
    return this.particles.count;
  }

  destroy() {
    this.world.destroy({ children: true });
  }
}
