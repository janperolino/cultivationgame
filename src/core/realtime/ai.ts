// The real-time fight's AI (plan.md, R0): writes an AI fighter's controls for the next step, the same
// controls a player's keys write, so the rules never know who is at the keys. It keeps a shard's
// distance, circles, sidesteps or flows away from a shard in flight, cuts when close and rings when
// crowded, and stays off the edge. It thinks a few times a second, not every step, so it reacts
// late the way a person does, and every choice rolls from the fighter's own seeded stream.
//
// It plays its bar by role (RA2), not by the arts' names: its blade or fist, its shot, its ring and its charge are the
// first arts on its bar that open with a blow in the hand, a plain bolt, an orbit and a charging dash. On R2c's bar
// those are Iron Edge Sword, Ice Shard and the Kindling Ring, as it named them before, so it plays that kit as it did.
// RA4 has it read whatever kit it is given; it casts as a player does, by pressing the slots on its bar.
import { RT_ARTS, RT_BODY, type RtForm } from '../../content/realtime.ts';
import {
  rtBodyArea,
  rtCanAfford,
  rtCooldown,
  rtNearestFoe,
  rtSlotOf,
  rtUntouchable,
  type RtControls,
  type RtFight,
  type RtFighter,
} from './fight.ts';
import { rtFormRange, rtFormSpeed, rtHunts, rtInHand } from './parts.ts';
import { fireAt, underFall } from './ground.ts';

const THINK = 0.2;
const ESCAPE_RANGE = rtFormRange(RT_ARTS['water-escape'].forms[0]!);

/**
 * The arts on a fighter's bar it plays by role, each its first form's art, with the numbers it reads off them; a role
 * its bar has no art for is null, and its numbers are R2c's arts' so the spacing still has something to go by.
 */
interface Kit {
  /** A blade or a fist: its form opens with a blow in the hand. */
  melee: string | null;
  meleeRange: number;
  /** A shot: its form opens with a bolt that flies straight. */
  shot: string | null;
  shotRange: number;
  shotSpeed: number;
  /** A ring: its form opens with an orbit. */
  ring: string | null;
  ringRange: number;
  /** A charge: its form opens with a dash that hits along its path (Mountain Ram). */
  charge: string | null;
  chargeRange: number;
}

const kits = new WeakMap<RtFighter, Kit>();

/** The fighter's kit by role, read once off its bar. */
function kitOf(fight: RtFight, f: RtFighter): Kit {
  let kit = kits.get(f);
  if (kit) return kit;
  const pick = (is: (form: RtForm) => boolean): string | null => {
    for (const slot of f.bar) {
      const form = slot && fight.arts[slot.art]?.forms[slot.form];
      if (slot && slot.form === 0 && form && is(form)) return slot.art;
    }
    return null;
  };
  const first = (form: RtForm) => form.parts[0]!;
  const melee = pick((form) => rtInHand(first(form).delivery));
  const shot = pick((form) => first(form).delivery === 'bolt' && !rtHunts(first(form)));
  const ring = pick((form) => first(form).delivery === 'orbit');
  const charge = pick((form) => {
    const p = first(form);
    return p.delivery === 'dash' && !!p.charge;
  });
  const form = (id: string | null, fallback: string) => (fight.arts[id ?? fallback] ?? RT_ARTS[fallback as 'crescent']).forms[0]!;
  kit = {
    melee,
    meleeRange: rtFormRange(form(melee, 'crescent')),
    shot,
    shotRange: rtFormRange(form(shot, 'ice-shard')),
    shotSpeed: rtFormSpeed(form(shot, 'ice-shard')),
    ring,
    ringRange: rtFormRange(form(ring, 'kindling-ring')),
    charge,
    chargeRange: charge ? rtFormRange(form(charge, 'leap')) : 0,
  };
  kits.set(f, kit);
  return kit;
}

/** Seconds left on the cooldown of a role's art; a role with no art is never ready. */
const cool = (f: RtFighter, id: string | null) => (id ? rtCooldown(f, id) : Infinity);

/** Whether f can pay for a role's art. */
const affords = (fight: RtFight, f: RtFighter, id: string | null, extra = 0) =>
  !!id && rtCanAfford(fight, f, id, extra);

/** Presses the slot on f's bar that holds the art's first form, if it has one. */
function pressArt(f: RtFighter, c: RtControls, id: string | null) {
  const i = id ? rtSlotOf(f, id) : -1;
  if (i >= 0) c.press.push(i);
}

/** The shard in flight that will pass closest to f within its next half second, or null. */
function threat(
  fight: RtFight,
  f: RtFighter,
): { x: number; y: number; vx: number; vy: number } | null {
  for (const i of fight.flyers) {
    const s = fight.bodies[i]!;
    if (!s.active || fight.fighters[s.owner]!.side === f.side) continue;
    const rx = f.x - s.x;
    const ry = f.y - s.y;
    const v2 = s.vx * s.vx + s.vy * s.vy;
    if (v2 === 0) continue;
    const t = (rx * s.vx + ry * s.vy) / v2;
    if (t < 0 || t > 0.5) continue;
    const cx = s.x + s.vx * t - f.x;
    const cy = s.y + s.vy * t - f.y;
    if (cx * cx + cy * cy < (s.radius + RT_BODY.radius + 0.6) ** 2) return s;
  }
  // A homing bolt on f and close (R2b): a dodge breaks its lock, so it is worth one.
  for (const i of fight.hunters) {
    const r = fight.bodies[i]!;
    if (!r.active || !r.homing || r.committed || r.target !== f.index) continue;
    const owner = fight.fighters[r.owner]!;
    const vx = Math.cos(r.head) * r.spd;
    const vy = Math.sin(r.head) * r.spd;
    const d = Math.hypot(f.x - r.x, f.y - r.y);
    if (d < r.spd * owner.tempo * 0.35 / f.tempo + rtBodyArea(fight, r)) return { x: r.x, y: r.y, vx, vy };
  }
  return null;
}

export function rtThink(fight: RtFight, f: RtFighter, c: RtControls, worldDt: number) {
  // It thinks and reacts on its own clock (R2): a realm up thinks faster too.
  const dt = worldDt * f.tempo;
  if (c.press.length) c.press = [];
  c.dash = false;
  c.basic = false;
  c.gather = false;
  c.leap = false;
  c.qinggong = false;
  c.jumpX = c.jumpY = undefined;
  c.move = 'water-escape';
  c.dashAlong = false;
  if (!f.alive || f.fled || f.dash) return;
  // Skill, battle IQ (R2b's slider, 0 to 1; 0.5 is R2's AI; R2c widened it, Jan: geniuses and pampered brats
  // with strong kits who can't fight): how slowly it thinks and reacts (x2.8 at 0, x0.35 at 1), how often it
  // dodges (never at 0, about 4 in 5 at 1), how true its aim and lead, from 0.6 up the arts a sharper hand adds
  // (a cut cast beside a shard's windup, Wind Step when Water Escape is cooling) and from 0.7 up its reads: it
  // sidesteps a locked windup's line, punishes a foe stuck in recovery or a stagger, and holds its shard while
  // the foe is untouchable mid-dodge.
  const skill = Math.min(1, Math.max(0, f.skill));
  const slowness = 2 ** ((0.5 - skill) * 3);
  const reads = skill >= 0.7;
  const foe = rtNearestFoe(fight.fighters, f);
  if (!foe) {
    c.moveX = 0;
    c.moveY = 0;
    return;
  }
  const b = f.brain;
  const kit = kitOf(fight, f);
  const dx = foe.x - f.x;
  const dy = foe.y - f.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  // Aim with a lead on the foe's motion, roughened by the fighter's hand.
  const shardSpeed = kit.shotSpeed * f.reach;
  const lead = Math.min(0.8, dist / shardSpeed) * Math.min(1, 0.1 + 1.8 * skill);
  const ax = foe.x + foe.vx * lead - f.x;
  const ay = foe.y + foe.vy * lead - f.y;
  const ca = Math.cos(b.aimErr);
  const sa = Math.sin(b.aimErr);
  c.aimX = f.x + ax * ca - ay * sa;
  c.aimY = f.y + ax * sa + ay * ca;

  const cutReach = kit.meleeRange * f.reach;

  // A shard coming: flow out of it if the dash is ready, else step aside (after a reaction delay).
  let shot = threat(fight, f);
  // A sharp read: a foe's windup locked on f is a shot already on its way.
  if (!shot && reads && foe.cast?.locked) {
    const lx = foe.cast.aimX - foe.x;
    const ly = foe.cast.aimY - foe.y;
    const ll = Math.hypot(lx, ly) || 1;
    const off = Math.abs((dx * ly - dy * lx) / ll);
    if (off < 2 * foe.reach && f.rng.next() < (skill - 0.5) * 2)
      shot = { x: foe.x, y: foe.y, vx: lx / ll, vy: ly / ll };
  }
  if (shot) {
    b.dodgeT += dt;
    if (b.dodgeT > (0.12 + f.rng.next() * 0.15) * slowness) {
      const side = shot.vx * (f.y - shot.y) - shot.vy * (f.x - shot.x) > 0 ? 1 : -1;
      let px = (-shot.vy / Math.hypot(shot.vx, shot.vy)) * side;
      let py = (shot.vx / Math.hypot(shot.vx, shot.vy)) * side;
      // Never dodge out over the edge (that is a retreat): take the other side instead.
      const far = ESCAPE_RANGE * f.reach;
      if (Math.hypot(f.x + px * far, f.y + py * far) > fight.radius * 0.9) {
        px = -px;
        py = -py;
      }
      const move =
        rtCooldown(f, 'water-escape') === 0
          ? 'water-escape'
          : skill >= 0.6 && rtCooldown(f, 'wind-step') === 0
            ? 'wind-step'
            : null;
      if (
        move &&
        !f.cast &&
        f.recover === 0 &&
        rtCanAfford(fight, f, move) &&
        f.rng.next() < (skill < 0.5 ? skill : 0.2 + 0.6 * skill)
      ) {
        c.dash = true;
        c.move = move;
        c.aimX = f.x + px * 6 * f.reach + ux * 2;
        c.aimY = f.y + py * 6 * f.reach + uy * 2;
        c.moveX = px;
        c.moveY = py;
        b.dodgeT = 0;
        return;
      }
      b.moveX = px;
      b.moveY = py;
    }
  } else b.dodgeT = 0;

  b.think -= dt;
  if (b.think <= 0) {
    b.think = THINK * (0.7 + f.rng.next() * 0.6) * slowness;
    // (rolled only below R2's skill, so R2's AI rolls as it did)
    if (skill < 0.5) b.aimErr = (f.rng.next() * 2 - 1) * (0.5 - skill) * 1.2;
    if (f.rng.next() < 0.12) b.strafe = -b.strafe;
    // Keep a shard's distance, or close for the cut when the foe is hurt or the shard is cooling.
    // (a kit with nothing to throw always closes in)
    const wantCut = (!kit.shot && !kit.ring) || (cool(f, kit.shot) > 0.3 && f.rng.next() < 0.45);
    const want = wantCut ? cutReach * 0.8 : 9 * f.reach;
    const close = (dist - want) / want;
    const toward = Math.max(-1, Math.min(1, close * 2));
    let mx = ux * toward - uy * b.strafe * 0.8;
    let my = uy * toward + ux * b.strafe * 0.8;
    // Stay off the edge: lean inward as the fighter nears it.
    const fromMid = Math.hypot(f.x, f.y);
    const edge = fromMid / fight.radius;
    if (edge > 0.7) {
      const k = (edge - 0.7) * 5;
      mx -= (f.x / fromMid) * k;
      my -= (f.y / fromMid) * k;
    }
    b.moveX = mx;
    b.moveY = my;

    // A sharp hand casts the cut beside a shard's windup when the foe is close (simultaneous casting).
    if (
      skill >= 0.6 &&
      !!kit.shot &&
      f.cast?.art === kit.shot &&
      !f.cast2 &&
      cool(f, kit.melee) === 0 &&
      dist < cutReach * 1.3 &&
      affords(fight, f, kit.melee, 0.15)
    )
      pressArt(f, c, kit.melee);
    // A sharp read: the foe stuck in a recovery or a stagger and in reach is the moment to strike.
    const open = foe.recover > 0 || foe.stagger > 0;
    if (reads && open && !f.cast && f.recover === 0 && dist < cutReach * 1.3) {
      if (cool(f, kit.melee) === 0 && affords(fight, f, kit.melee)) pressArt(f, c, kit.melee);
      else c.basic = true;
    }
    // Gathering the Shield (R2c), when it is low and the foe far; a careless hand gathers closer in.
    else if (
      fight.feel.gather &&
      !f.cast &&
      f.recover === 0 &&
      f.shield < f.shieldMax * 0.3 &&
      f.qi > f.qiMax * 0.3 &&
      dist > (reads ? 12 : 8) * f.reach &&
      f.rng.next() < 0.05 + 0.1 * skill
    )
      c.gather = true;
    // Choose a cast.
    else if (
      !f.cast &&
      f.recover === 0 &&
      dist < cutReach * 1.1 &&
      (cool(f, kit.melee) > 0 || f.rng.next() < 0.4)
    ) {
      // Up close: the sword string (R2b), the AI's basic, often in place of the full cut.
      c.basic = true;
    } else if (!f.cast) {
      const ringReach = kit.ringRange * f.reach;
      if (cool(f, kit.ring) === 0 && dist < ringReach * 1.1 && f.rng.next() < 0.7)
        pressArt(f, c, kit.ring);
      else if (cool(f, kit.melee) === 0 && dist < cutReach * 1.4) pressArt(f, c, kit.melee);
      // A charge (RA2): from beyond the blade's reach and inside its own, it rams in.
      else if (
        cool(f, kit.charge) === 0 &&
        dist > cutReach * 1.2 &&
        dist < kit.chargeRange * f.reach * 0.95 &&
        affords(fight, f, kit.charge) &&
        f.rng.next() < 0.5
      )
        pressArt(f, c, kit.charge);
      else if (
        cool(f, kit.shot) === 0 &&
        !(reads && rtUntouchable(fight, foe)) &&
        dist < kit.shotRange * f.reach &&
        f.rng.next() < 0.75
      )
        pressArt(f, c, kit.shot);
      else if (
        rtCooldown(f, 'water-escape') === 0 &&
        f.recover === 0 &&
        rtCanAfford(fight, f, 'water-escape', 0.3) &&
        dist > 14 * f.reach &&
        f.rng.next() < 0.15
      ) {
        c.dash = true;
        c.aimX = f.x + ux * 7 * f.reach;
        c.aimY = f.y + uy * 7 * f.reach;
      }
    }
  }
  c.moveX = b.moveX;
  c.moveY = b.moveY;
  if (fight.ground) onGround(fight, f, c);
}

/**
 * R5a, the least the AI needs on a ground (reading it well is RA4's): out from under a thing about to fall on it,
 * and up a rise in its way, leaping what is in reach. Rolls nothing, so a bare arena's fights stay as they were.
 */
function onGround(fight: RtFight, f: RtFighter, c: RtControls) {
  for (const t of fight.ground!.things) {
    if (!underFall(t, f.x, f.y, RT_BODY.radius + 1)) continue;
    // step out sideways from the strip it will land on, toward the nearer side
    const nx = -Math.sin(t.dir);
    const ny = Math.cos(t.dir);
    const side = (f.x - t.x) * nx + (f.y - t.y) * ny >= 0 ? 1 : -1;
    c.moveX = nx * side;
    c.moveY = ny * side;
    return;
  }
  // R5: out of a fire it stands in (the way with no fire two strides on, nearest the way it was going), and not
  // into one it stands outside of
  const g = fight.ground!;
  if (g.burning.length && !f.air) {
    const look = 2 * Math.sqrt(f.reach);
    const inFire = fireAt(g, f.x, f.y) !== -1;
    const going = Math.hypot(c.moveX, c.moveY) > 0.1;
    if (inFire || (going && fireAt(g, f.x + c.moveX * look, f.y + c.moveY * look) !== -1)) {
      const base = going ? Math.atan2(c.moveY, c.moveX) : f.facing + Math.PI;
      let found = false;
      for (const turn of [0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
        const a = base + turn;
        if (fireAt(g, f.x + Math.cos(a) * look, f.y + Math.sin(a) * look) !== -1) continue;
        c.moveX = Math.cos(a);
        c.moveY = Math.sin(a);
        found = true;
        break;
      }
      // (ringed by fire: stand rather than walk deeper, unless already burning, where any way out is best)
      if (!found && !inFire) c.moveX = c.moveY = 0;
    }
  }
  // (R5.10.13: rock in its way too high to step, it qinggongs onto it, along the way it walks; the jump finds where)
  if (!f.air && !f.hop && f.rise > 0) {
    const ml = Math.hypot(c.moveX, c.moveY);
    if (ml > 0.1) {
      c.qinggong = true;
      c.jumpX = f.x + (c.moveX / ml) * RT_AI_JUMP * f.reach;
      c.jumpY = f.y + (c.moveY / ml) * RT_AI_JUMP * f.reach;
    }
  }
}

/** Metres ahead along its way an AI aims a qinggong jump onto rock in its way (R5.10.13). */
const RT_AI_JUMP = 4;
