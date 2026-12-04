// R5.6, the figure in 3D (plan.md): the motion. Quaternius's Universal Animation Library (CC0), cut down to the
// clips a figure uses by tools/blender/clips.py (public/fig3d/clips.glb), retargeted here onto a VRM's own bones:
// the library's skeleton and a VRM's humanoid both rest in a T-pose, so a bone's turn carries over once it is taken
// out of the library's rest frame (as three-vrm's own Mixamo example does it).
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import {
  AnimationClip,
  type KeyframeTrack,
  type Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** The library's bones by the VRM humanoid's names. */
const BONES: Record<string, VRMHumanBoneName> = {
  pelvis: 'hips',
  spine_01: 'spine',
  spine_02: 'chest',
  spine_03: 'upperChest',
  neck_01: 'neck',
  Head: 'head',
};
for (const [s, side] of [
  ['l', 'left'],
  ['r', 'right'],
] as const) {
  Object.assign(BONES, {
    [`clavicle_${s}`]: `${side}Shoulder`,
    [`upperarm_${s}`]: `${side}UpperArm`,
    [`lowerarm_${s}`]: `${side}LowerArm`,
    [`hand_${s}`]: `${side}Hand`,
    [`thigh_${s}`]: `${side}UpperLeg`,
    [`calf_${s}`]: `${side}LowerLeg`,
    [`foot_${s}`]: `${side}Foot`,
    [`ball_${s}`]: `${side}Toes`,
    [`thumb_01_${s}`]: `${side}ThumbMetacarpal`,
    [`thumb_02_${s}`]: `${side}ThumbProximal`,
    [`thumb_03_${s}`]: `${side}ThumbDistal`,
  });
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const F = f === 'pinky' ? 'Little' : f[0]!.toUpperCase() + f.slice(1);
    Object.assign(BONES, {
      [`${f}_01_${s}`]: `${side}${F}Proximal`,
      [`${f}_02_${s}`]: `${side}${F}Intermediate`,
      [`${f}_03_${s}`]: `${side}${F}Distal`,
    });
  }
}

export interface ClipSource {
  clips: AnimationClip[];
  /** Each library bone at rest. */
  bones: Map<string, Object3D>;
}

let source: Promise<ClipSource> | null = null;
/** The library's clips, loaded once. */
export function loadClips(url = `${import.meta.env.BASE_URL}fig3d/clips.glb`): Promise<ClipSource> {
  source ??= new GLTFLoader().loadAsync(url).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const bones = new Map<string, Object3D>();
    gltf.scene.traverse((o) => bones.set(o.name, o));
    return { clips: gltf.animations, bones };
  });
  return source;
}

/** One of the library's clips as a clip for this VRM (its normalized humanoid bones). */
export function retarget(src: ClipSource, name: string, vrm: VRM): AnimationClip | null {
  const clip = src.clips.find((c) => c.name === name);
  if (!clip) return null;
  const v0 = vrm.meta.metaVersion === '0';
  const tracks: KeyframeTrack[] = [];
  const rest = new Quaternion();
  const parentRest = new Quaternion();
  const q = new Quaternion();
  const v = new Vector3();
  const srcHips = src.bones.get('pelvis')!.getWorldPosition(new Vector3()).y;
  const hips = vrm.humanoid.getNormalizedBoneNode('hips');
  const scale = hips ? hips.getWorldPosition(new Vector3()).y / srcHips : 1;
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf('.');
    const boneName = track.name.slice(0, dot);
    const prop = track.name.slice(dot + 1);
    const human = BONES[boneName];
    const from = src.bones.get(boneName);
    const to = human ? vrm.humanoid.getNormalizedBoneNode(human) : null;
    if (!from || !to) continue;
    if (prop === 'quaternion') {
      from.getWorldQuaternion(rest).invert();
      from.parent!.getWorldQuaternion(parentRest);
      const out = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 4) {
        q.fromArray(track.values, i).premultiply(parentRest).multiply(rest);
        out[i] = v0 ? -q.x : q.x;
        out[i + 1] = q.y;
        out[i + 2] = v0 ? -q.z : q.z;
        out[i + 3] = q.w;
      }
      tracks.push(new QuaternionKeyframeTrack(`${to.name}.quaternion`, track.times, out));
    } else if (prop === 'position' && human === 'hips') {
      from.parent!.getWorldQuaternion(parentRest);
      const out = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 3) {
        v.fromArray(track.values, i).applyQuaternion(parentRest).multiplyScalar(scale);
        out[i] = v0 ? -v.x : v.x;
        out[i + 1] = v.y;
        out[i + 2] = v0 ? -v.z : v.z;
      }
      tracks.push(new VectorKeyframeTrack(`${to.name}.position`, track.times, out));
    }
  }
  return new AnimationClip(name, clip.duration, tracks);
}
