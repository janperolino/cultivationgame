// The long hair's motion in a fight (Jan, of the ponytail on spring bones: "the hair shouldnt be able to flop down.
// it should only be able to flop up. and even only to a certain limit", "add an x range of motion as a cone. maybe
// like 20 degrees left and 20 degrees right is the limit", "it also shouldnt be able to turn"). A VRM's spring bones
// have no limits, so a hairpiece's chains (J_Sec_Hair<n>_0<k>, its rest already bent back: tools/blender/hair-bend.py)
// are turned here instead, every pose: lifted back from rest as the figure moves, never below rest and never past
// `lift`; swung to the side against a turn, within `side` either way; never twisted.
import type { VRM } from '@pixiv/three-vrm';
import { Euler, type Object3D } from 'three';

export const HAIR = {
  /** The most the tail lifts back from its rest, radians (about 46 degrees), and the speed it is all lifted at, in
   *  strides a second (a sprint is 5.4 to 6.9: layer.ts GAITS). */
  lift: 0.8,
  full: 6,
  /** How fast the lift follows the speed (a second). */
  ease: 5,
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
  side: number;
  /** The facing it last saw (radians), for the turn. */
  facing: number | null;
}

/** A model's hair chains, if it has any. */
export function findHair(vrm: VRM): Hair {
  const by = new Map<string, Object3D[]>();
  vrm.scene.traverse((o) => {
    const m = /^(J_Sec_Hair\d+)_(\d+)$/.exec(o.name);
    if (m) by.set(m[1]!, [...(by.get(m[1]!) ?? []), o]);
  });
  const chains = [...by.values()].map((bs) => bs.sort((a, b) => a.name.localeCompare(b.name)));
  return { chains, lift: 0, side: 0, facing: null };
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
  h.lift += (want - h.lift) * (1 - Math.exp(-HAIR.ease * dt));
  h.lift = Math.max(0, Math.min(HAIR.lift, h.lift));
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
      // (the bones are unturned at rest, in the file's own frame, where the figure faces -Z: a turn back about X is
      // negative; the swing is the root's alone, about the head's up)
      E.set(-h.lift * (HAIR.share[k] ?? 0), k === 0 ? h.side : 0, 0);
      b.quaternion.setFromEuler(E);
    });
}
