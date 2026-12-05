import type { Point } from './sideRig.ts';
export type RobeLeg = Point & { dx: number; dy: number };

/** A waist-pinned sheet, simulated independently from the leg skeleton in local metres/pixels. */
export class RobeCloth {
  readonly columns = 6;
  readonly rows = 8;
  readonly nodes: (Point & { vx: number; vy: number })[];
  constructor(
    readonly left: number,
    readonly top: number,
    readonly width: number,
    readonly height: number,
  ) {
    this.nodes = Array.from({ length: (this.columns + 1) * (this.rows + 1) }, (_, i) => ({
      x: left + ((i % (this.columns + 1)) / this.columns) * width,
      y: top + (Math.floor(i / (this.columns + 1)) / this.rows) * height,
      vx: 0,
      vy: 0,
    }));
  }
  at(col: number, row: number) {
    return this.nodes[row * (this.columns + 1) + col]!;
  }
  step(dt: number, waist: Point, velocity: Point, legs: readonly RobeLeg[]) {
    for (let row = 0; row <= this.rows; row++)
      for (let col = 0; col <= this.columns; col++) {
        const n = this.at(col, row),
          t = row / this.rows;
        const rx = this.left + (col / this.columns) * this.width;
        const ry = this.top + t * this.height;
        if (row === 0) {
          n.x = rx + waist.x;
          n.y = ry + waist.y;
          n.vx = n.vy = 0;
          continue;
        }
        // A moving shin pushes the panel in front of it. The damped hem catches up after a reversal.
        let kick = 0,
          lift = 0;
        for (const leg of legs) {
          const influence = Math.exp(-(((rx - leg.x) / 22) ** 2)) * t * t;
          kick += leg.dx * influence * 0.4;
          lift += Math.min(0, leg.dy) * influence * 0.2;
        }
        const tx = rx + waist.x - velocity.x * 0.027 * t * t + kick;
        const ty = ry + waist.y + lift - velocity.y * 0.007 * t * t;
        n.vx += ((tx - n.x) * 75 - n.vx * 14) * dt;
        n.vy += ((ty - n.y) * 90 - n.vy * 15) * dt;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        // Inextensible-ish vertical links retain the painted panel's length.
        const parent = this.at(col, row - 1),
          dx = n.x - parent.x,
          dy = n.y - parent.y,
          d = Math.hypot(dx, dy);
        const limit = (this.height / this.rows) * 1.12;
        if (d > limit) {
          n.x = parent.x + (dx / d) * limit;
          n.y = parent.y + (dy / d) * limit;
        }
      }
  }
}
