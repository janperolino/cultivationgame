// Four-facing skeletal study. Bones are projected per view; artwork is never mirrored.
// This poses bones and cloth anchors; it does not rotate a flattened overhead figure.
export interface Point {
  x: number;
  y: number;
}
export type RigView = 'south' | 'north' | 'west' | 'east';
export interface SideInput {
  x: number;
  y: number;
  aimX: number;
  aimY: number;
  attack: boolean;
  dash: boolean;
  walk?: boolean;
  /** Explicit facing for the study's view buttons, not ordinary pointer movement. */
  view?: RigView;
}
export interface SidePose {
  hip: Point;
  chest: Point;
  neck: Point;
  head: Point;
  hands: [Point, Point];
  elbows: [Point, Point];
  shoulders: [Point, Point];
  feet: [Point, Point];
  knees: [Point, Point];
  sword: number;
  strike: number;
  lean: number;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
/** Two-bone IK with a fixed bend side, including coincident and unreachable targets. */
export function elbow(a: Point, b: Point, upper: number, lower: number, bend = 1): Point {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const raw = Math.hypot(dx, dy);
  const d = clamp(raw, Math.abs(upper - lower) + 0.001, upper + lower - 0.001);
  const angle =
    Math.atan2(dy, dx) +
    bend * Math.acos(clamp((upper * upper + d * d - lower * lower) / (2 * upper * d), -1, 1));
  return { x: a.x + Math.cos(angle) * upper, y: a.y + Math.sin(angle) * upper };
}
export const COMBO_TIME = [0.54, 0.58, 0.76];
export class SideRig {
  x = 0;
  y = 0;
  facing = 1;
  vx = 0;
  vy = 0;
  time = 0;
  gait = 0;
  view: RigView = 'east';
  combo = -1;
  elapsed = 0;
  queued = false;
  dashTime = 0;
  dashX = 1;
  dashY = 0;
  aim = 0;
  hitStop = 0;
  private attackHeld = false;
  private dashHeld = false;
  update(dt: number, input: SideInput) {
    this.time += dt;
    const attack = input.attack && !this.attackHeld;
    const dash = input.dash && !this.dashHeld;
    this.attackHeld = input.attack;
    this.dashHeld = input.dash;
    // Buffer input even while the impact holds the pose.
    if (attack && this.combo >= 0 && this.elapsed > 0.12) this.queued = true;
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }
    if (this.combo < 0 && this.dashTime <= 0) {
      // Walking owns facing until an attack actually uses the pointer.
      const fx = attack ? input.aimX : input.x;
      const fy = attack ? input.aimY : input.y;
      if (input.view) this.view = input.view;
      else if (Math.hypot(fx, fy) > 0.01) {
        this.view =
          Math.abs(fy) > Math.abs(fx) * 1.15
            ? fy > 0
              ? 'south'
              : 'north'
            : fx > 0
              ? 'east'
              : 'west';
      }
      this.facing = this.view === 'west' ? -1 : 1;
      if (attack) {
        this.aim = Math.atan2(input.aimY * 0.65, Math.abs(input.aimX));
        this.combo = 0;
        this.elapsed = 0;
      }
    } else if (attack && this.combo >= 0 && this.elapsed > 0.12) this.queued = true;
    if (dash && this.dashTime <= 0 && this.combo < 0) {
      const d = Math.hypot(input.x, input.y);
      this.dashX = d ? input.x / d : this.view === 'east' ? 1 : this.view === 'west' ? -1 : 0;
      this.dashY = d ? input.y / d : this.view === 'south' ? 1 : this.view === 'north' ? -1 : 0;
      this.dashTime = 0.22;
    }
    const speed = this.dashTime > 0 ? 850 : this.combo >= 0 ? 55 : input.walk ? 85 : 190;
    const d = Math.max(1, Math.hypot(input.x, input.y));
    this.vx = this.dashTime > 0 ? this.dashX * speed : (input.x / d) * speed;
    this.vy = this.dashTime > 0 ? this.dashY * speed : (input.y / d) * speed;
    this.dashTime = Math.max(0, this.dashTime - dt);
    if (this.combo >= 0) {
      const previous = this.elapsed;
      this.elapsed += dt;
      const contact = this.combo === 2 ? 0.34 : 0.23;
      if (this.elapsed > contact - 0.07 && this.elapsed < contact + 0.06) {
        const lunge = this.combo === 2 ? 400 : 230;
        if (this.view === 'north' || this.view === 'south')
          this.vy += (this.view === 'south' ? 1 : -1) * lunge;
        else this.vx += this.facing * lunge;
      }
      if (previous < contact && this.elapsed >= contact) this.hitStop = 0.035;
      if (this.elapsed >= COMBO_TIME[this.combo]!) {
        this.combo = this.queued && this.combo < 2 ? this.combo + 1 : -1;
        this.elapsed = 0;
        this.queued = false;
      }
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt * 0.65;
    // A cycle covers about 94 px: two planted half-steps match the painted feet's reach.
    this.gait += (Math.hypot(this.vx, this.vy) * dt) / 15;
  }
  pose(): SidePose {
    const moving = clamp(Math.hypot(this.vx, this.vy) / 190, 0, 1);
    const dash = this.dashTime > 0 ? 1 : 0;
    const p = this.combo >= 0 ? this.elapsed / COMBO_TIME[this.combo]! : 0;
    const wind = this.combo >= 0 ? smooth(p / 0.32) * (1 - smooth((p - 0.32) / 0.2)) : 0;
    const cut = this.combo >= 0 ? smooth((p - 0.3) / 0.19) : 0;
    const recover = smooth((p - 0.58) / 0.42);
    const drive = cut * (1 - recover);
    const lean = ((this.vx * this.facing) / 190) * 9 + dash * 19 + drive * 19 - wind * 9;
    const bob =
      Math.abs(Math.sin(this.gait)) * moving * 4 + Math.sin(this.time * 2.4) * (1 - moving) * 1.5;
    const hip = { x: -lean * 0.15, y: -91 + bob + dash * 12 + drive * 5 };
    const chest = { x: lean * 0.65, y: hip.y - 45 };
    const neck = { x: lean, y: chest.y - 21 };
    const head = { x: neck.x + 2, y: neck.y - 9 };
    const feet: [Point, Point] = [0, 1].map((i) => {
      const phase = this.gait + i * Math.PI;
      return {
        x: Math.sin(phase) * moving * 30 + (i ? -1 : 1) * (10 + drive * 21 + dash * 25),
        y: -Math.max(0, Math.cos(phase)) * moving * 15 + (i ? -3 : 0) - dash * (i ? 16 : 4),
      };
    }) as [Point, Point];
    const shoulders: [Point, Point] = [
      { x: chest.x - 10 - drive * 7, y: chest.y - 10 },
      { x: chest.x + 10 + drive * 7, y: chest.y - 7 },
    ];
    const swing = Math.sin(this.gait) * moving;
    let hands: [Point, Point] = [
      { x: chest.x - 10 - swing * 13, y: chest.y + 53 },
      { x: chest.x + 14 + swing * 13, y: chest.y + 56 },
    ];
    let sword = 1.1;
    if (dash)
      hands = [
        { x: chest.x - 50, y: chest.y + 22 },
        { x: chest.x - 37, y: chest.y + 30 },
      ];
    if (this.combo >= 0) {
      const a =
        this.combo === 0
          ? mix(-2.5, 0.65, cut)
          : this.combo === 1
            ? mix(1.4, -1.25, cut)
            : mix(-1.9, 1.15, cut);
      const attackHand = {
        x: shoulders[1].x + Math.cos(a) * 57,
        y: shoulders[1].y + Math.sin(a) * 55 + 15,
      };
      hands[1] = {
        x: mix(attackHand.x, hands[1].x, recover),
        y: mix(attackHand.y, hands[1].y, recover),
      };
      hands[0] = {
        x: mix(chest.x - 35 + drive * 30, hands[0].x, recover),
        y: mix(chest.y + 24 - wind * 35, hands[0].y, recover),
      };
      sword = mix(a + this.aim * 0.45, 1.1, recover);
    }
    const pose: SidePose = {
      hip,
      chest,
      neck,
      head,
      hands,
      shoulders,
      feet,
      lean,
      sword,
      strike: drive,
      elbows: [elbow(shoulders[0], hands[0], 33, 32, 1), elbow(shoulders[1], hands[1], 34, 33, -1)],
      knees: [
        elbow({ x: hip.x - 5, y: hip.y }, feet[0], 48, 48, -1),
        elbow({ x: hip.x + 5, y: hip.y }, feet[1], 48, 48, -1),
      ],
    };
    if (this.view === 'west') {
      for (const point of [
        hip,
        chest,
        neck,
        head,
        ...hands,
        ...shoulders,
        ...feet,
        ...pose.elbows,
        ...pose.knees,
      ])
        point.x *= -1;
      pose.sword = Math.PI - sword;
    } else if (this.view === 'north' || this.view === 'south') {
      const front = this.view === 'south' ? 1 : -1;
      for (const point of [hip, chest, neck, head]) point.x *= 0.25;
      for (let i = 0; i < 2; i++) {
        const side = (i === 0 ? 1 : -1) * front;
        shoulders[i] = { x: chest.x + side * 20, y: chest.y + 3 };
        feet[i] = {
          x: side * (9 + drive * 8),
          y: -Math.max(0, Math.sin(this.gait + i * Math.PI)) * moving * 17 + (i ? -4 : 1),
        };
        hands[i] = {
          x: shoulders[i]!.x + side * (1 + drive * 21),
          y: chest.y + 66 + Math.sin(this.gait + i * Math.PI) * moving * 9,
        };
        if (this.combo >= 0 && i === 1)
          hands[i] = {
            x: shoulders[i]!.x + side * (14 + drive * 18),
            y: chest.y + 40 - wind * 70 + drive * (front > 0 ? 25 : -35),
          };
        if (dash) hands[i] = { x: side * 36, y: chest.y + (front > 0 ? -5 : 48) };
        pose.elbows[i] = elbow(shoulders[i]!, hands[i]!, 34, 33, -side);
        pose.knees[i] = elbow({ x: hip.x + side * 8, y: hip.y }, feet[i]!, 48, 48, side);
      }
      pose.sword = this.combo >= 0 ? -Math.PI / 2 + cut * Math.PI * front : front > 0 ? 1.85 : 1.3;
    }
    return pose;
  }
}
