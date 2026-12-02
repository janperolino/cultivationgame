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

/** The steps that hunt (R1's runes): an orbit round the caster, then a homing bolt. */
export const rtHunts = (p: RtPart) => p.delivery === 'orbit' || (p.delivery === 'bolt' && !!p.homing);
/** The steps that fly straight from where they start (R2b's shots, and RA2's strike and wave): the rest that move. */
export const rtFlies = (p: RtPart) =>
  p.delivery === 'cut' ||
  p.delivery === 'thrust' ||
  p.delivery === 'strike' ||
  p.delivery === 'wave' ||
  (p.delivery === 'bolt' && !p.homing);
/** A cut or a thrust: swept from the body, cutting each foe in its band once. */
export const rtSweeps = (d: RtDelivery) => d === 'cut' || d === 'thrust';
/**
 * In the hand (a cut, a thrust, a strike): it weighs its clash only on R2c's clash switch, two that meet even make both
 * fighters reel, and a string's swing of it steps you in.
 */
export const rtInHand = (d: RtDelivery) => d === 'cut' || d === 'thrust' || d === 'strike';
/** Passes through: it cuts each foe once and flies on (a cut, a thrust, a wave). */
export const rtPasses = (d: RtDelivery) => d === 'cut' || d === 'thrust' || d === 'wave';

/** A form that opens with a dash is a movement (Space can use it). */
export const rtMoves = (form: RtForm) => form.parts[0]!.delivery === 'dash';
/**
 * A movement that goes at once, a dodge, as every one did before RA2: no windup and no charge. A dash that charges
 * (Mountain Ram) winds up like an attack and dashes at its release.
 */
export const rtDodges = (form: RtForm) => {
  const p = form.parts[0]!;
  return p.delivery === 'dash' && !p.charge && form.windup === 0;
};

/** Whether a step carries a hit of its own (a homing bolt of power 0 carries the step after it). */
export const rtLands = (p: RtPart) => 'power' in p && p.power > 0;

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
      if (p.delivery === 'bolt' && p.homing) tags.add('homing');
      if (p.delivery === 'blast' || p.delivery === 'orbit') tags.add('area');
      if (p.delivery === 'dash' && p.charge) tags.add('charge');
      const pay = p.delivery === 'dash' ? p.charge : 'power' in p ? p : undefined;
      if (pay?.chill) tags.add('chill');
      if (pay?.burn) tags.add('burn');
      if ((pay?.knock ?? 1) > 1) tags.add('knockback');
    }
  }
  return [...tags];
}
