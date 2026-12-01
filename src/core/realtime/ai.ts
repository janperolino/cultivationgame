// The real-time fight's AI (plan.md, R0): writes an AI fighter's controls for the next step, the same
// controls a player's keys write, so the rules never know who is at the keys. It keeps a shard's
// distance, circles, sidesteps or flows away from a shard in flight, cuts when close and rings when
// crowded, and stays off the edge. It thinks a few times a second, not every step, so it reacts
// late the way a person does, and every choice rolls from the fighter's own seeded stream.
import { RT_ARTS, RT_ART_IDS, RT_BODY } from '../../content/realtime.ts';
import { rtNearestFoe, type RtControls, type RtFight, type RtFighter } from './fight.ts';

const THINK = 0.2;
const SHARD = RT_ART_IDS.indexOf('ice-shard');
const RING = RT_ART_IDS.indexOf('kindling-ring');
const DASH = RT_ART_IDS.indexOf('water-escape');
const CUT = RT_ART_IDS.indexOf('crescent');

/** The shard in flight that will pass closest to f within its next half second, or null. */
function threat(
  fight: RtFight,
  f: RtFighter,
): { x: number; y: number; vx: number; vy: number } | null {
  for (const s of fight.shots) {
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
  return null;
}

export function rtThink(fight: RtFight, f: RtFighter, c: RtControls, worldDt: number) {
  // It thinks and reacts on its own clock (R2): a realm up thinks faster too.
  const dt = worldDt * f.tempo;
  c.shard = false;
  c.ring = false;
  c.dash = false;
  if (!f.alive || f.fled || f.dash) return;
  const foe = rtNearestFoe(fight.fighters, f);
  if (!foe) {
    c.moveX = 0;
    c.moveY = 0;
    c.hold = false;
    return;
  }
  const b = f.brain;
  const dx = foe.x - f.x;
  const dy = foe.y - f.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  // Aim with a lead on the foe's motion, roughened by the fighter's hand.
  const shardSpeed = RT_ARTS['ice-shard'].speed * f.reach;
  const lead = Math.min(0.8, dist / shardSpeed);
  c.aimX = foe.x + foe.vx * lead;
  c.aimY = foe.y + foe.vy * lead;

  // A crescent held: let go once the foe is in reach or the hold is long enough.
  const cutReach = RT_ARTS.crescent.range * f.reach;
  if (f.cast?.art === 'crescent') {
    c.hold = !(dist < cutReach * 1.4 && f.cast.t > f.cast.windup + 0.15) && f.cast.t < 0.7;
  } else c.hold = false;

  // A shard coming: flow out of it if the dash is ready, else step aside (after a reaction delay).
  const shot = threat(fight, f);
  if (shot) {
    b.dodgeT += dt;
    if (b.dodgeT > 0.12 + f.rng.next() * 0.15) {
      const side = shot.vx * (f.y - shot.y) - shot.vy * (f.x - shot.x) > 0 ? 1 : -1;
      const px = (-shot.vy / Math.hypot(shot.vx, shot.vy)) * side;
      const py = (shot.vx / Math.hypot(shot.vx, shot.vy)) * side;
      if (f.cooldowns[DASH] === 0 && !f.cast && f.rng.next() < 0.5) {
        c.dash = true;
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
    b.think = THINK * (0.7 + f.rng.next() * 0.6);
    if (f.rng.next() < 0.12) b.strafe = -b.strafe;
    // Keep a shard's distance, or close for the cut when the foe is hurt or the shard is cooling.
    const wantCut = f.cooldowns[SHARD]! > 0.3 && f.rng.next() < 0.45;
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

    // Choose a cast.
    if (!f.cast) {
      const ringReach = RT_ARTS['kindling-ring'].range * f.reach;
      if (f.cooldowns[RING] === 0 && dist < ringReach * 1.1 && f.rng.next() < 0.7) c.ring = true;
      else if (f.cooldowns[CUT] === 0 && dist < cutReach * 1.6) c.hold = true;
      else if (
        f.cooldowns[SHARD] === 0 &&
        dist < RT_ARTS['ice-shard'].range * f.reach &&
        f.rng.next() < 0.75
      )
        c.shard = true;
      else if (f.cooldowns[DASH] === 0 && dist > 14 * f.reach && f.rng.next() < 0.15) {
        c.dash = true;
        c.aimX = f.x + ux * 7 * f.reach;
        c.aimY = f.y + uy * 7 * f.reach;
      }
    }
  }
  c.moveX = b.moveX;
  c.moveY = b.moveY;
}
