// Stylized nature assets (Quaternius CC0 Stylized Nature MegaKit, staged in public/nature/)
// and GPU-instanced floor scatter (scale-anchor pebbles, crevice dry-grass tufts, low rock-base scrub).
// Every mesh uses painterlyNatureMaterial (look.ts) so trees, pebbles and foliage share the exact same
// warm-gold / cool-slate light ramp, cloud shadows, spell lights and sacred-snow dusting as the terrain.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { RtGround } from '../../../core/realtime/ground.ts';
import { groundAt, waterAt } from '../../../core/realtime/ground.ts';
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
  pebbles: NatureMesh[];
  grass: NatureMesh[];
  bushes: NatureMesh[];
}

const PINE_FILES = ['Pine_1', 'Pine_2', 'Pine_3'] as const;
const TWISTED_FILES = ['TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3'] as const;
const PEBBLE_FILES = ['Pebble_Round_1', 'Pebble_Square_1', 'Pebble_Square_2'] as const;
const GRASS_FILES = ['Grass_Common_Short', 'Grass_Wispy_Short'] as const;
const BUSH_FILES = ['Bush_Common'] as const;

let cachedPack: Promise<NaturePack | null> | null = null;

function isLeafMaterial(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('leaf') || n.includes('leaves') || n.includes('pine') || n.includes('foliage') || n.includes('bush');
}

function wrapMaterial(
  src: THREE.Material,
  kind: 'tree' | 'pebble' | 'grass' | 'bush',
): THREE.MeshLambertMaterial {
  const std = src as THREE.MeshStandardMaterial;
  const map = std.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }
  const leaf = kind === 'bush' || (kind === 'tree' && isLeafMaterial(src.name));
  if (kind === 'pebble') {
    return painterlyNatureMaterial({
      map,
      // Warm sandstone ochre matching the canyon rocks, gentle base AO so flat pebbles never get black rims
      color: 0xd9b58e,
      rootAO: 0.1,
      snowable: true,
      side: THREE.FrontSide,
    });
  }
  if (kind === 'grass') {
    return painterlyNatureMaterial({
      map,
      // Warm dry canyon ochre-olive so crevice tufts blend naturally into painted sandstone
      color: 0xbda76c,
      alphaTest: 0.35,
      foliage: true,
      sway: 0.06,
      rootAO: 0.42,
      snowable: true,
      side: THREE.DoubleSide,
    });
  }
  if (leaf) {
    const isTwisted = src.name.toLowerCase().includes('twisted');
    return painterlyNatureMaterial({
      map,
      // Harmonize Quaternius twisted autumn-red canopies to painterly xianxia sage-olive; keep pines deep spruce
      color: kind === 'bush' ? 0x9aa46a : isTwisted ? 0xffffff : 0x9ab38a,
      ...(isTwisted ? { recolor: 0x5c6e38 } : {}),
      alphaTest: 0.42,
      foliage: true,
      sway: kind === 'bush' ? 0.025 : 0.014,
      rootAO: kind === 'bush' ? 0.42 : 0.14,
      snowable: true,
      side: THREE.DoubleSide,
    });
  }
  // Tree bark: rich dark umber trunk grounded with root AO
  return painterlyNatureMaterial({
    map,
    color: 0x9e8470,
    rootAO: 0.45,
    snowable: false,
    side: THREE.FrontSide,
  });
}

async function loadModel(
  loader: GLTFLoader,
  base: string,
  name: string,
  kind: 'tree' | 'pebble' | 'grass' | 'bush',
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
      parts.push({ geometry: geo, material: wrapMaterial(srcMat, kind) });
    });
    if (!parts.length || box.isEmpty()) return null;
    const height = Math.max(0.1, box.max.y - box.min.y);
    return { parts, height, minY: box.min.y };
  } catch {
    return null;
  }
}

/** Loads and caches the CC0 Quaternius stylized nature assets once in the browser. */
export function loadNaturePack(): Promise<NaturePack | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  if (cachedPack) return cachedPack;
  const loader = new GLTFLoader();
  const base = `${import.meta.env.BASE_URL}nature/`;
  cachedPack = (async () => {
    const [pines, twisted, pebbles, grass, bushes] = await Promise.all([
      Promise.all(PINE_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
      Promise.all(TWISTED_FILES.map((n) => loadModel(loader, base, n, 'tree'))),
      Promise.all(PEBBLE_FILES.map((n) => loadModel(loader, base, n, 'pebble'))),
      Promise.all(GRASS_FILES.map((n) => loadModel(loader, base, n, 'grass'))),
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
      pebbles: firstPart(pebbles),
      grass: firstPart(grass),
      bushes: firstPart(bushes),
    };
    return pack.pines.length || pack.twisted.length || pack.pebbles.length ? pack : null;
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
 * GPU-instanced floor pebbles, rock-base gravel, dry grass tufts and low canyon scrub.
 * Keeps the central fighting clearing calm (sparse scale-anchor pebbles only) and concentrates grass
 * and scrub around rock feet so cliffs and boulders sit naturally into the floor.
 */
export class NatureScatter {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];

  constructor(g: RtGround, pack: NaturePack) {
    this.group.name = 'nature-scatter';
    const rnd = mulberry32(hashSeed(`scatter/${g.kind}/${g.radius.toFixed(0)}/${g.props.length}`));
    const R = Math.min(g.radius * 0.92, 130);
    const slopeAt = (x: number, y: number) => {
      const d = Math.max(0.8, g.cell);
      const h0 = groundAt(g, x, y);
      const gx = Math.abs(groundAt(g, x + d, y) - groundAt(g, x - d, y)) / (2 * d);
      const gy = Math.abs(groundAt(g, x, y + d) - groundAt(g, x, y - d)) / (2 * d);
      return { h: h0, slope: Math.hypot(gx, gy) };
    };
    const isFloor = (x: number, y: number) => {
      if (Math.hypot(x, y) > R) return null;
      if (waterAt(g, x, y)) return null;
      const s = slopeAt(x, y);
      if (s.slope > 0.36) return null;
      return s.h;
    };

    const pebbleBuckets: Placement[][] = pack.pebbles.map(() => []);
    const grassBuckets: Placement[][] = pack.grass.map(() => []);
    const bushBuckets: Placement[][] = pack.bushes.map(() => []);

    // 1. Sparse scale-anchor pebbles across the open floor (like both reference paintings)
    const floorPebbles = Math.min(180, Math.max(48, Math.round(R * 2.2)));
    for (let i = 0; i < floorPebbles && pebbleBuckets.length; i++) {
      const a = rnd() * Math.PI * 2;
      const dist = Math.sqrt(rnd()) * R * 0.88;
      const x = Math.cos(a) * dist;
      const y = Math.sin(a) * dist;
      const h = isFloor(x, y);
      if (h === null) continue;
      // Keep the floor stones compact and low so they read as scale anchors without cluttering combat
      const base = 0.75 + rnd() * 1.45;
      const shade = 0.8 + rnd() * 0.35;
      const b = pebbleBuckets[Math.floor(rnd() * pebbleBuckets.length)]!;
      b.push({
        x,
        y: h - 0.04,
        z: y,
        yaw: rnd() * Math.PI * 2,
        sx: base * (0.85 + rnd() * 0.4),
        sy: base * (0.65 + rnd() * 0.5),
        sz: base * (0.85 + rnd() * 0.4),
        tint: new THREE.Color(shade, shade * 0.96, shade * 0.92),
      });
    }

    // 2. Rock-base pebbles, dry crevice grass tufts & low canyon scrub hugging placed rock models
    const maxProps = 90;
    const props = g.props.filter((p) => !p.scenery && Math.hypot(p.x, p.y) < R * 0.95);
    const stride = Math.max(1, Math.floor(props.length / maxProps));
    const grassDensity = g.kind === 'forest' || g.kind === 'field' ? 4 : g.kind === 'village' ? 2 : 3;

    for (let idx = 0; idx < props.length; idx += stride) {
      const p = props[idx]!;
      // 2-3 small talus pebbles right around the rock foot
      if (pebbleBuckets.length) {
        const count = 2 + Math.floor(rnd() * 2);
        for (let k = 0; k < count; k++) {
          const a = rnd() * Math.PI * 2;
          const d = p.r * (0.88 + rnd() * 0.48) + 0.3;
          const x = p.x + Math.cos(a) * d;
          const y = p.y + Math.sin(a) * d;
          const h = isFloor(x, y);
          if (h === null) continue;
          const s = 0.9 + rnd() * 1.6;
          const shade = 0.76 + rnd() * 0.34;
          pebbleBuckets[Math.floor(rnd() * pebbleBuckets.length)]!.push({
            x,
            y: h - 0.05,
            z: y,
            yaw: rnd() * Math.PI * 2,
            sx: s * (0.85 + rnd() * 0.35),
            sy: s * (0.7 + rnd() * 0.5),
            sz: s * (0.85 + rnd() * 0.35),
            tint: new THREE.Color(shade, shade * 0.94, shade * 0.88),
          });
        }
      }
      // Crevice grass tufts tucked at the base of cliffs and boulders
      if (grassBuckets.length) {
        for (let k = 0; k < grassDensity; k++) {
          const a = rnd() * Math.PI * 2;
          const d = p.r * (0.85 + rnd() * 0.42) + 0.2;
          const x = p.x + Math.cos(a) * d;
          const y = p.y + Math.sin(a) * d;
          const h = isFloor(x, y);
          if (h === null) continue;
          const s = 0.55 + rnd() * 0.55;
          const warm = 0.82 + rnd() * 0.32;
          grassBuckets[Math.floor(rnd() * grassBuckets.length)]!.push({
            x,
            y: h - 0.04,
            z: y,
            yaw: rnd() * Math.PI * 2,
            sx: s * (0.9 + rnd() * 0.35),
            sy: s * (0.75 + rnd() * 0.45),
            sz: s * (0.9 + rnd() * 0.35),
            tint: new THREE.Color(warm, warm * (0.92 + rnd() * 0.1), warm * 0.78),
          });
        }
      }
      // Occasional low scrub bush tucked beside larger rock formations
      if (bushBuckets.length && p.r > 2.2 && rnd() < 0.42) {
        const a = rnd() * Math.PI * 2;
        const d = p.r * (0.92 + rnd() * 0.25) + 0.35;
        const x = p.x + Math.cos(a) * d;
        const y = p.y + Math.sin(a) * d;
        const h = isFloor(x, y);
        if (h !== null) {
          const s = 0.55 + rnd() * 0.45;
          const shade = 0.8 + rnd() * 0.28;
          bushBuckets[Math.floor(rnd() * bushBuckets.length)]!.push({
            x,
            y: h - 0.08,
            z: y,
            yaw: rnd() * Math.PI * 2,
            sx: s * 1.1,
            sy: s * 0.85,
            sz: s * 1.1,
            tint: new THREE.Color(shade * 0.96, shade, shade * 0.84),
          });
        }
      }
    }

    // 3. Tree-root grass tufts and pebbles so trees in forests and clearings sit grounded into the floor
    const trees = [...g.things, ...g.dress].filter(
      (t) => (t.kind === 'tree' || t.kind === 'ancient') && Math.hypot(t.x, t.y) < R * 0.95,
    );
    const tStride = Math.max(1, Math.floor(trees.length / 45));
    for (let idx = 0; idx < trees.length; idx += tStride) {
      const t = trees[idx]!;
      for (let k = 0; k < 3 && grassBuckets.length; k++) {
        const a = rnd() * Math.PI * 2;
        const d = t.w * (0.7 + rnd() * 0.9) + 0.35;
        const x = t.x + Math.cos(a) * d;
        const y = t.y + Math.sin(a) * d;
        const h = isFloor(x, y);
        if (h === null) continue;
        const s = 0.55 + rnd() * 0.5;
        const warm = 0.84 + rnd() * 0.28;
        grassBuckets[Math.floor(rnd() * grassBuckets.length)]!.push({
          x,
          y: h - 0.04,
          z: y,
          yaw: rnd() * Math.PI * 2,
          sx: s,
          sy: s * (0.8 + rnd() * 0.35),
          sz: s,
          tint: new THREE.Color(warm, warm * 0.96, warm * 0.78),
        });
      }
    }

    const dummy = new THREE.Object3D();
    const build = (protos: NatureMesh[], buckets: Placement[][], castShadow: boolean) => {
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
      });
    };

    build(pack.pebbles, pebbleBuckets, true);
    build(pack.grass, grassBuckets, false);
    build(pack.bushes, bushBuckets, true);
  }

  dispose() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    this.meshes.length = 0;
  }
}
