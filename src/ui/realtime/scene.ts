// The real-time fight drawn (plan.md, R0 and R1): the arena, the figures, the camera and the four looks. It reads the
// fight's state and the events of each step and draws; it never changes the fight.
//
// R1: the looks are the mod's own (jlaxionships' Technique Studio, docs/atlas), brought over close to line for line on
// a stand-in for Starsector's engine (ss/engine.ts: GL11, sprites, the engine's particles, one batched mesh per blend
// run), with Jan's saved sliders: Iron Edge Sword's steel cut for the held crescent (ss/ironEdge.ts), Ice Shard
// (ss/iceShard.ts), the Kindling Ring with its homing runes (ss/kindling.ts) and Water Escape (ss/water.ts). They
// draw in the mod's units, 22.2 u to a metre, inside the world's metres.
import { Container, Graphics, Matrix, Sprite, Texture, type Application } from 'pixi.js';
import { Streaks } from './streaks.ts';
import { AUTO_TILT, clearTilt } from './autoTilt.ts';
import { RT_ARTS, RT_BODY, type RtArtId, type RtElement } from '../../content/realtime.ts';
import {
  qinggongTarget,
  rtArenaRadius,
  rtSoftTarget,
  type RtBody,
  type RtControls,
  type RtEvent,
  type RtFight,
  type RtFighter,
  type RtLeapTo,
} from '../../core/realtime/fight.ts';
import { hashSeed, mulberry32 } from '../../core/rng.ts';
import { Batch, Color, DEPTH, DETAIL, Particles, STAND, Shakes, U, drawInto, type Vec } from './ss/engine.ts';
import { M } from './ss/motion.ts';
import { ART_LOOKS, FighterTarget, type Look, type LookWorld, type Target } from './ss/look.ts';
import { IceShardLook } from './ss/iceShard.ts';
import { EmberBoltLook } from './ss/emberBolt.ts';
import { BloodNeedleLook } from './ss/bloodNeedle.ts';
import { IronEdgeLook } from './ss/ironEdge.ts';
import { KindlingLook } from './ss/kindling.ts';
import { WaterEscapeLook } from './ss/water.ts';
import { IronFistLook } from './ss/ironFist.ts';
import { WaxingMoonLook } from './ss/waxingMoon.ts';
import { MountainRamLook } from './ss/mountainRam.ts';
import { buildEdgeFog, driftEdgeFog } from './edgeFog.ts';
import { vignetteTexture } from './vignette.ts';
import { VIEW, sunOffset } from './view.ts';
import { groundAt, type RtGroundEvent } from '../../core/realtime/ground.ts';
import { RT_GROUND, RT_QINGGONG } from '../../content/realtimeGround.ts';

import {
  Debris,
  FireView,
  GroundView,
  STONE,
  STONE_DARK,
  STONE_LIT,
  CHAR,
  chunkColours,
  drawThings,
  scarMark,
} from './groundView.ts';
import { FIGURE, FigureBody, auraRadius, realmIndex } from './figureBody.ts';
import { NEVER, syncRock } from './depth.ts';
import { FigurePicture, type FigurePiece } from './figurePicture.ts';
import type { FigureTiles } from './fig3d/layer.ts';
import type { World3d } from './world3d/world.ts';
import { IN_3D } from './world3d/arts.ts';
import type { Looks3d } from './vfx/looks3d.ts';
import { LOOK_PX, SINK } from './ss/motion.ts';
import { FloatSwords } from './floatSword.ts';

/**
 * R5.10.13: the ground meant at a point the cursor found: itself if it can be stood on, else the first ground up the
 * face it lies on that can (the hybrid's rock faces and steps run over metres, where the kit's tiers were one line, so
 * the cursor would land partway up a face, at a height no one stands at; Jan: "fix the elevation targeting").
 */
function standable(g: NonNullable<RtFight['ground']>, x: number, y: number): { x: number; y: number } {
  const flat = (px: number, py: number) => {
    const h = groundAt(g, px, py);
    const e = g.cell;
    const most = Math.max(
      Math.abs(groundAt(g, px + e, py) - h),
      Math.abs(groundAt(g, px - e, py) - h),
      Math.abs(groundAt(g, px, py + e) - h),
      Math.abs(groundAt(g, px, py - e) - h),
    );
    return most / e <= RT_GROUND.steep;
  };
  if (flat(x, y)) return { x, y };
  // (up the screen is up the face: a step's or a rock's top lies north of its face, as the view leans)
  for (let d = g.cell * 0.5; d <= 6; d += g.cell * 0.5) if (flat(x, y - d) && groundAt(g, x, y - d) >= groundAt(g, x, y)) return { x, y: y - d };
  return { x, y };
}

const SIDE_COLOURS = [
  { aura: new Color(127, 224, 208), glow: 0x7fe0d0 },
  { aura: new Color(255, 122, 106), glow: 0xff7a6a },
];
const SMOKE = new Color(42, 38, 34, 200);
/** Dust off the ground: pale and warm, as the dry ground is. */
const DUST = new Color(206, 184, 150, 170);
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
/** R5.2: how high a shot is drawn over the ground plane (lift), which its depth reads too: R5.4's seam, where shots get
 *  a height of their own and are drawn at it. */
const drawnHeight = (b: RtBody) => b.z - RT_GROUND.chest + shotRise(b);
/**
 * A bolt flies at the height of the chest it left, not along the ground at its caster's feet (Jan: "make projectiles
 * look 3d and have depth"): metres it is drawn over the ground plane for that, from the first, as the figures stand;
 * its shadow shows over its first RISE seconds. A cut, a thrust or a wave stays with the hand or the ground.
 */
const RISE = 0.12;
/** How many nested ellipses a shot's shadow is drawn in, so its edge fades. */
const SHADOW_STEPS = 6;
/**
 * A step that lands: the speed (m/s) a step kicks dust up from and the speed streaks fly from, seconds a streak
 * lasts, metres the stride pushes the figure forward and back, and the camera's touch (u) at a run.
 */
export const STEPS = { from: 1.5, streakFrom: 6.6, streak: 0.2, surge: 0.07, kick: 1.2 };
/**
 * R5.10.13, qinggong's look: the shock's seconds and its ring from `from` to `to` metres (× reach, a hard landing up
 * to twice), and the figure's sink into its crouch and give as it lands, `dip` metres over `give` seconds.
 */
const QG_LOOK = { shock: 0.3, from: 0.3, to: 1.3, dip: 0.14, give: 0.2 };
/** What the rise goes by: the figures' scale on screen, and how far up the screen a metre of a standing figure is
 *  drawn against a metre of the ground's height (Scene.figure3d), set by the scene each frame. A standing figure's
 *  hands are at its chest from the first, so its bolt is too (Jan: "bolts still come out from the feet"). */
const FIGS = { scale: 1, up: 1 };
/** Metres over the chest a rune rests on its ring (Jan: Kindling Ring's "should shoot up diagonally instead of just
 *  side ways"): flung, it climbs there as it goes out, and loosed at a foe it dives from there. */
const ORBIT_UP = 1.7;
const flying = (b: RtBody) => {
  const d = b.parts[b.part]?.delivery;
  return STAND.on && (d === 'bolt' || d === 'orbit');
};
const shotRise = (b: RtBody) => {
  if (!flying(b)) return 0;
  const chest = RT_GROUND.chest * FIGS.scale * FIGS.up;
  const over = ORBIT_UP * FIGS.scale * FIGS.up;
  if (b.parts[b.part]!.delivery === 'orbit') return chest + over * (1 - Math.exp(-b.t * 4.5));
  const dive = b.part > 0 && b.parts[b.part - 1]!.delivery === 'orbit';
  if (dive) return chest + over * Math.exp(-b.t * 3.5);
  return chest;
};
/** R5.11b's pilot switch: the looks drawn through the converter, in the 3D scene (`&look3d=ember-bolt`, a list, or
 *  `all`); the rest draw on the 2D layer as before. */
const LOOK3D: ReadonlySet<string> = new Set(
  typeof location === 'undefined' ? [] : (new URLSearchParams(location.search).get('look3d') ?? '').split(',').filter(Boolean),
);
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
  /** Where the cultivator's 3D figure stands and faces, and its hand (figureBody.ts). */
  body: FigureBody;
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

/**
 * The camera on the fighter you follow: metres from you to the view's nearer edge, the closest the wheel zooms in,
 * and how far out it may go as a share of your own realm's arena radius (Qi Condensation 16 m, Foundation about
 * 33, Core Formation about 81). Placeholders for Jan's hands. And (Jan: "Maybe even zooming out slightly with
 * speed?") how much further it draws back at your full rush (streaks.ts), and how slowly it eases there and back
 * (a second's rate, kept slow so the view never jerks: the camera write-ups' warning).
 */
export const CAM = { half: 10, least: 4, reach: 0.4, speedOut: 0.2, speedEase: 1.2 };
/** The marks at the screen's edge for the fighters off it: pixels in from the edge, and their size. */
const EDGE = { inset: 44, size: 20, bottom: 120 };

/** R5.10.13: seconds a fighter's drawn height takes to ease out a snap up or down (Scene.zLag). */
const STEP_EASE = 0.09;

export class RtScene implements LookWorld {
  /** The view's frame: placed and squashed for the tilt (camera). Everything drawn is in `turned`, inside it. */
  readonly world = new Container();
  /**
   * The camera's turn (`&turn`, a trial; Jan: "a camera that turns"): the world in metres, turned by `yaw` about the
   * point the view follows, inside the squashed frame, so the ground and what lies on it turn as the 3D camera does.
   * What is drawn up the screen by a height still goes up the world's north here (lift, the looks): docs/turn-camera.md.
   */
  private readonly turned = new Container();
  /** Radians the camera is turned from looking north, clockwise on the screen (0: the old fixed view). */
  yaw = 0;
  /** The world's way that shows up the screen (north, turned by yaw). */
  private get upX() {
    return -Math.sin(this.yaw);
  }
  private get upY() {
    return -Math.cos(this.yaw);
  }
  /** Whether the camera is turned off north (the 2D depth test, which takes south as nearer the eye, is off). */
  private get isTurned() {
    return Math.abs(Math.sin(this.yaw)) > 1e-3 || Math.cos(this.yaw) < 0;
  }
  /** The matrix from the world's metres to the canvas's px: turned about its pivot, then squashed and placed. */
  private screenMatrix(out = new Matrix()) {
    const s = this.world.scale;
    const p = this.world.position;
    const c = Math.cos(this.yaw);
    const n = Math.sin(this.yaw);
    const px = this.turned.pivot.x;
    const py = this.turned.pivot.y;
    out.a = s.x * c;
    out.c = -s.x * n;
    out.b = s.y * n;
    out.d = s.y * c;
    // (the pivot stays where it is: it is the turn's centre)
    out.tx = p.x + s.x * px - (out.a * px + out.c * py);
    out.ty = p.y + s.y * py - (out.b * px + out.d * py);
    return out;
  }
  private readonly floor = new Graphics();
  /** Fog over the arena's edge and all past it (Jan: "use fog to signify the borders"): built once a fight, still. */
  private readonly fog = new Container();
  private fogToken = 0;
  /** R5.10.7: the style's dark corners, over the whole picture, fog and all (vignette.ts; world3d's atmosphere). */
  private readonly vignette = new Sprite();
  private vignetteFor = '';
  private readonly figures: Figure[] = [];
  private readonly figureLayer = new Container();
  /** The wind streaks off fighters in the air, and how far the camera has drawn back for your speed (CAM.speedOut). */
  private readonly wind = new Streaks();
  private speedBack = 0;
  /** Zoomed out past FIGURE.farPx a figure on screen, each fighter is drawn as its symbol (drawSymbols), kept with a
   *  margin so it doesn't flicker. */
  private far = false;
  /**
   * R5a: the ground (its lit tiers, the landing strips of what is about to fall), the shadows on it, the
   * things standing on it, the tree crowns over the figures, and the bars, kept over everything.
   */
  private readonly groundLayer = new Container();
  private groundView: GroundView | null = null;
  /** Cracks round what was carved, kept; the chunks a break throws, and their shadows. */
  private readonly decals = new Graphics();
  private readonly chunkLayer = new Graphics();
  private readonly chunkShadows = new Graphics();
  private debris: Debris | null = null;
  /** R5: fire, ash and water over the ground. */
  private fireView: FireView | null = null;
  private readonly fireLayer = new Container();
  private readonly flameLayer = new Container();
  private decalLean = -1;
  private scars = 0;
  /**
   * While the scene draws, every fighter and body sits at its height up the screen (lift): their true y, kept to put
   * back. The looks draw where the fight says things are, so this is what carries them up a ledge with their caster.
   */
  private readonly trueY: number[] = [];
  /** Their true x, kept the same way: the camera's turn (`&turn`) lifts along the world's way up the screen, which
   *  is not north once it turns, so x moves too (upX; 0 looking north). */
  private readonly trueX: number[] = [];
  /** A fighter's true x: its x, or while lifted the one kept. */
  private xOf(i: number) {
    const f = this.fight?.fighters[i];
    return this.lifted ? (this.trueX[i] ?? f?.x ?? 0) : (f?.x ?? 0);
  }
  /**
   * R5.10.13: each fighter's height as drawn (Jan: "Its so jumpy and not seamless at all"): the rules' feet snap from
   * cell to cell; what rises or falls faster than a walkable slope is taken into `zLag` and eased out over STEP_EASE
   * seconds, so the figure and the camera glide over a step and a lumpy top while a slope is drawn as walked. (The
   * stair smoothing of shipped first-person games: the body snaps, the view's offset decays.) In the air, as it is.
   */
  private readonly zLag: number[] = [];
  /** R5.10.13: when each fighter last landed a qinggong jump (realNow), for its give (dip); and the small shocks. */
  private readonly landAt: number[] = [];
  private shocks: { x: number; y: number; t: number; big: number }[] = [];
  private readonly zWas: [number, number, number][] = [];
  private readonly trueBodyY: number[] = [];
  private readonly trueBodyVy: number[] = [];
  private readonly trueBodyX: number[] = [];
  private readonly trueBodyVx: number[] = [];
  private lifted = false;
  private readonly warn = new Graphics();
  private readonly shadowLayer = new Container();
  private readonly thingShadows = new Graphics();
  /**
   * Where the cursor points (Jan: "our cursor could use a light or a pip/indicator to show which surface its pointing
   * at"): the canvas point the screen hands over each frame (null off the canvas), and its mark on the ground it
   * meets: a pool of light and a ring lying on that surface, with a tick up or down when it is higher or lower
   * than where you stand.
   */
  pointer: { x: number; y: number } | null = null;
  /** The footsteps' marks (footfall): rings spreading on the ground and streaks behind a runner. */
  private readonly stepMarks = new Graphics();
  private streaks: { x: number; y: number; dx: number; dy: number; len: number; t: number }[] = [];
  private stepsSeen: number[] = [];
  private readonly pointerMark = new Graphics();
  /** The shadows under the bolts in flight (markDepths), drawn again each frame. */
  private readonly shotShadows = new Graphics();
  private readonly things = new Graphics();
  private readonly crowns = new Graphics();
  private readonly barLayer = new Container();
  /** Marks at the screen's edge pointing to the fighters off it (on the screen, over the world). */
  private readonly edges = new Graphics();
  /** Whether the fight's ground is drawn (off for the stress test's whole-arena view). */
  withTerrain = false;
  /** Degrees the camera tilts back from straight down (R3): 0 top-down, VIEW.preset the 3/4 view. */
  tiltDeg = 0;
  /** The facing figure i is drawn at (its body's: the way it moves, or its aim as it strikes), or null. */
  figureFacing(i: number): number | null {
    return this.figures[i]?.body.facing ?? null;
  }
  /** R5.6: where fighter i's feet are drawn on the canvas (CSS px), how many px a metre of it is, and how it shows. */
  figureSpot(i: number): { x: number; y: number; ppm: number; alpha: number; drop: number } | null {
    const fig = this.figures[i];
    if (!fig) return null;
    const root = fig.body.root;
    const p = root.getGlobalPosition();
    const wt = root.worldTransform;
    // (`drop`: px from there down to the ground under it, while it is in the air)
    const drop = (this.airOf[i] ?? 0) * this.lean * Math.cos(Math.atan(this.lean)) * this.figureLayer.worldTransform.d;
    return { x: p.x, y: p.y, ppm: Math.hypot(wt.a, wt.b), alpha: root.alpha, drop };
  }
  /** R5.10: where fighter i's figure stands in the 3D scene (fig3d/layer.ts SpotSource.figurePlace). */
  figurePlace(i: number): { x: number; y: number; z: number; scale: number; alpha: number; flash: number } | null {
    const fig = this.figures[i];
    const f = this.fight?.fighters[i];
    if (!fig || !f) return null;
    const root = fig.body.root;
    const squash = Math.cos(Math.atan(this.lean));
    const wt = root.worldTransform;
    return {
      x: root.position.x,
      // (the root is drawn at y − z·k, squashed: its ground y back)
      y: root.position.y / squash + this.zDrawn(i) * this.lean,
      z: this.zDrawn(i),
      // (without the 2D body's growth with height, R3's stand-in for being nearer the eye: the 3D figure's height
      // is drawn as height; Jan: "does the jumping/mountain leap/dashes have that weird size increase still")
      scale: Math.hypot(wt.a, wt.b) / (root.scale.x || 1) / (this.world.scale.x || 1),
      alpha: root.alpha,
      // (struck: the figure flashes white, fading in a sixth of a second)
      flash: fig.flash,
    };
  }
  /** A beat's flash (the VFX library's, vfx3d.ts): every figure within `reach` metres of (x, y) flashes by `k`. */
  flashNear(x: number, y: number, reach: number, k: number) {
    const fighters = this.fight?.fighters ?? [];
    for (const f of fighters) {
      const fig = this.figures[f.index];
      if (fig && f.alive && Math.hypot(this.xOf(f.index) - x, (this.trueY[f.index] ?? f.y) - y) <= reach) fig.flash = Math.max(fig.flash, k);
    }
  }
  /**
   * `&autotilt` (autoTilt.ts): the steepest tilt, no more than `base`, from which you and the foe nearest you (on the
   * screen or near it) are seen over the rock between you and the eye. Called with nothing lifted.
   */
  clearTilt(base: number): number {
    const fight = this.fight;
    const g = fight?.ground;
    const me = fight?.fighters[this.focus];
    if (!g || !me || !this.withTerrain) return base;
    let foe: RtFighter | null = null;
    let best = CAM.half * 2;
    for (const f of fight.fighters) {
      if (!f.alive || f.fled || f.side === me.side) continue;
      const d = Math.hypot(f.x - me.x, f.y - me.y);
      if (d < best) {
        best = d;
        foe = f;
      }
    }
    // (the ground's way down the screen: south, turned with the camera)
    const opts = { step: g.cell * 0.5, peak: g.peak, wayX: Math.sin(this.yaw), wayY: Math.cos(this.yaw) };
    const at = (x: number, y: number) => groundAt(g, x, y);
    let need = base;
    for (const f of foe ? [me, foe] : [me])
      need = Math.min(need, clearTilt(at, f.x, f.y, this.zDrawn(f.index) + AUTO_TILT.body, base, opts));
    return need;
  }
  /** `&autotilt`: the metres a second you move down the screen, toward the eye (0 moving up it or standing). */
  movingToward(): number {
    const me = this.fight?.fighters[this.focus];
    if (!me) return 0;
    return Math.max(0, me.vx * Math.sin(this.yaw) + me.vy * Math.cos(this.yaw));
  }
  /** R5.10: how the world lies on the screen, for the 3D scene's camera (world3d/world.ts WorldView). */
  worldView() {
    return {
      x: this.world.position.x,
      y: this.world.position.y,
      scale: this.world.scale.x,
      lean: this.lean,
      width: this.app.screen.width,
      height: this.app.screen.height,
      yaw: this.yaw,
      turnX: this.turned.pivot.x,
      turnY: this.turned.pivot.y,
    };
  }
  /** R5.10: the fight's 3D scene (world3d/world.ts), when the fight is drawn in 3D: set before load(). */
  world3d: World3d | null = null;

  /** R5.11: whether an art's look is drawn in the 3D scene (world3d/arts.ts) rather than here. */
  private drawn3d(art: string) {
    return !!this.world3d && this.withTerrain && IN_3D.has(art);
  }

  /** R5.11b's converter (vfx/looks3d.ts): the looks whose drawing calls go to the 3D scene, and where they draw. */
  private looks3d: Looks3d | null = null;
  private readonly in3d = new Set<Look>();
  /** Whether a look is drawn through the converter: `&look3d=ember-bolt` (a list, or `all`), the pilot's switch. */
  private converted(id: string) {
    return !!this.world3d && this.withTerrain && (LOOK3D.has(id) || LOOK3D.has('all'));
  }
  /**
   * Where a look's drawn point (u, lifted: scene.ts lift) is in the 3D scene: it keeps its offset from the nearest
   * body or fighter as drawn, and that one stands where it truly is (a bolt at the height it flies, a fighter at its
   * chest), so a bolt's tail trails the bolt and a gather sits at the hands. Nothing near: the ground there.
   */
  private readonly place3d = (xu: number, yu: number, out: { x: number; h: number; y: number }) => {
    const fight = this.fight;
    const X = xu / U;
    const Y = yu / U;
    out.x = X;
    out.y = Y;
    out.h = fight?.ground ? groundAt(fight.ground, X, Y) : 0;
    if (!fight || !this.lifted) return;
    let best = 36;
    fight.fighters.forEach((f, i) => {
      const d = (f.x - X) ** 2 + (f.y - Y) ** 2;
      if (d >= best) return;
      best = d;
      out.h = this.zDrawn(i) + RT_GROUND.chest * FIGS.scale;
      out.x = (this.trueX[i] ?? f.x) + (X - f.x);
      out.y = (this.trueY[i] ?? f.y) + (Y - f.y);
    });
    fight.bodies.forEach((b, i) => {
      if (!b.active) return;
      const d = (b.x - X) ** 2 + (b.y - Y) ** 2;
      if (d >= best) return;
      best = d;
      out.h = b.z - RT_GROUND.chest + shotRise(b) / FIGS.up;
      out.x = (this.trueBodyX[i] ?? b.x) + (X - b.x);
      out.y = (this.trueBodyY[i] ?? b.y) + (Y - b.y);
    });
  };
  /** A look drawn through the converter: its drawing calls to the 3D scene while it draws. */
  private drawLook(l: Look, below: boolean) {
    if (!this.in3d.has(l)) return l.draw(1, below);
    SINK.to = this.looks3d;
    try {
      l.draw(1, below);
    } finally {
      SINK.to = null;
    }
  }
  /** R5.10: the ground is drawn in the 3D scene, so the fight's own drawing of it is hidden. */
  set groundIn3d(on: boolean) {
    this.floor.visible = !on;
    this.groundLayer.visible = !on;
  }
  private airOf: number[] = [];
  private readonly figurePicture = new FigurePicture();
  /**
   * R5.6: the 3D figures this frame (the canvas fig3d/layer.ts keeps their tiles on, and how the tiles lie), shown
   * in the scene's own order: each figure's shadow tile on the ground under it and its body tile at its feet, at
   * that figure's depth, so rock nearer the eye hides it and the fog and the looks' upper layer are over it.
   */
  showFigures3d(canvas: HTMLCanvasElement | null, tiles: FigureTiles | null) {
    const fight = this.fight;
    const pieces: FigurePiece[] = [];
    // (R5.10: drawn live in the 3D scene, there is no canvas of tiles; only the swords follow below)
    if (canvas && fight && tiles) {
      const rock = !!fight.ground && this.withTerrain;
      const margin = this.figureMargin();
      const tilt = Math.atan(this.lean);
      const bodies: FigurePiece[] = [];
      for (const f of fight.fighters) {
        if (!tiles.shown[f.index]) continue;
        const at = this.figureSpot(f.index);
        if (!at || at.alpha <= 0.02) continue;
        // a tile's side on the screen, the feet in its middle and `above` of the way down it
        const side = tiles.across * at.ppm * tiles.size;
        const x0 = at.x - side / 2;
        const y0 = at.y - side * tiles.above;
        const piece = (k: number, dx: number, dy: number): FigurePiece => {
          const u0 = (k % tiles.cols) / tiles.cols;
          const v0 = Math.floor(k / tiles.cols) / tiles.rows;
          return {
            x0: x0 + dx,
            y0: y0 + dy,
            x1: x0 + dx + side,
            y1: y0 + dy + side,
            u0,
            v0,
            u1: u0 + 1 / tiles.cols,
            v1: v0 + 1 / tiles.rows,
            depthY: rock ? f.y + margin : NEVER,
            floor: f.z + 0.3,
            alpha: at.alpha,
            ghost: f.index === this.focus,
          };
        };
        // the shadow on the ground under it: down by its height, and slid along the sun by that height
        const high = tilt > 0.05 ? at.drop / Math.sin(tilt) : 0;
        pieces.push({
          ...piece(f.index * 2 + 1, tiles.sun.x * high, at.drop + tiles.sun.z * high * Math.cos(tilt)),
          ghost: false,
        });
        bodies.push(piece(f.index * 2, 0, 0));
      }
      // (every shadow under every body, and the bodies nearer the eye over those further)
      bodies.sort((p, q) => p.depthY - q.depthY);
      for (const b of bodies) pieces.push(b);
    }
    // (its pieces are in the screen's px: the world's own place and scale undone)
    // (and the camera's turn: the inverse of the whole world's matrix)
    const px = this.screenMatrix().invert();
    this.figurePicture.container.setFromMatrix(px);
    this.figurePicture.show(canvas, !!tiles?.changed, pieces, !!tiles?.smooth);
    // the melee swords floating by their wielders (floatSword.ts), in the same px, under and over the figures
    for (const layer of [this.swords.under, this.swords.over]) layer.setFromMatrix(px);
    const dt = Math.min(0.1, Math.max(0, this.realNow - this.swordsAt));
    this.swordsAt = this.realNow;
    this.swords.frame(
      tiles ? fight : null,
      (i) => {
        if (!tiles?.shown[i]) return null;
        const at = this.figureSpot(i);
        const f = fight?.fighters[i];
        if (!at || !f) return null;
        return {
          x: at.x,
          y: at.y,
          ppm: at.ppm * tiles.size,
          alpha: at.alpha,
          facing: this.figureFacing(i) ?? f.facing,
          ground: at.ppm,
          // (liftToChest: a chest's height up the tilted ground, squashed with it)
          chest: RT_GROUND.chest * FIGS.scale * FIGS.up * this.lean * Math.cos(Math.atan(this.lean)) * at.ppm,
        };
      },
      (i) => this.kits[i]?.iron.swing ?? null,
      Math.atan(this.lean),
      this.realNow,
      dt,
    );
  }
  /** R5.6: how fighter i's floating sword leads its body (floatSword.ts SwordLead), or null. */
  figureSwing(i: number) {
    return this.swords.lead(i);
  }
  private readonly swords = new FloatSwords();
  private swordsAt = 0;
  /**
   * The figures in 3D as the layer draws them: their size against a fighter's, so what is drawn at a figure's chest
   * is at the chest drawn (Jan: "Just make sure its chest height").
   */
  figure3d = { size: 1 };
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
  /** Where the view is centred with no one to follow (metres), moved by pan(). */
  private freeX = 0;
  private freeY = 0;
  /** Moves a view that follows no one by this many px of the screen. */
  pan(dx: number, dy: number) {
    const s = this.world.scale;
    const fx = dx / (s.x || 1);
    const fy = dy / (s.y || 1);
    // (the screen's way, turned back into the world's)
    const c = Math.cos(this.yaw);
    const n = Math.sin(this.yaw);
    this.freeX += c * fx + n * fy;
    this.freeY += -n * fx + c * fy;
  }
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
    this.shadowLayer.addChild(this.thingShadows, this.chunkShadows, this.shotShadows);
    this.world.addChild(this.turned);
    this.turned.addChild(
      this.floor,
      this.groundLayer,
      this.fireLayer,
      this.decals,
      this.warn,
      this.pointerMark,
      this.stepMarks,
      this.shadowLayer,
      this.things,
      this.chunkLayer,
      this.flameLayer,
      this.fxLayerUnder,
      this.figureLayer,
      this.wind.layer,
      this.swords.under,
      this.figurePicture.container,
      this.swords.over,
      this.crowns,
      this.fog,
      this.fxLayerOver,
      this.barLayer,
    );
    app.stage.addChild(this.world, this.vignette, this.edges);
    this.vignette.visible = false;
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
    this.wind.clear();
    this.speedBack = 0;
    this.shakes.clear();
    this.impactShakes.clear();
    this.streaks = [];
    this.stepsSeen = [];
    this.tells = [];
    this.locks = [];
    for (const f of this.figures) {
      f.body.root.destroy();
      f.bars.destroy({ children: true });
    }
    this.figures.length = 0;
    this.drawFloor(fight);
    this.drawFog(fight);
    this.groundLayer.removeChildren();
    this.fireLayer.removeChildren();
    this.flameLayer.removeChildren();
    this.fireView = null;
    this.groundView?.destroy();
    this.groundView = null;
    this.debris = null;
    this.decalLean = -1;
    this.scars = 0;
    for (const gr of [
      this.warn,
      this.thingShadows,
      this.things,
      this.crowns,
      this.decals,
      this.chunkLayer,
      this.chunkShadows,
    ])
      gr.clear();
    if (this.withTerrain && fight.ground) {
      this.groundView = new GroundView(fight.ground);
      if (this.world3d) this.groundView.useLive(this.world3d);
      this.groundLayer.addChild(this.groundView.sprite);
      this.fireView = new FireView(fight.ground);
      this.fireLayer.addChild(this.fireView.stain);
      this.flameLayer.addChild(this.fireView.flames);
      this.debris = new Debris(fight.seed);
      this.fireLayer.addChild(this.debris.resting);
    }
    this.targets = fight.fighters.map((f) => new FighterTarget(f));
    // R5.11b: the looks drawn through the converter throw their particles into the 3D scene too
    this.in3d.clear();
    if (this.looks3d) {
      this.looks3d.group.removeFromParent();
      this.looks3d.dispose();
      this.looks3d = null;
    }
    if (this.world3d && this.withTerrain && LOOK3D.size) {
      // (made by the world, which has three.js loaded; their bolts' lights made now too, as the fight loads, so the lit
      // materials' one recompile is not mid-fight)
      this.looks3d = this.world3d.makeLooks3d();
      this.looks3d.place = this.place3d;
      this.world3d.vfx.readyLights();
    }
    const parts = this.looks3d?.particles;
    const world3dLooks: LookWorld = parts
      ? new Proxy(this as LookWorld, { get: (t, p) => (p === 'particles' ? parts : Reflect.get(t, p, t)) })
      : this;
    const lw = (id: string) => (this.converted(id) ? world3dLooks : this);
    this.kits = fight.fighters.map((f) => {
      const iron = new IronEdgeLook(this, f.index);
      // (R5.6: the blade floats by the 3D figure, floatSword.ts, not in the hand)
      iron.floating = true;
      const shard = new IceShardLook(this, f.index);
      const ring = new KindlingLook(this, f.index);
      const water = new WaterEscapeLook(this, f.index);
      const ember = new EmberBoltLook(lw('ember-bolt'), f.index);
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
        // (R5.11: an art drawn in 3D, world3d/arts.ts, has no 2D look here)
        all: [water, ram, ring, iron, moon, fist, shard, ember, blood].filter((l) => !this.drawn3d(l.id)),
      };
    });
    for (const k of this.kits) for (const l of k.all) if (this.converted(l.id)) this.in3d.add(l);
    for (const f of fight.fighters) this.figures.push(this.makeFigure(f));
  }

  /**
   * The fog (edgeFog.ts): the ground's map is a square a little wider than the arena, and past it there is nothing,
   * so the view cut off at a straight edge. A mist and the travel map's painted cloud banks stand along the arena's
   * edge and cover all beyond, over the ground and whoever stands out there.
   */
  private drawFog(fight: RtFight) {
    const token = ++this.fogToken;
    if (!this.withTerrain || !fight.ground) {
      for (const c of this.fog.removeChildren()) c.destroy();
      return;
    }
    buildEdgeFog(this.fog, fight.radius, `${fight.seed}`, () => token === this.fogToken);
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
    const body = new FigureBody(f);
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
    this.figureLayer.addChild(body.root);
    this.barLayer.addChild(bars);
    return {
      body,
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
    const ge = this.fight.ground?.events;
    if (ge && this.withTerrain) this.groundEvents.push(...ge);
    const k = this.lean;
    if (k > 0 && this.fight.ground) {
      // where each thing happened, up the screen by its height (the screen's up turned with the camera)
      const zf = (i: number) => this.fight.fighters[i]?.z ?? 0;
      const up = (e: { x: number; y: number }, h: number) => {
        e.x += this.upX * h * k;
        e.y += this.upY * h * k;
      };
      for (const e of events) {
        if (e.kind === 'hit') up(e as { x: number; y: number }, zf(e.fighter));
        else if (e.kind === 'release') up(e as { x: number; y: number }, zf(e.fighter));
        else if (e.kind === 'pop')
          up(e as { x: number; y: number }, (this.fight.bodies[e.body]?.z ?? RT_GROUND.chest) - RT_GROUND.chest);
      }
    }
    this.lift();
    try {
      this.hear(events);
    } finally {
      this.unlift();
    }
  }

  private hear(events: readonly RtEvent[]) {
    for (const e of events) {
      if (e.kind === 'hit') {
        const fig = this.figures[e.fighter];
        if (fig) {
          fig.flash = 1;
          fig.body.struck(e.angle);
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
        this.figures[e.fighter]?.body.released(e.art);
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
      this.world3d?.artEvent(e, this.fight);
      for (const k of this.kits)
        for (const l of [k.iron, k.shard, k.ember, k.blood, k.ring, k.fist, k.moon, k.ram])
          if (k.all.includes(l)) l.onEvent(e);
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
    this.groundIn3d = !!this.groundView?.drawnLive;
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
    this.easeHeights(fight, dt);
    this.lift();
    try {
      this.frameLifted(fight, dt, realDt);
    } finally {
      this.unlift();
    }
    this.looks3d?.end();
    this.drawPointer(fight);
    driftEdgeFog(this.fog, this.realNow);
    this.drawAtmosphere();
  }

  /** R5.10.7: the edge fog lit by the hour and the style, and the frame's dark corners over everything (world3d). */
  private drawAtmosphere() {
    const a = this.world3d?.atmosphere() ?? null;
    this.fog.tint = a ? a.fog : 0xffffff;
    const v = this.vignette;
    v.visible = !!a && a.vignette > 0.001;
    if (!a || !v.visible) return;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const key = `${Math.round(W)}x${Math.round(H)}`;
    if (key !== this.vignetteFor) {
      this.vignetteFor = key;
      const old = v.texture;
      v.texture = vignetteTexture(W / Math.max(1, H));
      if (old && old !== Texture.EMPTY) old.destroy(true);
    }
    v.position.set(0, 0);
    v.width = W;
    v.height = H;
    v.alpha = Math.min(1, a.vignette);
  }

  private frameLifted(fight: RtFight, dt: number, realDt: number) {
    // (R5.11b: the converter's draws are filled again this frame, and its particles move on; and a bolt of a look it
    // draws lights what is round it as it flies, in its element's colour: the VFX library's held lights)
    if (this.looks3d) {
      this.looks3d.begin();
      this.looks3d.step(dt);
      fight.bodies.forEach((b, i) => {
        const look = ART_LOOKS[b.art];
        if (!b.active || !flying(b) || !look || !this.converted(look)) return;
        const h = b.z - RT_GROUND.chest + shotRise(b) / FIGS.up;
        this.world3d!.holdLight(i, this.trueBodyX[i] ?? b.x, h + 0.3, this.trueBodyY[i] ?? b.y, plainColour(b.art), b.basic ? 3 : 7, 6);
      });
    }
    // Each fighter's looks play on its own clock (R2), as its rules do.
    // (what a look throws off as it steps, the burst as a shot leaves, is at the chest too, where the figures
    // stand; the water's is the ground's)
    this.liftToChest(fight, 1);
    this.kits.forEach((k, i) => {
      const kdt = dt * (fight.fighters[i]?.tempo ?? 1);
      for (const l of k.all) if (l !== k.water) l.step(kdt);
    });
    this.liftToChest(fight, -1);
    this.kits.forEach((k, i) => k.water.step(dt * (fight.fighters[i]?.tempo ?? 1)));
    this.stepView(fight, dt);
    this.drawFigures(fight, dt);
    this.wind.update(fight, dt, this.lean, this.figureScale(), (i) => (this.lifted ? (this.trueY[i] ?? fight.fighters[i]!.y) : fight.fighters[i]!.y));
    this.drawSteps(dt);
    this.camera(fight, realDt);
    const ground = this.withTerrain ? this.groundView : null;
    // (the 2D depth test takes south as nearer the eye: off while the camera is turned)
    syncRock(ground?.sprite ?? null, fight.ground?.half ?? 1, this.isTurned ? 0 : this.lean);
    FIGS.scale = this.figureScale();
    // a metre up a standing figure against a metre of the ground's height: it stands upright in the world (R5.10.34
    // took its lean away) and is its own size, so what leaves its chest leaves the chest as drawn (Jan: "make it
    // actually come out of the chest")
    FIGS.up = this.lean > 0.05 ? this.figure3d.size : 1;
    this.markDepths(fight);
    if (!this.over.ready) return;
    // (how many screen pixels a unit of the looks is, the world being in metres and the looks in u, so their lines
    // feather their edges over a pixel and a half: motion.ts)
    LOOK_PX.u = (Math.abs(this.world.scale.x) * (this.app.renderer.resolution || 1)) / U;
    // the looks, under the figures and over them
    drawInto(this.under);
    this.under.begin();
    this.drawAuras(fight);
    this.drawMark(fight);
    for (const k of this.kits) for (const l of k.all) this.drawLook(l, true);
    this.under.end();
    drawInto(this.over);
    this.over.begin();
    // (Jan: the Water Escape "looks better from above": it stays on the ground, under the rest)
    for (const k of this.kits) this.drawLook(k.water, false);
    this.liftToChest(fight, 1);
    for (const k of this.kits) for (const l of k.all) if (l !== k.water) this.drawLook(l, false);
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
        // the hand: a small bright mark sweeping across the front of the body, while the fighter is its symbol
        const sweep = deg - 55 + 75 * u;
        const hr = (RT_BODY.radius + 0.12) * U * k;
        if (this.far)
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
   * Condensation 1.5 m across, Foundation 3, Core Formation 6, Nascent Soul 15). Zoomed out past the figures
   * it is the symbol standing for the figure (drawSymbols), never smaller than a mark on the screen.
   */
  private drawAuras(fight: RtFight) {
    const ppm = this.world.scale.x || 1;
    for (const f of fight.fighters) {
      if (!f.alive || f.fled) continue;
      const fig = this.figures[f.index]!;
      const col = fig.flash > 0 ? Color.WHITE : SIDE_COLOURS[f.side % 2]!.aura;
      const r = Math.max(auraRadius(f) * U, this.far ? (14 / ppm) * U : 0);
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
    if (!this.far) return;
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
      if (realm >= realmIndex(FIGURE.avatarFrom)) {
        // the avatar's outline: a tall robe and a head, behind the disc, along the facing
        const L = Math.max(
          FIGURE.length * (FIGURE.avatarSize + FIGURE.avatarGrow * (realm - realmIndex(FIGURE.avatarFrom))) * U,
          34 * px,
        );
        const fx = Math.cos(f.facing);
        const fy = Math.sin(f.facing);
        M.blob(x - fx * L * 0.1, y - fy * L * 0.1, L * 0.55, L * 0.22, deg, col, 0.18 * a);
        M.blob(x + fx * L * 0.33, y + fy * L * 0.33, L * 0.1, L * 0.1, 0, col, 0.22 * a);
      }
      M.blob(x, y, 5 * px, 5 * px, 0, col, 0.95 * a);
      M.blob(x, y, 2.2 * px, 2.2 * px, 0, Color.WHITE, 0.8 * a);
      M.seg(
        x,
        y,
        x + Math.cos(f.facing) * 10 * px,
        y + Math.sin(f.facing) * 10 * px,
        1.6 * px,
        col,
        0.9 * a,
      );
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

  /** Whether the ground is built and shown (GroundView.ready): the fight waits for it. */
  get groundReady(): boolean {
    return !this.withTerrain || !this.groundView || this.groundView.ready;
  }
  /** tan(tilt): how far up the world container's y a metre of height sits. */
  private get lean() {
    return Math.tan((Math.min(VIEW.max, Math.max(0, this.tiltDeg)) * Math.PI) / 180);
  }
  /** 1 looking straight down, 0 by 30°: how much the sun's shadows carry the height. */
  private get topDown() {
    return Math.max(0, 1 - this.tiltDeg / 30);
  }
  /** A fighter's height still to draw up the screen: none while the scene has everything lifted (lift). */
  private zOf(i: number) {
    return this.lifted ? 0 : this.zDrawn(i);
  }
  /** A fighter's height as drawn: its feet's, less what of a snap is still easing out (zLag). */
  private zDrawn(i: number) {
    return (this.fight?.fighters[i]?.z ?? 0) + (this.zLag[i] ?? 0) + this.dip(i);
  }
  /**
   * R5.10.13, qinggong's give: the figure sinks into its crouch before it leaves, and gives at the knees as it lands,
   * springing back over QG_LOOK.give seconds (drawn only).
   */
  private dip(i: number) {
    const f = this.fight?.fighters[i];
    if (!f) return 0;
    if (f.hop && f.hop.t < 0) return -QG_LOOK.dip * (1 + f.hop.t / RT_QINGGONG.crouch);
    const since = this.realNow - (this.landAt[i] ?? -1e9);
    if (since < 0 || since > QG_LOOK.give) return 0;
    const u = since / QG_LOOK.give;
    return -QG_LOOK.dip * Math.sin(Math.PI * Math.min(1, u * 2.5)) ** 2 * (1 - u);
  }
  /** Takes each fighter's snap up or down this frame into its lag, and eases the lag out (zLag). */
  private easeHeights(fight: RtFight, dt: number) {
    const keep = Math.exp(-dt / STEP_EASE);
    fight.fighters.forEach((f, i) => {
      const was = this.zWas[i];
      let lag = (this.zLag[i] ?? 0) * keep;
      // (a qinggong jump, R5.10.13, is drawn as it goes: its arc is already smooth)
      if (was && !f.air && !f.hop) {
        // (what rises or falls past a walkable slope over the way it went: a step, not a slope)
        const along = Math.hypot(f.x - was[0], f.y - was[1]);
        const dz = f.z - was[2];
        const slope = RT_GROUND.steep * along;
        const snap = dz > slope ? dz - slope : dz < -slope ? dz + slope : 0;
        lag -= snap;
      }
      // (a teleport, or a lag past a leap's height: drawn where it is)
      if (Math.abs(lag) > RT_GROUND.leap * f.reach) lag = 0;
      this.zLag[i] = lag;
      this.zWas[i] = [f.x, f.y, f.z];
    });
  }

  /** Moves every fighter and body up the screen by its height × the lean, until unlift puts them back. */
  private lift() {
    const fight = this.fight;
    const k = this.lean;
    if (!fight?.ground || this.lifted) return;
    this.lifted = true;
    // (up the screen: north looking north, the world's way up the screen once the camera turns)
    const ux = this.upX;
    const uy = this.upY;
    const fs = fight.fighters;
    for (let i = 0; i < fs.length; i++) {
      this.trueX[i] = fs[i]!.x;
      this.trueY[i] = fs[i]!.y;
      const h = this.zDrawn(i) * k;
      fs[i]!.x += ux * h;
      fs[i]!.y += uy * h;
    }
    const bs = fight.bodies;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i]!;
      this.trueBodyX[i] = b.x;
      this.trueBodyY[i] = b.y;
      const h = drawnHeight(b) * k;
      b.x += ux * h;
      b.y += uy * h;
      // (Jan: a shot fired down off a ledge "doesn't tilt towards the enemy": a bolt climbing or diving moves up or
      // down the screen as it flies, so the looks, which point a shot along its velocity, are handed that too)
      this.trueBodyVx[i] = b.vx;
      this.trueBodyVy[i] = b.vy;
      if (b.slope !== 0 && !b.hunts) {
        const climb = b.slope * Math.hypot(b.vx, b.vy) * k;
        b.vx += ux * climb;
        b.vy += uy * climb;
      }
    }
  }
  /**
   * While the figures stand (3D), what the looks draw over a fighter (the charge forming, the muzzle's burst, a held
   * blade) is at its chest and hands, not on the ground at its feet: the fighters go up by a chest's height for the
   * looks' upper layer, after the lower one (rings and circles on the ground) is drawn. unlift puts them back.
   */
  private liftToChest(fight: RtFight, way: 1 | -1) {
    if (!this.lifted || !STAND.on) return;
    const up = RT_GROUND.chest * FIGS.scale * FIGS.up * this.lean * way;
    const ux = this.upX;
    const uy = this.upY;
    for (const f of fight.fighters) {
      f.x += ux * up;
      f.y += uy * up;
    }
  }
  private unlift() {
    const fight = this.fight;
    if (!fight || !this.lifted) return;
    this.lifted = false;
    const fs = fight.fighters;
    for (let i = 0; i < fs.length; i++) {
      fs[i]!.x = this.trueX[i]!;
      fs[i]!.y = this.trueY[i]!;
    }
    const bs = fight.bodies;
    for (let i = 0; i < bs.length && i < this.trueBodyY.length; i++) {
      bs[i]!.x = this.trueBodyX[i]!;
      bs[i]!.y = this.trueBodyY[i]!;
      bs[i]!.vx = this.trueBodyVx[i]!;
      bs[i]!.vy = this.trueBodyVy[i]!;
    }
  }
  /** A ground point's y on the screen's plane: up by the ground's height there. */
  private gy(x: number, y: number) {
    const g = this.fight?.ground;
    return g ? y - groundAt(g, x, y) * this.lean : y;
  }

  /**
   * A step lands (Jan: "Make the movement feel snappier and weightier", then of the rings it first drew, "not
   * shockwaves... kicking up some dust"): dust kicked up behind the foot, back along the way it came, more of it the
   * harder the run; at a rush a streak or two of speed behind the body and a touch of the camera for your own. `y`
   * is the ground's place on the screen's plane.
   */
  private footfall(f: RtFighter, y: number, speed: number, left: boolean) {
    const s = this.figureScale();
    const ux = f.vx / speed;
    const uy = f.vy / speed;
    const side = (left ? -1 : 1) * 0.16 * s;
    const fx = f.x - uy * side;
    const fy = y + ux * side;
    const hard = Math.min(1, speed / 7);
    const at = { x: fx * U, y: fy * U };
    for (let i = 0, n = hard > 0.75 ? 3 : 2; i < n; i++) {
      const back = (30 + this.rand() * 70) * (0.5 + hard);
      const wide = (this.rand() - 0.5) * 50;
      this.particles.addSmokeParticle(
        at,
        { x: -ux * back - uy * wide, y: -uy * back + ux * wide - 25 * this.lean },
        (4 + 5 * hard) * (0.6 + this.rand() * 0.8),
        0.4,
        0.5 + this.rand() * 0.4,
        DUST,
        this.rand,
      );
    }
    if (speed > STEPS.streakFrom)
      for (let i = 0; i < 2; i++) {
        const off = (this.rand() - 0.5) * 0.8 * s;
        const up = (0.5 + this.rand() * 1.1) * s * this.lean;
        this.streaks.push({
          x: f.x - uy * off - ux * 0.3 * s,
          y: y + ux * off - uy * 0.3 * s - up,
          dx: -ux,
          dy: -uy,
          len: speed * (0.07 + this.rand() * 0.05),
          t: 0,
        });
      }
    if (f.index === this.focus && hard > 0.7) this.impactShakes.shake(this.realNow, STEPS.kick, 0.07);
  }

  /** The steps' streaks, a frame older; drawn under the figures. */
  private drawSteps(dt: number) {
    const g = this.stepMarks;
    g.clear();
    // (a stalled page can hand over a step of no time, or less)
    dt = Math.max(0, dt);
    // R5.10.13, qinggong's shocks (Jan: "a tiny shockwave during liftoff and landing. Just keep it small"): a thin
    // ring on the ground, thrown out fast and slowing, fading as it goes
    for (const q of this.shocks) {
      q.t += dt;
      const u = q.t / QG_LOOK.shock;
      if (u >= 1) continue;
      const out = 1 - (1 - u) ** 3;
      const r = (QG_LOOK.from + (QG_LOOK.to - QG_LOOK.from) * out) * q.big;
      g.circle(q.x, q.y, r).stroke({
        color: 0xfff6e0,
        width: 0.05 * q.big * (1 - u * 0.6),
        alpha: 0.55 * (1 - u),
      });
    }
    if (this.shocks.length) this.shocks = this.shocks.filter((q) => q.t < QG_LOOK.shock);
    for (const q of this.streaks) {
      q.t += dt;
      const u = q.t / STEPS.streak;
      if (u >= 1) continue;
      const a = q.len * u * 0.5;
      g.moveTo(q.x + q.dx * a, q.y + q.dy * a)
        .lineTo(q.x + q.dx * (a + q.len * (1 - u * 0.5)), q.y + q.dy * (a + q.len * (1 - u * 0.5)))
        .stroke({ color: 0xffffff, width: 0.035 * this.figureScale(), alpha: 0.5 * (1 - u) });
    }
    if (this.streaks.length) this.streaks = this.streaks.filter((q) => q.t < STEPS.streak);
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
        DUST,
        this.rand,
      );
    }
  }

  /**
   * A dust explosion (Jan: "we need actual dust explosions that arent laggy"): where something heavy breaks, comes
   * down or lands, dust thrown out along the ground in a ring that flies fast and settles, a plume going up out of
   * its middle, and a burst at the heart. `metres` is how far out it reaches. Two dozen big soft puffs at most,
   * whatever its size: the size is in the puffs, not in their number.
   */
  private blast(x: number, y: number, metres: number) {
    const m = Math.max(0.6, metres) * U;
    const at = { x: x * U, y: y * U };
    const p = this.particles;
    const ring = Math.max(8, Math.min(14, Math.round(6 + metres * 2)));
    const turn = this.rand() * tau;
    for (let i = 0; i < ring; i++) {
      const a = turn + ((i + this.rand() * 0.7) / ring) * tau;
      const sp = m * (2.4 + this.rand() * 1.4);
      p.addDustParticle(
        at,
        { x: Math.cos(a) * sp, y: Math.sin(a) * sp * 0.62 },
        m * 0.3,
        m * (0.75 + this.rand() * 0.4),
        0.5,
        1.1 + this.rand() * 0.8,
        DUST,
        3.4,
        this.rand,
      );
    }
    const up = 0.35 + Math.min(1, this.lean);
    for (let i = 0; i < 6; i++) {
      const sp = m * (1.2 + this.rand() * 2.2) * up;
      p.addDustParticle(
        at,
        { x: (this.rand() - 0.5) * m * 0.9, y: -sp },
        m * 0.35,
        m * (0.8 + this.rand() * 0.5),
        0.42,
        1.5 + this.rand() * 0.9,
        DUST,
        2.4,
        this.rand,
      );
    }
    p.addDustParticle(at, { x: 0, y: 0 }, m * 0.5, m * 1.5, 0.6, 0.55, DUST, 0, this.rand);
  }

  /**
   * R5a: the ground's step for the view: the texture brought up to the rock's chunks and the lean, debris, dust and shakes
   * from what its events say, then every thing drawn as the rules have it now.
   */
  private stepView(fight: RtFight, dt: number) {
    const g = fight.ground;
    const view = this.groundView;
    if (!g || !view || !this.debris) return;
    const k = this.lean;
    if (this.decalLean !== k) {
      // (the cracks were drawn for the old lean; a dev switch, so they are just dropped)
      this.decalLean = k;
      this.decals.clear();
      this.scars = 0;
    }
    view.sync(k);
    // (a high realm's blow brings a hundred chunks down in a step: the rock redraws for all of them, but only the
    // first dozen throw debris and dust that frame)
    let falls = 0;
    for (const e of this.groundEvents)
      if (e.kind !== 'rockfall' || falls++ < 12) this.onGroundEvent(fight, e);
    this.groundEvents.length = 0;
    this.debris.step(dt, (x, y) => groundAt(g, x, y), 1);
    const hidden = (x: number, y: number, z: number, m: number) => view.hides(x, y, z, m);
    this.debris.draw(this.chunkLayer, this.chunkShadows, k, (x, y) => groundAt(g, x, y), hidden);
    const ty = this.trueY;
    const near = (x: number, y: number, r: number) =>
      fight.fighters.some((f) => f.alive && !f.fled && Math.hypot(this.xOf(f.index) - x, (ty[f.index] ?? f.y) - y) < r);
    // R5.10: drawn in 3D, the things are the scene's (world3d/things.ts); only their landing strips stay drawn here
    // (and only they are drawn: the hidden 2D bodies were rebuilt every frame one leaned or fell)
    const in3d = !!this.world3d && view.drawnLive;
    drawThings(g, this.thingShadows, this.things, this.crowns, this.warn, near, this.now, k, hidden, view.version, in3d);
    this.things.visible = this.thingShadows.visible = this.crowns.visible = !in3d;
    if (in3d) this.world3d!.syncThings(g);
    const fire = this.fireView;
    // R5.11: drawn in 3D, the ground's marks are the ground's own shader's and the fire is flames in the scene
    // (world3d/marks.ts, flames.ts); the 2D stains and flames stay for the 2D grounds
    if (fire) fire.stain.visible = fire.flames.visible = !in3d;
    if (in3d) this.world3d!.syncFire(g, dt, fight);
    else if (fire) {
      fire.sync(
        dt,
        this.now,
        k,
        (x, y) => y - view.height(x, y) * k,
        hidden,
        (x, y) => view.height(x, y),
        view.version,
      );
      // smoke off the fire, a wisp or two a frame
      for (let i = 0; i < 2; i++) {
        const at = this.rand() < 0.5 ? fire.smokeAt(this.rand()) : null;
        if (!at) continue;
        this.particles.addSmokeParticle(
          { x: at.x * U, y: this.gy(at.x, at.y) * U },
          { x: 14 + this.rand() * 10, y: -30 - this.rand() * 30 },
          14 + this.rand() * 16,
          0.3,
          1.2 + this.rand() * 0.8,
          SMOKE,
          this.rand,
        );
      }
    }
  }

  /**
   * R5.2: where the looks are hidden behind rock (ss/engine.ts DEPTH): a mark on every fighter and every shot, where
   * it is drawn, how far its look reaches round it, its y with a margin and the ground it is over. Called lifted.
   */
  private markDepths(fight: RtFight) {
    DEPTH.clear();
    const shadows = this.shotShadows;
    shadows.clear();
    if (!this.withTerrain || !fight.ground || this.lean <= 0.01) return;
    const least = this.figureScale();
    for (const f of fight.fighters) {
      if (this.figures[f.index]!.fade <= 0) continue;
      const fy = this.trueY[f.index] ?? f.y;
      const reach = 3 * Math.sqrt(f.reach) * least;
      DEPTH.add(f.x * U, f.y * U, reach * U, fy + this.figureMargin(), f.z + 0.3);
    }
    const bs = fight.bodies;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i]!;
      if (!b.active) continue;
      const r = Math.max(0.15, b.radius);
      const ty = this.trueBodyY[i] ?? b.y;
      DEPTH.add(b.x * U, b.y * U, Math.max(1.5, r * 6) * U, ty + r + 0.3, drawnHeight(b) - r, flying(b));
      // its shadow on the ground under it, toward the sun's far side: what says it is in the air
      const up = shotRise(b);
      if (up > 0.05) {
        const s = sunOffset(up, this.topDown);
        // (six nested ellipses, so its edge fades: one hard-edged ellipse stepped on the 2D layer, which has no
        // antialiasing; the same darkness at its middle)
        const k = 0.26 * Math.min(1, b.t / RISE);
        const each = 1 - Math.pow(1 - k, 1 / SHADOW_STEPS);
        for (let j = 0; j < SHADOW_STEPS; j++) {
          const grow = 1.4 - (0.7 * j) / (SHADOW_STEPS - 1);
          shadows
            .ellipse(b.x + s.x, this.gy(b.x, ty) + s.y, r * 1.15 * grow, r * 0.8 * grow)
            .fill({ color: 0x000000, alpha: each });
        }
      }
    }
  }

  /** R5.2: metres south of where a figure stands that its drawing reaches (its hem, its feet), scaled as it is. */
  private figureMargin() {
    return RT_BODY.radius * 1.3 * this.figureScale();
  }

  /** The ground's events since the last frame, gathered after each step (onEvents). */
  private readonly groundEvents: RtGroundEvent[] = [];

  private onGroundEvent(fight: RtFight, e: RtGroundEvent) {
    const g = fight.ground!;
    const debris = this.debris!;
    const scale = 1;
    const rock = [STONE, STONE_LIT, STONE_DARK];
    const at = (i: number) => g.things[i]!;
    switch (e.kind) {
      case 'chip': {
        const t = at(e.thing);
        debris.burst(t.x, t.y, t.base + t.h * 0.6, 4, 0.1 * scale, 5 * scale, chunkColours(t.was));
        this.dust(e.x, this.gy(e.x, e.y), 3, 10);
        break;
      }
      case 'crack': {
        const t = at(e.thing);
        debris.burst(t.x, t.y, t.base + t.h * 0.6, 8, 0.12 * scale, 5 * scale, chunkColours(t.was));
        this.dust(t.x, this.gy(t.x, t.y), 6, 14);
        break;
      }
      case 'break': {
        const t = at(e.thing);
        const big = Math.max(t.w, t.d, 2);
        const cols = chunkColours(t.was);
        // (a thing that topples keeps its body; one that shatters or collapses goes to pieces now)
        if (t.kind === 'rubble') {
          debris.burst(e.x, e.y, t.base + 0.5, Math.min(60, Math.round(14 + big * 5)), big * 0.07, (5 + big * 0.5) * scale ** 0.5, cols);
          debris.burst(e.x, e.y, t.base + 1, Math.min(30, Math.round(6 + big * 2)), big * 0.13, (3 + big * 0.3) * scale ** 0.5, cols);
        } else debris.burst(e.x, e.y, t.base + 0.5, 12, big * 0.05, 4 * scale ** 0.5, cols);
        this.blast(e.x, this.gy(e.x, e.y), Math.min(7, 1 + big * 0.55));
        this.shakes.shake(this.now, Math.min(30, 4 + big), 0.25);
        break;
      }
      case 'land': {
        // dust and splinters along where it lay down, and a shake by its size
        const t = at(e.thing);
        const n = Math.max(3, Math.min(10, Math.round(e.length / 3)));
        const tree = t.was === 'tree' || t.was === 'ancient';
        for (let i = 0; i <= n; i++) {
          const u = i / n - 0.5;
          const x = e.x + Math.cos(t.ang) * e.length * u;
          const y = e.y + Math.sin(t.ang) * e.length * u;
          this.dust(x, this.gy(x, y), 6, 12 + t.d * 4);
          debris.burst(x, y, t.base + t.d, 4, t.d * 0.12, 4 * scale ** 0.5, chunkColours(t.was));
        }
        if (tree) {
          // leaves shaken out of the crown where it struck
          const cx = e.x + Math.cos(t.ang) * e.length * 0.5;
          const cy = e.y + Math.sin(t.ang) * e.length * 0.5;
          debris.burst(cx, cy, t.base + 1.5, 40, 0.14, 5, chunkColours('tree').slice(2), null, true);
        }
        this.shakes.shake(this.now, Math.min(45, 8 + e.length * 0.5), 0.45);
        break;
      }
      case 'lean': {
        const t = at(e.thing);
        if (t.kind === 'tree' || t.kind === 'ancient')
          debris.burst(t.x, t.y, t.base + t.h, 16, 0.12, 3, chunkColours('tree').slice(2), null, true);
        break;
      }
      case 'rock': {
        // a chunk struck and holding: chips spat back the way the blow came
        const c = g.chunks[e.chunk]!;
        debris.burst(e.x, e.y, Math.min(c.top, groundAt(g, e.x, e.y)) * 0.5 + 0.6, 7, 0.13, 6, rock, e.dir);
        this.dust(e.x, this.gy(e.x, e.y), 4, 12);
        break;
      }
      case 'rockfall': {
        // a chunk come down: blocks and gravel thrown out by how much rock it was, dust over where it stood
        const c = g.chunks[e.chunk]!;
        const big = Math.cbrt(c.volume);
        const z = groundAt(g, c.x, c.y);
        debris.burst(c.x, c.y, z + e.drop * 0.5, Math.min(46, Math.round(8 + big * 5)), 0.1 + big * 0.07, 3 + big * 1.2, rock, e.dir);
        debris.burst(c.x, c.y, z + e.drop * 0.3, Math.min(60, Math.round(10 + big * 8)), 0.06 + big * 0.025, 2.5 + big * 0.8, rock);
        this.blast(c.x, this.gy(c.x, c.y), Math.min(8, 1.2 + c.r * 0.9 + big * 0.4));
        this.shakes.shake(this.now, Math.min(40, 3 + big * 3), 0.2 + Math.min(0.4, big * 0.04));
        break;
      }
      case 'scar': {
        const view = this.groundView;
        const k = this.lean;
        if (view && this.scars < 160 && !view.hides(e.x, e.y, view.height(e.x, e.y), e.r * 0.5))
          scarMark(this.decals, e.x, e.y, e.r, (x, y) => y - view.height(x, y) * k, this.scars++);
        this.dust(e.x, this.gy(e.x, e.y), 5, 10 + e.r * 3);
        break;
      }
      case 'landed': {
        const f = fight.fighters[e.fighter]!;
        const y = this.gy(f.x, this.trueY[e.fighter] ?? f.y);
        // (R5.10.13: qinggong lands with a small shock, a puff of dust, and a give at the knees)
        if (e.qinggong) {
          this.shocks.push({ x: f.x, y, t: 0, big: f.reach * (1 + Math.min(1, e.drop / 4)) });
          this.dust(f.x, y, 3, 7);
          this.landAt[e.fighter] = this.realNow;
          break;
        }
        if (e.damage > 0) this.blast(f.x, y, 1.8 * f.reach);
        else if (e.drop > 1.5 * f.reach) this.dust(f.x, y, 6, 10);
        if (e.damage > 0 && e.fighter === this.focus) this.impact(Math.min(1, e.damage / f.hpMax / 0.3));
        break;
      }
      case 'jump': {
        const f = fight.fighters[e.fighter]!;
        this.dust(f.x, f.y, 4, 8);
        // (R5.10.13: qinggong leaves the ground with a small shock)
        if (e.qinggong)
          this.shocks.push({
            x: f.x,
            y: this.gy(f.x, this.trueY[e.fighter] ?? f.y),
            t: 0,
            big: f.reach,
          });
        break;
      }
      case 'flat': {
        // a piece of dressing flattened: splinters and a puff, no shake
        const t = g.dress[e.dress]!;
        const cols = t.charred ? CHAR : chunkColours(t.was);
        debris.burst(e.x, e.y, t.base + 1, 6, 0.12, 4, cols);
        if (!t.charred && (t.was === 'tree' || t.was === 'ancient'))
          debris.burst(e.x, e.y, t.base + 2, 8, 0.12, 3, chunkColours('tree').slice(2), null, true);
        break;
      }
      case 'douse':
        // steam where water met fire
        this.dust(e.x, this.gy(e.x, e.y), Math.min(16, 5 + Math.round(e.r * 2)), 12 + e.r * 3);
        break;
      case 'slam': {
        const f = fight.fighters[e.fighter]!;
        if (e.damage > 0) this.blast(e.x, this.gy(e.x, e.y), 1.5 * f.reach);
        else this.dust(e.x, this.gy(e.x, e.y), 8, 14);
        if (e.damage > 0) {
          this.shakes.shake(this.now, Math.min(24, 6 + (e.damage / f.hpMax) * 60), 0.2);
          if (e.fighter === this.focus) this.impact(Math.min(1, e.damage / f.hpMax / 0.3));
        }
        break;
      }
      default:
        break;
    }
  }

  /** Figures keep a least size on screen, so a Core Formation valley still shows who is where. */
  private figureScale() {
    const ppm = this.world.scale.x || 1;
    return Math.max(1, 16 / (RT_BODY.radius * 2 * ppm));
  }

  /** Whether the figures are so small on screen that each fighter is drawn as its symbol, with a 10% margin either
   *  way so it doesn't flicker. */
  private stepFar() {
    const px = FIGURE.length * (this.world.scale.x || 1);
    this.far = px < FIGURE.farPx * (this.far ? 1.1 : 0.9);
  }

  /** Where a fighter's right hand is in u, for the blade it holds (LookWorld.handOf); null while it is its symbol. */
  handOf(fighter: number): Vec | null {
    const h = this.figures[fighter]?.body.handAt();
    return h ? { x: h.x * U, y: h.y * U } : null;
  }

  /** Each fighter's figure body placed and stepped (the 3D figures stand where it is: fig3d/layer.ts), and its bars. */
  private drawFigures(fight: RtFight, dt: number) {
    const least = this.figureScale();
    const k = this.lean;
    const squash = Math.cos(Math.atan(k));
    this.figureLayer.scale.set(1, 1 / squash);
    this.stepFar();
    for (const f of fight.fighters) {
      const fig = this.figures[f.index]!;
      const body = fig.body;
      if (!f.alive || f.fled) fig.fade = Math.max(0, fig.fade - dt * (f.fled ? 3 : 0.6));
      // (R2c: a staggered fighter reels)
      const sway = f.stagger > 0 && f.alive ? Math.sin(this.now * 9 + f.index) * 0.14 : 0;
      // R3: placed at its height, up the screen by it
      const z = f.z;
      const fy = this.lifted ? (this.trueY[f.index] ?? f.y) : f.y;
      const fx = this.xOf(f.index);
      const ground = fight.ground ? groundAt(fight.ground, fx, fy) : 0;
      const air = Math.max(0, z - ground);
      this.airOf[f.index] = air;
      const alpha = fig.fade * this.kits[f.index]!.water.bodyAlpha();
      const rc = body.recoil;
      const x = fx + rc.x;
      const y = fy - z * k + rc.y;
      // (the figures' layer undoes the lean's squash)
      // the stride's push: the figure drives forward off each step and settles as the next lands (STEPS.surge)
      const sp = Math.hypot(f.vx, f.vy);
      const push = sp > 0.5 && air < 0.05 ? (body.surge * STEPS.surge * Math.min(1, sp / 5) * this.figureScale()) / sp : 0;
      body.root.position.set(x + f.vx * push, (y + f.vy * push) * squash);
      const faced = body.face(f, dt);
      body.root.rotation = faced + sway;
      body.root.scale.set(1 + Math.min(0.28, 0.045 * air));
      body.root.alpha = alpha;
      body.blade = this.kits[f.index]!.iron.bladeAngle;
      body.lean = k;
      // (the body is told where the figure stands on the ground, not how high it is drawn: a leap's rise up the
      // screen is not the figure flying north)
      body.step(f, dt, dt * f.tempo, x, fy + rc.y, air);
      if (body.footfalls !== (this.stepsSeen[f.index] ?? 0)) {
        this.stepsSeen[f.index] = body.footfalls;
        if (sp > STEPS.from && !this.far && fig.fade > 0.5)
          this.footfall(f, fy - ground * k, sp, body.footfalls % 2 === 1);
      }
      // (drawn far out as its symbol, it has no hand to hold a blade: handAt)
      body.root.visible = !this.far;
      fig.flash = Math.max(0, fig.flash - dt * 6);
      // Bars over the head (kept unsquashed by the tilt).
      const w = 1.4 * least;
      // (not over your own: Jan, "lose the health bar and mana bar on the character... They already see it on the
      // bottom left")
      fig.bars.visible = f.alive && !f.fled && f.index !== this.focus;
      // (up the screen from the feet, the screen's up turned with the camera, and the bars turned back upright)
      const over = z * k + (this.far ? 1.1 * least : 1.3);
      fig.bars.pivot.x = w / 2;
      fig.bars.position.set(fx + this.upX * over, fy + this.upY * over);
      fig.bars.rotation = -this.yaw;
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
      this.turned.rotation = 0;
      return;
    }
    const fit = Math.min(W, H) / (2 * (fight.radius + 2));
    const me = fight.fighters[this.focus];
    // Centred on you (Jan, after R5.2: "center the camera on the player, make their zoom limited by realm"): the
    // view is CAM.half metres to its nearer edge, the wheel zooms in to CAM.least and out as far as your realm's
    // sense reaches (CAM.reach of your own arena's radius), never past the whole arena. With no one to follow (the
    // stress test) it fits the arena.
    let want = fit;
    let tx = 0;
    let ty = 0;
    if (!me) {
      // no one to follow (the stress test): the wheel zooms in from the whole arena, and a drag moves the view
      this.zoom = Math.min(60, Math.max(1, this.zoom));
      want = fit * this.zoom;
      const reach = fight.radius + 2;
      this.freeX = Math.min(reach, Math.max(-reach, this.freeX));
      this.freeY = Math.min(reach, Math.max(-reach, this.freeY));
      tx = this.freeX;
      ty = this.freeY;
    }
    if (me) {
      const most = Math.min(fight.radius + 2, Math.max(CAM.half, CAM.reach * rtArenaRadius([me.size], fight.feel.maps ?? 1)));
      const half = Math.min(most, Math.max(CAM.least, CAM.half / this.zoom));
      this.zoom = CAM.half / half;
      // (drawn back a little with your speed, eased slowly, the wheel's zoom kept as you set it)
      const rush = Math.min(1, this.wind.rush[this.focus] ?? 0);
      this.speedBack += (rush - this.speedBack) * (1 - Math.exp(-dt * CAM.speedEase));
      want = Math.min(W, H) / (2 * half * (1 + CAM.speedOut * this.speedBack));
      tx = me.x;
      ty = me.y;
    }
    const ease = 1 - Math.exp(-dt * 6);
    this.camScale = this.camScale > 0 ? this.camScale + (want - this.camScale) * ease : want;
    const scale = this.camScale;
    this.camX = tx;
    this.camY = ty;
    // The camera kick (Studio.shake): u in the world, a nudge of the view, never a freeze or a flash.
    this.shakes.offset(this.now, this.kick);
    // R2b's hit shake on top, on real time.
    this.impactShakes.offset(this.realNow, this.impactKick);
    this.kick.x += this.impactKick.x;
    this.kick.y += this.impactKick.y;
    // R3: the tilt squashes the ground on y; heights are drawn up it (view.ts)
    const squash = Math.cos(Math.atan(this.lean));
    STAND.k = 1 / squash;
    STAND.lean = this.lean;
    STAND.fig = this.figureScale();
    this.world.scale.set(scale, scale * squash);
    this.world.position.set(
      W / 2 - (this.camX + this.kick.x / U) * scale,
      H / 2 - (this.camY + this.kick.y / U) * scale * squash,
    );
    // (the camera's turn about the point followed, which stays in the screen's middle)
    this.turned.pivot.set(this.camX, this.camY);
    this.turned.position.set(this.camX, this.camY);
    this.turned.rotation = this.yaw;
    this.drawEdges(fight, W, H);
  }

  /**
   * A mark at the screen's edge for every fighter off it (Jan: "an indicator for enemies/allies that are outside
   * the screen range"): an arrowhead on the line from the middle toward them, in their side's colour, a foe's with a dot behind,
   * bigger the nearer they are. Called lifted, so it points where they are drawn.
   */
  private drawEdges(fight: RtFight, W: number, H: number) {
    const g = this.edges;
    g.clear();
    const me = fight.fighters[this.focus];
    if (!me || this.fixedView) return;
    const m = this.screenMatrix();
    const up = this.lean * this.world.scale.y;
    const x0 = EDGE.inset;
    const y0 = EDGE.inset;
    const x1 = W - EDGE.inset;
    const y1 = H - EDGE.bottom;
    const cx = W / 2;
    const cy = H / 2;
    for (const f of fight.fighters) {
      if (f === me || !f.alive || f.fled) continue;
      // (where they are drawn: turned with the camera, their height straight up the screen)
      const px = m.a * f.x + m.c * f.y + m.tx;
      const py = m.b * f.x + m.d * f.y + m.ty - this.zOf(f.index) * up;
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) continue;
      // where the line from the middle to them leaves the inset box
      const dx = px - cx;
      const dy = py - cy;
      const t = Math.min(
        dx > 0 ? (x1 - cx) / dx : dx < 0 ? (x0 - cx) / dx : Infinity,
        dy > 0 ? (y1 - cy) / dy : dy < 0 ? (y0 - cy) / dy : Infinity,
      );
      const ex = cx + dx * t;
      const ey = cy + dy * t;
      const a = Math.atan2(dy, dx);
      const far = Math.hypot(f.x - me.x, (this.trueY[f.index] ?? f.y) - (this.trueY[me.index] ?? me.y));
      const k = Math.max(0.6, Math.min(1.25, 1.4 - far / (CAM.half * 6)));
      const r = EDGE.size * k;
      const col = SIDE_COLOURS[f.side % 2]!.glow;
      const foe = f.side !== me.side;
      const c = Math.cos(a);
      const n = Math.sin(a);
      g.poly([ex + c * r, ey + n * r, ex - c * r * 0.6 - n * r * 0.75, ey - n * r * 0.6 + c * r * 0.75, ex - c * r * 0.25, ey - n * r * 0.25, ex - c * r * 0.6 + n * r * 0.75, ey - n * r * 0.6 - c * r * 0.75])
        .fill({ color: col, alpha: 0.9 })
        .stroke({ color: 0x0c0a08, width: 1.5, alpha: 0.8 });
      if (foe) g.circle(ex - c * r * 1.3, ey - n * r * 1.3, r * 0.32).fill({ color: col, alpha: 0.9 });
    }
  }

  /** Where a qinggong jump from where you stand toward a point lands, kept while neither moves a tenth of a metre. */
  private jumpMark(fight: RtFight, f: RtFighter, x: number, y: number): RtLeapTo | null {
    const k = this.jumpKept;
    const key = [f.x, f.y, f.z, x, y];
    if (k && k.key.every((v, i) => Math.abs(v - key[i]!) < 0.1)) return k.to;
    const to = qinggongTarget(fight, f, x, y);
    this.jumpKept = { key, to };
    return to;
  }
  private jumpKept: { key: number[]; to: RtLeapTo | null } | null = null;

  /** Draws the cursor's mark on the surface it points at (pointer). Called with nothing lifted. */
  private drawPointer(fight: RtFight) {
    const g = this.pointerMark;
    g.clear();
    const p = this.pointer;
    if (!p || this.focus < 0) return;
    const at = this.toWorld(p.x, p.y);
    const gr = fight.ground;
    const h = gr ? groundAt(gr, at.x, at.y) : 0;
    // (up the screen by its height, the screen's up turned with the camera)
    const ax = at.x + this.upX * h * this.lean;
    const y = at.y + this.upY * h * this.lean;
    const r = 0.5 * this.figureScale();
    const me = fight.fighters[this.focus];
    // R5.10.13: where Space's qinggong lands from here (a jade mark where it isn't the cursor), the ring dimmed when
    // there is nowhere (qinggongTarget, found again only as you or the cursor move a little)
    const to = me && gr ? this.jumpMark(fight, me, at.x, at.y) : null;
    const dim = me && gr && !to ? 0.4 : 1;
    g.circle(ax, y, r * 2.6).fill({ color: 0xfff1c8, alpha: 0.07 * dim });
    g.circle(ax, y, r * 1.5).fill({ color: 0xfff1c8, alpha: 0.09 * dim });
    g.circle(ax, y, r).stroke({ color: 0xfff1c8, width: r * 0.14, alpha: 0.85 * dim });
    g.circle(ax, y, r * 0.14).fill({ color: 0xfff1c8, alpha: 0.9 * dim });
    if (to && Math.hypot(to.x - at.x, to.y - at.y) > 0.3) {
      const tx = to.x + this.upX * to.z * this.lean;
      const ty = to.y + this.upY * to.z * this.lean;
      const d = r * 0.55;
      g.poly([tx, ty - d, tx + d, ty, tx, ty + d, tx - d, ty])
        .fill({ color: 0x9fe8c8, alpha: 0.35 })
        .stroke({ color: 0x9fe8c8, width: r * 0.1, alpha: 0.9 });
    }
    // higher or lower than your own footing: a tick over or under the ring
    const dz = me ? h - me.z : 0;
    if (Math.abs(dz) > RT_GROUND.step) {
      const s = dz > 0 ? -1 : 1;
      const col = dz > 0 ? 0x9fe0ff : 0xffc27a;
      g.moveTo(ax - r * 0.5, y + s * r * 1.35)
        .lineTo(ax, y + s * r * 1.9)
        .lineTo(ax + r * 0.5, y + s * r * 1.35)
        .stroke({ color: col, width: r * 0.16, alpha: 0.9 });
    }
  }

  /** A point on the canvas, in the arena's metres. */
  toWorld(sx: number, sy: number): { x: number; y: number } {
    // (in the view's frame: the world as the camera sees it, before its turn, so up the screen is -y)
    const x = (sx - this.world.position.x) / this.world.scale.x;
    const y = (sy - this.world.position.y) / this.world.scale.y;
    // (and a frame point back into the world: the camera's turn undone about its pivot)
    const c = Math.cos(this.yaw);
    const n = Math.sin(this.yaw);
    const px = this.turned.pivot.x;
    const py = this.turned.pivot.y;
    const wx = (fx: number, fy: number) => px + c * (fx - px) + n * (fy - py);
    const wy = (fx: number, fy: number) => py - n * (fx - px) + c * (fy - py);
    // R5a: with the view leaning, ground at height h shows h × k up the screen: the point meant is the nearest
    // ground (walking in from the near side, down the screen) that shows at the cursor
    const g = this.fight?.ground;
    const k = this.lean;
    if (!g || k <= 0) return { x: wx(x, y), y: wy(x, y) };
    const step = g.cell * 0.5;
    for (let fy = y + g.peak * k; fy > y; fy -= step) {
      const gx = wx(x, fy);
      const gy = wy(x, fy);
      if (fy - groundAt(g, gx, gy) * k <= y) return standable(g, gx, gy);
    }
    return { x: wx(x, y), y: wy(x, y) };
  }

  get liveParticles(): number {
    return this.particles.count;
  }

  destroy() {
    this.fogToken++;
    this.edges.destroy();
    this.world.destroy({ children: true });
  }
}
