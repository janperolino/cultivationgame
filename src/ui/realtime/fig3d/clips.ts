// R5.6, the figure in 3D (plan.md): the motion. Quaternius's Universal Animation Library (CC0), cut down to the
// clips a figure uses by tools/blender/clips.py (public/fig3d/clips.glb), retargeted here onto a VRM's own bones:
// the library's skeleton and a VRM's humanoid both rest in a T-pose, so a bone's turn carries over once it is taken
// out of the library's rest frame (as three-vrm's own Mixamo example does it).
// R5.17: and the clips made in Blender (public/fig3d/moves.glb, tools/blender/moves.py), on the J_Bip skeleton the
// bases share, retargeted the same way by VRoid's names; a clip made there is played before the library's of its name.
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

/** VRoid's J_Bip bones (the skeleton of the bases and of moves.glb) by the VRM humanoid's names: the same bones as
 *  tools/blender/base-clip.py's MAP. */
const J_BIP: Record<string, VRMHumanBoneName> = {
  J_Bip_C_Hips: 'hips',
  J_Bip_C_Spine: 'spine',
  J_Bip_C_Chest: 'chest',
  J_Bip_C_UpperChest: 'upperChest',
  J_Bip_C_Neck: 'neck',
  J_Bip_C_Head: 'head',
};
for (const [s, side] of [
  ['L', 'left'],
  ['R', 'right'],
] as const) {
  Object.assign(J_BIP, {
    [`J_Bip_${s}_Shoulder`]: `${side}Shoulder`,
    [`J_Bip_${s}_UpperArm`]: `${side}UpperArm`,
    [`J_Bip_${s}_LowerArm`]: `${side}LowerArm`,
    [`J_Bip_${s}_Hand`]: `${side}Hand`,
    [`J_Bip_${s}_UpperLeg`]: `${side}UpperLeg`,
    [`J_Bip_${s}_LowerLeg`]: `${side}LowerLeg`,
    [`J_Bip_${s}_Foot`]: `${side}Foot`,
    [`J_Bip_${s}_ToeBase`]: `${side}Toes`,
    [`J_Bip_${s}_Thumb1`]: `${side}ThumbMetacarpal`,
    [`J_Bip_${s}_Thumb2`]: `${side}ThumbProximal`,
    [`J_Bip_${s}_Thumb3`]: `${side}ThumbDistal`,
  });
  for (const F of ['Index', 'Middle', 'Ring', 'Little'])
    Object.assign(J_BIP, {
      [`J_Bip_${s}_${F}1`]: `${side}${F}Proximal`,
      [`J_Bip_${s}_${F}2`]: `${side}${F}Intermediate`,
      [`J_Bip_${s}_${F}3`]: `${side}${F}Distal`,
    });
}

/** One skeleton's clips: the clips, each bone at rest, its bones by the humanoid's names, and its hips. */
interface Source {
  clips: AnimationClip[];
  bones: Map<string, Object3D>;
  map: Record<string, VRMHumanBoneName>;
  hips: string;
}
/** The clips a figure can play: those made in Blender first, then the library's. */
export interface ClipSource {
  sources: Source[];
}

function loadSource(url: string, map: Source['map'], hips: string): Promise<Source> {
  return new GLTFLoader().loadAsync(url).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const bones = new Map<string, Object3D>();
    gltf.scene.traverse((o) => bones.set(o.name, o));
    return { clips: gltf.animations, bones, map, hips };
  });
}

let source: Promise<ClipSource> | null = null;
/** The clips, loaded once: moves.glb (made in Blender; none if it is missing) and the library's clips.glb. */
export function loadClips(base = `${import.meta.env.BASE_URL}fig3d/`): Promise<ClipSource> {
  source ??= Promise.all([
    loadSource(`${base}moves.glb`, J_BIP, 'J_Bip_C_Hips').catch(() => null),
    loadSource(`${base}clips.glb`, BONES, 'pelvis'),
  ]).then((all) => ({ sources: all.filter((s): s is Source => s !== null) }));
  return source;
}

/** A clip by its name as a clip for this VRM (its normalized humanoid bones), from the first source that has it. */
export function retarget(all: ClipSource, name: string, vrm: VRM): AnimationClip | null {
  const src = all.sources.find((s) => s.clips.some((c) => c.name === name));
  const clip = src?.clips.find((c) => c.name === name);
  if (!src || !clip) return null;
  const v0 = vrm.meta.metaVersion === '0';
  const tracks: KeyframeTrack[] = [];
  const rest = new Quaternion();
  const parentRest = new Quaternion();
  const q = new Quaternion();
  const v = new Vector3();
  const srcHips = src.bones.get(src.hips)!.getWorldPosition(new Vector3()).y;
  const hips = vrm.humanoid.getNormalizedBoneNode('hips');
  const scale = hips ? hips.getWorldPosition(new Vector3()).y / srcHips : 1;
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf('.');
    const boneName = track.name.slice(0, dot);
    const prop = track.name.slice(dot + 1);
    const human = src.map[boneName];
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
  const out = new AnimationClip(name, clip.duration, tracks);
  // (a clip made on the bases strides as far as this figure's legs are long against the body it was made on: its
  // pace in the game is scaled by `legs`, so a taller figure's feet don't slide)
  if (src.hips === 'J_Bip_C_Hips') out.userData.legs = scale;
  return out;
}
