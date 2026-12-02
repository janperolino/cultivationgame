// R4.1, the figure in 3D (plan.md; a spike): an outfit rendered straight down in Blender (`npm run figure`,
// tools/blender/figure.py) plays its frames in place of the drawn rig's body. Each action is a strip of square frames
// in public/figure/<outfit>/<action>.webp, its frame count, rate and looping in public/figure/<outfit>.json; the
// frames face up the picture and the rig turns them by the facing (one render serves every way, the light is from
// straight above). The drawn rig keeps what has no frames yet: falls, the avatar, the dash's smear, the far tiers.
import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js';

export type FigureAction = 'idle' | 'run' | 'punch';
const ACTIONS: FigureAction[] = ['idle', 'run', 'punch'];

interface Strip {
  frames: Texture[];
  fps: number;
  loop: boolean;
}

export interface FigureSet {
  /** Metres across one frame. */
  view: number;
  size: number;
  strips: Record<FigureAction, Strip>;
}

const url = (p: string) => `${import.meta.env.BASE_URL}figure/${p}`;
const sets = new Map<string, FigureSet | 'loading' | 'missing'>();

/** An outfit's frames, or null while they load (or if it has none); the first ask starts the load. */
export function figureSet(id: string): FigureSet | null {
  const got = sets.get(id);
  if (got === undefined) {
    sets.set(id, 'loading');
    void load(id).then(
      (s) => sets.set(id, s),
      () => sets.set(id, 'missing'),
    );
    return null;
  }
  return typeof got === 'string' ? null : got;
}

async function load(id: string): Promise<FigureSet> {
  const res = await fetch(url(`${id}.json`));
  if (!res.ok) throw new Error(`no figure ${id}`);
  const m = (await res.json()) as Record<string, unknown> & { size: number; view: number };
  const strips = {} as Record<FigureAction, Strip>;
  for (const a of ACTIONS) {
    const meta = m[a] as { frames: number; fps: number; loop: boolean };
    const tex = await Assets.load<Texture>(url(`${id}/${a}.webp`));
    const frames: Texture[] = [];
    for (let i = 0; i < meta.frames; i++)
      frames.push(new Texture({ source: tex.source, frame: new Rectangle(i * m.size, 0, m.size, m.size) }));
    strips[a] = { frames, fps: meta.fps, loop: meta.loop };
  }
  return { view: m.view, size: m.size, strips };
}

/** The jog's own pace, metres a second, at which the run strip plays at its rate. */
const RUN_PACE = 3.2;

/** One fighter's rendered body: the frames, and their shadow cast down and to the right. */
export class Figure3D {
  readonly root = new Container();
  private readonly body = new Sprite();
  private readonly shadow = new Sprite();
  private action: FigureAction = 'idle';
  private t = 0;
  /** A one-shot (the punch) playing over whatever the feet do. */
  private shot: FigureAction | null = null;

  constructor(readonly set: FigureSet) {
    for (const s of [this.shadow, this.body]) {
      s.anchor.set(0.5);
      // the frames face up the picture; the rig's local x is forward
      s.rotation = Math.PI / 2;
      s.scale.set(set.view / set.size);
      this.root.addChild(s);
    }
    this.shadow.tint = 0x000000;
    this.shadow.alpha = 0.35;
  }

  /** Plays a one-shot from its start. */
  trigger(a: FigureAction) {
    this.shot = a;
    this.t = 0;
  }

  /**
   * Advances the frames: the one-shot until it ends, else running at the pace it moves (on foot or flying) or idling.
   * `rot` is the root's rotation in the world, to cast the shadow the same way whatever the facing.
   */
  step(dt: number, speed: number, rot: number, tint: number) {
    const moving = speed > 0.4;
    const want: FigureAction = this.shot ?? (moving ? 'run' : 'idle');
    if (want !== this.action) {
      this.action = want;
      if (!this.shot) this.t = 0;
    }
    const strip = this.set.strips[this.action];
    const rate = this.action === 'run' ? Math.max(0.6, Math.min(1.8, speed / RUN_PACE)) : 1;
    this.t += dt * strip.fps * rate;
    let i = Math.floor(this.t);
    if (i >= strip.frames.length) {
      if (strip.loop) {
        this.t %= strip.frames.length;
        i = Math.floor(this.t);
      } else {
        this.shot = null;
        this.action = moving ? 'run' : 'idle';
        this.t = 0;
        i = 0;
      }
    }
    const tex = this.set.strips[this.action].frames[i]!;
    this.body.texture = tex;
    this.shadow.texture = tex;
    this.body.tint = tint;
    // the sun's shadow falls down and to the right in the world, so back through the facing
    const ox = 0.09;
    const oy = 0.11;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    this.shadow.position.set(ox * c + oy * s, -ox * s + oy * c);
  }
}
