// R5.6: one model, many bodies (Jan: "varied height for different male/female cultivators. Ouu what about kids? What
// else can be varied cheaply?"). A figure's shape is three numbers laid on the model's own bones when it loads, so
// every clip, pose and garment follows without a second model: how tall it stands, how broad it is built (the trunk
// and the limbs thicker or thinner at the same length), and how big its head is to its body, which is most of what
// makes a child read as one. A person's shape is rolled from a seed keyed by who they are, so it is the same in
// every fight; the sex of the body and the bust wait for the new base bodies (they are other meshes, not scales).
import type { VRM } from '@pixiv/three-vrm';
import { hashSeed, mulberry32 } from '../../../core/rng.ts';

export interface Shape {
  /** Height against the model's own (1.7 m). */
  tall: number;
  /** Breadth of the trunk and thickness of the limbs against the model's own, at the same height. */
  build: number;
  /** The head's size against the body's (1 an adult's). */
  head: number;
}

export const PLAIN: Shape = { tall: 1, build: 1, head: 1 };
/** A child of about ten: 1.05 m tall, slight, the head a third bigger for its body. */
export const KID: Shape = { tall: 0.62, build: 0.94, head: 1.32 };
/** How far adults range: 1.58 m to 1.82 m, and a slight frame to a heavy one. */
const RANGE = { tall: [0.93, 1.07], build: [0.9, 1.14] } as const;

/** The shape of the person a key names (a fighter's id, an NPC's seed). */
export function shapeOf(key: string): Shape {
  const roll = mulberry32(hashSeed(`figure/shape/${key}`));
  const tall = RANGE.tall[0] + roll() * (RANGE.tall[1] - RANGE.tall[0]);
  const build = RANGE.build[0] + roll() * (RANGE.build[1] - RANGE.build[0]);
  return { tall, build, head: 1 };
}

/**
 * Lays a shape on a loaded model, once. The model's bones lie along the world's axes at rest (a VRM's do), so a
 * limb is thickened by scaling its bone across its length, and the bones past it are scaled back where the breadth
 * should stop (the neck, so the head keeps its own size; the shoulders, so an arm thickens and does not lengthen).
 */
export function applyShape(vrm: VRM, shape: Shape) {
  const bone = (name: Parameters<VRM['humanoid']['getRawBoneNode']>[0]) =>
    vrm.humanoid.getRawBoneNode(name);
  vrm.scene.scale.multiplyScalar(shape.tall);
  const b = shape.build;
  if (Math.abs(b - 1) > 0.001) {
    bone('spine')?.scale.set(b, 1, b);
    bone('neck')?.scale.set(1 / b, 1, 1 / b);
    // (an arm lies along x: the trunk's breadth is taken off its length, and the build put on its thickness)
    bone('leftShoulder')?.scale.set(1 / b, b, 1);
    bone('rightShoulder')?.scale.set(1 / b, b, 1);
    bone('leftUpperLeg')?.scale.set(b, 1, b);
    bone('rightUpperLeg')?.scale.set(b, 1, b);
  }
  if (Math.abs(shape.head - 1) > 0.001) bone('head')?.scale.multiplyScalar(shape.head);
}
