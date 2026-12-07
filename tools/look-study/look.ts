// R5.10, the look study (docs/mockups/r5-10-look.md): the canyon's rock, built from the fight's layout by the game's
// own builder (rockGround.ts), drawn live by three.js under the fight's camera (orthographic, 40° from straight
// down) with the painterly look (src/ui/realtime/world3d/look.ts), figures standing in it for scale, and the
// dressing as painted cards. Exports a PNG through the study server.
//   http://localhost:5187/tools/look-study/look.html?cx=-8.3&cy=0&ppm=60[&plain][&nomist][&nograde][&save=name]
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm';
import { buildRock, fieldHeight, sectorsOf, type RockField } from '../../src/ui/realtime/rockGround.ts';
import { detail, dressSprites } from '../../src/ui/realtime/rockBake.ts';
import { GRADE_SHADER, LOOK, rockMaterial } from '../../src/ui/realtime/world3d/look.ts';
import { loadClips, retarget } from '../../src/ui/realtime/fig3d/clips.ts';
import { relight } from '../../src/ui/realtime/fig3d/lit.ts';

const DIR = '/docs/mockups/r5-10-look/';
const ART = '/art/terrain/To paint/canyon-190m/outputs/';
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const log = (s: string) => ((document.getElementById('log') as HTMLElement).textContent = s);

const meta = (await (await fetch(`${DIR}field.json`)).json()) as { half: number; FN: number; peak: number };
const field = new Float32Array(await (await fetch(`${DIR}field.bin`)).arrayBuffer());
const f: RockField = { field, n: meta.FN, half: meta.half };

const W = num('w', 1920);
const H = num('h', 1080);
const PPM = num('ppm', 60);
const cx = num('cx', -8.3);
const cy = num('cy', 0);
const TILT = (num('tilt', 40) * Math.PI) / 180;
const plain = q.has('plain');
const look = {
  ...LOOK,
  ramp: !plain && !q.has('noramp'),
  mist: !plain && !q.has('nomist'),
  brush: num('brush', LOOK.brush),
  mistTop: num('misttop', LOOK.mistTop),
};

// ---- the rock: the sectors the frame can see (north by the canyon's height at most) ----------------------------
const t0 = performance.now();
const wm = W / PPM / 2 + 8;
const hm = H / PPM / Math.cos(TILT) / 2 + 8;
const sectors = sectorsOf(meta.half).filter(
  ([x, y]) => x + 24 > cx - wm && x < cx + wm && y + 24 > cy - hm - meta.peak && y < cy + hm,
);
const built = buildRock(f, meta.peak, sectors);
const tBuild = performance.now() - t0;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x1a1612);
document.body.appendChild(renderer.domElement);
renderer.domElement.style.width = '100%';

const scene = new THREE.Scene();
const face = await detail(`${ART}face-body.png`, 18);
const topImg = new Image();
topImg.src = `${ART}top-ground.png`;
await topImg.decode();
const top = new THREE.Texture(topImg);
top.wrapS = top.wrapT = THREE.RepeatWrapping;
top.colorSpace = THREE.SRGBColorSpace;
top.anisotropy = 8;
top.needsUpdate = true;
const { material, time } = rockMaterial(face, top, look);
time.value = num('time', 0);
let tris = 0;
for (const b of built) {
  const m = b.mesh;
  if (!m.position.length) continue;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
  g.setAttribute('cue', new THREE.BufferAttribute(m.cue, 4));
  tris += m.position.length / 9;
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

// ---- the light: the painter's (rockBake.ts's), the sun warm and low from the front left, the sky cool ----------
const L = new THREE.Vector3(-0.62, 0.74, 0.28).normalize();
const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.8, 0.58), plain ? 3.4 : num('sun', 1.7));
sun.position.copy(L.clone().multiplyScalar(300).add(new THREE.Vector3(cx, 0, cy)));
sun.target.position.set(cx, 0, cy);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -Math.max(wm, hm) * 1.6;
sc.right = sc.top = Math.max(wm, hm) * 1.6;
sc.near = 1;
sc.far = 900;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.intensity = plain ? 0.3 : num('shadow', 0.75);
scene.add(sun, sun.target);
scene.add(
  new THREE.HemisphereLight(
    new THREE.Color(0.55, 0.6, 0.95),
    new THREE.Color(0.38, 0.3, 0.26),
    plain ? 0.75 : num('sky', 0.4),
  ),
);

// ---- the camera: the fight's, centred on (cx, cy) at the ground's height there ---------------------------------
// (`&gz=0` aims at the ground's frame as the painted sheet has it: a point at height 0)
const gz = q.has('gz') ? num('gz', 0) : fieldHeight(f, cx, cy);
const cam = new THREE.OrthographicCamera(-W / PPM / 2, W / PPM / 2, H / PPM / 2, -H / PPM / 2, 0.1, 2000);
const target = new THREE.Vector3(cx, gz, cy);
cam.position.copy(target).add(new THREE.Vector3(0, Math.cos(TILT) * 800, Math.sin(TILT) * 800));
cam.up.set(0, Math.sin(TILT), -Math.cos(TILT));
cam.lookAt(target);
cam.updateProjectionMatrix();
cam.layers.enable(1);

// ---- the dressing: painted cards standing in the scene ----------------------------------------------------------
if (!q.has('nodress')) {
  const sheets = dressSprites().map((row) =>
    row.map((cv) => {
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      return new THREE.SpriteMaterial({ map: t, color: plain ? 0xffffff : 0xd8c8b0, alphaTest: 0.3 });
    }),
  );
  for (const b of built) {
    const d = b.mesh.dress;
    for (let i = 0; i < d.length; i += 5) {
      const mats = sheets[d[i + 3]!] ?? sheets[0]!;
      const s = new THREE.Sprite(mats[(i / 5) % mats.length]!);
      const size = d[i + 4]! * 1.6;
      s.center.set(0.5, 0.1);
      s.scale.set(size, size * 0.8, 1);
      s.position.set(d[i]!, d[i + 2]!, d[i + 1]!);
      s.layers.set(1);
      scene.add(s);
    }
  }
}

// ---- figures, for scale: the fight's VRM in its idle, where the fighters stand ----------------------------------
if (!q.has('nofig')) {
  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const clips = await loadClips('/fig3d/clips.glb');
  const at: [number, number, number][] = [
    [cx, cy, 1],
    [cx + 16.6, cy, -1],
  ];
  for (const [x, y, facing] of at) {
    const gltf = await loader.loadAsync('/fig3d/cultivator.vrm');
    const vrm = gltf.userData.vrm as VRM;
    relight(vrm);
    const clip = retarget(clips, 'Idle_Loop', vrm);
    const mixer = new THREE.AnimationMixer(vrm.scene);
    if (clip) mixer.clipAction(clip).play();
    mixer.update(0.4);
    vrm.update(0.4);
    vrm.scene.scale.setScalar(0.8 * 1.15);
    vrm.scene.position.set(x, fieldHeight(f, x, y), y);
    vrm.scene.rotation.y = facing > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(vrm.scene);
  }
}

// ---- the passes ----------------------------------------------------------------------------------------------
const composer = new EffectComposer(renderer);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, cam));
if (!q.has('noao')) {
  const ao = new GTAOPass(scene, cam, W, H);
  ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 2, scale: 1.4, samples: 16 });
  ao.blendIntensity = 0.85;
  // (the cards are left out of the occlusion's depth and normals: they would be solid quads there)
  const inner = ao.render.bind(ao);
  ao.render = (...a: Parameters<GTAOPass['render']>) => {
    cam.layers.disable(1);
    inner(...a);
    cam.layers.enable(1);
  };
  composer.addPass(ao);
}
composer.addPass(new OutputPass());
if (!plain && !q.has('nograde')) {
  const grade = new ShaderPass(GRADE_SHADER);
  grade.uniforms.uAspect!.value = W / H;
  grade.uniforms.uVignette!.value = num('vig', 0.45);
  composer.addPass(grade);
}
const t1 = performance.now();
composer.render();
const tFirst = performance.now() - t1;
// a few more frames, timed (the GPU's, roughly: finished by a read of one pixel)
const px = new Uint8Array(4);
const gl = renderer.getContext();
const t2 = performance.now();
for (let i = 0; i < 10; i++) {
  time.value += 1 / 60;
  composer.render();
}
gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
const tFrame = (performance.now() - t2) / 10;
const say = `${(tris / 1000).toFixed(0)}k tris in ${sectors.length} sectors · build ${tBuild.toFixed(0)} ms · first ${tFirst.toFixed(0)} ms · frame ${tFrame.toFixed(1)} ms`;
log(say);
console.log(say);
(window as unknown as { __look: string }).__look = say;

if (q.has('save')) {
  const blob = await new Promise<Blob>((r) => renderer.domElement.toBlob((b) => r(b!), 'image/png'));
  await fetch(`/__study/save?name=${q.get('save')}.png`, { method: 'POST', body: blob });
  log(say + ' · saved');
  (window as unknown as { __saved: boolean }).__saved = true;
}
