// R5.10.1, the kit study (docs/mockups/r5-10-1-kit-study.md): the canyon's rock built from authored pieces placed by
// rules, in place of R5.7's rock computed from the layout. The fight's layout (the same field the look study saves) is
// snapped to a kit grid (KIT_CELL metres, heights in tiers of TIER metres), and that snapped grid is both what the
// rock is drawn from and what a fighter would collide with: a wall runs wherever two neighbouring cells differ by a
// tier. Wall modules (stand-ins modelled by kit-blender.py, one tier high and two cells wide) are set along every such
// edge, faced away from the high side and stacked to the drop, with a corner chunk at each end of a run; boulders
// lie at their feet as rubble; the tops are the grid's own flat cells. All of it is drawn through the fight's painterly
// material (world3d/look.ts), so the only thing that changes against the look study is where the shapes come from.
//   http://localhost:5187/tools/look-study/kit.html?cx=21&cy=-3&gz=0&ppm=60[&grid][&solo][&nofig][&save=name]
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm';
import { fieldHeight, type RockField } from '../../src/ui/realtime/rockGround.ts';
import { detail } from '../../src/ui/realtime/rockBake.ts';
import { GRADE_SHADER, LOOK, rockMaterial } from '../../src/ui/realtime/world3d/look.ts';
import { loadClips, retarget } from '../../src/ui/realtime/fig3d/clips.ts';
import { relight } from '../../src/ui/realtime/fig3d/lit.ts';

const DIR = '/docs/mockups/r5-10-look/';
const KIT = '/tools/look-study/kit/';
const ART = '/art/terrain/To paint/canyon-190m/outputs/';
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const log = (s: string) => ((document.getElementById('log') as HTMLElement).textContent = s);

/** The kit's grid: metres a cell is on a side, and metres a tier is high. */
const KIT_CELL = num('cell', 2);
const TIER = num('tier', 4);

const meta = (await (await fetch(`${DIR}field.json`)).json()) as { half: number; FN: number; peak: number };
const field = new Float32Array(await (await fetch(`${DIR}field.bin`)).arrayBuffer());
const f: RockField = { field, n: meta.FN, half: meta.half };

const W = num('w', 1920);
const H = num('h', 1080);
const PPM = num('ppm', 60);
const cx = num('cx', -8.3);
const cy = num('cy', 0);
const TILT = (num('tilt', 40) * Math.PI) / 180;

// ---- a seeded hash (the study's own; the game would roll from the arena's stream) ------------------------------
function hash(a: number, b: number, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---- the snapped layout: tiers on the kit grid, smoothed by a majority vote, and any patch too small to stand on
// merged into its neighbours, so a lone cell doesn't make a pillar or a pit -------------------------------------
const t0 = performance.now();
const wm = W / PPM / 2 + 10;
const hm = H / PPM / Math.cos(TILT) / 2 + 10;
const x0 = Math.floor((cx - wm) / KIT_CELL) * KIT_CELL;
const y0 = Math.floor((cy - hm - meta.peak) / KIT_CELL) * KIT_CELL;
const NX = Math.ceil((wm * 2) / KIT_CELL) + 1;
const NY = Math.ceil((hm * 2 + meta.peak) / KIT_CELL) + 1;
let tier = new Int16Array(NX * NY);
for (let j = 0; j < NY; j++)
  for (let i = 0; i < NX; i++) {
    // the cell's height: the median of a few samples in it, so a cell astride a cliff takes the side it mostly is
    const s: number[] = [];
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++) s.push(fieldHeight(f, x0 + (i + (a + 0.5) / 3) * KIT_CELL, y0 + (j + (b + 0.5) / 3) * KIT_CELL));
    s.sort((p, r) => p - r);
    tier[j * NX + i] = Math.round(s[4]! / TIER);
  }
for (let pass = 0; pass < 2; pass++) {
  const next = tier.slice();
  for (let j = 1; j < NY - 1; j++)
    for (let i = 1; i < NX - 1; i++) {
      const votes = new Map<number, number>();
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const t = tier[(j + b) * NX + i + a]!;
          votes.set(t, (votes.get(t) ?? 0) + 1);
        }
      let best = tier[j * NX + i]!;
      let most = votes.get(best)!;
      for (const [t, n] of votes) if (n > most || (n === most && t > best)) [best, most] = [t, n];
      if (most >= 5) next[j * NX + i] = best;
    }
  tier = next;
}
const MIN_PATCH = num('patch', 8);
const STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
for (let pass = 0; pass < 3; pass++) {
  const seen = new Uint8Array(NX * NY);
  for (let start = 0; start < NX * NY; start++) {
    if (seen[start]) continue;
    const t = tier[start]!;
    const patch = [start];
    const edge = new Map<number, number>();
    seen[start] = 1;
    for (let n = 0; n < patch.length; n++) {
      const c = patch[n]!;
      const [i, j] = [c % NX, Math.floor(c / NX)];
      for (const [a, b] of STEPS) {
        if (i + a < 0 || i + a >= NX || j + b < 0 || j + b >= NY) continue;
        const k = (j + b) * NX + i + a;
        if (tier[k] !== t) edge.set(tier[k]!, (edge.get(tier[k]!) ?? 0) + 1);
        else if (!seen[k]) {
          seen[k] = 1;
          patch.push(k);
        }
      }
    }
    if (patch.length >= MIN_PATCH || !edge.size) continue;
    const to = [...edge].sort((p, r) => r[1] - p[1])[0]![0];
    for (const c of patch) tier[c] = to;
  }
}
// (the snapped grid, for a look from the page's console)
(window as unknown as { __kit: unknown }).__kit = { get tier() { return tier; }, NX, NY, x0, y0 };
const tierAt = (i: number, j: number) => tier[Math.max(0, Math.min(NY - 1, j)) * NX + Math.max(0, Math.min(NX - 1, i))]!;
/** The snapped ground's height under a point: what a fighter stands on, and the collision the walls agree with. */
const kitHeight = (x: number, y: number) =>
  tierAt(Math.floor((x - x0) / KIT_CELL), Math.floor((y - y0) / KIT_CELL)) * TIER;

// ---- the pieces: the stand-in kit (kit-blender.py), glTF geometry, each standing on y=0 with its face at z=0 ----
type Piece = { pos: Float32Array; idx: Uint32Array; w: number; h: number };
async function loadPiece(id: string): Promise<Piece> {
  type Gltf = {
    buffers: { uri: string }[];
    bufferViews: { byteOffset?: number }[];
    accessors: { bufferView: number; byteOffset?: number; count: number; componentType: number }[];
    meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  };
  const g = (await (await fetch(`${KIT}${id}.gltf`)).json()) as Gltf;
  const bin = await (await fetch(KIT + g.buffers[0]!.uri)).arrayBuffer();
  const prim = g.meshes[0]!.primitives[0]!;
  const view = (i: number) => {
    const a = g.accessors[i]!;
    return { at: (g.bufferViews[a.bufferView]!.byteOffset ?? 0) + (a.byteOffset ?? 0), a };
  };
  const pv = view(prim.attributes.POSITION);
  const pos = new Float32Array(bin, pv.at, pv.a.count * 3).slice();
  const iv = view(prim.indices);
  const src =
    iv.a.componentType === 5125 ? new Uint32Array(bin, iv.at, iv.a.count) : new Uint16Array(bin, iv.at, iv.a.count);
  const size = new THREE.Box3().setFromArray(pos).getSize(new THREE.Vector3());
  return { pos, idx: Uint32Array.from(src), w: size.x, h: size.y };
}
const walls = await Promise.all(['wall_a', 'wall_b', 'wall_c'].map(loadPiece));
const corners = await Promise.all(['corner_a', 'corner_b'].map(loadPiece));
const boulders = await Promise.all(['boulder_a', 'boulder_b', 'boulder_c'].map(loadPiece));

// ---- placing: walk every wall edge of the snapped grid in runs, and set pieces along each run ------------------
const P: number[] = [];
const N: number[] = [];
const C: number[] = [];
const Q: number[] = [];
let placed = 0;
/** Adds a piece turned to face `yaw` (0 faces south, +z), scaled by s (x, y, z), its pivot at (x, base, y). */
function put(p: Piece, x: number, y: number, base: number, yaw: number, s: [number, number, number], lip: boolean) {
  const m = new THREE.Matrix4()
    .makeTranslation(x, base, y)
    .multiply(new THREE.Matrix4().makeRotationY(yaw))
    .multiply(new THREE.Matrix4().makeScale(...s));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.pos.slice(), 3));
  g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  g.applyMatrix4(m);
  // one vertex per corner and flat normals: the chiselled facets are the point
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  const ps = flat.getAttribute('position');
  const ns = flat.getAttribute('normal');
  const top = base + p.h * s[1];
  for (let n = 0; n < ps.count; n++) {
    P.push(ps.getX(n), ps.getY(n), ps.getZ(n));
    N.push(ns.getX(n), ns.getY(n), ns.getZ(n));
    // the painter's cues as tints: a cool foot, a warm lip on the topmost piece
    const t = (ps.getY(n) - base) / Math.max(0.1, top - base);
    const foot = 1 - THREE.MathUtils.smoothstep(t, 0, 0.3);
    const lp = lip ? THREE.MathUtils.smoothstep(t, 0.75, 1) : 0;
    // the rock's albedo as R5.7's (rockGround.ts): what stands takes a stratum's tint by its absolute height (a layer
    // runs the whole canyon), what faces up the tops' tint by height
    const up = ns.getY(n) > 0.6;
    const y = ps.getY(n);
    const pc = STRATA[Math.floor(hash(Math.floor(y / 1.1), 11, 6) * STRATA.length)]!;
    const tt = Math.min(1, Math.max(0, y / 12));
    const tone = up ? [0.6 + 0.4 * tt, 0.63 + 0.37 * tt, 0.74 + 0.26 * tt] : pc;
    C.push(
      tone[0]! * (1 - 0.3 * foot + 0.08 * lp),
      tone[1]! * (1 - 0.28 * foot + 0.04 * lp),
      tone[2]! * (1 - 0.16 * foot - 0.02 * lp),
    );
    // what faces up takes the painted ground (a top, warm at a lip); what stands takes the walls' paint
    if (KIND === 1 && ns.getY(n) > 0.6) Q.push(0, 0, lp * 0.4, 0);
    else Q.push(lp * 0.5, foot, 0, KIND);
  }
  placed++;
}
/** The strata's tints (rockGround.ts's palette). */
const STRATA: [number, number, number][] = [
  [0.63, 0.41, 0.26],
  [0.67, 0.47, 0.29],
  [0.69, 0.52, 0.36],
  [0.57, 0.41, 0.3],
  [0.65, 0.44, 0.28],
  [0.6, 0.45, 0.35],
];
/** Which of the look's paint paths the pieces take: 1 a wall's (the strata strip and relief; tops the ground), or 3 a
 *  thing's (painted from three sides, `&thingpaint`). */
const KIND = q.has('thingpaint') ? 3 : 1;

// the four ways a wall can face, as grid steps (south is +j: the camera's side)
/** How far a wall's face stands proud of the collision line, toward the low side (metres). */
const PROUD = 0.2;
/** Cells a wall module covers. */
const MODULE = 2;
const wallEdges: number[] = [];
function rubble(L: number, k: number, px: number, py: number, lo: number, di: number, dj: number, ax: number, ay: number) {
  for (let r = 0; r < 2; r++) {
    if (hash(L, k, 40 + r) > 0.55) continue;
    const b = boulders[Math.floor(hash(L, k, 50 + r) * boulders.length)]!;
    const sz = 0.6 + 0.9 * hash(L, k, 60 + r);
    const off = 0.5 + 1.4 * hash(L, k, 70 + r);
    const slide = (hash(L, k, 80 + r) - 0.5) * MODULE * KIT_CELL;
    put(b, px + di * off + ax * slide, py + dj * off + ay * slide, lo - 0.1, hash(L, k, 90 + r) * 6.28, [sz, sz, sz], false);
  }
}
// `&solo`: the pieces in a row on flat ground, facing the camera, to check them
if (q.has('solo'))
  [...walls, ...corners, ...boulders].forEach((p, n) =>
    put(p, cx - 14 + n * 4, cy - 1, kitHeight(cx, cy), 0, [1, 1, 1], true),
  );
for (const [di, dj] of q.has('solo') ? [] : STEPS) {
  const yaw = Math.atan2(di, dj);
  const [ax, ay] = dj !== 0 ? [1, 0] : [0, 1];
  const lines = dj !== 0 ? NY : NX;
  const len = dj !== 0 ? NX : NY;
  for (let L = 0; L < lines; L++) {
    const cell = (k: number) => (dj !== 0 ? [k, L] : [L, k]) as [number, number];
    const drop = (k: number) => {
      const [i, j] = cell(k);
      return tierAt(i, j) - tierAt(i + di, j + dj);
    };
    let s = 0;
    while (s < len) {
      if (drop(s) <= 0) {
        s++;
        continue;
      }
      let e = s;
      while (e < len && drop(e) > 0) e++;
      // the run's wall line, in metres, on the boundary toward the low side
      const [ia, ja] = cell(s);
      const lx = x0 + (ia + 0.5 + di * 0.5) * KIT_CELL - ax * KIT_CELL * 0.5;
      const ly = y0 + (ja + 0.5 + dj * 0.5) * KIT_CELL - ay * KIT_CELL * 0.5;
      const at = (u: number): [number, number] => [
        lx + ax * u * KIT_CELL + di * PROUD,
        ly + ay * u * KIT_CELL + dj * PROUD,
      ];
      wallEdges.push(lx, ly, lx + ax * (e - s) * KIT_CELL, ly + ay * (e - s) * KIT_CELL, tierAt(ia + di, ja + dj) * TIER, di, dj);
      // modules of MODULE cells; the last one pulled back to end with the run
      for (let u = 0; u < e - s; u += MODULE) {
        const mid = e - s < MODULE ? (e - s) / 2 : Math.min(u + MODULE / 2, e - s - MODULE / 2);
        const k = s + Math.min(e - s - 1, Math.floor(mid));
        // the module spans the whole drop under it: from the lowest foot to the highest top of its cells
        let loT = Infinity;
        let hiT = -Infinity;
        for (let c = Math.floor(mid - MODULE / 2); c < Math.ceil(mid + MODULE / 2); c++) {
          const [ci, cj] = cell(s + Math.max(0, Math.min(e - s - 1, c)));
          loT = Math.min(loT, tierAt(ci + di, cj + dj));
          hiT = Math.max(hiT, tierAt(ci, cj));
        }
        const lo = loT * TIER;
        const d = hiT - loT;
        const [px, py] = at(mid);
        for (let t = 0; t < d; t++) {
          const w = walls[Math.floor(hash(L, k, t * 7 + di * 3 + dj) * walls.length)]!;
          const jut = (hash(L, k, t + 20) - 0.5) * 0.3;
          const sx = ((MODULE * KIT_CELL) / 4) * (1 + 0.15 * hash(L, k, t + 30));
          const flip = hash(L, k, t + 35) < 0.5 ? 1 : -1;
          const tw = (hash(L, k, t + 25) - 0.5) * 0.08;
          put(w, px + di * jut, py + dj * jut, lo + t * TIER, yaw + tw, [sx * flip, (TIER - 0.06 - 0.1 * hash(L, k, t + 45)) / w.h, 1], t === d - 1);
        }
        rubble(L, k, px, py, lo, di, dj, ax, ay);
      }
      // a corner chunk at each end of the run
      for (const u of [0, e - s]) {
        const k = s + Math.min(e - s - 1, u);
        const [ci, cj] = cell(k);
        const lo = tierAt(ci + di, cj + dj) * TIER;
        const [px, py] = at(u);
        const c = corners[Math.floor(hash(L, k, 99) * corners.length)]!;
        const d = drop(k);
        for (let t = 0; t < d; t++) {
          const tw = (hash(L, k, t + 98) - 0.5) * 0.5;
          put(c, px - di * 0.6, py - dj * 0.6, lo + t * TIER, yaw + tw, [1, (TIER - 0.03) / c.h, 1], t === d - 1);
        }
      }
      s = e;
    }
  }
}

// ---- the tops: the snapped grid's flat cells, the painted ground on them ---------------------------------------
for (let j = 0; j < NY; j++)
  for (let i = 0; i < NX; i++) {
    const h = tier[j * NX + i]! * TIER;
    const [ax, ay] = [x0 + i * KIT_CELL, y0 + j * KIT_CELL];
    const [bx, by] = [ax + KIT_CELL, ay + KIT_CELL];
    for (const [x, y] of [
      [ax, ay], [ax, by], [bx, ay],
      [bx, ay], [ax, by], [bx, by],
    ] as [number, number][]) {
      P.push(x, h, y);
      N.push(0, 1, 0);
      const tt = Math.min(1, Math.max(0, h / 12));
      C.push(0.6 + 0.4 * tt, 0.63 + 0.37 * tt, 0.74 + 0.26 * tt);
      Q.push(0, 0, 0, 0);
    }
  }
// a base floor under everything, a little below the lowest tier, so a gap between pieces shows ground, never sky
{
  let lowest = Infinity;
  for (const t of tier) lowest = Math.min(lowest, t * TIER);
  const [ax, ay, bx, by, h] = [x0, y0, x0 + NX * KIT_CELL, y0 + NY * KIT_CELL, lowest - 0.3];
  for (const [x, y] of [[ax, ay], [ax, by], [bx, ay], [bx, ay], [ax, by], [bx, by]] as [number, number][]) {
    P.push(x, h, y);
    N.push(0, 1, 0);
    C.push(0.8, 0.8, 0.85);
    Q.push(0, 0, 0, 0);
  }
}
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
const topTex = new THREE.Texture(topImg);
topTex.wrapS = topTex.wrapT = THREE.RepeatWrapping;
topTex.colorSpace = THREE.SRGBColorSpace;
topTex.anisotropy = 8;
topTex.needsUpdate = true;
const { material, time } = rockMaterial(face, topTex, LOOK);
time.value = num('time', 0);
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
geo.setAttribute('cue', new THREE.Float32BufferAttribute(Q, 4));
const rock = new THREE.Mesh(geo, material);
rock.castShadow = rock.receiveShadow = true;
scene.add(rock);
const tris = P.length / 9;

// ---- `&grid`: the collision the walls agree with: a red band on the low side of every wall line, drawn over all ----
if (q.has('grid')) {
  const pts: number[] = [];
  for (let n = 0; n < wallEdges.length; n += 7) {
    const [ax, ay, bx, by, lo, di, dj] = wallEdges.slice(n, n + 7) as [number, number, number, number, number, number, number];
    const h = lo + 0.05;
    const [ox, oy] = [di * 0.18, dj * 0.18];
    pts.push(ax, h, ay, bx, h, by, ax + ox, h, ay + oy, ax + ox, h, ay + oy, bx, h, by, bx + ox, h, by + oy);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const band = new THREE.Mesh(
    lg,
    new THREE.MeshBasicMaterial({ color: 0xff3a2a, depthTest: false, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  band.renderOrder = 10;
  band.layers.set(1);
  scene.add(band);
}

// ---- the light and camera: the look study's ---------------------------------------------------------------------
const L = new THREE.Vector3(-0.62, 0.74, 0.28).normalize();
const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.8, 0.58), num('sun', 1.7));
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
sun.shadow.intensity = num('shadow', 0.75);
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(new THREE.Color(0.55, 0.6, 0.95), new THREE.Color(0.38, 0.3, 0.26), num('sky', 0.4)));

const gz = q.has('gz') ? num('gz', 0) : kitHeight(cx, cy);
const cam = new THREE.OrthographicCamera(-W / PPM / 2, W / PPM / 2, H / PPM / 2, -H / PPM / 2, 0.1, 2000);
const target = new THREE.Vector3(cx, gz, cy);
cam.position.copy(target).add(new THREE.Vector3(0, Math.cos(TILT) * 800, Math.sin(TILT) * 800));
cam.up.set(0, Math.sin(TILT), -Math.cos(TILT));
cam.lookAt(target);
cam.updateProjectionMatrix();
cam.layers.enable(1);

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
    vrm.scene.position.set(x, kitHeight(x, y), y);
    vrm.scene.rotation.y = facing > 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(vrm.scene);
  }
}

const composer = new EffectComposer(renderer);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, cam));
if (!q.has('noao')) {
  const ao = new GTAOPass(scene, cam, W, H);
  ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 2, scale: 1.4, samples: 16 });
  ao.blendIntensity = 0.85;
  const inner = ao.render.bind(ao);
  ao.render = (...a: Parameters<GTAOPass['render']>) => {
    cam.layers.disable(1);
    inner(...a);
    cam.layers.enable(1);
  };
  composer.addPass(ao);
}
composer.addPass(new OutputPass());
if (!q.has('nograde')) {
  const grade = new ShaderPass(GRADE_SHADER);
  grade.uniforms.uAspect!.value = W / H;
  grade.uniforms.uVignette!.value = num('vig', 0.45);
  composer.addPass(grade);
}
composer.render();
const say = `${(tris / 1000).toFixed(0)}k tris · ${placed} pieces · ${NX}×${NY} cells of ${KIT_CELL} m · build ${tBuild.toFixed(0)} ms`;
log(say);
console.log(say);
(window as unknown as { __look: string }).__look = say;

if (q.has('save')) {
  const blob = await new Promise<Blob>((r) => renderer.domElement.toBlob((b) => r(b!), 'image/png'));
  await fetch(`/__study/save?dir=r5-10-1-kit&name=${q.get('save')}.png`, { method: 'POST', body: blob });
  log(say + ' · saved');
  (window as unknown as { __saved: boolean }).__saved = true;
}
