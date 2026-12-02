// What every look ported from the mod's Studio stands on (plan.md, R1): the Studio runner's services (its knobs,
// the big sliders, Studio.random, Studio.shake, the engine's particles) and the foes it draws on, fed by the
// real-time fight's rules instead of the Studio's simulation. The rules decide where a shot is and what it hit;
// a look only draws (src/core/realtime is never touched from here).
//
// The knobs keep the Studio's names, ranges and labels, and start at Jan's saved values: the Studio row's `look` block
// at first, and since RA2 whatever he saves from the look viewer (our studio's first step, design § A studio of our
// own). They live in ss/saved/<look>.json, one file a look, which the viewer's Save writes through the dev server.
import type { RtFight, RtFighter } from '../../../core/realtime/fight.ts';
import { U, type Particles, type Vec } from './engine.ts';

export const LOOK_IDS = [
  'ice-shard',
  'iron-edge',
  'kindling-ring',
  'water-escape',
  'ember-bolt',
  'blood-drop-needle',
  'iron-fist',
  'waxing-moon',
  'mountain-ram',
] as const;
export type LookId = (typeof LOOK_IDS)[number];

/** Each art with a look of its own, and its look (the crescent's is Iron Edge Sword's). */
export const ART_LOOKS: Readonly<Record<string, LookId>> = {
  crescent: 'iron-edge',
  'ice-shard': 'ice-shard',
  'ember-bolt': 'ember-bolt',
  'blood-drop-needle': 'blood-drop-needle',
  'kindling-ring': 'kindling-ring',
  'water-escape': 'water-escape',
  'iron-fist': 'iron-fist',
  'waxing-moon': 'waxing-moon',
  'mountain-ram': 'mountain-ram',
};

export interface KnobDef {
  name: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  /** The Studio code's own default. */
  def: number;
  /** Where it starts: Jan's saved value, else def. */
  start: number;
  value: number;
  big: boolean;
}

/** The Studio's big sliders, the same set on every look (Studio.BIG), and their labels. */
export const BIG: readonly { name: BigName; label: string }[] = [
  { name: 'gather', label: 'Forming size' },
  { name: 'launch', label: 'Launch burst' },
  { name: 'hit', label: 'Impact size' },
  { name: 'linger', label: 'Impact lingers' },
  { name: 'kick', label: 'Camera kick' },
  { name: 'size', label: 'Overall size' },
];
export type BigName = 'gather' | 'launch' | 'hit' | 'linger' | 'kick' | 'size';

/**
 * Jan's saved values (ss/saved/<look>.json): big sliders as big*, knobs by name; a look with no file starts at the
 * Studio code's own values. The first came from the Studio rows (the `look` blocks, M9s).
 */
const SAVED_FILES = import.meta.glob<Record<string, number>>('./saved/*.json', {
  eager: true,
  import: 'default',
});
const SAVED = Object.fromEntries(
  LOOK_IDS.map((id) => [id, SAVED_FILES[`./saved/${id}.json`] ?? {}]),
) as Record<LookId, Record<string, number>>;

/** Every look's knobs, by look: shared by all fighters, so a slider moves every caster's look at once. */
const KNOBS = Object.fromEntries(LOOK_IDS.map((id) => [id, new Map<string, KnobDef>()])) as Record<
  LookId,
  Map<string, KnobDef>
>;
let knobsChanged = 0;

function bigKnob(look: LookId, name: BigName): KnobDef {
  const key = 'big' + name[0]!.toUpperCase() + name.slice(1);
  let k = KNOBS[look].get(key);
  if (!k) {
    const start = SAVED[look][key] ?? 1;
    const label = BIG.find((b) => b.name === name)!.label;
    k = {
      name: key,
      label,
      unit: '×',
      min: 0,
      max: 3,
      step: 0.05,
      def: 1,
      start,
      value: start,
      big: true,
    };
    KNOBS[look].set(key, k);
    knobsChanged++;
  }
  return k;
}

/** A look's knob, registered on first read (as the Studio's knob() does). */
export function knob(
  look: LookId,
  name: string,
  def: number,
  min: number,
  max: number,
  o: { label: string; unit: string; step: number },
): number {
  let k = KNOBS[look].get(name);
  if (!k) {
    const start = SAVED[look][name] ?? def;
    k = {
      name,
      label: o.label,
      unit: o.unit,
      min,
      max,
      step: o.step,
      def,
      start,
      value: start,
      big: false,
    };
    KNOBS[look].set(name, k);
    knobsChanged++;
  }
  return k.value;
}

/** For the viewer: a look's knobs, the big sliders first. */
export function knobsOf(look: LookId): KnobDef[] {
  const big = BIG.map((b) => bigKnob(look, b.name));
  return [...big, ...[...KNOBS[look].values()].filter((k) => !k.big)];
}
export function knobsVersion() {
  return knobsChanged;
}
export function setKnob(look: LookId, name: string, value: number) {
  const k = KNOBS[look].get(name);
  if (k) k.value = value;
}
export function resetKnobs(look: LookId) {
  for (const k of KNOBS[look].values()) k.value = k.start;
}

/**
 * What the viewer's Save writes for a look (ss/saved/<look>.json): every slider it has shown that sits off the Studio
 * code's own value, big sliders as big*. The saved values become where the sliders start.
 */
export function knobsToSave(look: LookId): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of knobsOf(look)) if (Math.abs(k.value - k.def) > 1e-9) out[k.name] = k.value;
  return out;
}
/** After a save: the sliders' values are the saved ones now. */
export function markSaved(look: LookId) {
  for (const k of KNOBS[look].values()) k.start = k.value;
}

/** A foe as the Studio's looks ask after it: where it is (u), its facing (degrees), alive, its radius. */
export interface Target {
  air?: boolean;
  getLocation(): Vec;
  getFacing(): number;
  isAlive(): boolean;
  getCollisionRadius(): number;
}

/** A point in space to play a look's hit at, when its shot ran out (JlaxFxKit.air). */
export function air(x: number, y: number, f: number): Target {
  const at = { x, y };
  return {
    air: true,
    getLocation: () => at,
    getFacing: () => f,
    isAlive: () => true,
    getCollisionRadius: () => 0,
  };
}

/** The fight a look draws in, and the services the Studio gave it. */
export interface LookWorld {
  fight: RtFight;
  /** Seconds of the scene. */
  now: number;
  particles: Particles;
  rnd(): number;
  /** A camera kick in u over dur s (before the look's Camera kick slider). */
  shake(amp: number, dur: number, fighter: number): void;
  target(index: number): Target;
  /** Every look's Overall size, times this (the launcher's Look size). */
  lookScale: number;
  /** R4: where a fighter's right hand is in u while its rig draws (a held blade starts there), else null. */
  handOf?(fighter: number): Vec | null;
}

/** The fighter as a Target, its place kept in u. */
export class FighterTarget implements Target {
  private readonly at: Vec = { x: 0, y: 0 };
  constructor(private readonly f: RtFighter) {}
  getLocation() {
    this.at.x = this.f.x * U;
    this.at.y = this.f.y * U;
    return this.at;
  }
  getFacing() {
    return (this.f.facing * 180) / Math.PI;
  }
  isAlive() {
    return this.f.alive && !this.f.fled;
  }
  getCollisionRadius() {
    return 10;
  }
}

/** A Studio runner's services, for one look of one fighter. */
export abstract class Look {
  constructor(
    readonly w: LookWorld,
    readonly id: LookId,
    readonly fi: number,
  ) {}
  get fighter(): RtFighter {
    return this.w.fight.fighters[this.fi]!;
  }
  /** The caster's place in u. */
  loc(): Vec {
    const f = this.fighter;
    return { x: f.x * U, y: f.y * U };
  }
  /** The caster's facing in degrees. */
  facing() {
    return (this.fighter.facing * 180) / Math.PI;
  }
  knob(
    name: string,
    def: number,
    min: number,
    max: number,
    o: { label: string; unit: string; step: number },
  ) {
    return knob(this.id, name, def, min, max, o);
  }
  /**
   * A big slider (Studio.big). Overall size also grows with the caster's realm, as range and speed do, in
   * full since R2 (Jan: the scale should be "dramatic"), so a Core Formation fighter's look is about five
   * times a Qi Condensation one's.
   */
  big(name: BigName) {
    const v = bigKnob(this.id, name).value;
    return name === 'size' ? v * this.fighter.reach * this.w.lookScale : v;
  }
  R() {
    return this.w.rnd();
  }
  shake(amp: number, dur: number) {
    this.w.shake(amp * bigKnob(this.id, 'kick').value, dur, this.fi);
  }
  /** Steps the look by dt seconds (its effects, and what it reads from its fighter). */
  abstract step(dt: number): void;
  /** Draws it; under the figures (below) or over them. */
  abstract draw(a: number, below: boolean): void;
  /** True while it still draws something. */
  abstract busy(): boolean;
}
