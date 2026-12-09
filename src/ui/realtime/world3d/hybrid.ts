// R5.10.13, the hybrid ground drawn (plan.md): the ground (rolling, stepped into terraces) as a smooth surface, and
// each model the rules placed (core/realtime/hybrid.ts) set where they stamped it, turned and scaled the same, so the
// rock a body stops at is the rock drawn. All of it through the clay (look.ts), merged a sector a mesh. When the rules break a model's rock (Jan: "make the asset split and crumble when they run out
// of hp"), it is taken out of its sector, split into fragments that tumble out and sink away, and a few stones are
// left where it stood.
import * as THREE from 'three';
import type { RtGround } from '../../../core/realtime/ground.ts';
import { mulberry32 } from '../../../core/rng.ts';
import type { RtProp } from '../../../core/realtime/hybrid.ts';
import { Buf, putPiece, topTone, type Piece } from './pieces.ts';
import { shapeOf } from './things.ts';

/**
 * How near each of the ground's cells is to rock (1 at a model's or a rock's foot, 0 from EDGE_REACH metres out): a
 * two-pass chamfer distance from every cell a model stands on (higher than the rolling floor) or a rock, pillar or tree
 * covers.
 */
export function edgeNearness(g: RtGround): Float32Array {
  const n = g.n;
  const far = 1e9;
  const d = new Float32Array(n * n).fill(far);
  const roll = g.roll!;
  for (let k = 0; k < n * n; k++) if (g.heights[k]! > roll[k]! + 0.5) d[k] = 0;
  for (const t of g.things) {
    const sh = shapeOf(t);
    if (sh !== 'rock' && sh !== 'pillar' && sh !== 'tree') continue;
    const r = Math.max(t.w, t.d) / 2;
    const i0 = Math.floor((t.x - r + g.half) / g.cell);
    const i1 = Math.floor((t.x + r + g.half) / g.cell);
    const j0 = Math.floor((t.y - r + g.half) / g.cell);
    const j1 = Math.floor((t.y + r + g.half) / g.cell);
    for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) d[j * n + i] = 0;
  }
  const D = Math.SQRT2;
  const relax = (k: number, o: number, w: number) => {
    if (d[o]! + w < d[k]!) d[k] = d[o]! + w;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (i > 0) relax(k, k - 1, 1);
      if (j > 0) {
        relax(k, k - n, 1);
        if (i > 0) relax(k, k - n - 1, D);
        if (i < n - 1) relax(k, k - n + 1, D);
      }
    }
  for (let j = n - 1; j >= 0; j--)
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      if (i < n - 1) relax(k, k + 1, 1);
      if (j < n - 1) {
        relax(k, k + n, 1);
        if (i < n - 1) relax(k, k + n + 1, D);
        if (i > 0) relax(k, k + n - 1, D);
      }
    }
  const out = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) out[k] = Math.max(0, 1 - (d[k]! * g.cell) / EDGE_REACH);
  return out;
}

/** Metres a sector of merged geometry is on a side (culled whole). */
const SECTOR = 32;
/** The floor's quads are this many of the rules' cells on a side. */
const FLOOR_STEP = 2;
/** Metres from rock over which the floor turns to the edge ground (paint.ts), full at the rock's foot. */
const EDGE_REACH = 3.5;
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
  tris = 0;
  /** Each sector's models, its mesh of them, and which sectors want building again. */
  private readonly bySector = new Map<string, RtProp[]>();
  private readonly meshes = new Map<string, THREE.Mesh>();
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
    this.buildFloor();
    for (const p of g.props ?? []) {
      if (!this.pieces.has(p.name)) continue;
      const id = sectorOf(p.x, p.y);
      this.bySector.set(id, [...(this.bySector.get(id) ?? []), p]);
      if (p.chunk !== undefined) this.byChunk.set(p.chunk, p);
      this.placed++;
    }
    for (const id of this.bySector.keys()) this.buildSector(id);
    this.seen = g.changed.length;
  }

  /** The floor: quads over the ground under the models, each corner's normal from its neighbours. Never changes. */
  private buildFloor() {
    const g = this.g;
    const roll = g.roll!;
    const n = g.n;
    const at = (i: number, j: number) => roll[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
    const bufs = new Map<string, Buf>();
    const edge = edgeNearness(g);
    const corner = (b: Buf, i: number, j: number) => {
      const x = -g.half + i * g.cell;
      const y = -g.half + j * g.cell;
      const h = at(i, j);
      const nx = at(i - 1, j) - at(i + 1, j);
      const ny = at(i, j - 1) - at(i, j + 1);
      const l = Math.hypot(nx, 2 * g.cell, ny);
      b.p.push(x, h, y);
      b.n.push(nx / l, (2 * g.cell) / l, ny / l);
      b.c.push(...topTone(h));
      // (the floor's cue: its nearness to rock, and y −1 marking it the floor for the paint)
      b.q.push(edge[Math.min(n - 1, j) * n + Math.min(n - 1, i)]!, -1, 0, 0);
    };
    const S = FLOOR_STEP;
    for (let j = 0; j < n; j += S)
      for (let i = 0; i < n; i += S) {
        const id = sectorOf(-g.half + (i + S / 2) * g.cell, -g.half + (j + S / 2) * g.cell);
        let b = bufs.get(id);
        if (!b) bufs.set(id, (b = new Buf()));
        const i1 = Math.min(n, i + S);
        const j1 = Math.min(n, j + S);
        corner(b, i, j);
        corner(b, i, j1);
        corner(b, i1, j);
        corner(b, i1, j);
        corner(b, i, j1);
        corner(b, i1, j1);
      }
    for (const b of bufs.values()) {
      const m = b.mesh(this.material);
      if (m) {
        this.group.add(m);
        this.tris += b.p.length / 9;
      }
    }
  }

  /** A sector's models, as they stand (a broken one left out), merged into one mesh in place of its last. */
  private buildSector(id: string) {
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
      this.group.add(m);
      this.meshes.set(id, m);
      this.tris += b.p.length / 9;
    }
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
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.group.clear();
  }
}

const sectorOf = (x: number, y: number) => `${Math.floor(x / SECTOR)},${Math.floor(y / SECTOR)}`;
