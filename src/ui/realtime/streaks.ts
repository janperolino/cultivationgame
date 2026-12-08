// Wind streaks, and the speed they read (Jan, of the glide: "There should definitely be streaks though to make it
// look faster. More streaks the faster you go. Maybe even zooming out slightly with speed?"). How games sell speed
// (racing and flight game write-ups, SuperTuxKart's speed lines): lines of wind whose number and length grow with a
// speed past a threshold, held in the air so they stream past as the body goes by, and a camera that eases back a
// little as it speeds (scene.ts CAM.speedOut). The lines are thin, pale and tapered, never a CG blur.
//
// Each fighter in the air (flying, falling, mid-dash) throws them off by its speed against its cruise, measured from
// how far it moved (so a dash counts as well as a glide). A line is placed in a narrow band behind it, between its
// feet and over its head, and drifts back against its way; it lives a third of a second. View only: the
// rules never see them. The rolls come from a stream of their own (CLAUDE.md), so they shift no one else's.
import { Container, Graphics } from 'pixi.js';
import { RT_BODY } from '../../content/realtime.ts';
import { RT_GROUND } from '../../content/realtimeGround.ts';
import type { RtFight } from '../../core/realtime/fight.ts';
import { hashSeed, mulberry32 } from '../../core/rng.ts';

/**
 * The streaks' numbers (placeholders for Jan's eye): the share of cruise they start at, lines a second at full rush,
 * seconds a line lives, its length (metres, at no rush and at full), how far round the body they come (metres across,
 * × √reach), where along its way (metres ahead of it, so less than 0 is behind; Jan: "more behind the character"),
 * how high (metres from the feet), how fast they drift back (a share of the body's speed), their width,
 * strength and colour, and the most at once.
 */
export const STREAKS = {
  from: 0.35,
  rate: 80,
  life: 0.32,
  len: [0.6, 2.6] as const,
  spread: 0.5,
  along: [-2.6, 0] as const,
  rise: [0.2, 2.2] as const,
  drift: 0.5,
  width: 0.016,
  alpha: 0.55,
  color: 0xf4efe6,
  most: 400,
};

interface Line {
  x: number;
  y: number;
  z: number;
  /** Its way (unit) and length, and how fast it drifts back. */
  dx: number;
  dy: number;
  len: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  strength: number;
  width: number;
}

export class Streaks {
  readonly layer = new Container();
  private readonly g = new Graphics();
  private lines: Line[] = [];
  private readonly roll = mulberry32(hashSeed('view/streaks'));
  /** Each fighter's place last frame, its speed (m/s, eased) and its rush: 0 under STREAKS.from of cruise, 1 at it. */
  private was: ({ x: number; y: number } | null)[] = [];
  private speed: number[] = [];
  readonly rush: number[] = [];
  private owed: number[] = [];

  constructor() {
    this.layer.addChild(this.g);
  }

  clear() {
    this.lines = [];
    this.was = [];
    this.speed = [];
    this.rush.length = 0;
    this.owed = [];
    this.g.clear();
  }

  /**
   * One frame: each fighter's speed and rush measured, its lines thrown off, the lines aged and drawn. `lean` is the
   * view's (a point z up is drawn z·lean up the screen), `big` how much bigger than true the figures are drawn
   * (scene.ts figureScale: zoomed out they grow, and the lines round them with them), `yOf` a fighter's drawn ground y.
   */
  update(fight: RtFight, dt: number, lean: number, big: number, yOf: (i: number) => number) {
    if (dt <= 0) return;
    const S = STREAKS;
    for (const f of fight.fighters) {
      const i = f.index;
      const y = yOf(i);
      const was = this.was[i];
      const now = was ? Math.hypot(f.x - was.x, y - was.y) / dt : 0;
      this.was[i] = { x: f.x, y };
      // (eased a little: a frame's jitter shouldn't flicker the lines)
      this.speed[i] = (this.speed[i] ?? 0) + (Math.min(now, 60) - (this.speed[i] ?? 0)) * (1 - Math.exp(-dt / 0.06));
      const cruise = RT_BODY.walk * f.reach ** fight.feel.walkReach * RT_GROUND.flySpeed;
      const up = f.alive && !f.fled && (f.air || !!f.dash);
      const rush = up ? Math.max(0, Math.min(1.5, ((this.speed[i] ?? 0) / cruise - S.from) / (1 - S.from))) : 0;
      this.rush[i] = rush;
      if (rush <= 0 || this.lines.length >= S.most) {
        this.owed[i] = 0;
        continue;
      }
      // lines owed this frame, by the rush (more the faster, as Jan asked)
      let owed = (this.owed[i] ?? 0) + S.rate * Math.min(1, rush) * rush * dt;
      const sp = Math.max(1e-3, Math.hypot(f.vx, f.vy) > 0.3 ? Math.hypot(f.vx, f.vy) : (this.speed[i] ?? 0));
      const way = Math.hypot(f.vx, f.vy) > 0.3 ? Math.atan2(f.vy, f.vx) : was ? Math.atan2(y - was.y, f.x - was.x) : f.facing;
      const ux = Math.cos(way);
      const uy = Math.sin(way);
      const r = Math.sqrt(f.reach) * big;
      while (owed >= 1) {
        owed -= 1;
        const across = (this.roll() - 0.5) * S.spread * 2 * r;
        const ahead = (S.along[0] + (S.along[1] - S.along[0]) * this.roll()) * r;
        const len = (S.len[0] + (S.len[1] - S.len[0]) * Math.min(1, rush)) * r * (0.7 + 0.6 * this.roll());
        this.lines.push({
          x: f.x + ux * ahead - uy * across,
          y: y + uy * ahead + ux * across,
          z: f.z + (S.rise[0] + (S.rise[1] - S.rise[0]) * this.roll()) * r,
          dx: ux,
          dy: uy,
          len,
          vx: -ux * sp * S.drift,
          vy: -uy * sp * S.drift,
          age: 0,
          life: S.life * (0.7 + 0.6 * this.roll()),
          strength: Math.min(1, 0.4 + rush * 0.6),
          width: S.width * r,
        });
      }
      this.owed[i] = owed;
    }
    // age, drift and draw: each a tapered stroke, brightest at its head, faded in and out over its life
    const g = this.g;
    g.clear();
    const keep: Line[] = [];
    for (const l of this.lines) {
      l.age += dt;
      if (l.age >= l.life) continue;
      keep.push(l);
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      const fade = Math.sin((Math.PI * l.age) / l.life);
      const a = S.alpha * l.strength * fade;
      const hx = l.x;
      const hy = l.y - l.z * lean;
      for (let s = 0; s < 3; s++) {
        const t0 = s / 3;
        const t1 = (s + 1) / 3;
        g.moveTo(hx - l.dx * l.len * t0, hy - l.dy * l.len * t0)
          .lineTo(hx - l.dx * l.len * t1, hy - l.dy * l.len * t1)
          .stroke({ width: l.width * (1 - 0.3 * s), color: S.color, alpha: a * (1 - 0.35 * s), cap: 'round' });
      }
    }
    this.lines = keep;
  }
}
