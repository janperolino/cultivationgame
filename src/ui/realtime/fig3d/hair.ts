// The long hair's motion in a fight (Jan, of the ponytail on spring bones: "the hair shouldnt be able to flop down.
// it should only be able to flop up. and even only to a certain limit", "add an x range of motion as a cone. maybe
// like 20 degrees left and 20 degrees right is the limit", "it also shouldnt be able to turn"). A VRM's spring bones
// have no limits, so a hairpiece's chains (J_Sec_Hair<n>_0<k>, its rest already bent back: tools/blender/hair-bend.py)
// are turned here instead, every pose: lifted back from rest as the figure moves, never past `lift`, and below rest
// only a little ("maybe let it go down just a little bit": `droop`, as it bounces when she stops); swung to the side
// against a turn, within `side` either way; never twisted.
import type { VRM } from '@pixiv/three-vrm';
import { Euler, type Object3D } from 'three';

export const HAIR = {
  /** Where it rests, from the bend it was made with, at the root (Jan: "it should rest lower, like 20 degrees
   *  lower"); the lift, the dip and the swing are all from here. */
  rest: (20 * Math.PI) / 180, // (down: a turn back is negative)
  /** The most the tail lifts back from its rest, radians (about 46 degrees), and the speed it is all lifted at, in
   *  strides a second (a sprint is 5.4 to 6.9: layer.ts GAITS). */
  lift: 0.8,
  full: 6,
  /** The most it dips below its rest (about 10 degrees), on the bounce. */
  droop: 0.17,
  /** The lift is a spring toward what the speed asks: how stiff (a second squared) and how damped (a second); damped
   *  under critical, so a stop throws the tail past its rest and it bobs before it settles. */
  stiff: 45,
  damp: 7,
  /** The most it swings to either side (20 degrees), how much a turn swings it (radians of swing a radian a second
   *  of turning), and how fast the swing follows. */
  side: (20 * Math.PI) / 180,
  turn: 0.12,
  sideEase: 6,
  /** Each bone's share of the lift, the root's first. */
  share: [0.65, 0.35] as readonly number[],
};

export interface Hair {
  /** Each chain's bones, root first. */
  chains: Object3D[][];
  lift: number;
  /** How fast the lift is changing (radians a second). */
  liftV: number;
  side: number;
  /** The facing it last saw (radians), for the turn. */
  facing: number | null;
  /** -1 in a VRM 0 (its bones in a frame facing -Z), 1 in a VRM 1.0 (+Z). */
  flip: number;
}

/** A model's hair chains, if it has any. */
export function findHair(vrm: VRM): Hair {
  const by = new Map<string, Object3D[]>();
  vrm.scene.traverse((o) => {
    const m = /^(J_Sec_Hair\d+)_(\d+)$/.exec(o.name);
    if (m) by.set(m[1]!, [...(by.get(m[1]!) ?? []), o]);
  });
  const chains = [...by.values()].map((bs) => bs.sort((a, b) => a.name.localeCompare(b.name)));
  return {
    chains,
    lift: 0,
    liftV: 0,
    side: 0,
    facing: null,
    flip: vrm.meta.metaVersion === '0' ? -1 : 1,
  };
}

const E = new Euler(0, 0, 0, 'YXZ');

/**
 * Turns the hair for a pose `dt` seconds after the last: `speed` and `stride` as the gaits take them, `air` in a dash
 * or a jump (the hair all lifted), `facing` the figure's turn (radians).
 */
export function moveHair(
  h: Hair,
  speed: number,
  stride: number,
  air: boolean,
  facing: number,
  dt: number,
) {
  if (!h.chains.length) return;
  const want = air
    ? HAIR.lift
    : HAIR.lift * Math.min(1, speed / (HAIR.full * Math.max(stride, 1e-3)));
  // (stepped finely: a pose can come a twelfth of a second after the last)
  const steps = Math.max(1, Math.ceil(dt / 0.01));
  for (let i = 0; i < steps; i++) {
    const t = dt / steps;
    h.liftV += (HAIR.stiff * (want - h.lift) - HAIR.damp * h.liftV) * t;
    h.lift += h.liftV * t;
    if (h.lift > HAIR.lift || h.lift < -HAIR.droop) {
      h.lift = Math.max(-HAIR.droop, Math.min(HAIR.lift, h.lift));
      h.liftV = 0;
    }
  }
  let rate = 0;
  if (h.facing !== null && dt > 0) {
    let d = (facing - h.facing) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    rate = d / dt;
  }
  h.facing = facing;
  const sideWant = Math.max(-HAIR.side, Math.min(HAIR.side, -rate * HAIR.turn));
  h.side += (sideWant - h.side) * (1 - Math.exp(-HAIR.sideEase * dt));
  h.side = Math.max(-HAIR.side, Math.min(HAIR.side, h.side));
  for (const bones of h.chains)
    bones.forEach((b, k) => {
      // (the bones are unturned at rest, in the file's own frame: where the figure faces -Z (VRM 0) a turn back about
      // X is negative, where it faces +Z (VRM 1.0) positive; the swing is the root's alone, about the head's up)
      E.set(
        -h.flip * ((k === 0 ? HAIR.rest : 0) - h.lift * (HAIR.share[k] ?? 0)),
        k === 0 ? h.side : 0,
        0,
      );
      b.quaternion.setFromEuler(E);
    });
}
