// The real-time fight drawn (plan.md, R0 and R1): the arena, the figures, the camera and the four looks. It reads the
// fight's state and the events of each step and draws; it never changes the fight.
//
// R1: the looks are the mod's own (jlaxionships' Technique Studio, docs/atlas), brought over close to line for line on
// a stand-in for Starsector's engine (ss/engine.ts: GL11, sprites, the engine's particles, one batched mesh per blend
// run), with Jan's saved sliders: Iron Edge Sword's steel cut for the held crescent (ss/ironEdge.ts), Ice Shard
// (ss/iceShard.ts), the Kindling Ring with its homing runes (ss/kindling.ts) and Water Escape (ss/water.ts). They
// draw in the mod's units, 22.2 u to a metre, inside the world's metres.
import { Container, Graphics, Sprite, Texture, type Application } from 'pixi.js';
import { RT_ARTS, RT_BODY, type RtArtId, type RtElement } from '../../content/realtime.ts';
import {
  rtSoftTarget,
  type RtControls,
  type RtEvent,
  type RtFight,
  type RtFighter,
} from '../../core/realtime/fight.ts';
import { hashSeed, mulberry32 } from '../../core/rng.ts';
import { Batch, Color, DETAIL, Particles, Shakes, U, drawInto, type Vec } from './ss/engine.ts';
import { M } from './ss/motion.ts';
import { FighterTarget, type Look, type LookWorld, type Target } from './ss/look.ts';
import { IceShardLook } from './ss/iceShard.ts';
import { EmberBoltLook } from './ss/emberBolt.ts';
import { BloodNeedleLook } from './ss/bloodNeedle.ts';
import { IronEdgeLook } from './ss/ironEdge.ts';
import { KindlingLook } from './ss/kindling.ts';
import { WaterEscapeLook } from './ss/water.ts';
import { IronFistLook } from './ss/ironFist.ts';
import { WaxingMoonLook } from './ss/waxingMoon.ts';
import { MountainRamLook } from './ss/mountainRam.ts';
import {
  VIEW,
  drawStone,
  drawTerrain,
  groundAt,
  makeTerrain,
  raiseStone,
  stepLift,
  stepStone,
  sunOffset,
  topple,
  type Lift,
  type Terrain,
} from './view.ts';
import { RIG, Rig, auraRadius, realmIndex, type RigTier } from './rig.ts';
import { OUTFITS, outfitOf } from './outfits.ts';
import { Assets } from 'pixi.js';

const SIDE_COLOURS = [
  { robe: 0xd8dde6, trim: 0x4fb3a5, aura: new Color(127, 224, 208), glow: 0x7fe0d0 },
  { robe: 0x6b2730, trim: 0xd9a441, aura: new Color(255, 122, 106), glow: 0xff7a6a },
];
const SMOKE = new Color(42, 38, 34, 200);
/** The soft target's mark under a foe's feet, and a rune's tell (R2b). */
const MARK = new Color(255, 236, 200);
const TELL = new Color(255, 170, 90);
const TELL_SECONDS = 0.3;
const CLASH = new Color(255, 240, 210);
const LINK = new Color(255, 205, 110);
/** Seconds a spell basic's circle takes to fade after the shot leaves. */
const BASIC_FADE = 0.18;
/** R2c: a windup broken off by a hit, a fighter reeling. */
const BREAK = new Color(255, 250, 235);
/** The arts with looks of their own (ss/); any other is drawn plain, by its element (plainLook). */
const LOOKED = new Set<string>([
  'crescent',
  'ice-shard',
  'kindling-ring',
  'ember-bolt',
  'blood-drop-needle',
  'iron-fist',
  'waxing-moon',
  'mountain-ram',
]);
const ELEMENT_COLOURS: Record<RtElement, Color> = {
  metal: new Color(220, 228, 240),
  water: new Color(140, 210, 255),
  fire: new Color(255, 140, 60),
  wind: new Color(190, 255, 210),
  earth: new Color(210, 170, 110),
  qi: new Color(230, 60, 80),
};
const plainColour = (art: string) =>
  ELEMENT_COLOURS[RT_ARTS[art as RtArtId]?.element ?? 'qi'] ?? Color.WHITE;

interface Figure {
  /** R4: the cultivator's figure (rig.ts); R3's shadow on the ground. */
  rig: Rig;
  shadow: Graphics;
  lift: Lift;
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
  ember: EmberBoltLook;
  blood: BloodNeedleLook;
  ring: KindlingLook;
  water: WaterEscapeLook;
  fist: IronFistLook;
  moon: WaxingMoonLook;
  ram: MountainRamLook;
  all: Look[];
}

const tau = Math.PI * 2;

export class RtScene implements LookWorld {
  readonly world = new Container();
  private readonly floor = new Graphics();
  private readonly figures: Figure[] = [];
  private readonly figureLayer = new Container();
  /** R4: the Dharma Avatars, faint and large, under the figures. */
  private readonly avatarLayer = new Container();
  /** R4: which outfit the first fighter wears (outfits.ts); each after it the next. O moves it on. */
  outfitShift = 0;
  /** R4: which tier the rigs draw at (by the figure's length on screen), kept with a margin so it doesn't flicker. */
  private tier: RigTier = 'full';
  /** R3: the ground's height (drawn only), the shadows on it, and the bars, kept over everything. */
  private readonly terrainLayer = new Graphics();
  private readonly shadowLayer = new Container();
  private readonly stoneShadow = new Graphics();
  private readonly stone = new Graphics();
  private readonly barLayer = new Container();
  /** The test arena's ground (R3), or null for none (the look viewer, the water map). */
  terrain: Terrain | null = null;
  /** Whether a duel gets R3's test ground. */
  withTerrain = false;
  /** Degrees the camera tilts back from straight down (R3): 0 top-down, VIEW.preset the 3/4 view. */
  tiltDeg = 0;
  private drawnTilt = -1;
  /** The looks' layers, in the mod's units: under the figures, and over them. */
  private readonly under = new Batch();
  private readonly over = new Batch();
  private readonly fxLayerUnder = new Container();
  private readonly fxLayerOver = new Container();
  readonly particles: Particles;
  private readonly shakes = new Shakes();
  private readonly kick: Vec = { x: 0, y: 0 };
  /** R2b's hit shake, on real time so it runs through a hit-stop. */
  private readonly impactShakes = new Shakes();
  private readonly impactKick: Vec = { x: 0, y: 0 };
  private realNow = 0;
  /** The hands of the fighter followed, to mark its soft target (the foe nearest the cursor). */
  mark: RtControls | null = null;
  /** Runes showing their tell: which rune, at whom, and the seconds left. */
  private tells: { body: number; target: number; t: number }[] = [];
  /**
   * A spell's basic (Jan, after RA1: "waving a hand, then a formation circle pops up where it's going to release, then
   * the release"): who, which art, seconds of theirs since it began, the windup, and where it left once released.
   */
  private basics: {
    fighter: number;
    art: string;
    t: number;
    windup: number;
    rel: { x: number; y: number; f: number } | null;
  }[] = [];
  /** Windups whose aim has locked (R2c): who, which art, along what, and the seconds of theirs left. */
  private locks: { fighter: number; art: string; angle: number; t: number; left: number }[] = [];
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
    this.figureLayer.sortableChildren = true;
    this.shadowLayer.addChild(this.stoneShadow);
    this.world.addChild(
      this.floor,
      this.terrainLayer,
      this.shadowLayer,
      this.avatarLayer,
      this.fxLayerUnder,
      this.figureLayer,
      this.fxLayerOver,
      this.barLayer,
    );
    app.stage.addChild(this.world);
  }

  /** Draws the looks' texture atlas; call once before load(). */
  async init() {
    await Promise.all([
      this.under.load(),
      this.over.load(),
      // R4: the outfits' paintings (the rig falls back to drawing one that isn't loaded)
      ...OUTFITS.flatMap((o) => (o.painted ? [Assets.load(o.painted.src)] : [])),
    ]);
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
  /** A hit's shake by its weight, 0 to 1 (R2b), in u: a nudge on a light hit, a jolt on a heavy one. */
  impact(k: number) {
    this.impactShakes.shake(this.realNow, 3 + 12 * k, 0.12 + 0.18 * k);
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
    this.impactShakes.clear();
    this.tells = [];
    this.locks = [];
    for (const f of this.figures) {
      f.rig.root.destroy({ children: true });
      f.rig.avatar?.destroy({ children: true });
      f.bars.destroy({ children: true });
      f.shadow.destroy();
    }
    this.figures.length = 0;
    this.drawFloor(fight);
    this.terrain = this.withTerrain && fight.map === 'ground' ? makeTerrain(fight.radius) : null;
    this.drawnTilt = -1;
    this.terrainLayer.clear();
    this.stone.clear();
    this.stoneShadow.clear();
    if (this.terrain) this.figureLayer.addChild(this.stone);
    else this.stone.removeFromParent();
    this.targets = fight.fighters.map((f) => new FighterTarget(f));
    this.kits = fight.fighters.map((f) => {
      const iron = new IronEdgeLook(this, f.index);
      const shard = new IceShardLook(this, f.index);
      const ring = new KindlingLook(this, f.index);
      const water = new WaterEscapeLook(this, f.index);
      const ember = new EmberBoltLook(this, f.index);
      const blood = new BloodNeedleLook(this, f.index);
      const fist = new IronFistLook(this, f.index);
      const moon = new WaxingMoonLook(this, f.index);
      const ram = new MountainRamLook(this, f.index);
      return {
        iron,
        shard,
        ember,
        blood,
        ring,
        water,
        fist,
        moon,
        ram,
        all: [water, ram, ring, iron, moon, fist, shard, ember, blood],
      };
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
    const rig = new Rig(
      f,
      { robe: col.robe, trim: col.trim, aura: col.glow },
      outfitOf(f.index + this.outfitShift),
    );
    const r = RT_BODY.radius;
    const shadow = new Graphics();
    shadow.ellipse(0, 0, r * 1.05, r * 1.05).fill({ color: 0x000000, alpha: 0.4 });
    shadow.visible = false;
    this.shadowLayer.addChild(shadow);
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
    this.figureLayer.addChild(rig.root);
    if (rig.avatar) this.avatarLayer.addChild(rig.avatar);
    this.barLayer.addChild(bars);
    return {
      rig,
      shadow,
      lift: { z: 0, vz: 0 },
      bars,
      barBack,
      barShield,
      barHp,
      flash: 0,
      fade: 1,
    };
  }

  /** Hands one step's events to the looks. Called after every fixed step. */
  onEvents(events: readonly RtEvent[]) {
    if (!this.fight) return;
    for (const e of events) {
      if (e.kind === 'hit') {
        const fig = this.figures[e.fighter];
        if (fig) {
          fig.flash = 1;
          fig.rig.struck(e.angle);
        }
        // R3: a hit at the standing stone's foot topples it, away from whoever struck
        const st = this.terrain?.stone;
        if (st && Math.hypot(e.x - st.x, e.y - st.y) < st.w / 2 + 1.6) {
          const by = this.fight.fighters[e.by];
          this.toppleStone(by ? Math.atan2(st.y - by.y, st.x - by.x) : 0);
        }
      }
      if (e.kind === 'tell') this.tells.push({ body: e.body, target: e.target, t: TELL_SECONDS });
      if (e.kind === 'windup') {
        // a light form of a spell's string: the hand flicks and its circle pops up (a sword's or a fist's string is its
        // own look's)
        const f = this.fight.fighters[e.fighter];
        const c = f?.cast;
        const art = RT_ARTS[e.art as RtArtId];
        if (c && c.art === e.art && c.basic !== undefined && art && art.class !== 'series')
          this.basics.push({ fighter: e.fighter, art: e.art, t: 0, windup: c.windup, rel: null });
      }
      if (e.kind === 'release') {
        this.figures[e.fighter]?.rig.released(e.art);
        const b = this.basics.find((x) => x.fighter === e.fighter && x.art === e.art && !x.rel);
        if (b) {
          b.rel = { x: e.x, y: e.y, f: e.angle };
          b.t = 0;
        }
      }
      if (e.kind === 'lock')
        this.locks.push({
          fighter: e.fighter,
          art: e.art,
          angle: e.angle,
          t: e.left,
          left: e.left,
        });
      if (e.kind === 'break' || e.kind === 'cancel')
        this.locks = this.locks.filter((l) => l.fighter !== e.fighter || l.art !== e.art);
      if (e.kind === 'break') {
        // A windup broken off by a hit (R2c's poise): its gathered qi bursts off the fighter.
        const f = this.fight.fighters[e.fighter]!;
        const at = { x: f.x * U, y: f.y * U };
        for (let i = 0; i < 16; i++) {
          const a = this.rand() * tau;
          const sp = 90 + this.rand() * 120;
          this.particles.addHitParticle(
            at,
            { x: Math.cos(a) * sp, y: Math.sin(a) * sp },
            2 + this.rand() * 3,
            1,
            0.2 + this.rand() * 0.2,
            BREAK,
          );
        }
      }
      if (e.kind === 'link') {
        // A finisher linked off the string (R2b): a gold flash round the fighter.
        const f = this.fight.fighters[e.fighter]!;
        const at = { x: f.x * U, y: f.y * U };
        this.particles.addHitParticle(at, null, 70 * Math.sqrt(f.reach), 1, 0.18, LINK);
        for (let i = 0; i < 12; i++) {
          const a = this.rand() * tau;
          const sp = 80 + this.rand() * 80;
          this.particles.addHitParticle(
            at,
            { x: Math.cos(a) * sp, y: Math.sin(a) * sp },
            3 + this.rand() * 3,
            1,
            0.2 + this.rand() * 0.15,
            LINK,
          );
        }
      }
      if (e.kind === 'clash') {
        // Two projectiles meet (R2b): a burst of sparks where they struck.
        const at = { x: e.x * U, y: e.y * U };
        for (let i = 0; i < (e.both ? 14 : 9); i++) {
          const a = this.rand() * tau;
          const sp = 60 + this.rand() * 140;
          this.particles.addHitParticle(
            at,
            { x: Math.cos(a) * sp, y: Math.sin(a) * sp },
            3 + this.rand() * 4,
            1,
            0.15 + this.rand() * 0.2,
            CLASH,
          );
        }
        this.particles.addHitParticle(at, null, 30, 1, 0.12, CLASH);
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
      // an art drawn plain: a flash where it lands
      if (e.kind === 'hit' && !LOOKED.has(e.art)) {
        const f = this.fight.fighters[e.by];
        this.particles.addHitParticle(
          { x: e.x * U, y: e.y * U },
          null,
          40 * Math.sqrt(f?.reach ?? 1),
          1,
          0.2,
          plainColour(e.art),
        );
      }
      for (const k of this.kits) {
        k.iron.onEvent(e);
        k.shard.onEvent(e);
        k.ember.onEvent(e);
        k.blood.onEvent(e);
        k.ring.onEvent(e);
        k.fist.onEvent(e);
        k.moon.onEvent(e);
        k.ram.onEvent(e);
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
    this.realNow += realDt;
    for (const t of this.tells)
      t.t -= dt * (fight.fighters[fight.bodies[t.body]?.owner ?? 0]?.tempo ?? 1);
    this.tells = this.tells.filter((t) => t.t > 0);
    for (const l of this.locks) l.t -= dt * (fight.fighters[l.fighter]?.tempo ?? 1);
    for (const b of this.basics) b.t += dt * (fight.fighters[b.fighter]?.tempo ?? 1);
    this.basics = this.basics.filter((b) => (b.rel ? b.t < BASIC_FADE : b.t < b.windup + 0.3));
    this.locks = this.locks.filter((l) => l.t > 0 && fight.fighters[l.fighter]?.alive);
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
    this.stepView(fight, dt);
    this.drawFigures(fight, dt);
    this.camera(fight, realDt);
    if (!this.over.ready) return;
    // the looks, under the figures and over them
    drawInto(this.under);
    this.under.begin();
    this.drawAuras(fight);
    this.drawMark(fight);
    for (const k of this.kits) for (const l of k.all) l.draw(1, true);
    this.under.end();
    drawInto(this.over);
    this.over.begin();
    for (const k of this.kits) for (const l of k.all) l.draw(1, false);
    this.drawPlain(fight);
    this.drawCharges(fight);
    this.drawBasics(fight);
    this.particles.render(1);
    this.drawTells(fight);
    this.drawSymbols(fight);
    this.over.end();
    drawInto(null);
  }

  /**
   * The arts with no look of their own yet (Ember Bolt, Blood Drop Needle): in flight a bright body with a streak
   * behind it, in the element's colour (every windup's charge is drawCharges'). A stand-in until their delivery's look
   * kit is skinned by element (design § Techniques as parts, Looks are built from parts too).
   */
  private drawPlain(fight: RtFight) {
    for (const b of fight.bodies) {
      if (!b.active || LOOKED.has(b.art)) continue;
      const col = plainColour(b.art);
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const len = Math.min(1.6, sp * 0.04);
      const r = Math.max(b.radius, 0.12) * U;
      M.seg(
        b.x * U,
        b.y * U,
        (b.x - (b.vx / sp) * len) * U,
        (b.y - (b.vy / sp) * len) * U,
        r * 1.2,
        col,
        0.55,
      );
      M.blob(b.x * U, b.y * U, r * 2.2, r * 2.2, 0, col, 0.9);
      M.blob(b.x * U, b.y * U, r, r, 0, Color.WHITE, 0.9);
    }
  }

  /**
   * Every windup's charge (after RA1, Jan: windups "more obvious instead of instant", in place of the locked-aim
   * line): a ring closing in on the caster as the windup runs out and a glow building at the hand, in the art's
   * element's colour, brightest just before the release. A basic swing's windup is too short to show one.
   */
  private drawCharges(fight: RtFight) {
    for (const f of fight.fighters) {
      if (!f.alive || f.fled) continue;
      for (const c of [f.cast, f.cast2]) {
        // (an art with a look of its own gathers in it, the Studio's)
        if (!c || c.basic !== undefined || LOOKED.has(c.art)) continue;
        const u = Math.min(1, c.t / Math.max(0.01, c.windup));
        const col = plainColour(c.art);
        const k = Math.sqrt(f.reach) * this.figureScale();
        const body = RT_BODY.radius * U * k;
        // the closing ring: wide at the start, on the body at the release
        M.ring(
          f.x * U,
          f.y * U,
          0,
          body * (1.2 + 2.6 * (1 - u)),
          1,
          3 + 3 * u,
          col,
          0.25 + 0.6 * u,
        );
        // the glow at the hand
        const r = (10 + 26 * u) * k;
        const a = f.facing;
        const x = (f.x + Math.cos(a) * (RT_BODY.radius + 0.4)) * U;
        const y = (f.y + Math.sin(a) * (RT_BODY.radius + 0.4)) * U;
        M.blob(x, y, r, r, 0, col, 0.3 + 0.6 * u * u);
        if (u > 0.85) M.blob(x, y, r * 0.45, r * 0.45, 0, Color.WHITE, (u - 0.85) / 0.15);
      }
    }
  }

  /**
   * A spell's basic: the bare hand flicks across in front of the body, a small formation circle pops up (born small,
   * overshooting, settling) where the shot will leave, upright and facing the aim, in the element's colour; once the
   * shot leaves, the circle opens a little and fades where it was. The art's own release plays from its look.
   */
  private drawBasics(fight: RtFight) {
    for (const b of this.basics) {
      const f = fight.fighters[b.fighter];
      if (!f) continue;
      const col = plainColour(b.art);
      const k = Math.sqrt(f.reach) * this.figureScale();
      const R = RT_BODY.radius * 0.95 * U * k;
      if (!b.rel) {
        if (!f.alive || f.fled) continue;
        const u = Math.min(1, b.t / Math.max(0.03, b.windup));
        const deg = (f.facing * 180) / Math.PI;
        // the hand: a small bright mark sweeping across the front of the body (R4: the rig's own hand, once it draws)
        const sweep = deg - 55 + 75 * u;
        const hr = (RT_BODY.radius + 0.12) * U * k;
        if (this.tier === 'symbol')
          M.blob(
          f.x * U + Math.cos((sweep * Math.PI) / 180) * hr,
          f.y * U + Math.sin((sweep * Math.PI) / 180) * hr,
          9 * k,
          5 * k,
          sweep + 90,
          col,
          0.75,
        );
        // the circle where it will leave, popping up
        const d = (RT_BODY.radius + 0.6) * U * Math.sqrt(f.reach);
        const x = f.x * U + Math.cos(f.facing) * d;
        const y = f.y * U + Math.sin(f.facing) * d;
        const pop = u < 0.6 ? (u / 0.6) * 1.2 : 1.2 - 0.2 * ((u - 0.6) / 0.4);
        M.ring(x, y, deg, R * pop, 0.32, 2.2 * k, col, 0.85);
        M.ring(x, y, deg, R * pop * 0.55, 0.32, 1.3 * k, Color.WHITE, 0.5 * u);
        M.blob(x, y, R * 0.9 * pop, R * 0.9 * pop, 0, col, 0.35 + 0.4 * u);
      } else {
        const u = Math.min(1, b.t / BASIC_FADE);
        const x = b.rel.x * U;
        const y = b.rel.y * U;
        const deg = (b.rel.f * 180) / Math.PI;
        M.ring(
          x,
          y,
          deg,
          R * (1 + 0.5 * M.out(u)),
          0.32,
          2.2 * k * (1 - 0.6 * u),
          col,
          0.85 * (1 - u) * (1 - u),
        );
        M.blob(x, y, R * 1.4, R * 2.2, deg, Color.WHITE, 0.6 * (1 - u) * (1 - u));
      }
    }
  }

  /**
   * The aura (R4): soft light under a living fighter in its side's colour, as wide as its realm makes it (Qi
   * Condensation 1.5 m across, Foundation 3, Core Formation 6, Nascent Soul 15). Zoomed out past the rig's last tier
   * it is the symbol standing for the figure (drawSymbols), never smaller than a mark on the screen.
   */
  private drawAuras(fight: RtFight) {
    const ppm = this.world.scale.x || 1;
    for (const f of fight.fighters) {
      if (!f.alive || f.fled) continue;
      const fig = this.figures[f.index]!;
      const col = fig.flash > 0 ? Color.WHITE : SIDE_COLOURS[f.side % 2]!.aura;
      const r = Math.max(auraRadius(f) * U, this.tier === 'symbol' ? (14 / ppm) * U : 0);
      const x = f.x * U;
      const y = (f.y - this.zOf(f.index) * this.lean) * U;
      const a = (f.dash ? this.kits[f.index]!.water.bodyAlpha() : 1) * fig.fade;
      M.blob(x, y, r, r, 0, col, (0.16 + fig.flash * 0.4) * a);
      M.blob(x, y, r * 0.45, r * 0.45, 0, col, (0.1 + fig.flash * 0.3) * a);
    }
  }

  /**
   * Far out (R4): each fighter is its symbol, a disc in its side's colour with a tick where it faces and a thin ring
   * for each major realm; from Nascent Soul its Dharma Avatar's outline stands behind it. Sized in screen px.
   */
  private drawSymbols(fight: RtFight) {
    if (this.tier !== 'symbol') return;
    const px = U / (this.world.scale.x || 1);
    for (const f of fight.fighters) {
      if (!f.alive || f.fled) continue;
      const fig = this.figures[f.index]!;
      const side = SIDE_COLOURS[f.side % 2]!;
      const col = fig.flash > 0.3 ? Color.WHITE : side.aura;
      const x = f.x * U;
      const y = (f.y - this.zOf(f.index) * this.lean) * U;
      const a = fig.fade * (f.dash ? this.kits[f.index]!.water.bodyAlpha() : 1);
      const deg = (f.facing * 180) / Math.PI;
      const realm = realmIndex(f.realm);
      if (realm >= realmIndex(RIG.avatarFrom)) {
        // the avatar's outline: a tall robe and a head, behind the disc, along the facing
        const L = Math.max(RIG.length * (RIG.avatarSize + RIG.avatarGrow * (realm - realmIndex(RIG.avatarFrom))) * U, 34 * px);
        const fx = Math.cos(f.facing);
        const fy = Math.sin(f.facing);
        M.blob(x - fx * L * 0.1, y - fy * L * 0.1, L * 0.55, L * 0.22, deg, col, 0.18 * a);
        M.blob(x + fx * L * 0.33, y + fy * L * 0.33, L * 0.1, L * 0.1, 0, col, 0.22 * a);
      }
      M.blob(x, y, 5 * px, 5 * px, 0, col, 0.95 * a);
      M.blob(x, y, 2.2 * px, 2.2 * px, 0, Color.WHITE, 0.8 * a);
      M.seg(x, y, x + Math.cos(f.facing) * 10 * px, y + Math.sin(f.facing) * 10 * px, 1.6 * px, col, 0.9 * a);
      for (let i = 0; i <= realm; i++) M.ring(x, y, 0, (8 + 3 * i) * px, 1, 1 * px, col, 0.55 * a);
    }
  }

  /** The soft target (R2b): a faint ring under the foe nearest your cursor, which your homing arts seek. */
  private drawMark(fight: RtFight) {
    const c = this.mark;
    const me = fight.fighters[this.focus];
    if (!c || !me || !me.alive) return;
    const foe = rtSoftTarget(fight.fighters, me, c.aimX, c.aimY);
    if (!foe) return;
    const r = (RT_BODY.radius + 0.35) * this.figureScale() * U;
    M.ring(foe.x * U, (foe.y - this.zOf(foe.index) * this.lean) * U, 0, r, 1, r * 0.25, MARK, 0.35);
  }

  /** A rune's tell (R2b): just before it turns, it flares, so the fighter it hunts sees which rune and when. */
  private drawTells(fight: RtFight) {
    for (const t of this.tells) {
      const r = fight.bodies[t.body];
      const tgt = fight.fighters[t.target];
      if (!r || !r.active || !tgt) continue;
      const a = t.t / TELL_SECONDS;
      M.blob(r.x * U, r.y * U, 40 * a + 10, 40 * a + 10, 0, TELL, 0.7 * a);
    }
    // (R2c's locked-aim line is no longer drawn, Jan: "bad and ugly"; the lock is still the rules', and each windup
    // shows its charge instead, drawCharges)
  }

  // ── R3, the view test ──

  /** tan(tilt): how far up the world container's y a metre of height sits. */
  private get lean() {
    return Math.tan((Math.min(VIEW.max, Math.max(0, this.tiltDeg)) * Math.PI) / 180);
  }
  /** 1 looking straight down, 0 by 30°: how much the sun's shadows carry the height. */
  private get topDown() {
    return Math.max(0, 1 - this.tiltDeg / 30);
  }
  /** A fighter's drawn height, in metres over z = 0. */
  private zOf(i: number) {
    return this.figures[i]?.lift.z ?? 0;
  }

  /** Topples the standing stone the way `dir` points (a hit at its foot, a body through it, or T). */
  toppleStone(dir: number) {
    if (this.terrain) topple(this.terrain, dir);
  }
  /** T: topples the stone away from the fighter followed, or stands a fallen one back up. */
  toggleStone() {
    const t = this.terrain;
    if (!t) return;
    if (t.stone.lean > 0) {
      raiseStone(t);
      this.drawnTilt = -1;
      return;
    }
    const me = this.fight.fighters[Math.max(0, this.focus)];
    this.toppleStone(me ? Math.atan2(t.stone.y - me.y, t.stone.x - me.x) : 0);
  }

  /** Dust thrown up where something lands: a fighter's fall, a leap's end, the stone. */
  private dust(x: number, y: number, count: number, size: number) {
    const at = { x: x * U, y: y * U };
    for (let i = 0; i < count; i++) {
      const a = this.rand() * tau;
      const sp = 40 + this.rand() * 60;
      this.particles.addSmokeParticle(
        at,
        { x: Math.cos(a) * sp, y: Math.sin(a) * sp * 0.6 },
        size * (0.6 + this.rand() * 0.8),
        0.45,
        0.9 + this.rand() * 0.6,
        SMOKE,
        this.rand,
      );
    }
  }

  /** Steps the drawn heights (each figure's lift, the stone's fall) and redraws the ground when the tilt changes. */
  private stepView(fight: RtFight, dt: number) {
    const t = this.terrain;
    const k = this.lean;
    for (const f of fight.fighters) {
      const fig = this.figures[f.index]!;
      if (!t) {
        fig.lift.z = 0;
        continue;
      }
      const ground = groundAt(t, f.x, f.y);
      const d = f.dash;
      const leap =
        d && d.art === 'leap'
          ? {
              u: Math.min(1, d.t / Math.max(0.01, d.seconds)),
              from: groundAt(t, d.x0, d.y0),
              to: groundAt(t, d.x1, d.y1),
              length: Math.hypot(d.x1 - d.x0, d.y1 - d.y0),
            }
          : null;
      const landed = stepLift(fig.lift, ground, dt, leap);
      if (landed > 6) this.dust(f.x, f.y - ground * k, 10, 14);
      // a body through the stone, or a fighter knocked into it, topples it too
      const st = t.stone;
      if (
        f.alive &&
        Math.hypot(f.kx, f.ky) > 2 &&
        Math.hypot(f.x - st.x, f.y - st.y) < st.w / 2 + RT_BODY.radius
      )
        this.toppleStone(Math.atan2(f.ky, f.kx));
    }
    if (!t) return;
    const st = t.stone;
    if (!st.falling && st.lean === 0)
      for (const b of fight.bodies) {
        if (!b.active || Math.hypot(b.x - st.x, b.y - st.y) > st.w / 2 + b.radius) continue;
        this.toppleStone(Math.atan2(b.vy, b.vx));
        break;
      }
    const was = st.falling;
    if (stepStone(t, dt)) {
      // where it struck, along its length
      for (let i = 1; i <= 4; i++) {
        const u = i / 4;
        this.dust(st.x + Math.cos(st.dir) * st.h * u, st.y + Math.sin(st.dir) * st.h * u, 8, 22);
      }
      this.shakes.shake(this.now, 10, 0.35);
    }
    if (this.drawnTilt !== this.tiltDeg) {
      this.drawnTilt = this.tiltDeg;
      drawTerrain(this.terrainLayer, t, k, this.topDown);
      drawStone(this.stone, this.stoneShadow, t, k, this.topDown);
    } else if (was) drawStone(this.stone, this.stoneShadow, t, k, this.topDown);
    // the stone sorts with the figures by where its foot (or, fallen, its far end) meets the ground
    this.stone.zIndex = st.y + Math.max(0, Math.sin(st.dir) * Math.sin(st.lean) * st.h);
  }

  /** Figures keep a least size on screen, so a Core Formation valley still shows who is where. */
  private figureScale() {
    const ppm = this.world.scale.x || 1;
    return Math.max(1, 16 / (RT_BODY.radius * 2 * ppm));
  }

  /** R4: the rig's tier by how long a figure is on screen, with a 10% margin either way so it doesn't flicker. */
  private stepTier() {
    const px = RIG.length * (this.world.scale.x || 1);
    const m = this.tier;
    const full = RIG.tierFull * (m === 'full' ? 0.9 : 1.1);
    const sym = RIG.tierSymbol * (m === 'symbol' ? 1.1 : 0.9);
    this.tier = px >= full ? 'full' : px >= sym ? 'frozen' : 'symbol';
  }

  /** O (R4's dev screen): everyone into the next outfit; says which the first fighter wears. */
  cycleOutfits(): string {
    this.outfitShift = (this.outfitShift + 1) % OUTFITS.length;
    this.figures.forEach((fig, i) => fig.rig.setOutfit(outfitOf(i + this.outfitShift)));
    return outfitOf(this.outfitShift).name;
  }

  /** Where a fighter's right hand is in u while its rig draws, for the blade it holds (LookWorld.handOf). */
  handOf(fighter: number): Vec | null {
    const h = this.figures[fighter]?.rig.handAt();
    return h ? { x: h.x * U, y: h.y * U } : null;
  }

  private drawFigures(fight: RtFight, dt: number) {
    const least = this.figureScale();
    const k = this.lean;
    const topDown = this.topDown;
    this.stepTier();
    for (const f of fight.fighters) {
      const fig = this.figures[f.index]!;
      const rig = fig.rig;
      if (!f.alive || f.fled) fig.fade = Math.max(0, fig.fade - dt * (f.fled ? 3 : 0.6));
      // (R2c: a staggered fighter reels)
      const sway = f.stagger > 0 && f.alive ? Math.sin(this.now * 9 + f.index) * 0.14 : 0;
      // R3: drawn at its height (looking straight down, a touch bigger the higher it is, its shadow cast off by the
      // sun); R4: the rig lies in the ground's plane, so a tilt squashes it with the ground
      const z = fig.lift.z;
      const ground = this.terrain ? groundAt(this.terrain, f.x, f.y) : 0;
      const air = Math.max(0, z - ground);
      const alpha = fig.fade * this.kits[f.index]!.water.bodyAlpha();
      const rc = rig.recoil;
      const x = f.x + rc.x;
      const y = f.y - z * k + rc.y;
      rig.root.position.set(x, y);
      rig.root.rotation = f.facing + sway;
      rig.root.scale.set(1 + 0.06 * air);
      rig.root.alpha = alpha;
      rig.root.zIndex = f.y + (ground > 0.2 || z > 0.4 ? 10000 : 0);
      rig.blade = this.kits[f.index]!.iron.bladeAngle;
      rig.step(f, dt, dt * f.tempo, x, y, air);
      rig.stepAvatar(dt, x, y, f.facing);
      if (rig.avatar) rig.avatar.alpha = RIG.avatarAlpha * alpha;
      rig.draw(this.tier, f.index);
      const shadowOn = this.terrain !== null && this.tier !== 'symbol';
      fig.shadow.visible = shadowOn && alpha > 0.05;
      if (shadowOn) {
        const off = sunOffset(air, topDown);
        fig.shadow.position.set(f.x + off.x, f.y - ground * k + off.y);
        fig.shadow.scale.set(1 / (1 + 0.08 * air));
        fig.shadow.alpha = alpha;
      }
      fig.flash = Math.max(0, fig.flash - dt * 6);
      // (R2c: a staggered fighter reels, drawn a dim gold; one gathering its Shield glows pale blue)
      rig.tint =
        fig.flash > 0.5
          ? 0xfff0e0
          : !f.alive
            ? 0x666666
            : f.stagger > 0
              ? 0xd8b060
              : f.gathering > 0
                ? 0x9fd8ff
                : 0xffffff;
      // Bars over the head (kept unsquashed by the tilt).
      const w = 1.4 * least;
      fig.bars.visible = f.alive && !f.fled;
      fig.bars.position.set(f.x - w / 2, f.y - z * k - (this.tier === 'symbol' ? 1.1 * least : 1.3));
      fig.bars.scale.set(1, 1 / Math.cos(Math.atan(k)));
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
    // R2b's hit shake on top, on real time.
    this.impactShakes.offset(this.realNow, this.impactKick);
    this.kick.x += this.impactKick.x;
    this.kick.y += this.impactKick.y;
    // R3: the tilt squashes the ground on y; heights are drawn up it (view.ts)
    const squash = Math.cos(Math.atan(this.lean));
    this.world.scale.set(scale, scale * squash);
    this.world.position.set(
      W / 2 - (this.camX + this.kick.x / U) * scale,
      H / 2 - (this.camY + this.kick.y / U) * scale * squash,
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
