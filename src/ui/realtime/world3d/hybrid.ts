// R5.10.13, the hybrid ground drawn (plan.md): the ground (rolling, stepped into terraces) as a smooth surface, and
// each model the rules placed (core/realtime/hybrid.ts) set where they stamped it, turned and scaled the same, so the
// rock a body stops at is the rock drawn. All of it through the clay (look.ts), merged a sector a mesh. When the rules break a model's rock (Jan: "make the asset split and crumble when they run out
// of hp"), it is taken out of its sector, split into fragments that tumble out and sink away, and a few stones are
// left where it stood.
//
// Only the sectors near the view are built and in the scene (`show`): a high realm's arena is thousands of sectors,
// and three.js walks and culls every object in the scene for each of a frame's passes (the shadow, the view, the two
// ghosts), so a Core Formation arena spent most of its frame on rock it never drew, and building all of it took most
// of a minute at the start. A sector is built the first time the view comes near it, and kept.
import * as THREE from 'three';
import type { RtGround } from '../../../core/realtime/ground.ts';
import { mulberry32 } from '../../../core/rng.ts';
import type { RtProp } from '../../../core/realtime/hybrid.ts';
import { Buf, lowPiece, putPiece, topTone, type Piece } from './pieces.ts';

/** Metres a sector of merged geometry is on a side (culled whole). */
const SECTOR = 32;
/** The floor's quads are this many of the rules' cells on a side. */
const FLOOR_STEP = 2;
/**
 * A crumble: how many fragments a model splits into (by its size), how fast they fly out and up (metres a second),
 * gravity, how long they lie before sinking, and how long the sinking takes (seconds); the stones left behind.
 */
const CRUMBLE = { least: 4, most: 9, out: [3, 7], up: [4, 8], gravity: 22, lie: 1.6, sink: 1.2, stones: [3, 6] } as const;
/** What a broken model leaves (its rules' rubble drawn): small stones, if the ground's models include them. */
const RUBBLE = ['Rock_3_A', 'Rock_3_B', 'Rock_3_C', 'Rock_3_D', 'Rock_3_E', 'Rock_3_F'];

interface Fragment {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
  /** When it came to rest (seconds of its own), or null while it flies. */
  lay: number | null;
}

export class Hybrid3d {
  readonly group = new THREE.Group();
  placed = 0;
  /** The triangles of the sectors built so far. */
  tris = 0;
  /** Each sector's models, and its mesh of them once built. */
  private readonly bySector = new Map<string, RtProp[]>();
  private readonly meshes = new Map<string, THREE.Mesh>();
  /** 2026-12-11: each sector's models as the plainer ones drawn far out (pieces.ts lowPiece), once built. */
  private readonly farMeshes = new Map<string, THREE.Mesh>();
  /** Zoomed far out (world.ts FAR): the sectors drawn with their plainer models where built. */
  private far = false;
  /** Each sector's floor quads (their first cells, i and j in pairs), and its floor's mesh once built. */
  private readonly floorQuads = new Map<string, number[]>();
  private readonly floors = new Map<string, THREE.Mesh | null>();
  /** The sectors in the scene now (`show`), and the range of sectors they were shown for. */
  private readonly shown = new Set<string>();
  private range = '';
  private readonly byChunk = new Map<number, RtProp>();
  /** How many of the rules' changed chunks the view is up to. */
  private seen = 0;
  private readonly fragments: Fragment[] = [];
  private readonly fragmentGroup = new THREE.Group();

  constructor(
    private readonly g: RtGround,
    private readonly material: THREE.Material,
    private readonly pieces: Map<string, Piece>,
  ) {
    this.group.add(this.fragmentGroup);
    const S = FLOOR_STEP;
    for (let j = 0; j < g.n; j += S)
      for (let i = 0; i < g.n; i += S) {
        const id = sectorOf(-g.half + (i + S / 2) * g.cell, -g.half + (j + S / 2) * g.cell);
        const q = this.floorQuads.get(id);
        if (q) q.push(i, j);
        else this.floorQuads.set(id, [i, j]);
      }
    for (const p of g.props ?? []) {
      if (!this.pieces.has(p.name)) continue;
      const id = sectorOf(p.x, p.y);
      const list = this.bySector.get(id);
      if (list) list.push(p);
      else this.bySector.set(id, [p]);
      if (p.chunk !== undefined) this.byChunk.set(p.chunk, p);
      this.placed++;
    }
    this.seen = g.changed.length;
  }

  /**
   * The sectors over the map's rectangle x0..x1, y0..y1 (metres) in the scene, each built if it wasn't, and the rest
   * taken out. Returns whether any was built now (what the scene can show grew).
   */
  show(x0: number, y0: number, x1: number, y1: number, most = Infinity): boolean {
    const [a0, b0] = sectorIx(x0, y0);
    const [a1, b1] = sectorIx(x1, y1);
    const range = `${a0},${b0},${a1},${b1}`;
    if (range === this.range) return false;
    const want = new Set<string>();
    const unbuilt: [string, number][] = [];
    const ma = (a0 + a1) / 2;
    const mb = (b0 + b1) / 2;
    for (let b = b0; b <= b1; b++)
      for (let a = a0; a <= a1; a++) {
        const id = `${a},${b}`;
        if (!this.floorQuads.has(id) && !this.bySector.has(id)) continue;
        want.add(id);
        if (!this.floors.has(id)) unbuilt.push([id, (a - ma) ** 2 + (b - mb) ** 2]);
      }
    // (2026-12-11, zoomed out: a zoom out or a fast glide over new ground asked for dozens of sectors in one frame,
    // each merged on the page's thread. At most `most` are built a call, the middle's first; the range is kept only
    // once all are, so the next call builds on. The box reaches past the view, so the edge's come in unseen.)
    unbuilt.sort((p, q) => p[1] - q[1]);
    const now = unbuilt.slice(0, most);
    for (const [id] of now) {
      this.buildFloor(id);
      this.buildSector(id, true);
    }
    // (far out, the plainer models of the built sectors, in the budget left; a sector shows its own till they are)
    const plain: [string, number][] = [];
    if (this.far)
      for (const id of want)
        if (this.meshes.has(id) && !this.farMeshes.has(id)) {
          const [a, b] = id.split(',').map(Number) as [number, number];
          plain.push([id, (a - ma) ** 2 + (b - mb) ** 2]);
        }
    plain.sort((p, q) => p[1] - q[1]);
    const plainNow = plain.slice(0, Math.max(0, most - now.length));
    for (const [id] of plainNow) {
      this.buildFar(id);
      if (this.shown.has(id)) {
        this.attach(id, false);
        this.attach(id, true);
      }
    }
    if (now.length === unbuilt.length && plainNow.length === plain.length) this.range = range;
    for (const id of [...this.shown]) if (!want.has(id)) this.attach(id, false);
    for (const id of want) if (!this.shown.has(id) && this.floors.has(id)) this.attach(id, true);
    return now.length > 0;
  }

  /**
   * 2026-12-11, zoomed out: far out (world.ts FAR), each sector in view drawn with its plainer models (lowPiece), built
   * a few a frame by `show`; back in, its own. `&lod=0` leaves it off, as the rest of FAR.
   */
  setFar(far: boolean) {
    if (far === this.far) return;
    this.far = far;
    this.range = '';
    for (const id of [...this.shown]) {
      this.attach(id, false);
      this.attach(id, true);
    }
  }

  /** The rock drawn for a sector now: far out its plainer models where built, else its own. */
  private rockOf(id: string): THREE.Mesh | undefined {
    return (this.far && this.farMeshes.get(id)) || this.meshes.get(id);
  }

  /** Whether every sector over the rectangle (metres) is built: show() has caught up. */
  builtOver(x0: number, y0: number, x1: number, y1: number): boolean {
    const [a0, b0] = sectorIx(x0, y0);
    const [a1, b1] = sectorIx(x1, y1);
    for (let b = b0; b <= b1; b++)
      for (let a = a0; a <= a1; a++) {
        const id = `${a},${b}`;
        if ((this.floorQuads.has(id) || this.bySector.has(id)) && !this.floors.has(id)) return false;
      }
    return true;
  }

  /** Puts a built sector's floor and models in the scene, or takes them out. */
  private attach(id: string, on: boolean) {
    for (const m of on ? [this.floors.get(id), this.rockOf(id)] : [this.floors.get(id), this.meshes.get(id), this.farMeshes.get(id)]) {
      if (!m) continue;
      if (on) this.group.add(m);
      else this.group.remove(m);
    }
    if (on) this.shown.add(id);
    else this.shown.delete(id);
  }

  /** A sector's floor: quads over the ground under the models, each corner's normal from its neighbours. Never changes. */
  private buildFloor(id: string) {
    const g = this.g;
    const roll = g.roll!;
    const n = g.n;
    const at = (i: number, j: number) => roll[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
    const b = new Buf();
    const corner = (i: number, j: number) => {
      const x = -g.half + i * g.cell;
      const y = -g.half + j * g.cell;
      const h = at(i, j);
      const nx = at(i - 1, j) - at(i + 1, j);
      const ny = at(i, j - 1) - at(i, j + 1);
      const l = Math.hypot(nx, 2 * g.cell, ny);
      b.p.push(x, h, y);
      b.n.push(nx / l, (2 * g.cell) / l, ny / l);
      b.c.push(...topTone(h));
      // vCue.w = -1 marks the rolling ground floor mesh so the painterly shader never mistakes elevated hills for rock tops
      b.q.push(0, 0, 0, -1);
    };
    const S = FLOOR_STEP;
    const quads = this.floorQuads.get(id) ?? [];
    for (let q = 0; q < quads.length; q += 2) {
      const i = quads[q]!;
      const j = quads[q + 1]!;
      const i1 = Math.min(n, i + S);
      const j1 = Math.min(n, j + S);
      corner(i, j);
      corner(i, j1);
      corner(i1, j);
      corner(i1, j);
      corner(i, j1);
      corner(i1, j1);
    }
    const m = b.mesh(this.material);
    this.floors.set(id, m);
    if (m) this.tris += b.p.length / 9;
  }

  /**
   * A sector's models, as they stand (a broken one left out), merged into one mesh in place of its last. One not yet
   * built waits till the view comes near it (`first`: that build).
   */
  private buildSector(id: string, first = false) {
    if (!first && !this.floors.has(id)) return;
    const old = this.meshes.get(id);
    if (old) {
      this.tris -= (old.geometry.getAttribute('position').count ?? 0) / 3;
      this.group.remove(old);
      old.geometry.dispose();
      this.meshes.delete(id);
    }
    const b = new Buf();
    for (const p of this.bySector.get(id) ?? []) {
      if (p.chunk !== undefined && this.g.chunks[p.chunk]?.broken) continue;
      putPiece(b, this.pieces.get(p.name)!, p.x, p.y, p.z, p.yaw, [p.sx, p.s, p.sz], true);
    }
    const m = b.mesh(this.material);
    if (m) {
      this.meshes.set(id, m);
      this.tris += b.p.length / 9;
    }
    // (its plainer models too, if they were built or it is drawn far out now: a broken rock goes from both)
    if (this.farMeshes.has(id) || (this.far && this.shown.has(id))) this.buildFar(id);
    if (this.shown.has(id)) {
      this.attach(id, false);
      this.attach(id, true);
    }
  }

  /** A sector's models as the plainer ones (lowPiece), merged into one mesh in place of its last. */
  private buildFar(id: string) {
    const old = this.farMeshes.get(id);
    if (old) {
      this.group.remove(old);
      old.geometry.dispose();
      this.farMeshes.delete(id);
    }
    const b = new Buf();
    for (const p of this.bySector.get(id) ?? []) {
      if (p.chunk !== undefined && this.g.chunks[p.chunk]?.broken) continue;
      putPiece(b, lowPiece(this.pieces.get(p.name)!), p.x, p.y, p.z, p.yaw, [p.sx, p.s, p.sz], true);
    }
    const m = b.mesh(this.material);
    if (m) this.farMeshes.set(id, m);
  }


  /** Brings the models up to the rules: each one broken since the last call crumbles, and its sector is built again.
   *  Returns the models that crumbled now (for their dust: world.ts). */
  sync(): RtProp[] {
    const g = this.g;
    const dirty = new Set<string>();
    const fell: RtProp[] = [];
    while (this.seen < g.changed.length) {
      const id = g.changed[this.seen++]!;
      const p = this.byChunk.get(id);
      if (!p || !g.chunks[id]!.broken || (p as { crumbled?: boolean }).crumbled) continue;
      (p as { crumbled?: boolean }).crumbled = true;
      this.crumble(p);
      fell.push(p);
      const sec = sectorOf(p.x, p.y);
      dirty.add(sec);
      // what it leaves: a few stones where it stood, at the ground's height there now
      const rnd = mulberry32(id * 7919 + 17);
      const many = CRUMBLE.stones[0] + Math.floor(rnd() * (CRUMBLE.stones[1] - CRUMBLE.stones[0] + 1));
      const names = RUBBLE.filter((n) => this.pieces.has(n));
      for (let i = 0; names.length && i < many; i++) {
        const a = rnd() * Math.PI * 2;
        const d = rnd() * p.r * 0.6;
        const x = p.x + Math.cos(a) * d;
        const y = p.y + Math.sin(a) * d;
        const k = Math.floor((y + g.half) / g.cell) * g.n + Math.floor((x + g.half) / g.cell);
        const s = Math.min(1.2, (p.top - p.z) * 0.12) * (0.5 + rnd() * 0.6);
        const stone: RtProp = { layer: 'rubble', name: names[Math.floor(rnd() * names.length)]!, x, y, z: (g.heights[k] ?? 0) - 0.05, yaw: rnd() * 6.28, s, sx: s, sz: s, r: s, top: 0, tough: 1, solid: true };
        const ss = sectorOf(x, y);
        this.bySector.set(ss, [...(this.bySector.get(ss) ?? []), stone]);
        dirty.add(ss);
      }
    }
    for (const id of dirty) this.buildSector(id);
    return fell;
  }

  /** Splits a model into fragments (its triangles gathered round a few seeds), each flying out from its middle. */
  private crumble(p: RtProp) {
    const piece = this.pieces.get(p.name);
    if (!piece) return;
    const b = new Buf();
    putPiece(b, piece, p.x, p.y, p.z, p.yaw, [p.sx, p.s, p.sz], true);
    const tris = b.p.length / 9;
    if (!tris) return;
    const rnd = mulberry32((p.chunk ?? 0) * 104729 + 3);
    const size = p.top - p.z;
    const k = Math.max(CRUMBLE.least, Math.min(CRUMBLE.most, Math.round(2 + size)));
    // the seeds: triangles' middles picked at random; each triangle goes to the nearest
    const mid = (t: number) => [(b.p[t * 9]! + b.p[t * 9 + 3]! + b.p[t * 9 + 6]!) / 3, (b.p[t * 9 + 1]! + b.p[t * 9 + 4]! + b.p[t * 9 + 7]!) / 3, (b.p[t * 9 + 2]! + b.p[t * 9 + 5]! + b.p[t * 9 + 8]!) / 3] as const;
    const seeds = Array.from({ length: k }, () => mid(Math.floor(rnd() * tris)));
    const parts = seeds.map(() => new Buf());
    for (let t = 0; t < tris; t++) {
      const [mx, my, mz] = mid(t);
      let best = 0;
      let bd = Infinity;
      seeds.forEach(([sx, sy, sz], i) => {
        const d = (sx - mx) ** 2 + (sy - my) ** 2 + (sz - mz) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      const q = parts[best]!;
      for (let v = 0; v < 3; v++) {
        const o = t * 3 + v;
        q.p.push(b.p[o * 3]!, b.p[o * 3 + 1]!, b.p[o * 3 + 2]!);
        q.n.push(b.n[o * 3]!, b.n[o * 3 + 1]!, b.n[o * 3 + 2]!);
        q.c.push(b.c[o * 3]!, b.c[o * 3 + 1]!, b.c[o * 3 + 2]!);
        q.q.push(b.q[o * 4]!, b.q[o * 4 + 1]!, b.q[o * 4 + 2]!, b.q[o * 4 + 3]!);
      }
    }
    const cx = p.x;
    const cy = p.y;
    for (const q of parts) {
      if (!q.p.length) continue;
      // each fragment about its own middle, so it can tumble
      let ax = 0;
      let ay = 0;
      let az = 0;
      const nv = q.p.length / 3;
      for (let i = 0; i < q.p.length; i += 3) {
        ax += q.p[i]!;
        ay += q.p[i + 1]!;
        az += q.p[i + 2]!;
      }
      ax /= nv;
      ay /= nv;
      az /= nv;
      for (let i = 0; i < q.p.length; i += 3) {
        q.p[i] = q.p[i]! - ax;
        q.p[i + 1] = q.p[i + 1]! - ay;
        q.p[i + 2] = q.p[i + 2]! - az;
      }
      const m = q.mesh(this.material);
      if (!m) continue;
      m.matrixAutoUpdate = true;
      m.position.set(ax, ay, az);
      const ox = ax - cx;
      const oz = az - cy;
      const ol = Math.hypot(ox, oz) || 1;
      const out = CRUMBLE.out[0] + rnd() * (CRUMBLE.out[1] - CRUMBLE.out[0]);
      const up = CRUMBLE.up[0] + rnd() * (CRUMBLE.up[1] - CRUMBLE.up[0]);
      this.fragmentGroup.add(m);
      this.fragments.push({
        mesh: m,
        v: new THREE.Vector3((ox / ol) * out, up, (oz / ol) * out),
        spin: new THREE.Vector3(rnd() * 4 - 2, rnd() * 4 - 2, rnd() * 4 - 2),
        t: 0,
        lay: null,
      });
    }
  }

  /** The ground's height under a point now (metres): a fragment lands on what is there, the floor below a ledge too. */
  private groundAt(x: number, y: number): number {
    const g = this.g;
    const i = Math.floor((x + g.half) / g.cell);
    const j = Math.floor((y + g.half) / g.cell);
    return i < 0 || j < 0 || i >= g.n || j >= g.n ? 0 : g.heights[j * g.n + i]!;
  }

  /** Moves the fragments on: they fly, tumble off what they land on, lie a moment, and sink away. */
  tick(dt: number) {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const f = this.fragments[i]!;
      f.t += dt;
      const m = f.mesh;
      const floor = this.groundAt(m.position.x, m.position.z) + 0.2;
      if (f.lay === null) {
        f.v.y -= CRUMBLE.gravity * dt;
        m.position.addScaledVector(f.v, dt);
        m.rotation.x += f.spin.x * dt;
        m.rotation.y += f.spin.y * dt;
        m.rotation.z += f.spin.z * dt;
        const under = this.groundAt(m.position.x, m.position.z) + 0.2;
        if (m.position.y <= under && f.v.y <= 0) {
          m.position.y = under;
          // (a bounce, once, then it rests)
          if (f.v.y < -6) f.v.set(f.v.x * 0.4, -f.v.y * 0.3, f.v.z * 0.4);
          else f.lay = f.t;
        }
      } else {
        const since = f.t - f.lay;
        if (since > CRUMBLE.lie) {
          const k = Math.min(1, (since - CRUMBLE.lie) / CRUMBLE.sink);
          m.scale.setScalar(1 - 0.6 * k);
          m.position.y = floor - k * 1.2;
          if (k >= 1) {
            this.fragmentGroup.remove(m);
            m.geometry.dispose();
            this.fragments.splice(i, 1);
          }
        }
      }
    }
  }

  dispose() {
    // (the built sectors out of the scene too)
    for (const id of [...this.shown]) this.attach(id, false);
    for (const m of [...this.floors.values(), ...this.meshes.values(), ...this.farMeshes.values()]) m?.geometry.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.group.clear();
  }
}

const sectorIx = (x: number, y: number) => [Math.floor(x / SECTOR), Math.floor(y / SECTOR)] as const;
const sectorOf = (x: number, y: number) => `${Math.floor(x / SECTOR)},${Math.floor(y / SECTOR)}`;
