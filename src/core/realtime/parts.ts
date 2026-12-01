// What the rules, the AI and the screens read off an art's parts (design § Techniques as parts): its tags, a form's
// numbers at a mastery, how far a form reaches. Nothing here names a technique.
import {
  RT_DODGE_FOCUS,
  RT_FEEL_R2,
  type RtArt,
  type RtDelivery,
  type RtFeel,
  type RtForm,
  type RtPart,
} from '../../content/realtime.ts';

/** The parts that fly straight from the caster (R2b's shots). */
export const rtFlies = (d: RtDelivery) => d === 'cut' || d === 'thrust' || d === 'bolt';
/** A cut or a thrust: swept from the body, cutting each foe in its band once. */
export const rtSweeps = (d: RtDelivery) => d === 'cut' || d === 'thrust';
/** The parts that hunt (R1's runes): an orbit round the caster, then a seeker. */
export const rtHunts = (d: RtDelivery) => d === 'orbit' || d === 'seeker';

/** A form that opens with a dash is a movement: it goes at once, no windup. */
export const rtMoves = (form: RtForm) => form.parts[0]!.delivery === 'dash';

/** Whether a part carries a hit of its own. */
export const rtLands = (p: RtPart) => 'power' in p;

/** How far a form reaches from the caster, metres at Qi Condensation: its first part's range. */
export function rtFormRange(form: RtForm): number {
  const p = form.parts[0]!;
  return 'range' in p ? p.range : 0;
}

/** A form's flight speed, metres a second at Qi Condensation: its first part that flies. */
export function rtFormSpeed(form: RtForm): number {
  for (const p of form.parts) if ('speed' in p) return p.speed;
  return 0;
}

/** A part's power at a mastery (RtArt.mastery: power). */
export function rtPower(art: RtArt, power: number, mastery: number): number {
  const m = Math.min(Math.max(mastery, 0), 1);
  return power * (1 + art.mastery.power * m);
}

/** A form's costs and timing at a mastery (RtArt.mastery), under the feel's switches. */
export function rtFormFor(art: RtArt, i: number, mastery: number, feel: RtFeel = RT_FEEL_R2) {
  const form = art.forms[i]!;
  const m = Math.min(Math.max(mastery, 0), 1);
  // A dodge by its length (R2b's switch): the same share of the bar at every realm, since the realm sets only
  // how far that length carries you.
  const first = form.parts[0]!;
  const focus =
    first.delivery === 'dash' && feel.dodgeByDistance
      ? RT_DODGE_FOCUS.base + RT_DODGE_FOCUS.perMetre * first.range
      : form.focus;
  return {
    cooldown: form.cooldown * (1 + art.mastery.cooldown * m),
    windup:
      (feel.fast ? (form.windupFast ?? form.windup) : form.windup) * (1 + art.mastery.windup * m),
    focus: focus * (1 + art.mastery.focus * m),
    recovery: feel.recovery && !form.onTheMove ? (form.recovery ?? 0) : 0,
  };
}

/**
 * Every tag an art carries: its author's, and those its parts and payload give it (its deliveries, its element,
 * homing, area, a status, cast on the move, a basic string).
 */
export function rtTags(art: RtArt): string[] {
  const tags = new Set<string>([...art.tags, art.element]);
  const forms = [...art.forms, ...(art.basic?.forms ?? [])];
  if (art.basic) tags.add('string');
  for (const form of forms) {
    if (form.onTheMove) tags.add('on-the-move');
    for (const p of form.parts) {
      tags.add(p.delivery);
      if (p.delivery === 'seeker') tags.add('homing');
      if (p.delivery === 'blast' || p.delivery === 'burst' || p.delivery === 'orbit')
        tags.add('area');
      if ('chill' in p && p.chill) tags.add('chill');
      if ('burn' in p && p.burn) tags.add('burn');
    }
  }
  return [...tags];
}
