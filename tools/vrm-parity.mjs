// Checks a VRM 1.0 made by tools/fig3d-vrm.py against the VRM 0 it replaces, in three-vrm as the game loads them
// (the VRM 0 turned round by rotateVRM0): every skinned vertex at rest, the humanoid's bones, the spring colliders,
// the MToon numbers, and the spring chains after two seconds of the same kick (the legs swung, the hips carried
// forward), all in world space. Pictures are left out (Node has none to decode).
//   node tools/vrm-parity.mjs <old VRM 0> <new VRM 1.0> [<old> <new> ...]
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

function strip(path) {
  const b = readFileSync(path);
  const len = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
  const bin = b.subarray(20 + len + 8);
  const drop = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      if (/texture$/i.test(k) && o[k] && typeof o[k] === 'object' && 'index' in o[k]) delete o[k];
      else if (k === 'textureProperties') o[k] = {};
      else drop(o[k]);
    }
  };
  drop(json.materials);
  drop(json.extensions);
  delete json.textures;
  delete json.images;
  delete json.samplers;
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8);
  h1.writeUInt32LE(js.length, 0);
  h1.write('JSON', 4);
  const h2 = Buffer.alloc(8);
  h2.writeUInt32LE(bin.length, 0);
  h2.write('BIN\0', 4);
  const all = Buffer.concat([head, h1, js, h2, bin]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

async function load(path) {
  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await loader.parseAsync(strip(path), '');
  const vrm = gltf.userData.vrm;
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.updateMatrixWorld(true);
  vrm.springBoneManager?.reset();
  return vrm;
}

function skinned(vrm) {
  const out = [];
  const v = new Vector3();
  const meshes = [];
  vrm.scene.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  meshes.sort((a, b) => (a.material.name < b.material.name ? -1 : 1));
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 7) {
      v.fromBufferAttribute(pos, i);
      m.applyBoneTransform(i, v);
      v.applyMatrix4(m.matrixWorld);
      out.push(v.x, v.y, v.z);
    }
  }
  return out;
}

const worst = (a, b) => {
  if (a.length !== b.length) return `lengths ${a.length} vs ${b.length}`;
  let w = 0;
  for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i]));
  return w;
};

const BONES = [
  'hips',
  'spine',
  'chest',
  'upperChest',
  'neck',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightFoot',
  'leftThumbMetacarpal',
  'rightIndexDistal',
];

function bones(vrm) {
  const out = [];
  const v = new Vector3();
  for (const b of BONES) {
    const n = vrm.humanoid.getNormalizedBoneNode(b);
    if (!n) continue;
    n.getWorldPosition(v);
    out.push(v.x, v.y, v.z);
  }
  return out;
}

function colliders(vrm) {
  const out = [];
  for (const c of vrm.springBoneManager?.colliders ?? []) {
    const p = c.shape.offset.clone().applyMatrix4(c.matrixWorld);
    out.push([p.x, p.y, p.z, c.shape.radius]);
  }
  const r = (x) => Math.round(x * 1e3);
  return out.sort((a, b) => r(a[0]) - r(b[0]) || r(a[1]) - r(b[1]) || r(a[2]) - r(b[2])).flat();
}

function mtoon(vrm) {
  const out = {};
  vrm.scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) {
      if (!m.isMToonMaterial || out[m.name]) continue;
      out[m.name] = [
        ...m.color.toArray(),
        ...m.shadeColorFactor.toArray(),
        m.shadingShiftFactor,
        m.shadingToonyFactor,
        m.giEqualizationFactor,
        ...m.parametricRimColorFactor.toArray(),
        m.parametricRimFresnelPowerFactor,
        m.parametricRimLiftFactor,
        m.outlineWidthFactor,
        ...(m.outlineColorFactor?.toArray() ?? []),
        m.outlineLightingMixFactor,
        m.alphaTest,
        m.side,
        m.isOutline ? 1 : 0,
      ];
    }
  });
  return out;
}

function kick(vrm, v0) {
  // the same motion in both: a VRM 0's normalized rig faces -Z, so its turns are mirrored in x and z (clips.ts)
  const q = new Quaternion();
  const hips = vrm.humanoid.getNormalizedBoneNode('hips');
  const y0 = hips.position.clone();
  const tails = [];
  for (let f = 0; f < 120; f++) {
    const t = f / 60;
    for (const [b, s] of [
      ['leftUpperLeg', 1],
      ['rightUpperLeg', -1],
    ]) {
      q.setFromAxisAngle(new Vector3(1, 0, 0), s * 0.9 * Math.sin(t * 7));
      if (v0) q.set(-q.x, q.y, -q.z, q.w);
      vrm.humanoid.getNormalizedBoneNode(b).quaternion.copy(q);
    }
    hips.position.copy(y0).add(new Vector3(0, 0, (v0 ? -1 : 1) * 3 * t));
    vrm.update(1 / 60);
  }
  for (const j of vrm.springBoneManager?.joints ?? []) {
    const p = j.bone.getWorldPosition(new Vector3());
    tails.push([j.bone.name, p.x, p.y, p.z]);
  }
  tails.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return tails.flatMap((t) => t.slice(1));
}

const args = process.argv.slice(2);
let bad = 0;
for (let i = 0; i < args.length; i += 2) {
  const [a, b] = await Promise.all([load(args[i]), load(args[i + 1])]);
  const rows = {
    version: `${a.meta.metaVersion} -> ${b.meta.metaVersion}`,
    vertices: worst(skinned(a), skinned(b)),
    bones: worst(bones(a), bones(b)),
    springJoints: `${a.springBoneManager?.joints.size ?? 0} vs ${b.springBoneManager?.joints.size ?? 0}`,
    colliders: worst(colliders(a), colliders(b)),
  };
  const ma = mtoon(a);
  const mb = mtoon(b);
  rows.mtoon =
    Object.keys(ma).length === Object.keys(mb).length
      ? Math.max(...Object.keys(ma).map((k) => (mb[k] ? worst(ma[k], mb[k]) : 99)))
      : `materials ${Object.keys(ma).length} vs ${Object.keys(mb).length}`;
  rows.springsAfterKick = worst(
    kick(a, a.meta.metaVersion === '0'),
    kick(b, b.meta.metaVersion === '0'),
  );
  console.log(args[i + 1], rows);
  for (const k of ['vertices', 'bones', 'colliders', 'mtoon', 'springsAfterKick'])
    if (!(typeof rows[k] === 'number' && rows[k] < 2e-3)) bad++;
}
process.exit(bad ? 1 : 0);
