// Sculpted painterly Chinese village architecture assets (tools/blender/make-village-arch.py,
// staged in public/village/), seamless shader ground-zoning mask (buildVillageZoneTexture),
// and GPU-instanced physical VillageDressing streetscape props (90-degree stone corner piers,
// colorful market stalls, shopfront barrels/clay jars, street lantern posts, and overhead garlands).
// Road paving, plaza walkways, mossy private courtyards, and rural meadow edges blend directly
// into the 3D terrain shader via tVillageZone — zero pasted-on floor tile slabs!
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { RtGround, RtThing } from '../../../core/realtime/ground.ts';
import { inThing, tierAt, waterAt } from '../../../core/realtime/ground.ts';
import { planVillage, type OrientedRect, type VillagePlan } from '../../../core/realtime/villagePcg.ts';
import { hashSeed, mulberry32 } from '../../../core/rng.ts';
import { painterlyNatureMaterial } from './look.ts';

export interface VillageMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  charMaterial: THREE.Material;
}

export interface VillageProto {
  parts: VillageMesh[];
}

export interface VillagePack {
  houses: VillageProto[];
  walls: VillageProto[];
  wallShort: VillageProto | null;
  cornerPier: VillageProto | null;
  well: VillageProto | null;
  cart: VillageProto | null;
  tower: VillageProto | null;
  hall: VillageProto | null;
  pagoda: VillageProto | null;
  clutter: VillageProto | null;
  lanternPost: VillageProto | null;
  stall: VillageProto | null;
  garland: VillageProto | null;
}

const HOUSE_FILES = ['V_house_1', 'V_house_2', 'V_house_3', 'V_house_4', 'V_house_5'] as const;
const WALL_FILES = ['V_wall_1', 'V_wall_gate'] as const;

let cachedVillage: Promise<VillagePack | null> | null = null;
const planCache = new WeakMap<RtGround, VillagePlan>();

/** Returns the deterministic Road-First PCG village plan for a ground (cached per RtGround). */
export function getVillagePlan(g: RtGround): VillagePlan {
  let p = planCache.get(g);
  if (!p) {
    p = planVillage(g.seed ?? 0, g.radius, g.look.variant);
    planCache.set(g, p);
  }
  return p;
}

/** Returns true when a wall thing corresponds to a street-facing Courtyard Gatehouse Archway. */
export function isVillageGateWall(t: RtThing, g?: RtGround): boolean {
  if (g) {
    const plan = getVillagePlan(g);
    return plan.gates.some((gt) => Math.hypot(gt.x - t.x, gt.y - t.y) < 0.85);
  }
  return Math.hypot(t.x - 6.8, t.y + 13.36) < 2.2;
}

/** Smoothstep helper in [0, 1]. */
function sstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Signed distance to an oriented rectangle (negative inside, positive outside). */
function orientedRectSdf(b: OrientedRect, x: number, y: number): number {
  const dx0 = x - b.cx;
  const dy0 = y - b.cy;
  const c = Math.cos(b.ang);
  const s = Math.sin(b.ang);
  const lx = Math.abs(dx0 * c + dy0 * s);
  const ly = Math.abs(-dx0 * s + dy0 * c);
  const dx = Math.max(0, lx - b.w * 0.5);
  const dy = Math.max(0, ly - b.h * 0.5);
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return -Math.min(b.w * 0.5 - lx, b.h * 0.5 - ly);
}

/** Distance from point (x, y) to line segment (ax, ay)-(bx, by). */
function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/**
 * Generates a 256x256 RGBA DataTexture encoding organic village ground zones (zero rigid grid curbs!):
 *  - R: Meandering cobblestone streets, wide main avenues, plaza tracks, well apron & doorway thresholds
 *  - G: Warm weathered mossy-limestone paving inside each angled siheyuan, rooftop ward & temple courtyard
 *  - B: Built-up town envelope (1 inside town, fading smoothly to 0 rural meadow outside)
 *  - A: Encoded parcel yaw angle (ang + 0.5, clamped [0, 1]) so irregular ashlar slabs & 3D normals align with angled walls!
 */
export function buildVillageZoneTexture(g: RtGround, plan: VillagePlan): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const half = g.half;
  const well = g.things.find((t) => t.kind === 'well');
  const arch = g.things.filter((t) => t.kind === 'house' || t.kind === 'wall' || t.kind === 'hall' || t.kind === 'pagoda');
  const plazaHouses = g.things.filter((t) => t.kind === 'house' && Math.hypot(t.x, t.y) < 30);

  // Keep only parcels that actually received buildings/walls in this arena
  const activeParcels = plan.parcels.filter((p) => {
    if (p.kind === 'plaza') return false;
    const rad = Math.hypot(p.box.w, p.box.h) * 0.5 + 2.0;
    return arch.some((t) => Math.hypot(t.x - p.box.cx, t.y - p.box.cy) <= rad);
  });

  for (let iy = 0; iy < N; iy++) {
    const wy = ((iy + 0.5) / N - 0.5) * 2 * half;
    for (let ix = 0; ix < N; ix++) {
      const wx = ((ix + 0.5) / N - 0.5) * 2 * half;
      let road = 0;
      let yard = 0;
      let bestDy = 999;
      let bestAng = 0;

      // 1. Cobblestone village streets, wide main avenues & market tracks (softly feathered edges, zero ruler curbs!)
      for (const path of plan.roadPaths) {
        const pts = path.pts;
        let minD = 999;
        for (let k = 0; k < pts.length - 1; k++) {
          const [ax, ay] = pts[k]!;
          const [bx, by] = pts[k + 1]!;
          const d = segDist(wx, wy, ax, ay, bx, by);
          if (d < minD) minD = d;
        }
        if (minD < path.halfW * 1.45) {
          const m = 1 - sstep(path.halfW * 0.52, path.halfW * 1.24, minD);
          road = Math.max(road, m * (path.strength ?? 0.92));
        }
      }

      // 2. Organic doorway cobble aprons hugging the front porches of plaza shops & gatehouses
      for (const h of plazaHouses) {
        const fx = -Math.sin(h.ang);
        const fy = Math.cos(h.ang);
        const ax = h.x + fx * (h.d * 0.5 + 1.6);
        const ay = h.y + fy * (h.d * 0.5 + 1.6);
        const rx = Math.cos(h.ang) * (h.w * 0.36);
        const ry = Math.sin(h.ang) * (h.w * 0.36);
        const d = segDist(wx, wy, ax - rx, ay - ry, ax + rx, ay + ry);
        if (d < 4.5) {
          road = Math.max(road, (1 - sstep(1.3, 3.8, d)) * 0.84);
        }
      }
      if (well) {
        const dw = Math.hypot(wx - well.x, wy - well.y);
        if (dw < 5.0) road = Math.max(road, (1 - sstep(2.0, 4.4, dw)) * 0.92);
      }
      for (const gt of plan.gates) {
        const dg = Math.hypot(wx - gt.x, wy - gt.y);
        if (dg < 5.8) road = Math.max(road, (1 - sstep(2.0, 5.0, dg)) * 0.92);
      }

      // 3. Oriented ashlar limestone paving inside every angled siheyuan, rooftop ward & temple courtyard
      for (const p of activeParcels) {
        const dy = orientedRectSdf(p.box, wx, wy);
        if (dy < 2.2 && dy < bestDy) {
          bestDy = dy;
          bestAng = p.box.ang;
        }
        if (dy > 0.8) continue;
        const insetMask = 1 - sstep(-1.4, 0.3, dy);
        yard = Math.max(yard, insetMask * (p.kind === 'temple' ? 0.96 : 0.86));
      }

      // 4. Built-up town envelope fading organically into pastoral meadow countryside
      const dist = Math.hypot(wx, wy);
      const town = 1 - sstep(plan.villageRadius - 8, plan.villageRadius + 14, dist);

      const idx = (iy * N + ix) * 4;
      data[idx] = Math.round(Math.min(1, road) * 255);
      data[idx + 1] = Math.round(Math.min(1, yard) * 255);
      data[idx + 2] = Math.round(Math.min(1, town) * 255);
      data[idx + 3] = Math.round(Math.max(0, Math.min(1, bestAng + 0.5)) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The village's materials, one of each name for every model (and one more charred): the models' files each bring
 * their own copy of the same thirteen (the same picture, colour and name: tools/blender/make-village-arch.py), and a
 * material a part is a draw a part, where parts that share one are drawn together (things.ts Batches).
 */
const archMaterials = new Map<string, THREE.MeshLambertMaterial>();
function wrapArchMaterial(
  src: THREE.Material,
  hasVertexColors: boolean,
  charred: boolean,
): THREE.MeshLambertMaterial {
  const key = `${src.name}|${hasVertexColors ? 1 : 0}|${charred ? 1 : 0}`;
  let mat = src.name ? archMaterials.get(key) : undefined;
  if (!mat) {
    mat = makeArchMaterial(src, hasVertexColors, charred);
    if (src.name) archMaterials.set(key, mat);
  }
  return mat;
}

function makeArchMaterial(
  src: THREE.Material,
  hasVertexColors: boolean,
  charred: boolean,
): THREE.MeshLambertMaterial {
  const std = src as THREE.MeshStandardMaterial;
  const map = std.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
  }
  const n = src.name.toLowerCase();
  const isRoof = n.includes('roof') || n.includes('ridge');
  const isLattice = n.includes('lattice');
  const isWater = n.includes('water');
  const isBanner = n.includes('banner');
  const baseColor = std.color ? std.color.clone() : new THREE.Color(0xffffff);
  if (charred) {
    baseColor.multiply(new THREE.Color(0.24, 0.21, 0.19));
  }
  return painterlyNatureMaterial({
    map,
    color: baseColor,
    vertexColors: hasVertexColors,
    arch: true,
    warmGlow: !charred && isLattice ? 0.28 : !charred && isBanner ? 0.08 : 0,
    rootAO: isWater ? 0.0 : isRoof ? 0.05 : 0.34,
    snowable: isRoof,
    side: THREE.DoubleSide,
  });
}

async function loadArchModel(
  loader: GLTFLoader,
  base: string,
  name: string,
): Promise<VillageProto | null> {
  try {
    const gltf = await loader.loadAsync(`${base}${name}.gltf`);
    gltf.scene.updateMatrixWorld(true);
    const parts: VillageMesh[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const geo = m.geometry.clone();
      geo.applyMatrix4(m.matrixWorld);
      geo.computeBoundingBox();
      const srcMat = Array.isArray(m.material) ? m.material[0]! : m.material;
      const hasVC = Boolean(geo.attributes.color);
      parts.push({
        geometry: geo,
        material: wrapArchMaterial(srcMat, hasVC, false),
        charMaterial: wrapArchMaterial(srcMat, hasVC, true),
      });
    });
    return parts.length ? { parts } : null;
  } catch {
    return null;
  }
}

/** Lazily loads and caches the sculpted Chinese village architecture & physical streetscape props once. */
export function loadVillagePack(): Promise<VillagePack | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  if (cachedVillage) return cachedVillage;
  const loader = new GLTFLoader();
  const base = `${import.meta.env.BASE_URL}village/`;
  cachedVillage = (async () => {
    const [
      houses,
      walls,
      wallShort,
      cornerPier,
      well,
      cart,
      tower,
      hall,
      pagoda,
      clutter,
      lanternPost,
      stall,
      garland,
    ] = await Promise.all([
      Promise.all(HOUSE_FILES.map((n) => loadArchModel(loader, base, n))),
      Promise.all(WALL_FILES.map((n) => loadArchModel(loader, base, n))),
      loadArchModel(loader, base, 'V_wall_short'),
      loadArchModel(loader, base, 'V_corner_pier'),
      loadArchModel(loader, base, 'V_well_1'),
      loadArchModel(loader, base, 'V_cart_1'),
      loadArchModel(loader, base, 'V_tower_1'),
      loadArchModel(loader, base, 'V_hall_1'),
      loadArchModel(loader, base, 'V_pagoda_1'),
      loadArchModel(loader, base, 'V_clutter_1'),
      loadArchModel(loader, base, 'V_lantern_post'),
      loadArchModel(loader, base, 'V_stall'),
      loadArchModel(loader, base, 'V_garland'),
    ]);
    const clean = (list: (VillageProto | null)[]) =>
      list.filter((x): x is VillageProto => x !== null);
    const pack: VillagePack = {
      houses: clean(houses),
      walls: clean(walls),
      wallShort,
      cornerPier,
      well,
      cart,
      tower,
      hall,
      pagoda,
      clutter,
      lanternPost,
      stall,
      garland,
    };
    return pack.houses.length || pack.walls.length || pack.well || pack.cart ? pack : null;
  })();
  return cachedVillage;
}

interface StreetItem {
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
 * GPU-instanced physical 3D streetscape props (zero pasted-on floor tiles — paving lives in the terrain shader!):
 * 1. 90-degree dressed-stone corner piers sealing wall joints & long-wall bays
 * 2. Colorful market stalls lining the Central Market Square & Main Imperial Street
 * 3. Shopfront barrels, terracotta wine jars & crates hugging building porches
 * 4. Timber courtyard & street-intersection lantern posts
 * 5. Anchored overhead crimson lantern garlands across street openings & Hutong lanes
 */
export class VillageDressing {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];

  constructor(g: RtGround, pack: VillagePack) {
    this.group.name = 'village-dressing';
    const rnd = mulberry32(hashSeed(`village-dress-v3/${g.seed ?? 0}/${g.radius.toFixed(0)}/${g.things.length}`));
    const plan = getVillagePlan(g);

    const arch = g.things.filter(
      (t) =>
        t.kind === 'house' ||
        t.kind === 'wall' ||
        t.kind === 'well' ||
        t.kind === 'cart' ||
        t.kind === 'tower' ||
        t.kind === 'hall' ||
        t.kind === 'pagoda',
    );
    const houses = arch.filter((t) => t.kind === 'house');
    const walls = arch.filter((t) => t.kind === 'wall');
    const blocked = (x: number, y: number, pad = 0.25) =>
      waterAt(g, x, y) || arch.some((t) => inThing(t, x, y, pad));

    const piers: StreetItem[] = [];
    const clutters: StreetItem[] = [];
    const lanterns: StreetItem[] = [];
    const stalls: StreetItem[] = [];
    const garlands: StreetItem[] = [];

    // 1. 90-degree dressed-stone corner piers & long-wall intermediate pilasters (rotated cleanly with angled parcels!)
    const seenCorner = new Set<string>();
    for (const [cx, cy, crot] of plan.corners) {
      if (Math.hypot(cx, cy) > g.radius * 0.93 || waterAt(g, cx, cy)) continue;
      const nearWall = walls.some((w) => Math.hypot(w.x - cx, w.y - cy) < w.w * 0.5 + 1.6);
      if (!nearWall) continue;
      const key = `${Math.round(cx * 2)},${Math.round(cy * 2)}`;
      if (seenCorner.has(key)) continue;
      seenCorner.add(key);
      piers.push({
        x: cx,
        y: tierAt(g, cx, cy),
        z: cy,
        yaw: -crot,
        sx: 1,
        sy: 1,
        sz: 1,
        tint: new THREE.Color(1, 1, 1),
      });
    }

    // 2. Shopfront barrel, wine-jar & supply crate clusters hugging building porches
    for (const t of houses) {
      const yaw = -t.ang;
      const fx = -Math.sin(t.ang);
      const fy = Math.cos(t.ang);
      const rx = Math.cos(t.ang);
      const ry = Math.sin(t.ang);
      if (rnd() < 0.78) {
        const side = rnd() < 0.5 ? -1 : 1;
        const offsetX = Math.max(2.2, t.w * 0.36);
        const cx = t.x + fx * (t.d * 0.5 + 0.55) + rx * (side * offsetX);
        const cy = t.y + fy * (t.d * 0.5 + 0.55) + ry * (side * offsetX);
        if (!blocked(cx, cy, 0.12)) {
          const s = 0.92 + rnd() * 0.24;
          clutters.push({
            x: cx,
            y: tierAt(g, cx, cy),
            z: cy,
            yaw: yaw + (rnd() - 0.5) * 0.25,
            sx: s,
            sy: s,
            sz: s,
            tint: new THREE.Color(1, 1, 1),
          });
        }
      }
    }

    // 3. Flanking gatehouse lantern posts & wall-hugged colorful market stalls
    const stallTints = [
      new THREE.Color(1.0, 1.0, 1.0), // warm terracotta
      new THREE.Color(0.84, 0.94, 1.08), // indigo-slate accent
      new THREE.Color(1.06, 0.98, 0.84), // golden-ochre weave
    ];
    for (const t of walls) {
      const yaw = -t.ang;
      const fx = -Math.sin(t.ang);
      const fy = Math.cos(t.ang);
      const rx = Math.cos(t.ang);
      const ry = Math.sin(t.ang);
      const gate = isVillageGateWall(t, g);

      if (gate) {
        for (const side of [-1, 1]) {
          const lx = t.x + fx * (t.d * 0.5 + 0.68) + rx * (side * 2.45);
          const ly = t.y + fy * (t.d * 0.5 + 0.68) + ry * (side * 2.45);
          if (!blocked(lx, ly, 0.1)) {
            lanterns.push({
              x: lx,
              y: tierAt(g, lx, ly),
              z: ly,
              yaw: yaw + (side > 0 ? Math.PI : 0),
              sx: 1,
              sy: 1,
              sz: 1,
              tint: new THREE.Color(1, 1, 1),
            });
          }
        }
      } else if (t.w >= 6.0 && Math.hypot(t.x, t.y) < 62 && rnd() < 0.45) {
        const sx = t.x + fx * (t.d * 0.5 + 0.78) + rx * ((rnd() - 0.5) * (t.w * 0.32));
        const sy = t.y + fy * (t.d * 0.5 + 0.78) + ry * ((rnd() - 0.5) * (t.w * 0.32));
        if (!blocked(sx, sy, 0.15)) {
          stalls.push({
            x: sx,
            y: tierAt(g, sx, sy),
            z: sy,
            yaw,
            sx: 1.08,
            sy: 1.05,
            sz: 1.08,
            tint: stallTints[Math.floor(rnd() * stallTints.length)]!,
          });
        }
      }
    }

    // Dedicated bustling market stalls planned along the Plaza & Main Imperial Street
    for (const st of plan.stalls) {
      if (Math.hypot(st.x, st.y) > g.radius * 0.88 || blocked(st.x, st.y, 0.15)) continue;
      stalls.push({
        x: st.x,
        y: tierAt(g, st.x, st.y),
        z: st.y,
        yaw: -st.ang,
        sx: 1.12,
        sy: 1.06,
        sz: 1.12,
        tint: stallTints[Math.floor(rnd() * stallTints.length)]!,
      });
    }

    // 4. Bespoke street-corner, Market Square & Grand Boulevard lantern colonnades
    for (const [lx, ly, yaw] of plan.lanterns) {
      if (Math.hypot(lx, ly) > g.radius * 0.9 || blocked(lx, ly, 0.35)) continue;
      lanterns.push({
        x: lx,
        y: tierAt(g, lx, ly),
        z: ly,
        yaw,
        sx: 1,
        sy: 1,
        sz: 1,
        tint: new THREE.Color(1, 1, 1),
      });
    }

    // 5. Anchored overhead crimson lantern garlands across real street openings & Hutong avenues
    for (const al of plan.alleys) {
      if (Math.hypot(al.x, al.y) > g.radius * 0.88) continue;
      garlands.push({
        x: al.x,
        y: tierAt(g, al.x, al.y),
        z: al.y,
        yaw: -al.ang,
        sx: al.span,
        sy: 1,
        sz: 1,
        tint: new THREE.Color(1, 1, 1),
      });
    }

    const dummy = new THREE.Object3D();
    const build = (proto: VillageProto | null, list: StreetItem[], castShadow: boolean) => {
      if (!proto || !list.length) return;
      for (const part of proto.parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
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
      }
    };

    build(pack.cornerPier, piers, true);
    build(pack.clutter, clutters, true);
    build(pack.lanternPost, lanterns, true);
    build(pack.stall, stalls, true);
    build(pack.garland, garlands, true);
  }

  dispose() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    this.meshes.length = 0;
  }
}
