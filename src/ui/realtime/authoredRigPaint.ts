// Cut whole paintings into overlapping layers in their original coordinates.
// Rest-pose bones are measured on the drawing; no part is stretched to an invented body.
import { elbow, type Point, type RigView, type SideRig } from './sideRig.ts';
import { triangle } from './fourRigPaint.ts';
import { RobeCloth } from './robeCloth.ts';

type Ctx = CanvasRenderingContext2D;
type Pair = [Point, Point];
type RawPoint = [number, number];
const SCALE = 0.24;
const p = (x: number, y: number): Point => ({ x, y });
const add = (a: Point, b: Point): Point => p(a.x + b.x, a.y + b.y);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const ease = (v: number) => {
  v = Math.max(0, Math.min(1, v));
  return v * v * (3 - 2 * v);
};
interface ViewSpec {
  crop: [number, number];
  root: number;
  hip: RawPoint;
  neck: RawPoint;
  head: RawPoint;
  shoulders: [RawPoint, RawPoint];
  elbows: [RawPoint, RawPoint];
  hands: [RawPoint, RawPoint];
  knees: [RawPoint, RawPoint];
  feet: [RawPoint, RawPoint];
  arms: RawPoint[][];
}
const frontArm: RawPoint[] = [
  [112, 209],
  [148, 210],
  [161, 295],
  [143, 366],
  [139, 447],
  [129, 504],
  [127, 590],
  [75, 590],
  [65, 506],
  [55, 438],
  [57, 350],
  [78, 280],
];
const backArm: RawPoint[] = [
  [485, 208],
  [518, 216],
  [529, 295],
  [517, 380],
  [514, 450],
  [510, 510],
  [514, 585],
  [470, 585],
  [463, 519],
  [450, 441],
  [452, 351],
  [468, 280],
];
const profileArm: RawPoint[] = [
  [975, 213],
  [1025, 225],
  [1034, 348],
  [1020, 431],
  [1005, 485],
  [992, 590],
  [938, 590],
  [938, 535],
  [948, 481],
  [945, 443],
  [953, 352],
  [947, 281],
];
const SPECS: Record<RigView, ViewSpec> = {
  south: {
    crop: [40, 415],
    root: 231,
    hip: [231, 410],
    neck: [230, 180],
    head: [230, 105],
    shoulders: [
      [332, 224],
      [130, 224],
    ],
    elbows: [
      [370, 365],
      [100, 365],
    ],
    hands: [
      [370, 542],
      [100, 542],
    ],
    knees: [
      [302, 800],
      [159, 800],
    ],
    feet: [
      [311, 983],
      [149, 983],
    ],
    arms: [frontArm.map(([x, y]) => [465 - x, y]), frontArm],
  },
  north: {
    crop: [420, 800],
    root: 590,
    hip: [590, 410],
    neck: [590, 179],
    head: [590, 105],
    shoulders: [
      [478, 224],
      [700, 224],
    ],
    elbows: [
      [464, 370],
      [716, 370],
    ],
    hands: [
      [469, 542],
      [715, 542],
    ],
    knees: [
      [528, 800],
      [658, 800],
    ],
    feet: [
      [522, 983],
      [664, 983],
    ],
    arms: [backArm.map(([x, y]) => [x - 20, y]), backArm.map(([x, y]) => [1200 - x, y])],
  },
  west: {
    crop: [815, 1130],
    root: 975,
    hip: [975, 410],
    neck: [956, 178],
    head: [952, 105],
    shoulders: [
      [992, 231],
      [992, 231],
    ],
    elbows: [
      [987, 368],
      [987, 368],
    ],
    hands: [
      [961, 541],
      [961, 541],
    ],
    knees: [
      [969, 800],
      [981, 800],
    ],
    feet: [
      [968, 983],
      [980, 983],
    ],
    arms: [profileArm, profileArm],
  },
  east: {
    crop: [1150, 1485],
    root: 1315,
    hip: [1315, 410],
    neck: [1328, 178],
    head: [1340, 105],
    shoulders: [
      [1307, 231],
      [1307, 231],
    ],
    elbows: [
      [1308, 368],
      [1308, 368],
    ],
    hands: [
      [1343, 541],
      [1343, 541],
    ],
    knees: [
      [1315, 800],
      [1330, 800],
    ],
    feet: [
      [1314, 983],
      [1336, 983],
    ],
    arms: [profileArm.map(([x, y]) => [2300 - x, y]), profileArm.map(([x, y]) => [2300 - x, y])],
  },
};
interface BodyPose {
  hip: Point;
  neck: Point;
  head: Point;
  shoulders: Pair;
  elbows: Pair;
  hands: Pair;
  knees: Pair;
  feet: Pair;
  torso: Point;
  sword: number;
}
class PaintedView {
  readonly origin: Point;
  readonly width: number;
  readonly height = 1024 * SCALE;
  readonly rest: BodyPose;
  readonly cloth: RobeCloth;
  readonly full: HTMLCanvasElement;
  readonly body: HTMLCanvasElement;
  readonly head: HTMLCanvasElement;
  readonly robe: HTMLCanvasElement;
  readonly arms: [HTMLCanvasElement, HTMLCanvasElement];
  readonly legs: [HTMLCanvasElement, HTMLCanvasElement];
  constructor(
    image: HTMLImageElement,
    trousers: HTMLImageElement,
    readonly view: RigView,
  ) {
    const s = SPECS[view],
      x0 = s.crop[0];
    this.width = (s.crop[1] - x0) * SCALE;
    this.origin = p((x0 - s.root) * SCALE, -1015 * SCALE);
    const local = ([x, y]: RawPoint) => p((x - s.root) * SCALE, (y - 1015) * SCALE);
    this.rest = {
      hip: local(s.hip),
      neck: local(s.neck),
      head: local(s.head),
      shoulders: s.shoulders.map(local) as Pair,
      elbows: s.elbows.map(local) as Pair,
      hands: s.hands.map(local) as Pair,
      knees: s.knees.map(local) as Pair,
      feet: s.feet.map(local) as Pair,
      torso: p(0, 0),
      sword: 0,
    };
    const make = () => {
      const c = document.createElement('canvas');
      c.width = Math.ceil(this.width * 2);
      c.height = Math.ceil(this.height * 2);
      return c;
    };
    const path = (c: Ctx, points: RawPoint[]) => {
      c.beginPath();
      points.forEach(([x, y], i) =>
        i
          ? c.lineTo((x - x0) * SCALE * 2, y * SCALE * 2)
          : c.moveTo((x - x0) * SCALE * 2, y * SCALE * 2),
      );
      c.closePath();
    };
    this.full = make();
    this.full
      .getContext('2d')!
      .drawImage(image, x0, 0, s.crop[1] - x0, 1024, 0, 0, this.full.width, this.full.height);
    this.arms = s.arms.map((poly) => {
      const a = make(),
        c = a.getContext('2d')!;
      path(c, poly);
      c.clip();
      c.drawImage(this.full, 0, 0);
      return a;
    }) as [HTMLCanvasElement, HTMLCanvasElement];
    const center = make(),
      ctx = center.getContext('2d')!;
    ctx.drawImage(this.full, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    s.arms.forEach((poly) => {
      path(ctx, poly);
      ctx.fill();
    });
    const slice = (top: number, bottom: number) => {
      const a = make(),
        c = a.getContext('2d')!;
      c.beginPath();
      c.rect(0, top * SCALE * 2, a.width, (bottom - top) * SCALE * 2);
      c.clip();
      c.drawImage(center, 0, 0);
      return a;
    };
    this.head = slice(0, 185);
    this.body = slice(184, 415);
    this.robe = slice(410, 869);
    this.legs = [0, 1].map((i) => {
      const a = make(),
        c = a.getContext('2d')!;
      const broad = view === 'south' || view === 'north';
      const split = (s.root - x0) * SCALE * 2;
      const rightHalf = view === 'south' ? i === 0 : i === 1;
      c.beginPath();
      c.rect(
        broad && rightHalf ? split : 0,
        410 * SCALE * 2,
        broad ? (rightHalf ? a.width - split : split) : a.width,
        a.height,
      );
      c.clip();
      c.drawImage(trousers, x0, 0, s.crop[1] - x0, 1024, 0, 0, a.width, a.height);
      return a;
    }) as [HTMLCanvasElement, HTMLCanvasElement];
    this.cloth = new RobeCloth(
      this.origin.x,
      (410 - 1015) * SCALE,
      this.width,
      (869 - 410) * SCALE,
    );
  }
  pose(rig: SideRig): BodyPose {
    const r = this.rest,
      moving = Math.min(1, Math.hypot(rig.vx, rig.vy) / 85),
      phase = rig.combo >= 0 ? rig.elapsed / [0.54, 0.58, 0.76][rig.combo]! : 0;
    const cut = ease((phase - 0.3) / 0.19),
      recover = ease((phase - 0.58) / 0.42),
      drive = cut * (1 - recover),
      wind = rig.combo >= 0 ? ease(phase / 0.3) * (1 - cut) : 0;
    const broad = this.view === 'south' || this.view === 'north',
      f = this.view === 'west' ? -1 : 1;
    const torso = p(
      (rig.vx / 190) * 3 + f * drive * 9 - f * wind * 3,
      Math.sin(rig.time * 2) * 0.35 -
        Math.abs(Math.sin(rig.gait)) * moving * 1.5 +
        (rig.dashTime > 0 ? 7 : 0),
    );
    const clone = (a: Point) => add(a, torso);
    const pose: BodyPose = {
      hip: clone(r.hip),
      neck: clone(r.neck),
      head: clone(r.head),
      shoulders: r.shoulders.map(clone) as Pair,
      elbows: r.elbows.map(clone) as Pair,
      hands: r.hands.map(clone) as Pair,
      knees: r.knees.map((a) => ({ ...a })) as Pair,
      feet: r.feet.map((a) => ({ ...a })) as Pair,
      torso,
      sword: 1.5,
    };
    for (let i = 0; i < 2; i++) {
      const wave = Math.sin(rig.gait + i * Math.PI),
        lift = Math.max(0, Math.cos(rig.gait + i * Math.PI));
      pose.feet[i]!.x += broad ? wave * moving * 2 : wave * moving * 22;
      pose.feet[i]!.y -= lift * moving * (broad ? 9 : 13);
      pose.knees[i]!.x += broad ? wave * moving : wave * moving * 9;
      pose.knees[i]!.y -= lift * moving * 4;
      pose.hands[i]!.x += wave * moving * (broad ? 1 : 8);
      pose.hands[i]!.y += wave * moving * (broad ? 5 : 2);
      if (rig.dashTime > 0) {
        pose.hands[i]!.x -= f * 27;
        pose.hands[i]!.y -= 14;
      }
      if (rig.combo >= 0 && i === 1) {
        const a = rig.combo === 1 ? 1.6 - cut * 2.8 : -2.4 + cut * 3.4;
        const reach = dist(r.shoulders[i]!, r.elbows[i]!) + dist(r.elbows[i]!, r.hands[i]!);
        const target = p(
          pose.shoulders[i]!.x + Math.cos(a) * reach * 0.85 * (broad ? 0.6 : f),
          pose.shoulders[i]!.y + Math.sin(a) * reach * 0.85,
        );
        pose.hands[i] = p(
          target.x * (1 - recover) + pose.hands[i]!.x * recover,
          target.y * (1 - recover) + pose.hands[i]!.y * recover,
        );
        pose.sword = broad ? a : this.view === 'west' ? Math.PI - a : a;
      }
      if (moving > 0.05 || rig.combo >= 0 || rig.dashTime > 0) {
        const solved = elbow(
          pose.shoulders[i]!,
          pose.hands[i]!,
          dist(r.shoulders[i]!, r.elbows[i]!),
          dist(r.elbows[i]!, r.hands[i]!),
          broad ? (i ? 1 : -1) : f,
        );
        const weight = rig.combo >= 0 || rig.dashTime > 0 ? 1 : moving;
        pose.elbows[i] = p(
          solved.x * weight + pose.elbows[i]!.x * (1 - weight),
          solved.y * weight + pose.elbows[i]!.y * (1 - weight),
        );
      }
    }
    return pose;
  }
}
function mesh(
  c: Ctx,
  image: HTMLCanvasElement,
  view: PaintedView,
  rect: { x: number; y: number; w: number; h: number },
  cols: number,
  rows: number,
  skin: (point: Point) => Point,
) {
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const corners = [
        p(rect.x + (col / cols) * rect.w, rect.y + (row / rows) * rect.h),
        p(rect.x + ((col + 1) / cols) * rect.w, rect.y + (row / rows) * rect.h),
        p(rect.x + ((col + 1) / cols) * rect.w, rect.y + ((row + 1) / rows) * rect.h),
        p(rect.x + (col / cols) * rect.w, rect.y + ((row + 1) / rows) * rect.h),
      ];
      const uv = corners.map((v) => p((v.x - view.origin.x) * 2, (v.y - view.origin.y) * 2)),
        q = corners.map(skin);
      triangle(c, image, [uv[0]!, uv[1]!, uv[2]!], [q[0]!, q[1]!, q[2]!]);
      triangle(c, image, [uv[0]!, uv[2]!, uv[3]!], [q[0]!, q[2]!, q[3]!]);
    }
}
export function boneTransform(
  point: Point,
  sourceA: Point,
  sourceB: Point,
  a: Point,
  b: Point,
): Point {
  const rotation = angle(a, b) - angle(sourceA, sourceB),
    co = Math.cos(rotation),
    si = Math.sin(rotation),
    x = point.x - sourceA.x,
    y = point.y - sourceA.y;
  return p(a.x + x * co - y * si, a.y + x * si + y * co);
}
export class AuthoredRigPaint {
  readonly views: Record<RigView, PaintedView>;
  constructor(image: HTMLImageElement, trousers: HTMLImageElement) {
    this.views = Object.fromEntries(
      (['south', 'north', 'west', 'east'] as const).map((v) => [
        v,
        new PaintedView(image, trousers, v),
      ]),
    ) as Record<RigView, PaintedView>;
  }
  step(rig: SideRig, dt: number) {
    const view = this.views[rig.view],
      pose = view.pose(rig);
    view.cloth.step(
      dt,
      pose.torso,
      p(rig.vx, rig.vy),
      pose.feet.map((a, i) => ({
        x: view.rest.feet[i]!.x,
        y: a.y,
        dx: a.x - view.rest.feet[i]!.x,
        dy: a.y - view.rest.feet[i]!.y,
      })),
    );
  }
  draw(c: Ctx, rig: SideRig, scale: number, bones: boolean, hideRobe = false, reference = false) {
    const v = this.views[rig.view],
      r = v.rest,
      pose = v.pose(rig),
      broad = rig.view === 'south' || rig.view === 'north';
    c.save();
    c.scale(scale, scale);
    c.fillStyle = '#0006';
    c.beginPath();
    c.ellipse(0, 2, 36, 8, 0, 0, Math.PI * 2);
    c.fill();
    if (reference) {
      c.drawImage(v.full, v.origin.x, v.origin.y, v.width, v.height);
      c.restore();
      return;
    }
    // Full painted trousers are skinned underneath the separate robe.
    for (let i = 0; i < 2; i++) {
      const hip = p(r.feet[i]!.x, r.hip.y),
        posedHip = add(hip, pose.torso);
      mesh(
        c,
        v.legs[i]!,
        v,
        { x: v.origin.x, y: (410 - 1015) * SCALE, w: v.width, h: (1024 - 410) * SCALE },
        4,
        18,
        (point) => {
          const upper = boneTransform(point, hip, r.knees[i]!, posedHip, pose.knees[i]!);
          const lower = boneTransform(
            point,
            r.knees[i]!,
            r.feet[i]!,
            pose.knees[i]!,
            pose.feet[i]!,
          );
          const t = ease((point.y - r.knees[i]!.y + 10) / 20);
          return p(upper.x * (1 - t) + lower.x * t, upper.y * (1 - t) + lower.y * t);
        },
      );
    }
    const arm = (i: 0 | 1) => {
      const shoulder = r.shoulders[i],
        elbowRest = r.elbows[i],
        hand = r.hands[i];
      mesh(
        c,
        v.arms[i],
        v,
        { x: v.origin.x, y: (190 - 1015) * SCALE, w: v.width, h: 410 * SCALE },
        4,
        14,
        (point) => {
          const upper = boneTransform(
            point,
            shoulder,
            elbowRest,
            pose.shoulders[i],
            pose.elbows[i],
          );
          const lower = boneTransform(point, elbowRest, hand, pose.elbows[i], pose.hands[i]);
          const t = ease((point.y - elbowRest.y + 8) / 16);
          return p(upper.x * (1 - t) + lower.x * t, upper.y * (1 - t) + lower.y * t);
        },
      );
    };
    const near: 0 | 1 = rig.view === 'west' ? 0 : 1;
    if (broad || rig.combo >= 0) arm(near === 0 ? 1 : 0);
    if (!hideRobe) {
      const cloth = v.cloth;
      // Each grid vertex belongs to the waist-pinned robe, never to a leg bone.
      for (let row = 0; row < cloth.rows; row++)
        for (let col = 0; col < cloth.columns; col++) {
          const a = cloth.at(col, row),
            b = cloth.at(col + 1, row),
            d = cloth.at(col + 1, row + 1),
            e = cloth.at(col, row + 1);
          const uv = (x: number, y: number) =>
            p(
              (cloth.left + (x / cloth.columns) * cloth.width - v.origin.x) * 2,
              (cloth.top + (y / cloth.rows) * cloth.height - v.origin.y) * 2,
            );
          triangle(c, v.robe, [uv(col, row), uv(col + 1, row), uv(col + 1, row + 1)], [a, b, d]);
          triangle(c, v.robe, [uv(col, row), uv(col + 1, row + 1), uv(col, row + 1)], [a, d, e]);
        }
    }
    c.save();
    c.translate(pose.torso.x, pose.torso.y);
    c.drawImage(v.body, v.origin.x, v.origin.y, v.width, v.height);
    c.drawImage(v.head, v.origin.x, v.origin.y, v.width, v.height);
    c.restore();
    arm(near);
    if (rig.combo >= 0) {
      const h = pose.hands[1],
        a = pose.sword;
      c.save();
      c.translate(h.x, h.y);
      c.rotate(a);
      c.strokeStyle = '#b49e69';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(-7, 0);
      c.lineTo(5, 0);
      c.moveTo(5, -7);
      c.lineTo(5, 7);
      c.stroke();
      c.fillStyle = '#c4d9d6';
      c.beginPath();
      c.moveTo(8, -2);
      c.lineTo(63, 0);
      c.lineTo(8, 2);
      c.closePath();
      c.fill();
      c.restore();
    }
    if (bones) {
      const chains = [
        [pose.hip, pose.neck, pose.head],
        [pose.shoulders[0], pose.elbows[0], pose.hands[0]],
        [pose.shoulders[1], pose.elbows[1], pose.hands[1]],
        [pose.hip, pose.knees[0], pose.feet[0]],
        [pose.hip, pose.knees[1], pose.feet[1]],
      ];
      c.lineWidth = 0.8;
      c.strokeStyle = '#8becce';
      for (const chain of chains) {
        c.beginPath();
        chain.forEach((a, i) => (i ? c.lineTo(a.x, a.y) : c.moveTo(a.x, a.y)));
        c.stroke();
      }
      c.fillStyle = '#edcc85';
      for (const chain of chains)
        for (const a of chain) {
          c.beginPath();
          c.arc(a.x, a.y, 1.8, 0, Math.PI * 2);
          c.fill();
        }
    }
    c.restore();
  }
}
