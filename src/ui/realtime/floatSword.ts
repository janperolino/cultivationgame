// R5.6: the melee sword, floating (Jan: "lets just do floating for the melee but keep it separate from the actual
// flying swords. And it should sit behind the cultivator passively when not being swung. It should also bob. It
// should have a good/clean/seamless transition when going from idle to swinging. Also between sword swings"). The
// 3D figure has no sword arm to animate, so a sword-art's blade hangs in the air by its wielder: slung behind the
// back, tip down, bobbing; it comes round to the side a cut starts from as the cut winds up, sweeps the cut's arc
// (or lunges with a thrust) as the rules' own sweep flies, holds where the cut ended while the string is open (the
// next cut starts from there, so swings chain), and drifts back behind. It is never set anywhere: its hilt and its
// tip are each eased toward where they should be, so every change of pose is one motion, and it is kept in its
// wielder's own space, so it travels with a dash. A look only: the rules' sweeps are what cut. Flying swords are
// techniques' own bodies and are drawn by their looks.
import { Graphics } from 'pixi.js';
import type { RtSweepPart } from '../../content/realtime.ts';
import { rtCooldownKey, type RtBody, type RtFight, type RtFighter } from '../../core/realtime/fight.ts';

/**
 * The sword and its poses, in the wielder's metres: the blade's length and width, the handle's length; behind the
 * back, how far behind, the heights of hilt and tip, how far the tip slants across, and the bob (metres, and
 * seconds a rise and fall); a swing's half arc (radians either side of the aim), the height it is swung at and the
 * share of the sweep's reach the tip rides at; how long it holds where a swing ended, and how long it stays out in
 * front (guard) before going back behind (seconds); how fast it follows (a second): a swing, a cut forming or
 * settling, and everything else; how far out its hilt floats while Iron Edge's blade leads it; and how fast the
 * body takes up a swing and gives it back (a second).
 */
const SWORD = {
  blade: 1.05,
  wide: 0.085,
  handle: 0.24,
  behind: 0.44,
  hilt: 1.9,
  tip: 0.8,
  slant: 0.3,
  bob: 0.055,
  bobSeconds: 2.6,
  arc: 1.15,
  high: 1.15,
  ride: 0.85,
  hold: 0.16,
  guard: 0.55,
  swing: 46,
  work: 26,
  ease: 9,
  out: 1.2,
  /** Metres out from the body the hilt is thrown on a cut, and the most the sword falls further behind flying backward. */
  reach: 2.4,
  trail: 0.7,
  take: 20,
  give: 7,
  /** R5.8, a chop (RtSweepPart.stroke): the hilt's height over the head and down by the knees, and how far the point
   *  leads it down (or up). */
  chop: [2.3, 0.55, 0.45] as const,
};

interface Sword {
  /** Hilt and tip, off the wielder's feet (metres east, south, up). */
  h: [number, number, number];
  t: [number, number, number];
  /** Where the last swing ended, when (the scene's seconds), and the side it ended on. */
  end: { h: [number, number, number]; t: [number, number, number] } | null;
  at: number;
  side: number;
  /** How much it is at work (0 slung behind, 1 forming or cutting), eased; whether a cut carries it; and the foot
   *  that steps with the cut (1 the right, -1 the left: the side the blade came from, kept from the cut's start). */
  work: number;
  cut: boolean;
  foot: number;
  facing: number;
  stroke: Stroke | null;
}

/**
 * How a sword leads its wielder's body (fig3d/layer.ts poses the figure by it, so the two are one motion): where
 * the blade is round the body off its facing (radians, toward the right), how much it is at work (0 to 1), and the
 * foot that steps with this cut.
 */
export interface SwordLead {
  off: number;
  work: number;
  foot: number;
  /** The cut it is forming or cutting (null between cuts), for the hand that commands it. */
  stroke: Stroke | null;
}

/**
 * R5.8: a cut as it is drawn (RtSweepPart.stroke): across from the left (`side` 1: the figure's left to its right) or
 * the right (-1), a chop down or up, or a thrust; its aim (radians, the world's), and whether it is cutting yet or
 * still forming.
 */
export interface Stroke {
  kind: 'across' | 'down' | 'up' | 'thrust';
  side: number;
  aim: number;
  cutting: boolean;
}

/** How a sword part is drawn when its tilt is `tilt` (a chop turns over with its tilt), across from `side` if not. */
function strokeOf(part: RtSweepPart, tilt: number, side: number, aim: number, cutting: boolean): Stroke {
  if (part.delivery === 'thrust') return { kind: 'thrust', side, aim, cutting };
  if (!part.stroke) return { kind: 'across', side, aim, cutting };
  const turned = (part.tilt ?? 1) * tilt < 0;
  const kind = turned ? (part.stroke === 'down' ? 'up' : 'down') : part.stroke;
  return { kind, side, aim, cutting };
}

export interface SwordSpot {
  /** The wielder's feet on the screen (px), px a metre, how it shows, and where it faces. */
  x: number;
  y: number;
  ppm: number;
  alpha: number;
  facing: number;
  /** Px a metre of the fight's ground here (a figure's own metre is `ppm`), and px up the screen that what is
   *  drawn at a fighter's chest is lifted: the slash a cutting sword rides is drawn by these. */
  ground: number;
  chest: number;
}

/** Iron Edge's blade as its look has it (ss/ironEdge.ts IronEdgeLook.swing). */
export interface HeldBlade {
  a: number;
  cutting: boolean;
  /** A cut forming, and the way its cut runs (1 the figure's left to its right), the next cut's while one forms. */
  forming?: boolean;
  sign?: number;
  out?: number;
  head?: { x: number; y: number; cx: number; cy: number };
}

const smooth = (u: number) => u * u * (3 - 2 * u);
const wrap = (a: number) => {
  let d = a % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class FloatSwords {
  /** Swords further from the eye than their wielders, and those nearer: drawn under and over the figures. */
  readonly under = new Graphics();
  readonly over = new Graphics();
  private swords: (Sword | undefined)[] = [];

  constructor() {
    this.under.eventMode = 'none';
    this.over.eventMode = 'none';
  }

  /**
   * A frame: `spot(i)` is where fighter i is drawn (null: not at all), `tilt` the view's tilt and `rise` the
   * figures' lean back from it (radians), `now` and `dt` the scene's own seconds.
   */
  frame(
    fight: RtFight | null,
    spot: (i: number) => SwordSpot | null,
    held: (i: number) => HeldBlade | null,
    tilt: number,
    rise: number,
    now: number,
    dt: number,
  ) {
    this.under.clear();
    this.over.clear();
    if (!fight) return;
    const flat = Math.cos(tilt);
    // where the sword is goes by the figure as drawn, leaning back by its rise; the blade itself lies in the world,
    // straight up from the ground (Jan: "The sword doesnt have to follow the lean but it should still look it", "kinda
    // level but lined up")
    const up = Math.sin(Math.min(Math.PI / 2, tilt + rise));
    const level = Math.sin(tilt);
    for (const f of fight.fighters) {
      if (!f.alive || f.fled || !carries(fight, f)) continue;
      const at = spot(f.index);
      if (!at || at.alpha <= 0.02) {
        this.swords[f.index] = undefined;
        continue;
      }
      const blade = held(f.index);
      const want = this.pose(fight, f, at.facing, now, blade);
      // A cut of Iron Edge's: the sword is the slash's own edge, where the look draws it on the ground's metres
      // and at the chest's lift, out from the cut's middle and not from the body, which may have moved on since
      // (Jan: "it still doesnt follow the edge of the blade slash. And it wobbles weirdly. It should be completely
      // separate from the cultivator"). Put into the figure's own metres here, and taken at once, not eased.
      const edge = blade?.cutting ? blade.head : undefined;
      if (edge) {
        const m = at.ground / at.ppm;
        const tx = (edge.x - f.x) * m;
        const ty = (edge.y - f.y) * m;
        const dx = edge.x - edge.cx;
        const dy = edge.y - edge.cy;
        const d = Math.hypot(dx, dy) || 1;
        const z = at.chest / (up * at.ppm);
        want.t = [tx, ty, z];
        want.h = [tx - (dx / d) * SWORD.blade, ty - (dy / d) * SWORD.blade, z];
      }
      let s = this.swords[f.index];
      if (!s) {
        s = {
          h: [...want.h],
          t: [...want.t],
          end: null,
          at: -9,
          side: 1,
          work: 0,
          cut: false,
          foot: 1,
          facing: at.facing,
          stroke: null,
        };
        this.swords[f.index] = s;
      }
      const k = edge ? 1 : 1 - Math.exp(-(want.swing ? SWORD.swing : want.work ? SWORD.work : SWORD.ease) * dt);
      for (let c = 0; c < 3; c++) {
        s.h[c]! += (want.h[c]! - s.h[c]!) * k;
        s.t[c]! += (want.t[c]! - s.t[c]!) * k;
      }
      if (want.swing) {
        s.end = { h: [...want.h], t: [...want.t] };
        s.at = now;
        s.side = want.side;
      }
      // how it leads the body: at work while a cut forms, sweeps or settles (and half so while it is held out after)
      const busy = want.swing || want.work ? 1 : now - s.at < SWORD.guard ? 0.45 : 0;
      s.work += (busy - s.work) * (1 - Math.exp(-(busy > s.work ? SWORD.take : SWORD.give) * dt));
      s.facing = at.facing;
      if (want.swing && !s.cut) {
        // a cut begins: the foot on the side the blade is on steps with it
        const off = wrap(Math.atan2(s.h[1] + s.t[1], s.h[0] + s.t[0]) - at.facing);
        s.foot = off >= 0 ? 1 : -1;
      }
      s.cut = want.swing;
      s.stroke = want.stroke ?? null;
      // onto the screen: east is right, south is down by the tilt's squash; the hilt is up by the figure's own rise
      // (it is held by the figure as drawn), the blade from it up by the world's (it is level in the world)
      const u = at.ppm;
      const hx = at.x + s.h[0] * u;
      const hy = at.y + (s.h[1] * flat - s.h[2] * up) * u;
      const tx = hx + (s.t[0] - s.h[0]) * u;
      const ty = hy + ((s.t[1] - s.h[1]) * flat - (s.t[2] - s.h[2]) * level) * u;
      const near = (s.h[1] + s.t[1]) / 2 > 0;
      draw(near ? this.over : this.under, hx, hy, tx, ty, u, at.alpha);
    }
  }

  /** How fighter i's sword leads its body now, or null with no sword out. */
  lead(i: number): SwordLead | null {
    const s = this.swords[i];
    if (!s || s.work < 0.01) return null;
    return {
      off: wrap(Math.atan2(s.h[1] + s.t[1], s.h[0] + s.t[0]) - s.facing),
      work: s.work,
      foot: s.foot,
      stroke: s.stroke,
    };
  }

  /** Where fighter f's sword should be now: its hilt and tip, and whether a swing is carrying it (and its side). */
  private pose(
    fight: RtFight,
    f: RtFighter,
    facing: number,
    now: number,
    held: HeldBlade | null,
  ): {
    h: [number, number, number];
    t: [number, number, number];
    swing: boolean;
    side: number;
    work?: boolean;
    stroke?: Stroke;
  } {
    const s = this.swords[f.index];
    // Iron Edge's own blade (ss/ironEdge.ts: drawn back as a cut forms, with the cut's head as it sweeps, eased
    // back after): the floating sword is that blade, out of the hand
    if (held) {
      const a = (held.a * Math.PI) / 180;
      // (Jan: "the sword doesnt extend further out enough when it swings", and at 1.4 m "its still within holding
      // range... Make the sword even further": a cut is thrown well clear of the body, the hilt 2.4 m out and the
      // tip near 3.5; drawn back to form, it waits 1.2 m out)
      // (and, Jan: "the sword doesnt follow the edge of the slash": its tip rides the crescent's outer edge where the
      // cut's head is, however far the cut reaches, the hilt a blade's length inside it)
      const far = !held.cutting
        ? SWORD.out
        : held.out
          ? Math.max(SWORD.out * 0.5, held.out - SWORD.blade)
          : SWORD.reach;
      const high = held.cutting ? SWORD.high : SWORD.high + 0.15;
      const side = held.sign ?? s?.side ?? 1;
      return {
        h: [Math.cos(a) * far, Math.sin(a) * far, high],
        t: [Math.cos(a) * (far + SWORD.blade), Math.sin(a) * (far + SWORD.blade), high - 0.12],
        swing: held.cutting,
        work: true,
        side,
        // (settling back after a cut, it draws nothing: the hand holds where the stroke ended)
        stroke: held.cutting || held.forming ? { kind: 'across', side, aim: facing, cutting: held.cutting } : undefined,
      };
    }
    // a sweep of its own in flight: the blade rides it
    let body: RtBody | null = null;
    let cut: RtSweepPart | null = null;
    for (const b of fight.bodies) {
      if (!b.active || b.owner !== f.index) continue;
      const d = b.parts[b.part]?.delivery;
      if ((d === 'cut' || d === 'thrust') && isSword(fight, b.art)) {
        body = b;
        cut = b.parts[b.part] as RtSweepPart;
      }
    }
    const along = (a: number, far: number, high: number): [number, number, number] => [
      Math.cos(a) * far,
      Math.sin(a) * far,
      high,
    ];
    const blade = (a: number, far: number, high: number) => ({
      h: along(a, Math.max(0.25, far - SWORD.blade), high),
      t: along(a, Math.max(0.25, far - SWORD.blade) + SWORD.blade, high - 0.12),
    });
    if (body && cut) {
      const aim = Math.atan2(body.vy, body.vx);
      const u = Math.min(1, body.t / Math.max(0.01, body.life));
      const reach = Math.max(1.4, body.reach || 2.4);
      const side = body.tilt < 0 ? -1 : 1;
      const stroke = strokeOf(cut, body.tilt, side, aim, true);
      if (stroke.kind === 'thrust') {
        const far = SWORD.blade + 0.3 + (reach - SWORD.blade - 0.3) * smooth(u);
        return { ...blade(aim, far, SWORD.high), swing: true, side: s?.side ?? 1, stroke };
      }
      const far = reach * SWORD.ride * (0.82 + 0.18 * Math.sin(Math.PI * u));
      if (stroke.kind !== 'across') {
        // a chop: along the aim, from over the head down to the knees (or up from them), the point leading
        const k = stroke.kind === 'down' ? smooth(u) : 1 - smooth(u);
        const high = SWORD.chop[0] + (SWORD.chop[1] - SWORD.chop[0]) * k;
        const lead = stroke.kind === 'down' ? -SWORD.chop[2] : SWORD.chop[2];
        const near = Math.max(0.25, far - SWORD.blade);
        return { h: along(aim, near, high), t: along(aim, near + SWORD.blade, high + lead), swing: true, side, stroke };
      }
      const a = aim + side * SWORD.arc * (2 * smooth(u) - 1);
      return { ...blade(a, far, SWORD.high + 0.25 * (1 - u)), swing: true, side, stroke };
    }
    // a cut winding up: round to where its arc starts (the other side from where the last one ended)
    const cast = f.cast;
    if (cast && isSword(fight, cast.art)) {
      const art = fight.arts[cast.art]!;
      const form = cast.basic !== undefined ? art.basic?.forms[cast.basic] : art.forms[cast.form];
      const part = form?.parts[0];
      if (part && (part.delivery === 'cut' || part.delivery === 'thrust')) {
        const aim = Math.atan2(cast.aimY - f.y, cast.aimX - f.x);
        if (part.delivery === 'thrust')
          return {
            ...blade(aim, SWORD.blade + 0.1, SWORD.high + 0.1),
            swing: false,
            side: s?.side ?? 1,
            stroke: strokeOf(part, 0, s?.side ?? 1, aim, false),
          };
        const tilt = 'tilt' in part ? part.tilt : undefined;
        // (an alternating cut turns its tilt with each press, as the rules will turn the one forming)
        const turn = part.alternate ? turnOf(f, cast.art) : 1;
        const side = tilt !== undefined && tilt !== 0 ? Math.sign(tilt) * turn : -(s?.side ?? -1);
        const reach = Math.max(1.4, part.range * f.reach);
        const stroke = strokeOf(part, (tilt ?? 1) * turn, side, aim, false);
        if (stroke.kind === 'down' || stroke.kind === 'up') {
          const high = stroke.kind === 'down' ? SWORD.chop[0] : SWORD.chop[1];
          const lead = stroke.kind === 'down' ? SWORD.chop[2] : -SWORD.chop[2];
          const near = Math.max(0.25, reach * SWORD.ride * 0.7 - SWORD.blade);
          return { h: along(aim, near, high), t: along(aim, near + SWORD.blade, high + lead), swing: false, side, stroke };
        }
        return {
          ...blade(aim - side * SWORD.arc, reach * SWORD.ride * 0.82, SWORD.high + 0.25),
          swing: false,
          side,
          stroke,
        };
      }
    }
    // just swung: it holds where the cut ended, then stays out in front while the string is open
    if (s?.end && now - s.at < SWORD.hold) return { ...s.end, swing: false, side: s.side };
    if (s?.end && now - s.at < SWORD.guard) {
      const a = facing + s.side * 0.9;
      return { ...blade(a, SWORD.blade + 0.55, SWORD.high - 0.1), swing: false, side: s.side };
    }
    // at rest: slung behind the back, tip down and a little across, bobbing
    const bob = Math.sin((now * Math.PI * 2) / SWORD.bobSeconds + f.index * 1.7) * SWORD.bob;
    // (Jan: "the sword should try to stay behind him while hes flying backwards": going back in the air the body
    // leans back over where the sword hangs, so it falls further behind by the speed, up to `trail` metres)
    // (on the ground too, where a backpedal leans back as far: "when backpedalling with another spell on the ground,
    // the sword should stay further behind, not on")
    const back = Math.max(0, -(f.vx * Math.cos(facing) + f.vy * Math.sin(facing)));
    const behind = SWORD.behind + Math.min(SWORD.trail, f.air ? back * 0.11 : back * 0.3);
    const bx = -Math.cos(facing) * behind;
    const by = -Math.sin(facing) * behind;
    const px = -Math.sin(facing) * SWORD.slant;
    const py = Math.cos(facing) * SWORD.slant;
    return {
      h: [bx - px * 0.5, by - py * 0.5, SWORD.hilt + bob] as [number, number, number],
      t: [bx + px * 0.5, by + py * 0.5, SWORD.tip + bob] as [number, number, number],
      swing: false,
      side: s?.side ?? 1,
    };
  }
}

/** How the rules will turn an alternating cut's tilt on this press (fight.ts: its presses counted by form). */
function turnOf(f: RtFighter, art: string): number {
  const cast = f.cast!;
  const key = cast.basic !== undefined ? `${art}/basic${cast.basic}` : rtCooldownKey(art, cast.form);
  return (f.turns[key] ?? 0) % 2 ? -1 : 1;
}
const isSword = (fight: RtFight, art: string) => !!fight.arts[art]?.tags.includes('sword');
/** A fighter carries a sword while a sword art is on its bar. */
const carries = (fight: RtFight, f: RtFighter) => f.bar.some((slot) => !!slot && isSword(fight, slot.art));

/** The sword from hilt to tip on the screen (px), `u` px a metre: a pale glow of qi, the blade, the guard, the handle. */
function draw(gr: Graphics, hx: number, hy: number, tx: number, ty: number, u: number, alpha: number) {
  const dx = tx - hx;
  const dy = ty - hy;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const w = Math.max(1.2, (SWORD.wide * u) / 2);
  // (the blade is drawn at its true width however it is foreshortened, so it never thins to nothing end on)
  const neck = Math.max(0, len - w * 3.2);
  const pts = [
    hx + nx * w, hy + ny * w,
    hx + ux * neck + nx * w, hy + uy * neck + ny * w,
    tx, ty,
    hx + ux * neck - nx * w, hy + uy * neck - ny * w,
    hx - nx * w, hy - ny * w,
  ];
  gr.poly(pts).stroke({ color: 0xbfe0ff, width: w * 2.2, alpha: 0.16 * alpha, join: 'round' });
  gr.poly(pts).fill({ color: 0xe6edf2, alpha }).stroke({ color: 0x55657a, width: 1, alpha: 0.9 * alpha });
  gr.moveTo(hx, hy).lineTo(hx + ux * neck, hy + uy * neck).stroke({ color: 0x8fa0b2, width: 1, alpha: 0.8 * alpha });
  const g = w * 2.6;
  gr.moveTo(hx + nx * g, hy + ny * g).lineTo(hx - nx * g, hy - ny * g).stroke({ color: 0xc9a24a, width: Math.max(1.5, w * 1.1), alpha });
  const hl = Math.min(SWORD.handle * u, len * 0.3);
  gr.moveTo(hx, hy).lineTo(hx - ux * hl, hy - uy * hl).stroke({ color: 0x3a2a22, width: Math.max(1.5, w * 1.2), alpha });
}
