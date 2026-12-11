// R5.10, the fight drawn in 3D: the things on the ground (boulders, standing stones, spires, trees, what falls and
// what is left) as real pieces in the scene (world.ts), in place of the drawn ones (groundView.ts drawThings), so the
// rock and the figures hide them and they hide the figures by depth, and the sun's shadows fall from them. The rules
// are unchanged (core/realtime/ground.ts): a thing leans, falls along its way, and lies as a fallen length or a heap
// of rubble, as they say; this only draws it.
//
// Each is a faceted piece from a few shapes made once (a boulder, a pillar, a tree's trunk and crown, a heap, a
// length), sized by the thing, turned by its seed, and painted by the rock's material (look.ts): the stones as the
// cliffs' walls, the trees and the heaps in their own tints under the same light.
import * as THREE from 'three';
import { markEdges } from './edges.ts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RtGround, RtThing } from '../../../core/realtime/ground.ts';
import { fallSeconds, leanSeconds } from '../../../core/realtime/ground.ts';
import type { NaturePack, NatureTreeProto } from './nature.ts';
import { isVillageGateWall, type VillagePack, type VillageProto } from './village.ts';

type Shape = 'rock' | 'pillar' | 'tree' | 'rubble' | 'length' | 'block';

/** A thing's shape by its kind. */
export function shapeOf(t: RtThing): Shape {
  switch (t.kind) {
    case 'boulder':
    case 'rock':
    case 'crag':
    case 'outcrop':
    case 'well':
      return 'rock';
    case 'stone':
    case 'spire':
    case 'peak':
      return 'pillar';
    case 'tree':
    case 'ancient':
      return 'tree';
    case 'rubble':
      return 'rubble';
    case 'fallen':
      return 'length';
    default:
      return 'block';
  }
}

/** How far it has tipped toward its way (groundView.ts's tip: a lean, then a fall that speeds up). */
function tip(t: RtThing): number {
  if (t.state === 'lean') return 0.06 + 0.05 * Math.min(1, t.t / leanSeconds(t));
  if (t.state === 'falling') {
    const u = Math.min(1, t.t / fallSeconds(t));
    return 0.11 + (Math.PI / 2 - 0.11) * u * u;
  }
  return 0;
}

const hash = (n: number, s: number) => {
  let h = Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Tints (linear) by what it is made of. */
const TINT = {
  stone: new THREE.Color(0.66, 0.5, 0.4),
  dark: new THREE.Color(0.46, 0.38, 0.33),
  bark: new THREE.Color(0.32, 0.22, 0.15),
  leaf: new THREE.Color(0.2, 0.27, 0.12),
  leafLit: new THREE.Color(0.36, 0.42, 0.18),
  char: new THREE.Color(0.12, 0.1, 0.09),
};

/** A non-indexed geometry with flat normals, a tint and the rock material's cue (kind: 3 a stone's paint, 2 plain). */
function finish(g: THREE.BufferGeometry, tint: (y: number, i: number) => THREE.Color, kind: number) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  const n = flat.attributes.position!.count;
  const col = new Float32Array(n * 3);
  const cue = new Float32Array(n * 4);
  const pos = flat.attributes.position!;
  for (let i = 0; i < n; i++) {
    const c = tint(pos.getY(i), Math.floor(i / 3));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    cue[i * 4 + 3] = kind;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  flat.setAttribute('cue', new THREE.BufferAttribute(cue, 4));
  flat.computeBoundingSphere();
  return flat;
}

/**
 * A stylized stone (the way painted games cut theirs): a smooth form sliced by `cuts` planes at random turns, each
 * taking `depth` of it off flat, so it has a few broad chiselled faces and soft edges between them instead of many
 * small facets. `lift` places it (y up from its foot); `upright` keeps the cuts off the top and foot (a pillar).
 */
function chisel(
  g0: THREE.BufferGeometry,
  seed: number,
  cuts: number,
  depth: number,
  lift: (y: number) => number,
  upright = false,
): THREE.BufferGeometry {
  const g = mergeVertices(g0.index ? g0 : g0.deleteAttribute('normal').deleteAttribute('uv'));
  const p = g.attributes.position!;
  const planes: [THREE.Vector3, number][] = [];
  for (let c = 0; c < cuts; c++) {
    const a = hash(c, seed) * Math.PI * 2;
    const e = upright ? (hash(c, seed + 1) - 0.5) * 0.5 : Math.asin(hash(c, seed + 1) * 1.4 - 0.4);
    const n = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    planes.push([n, 0.5 - depth * (0.4 + 0.6 * hash(c, seed + 2))]);
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // (a low swell first, so the form isn't a ball)
    const sw = 1 + (hash(Math.round(v.x * 3) * 9 + Math.round(v.z * 3), seed + 5) - 0.5) * 0.12;
    v.x *= sw;
    v.z *= sw;
    for (const [n, d] of planes) {
      const over = (upright ? new THREE.Vector3(v.x, 0, v.z) : v).dot(n) - d;
      if (over > 0) v.addScaledVector(n, -over);
    }
    p.setXYZ(i, v.x, lift(v.y), v.z);
  }
  return g;
}

/** finish(), with the normals kept smooth across corners (the chiselled faces are flat anyway). */
function finishSmooth(g: THREE.BufferGeometry, tint: (y: number, i: number) => THREE.Color, kind: number) {
  g.computeVertexNormals();
  const flat = g.toNonIndexed();
  const n = flat.attributes.position!.count;
  const col = new Float32Array(n * 3);
  const cue = new Float32Array(n * 4);
  const pos = flat.attributes.position!;
  for (let i = 0; i < n; i++) {
    const c = tint(pos.getY(i), Math.floor(i / 3));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    cue[i * 4 + 3] = kind;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  flat.setAttribute('cue', new THREE.BufferAttribute(cue, 4));
  flat.computeBoundingSphere();
  g.dispose();
  return flat;
}

/** Moves each distinct corner of a geometry by noise from its place (corners shared by faces move together). */
function jitter(g: THREE.BufferGeometry, seed: number, by: (x: number, y: number, z: number) => [number, number, number]) {
  const p = g.attributes.position!;
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let d = seen.get(key);
    if (!d) {
      const k = seen.size;
      d = by(p.getX(i), p.getY(i), p.getZ(i)).map((s, a) => (hash(k * 3 + a, seed) - 0.5) * s) as [number, number, number];
      seen.set(key, d);
    }
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
}

/** The shapes, each a few variants made once: a unit across (x and z, −0.5 to 0.5) and a unit up from 0. */
function makeShapes() {
  const V = 5;
  const rock = Array.from({ length: V }, (_, s) =>
    finishSmooth(
      chisel(new THREE.IcosahedronGeometry(0.5, 4), 7 + s, 6, 0.3, (y) => Math.max(0, y + 0.22) / 0.72),
      (y) => (y > 0.75 ? TINT.stone : TINT.dark.clone().lerp(TINT.stone, Math.min(1, y / 0.75))),
      3,
    ),
  );
  const pillar = Array.from({ length: V }, (_, s) => {
    const g = new THREE.CylinderGeometry(0.36, 0.5, 1, 14, 8);
    g.translate(0, 0, 0);
    return finishSmooth(
      chisel(g, 31 + s, 7, 0.4, (y) => y + 0.5, true),
      (y) => TINT.dark.clone().lerp(TINT.stone, Math.min(1, y)),
      3,
    );
  });
  const trunk = (() => {
    const g = new THREE.CylinderGeometry(0.32, 0.5, 1, 6, 1);
    g.translate(0, 0.5, 0);
    return finish(g, () => TINT.bark, 2);
  })();
  const crown = Array.from({ length: V }, (_, s) => {
    // three lobes of a crown, faceted, lit on top
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.IcosahedronGeometry(0.42, 1);
      jitter(g, 51 + s * 3 + k, () => [0.14, 0.12, 0.14]);
      const a = (k / 3) * Math.PI * 2 + hash(k, s) * 2;
      g.translate(Math.cos(a) * 0.2, 0.15 * k, Math.sin(a) * 0.2);
      parts.push(g.toNonIndexed());
    }
    const merged = mergeAll(parts);
    return finish(merged, (y) => (y > 0.2 ? TINT.leafLit : TINT.leaf), 2);
  });
  const rubble = Array.from({ length: V }, (_, s) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 9; k++) {
      const r = 0.08 + hash(k, s + 90) * 0.14;
      const g = new THREE.IcosahedronGeometry(r, 0);
      jitter(g, 71 + s * 9 + k, () => [r * 0.5, r * 0.4, r * 0.5]);
      const a = hash(k, s + 3) * Math.PI * 2;
      const d = Math.sqrt(hash(k, s + 5)) * 0.42;
      g.translate(Math.cos(a) * d, r * 0.5, Math.sin(a) * d);
      parts.push(g.toNonIndexed());
    }
    return finish(mergeAll(parts), (_, f) => (hash(f, s) < 0.4 ? TINT.dark : TINT.stone), 3);
  });
  const length = (() => {
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 1, 1);
    g.translate(0, 0.5, 0);
    jitter(g, 91, () => [0.04, 0.08, 0.08]);
    return finish(g, () => TINT.stone, 3);
  })();
  const log = (() => {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1);
    g.rotateZ(Math.PI / 2);
    g.translate(0, 0.5, 0);
    return finish(g, () => TINT.bark, 2);
  })();
  const block = (() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    return finish(g, () => TINT.stone, 3);
  })();
  return { rock, pillar, trunk, crown, rubble, length, log, block };
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const total = parts.reduce((n, g) => n + g.attributes.position!.count, 0);
  const pos = new Float32Array(total * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position!.array as Float32Array, o);
    o += g.attributes.position!.count * 3;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return out;
}

/** A thing's part drawn from its material's batch: the batch, its instance there, and where it stands in the thing. */
type Part = { batch: THREE.BatchedMesh; id: number; local: THREE.Matrix4 };
type Piece = { obj: THREE.Group; key: string; lean: THREE.Group; parts: Part[] };

/**
 * The models' parts drawn in batches (three's BatchedMesh): every part of every tree and building that shares a
 * material is one draw, each culled by its own bounds, in the view and again in the sun's shadow. A village stood a
 * thousand meshes, each a draw of its own in both (1,100 to 1,450 draws a frame, 12 ms of the page's thread on them);
 * a forest 340. A part is a geometry kept once in its material's batch, and an instance of it placed by a matrix.
 */
class Batches {
  readonly group = new THREE.Group();
  private readonly by = new Map<
    THREE.Material,
    { mesh: THREE.BatchedMesh; geos: Map<THREE.BufferGeometry, number>; verts: number; idx: number }
  >();

  /** A place in `material`'s batch for a part of `geometry`; null if the batch can't hold it (its attributes are
   *  not the batch's: the part is then drawn as a mesh of its own). */
  add(geometry: THREE.BufferGeometry, material: THREE.Material): { batch: THREE.BatchedMesh; id: number } | null {
    const v = geometry.getAttribute('position').count;
    const i = geometry.index?.count ?? 0;
    let b = this.by.get(material);
    try {
      if (!b) {
        const mesh = new THREE.BatchedMesh(64, v * 4, Math.max(1, i * 4), material);
        mesh.castShadow = mesh.receiveShadow = true;
        // (each part is culled by its own bounds, perObjectFrustumCulled; the batch as a whole never, and nothing
        // in it is see-through, so its parts need no sorting)
        mesh.frustumCulled = false;
        mesh.sortObjects = false;
        this.group.add(mesh);
        b = { mesh, geos: new Map(), verts: 0, idx: 0 };
        this.by.set(material, b);
      }
      let geo = b.geos.get(geometry);
      if (geo === undefined) {
        if (b.mesh.unusedVertexCount < v || b.mesh.unusedIndexCount < i)
          b.mesh.setGeometrySize((b.verts + v) * 2, Math.max(1, (b.idx + i) * 2));
        geo = b.mesh.addGeometry(geometry);
        b.geos.set(geometry, geo);
        b.verts += v;
        b.idx += i;
      }
      if (b.mesh.instanceCount >= b.mesh.maxInstanceCount) b.mesh.setInstanceCount(b.mesh.maxInstanceCount * 2);
      return { batch: b.mesh, id: b.mesh.addInstance(geo) };
    } catch {
      return null;
    }
  }

  dispose() {
    for (const b of this.by.values()) b.mesh.dispose();
    this.by.clear();
    this.group.clear();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const PLACED = new THREE.Matrix4();
const WHOLE = new THREE.Matrix4();

export class Things3d {
  readonly group = new THREE.Group();
  private readonly shapes = makeShapes();
  /** Each thing's piece, by its id. */
  readonly pieces = new Map<number, Piece>();
  private charred: THREE.Material | null = null;
  private rev = -1;
  private moving = false;
  /** The trees' and the buildings' parts, drawn in batches. */
  private readonly batches = new Batches();

  constructor(
    private readonly material: THREE.Material,
    private readonly nature: NaturePack | null = null,
    private readonly village: VillagePack | null = null,
  ) {
    this.group.name = 'things';
    this.group.add(this.batches.group);
  }

  /** Brings the pieces up to the ground's things (call each frame; it does nothing while nothing changed). */
  sync(g: RtGround) {
    if (g.thingRev === this.rev && !this.moving) return;
    this.rev = g.thingRev;
    this.moving = false;
    const seen = new Set<number>();
    for (const list of [g.things, g.dress])
      for (const t of list) {
        seen.add(t.id);
        const key = `${t.kind}/${t.charred ? 1 : 0}/${t.w.toFixed(2)}/${t.h.toFixed(2)}`;
        let p = this.pieces.get(t.id);
        if (!p || p.key !== key) {
          if (p) this.drop(p);
          p = this.make(t, key, g);
          this.pieces.set(t.id, p);
          this.group.add(p.obj);
        }
        p.obj.position.set(t.x, t.base, t.y);
        const a = tip(t);
        if (a > 0) {
          this.moving = true;
          const dx = Math.cos(t.dir);
          const dz = Math.sin(t.dir);
          p.lean.quaternion.setFromAxisAngle(new THREE.Vector3(dz, 0, -dx).normalize(), a);
        } else p.lean.quaternion.identity();
        // (its parts in the batches stand where a mesh under `lean` would: the thing's place, its lean, the part's own)
        if (p.parts.length) {
          PLACED.compose(p.obj.position, p.lean.quaternion, ONE);
          for (const part of p.parts) part.batch.setMatrixAt(part.id, WHOLE.multiplyMatrices(PLACED, part.local));
        }
      }
    for (const [id, p] of this.pieces)
      if (!seen.has(id)) {
        this.drop(p);
        this.pieces.delete(id);
      }
  }

  /** Takes a piece out of the scene: its own meshes, and its parts out of the batches. */
  private drop(p: Piece) {
    this.group.remove(p.obj);
    for (const part of p.parts) part.batch.deleteInstance(part.id);
  }

  private make(t: RtThing, key: string, g: RtGround): Piece {
    const groundKind = g.kind;
    const s = this.shapes;
    const v = Math.floor(hash(t.id, 7) * 5);
    const mat = t.charred ? this.charMaterial() : this.material;
    const obj = new THREE.Group();
    const lean = new THREE.Group();
    obj.add(lean);
    const add = (geo: THREE.BufferGeometry, sx: number, sy: number, sz: number, y = 0, turn = 0) => {
      if (mat.userData.edges) markEdges(geo);
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz);
      m.position.y = y;
      m.rotation.y = turn;
      m.castShadow = m.receiveShadow = true;
      lean.add(m);
      return m;
    };
    const parts: Part[] = [];
    /** A model's part, scaled, turned and raised in the thing: from its material's batch, or a mesh of its own. */
    const place = (geo: THREE.BufferGeometry, material: THREE.Material, sx: number, sy: number, sz: number, y: number, yaw: number) => {
      const at = this.batches.add(geo, material);
      if (at) {
        const local = new THREE.Matrix4().compose(
          new THREE.Vector3(0, y, 0),
          new THREE.Quaternion().setFromAxisAngle(UP, yaw),
          new THREE.Vector3(sx, sy, sz),
        );
        parts.push({ ...at, local });
        return;
      }
      const m = new THREE.Mesh(geo, material);
      m.scale.set(sx, sy, sz);
      m.position.y = y;
      m.rotation.y = yaw;
      m.castShadow = m.receiveShadow = true;
      lean.add(m);
    };
    const addVillage = (proto: VillageProto, sx: number, sy: number, sz: number, yaw: number) => {
      for (const part of proto.parts)
        place(part.geometry, t.charred ? part.charMaterial : part.material, sx, sy, sz, 0, yaw);
    };
    const turn = hash(t.id, 3) * Math.PI * 2;
    // Sculpted Chinese village architecture & street props (village.ts): exact collision-footprint scaling
    if (this.village) {
      const vPack = this.village;
      if (t.kind === 'house' && vPack.houses.length) {
        // Tall 2-story buildings (h >= 6.4m) always render as the 2-Story Balcony Inn (V_house_2);
        // 1-story buildings mix organically across porch shops, hipped dwellings, awning tea-houses & stepped halls.
        const oneStory = [0, 2, 3, 4].filter((i) => i < vPack.houses.length);
        let idx =
          t.h >= 6.4 && vPack.houses.length > 1
            ? 1
            : oneStory.length
              ? oneStory[Math.floor(hash(t.id, 17) * oneStory.length)]!
              : Math.floor(hash(t.id, 17) * vPack.houses.length);
        if (Math.hypot(t.x + 16.8, t.y + 15.4) < 2.6 && vPack.houses.length > 3) idx = 3; // Street NW Awning Tea-House
        else if (Math.hypot(t.x - 17.0, t.y + 15.6) < 2.6 && vPack.houses.length > 4) idx = 4; // Street NE Stepped Artisan Hall
        const proto = vPack.houses[idx]!;
        addVillage(proto, t.w / 7.0, t.h / 5.0, t.d / 5.5, -t.ang);
        return { obj, key, lean, parts };
      }
      if (t.kind === 'wall' && vPack.walls.length) {
        // Visual overlap (+0.38m) embeds wall ends seamlessly into neighboring houses & 90-deg stone corner piers!
        const gate = vPack.walls.length > 1 && isVillageGateWall(t, g);
        if (gate) {
          addVillage(vPack.walls[1]!, (t.w + 0.38) / 9.0, t.h / 2.4, t.d / 0.7, -t.ang);
        } else if (t.w <= 4.8 && vPack.wallShort) {
          addVillage(vPack.wallShort, (t.w + 0.38) / 3.0, t.h / 2.4, t.d / 0.7, -t.ang);
        } else {
          addVillage(vPack.walls[0]!, (t.w + 0.38) / 9.0, t.h / 2.4, t.d / 0.7, -t.ang);
        }
        return { obj, key, lean, parts };
      }
      if (t.kind === 'well' && vPack.well) {
        addVillage(vPack.well, t.w / 2.0, t.h / 1.0, t.d / 2.0, turn);
        return { obj, key, lean, parts };
      }
      if (t.kind === 'cart' && vPack.cart) {
        addVillage(vPack.cart, t.w / 3.0, t.h / 1.5, t.d / 1.8, -t.ang);
        return { obj, key, lean, parts };
      }
      if (t.kind === 'tower' && vPack.tower) {
        addVillage(vPack.tower, t.w / 4.0, t.h / 16.0, t.d / 4.0, -t.ang);
        return { obj, key, lean, parts };
      }
      if (t.kind === 'hall' && vPack.hall) {
        addVillage(vPack.hall, t.w / 26.0, t.h / 14.0, t.d / 18.0, -t.ang);
        return { obj, key, lean, parts };
      }
      if (t.kind === 'pagoda' && vPack.pagoda) {
        addVillage(vPack.pagoda, t.w / 7.0, t.h / 26.0, t.d / 7.0, -t.ang);
        return { obj, key, lean, parts };
      }
    }
    switch (shapeOf(t)) {
      case 'rock':
        add(s.rock[v]!, t.w, t.h, t.d, 0, turn);
        break;
      case 'pillar':
        add(s.pillar[v]!, t.w, t.h, t.d, 0, turn);
        break;
      case 'tree': {
        // Biome-authentic sculpted xianxia trees with lacy alpha-cutout gouache leaf cards (make-xianxia-trees.py):
        // - ancient trees: monumental fluted-root forest giants (X_ancient_*)
        // - canyon / pass / highlands: wind-bent Huangshan cliffside pines (X_pine_*)
        // - field: wide sunlit gnarled xianxia broad-canopy trees (X_field_*)
        // - forest: ancient giants + lush gnarled broad-canopy trees
        // - village: gnarled courtyard blossom trees + broad courtyard shade trees
        const dry = groundKind === 'canyon' || groundKind === 'pass' || groundKind === 'highlands';
        let protos: NatureTreeProto[] = [];
        if (!t.charred && this.nature) {
          const n = this.nature;
          const roll = hash(t.id, 29);
          if (t.kind === 'ancient' && n.ancientTrees.length) {
            protos = n.ancientTrees;
          } else if (dry && n.xianxiaPines.length) {
            protos = roll < 0.78 || !n.fieldTrees.length ? n.xianxiaPines : n.fieldTrees;
          } else if (groundKind === 'village' && (n.blossomTrees.length || n.fieldTrees.length)) {
            protos = roll < 0.44 && n.blossomTrees.length ? n.blossomTrees : n.fieldTrees.length ? n.fieldTrees : n.blossomTrees;
          } else if (groundKind === 'forest' && (n.ancientTrees.length || n.fieldTrees.length)) {
            protos = t.h >= 9.5 && roll < 0.55 && n.ancientTrees.length ? n.ancientTrees : n.fieldTrees.length ? n.fieldTrees : n.ancientTrees;
          } else if (n.fieldTrees.length) {
            protos = roll < 0.85 || !n.xianxiaPines.length ? n.fieldTrees : n.xianxiaPines;
          } else {
            protos = dry && n.twisted.length ? n.twisted : [...n.twisted, ...n.pines];
          }
        }
        if (protos.length) {
          const proto = protos[Math.floor(hash(t.id, 13) * protos.length)]!;
          const sy = (t.h * (dry ? 0.72 : 0.68)) / proto.height;
          const sx = sy * (0.84 + hash(t.id, 19) * 0.22);
          for (const part of proto.parts)
            place(part.geometry, part.material, sx, sy, sx, -proto.minY * sy - 0.1, turn);
          break;
        }
        const crown = Math.max(t.w * 2, t.crown || t.h * 0.4);
        add(s.trunk, t.w, t.h * 0.75, t.d, 0, turn);
        if (!t.charred) add(s.crown[v]!, crown, crown * 0.9, crown, t.h * 0.75 - crown * 0.3, turn);
        break;
      }
      case 'rubble': {
        const r = Math.max(t.w, t.d);
        add(s.rubble[v]!, r, Math.max(0.6, r * 0.5), r, 0, turn);
        break;
      }
      case 'length': {
        const wood = t.was === 'tree' || t.was === 'ancient';
        // (lying along its angle: its length the thing's w, as the rules make it)
        add(wood && !t.charred ? s.log : s.length, t.w, t.h, t.d, 0, -t.ang);
        break;
      }
      default:
        add(s.block, t.w, t.h, t.d, 0, -t.ang);
    }
    return { obj, key, lean, parts };
  }

  private charMaterial(): THREE.Material {
    if (!this.charred) {
      const m = (this.material as THREE.MeshLambertMaterial).clone();
      m.color = TINT.char.clone().multiplyScalar(3);
      this.charred = m;
    }
    return this.charred;
  }

  dispose() {
    this.batches.dispose();
    const s = this.shapes;
    for (const g of [...s.rock, ...s.pillar, s.trunk, ...s.crown, ...s.rubble, s.length, s.log, s.block]) g.dispose();
    this.charred?.dispose();
  }
}
