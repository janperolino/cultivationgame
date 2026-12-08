// R5.10.13, the hybrid ground drawn (plan.md): the rolling ground as a smooth surface, and each model the rules
// placed (core/realtime/hybrid.ts) set where they stamped it, turned and scaled the same, so the rock a body stops at
// is the rock drawn. All of it through the look's rock material (or the clay), merged a sector a mesh, as the kit is.
import * as THREE from 'three';
import type { RtGround } from '../../../core/realtime/ground.ts';
import { Buf, putPiece, topTone, type Piece } from './kit.ts';

/** Metres a sector of merged geometry is on a side (culled whole). */
const SECTOR = 32;
/** The floor's quads are this many of the rules' cells on a side. */
const FLOOR_STEP = 2;

export class Hybrid3d {
  readonly group = new THREE.Group();
  /** No painted cards: the dressing is models here. */
  dress = new Float32Array(0);
  placed = 0;
  dressed = 0;
  tris = 0;
  private readonly bufs = new Map<string, Buf>();

  constructor(
    private readonly g: RtGround,
    private readonly material: THREE.Material,
    private readonly pieces: Map<string, Piece>,
  ) {
    this.build();
  }

  private buf(x: number, y: number): Buf {
    const id = `${Math.floor(x / SECTOR)},${Math.floor(y / SECTOR)}`;
    let b = this.bufs.get(id);
    if (!b) this.bufs.set(id, (b = new Buf()));
    return b;
  }

  private build() {
    const g = this.g;
    const roll = g.roll!;
    const n = g.n;
    const at = (i: number, j: number) => roll[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
    // the floor: quads over the rolling ground, each corner's normal from its neighbours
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
      b.q.push(0, 0, 0, 0);
    };
    const S = FLOOR_STEP;
    for (let j = 0; j < n; j += S)
      for (let i = 0; i < n; i += S) {
        const b = this.buf(-g.half + (i + S / 2) * g.cell, -g.half + (j + S / 2) * g.cell);
        const i1 = Math.min(n, i + S);
        const j1 = Math.min(n, j + S);
        corner(b, i, j);
        corner(b, i, j1);
        corner(b, i1, j);
        corner(b, i1, j);
        corner(b, i, j1);
        corner(b, i1, j1);
      }
    // the models, each where the rules stamped it
    for (const p of g.props ?? []) {
      const piece = this.pieces.get(p.name);
      if (!piece) continue;
      putPiece(this.buf(p.x, p.y), piece, p.x, p.y, p.z, p.yaw, [p.s, p.s, p.s], true);
      this.placed++;
      if (p.layer !== 'rim' && p.layer !== 'ring') this.dressed++;
    }
    for (const b of this.bufs.values()) {
      const m = b.mesh(this.material);
      if (m) {
        this.group.add(m);
        this.tris += b.p.length / 9;
      }
    }
    this.bufs.clear();
  }

  /** Nothing on the hybrid breaks yet (its models are solid rock). */
  sync() {}

  dispose() {
    for (const o of this.group.children) (o as THREE.Mesh).geometry?.dispose();
    this.group.clear();
  }
}
