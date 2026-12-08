// R5.8, the wardrobe (Jan: "getting the two base bodies and setting up a clothes and hair pipeline"). A figure is a
// body and the pieces it wears. Jan's base bodies and every piece made for them share one skeleton (VRoid's J_Bip_*
// names: tools/fig3d-vrm.py, VRM 1.0 since 2026-12-06), so a piece is worn by binding its mesh to the wearer's bones
// of the same names. The bones a piece brings that the body lacks (a skirt's or a sleeve's own J_Sec_* chains, the
// hair's) come with it, hung under the nearest bone the body has, and so do its spring bones and their colliders
// (carrySprings). Pieces are data: a piece is a model file and the fragments of its materials' names
// (`..._CLOTH`, `..._HAIR`), so a new robe is an entry here and a file in public/fig3d/, not code. Each file is
// fetched and its pictures decoded once a page, and every figure shares its meshes and materials (a figure keeps
// only its own bones). Jan's VRoid models (the cultivator, the first male and female) were retired with VRM 0.
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMSpringBoneManager } from '@pixiv/three-vrm';
import {
  type Bone,
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  type Material,
  Matrix4,
  type Mesh,
  type Object3D,
  Skeleton,
  type SkinnedMesh,
  type Texture,
  Vector3,
} from 'three';
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { rampable } from './look.ts';

/** A piece of clothing or hair: the model it is cut from, and its materials by fragments of their names. */
export interface Piece {
  id: string;
  file: string;
  /** Where it is worn: one piece a slot. */
  slot: 'over' | 'top' | 'bottom' | 'shoes' | 'hair';
  mats: readonly string[];
  /** The bodies it is fitted to (every one, if none is named). */
  bodies?: readonly BodyName[];
  /**
   * Tight (a bodysuit, leggings): the wearer's skin under it is left out (hideUnder), as games do under tight
   * clothes, since a coarse garment's flat faces always cut through somewhere round (her seat).
   */
  hides?: boolean;
  /**
   * Of a piece that `hides`, its materials (by fragments of their names) whose cloth hides no skin: cloth that stands
   * clear of her, where hiding would open a hole (the sleeve dress's stand collar: its top edge lies under her jaw,
   * whose underside it would hide).
   */
  hidesNot?: readonly string[];
}

export type BodyName = 'male' | 'female';

/**
 * The pieces there are, each made on basebody-f (tools/blender/README.md): the gowns (the black-and-gold and pink
 * robes with their spring-bone skirts and sleeves, the red gown on her skin's weights alone, the bodysuit coat tight
 * with its coat on chains, the sleeve dress with its bells and train on chains, the tattered coat with its tails and
 * sleeves on chains, which hide no skin: they swing off it), basebody-m's trousers and long robe, and Tripo's three
 * hairstyles (their long hair turned by hair.ts, not springs).
 */
export const PIECES: readonly Piece[] = [
  { id: 'black-gold-robe', file: 'black-gold-robe.vrm', slot: 'over', mats: ['BlackGoldRobe_'], bodies: ['female'] },
  { id: 'pink-robe', file: 'pink-robe.vrm', slot: 'over', mats: ['PinkRobe_'], bodies: ['female'] },
  { id: 'red-gown', file: 'red-gown.vrm', slot: 'over', mats: ['RedGown_'], bodies: ['female'] },
  { id: 'bodysuit-coat', file: 'bodysuit-coat.vrm', slot: 'over', mats: ['BodysuitCoat_'], bodies: ['female'], hides: true },
  {
    id: 'sleeve-dress',
    file: 'sleeve-dress.vrm',
    slot: 'over',
    mats: ['SleeveDress_'],
    bodies: ['female'],
    hides: true,
    hidesNot: ['_Collar_'],
  },
  {
    id: 'tattered-coat',
    file: 'tattered-coat.vrm',
    slot: 'over',
    mats: ['TatteredCoat_'],
    bodies: ['female'],
    hides: true,
    hidesNot: ['_Sleeve_', '_Tails_'],
  },
  // basebody-m's (#53 and #52, 2026-12-08): loose white trousers on his legs' own weights, and a black long robe over
  // them, its panels on chains; the robe's sleeves, stand collar, cuffs, panels and lining stand clear of him and hide
  // no skin, the trousers hide what their waistband and cuffs lie on
  { id: 'trousers', file: 'trousers.vrm', slot: 'bottom', mats: ['Trousers_'], bodies: ['male'], hides: true },
  {
    id: 'long-robe',
    file: 'long-robe.vrm',
    slot: 'over',
    mats: ['LongRobe_'],
    bodies: ['male'],
    hides: true,
    hidesNot: ['_Sleeve_', '_Collar_', '_Cuff_', '_PanelOneSided_', '_LiningOneSided_'],
  },
  // basebody-m's open robe (#16, 2026-12-08), worn over the trousers: a white outer robe open down the front over a
  // white cross-collar top, a black skirt and a white middle panel on chains, a black sash; its sleeves, stand collar
  // and panels stand clear of him and hide no skin
  {
    id: 'open-robe',
    file: 'open-robe.vrm',
    slot: 'over',
    mats: ['OpenRobe_'],
    bodies: ['male'],
    hides: true,
    hidesNot: ['_Sleeve_', 'Collar_', 'Panel_'],
  },
  // basebody-m's sheer hanfu (#44, 2026-12-08), worn over the trousers: a black hanfu with grey cross collars and a
  // black sash, its wide sleeves' bags past the wrists on chains, its skirt (dark grey, paler to the hem: the sheer
  // layer drawn opaque), front panel, ribbon and silver pendants on one set of chains; what hangs hides no skin
  {
    id: 'sheer-hanfu',
    file: 'sheer-hanfu.vrm',
    slot: 'over',
    mats: ['SheerHanfu_'],
    bodies: ['male'],
    hides: true,
    hidesNot: ['_Sleeve_', '_Collar_', 'Panel_'],
  },
  { id: 'hair1', file: 'hair1-f.vrm', slot: 'hair', mats: ['Hair1_'], bodies: ['female'] },
  { id: 'hair2', file: 'hair2-f.vrm', slot: 'hair', mats: ['Hair2_'], bodies: ['female'] },
  { id: 'hair3', file: 'hair3-f.vrm', slot: 'hair', mats: ['Hair3_'], bodies: ['female'] },
];

export const pieceById = (id: string) => PIECES.find((p) => p.id === id) ?? null;

/**
 * A body: its file, and what it comes in by slot (by fragments of its materials' names), each taken off when a piece
 * is worn in its slot. Jan's two bases (Tripo, 2026-12-05: tools/blender/README.md) come in nothing.
 */
export interface Body {
  file: string;
  own: Partial<Record<Piece['slot'], readonly string[]>>;
}

export const BODIES: Record<BodyName, Body> = {
  male: { file: 'basebody-m.vrm', own: {} },
  female: { file: 'basebody-f.vrm', own: {} },
};

/** What a body takes off to wear `wear`: its own pieces in the slots worn. */
export function offFor(body: Body, wear: readonly string[]): string[] {
  const off: string[] = [];
  for (const id of wear) {
    const slot = pieceById(id)?.slot;
    if (slot) off.push(...(body.own[slot] ?? []));
  }
  return off;
}

type Ramps = ReturnType<typeof rampable>;

/**
 * Models by file, read once and shared: `parse(file)` gives a figure its own copy (its own bones) whose meshes and
 * materials are the first copy's. `prepare` is run on each copy's materials before they are shared (the wash).
 */
export class Models {
  private bytes = new Map<string, Promise<ArrayBuffer>>();
  private textures = new Map<string, Map<number, Promise<Texture>>>();
  private meshes = new Map<string, Mesh>();
  /** Pieces fitted to bodies (fit()), by piece, body and mesh. */
  readonly fits = new Map<string, BufferGeometry>();
  /** The robe and hair materials of every file read so far, for the ramps (look.ts). */
  readonly ramps: Ramps = { robe: [], hair: [] };

  constructor(
    private readonly base: string,
    private readonly prepare: (vrm: VRM) => void,
  ) {}

  /** Starts fetching every file named, so a later parse finds its bytes in (the fight's O, H and J switches). */
  prefetch(files: readonly string[]) {
    for (const f of files) void this.fetch(f).catch(() => undefined);
  }

  private fetch(file: string): Promise<ArrayBuffer> {
    let p = this.bytes.get(file);
    if (!p) {
      p = fetch(`${this.base}${file}`).then((r) => {
        if (!r.ok) {
          this.bytes.delete(file);
          throw new Error(`fig3d: ${file} ${r.status}`);
        }
        return r.arrayBuffer();
      });
      this.bytes.set(file, p);
    }
    return p;
  }

  /** A copy of the model in `file`, its meshes shared with every other copy of it. */
  async parse(file: string): Promise<VRM> {
    const bytes = await this.fetch(file);
    const first = !this.textures.has(file);
    if (first) this.textures.set(file, new Map());
    const loader = new GLTFLoader();
    loader.register(shareTextures(this.textures.get(file)!, first));
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(bytes, this.base);
    const vrm = gltf.userData.vrm as VRM;
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    this.prepare(vrm);
    vrm.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const key = `${file}|${mesh.name}|${mat?.name ?? ''}|${mesh.geometry.attributes.position?.count ?? 0}`;
      const was = this.meshes.get(key);
      if (was) {
        mesh.geometry.dispose();
        mesh.geometry = was.geometry;
        mesh.material = was.material;
        return;
      }
      this.meshes.set(key, mesh);
      const r = rampable(mesh);
      this.ramps.robe.push(...r.robe);
      this.ramps.hair.push(...r.hair);
    });
    return vrm;
  }
}

/** A GLTFLoader plugin that decodes a file's pictures once: the first copy fills `cache`, the rest take from it. */
function shareTextures(cache: Map<number, Promise<Texture>>, first: boolean) {
  return (parser: GLTFParser) => ({
    name: 'FIG3D_shared_textures',
    loadTexture(index: number) {
      if (!first) return cache.get(index) ?? null;
      const p = parser.loadTexture(index) as Promise<Texture>;
      cache.set(index, p);
      return p;
    },
  });
}

/** Sets a figure's build: every mesh with shape keys of these names (its own: meshes share their geometry, not this). */
export function shapeKeys(vrm: VRM, build: Readonly<Record<string, number>>) {
  vrm.scene.traverse((o) => {
    const mesh = o as Mesh;
    const dict = mesh.morphTargetDictionary;
    if (!mesh.isMesh || !dict || !mesh.morphTargetInfluences) return;
    for (const [name, v] of Object.entries(build)) {
      const k = dict[name];
      if (k !== undefined) mesh.morphTargetInfluences[k] = v;
    }
  });
}

const matsOf = (m: Mesh): Material[] => (Array.isArray(m.material) ? m.material : [m.material]);

/**
 * Puts `piece`, cut from `donor` (a copy of its file, given up to this), on `body`: each of its meshes bound to the
 * body's bones by name, the bones it brings that the body lacks hung under the nearest the body has. Returns how
 * meshes it moved (none: the donor has none of its materials).
 */
export function wear(body: VRM, donor: VRM, piece: Piece): Mesh[] {
  // (a piece's inverse binds are in its own file's frame: a VRM 0 faces -Z and a VRM 1.0 +Z, so one worn on the other
  // would be bound turned round, silently)
  if (body.meta.metaVersion !== donor.meta.metaVersion) {
    console.warn(`wardrobe: ${piece.id} is VRM ${donor.meta.metaVersion}, its body VRM ${body.meta.metaVersion}`);
    return [];
  }
  const bones = bonesOf(body);
  const graft = (b: Object3D): Object3D => {
    const have = bones.get(b.name);
    if (have) return have;
    const parent = b.parent && b.parent !== donor.scene ? graft(b.parent) : body.scene;
    parent.add(b);
    bones.set(b.name, b);
    return b;
  };
  const taken: SkinnedMesh[] = [];
  donor.scene.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isMesh || !matsOf(mesh).some((m) => piece.mats.some((f) => m.name.includes(f)))) return;
    taken.push(mesh);
  });
  for (const mesh of taken) {
    if (mesh.isSkinnedMesh) {
      const skel = new Skeleton(mesh.skeleton.bones.map((b) => graft(b) as Bone), mesh.skeleton.boneInverses);
      body.scene.add(mesh);
      mesh.bind(skel, mesh.bindMatrix);
    } else {
      // (a piece that is not skinned, rare in VRoid's: hung where it hung, under the bone of the same name)
      (mesh.parent && mesh.parent !== donor.scene ? graft(mesh.parent) : body.scene).add(mesh);
    }
    mesh.visible = true;
  }
  return taken;
}

function bonesOf(vrm: VRM): Map<string, Object3D> {
  const bones = new Map<string, Object3D>();
  vrm.scene.traverse((o) => {
    if (o.name && !bones.has(o.name)) bones.set(o.name, o);
  });
  return bones;
}

/**
 * A piece's spring bones carried onto the body that wears it (after wear()): its chains came with its bones, and its
 * colliders, which sit on the piece's own copies of the body's bones, are moved onto the body's of the same names.
 * Returns the piece's spring bones to step with the body's (layer.ts), or null if it has none.
 */
export function carrySprings(body: VRM, donor: VRM): VRMSpringBoneManager | null {
  const m = donor.springBoneManager;
  if (!m || m.joints.size === 0) return null;
  const bones = bonesOf(body);
  for (const c of m.colliders) {
    const to = c.parent ? bones.get(c.parent.name) : undefined;
    if (to && c.parent !== to) to.add(c);
  }
  const worn = (o: Object3D) => {
    for (let p: Object3D | null = o; p; p = p.parent) if (p === body.scene) return true;
    return false;
  };
  // (taken out and put back: the manager works out the bones above its chains again, now the body's)
  const joints = [...m.joints];
  for (const j of joints) m.deleteJoint(j);
  for (const j of joints) {
    if (!worn(j.bone)) continue;
    if (j.center) j.center = bones.get(j.center.name) ?? j.center;
    m.addJoint(j);
  }
  return m.joints.size ? m : null;
}

/**
 * The fit (R5.8): a garment cut for one body worn on another, and on that body's builds. Each of its vertices finds
 * the nearest point of the skin under it (at rest, both on the wearer's bones); one inside the skin, or nearer it
 * than `margin`, is pushed out to `margin` over it, as cloth lies on what it covers, and one within `hold` takes the
 * skin's shape keys from there, fading to none at `loose` (a wide sleeve or a skirt's hem hangs free of the muscle
 * under it). Worked out once a piece and body and kept (Models.fits): every figure in it shares the result.
 */
export const FIT = { margin: 0.006, reach: 0.05, hold: 0.035, loose: 0.11, cell: 0.03 };

const v3 = new Vector3();
const m4 = new Matrix4();

/** A skinned mesh's vertices as its skeleton stands now (at load: at rest), in `root`'s own space. */
function restOf(mesh: SkinnedMesh, root: Object3D): Float32Array {
  const pos = mesh.geometry.attributes.position!;
  const out = new Float32Array(pos.count * 3);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  if (!mesh.isSkinnedMesh) {
    m4.multiplyMatrices(toRoot, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) v3.fromBufferAttribute(pos, i).applyMatrix4(m4).toArray(out, i * 3);
    return out;
  }
  const mats = mesh.skeleton.bones.map((b, i) =>
    new Matrix4()
      .multiplyMatrices(toRoot, b.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[i]!)
      .multiply(mesh.bindMatrix),
  );
  const si = mesh.geometry.attributes.skinIndex!;
  const sw = mesh.geometry.attributes.skinWeight!;
  const p = new Vector3();
  const acc = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    acc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (w > 0) acc.addScaledVector(v3.copy(p).applyMatrix4(mats[si.getComponent(i, k)]!), w);
    }
    acc.toArray(out, i * 3);
  }
  return out;
}

/** Fits the meshes `worn` (just put on with wear()) to `body`'s skin and builds; `key` names the piece on that body. */
export function fit(body: VRM, worn: readonly Mesh[], key: string, fits: Map<string, BufferGeometry>) {
  let found: SkinnedMesh | null = null;
  body.scene.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!found && m.isSkinnedMesh && !worn.includes(m) && matsOf(m).some((x) => x.name.includes('Body_00_SKIN')))
      found = m;
  });
  if (!found) return;
  const skin: SkinnedMesh = found;
  body.scene.updateMatrixWorld(true);
  let rest: Float32Array | null = null;
  let grid: Map<string, number[]> | null = null;
  const deltas = skin.geometry.morphAttributes.position ?? [];
  const nrm = skin.geometry.attributes.normal!;
  for (const mesh of worn) {
    const mk = `${key}|${mesh.name}|${matsOf(mesh)[0]?.name ?? ''}`;
    const have = fits.get(mk);
    if (have) {
      mesh.geometry = have;
      mesh.updateMorphTargets();
      continue;
    }
    if (!rest || !grid) {
      rest = restOf(skin, body.scene);
      grid = new Map();
      for (let j = 0; j < rest.length / 3; j++) {
        const c = `${Math.floor(rest[j * 3]! / FIT.cell)},${Math.floor(rest[j * 3 + 1]! / FIT.cell)},${Math.floor(rest[j * 3 + 2]! / FIT.cell)}`;
        const list = grid.get(c);
        if (list) list.push(j);
        else grid.set(c, [j]);
      }
    }
    const R = rest;
    const G = grid;
    const at = restOf(mesh as SkinnedMesh, body.scene);
    const n = at.length / 3;
    const geo = mesh.geometry.clone();
    const pos = geo.attributes.position!;
    const morph = deltas.map(() => new Float32Array(n * 3));
    for (let i = 0; i < n; i++) {
      const x = at[i * 3]!;
      const y = at[i * 3 + 1]!;
      const z = at[i * 3 + 2]!;
      let best = -1;
      let bestD = Infinity;
      const cx = Math.floor(x / FIT.cell);
      const cy = Math.floor(y / FIT.cell);
      const cz = Math.floor(z / FIT.cell);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++)
            for (const j of G.get(`${cx + a},${cy + b},${cz + c}`) ?? []) {
              const d = (R[j * 3]! - x) ** 2 + (R[j * 3 + 1]! - y) ** 2 + (R[j * 3 + 2]! - z) ** 2;
              if (d < bestD) {
                bestD = d;
                best = j;
              }
            }
      if (best < 0) continue;
      const dist = Math.sqrt(bestD);
      if (dist > FIT.loose) continue;
      // (the skin's normal: VRoid's bones rest unturned, so the body's own normals are its rest normals)
      const nx = nrm.getX(best);
      const ny = nrm.getY(best);
      const nz = nrm.getZ(best);
      if (dist < FIT.reach) {
        const s = (x - R[best * 3]!) * nx + (y - R[best * 3 + 1]!) * ny + (z - R[best * 3 + 2]!) * nz;
        if (s < FIT.margin) {
          const k = FIT.margin - s;
          pos.setXYZ(i, pos.getX(i) + nx * k, pos.getY(i) + ny * k, pos.getZ(i) + nz * k);
        }
      }
      const f = dist <= FIT.hold ? 1 : 1 - (dist - FIT.hold) / (FIT.loose - FIT.hold);
      deltas.forEach((d, t) => {
        morph[t]![i * 3] = d.getX(best) * f;
        morph[t]![i * 3 + 1] = d.getY(best) * f;
        morph[t]![i * 3 + 2] = d.getZ(best) * f;
      });
    }
    pos.needsUpdate = true;
    if (deltas.length) {
      geo.morphAttributes.position = morph.map((a) => new Float32BufferAttribute(a, 3));
      geo.morphTargetsRelative = true;
    }
    fits.set(mk, geo);
    mesh.geometry = geo;
    // (the garment's shape keys by the skin's names, so a build sets both)
    mesh.morphTargetDictionary = { ...skin.morphTargetDictionary };
    mesh.morphTargetInfluences = deltas.map(() => 0);
  }
}

/**
 * Hiding skin under tight pieces: a skin vertex is under the cloth when some point of the cloth's surface lies within
 * `cover` of it, over it along its normal (no more than `side` off that line: a cuff over the back of a hand doesn't
 * cover the palm, nor leggings round an ankle the sole), and not more than `behind` inward (a coarse cloth's flat face
 * cutting 2.4 cm under the crease behind a knee still covers it; the cloth on the far side of a limb, thicker than
 * that, doesn't). The cloth is sampled
 * every `step` over its triangles, not just at its corners: Tripo's are up to 10 cm apart.
 */
export const HIDE = { cover: 0.025, behind: 0.025, side: 0.012, step: 0.0125, cell: 0.025 };

/** Points over a cloth's surface (positions at rest, its index or null): its corners and every HIDE.step between. */
export function clothSurface(pos: Float32Array, index: ArrayLike<number> | null): Float32Array {
  const out: number[] = Array.from(pos);
  const tris = index ? index.length : pos.length / 3;
  const at = (k: number, c: number) => pos[(index ? index[k]! : k) * 3 + c]!;
  for (let t = 0; t + 2 < tris; t += 3) {
    let long = 0;
    for (let e = 0; e < 3; e++) {
      const a = t + e;
      const b = t + ((e + 1) % 3);
      long = Math.max(long, Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2)));
    }
    const n = Math.ceil(long / HIDE.step);
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        if ((i === 0 && j === 0) || i === n || j === n) continue; // the corners, already in
        for (let c = 0; c < 3; c++) out.push(at(t, c) + ((at(t + 1, c) - at(t, c)) * i + (at(t + 2, c) - at(t, c)) * j) / n);
      }
  }
  return Float32Array.from(out);
}

/**
 * The triangles of a skin left showing under `cloth` (all positions at rest, in one space): `index` without every
 * triangle whose three corners are under it (HIDE). `index` null: the skin is drawn as a plain list of triangles.
 */
export function shownTriangles(
  index: ArrayLike<number> | null,
  count: number,
  skin: Float32Array,
  normals: Float32Array,
  cloth: readonly Float32Array[],
): Uint32Array {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const grid = new Map<string, number[]>();
  const pts: number[] = [];
  for (const c of cloth)
    for (let i = 0; i < c.length; i += 3) {
      const at = pts.length;
      pts.push(c[i]!, c[i + 1]!, c[i + 2]!);
      const k = key(Math.floor(c[i]! / HIDE.cell), Math.floor(c[i + 1]! / HIDE.cell), Math.floor(c[i + 2]! / HIDE.cell));
      const list = grid.get(k);
      if (list) list.push(at);
      else grid.set(k, [at]);
    }
  const under = new Uint8Array(skin.length / 3);
  const r2 = HIDE.cover * HIDE.cover;
  const s2 = HIDE.side * HIDE.side;
  for (let v = 0; v < under.length; v++) {
    const x = skin[v * 3]!;
    const y = skin[v * 3 + 1]!;
    const z = skin[v * 3 + 2]!;
    const cx = Math.floor(x / HIDE.cell);
    const cy = Math.floor(y / HIDE.cell);
    const cz = Math.floor(z / HIDE.cell);
    search: for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++)
          for (const j of grid.get(key(cx + a, cy + b, cz + c)) ?? []) {
            const dx = pts[j]! - x;
            const dy = pts[j + 1]! - y;
            const dz = pts[j + 2]! - z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > r2) continue;
            const h = dx * normals[v * 3]! + dy * normals[v * 3 + 1]! + dz * normals[v * 3 + 2]!;
            if (h < -HIDE.behind || d2 - h * h > s2) continue;
            under[v] = 1;
            break search;
          }
  }
  const tris = index ? index.length : count;
  const kept: number[] = [];
  for (let t = 0; t < tris; t += 3) {
    const a = index ? index[t]! : t;
    const b = index ? index[t + 1]! : t + 1;
    const c = index ? index[t + 2]! : t + 2;
    if (under[a] && under[b] && under[c]) continue;
    kept.push(a, b, c);
  }
  return Uint32Array.from(kept);
}

/**
 * The meshes of a piece just put on (wear()) that hide the skin under them: none unless it `hides`, then all but its
 * `hidesNot` materials'.
 */
export function hidersOf(piece: Piece, put: readonly Mesh[]): Mesh[] {
  if (!piece.hides) return [];
  return put.filter((m) => !matsOf(m).some((x) => piece.hidesNot?.some((f) => x.name.includes(f))));
}

/**
 * Leaves the skin under `hiders` (meshes of tight pieces, just put on with wear()) out of `own` (the body's own skinned
 * meshes, taken before it was dressed): each gets a geometry of its own that shares the skin's vertices and draws only
 * the triangles left showing. Worked out once a body and set of pieces (`key`) and kept in `cache`.
 */
export function hideUnder(
  body: VRM,
  own: readonly Mesh[],
  hiders: readonly Mesh[],
  key: string,
  cache: Map<string, BufferGeometry>,
) {
  if (!hiders.length) return;
  body.scene.updateMatrixWorld(true);
  let cloth: Float32Array[] | null = null;
  for (const mesh of own) {
    if (!(mesh as SkinnedMesh).isSkinnedMesh) continue;
    const ck = `hide|${key}|${mesh.name}|${matsOf(mesh)[0]?.name ?? ''}`;
    let geo = cache.get(ck);
    if (!geo) {
      cloth ??= hiders.map((h) => clothSurface(restOf(h as SkinnedMesh, body.scene), h.geometry.index?.array ?? null));
      const src = mesh.geometry;
      const nrm = src.attributes.normal;
      // (a skin drawn in several groups, by material, would need its groups cut too: none of Jan's bases is)
      if (!nrm || src.groups.length > 1) continue;
      const kept = shownTriangles(
        src.index?.array ?? null,
        src.attributes.position!.count,
        restOf(mesh as SkinnedMesh, body.scene),
        Float32Array.from(nrm.array as ArrayLike<number>),
        cloth,
      );
      geo = new BufferGeometry();
      for (const [name, a] of Object.entries(src.attributes)) geo.setAttribute(name, a);
      geo.morphAttributes = src.morphAttributes;
      geo.morphTargetsRelative = src.morphTargetsRelative;
      geo.setIndex(new BufferAttribute(kept, 1));
      cache.set(ck, geo);
    }
    mesh.geometry = geo;
  }
}
