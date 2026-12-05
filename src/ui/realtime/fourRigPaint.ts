import { SideRig, type Point, type RigView } from './sideRig.ts';

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type RigAtlas = Record<RigView, Record<'head' | 'torso' | 'sleeve' | 'skirt', AtlasFrame>>;
const add = (p: Point, x: number, y: number): Point => ({ x: p.x + x, y: p.y + y });
type Context = CanvasRenderingContext2D;

/** Map a painted triangle onto three skin vertices. No whole-character image deformation. */
export function triangle(c: Context, image: CanvasImageSource, src: Point[], dst: Point[]) {
  const [a, b, d] = src as [Point, Point, Point];
  const [p, q, r] = dst as [Point, Point, Point];
  const den = a.x * (b.y - d.y) + b.x * (d.y - a.y) + d.x * (a.y - b.y);
  if (Math.abs(den) < 0.001) return;
  const solve = (v: number, w: number, z: number) => [
    (v * (b.y - d.y) + w * (d.y - a.y) + z * (a.y - b.y)) / den,
    (v * (d.x - b.x) + w * (a.x - d.x) + z * (b.x - a.x)) / den,
    (v * (b.x * d.y - d.x * b.y) + w * (d.x * a.y - a.x * d.y) + z * (a.x * b.y - b.x * a.y)) / den,
  ];
  const x = solve(p.x, q.x, r.x),
    y = solve(p.y, q.y, r.y);
  c.save();
  c.beginPath();
  c.moveTo(p.x, p.y);
  c.lineTo(q.x, q.y);
  c.lineTo(r.x, r.y);
  c.closePath();
  c.clip();
  c.transform(x[0]!, y[0]!, x[1]!, y[1]!, x[2]!, y[2]!);
  c.drawImage(image, 0, 0);
  c.restore();
}
function patch(c: Context, image: HTMLImageElement, f: AtlasFrame, q: Point[]) {
  const uv = [
    { x: f.x, y: f.y },
    { x: f.x + f.w, y: f.y },
    { x: f.x + f.w, y: f.y + f.h },
    { x: f.x, y: f.y + f.h },
  ];
  triangle(c, image, [uv[0]!, uv[1]!, uv[2]!], [q[0]!, q[1]!, q[2]!]);
  triangle(c, image, [uv[0]!, uv[2]!, uv[3]!], [q[0]!, q[2]!, q[3]!]);
}
function line(c: Context, points: Point[], color: string, width: number) {
  c.beginPath();
  points.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
function ellipse(c: Context, p: Point, rx: number, ry: number, color: string) {
  c.beginPath();
  c.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

/** Cloth links follow bone anchors with damped springs, at a fixed simulation step. */
export class FourRigPaint {
  private tail = Array.from({ length: 7 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }));
  private hem = Array.from({ length: 5 }, () => ({ x: 0, v: 0 }));
  private initialized = false;
  private trail: { x: number; y: number; life: number }[] = [];
  constructor(
    private image: HTMLImageElement,
    private atlas: RigAtlas,
  ) {}
  step(rig: SideRig, dt: number) {
    const pose = rig.pose();
    const root = add(pose.head, rig.view === 'west' ? 10 : -10, 7);
    let parent: Point = root;
    for (let i = 0; i < this.tail.length; i++) {
      const node = this.tail[i]!;
      if (!this.initialized) {
        node.x = root.x - i * 2;
        node.y = root.y + i * 7;
      }
      const target = { x: parent.x - rig.vx * 0.009, y: parent.y + 7 };
      node.vx += ((target.x - node.x) * 190 - node.vx * 19) * dt;
      node.vy += ((target.y - node.y) * 190 - node.vy * 19) * dt;
      node.x += node.vx * dt;
      node.y += node.vy * dt;
      const dx = node.x - parent.x,
        dy = node.y - parent.y,
        d = Math.hypot(dx, dy);
      if (d > 10) {
        node.x = parent.x + (dx / d) * 10;
        node.y = parent.y + (dy / d) * 10;
      }
      parent = node;
    }
    this.initialized = true;
    this.hem.forEach((n, i) => {
      const target =
        -rig.vx * 0.075 +
        Math.sin(rig.gait + i * 0.8) * Math.min(7, Math.hypot(rig.vx, rig.vy) * 0.03);
      n.v += ((target - n.x) * 85 - n.v * 13) * dt;
      n.x += n.v * dt;
    });
    this.trail = this.trail.filter((t) => (t.life -= dt) > 0);
    if (
      rig.dashTime > 0 &&
      (this.trail.length === 0 || this.trail[this.trail.length - 1]!.life < 0.12)
    )
      this.trail.push({ x: rig.x, y: rig.y, life: 0.16 });
  }
  draw(c: Context, rig: SideRig, scale: number, bones: boolean) {
    for (const t of this.trail) {
      c.save();
      c.globalAlpha = t.life * 0.45;
      c.translate(t.x - rig.x, t.y - rig.y);
      ellipse(c, { x: 0, y: -70 * scale }, 24 * scale, 70 * scale, '#91bfca');
      c.restore();
    }
    c.save();
    c.scale(scale, scale);
    const p = rig.pose(),
      art = this.atlas[rig.view];
    const broad = rig.view === 'south' || rig.view === 'north';
    ellipse(c, { x: 3, y: 4 }, 38, 10, '#0007');
    // Long hair and sash are linked chains, independent of the torso's rotation.
    const hair = [add(p.head, rig.view === 'west' ? 10 : -10, 7), ...this.tail];
    line(c, hair, '#10151c', 13);
    line(
      c,
      hair.map((n) => add(n, -2, 0)),
      '#30343b',
      3,
    );
    line(
      c,
      this.tail.slice(2).map((n) => add(n, broad ? -14 : -8, 66)),
      '#674344',
      5,
    );
    const leg = (i: 0 | 1) => {
      const hip = add(p.hip, i ? 7 : -7, 0);
      line(c, [hip, p.knees[i], p.feet[i]], '#1c2633', 12);
      line(c, [add(hip, -2, 0), add(p.knees[i], -2, 0), add(p.feet[i], -2, -5)], '#525c66', 2);
      const foot = p.feet[i];
      line(
        c,
        [
          add(foot, 0, -12),
          foot,
          add(foot, rig.view === 'west' ? -8 : rig.view === 'east' ? 8 : 2, 0),
        ],
        '#141c27',
        8,
      );
      line(c, [add(foot, -3, 3), add(foot, rig.view === 'west' ? -10 : 8, 3)], '#6c6b63', 1);
    };
    leg(0);
    leg(1);
    // Skirt skin: three rows of vertices, each influenced by hip and hem anchors.
    const topY = p.hip.y - 5;
    for (let col = 0; col < 4; col++)
      for (let row = 0; row < 3; row++) {
        const vertex = (i: number, j: number): Point => {
          const t = j / 3,
            spread = 16 + t * (broad ? 19 : 17);
          return {
            x: p.hip.x + ((i / 4) * 2 - 1) * spread + this.hem[i]!.x * t * t,
            y: topY + t * (88 - p.strike * 7) + Math.sin(i * 1.5 + rig.gait) * t * 2,
          };
        };
        patch(
          c,
          this.image,
          {
            x: art.skirt.x + (art.skirt.w * col) / 4,
            y: art.skirt.y + (art.skirt.h * row) / 3,
            w: art.skirt.w / 4,
            h: art.skirt.h / 3,
          },
          [vertex(col, row), vertex(col + 1, row), vertex(col + 1, row + 1), vertex(col, row + 1)],
        );
      }
    const sleeve = (i: 0 | 1) => {
      // Shared cross-sections keep the sleeve continuous around its elbow.
      const section = (t: number): [Point, Point] => {
        const a = p.shoulders[i],
          b = p.elbows[i],
          d = p.hands[i];
        const center = {
          x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * b.x + t * t * d.x,
          y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * b.y + t * t * d.y,
        };
        const dx = 2 * (1 - t) * (b.x - a.x) + 2 * t * (d.x - b.x),
          dy = 2 * (1 - t) * (b.y - a.y) + 2 * t * (d.y - b.y);
        const length = Math.max(0.01, Math.hypot(dx, dy)),
          nx = -dy / length,
          ny = dx / length;
        const width = 8 + 9 * t * t;
        return [
          add(center, nx * width, ny * width),
          add(center, -nx * width - rig.vx * 0.012 * t * t, -ny * width + 3 * t * t),
        ];
      };
      for (let j = 0; j < 6; j++) {
        const a = section(j / 6),
          b = section((j + 1) / 6);
        patch(
          c,
          this.image,
          {
            x: art.sleeve.x,
            y: art.sleeve.y + (art.sleeve.h * j) / 6,
            w: art.sleeve.w,
            h: art.sleeve.h / 6,
          },
          [a[0], a[1], b[1], b[0]],
        );
      }
      ellipse(c, add(p.hands[i], 0, 2), 3.3, 4.5, '#c3a891');
    };
    const sword = () => {
      const h = p.hands[1],
        a = p.sword;
      const along = (d: number, w = 0): Point => ({
        x: h.x + Math.cos(a) * d - Math.sin(a) * w,
        y: h.y + Math.sin(a) * d + Math.cos(a) * w,
      });
      if (p.strike > 0.05) {
        c.save();
        c.globalAlpha = p.strike * 0.65;
        c.beginPath();
        c.ellipse(h.x, h.y, 93, 68, a, -0.9, 0.8);
        c.strokeStyle = '#b9e3e0';
        c.lineWidth = 7;
        c.stroke();
        c.restore();
      }
      line(c, [along(-10), along(9)], '#5a3f31', 5);
      line(c, [along(9, -9), along(9, 9)], '#b89e63', 4);
      c.beginPath();
      [along(12, -3), along(79), along(12, 4)].forEach((v, i) =>
        i ? c.lineTo(v.x, v.y) : c.moveTo(v.x, v.y),
      );
      c.closePath();
      c.fillStyle = '#a7bec4';
      c.fill();
      line(c, [along(13, -2), along(77)], '#eef0dc', 1.4);
    };
    const swordBehind = rig.view === 'west' || rig.view === 'north';
    const nearArm = rig.view === 'west' ? 0 : 1;
    sleeve(nearArm === 0 ? 1 : 0);
    if (rig.view === 'north') {
      sleeve(1);
    }
    if (swordBehind) sword();
    const tw = broad ? 25 : 20;
    // A neck bridges the separately painted head and collar.
    line(c, [add(p.neck, 0, -22), add(p.neck, 0, 9)], '#b7a18c', 11);
    patch(c, this.image, art.torso, [
      add(p.neck, -tw, 1),
      add(p.neck, tw, 1),
      add(p.hip, 19, 6),
      add(p.hip, -19, 6),
    ]);
    if (rig.view !== 'north') sleeve(nearArm);
    if (!swordBehind) sword();
    const headW = broad ? 37 : 33,
      headH = 47;
    c.drawImage(
      this.image,
      art.head.x,
      art.head.y,
      art.head.w,
      art.head.h,
      p.head.x - headW / 2,
      p.head.y - 26,
      headW,
      headH,
    );
    if (bones) {
      const limbs = [
        [p.hip, p.chest, p.neck, p.head],
        [p.shoulders[0], p.elbows[0], p.hands[0]],
        [p.shoulders[1], p.elbows[1], p.hands[1]],
        [p.hip, p.knees[0], p.feet[0]],
        [p.hip, p.knees[1], p.feet[1]],
      ];
      limbs.forEach((b) => {
        line(c, b, '#69efc4', 1.3);
        b.forEach((v) => ellipse(c, v, 2.5, 2.5, '#f1d986'));
      });
    }
    c.restore();
  }
}
