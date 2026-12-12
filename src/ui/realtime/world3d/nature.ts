// Stylized nature assets (Quaternius CC0 Stylized Nature MegaKit, staged in public/nature/)
// and GPU-instanced layered ground dressing: flat embedded sandstone slabs, clustered pebble+grass
// micro-vignettes, cliff-base talus & scrub collars, and tree-root undergrowth.
// Every mesh runs through painterlyNatureMaterial (look.ts) so all props share the exact same
// warm-gold / cool-slate light ramp, cloud shadows, spell lights and wind sway as the terrain.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { RtGround } from '../../../core/realtime/ground.ts';
import { groundAt, inThing, waterAt } from '../../../core/realtime/ground.ts';
import { hashSeed, mulberry32 } from '../../../core/rng.ts';
import { painterlyNatureMaterial } from './look.ts';

export interface NatureMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface NatureTreeProto {
  parts: NatureMesh[];
  /** Native height before scaling (metres). */
  height: number;
  /** Native base y offset (so shifting by -minY plants the trunk on y = 0). */
  minY: number;
}

export interface NaturePack {
  pines: NatureTreeProto[];
  twisted: NatureTreeProto[];
  fieldTrees: NatureTreeProto[];
  ancientTrees: NatureTreeProto[];
  xianxiaPines: NatureTreeProto[];
  blossomTrees: NatureTreeProto[];
  pebbles: NatureMesh[];
  slabs: NatureMesh[];
  grassShort: NatureMesh[];
  grassTall: NatureMesh[];
  plants: NatureMesh[];
  bushes: NatureMesh[];
}

const PINE_FILES = ['Pine_1', 'Pine_2', 'Pine_3'] as const;
const TWISTED_FILES = ['TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3'] as const;
const X_FIELD_FILES = ['X_field_1', 'X_field_2', 'X_field_3'] as const;
const X_ANCIENT_FILES = ['X_ancient_1', 'X_ancient_2'] as const;
const X_PINE_FILES = ['X_pine_1', 'X_pine_2', 'X_pine_3'] as const;
const X_BLOSSOM_FILES = ['X_blossom_1'] as const;
const PEBBLE_FILES = ['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_1', 'Pebble_Square_2', 'Pebble_Square_3'] as const;
// Natural irregular flat stones (avoid square cobblestone grids in wild canyons)
const SLAB_FILES = ['RockPath_Round_Small_1', 'Pebble_Square_2', 'Pebble_Square_3'] as const;
const GRASS_SHORT_FILES = ['Grass_Common_Short', 'Grass_Wispy_Short'] as const;
const GRASS_TALL_FILES = ['Grass_Common_Tall', 'Grass_Wispy_Tall'] as const;
const PLANT_FILES = ['Fern_1', 'Plant_1', 'Plant_7'] as const;
const BUSH_FILES = ['Bush_Common'] as const;

let cachedPack: Promise<NaturePack | null> | null = null;

function isLeafMaterial(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('leaf') || n.includes('leaves') || n.includes('pine') || n.includes('foliage') || n.includes('bush') || n.includes('blossom');
}

type PropKind = 'tree' | 'pebble' | 'slab' | 'grass' | 'plant' | 'bush';

function wrapMaterial(src: THREE.Material, kind: PropKind, hasVertexColors = false): THREE.MeshLambertMaterial {
  const std = src as THREE.MeshStandardMaterial;
  const map = std.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }
  const n = src.name.toLowerCase();
  const leaf = kind === 'bush' || kind === 'plant' || (kind === 'tree' && isLeafMaterial(src.name));
  if (kind === 'pebble' || kind === 'slab') {
    return painterlyNatureMaterial({
      map,
      // Harmonize dark gray stone textures into warm ochre sandstone matching the canyon cliffs & floor
      color: 0xffffff,
      recolor: kind === 'slab' ? 0xb48454 : 0xc69664,
      rootAO: kind === 'slab' ? 0.08 : 0.12,
      snowable: true,
      side: THREE.FrontSide,
    });
  }
  if (kind === 'grass') {
    return painterlyNatureMaterial({
      map,
      // Warm dry golden-olive canyon grass so tufts sit naturally in ochre rock crevices & floor clusters
      color: 0xc8af6b,
      alphaTest: 0.34,
      foliage: true,
      sway: 0.055,
      rootAO: 0.44,
      snowable: true,
      side: THREE.DoubleSide,
    });
  }
  if (kind === 'plant') {
    return painterlyNatureMaterial({
      map,
      // Dusty ochre-olive canyon shrubs (low saturation, blends into warm sandstone)
      color: 0xa69a60,
      alphaTest: 0.38,
      foliage: true,
      sway: 0.032,
      rootAO: 0.42,
      snowable: true,
      side: THREE.DoubleSide,
    });
  }
  // Custom sculpted Blender xianxia trees with lacy alpha-cutout gouache leaf/pine sprig cards
  if (kind === 'tree' && n.startsWith('x_')) {
    if (leaf) {
      const isBlossom = n.includes('blossom');
      const isPine = n.includes('pine');
      const isAncient = n.includes('ancient');
      return painterlyNatureMaterial({
        map,
        color: isBlossom ? 0xf2cad4 : isPine ? 0x54663f : isAncient ? 0x5b6e37 : 0x6f7f3c,
        alphaTest: 0.34,
        foliage: true,
        vertexColors: hasVertexColors,
        neutralLeaf: true,
        blossom: isBlossom,
        sway: isPine ? 0.012 : 0.016,
        rootAO: 0.08,
        snowable: !isBlossom,
        side: THREE.DoubleSide,
      });
    }
    return painterlyNatureMaterial({
      map,
      color: 0x9c826d,
      vertexColors: hasVertexColors,
      rootAO: 0.44,
      snowable: false,
      side: THREE.FrontSide,
    });
  }
  if (leaf) {
    const isTwisted = n.includes('twisted');
    return painterlyNatureMaterial({
      map,
      // Sun-baked dusty golden-olive for twisted canyon trees & smoky muted spruce for pines
      color: kind === 'bush' ? 0x9b925a : isTwisted ? 0xffffff : 0x8e9670,
      ...(isTwisted ? { recolor: 0x6f6c3a } : {}),
      alphaTest: 0.42,
      foliage: true,
      sway: kind === 'bush' ? 0.024 : 0.014,
      rootAO: kind === 'bush' ? 0.44 : 0.14,
      snowable: true,
      side: THREE.DoubleSide,
    });
  }
  // Tree bark: rich dark umber trunk grounded with root AO
  return painterlyNatureMaterial({
    map,
    color: 0x9c826d,
    rootAO: 0.46,
    snowable: false,
    side: THREE.FrontSide,
  });
}

async function loadModel(
  loader: GLTFLoader,
  base: string,
  name: string,
  kind: PropKind,
): Promise<NatureTreeProto | null> {
  try {
    const gltf = await loader.loadAsync(`${base}${name}.gltf`);
    gltf.scene.updateMatrixWorld(true);
    const parts: NatureMesh[] = [];
    const box = new THREE.Box3();
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const geo = m.geometry.clone();
      geo.applyMatrix4(m.matrixWorld);
      geo.computeBoundingBox();
      if (geo.boundingBox) box.union(geo.boundingBox);
      const srcMat = Array.isArray(m.material) ? m.material[0]! : m.material;
      const hasVC = Boolean(geo.attributes.color);
      parts.push({ geometry: geo, material: wrapMaterial(srcMat, kind, hasVC) });
    });
    if (!parts.length || box.isEmpty()) return null;
    // Custom X_* xianxia trees anchor their root collar at y = 0 with buried root tips below y = 0 so slopes never float
    const customTree = name.startsWith('X_');
    const minY = customTree ? 0 : box.min.y;
    const height = Math.max(0.1, box.max.y - minY);
    return { parts, height, minY };
  } catch {
    return null;
  }
}

/** Loads and caches the stylized xianxia tree & nature assets once in the browser. */
export function loadNaturePack(): Promise<NaturePack | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  if (cachedPack) return cachedPack;
  const loader = new GLTFLoader();
  const base = `${import.meta.env.BASE_URL}nature/`;
  cachedPack = (async () => {
    const [pines, twisted, fieldTrees, ancientTrees, xianxiaPines, blossomTrees, pebbles, slabs, grassShort, grassTall, plants, bushes] =
      await Promise.all([
        Promise.all(PINE_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
        Promise.all(TWISTED_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
        Promise.all(X_FIELD_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
        Promise.all(X_ANCIENT_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
        Promise.all(X_PINE_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
        Promise.all(X_BLOSSOM_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
        Promise.all(PEBBLE_FILES.map((n) => loadModel(loader, base, n, 'pebble'))),
        Promise.all(SLAB_FILES.map((n) => loadModel(loader, base, n, 'slab'))),
        Promise.all(GRASS_SHORT_FILES.map((n) => loadModel(loader, base, n, 'grass'))),
        Promise.all(GRASS_TALL_FILES.map((n) => loadModel(loader, base, n, 'grass'))),
        Promise.all(PLANT_FILES.map((n) => loadModel(loader, base, n, 'plant'))),
        Promise.all(BUSH_FILES.map((n) => loadModel(loader, base, n, 'bush'))),
      ]);
    const clean = (list: (NatureTreeProto | null)[]) =>
      list.filter((x): x is NatureTreeProto => x !== null);
    const firstPart = (list: (NatureTreeProto | null)[]) =>
      clean(list)
        .map((p) => p.parts[0])
        .filter((x): x is NatureMesh => Boolean(x));
    const pack: NaturePack = {
      pines: clean(pines),
      twisted: clean(twisted),
      fieldTrees: clean(fieldTrees),
      ancientTrees: clean(ancientTrees),
      xianxiaPines: clean(xianxiaPines),
      blossomTrees: clean(blossomTrees),
      pebbles: firstPart(pebbles),
      slabs: firstPart(slabs),
      grassShort: firstPart(grassShort),
      grassTall: firstPart(grassTall),
      plants: firstPart(plants),
      bushes: firstPart(bushes),
    };
    return pack.fieldTrees.length || pack.xianxiaPines.length || pack.pines.length || pack.pebbles.length ? pack : null;
  })();
  return cachedPack;
}

interface Placement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  tint: THREE.Color;
}

/**
 * GPU-instanced layered ground dressing:
 * 1. Flat embedded sandstone slabs & weathered flagstones breaking up the open ground plane
 * 2. Natural clustered floor micro-vignettes (anchor stone + satellite pebbles + dry grass tufts + low plants)
 * 3. Cliff-foot talus rubble, crevice grass clumps & low olive scrub hugging placed rock formations
 * 4. Tree-root undergrowth (grass, ferns, root stones) grounding every tree trunk into the floor
 */
export class NatureScatter {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  /** The small pieces (slabs, pebbles, scree, grass, low plants), left out zoomed far out (world.ts FAR). */
  private readonly small: THREE.InstancedMesh[] = [];
  /** The bushes, which stop casting shadows zoomed far out. */
  private readonly bushes: THREE.InstancedMesh[] = [];

  constructor(g: RtGround, pack: NaturePack) {
    this.group.name = 'nature-scatter';
    const rnd = mulberry32(hashSeed(`scatter-v2/${g.kind}/${g.radius.toFixed(0)}/${g.props.length}`));
    const R = Math.min(g.radius * 0.92, 130);
    const innerR = Math.min(R * 0.78, 68);
    const lush = g.kind === 'forest' || g.kind === 'field';
    const rocky = g.kind === 'pass' || g.kind === 'canyon' || g.kind === 'highlands';
    const pass = g.kind === 'pass';
    const village = g.kind === 'village';

    const slopeAt = (x: number, y: number) => {
      const d = Math.max(0.8, g.cell);
      const h0 = groundAt(g, x, y);
      const gx = Math.abs(groundAt(g, x + d, y) - groundAt(g, x - d, y)) / (2 * d);
      const gy = Math.abs(groundAt(g, x, y + d) - groundAt(g, x, y - d)) / (2 * d);
      return { h: h0, slope: Math.hypot(gx, gy) };
    };
    const archThings = village
      ? g.things.filter(
          (t) =>
            t.kind === 'house' ||
            t.kind === 'wall' ||
            t.kind === 'well' ||
            t.kind === 'cart' ||
            t.kind === 'tower' ||
            t.kind === 'hall' ||
            t.kind === 'pagoda',
        )
      : [];
    const onArch = (x: number, y: number) => archThings.some((t) => inThing(t, x, y, 0.55));
    const isFloor = (x: number, y: number, maxSlope = 0.36) => {
      if (Math.hypot(x, y) > R) return null;
      if (waterAt(g, x, y)) return null;
      if (archThings.length && onArch(x, y)) return null;
      const s = slopeAt(x, y);
      if (s.slope > maxSlope) return null;
      return s.h;
    };

    const pebbleBuckets: Placement[][] = pack.pebbles.map(() => []);
    const screeBuckets: Placement[][] = pack.pebbles.map(() => []);
    const slabBuckets: Placement[][] = pack.slabs.map(() => []);
    const grassShortBuckets: Placement[][] = pack.grassShort.map(() => []);
    const grassTallBuckets: Placement[][] = pack.grassTall.map(() => []);
    const plantBuckets: Placement[][] = pack.plants.map(() => []);
    const bushBuckets: Placement[][] = pack.bushes.map(() => []);

    const pushTo = (buckets: Placement[][], it: Placement) => {
      if (!buckets.length) return;
      buckets[Math.floor(rnd() * buckets.length)]!.push(it);
    };

    const addPebble = (x: number, y: number, scaleMin: number, scaleMax: number, shadow = true) => {
      const h = isFloor(x, y, 0.42);
      if (h === null) return;
      const s = scaleMin + rnd() * (scaleMax - scaleMin);
      const shade = 0.78 + rnd() * 0.34;
      pushTo(shadow ? pebbleBuckets : screeBuckets, {
        x,
        y: h - 0.04,
        z: y,
        yaw: rnd() * Math.PI * 2,
        sx: s * (0.82 + rnd() * 0.42),
        sy: s * (0.62 + rnd() * 0.5),
        sz: s * (0.82 + rnd() * 0.42),
        tint: new THREE.Color(shade, shade * 0.95, shade * 0.89),
      });
    };

    const addSlab = (x: number, y: number, scaleMin: number, scaleMax: number) => {
      const h = isFloor(x, y, 0.24);
      if (h === null) return;
      const s = scaleMin + rnd() * (scaleMax - scaleMin);
      const shade = 0.8 + rnd() * 0.3;
      pushTo(slabBuckets, {
        x,
        y: h - 0.03,
        z: y,
        yaw: rnd() * Math.PI * 2,
        sx: s * (0.85 + rnd() * 0.35),
        sy: s * (0.45 + rnd() * 0.3),
        sz: s * (0.85 + rnd() * 0.35),
        tint: new THREE.Color(shade, shade * 0.94, shade * 0.86),
      });
    };

    const addGrass = (x: number, y: number, tall: boolean, scaleMin: number, scaleMax: number) => {
      const h = isFloor(x, y, 0.4);
      if (h === null) return;
      const s = scaleMin + rnd() * (scaleMax - scaleMin);
      const warm = 0.82 + rnd() * 0.34;
      const rShift = lush ? 0.92 : pass ? 0.84 : 1.04;
      const gShift = lush ? 1.10 : g.kind === 'highlands' ? 1.02 : pass ? 0.94 : 0.95;
      const bShift = lush ? 0.76 : pass ? 0.88 : 0.70;
      pushTo(tall ? grassTallBuckets : grassShortBuckets, {
        x,
        y: h - 0.04,
        z: y,
        yaw: rnd() * Math.PI * 2,
        sx: s * (0.88 + rnd() * 0.42),
        sy: s * (0.76 + rnd() * 0.50),
        sz: s * (0.88 + rnd() * 0.42),
        tint: new THREE.Color(warm * rShift, warm * gShift, warm * bShift),
      });
    };

    const addPlant = (x: number, y: number, scaleMin: number, scaleMax: number) => {
      const h = isFloor(x, y, 0.38);
      if (h === null) return;
      const s = scaleMin + rnd() * (scaleMax - scaleMin);
      const shade = 0.78 + rnd() * 0.32;
      pushTo(plantBuckets, {
        x,
        y: h - 0.05,
        z: y,
        yaw: rnd() * Math.PI * 2,
        sx: s * (0.9 + rnd() * 0.25),
        sy: s * (0.8 + rnd() * 0.35),
        sz: s * (0.9 + rnd() * 0.25),
        tint: new THREE.Color(shade * (lush ? 0.92 : 1.04), shade, shade * 0.78),
      });
    };

    const addBush = (x: number, y: number, scaleMin: number, scaleMax: number) => {
      const h = isFloor(x, y, 0.36);
      if (h === null) return;
      const s = scaleMin + rnd() * (scaleMax - scaleMin);
      const shade = 0.78 + rnd() * 0.28;
      pushTo(bushBuckets, {
        x,
        y: h - 0.08,
        z: y,
        yaw: rnd() * Math.PI * 2,
        sx: s * (0.95 + rnd() * 0.3),
        sy: s * (0.75 + rnd() * 0.3),
        sz: s * (0.95 + rnd() * 0.3),
        tint: new THREE.Color(shade * 0.98, shade, shade * 0.8),
      });
    };

    // 1. Flat embedded sandstone/slate slabs & stepping-stone patches across the open floor (richer near duel zone)
    const slabClusters = Math.min(96, Math.max(38, Math.round(R * (rocky ? 1.25 : 0.95))));
    for (let i = 0; i < slabClusters && slabBuckets.length; i++) {
      const a = rnd() * Math.PI * 2;
      // Bias half the clusters into the inner 68m combat view so wide 2x zoom never looks bare
      const maxD = i < slabClusters * 0.55 ? innerR : R * 0.88;
      const dist = (0.06 + Math.sqrt(rnd()) * 0.92) * maxD;
      const cx = Math.cos(a) * dist;
      const cy = Math.sin(a) * dist;
      if (village && dist < 24) continue;
      const pieces = (rocky ? 3 : 2) + Math.floor(rnd() * 4);
      for (let k = 0; k < pieces; k++) {
        const oa = rnd() * Math.PI * 2;
        const od = k === 0 ? 0 : 0.7 + rnd() * 2.6;
        addSlab(cx + Math.cos(oa) * od, cy + Math.sin(oa) * od, 0.75, rocky ? 1.75 : 1.45);
      }
      // Tuck dry grass wisps & scree pebbles right along the slab edges
      if (!village && rnd() < (pass ? 0.45 : 0.82)) {
        const tuftN = lush ? 4 : 2;
        for (let k = 0; k < tuftN; k++) {
          const oa = rnd() * Math.PI * 2;
          addGrass(cx + Math.cos(oa) * (0.8 + rnd() * 1.4), cy + Math.sin(oa) * (0.8 + rnd() * 1.4), false, 0.52, 0.98);
        }
      }
      if (rocky) {
        for (let k = 0; k < 3; k++) {
          const oa = rnd() * Math.PI * 2;
          addPebble(cx + Math.cos(oa) * (0.6 + rnd() * 2.2), cy + Math.sin(oa) * (0.6 + rnd() * 2.2), 0.65, 1.55, k === 0);
        }
      }
    }

    // 2. Natural floor micro-vignettes: anchor stone + satellite scree + layered grass tufts + low shrubs/ferns
    const vignettes = Math.min(230, Math.max(96, Math.round(R * 2.55)));
    for (let i = 0; i < vignettes; i++) {
      const a = rnd() * Math.PI * 2;
      const maxD = i < vignettes * 0.58 ? innerR : R * 0.90;
      const dist = Math.sqrt(rnd()) * maxD;
      const cx = Math.cos(a) * dist;
      const cy = Math.sin(a) * dist;
      if (isFloor(cx, cy) === null) continue;
      if (village && dist < 24) continue;
      // Main anchor pebble(s) casting grounded crisp micro-shadows across the floor
      if (!lush || rnd() < 0.68) {
        addPebble(cx, cy, rocky ? 1.25 : 1.05, rocky ? 2.55 : 2.15, true);
      }
      // 2-6 smaller satellite scree pebbles tightly clustered nearby (no shadow-map cost)
      const sat = (rocky ? 4 : 2) + Math.floor(rnd() * (rocky ? 4 : 3));
      for (let k = 0; k < sat; k++) {
        const oa = rnd() * Math.PI * 2;
        const od = 0.45 + rnd() * 2.1;
        addPebble(cx + Math.cos(oa) * od, cy + Math.sin(oa) * od, 0.55, rocky ? 1.45 : 1.20, false);
      }
      // Grass clump tucked beside stones or forming lush meadow patches (keeps mountain pass mostly rocky scree)
      const grassN = village ? (rnd() < 0.35 ? 1 : 0) : pass ? (rnd() < 0.35 ? 2 : 0) : (lush ? 6 : 3) + Math.floor(rnd() * 4);
      for (let k = 0; k < grassN; k++) {
        const oa = rnd() * Math.PI * 2;
        const od = 0.35 + rnd() * 2.0;
        const tall = dist > R * 0.16 && rnd() < (lush ? 0.58 : 0.36);
        addGrass(cx + Math.cos(oa) * od, cy + Math.sin(oa) * od, tall, 0.56, tall ? 1.15 : 1.02);
      }
      if (!village && !pass && rnd() < (lush ? 0.62 : 0.32)) {
        const oa = rnd() * Math.PI * 2;
        addPlant(cx + Math.cos(oa) * (0.4 + rnd() * 1.1), cy + Math.sin(oa) * (0.4 + rnd() * 1.1), 0.52, 1.04);
      }
      if (lush && dist > 12 && rnd() < 0.20) {
        const oa = rnd() * Math.PI * 2;
        addBush(cx + Math.cos(oa) * (0.6 + rnd() * 1.0), cy + Math.sin(oa) * (0.6 + rnd() * 1.0), 0.48, 0.88);
      }
    }

    // 3. Cliff-foot talus scree, dense crevice grass clumps, plants & scrub hugging placed rock formations
    // Prioritize formations nearest the duel center so the playfield frame is always richly dressed
    const props = g.props
      .filter((p) => !p.scenery && Math.hypot(p.x, p.y) < R * 0.95)
      .sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y))
      .slice(0, 110);
    const grassPerRock = lush ? 7 : village ? 3 : 6;

    for (const p of props) {
      // Talus stones fanning out from rock base (first casts shadow, smaller scree skips shadow pass)
      const stones = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < stones; k++) {
        const a = rnd() * Math.PI * 2;
        const d = p.r * (0.85 + rnd() * 0.6) + 0.25;
        addPebble(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 0.85, 2.0, k === 0);
      }
      // Occasional flat rock slab spilling off a larger cliff foot
      if (p.r > 2.0 && rnd() < 0.65) {
        const a = rnd() * Math.PI * 2;
        const d = p.r * (0.95 + rnd() * 0.35) + 0.5;
        addSlab(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 0.75, 1.45);
      }
      // Crevice grass tufts (mix of short & wispy tall) hugging the rock foot
      for (let k = 0; k < grassPerRock; k++) {
        const a = rnd() * Math.PI * 2;
        const d = p.r * (0.84 + rnd() * 0.45) + 0.2;
        const tall = rnd() < 0.45;
        addGrass(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, tall, 0.55, tall ? 1.05 : 0.95);
      }
      // Broad-leaf plants / ferns tucked into shaded rock bases
      if (rnd() < (lush ? 0.78 : 0.55)) {
        const plantsN = 1 + Math.floor(rnd() * 2);
        for (let k = 0; k < plantsN; k++) {
          const a = rnd() * Math.PI * 2;
          const d = p.r * (0.86 + rnd() * 0.32) + 0.25;
          addPlant(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 0.52, 0.96);
        }
      }
      // Low canyon scrub bushes framing medium & large boulders/cliffs
      if (p.r > 1.7 && rnd() < (lush ? 0.68 : 0.54)) {
        const a = rnd() * Math.PI * 2;
        const d = p.r * (0.88 + rnd() * 0.28) + 0.3;
        addBush(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 0.5, 0.98);
      }
      // Ledge-top dressing: break up bare flat tops of big rocks & cliff shelves with small stones and dry grass
      if (p.r > 2.2 && p.top - p.z > 1.8) {
        for (let k = 0; k < 2; k++) {
          const a = rnd() * Math.PI * 2;
          const d = p.r * (0.15 + rnd() * 0.42);
          const lx = p.x + Math.cos(a) * d;
          const ly = p.y + Math.sin(a) * d;
          const lh = isFloor(lx, ly, 0.24);
          if (lh !== null && lh > p.z + 1.2) {
            addPebble(lx, ly, 0.85, 1.75, false);
            if (rnd() < 0.75) addGrass(lx + (rnd() - 0.5) * 0.6, ly + (rnd() - 0.5) * 0.6, false, 0.45, 0.82);
          }
        }
      }
    }

    // 4. Lush tree-root undergrowth (sorted nearest duel center first so central trees are always grounded)
    const trees = [...g.things, ...g.dress]
      .filter((t) => (t.kind === 'tree' || t.kind === 'ancient') && Math.hypot(t.x, t.y) < R * 0.95)
      .sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y))
      .slice(0, 75);
    for (const t of trees) {
      const rootGrass = lush ? 8 : 6;
      for (let k = 0; k < rootGrass; k++) {
        const a = rnd() * Math.PI * 2;
        const d = t.w * (0.55 + rnd() * 1.4) + 0.35;
        const tall = rnd() < 0.45;
        addGrass(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, tall, 0.55, tall ? 1.05 : 0.95);
      }
      for (let k = 0; k < (lush ? 3 : 2); k++) {
        const a = rnd() * Math.PI * 2;
        const d = t.w * (0.7 + rnd() * 1.1) + 0.3;
        addPlant(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, 0.5, 0.95);
      }
      for (let k = 0; k < 3; k++) {
        const a = rnd() * Math.PI * 2;
        const d = t.w * (0.65 + rnd() * 1.2) + 0.3;
        addPebble(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, 0.7, 1.55, false);
      }
      if (rnd() < (lush ? 0.55 : 0.38)) {
        const a = rnd() * Math.PI * 2;
        const d = t.w * 1.1 + 0.55 + rnd() * 0.6;
        addBush(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, 0.45, 0.85);
      }
    }

    // 4b. Village wall-base & courtyard-corner 3D micro-relief: delicate grass wisps, ferns & small curb stones
    //     tucked right where stone foundations & plaster walls meet the ground (breaks flat floor plane cleanly!)
    if (village) {
      const wallAndHouse = archThings
        .filter((t) => (t.kind === 'wall' || t.kind === 'house') && Math.hypot(t.x, t.y) < R * 0.92)
        .slice(0, 95);
      for (const t of wallAndHouse) {
        const fx = -Math.sin(t.ang);
        const fy = Math.cos(t.ang);
        const rx = Math.cos(t.ang);
        const ry = Math.sin(t.ang);
        const tufts = t.kind === 'wall' ? 4 : 3;
        for (let k = 0; k < tufts; k++) {
          const side = rnd() < 0.5 ? 1 : -1;
          const along = (rnd() - 0.5) * t.w * 0.88;
          const out = t.d * 0.5 + 0.62 + rnd() * 0.55;
          const gx = t.x + fx * side * out + rx * along;
          const gy = t.y + fy * side * out + ry * along;
          addGrass(gx, gy, rnd() < 0.25, 0.46, 0.82);
          if (rnd() < 0.42) addPebble(gx + (rnd() - 0.5) * 0.5, gy + (rnd() - 0.5) * 0.5, 0.48, 0.95, true);
          if (rnd() < 0.28) addPlant(gx + (rnd() - 0.5) * 0.4, gy + (rnd() - 0.5) * 0.4, 0.44, 0.78);
        }
        // Occasional lush garden shrub tucked at a courtyard wall corner
        if (t.kind === 'wall' && rnd() < 0.35) {
          const end = rnd() < 0.5 ? -1 : 1;
          const side = rnd() < 0.5 ? 1 : -1;
          const bx = t.x + fx * side * (t.d * 0.5 + 0.95) + rx * (end * (t.w * 0.5 - 0.5));
          const by = t.y + fy * side * (t.d * 0.5 + 0.95) + ry * (end * (t.w * 0.5 - 0.5));
          addBush(bx, by, 0.42, 0.74);
        }
      }
    }

    const dummy = new THREE.Object3D();
    const build = (protos: NatureMesh[], buckets: Placement[][], castShadow: boolean, into?: THREE.InstancedMesh[]) => {
      protos.forEach((proto, i) => {
        const list = buckets[i];
        if (!list?.length) return;
        const im = new THREE.InstancedMesh(proto.geometry, proto.material, list.length);
        im.castShadow = castShadow;
        im.receiveShadow = true;
        im.frustumCulled = false;
        list.forEach((it, k) => {
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(0, it.yaw, 0);
          dummy.scale.set(it.sx, it.sy, it.sz);
          dummy.updateMatrix();
          im.setMatrixAt(k, dummy.matrix);
          im.setColorAt(k, it.tint);
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        this.group.add(im);
        this.meshes.push(im);
        into?.push(im);
      });
    };

    build(pack.slabs, slabBuckets, false, this.small);
    build(pack.pebbles, pebbleBuckets, true, this.small);
    build(pack.pebbles, screeBuckets, false, this.small);
    build(pack.grassShort, grassShortBuckets, false, this.small);
    build(pack.grassTall, grassTallBuckets, false, this.small);
    build(pack.plants, plantBuckets, false, this.small);
    build(pack.bushes, bushBuckets, true, this.bushes);

    // 5. Wind-bent Huangshan cliffside pines perched on Mountain Pass, Canyon & Broken Highlands rock ledges
    if (rocky && pack.xianxiaPines.length) {
      const cliffPineBuckets: Placement[][] = pack.xianxiaPines.map(() => []);
      const ledgeProps = props.filter((p) => p.r > 2.2 && p.top - p.z > 2.4).slice(0, 32);
      let placedPines = 0;
      const maxPines = pass ? 14 : 10;
      for (const p of ledgeProps) {
        if (placedPines >= maxPines) break;
        if (rnd() > (pass ? 0.55 : 0.38)) continue;
        const a = rnd() * Math.PI * 2;
        const d = p.r * (0.12 + rnd() * 0.34);
        const lx = p.x + Math.cos(a) * d;
        const ly = p.y + Math.sin(a) * d;
        const lh = isFloor(lx, ly, 0.34);
        if (lh === null || lh < p.z + 1.4) continue;
        const s = 0.56 + rnd() * 0.40;
        const shade = 0.88 + rnd() * 0.22;
        pushTo(cliffPineBuckets, {
          x: lx,
          y: lh - 0.14,
          z: ly,
          yaw: rnd() * Math.PI * 2,
          sx: s,
          sy: s * (0.88 + rnd() * 0.22),
          sz: s,
          tint: new THREE.Color(shade, shade, shade),
        });
        placedPines++;
      }
      pack.xianxiaPines.forEach((proto, idx) => {
        const list = cliffPineBuckets[idx];
        if (!list?.length) return;
        for (const part of proto.parts) {
          const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
          im.castShadow = true;
          im.receiveShadow = true;
          im.frustumCulled = false;
          list.forEach((it, k) => {
            dummy.position.set(it.x, it.y, it.z);
            dummy.rotation.set(0, it.yaw, 0);
            dummy.scale.set(it.sx, it.sy, it.sz);
            dummy.updateMatrix();
            im.setMatrixAt(k, dummy.matrix);
            im.setColorAt(k, it.tint);
          });
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          this.group.add(im);
          this.meshes.push(im);
        }
      });
    }
  }

  /**
   * Zoomed far out (world.ts FAR): the small pieces are left out, a few pixels each at that size, and the bushes stop
   * casting shadows; back in, both as they were.
   */
  setFar(far: boolean) {
    for (const m of this.small) m.visible = !far;
    for (const m of this.bushes) m.castShadow = !far;
  }

  dispose() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    this.meshes.length = 0;
    this.small.length = 0;
    this.bushes.length = 0;
  }
}
