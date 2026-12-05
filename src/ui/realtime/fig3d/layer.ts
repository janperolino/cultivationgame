// R5.6, the figure in 3D (plan.md): the spike in a fight. A see-through three.js canvas laid over the fight's own,
// under the same camera (orthographic, tilted back from straight down by the view's tilt): each fighter a VRM
// standing where the scene draws its feet, turned by its facing, moved by the library's clips by how fast it goes.
// A spike's shortcuts, all owed if R5.6 is built on: the figures are over everything the scene draws (rock nearer
// the eye doesn't hide them, effects don't cover them), every fighter is the same model, and strikes, casts, dashes
// and hits have no motion of their own yet.
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import {
  type AnimationAction,
  AnimationMixer,
  Group,
  LoopOnce,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  NoToneMapping,
  type Object3D,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  ReplaceStencilOp,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { RtFight } from '../../../core/realtime/fight.ts';
import { loadClips, retarget } from './clips.ts';
import { relight, sunlight } from './lit.ts';
import { wash } from './wash.ts';

/**
 * A pose over a clip (Jan, on the first rush: "its just tilting the model and not really positioning it properly"):
 * `pitch`, how far the whole figure tips forward about its feet (radians, a little); `bend`, how far it folds
 * forward through the spine and chest with the head held up to look ahead (the lean of a runner, made in the body);
 * `trail`, how far the arms are swept back behind it (1 whole; under 0 they are held out ahead); `sink`, metres it
 * drops toward the ground.
 */
interface Pose {
  pitch: number;
  bend: number;
  trail: number;
  sink: number;
}
/**
 * The gaits (Jan: "can you make the run lower to the ground? So there are three different animations? walking,
 * running and dash? Maybe we can add something in between"): the clip, the least speed it plays from (m/s, at a
 * reach of 1), the speed it was made at, and its pose. A walk upright, a jog as a run starts, the run bent low, and
 * near a run's built-up top speed (RT_BODY.runTop) the rush, folded right over with the arms trailing.
 */
const GAITS: readonly ({ clip: string; from: number; pace: number } & Pose)[] = [
  { clip: 'Idle_Loop', from: 0, pace: 0, pitch: 0, bend: 0, trail: 0, sink: 0 },
  { clip: 'Walk_Loop', from: 0.25, pace: 1.5, pitch: 0, bend: 0, trail: 0, sink: 0 },
  { clip: 'Jog_Fwd_Loop', from: 2.6, pace: 3.8, pitch: 0.05, bend: 0.1, trail: 0, sink: 0.03 },
  { clip: 'Sprint_Loop', from: 5.4, pace: 6.2, pitch: 0.1, bend: 0.3, trail: 0.2, sink: 0.1 },
  { clip: 'Sprint_Loop', from: 6.9, pace: 6.6, pitch: 0.18, bend: 0.62, trail: 1, sink: 0.18 },
];
/**
 * Backing away (Jan: "there should be backpedalling on the gruond, slow, and a little faster. We dont need a strafe
 * cuz if its not backpedalling then its moving forward"): a figure moving against its facing (it faces its aim as it
 * strikes, rig.ts HEADING) plays the walk backward, and from `fast` m/s the jog backward, leaning a little back.
 * `from` is how far against its facing the way must be (the cosine).
 */
const BACK = {
  from: -0.25,
  fast: 4,
  slow: { clip: 'Walk_Loop', pace: 1.6, pitch: -0.03, bend: -0.04, trail: -0.1, sink: 0.02 },
  quick: { clip: 'Jog_Fwd_Loop', pace: 3.4, pitch: -0.07, bend: -0.1, trail: -0.25, sink: 0.05 },
};
/**
 * Off the ground, over the library's hang (Jump_Loop). A dash dives along its way. Flight (Jan: "thats a good idle
 * fly, but there should be backwards fly, and, forwards fly... Arms a little backwards when going forward and vice
 * versa"): still, it hangs as the clip has it; going forward it tips and folds into its way with the arms swept
 * back, going backward it tips back with the arms out ahead, each by its speed against `full` m/s.
 */
const AIR = {
  clip: 'Jump_Loop',
  dash: { pitch: 0.75, bend: 0.4, trail: 1, sink: 0 },
  full: 7,
  fore: { pitch: 0.55, bend: 0.3, trail: 0.85, sink: 0 },
  back: { pitch: -0.38, bend: -0.16, trail: -0.75, sink: 0 },
};
const POSED = ['spine', 'chest', 'upperChest', 'neck', 'head', 'leftUpperArm', 'rightUpperArm'] as const;
const REST: Pose = { pitch: 0, bend: 0, trail: 0, sink: 0 };
/** The spine's share of a bend each, the head's lift against it, and where a trailing arm points. */
const BEND = { spine: 0.4, chest: 0.35, upper: 0.25, neck: -0.35, head: -0.3 };
const ARM = { down: 1.32, back: 1.05, ahead: 0.95 };
const X_AXIS = new Vector3(1, 0, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const qA = new Quaternion();
const qB = new Quaternion();
/** The figure's size against its fighter's (Jan: "decrease the size of the character by like 20%"). */
export const FIG_SIZE = 0.8;
/**
 * The shadow a figure throws (Jan: "the shadow should be an actual shadow"): its own shape laid on the ground, a
 * metre of its height falling `x` east and `z` south (the scene's SUN), in one tone.
 */
const SHADOW = { x: 0.4, z: 0.55, opacity: 0.34 };

/**
 * A figure's light in a fight, matched to how the scene draws everything else (Jan, on the first lit take in a duel:
 * "it sticks out like a sore thumb"): the sun weaker and the sky stronger than on the stage, so the figure is lit
 * as flatly as the boulders are; its shadow the scene's own (black at about a third, nearly hard); the shadow map's
 * side in texels, fitted round the figures.
 */
const FIGHT_LIGHT = { sun: 1.7, sky: 1.7, shadow: 0.32, soft: 1.5, res: 1024 };

/**
 * The figure's look in a fight. Jan, on the lit take over the canyon: "its still too 3d and the mismatch is jarring
 * ... I think the shaders made it worse". So the fight's own look is drawn, not lit: MToon in two flat tones with a
 * clean edge between them (a cel, as a painted figure is shaded), a cool shade not far from the light, an ink line,
 * no gloss, no rim, no shadow falling across the figure itself; only its shadow on the ground is real. &fig=lit
 * brings the lit take back.
 */
const DRAWN = new URLSearchParams(location.search).get('fig') !== 'lit';
/**
 * The last try before the figure in 3D is dropped (Jan: "I think its the model. Its too 3d"), what the games that
 * hide a 3D figure in a 2D picture do. Dead Cells renders its 3D characters small, with no anti-aliasing: here the
 * drawn figure is one texel to GRAIN CSS px, hard-edged, scaled up unsmoothed, so its edge steps as the terrain's
 * does (&grain=1 turns it off). Guilty Gear Xrd holds each pose with no in-betweens: here the pose and the turn
 * change POSES times a second while the place stays smooth (&poses=60 for every frame).
 */
const Q3 = new URLSearchParams(location.search);
const GRAIN = DRAWN ? Math.max(1, Number(Q3.get('grain')) || 2.5) : 1;
const POSES = DRAWN ? Math.max(1, Number(Q3.get('poses')) || 12) : 240;

/**
 * The figure's resolution, locked (Jan: "the 3d rig looks really good at lower res", "try locking the resolution of
 * the 3d figure? maybe add a slider"): a standing figure is drawn `px` texels tall whatever the zoom or the window,
 * as a sprite has one size, and scaled to the screen unsmoothed. The slider in the fight's corner sets it (&figpx=
 * where it starts; 0 leaves it to GRAIN, one texel to that many CSS px). `tall` is the metres that counts as a
 * figure's height.
 */
export const FIG_RES = {
  px: Q3.has('figpx') ? Number(Q3.get('figpx')) : 56,
  tall: 1.8,
  min: 16,
  max: 240,
};

/** How fast a figure comes round to its facing (a second). */
const TURN = 45;

const CEL = {
  toony: 0.92,
  shift: -0.2,
  shade: [0.7, 0.74, 0.8] as const,
  line: 0.5,
  lineMin: 0.0008,
  sun: 2.2,
  sky: 1.1,
};

interface Fig {
  /** Where it stands (and how far it leans back from the eye), and inside that its turn to its facing. */
  spot: Group;
  inner: Group;
  vrm: VRM;
  mixer: AnimationMixer;
  acts: Map<string, AnimationAction>;
  now: string;
  /** The facing drawn, eased toward the fighter's. */
  turn: number | null;
  /** Its pose over its clip, eased toward the gait's (Pose), and the bones it is made in. */
  pose: Pose;
  bones: Partial<Record<(typeof POSED)[number], Object3D>>;
  /** -1 where the model's bones face the other way round (a VRM 0 model, turned about by rotateVRM0), else 1. */
  flip: number;
  /** Seconds since its pose last changed (the pose is held between). */
  held: number;
}

/**
 * The pose over the clip, in the bones (after the clip has set them, before the VRM takes them up): the bend shared
 * down the spine with the neck and head lifted against it, and the upper arms swung from where the clip has them
 * toward hanging swept back (or out ahead), by how far they trail.
 */
function bendBody(fig: Fig) {
  const { bend, trail } = fig.pose;
  const b = fig.bones;
  if (Math.abs(bend) > 0.005)
    for (const name of ['spine', 'chest', 'upperChest', 'neck', 'head'] as const) {
      const bone = b[name];
      if (!bone) continue;
      qA.setFromAxisAngle(X_AXIS, fig.flip * bend * BEND[name === 'upperChest' ? 'upper' : name]);
      bone.quaternion.premultiply(qA);
    }
  const w = Math.min(1, Math.abs(trail));
  if (w < 0.01) return;
  // (at rest an arm points straight out to its side: down by a turn about z, then back or ahead by one about x)
  const swing = trail > 0 ? ARM.back : -ARM.ahead;
  for (const side of [1, -1] as const) {
    const bone = side === 1 ? b.leftUpperArm : b.rightUpperArm;
    if (!bone) continue;
    qA.setFromAxisAngle(X_AXIS, fig.flip * swing);
    qB.setFromAxisAngle(Z_AXIS, -side * fig.flip * ARM.down);
    bone.quaternion.slerp(qA.multiply(qB), w);
  }
}

export interface SpotSource {
  tiltDeg: number;
  figureSpot(i: number): { x: number; y: number; ppm: number; alpha: number; drop: number } | null;
  figureFacing(i: number): number | null;
}

export class Fig3dLayer {
  readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 1, 20000);
  private figs: (Fig | null)[] = [];
  private dead = false;
  private drawn = false;
  /**
   * The cheat (Jan: "can we cheat by having the tilt of the character different from the world?"; A Link Between
   * Worlds leans every upright thing back from its top-down camera): degrees a figure leans back from the eye, so
   * it is seen more from the side than the ground is. 35 as it starts (Jan's), &lean=20 sets it.
   */
  lean = Q3.has('lean') ? Number(Q3.get('lean')) || 0 : 35;

  private light: ReturnType<typeof sunlight>;
  private control: HTMLElement | null = null;
  private readonly host: HTMLElement;
  /** The picture's size in CSS px, the host's. */
  width = 0;
  height = 0;
  /** The shadow's pass: everything laid on the ground (its height squashed away, slid along the sun), in one tone. */
  private readonly flat = new Matrix4().set(1, SHADOW.x, 0, 0, 0, 0.001, 0, 0, 0, SHADOW.z, 1, 0, 0, 0, 0, 1);
  private readonly shade = new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: SHADOW.opacity,
    depthTest: false,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: NotEqualStencilFunc,
    stencilZPass: ReplaceStencilOp,
  });
  /** The pixel ratio the picture is drawn at now (FIG_RES). */
  private ratio = 1 / GRAIN;

  /** `tone` is the ground's colour (the light that bounces up off it). */
  constructor(host: HTMLElement, tone?: number) {
    this.renderer = new WebGLRenderer({
      antialias: GRAIN === 1,
      alpha: true,
      stencil: true,
      premultipliedAlpha: true,
      // (the scene reads this canvas as a texture after it is drawn: figurePicture.ts)
      preserveDrawingBuffer: true,
    });
    // (one texel a CSS px: the fight's ground is soft, and a figure drawn finer than it stands out from it)
    this.renderer.setPixelRatio(1 / GRAIN);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    // (the canvas is not on the page: the scene draws the figures from it, in its own order, under its fog and
    // behind its rock)
    this.host = host;
    if (DRAWN) {
      // the figure's sliders, in the fight's corner: its resolution, and how far it leans back from the eye
      const box = document.createElement('div');
      Object.assign(box.style, {
        position: 'absolute',
        right: '12px',
        top: '70px',
        font: '11px ui-monospace, monospace',
        color: '#e8dcc0',
        textShadow: '0 1px 2px #000',
        display: 'grid',
        gap: '2px',
        justifyItems: 'end',
        pointerEvents: 'auto',
        zIndex: '5',
      });
      // (a drag on a slider is not a strike, and its arrow keys are not the fight's)
      for (const ev of ['mousedown', 'keydown', 'wheel'] as const)
        box.addEventListener(ev, (e) => e.stopPropagation());
      const row = (
        min: number,
        max: number,
        step: number,
        value: number,
        say: (v: number) => string,
        set: (v: number) => void,
      ) => {
        const label = document.createElement('label');
        Object.assign(label.style, { display: 'flex', gap: '6px', alignItems: 'center' });
        const text = document.createElement('span');
        const range = document.createElement('input');
        range.type = 'range';
        range.min = String(min);
        range.max = String(max);
        range.step = String(step);
        range.value = String(value);
        range.style.width = '120px';
        text.textContent = say(value);
        range.oninput = () => {
          set(Number(range.value));
          text.textContent = say(Number(range.value));
        };
        range.onchange = () => range.blur();
        label.append(text, range);
        box.appendChild(label);
      };
      row(FIG_RES.min, FIG_RES.max, 4, FIG_RES.px || FIG_RES.max, (v) => `3D figure ${v} px tall`, (v) => (FIG_RES.px = v));
      row(0, 45, 1, this.lean, (v) => `leans back ${v}°`, (v) => (this.lean = v));
      host.appendChild(box);
      this.control = box;
    }
    // the light, matched to the fight's own picture (FIGHT_LIGHT): its sun, a flatter fall of light, the ground's
    // colour in the bounce; the shadow is fitted round the figures each frame (the scene's units are CSS px)
    this.light = sunlight(this.renderer, this.scene, {
      reach: 400,
      res: FIGHT_LIGHT.res,
      normalBias: 1,
      sunPower: DRAWN ? CEL.sun : FIGHT_LIGHT.sun,
      skyPower: DRAWN ? CEL.sky : FIGHT_LIGHT.sky,
      soft: FIGHT_LIGHT.soft,
      bounce: tone,
    });
    if (DRAWN) this.renderer.toneMapping = NoToneMapping;
    this.scene.matrixAutoUpdate = false;
    if (DRAWN) {
      // (the drawn figure's shadow is its own shape laid on the ground, in frame())
      this.renderer.shadowMap.enabled = false;
      return;
    }
    // the ground here is the fight's own picture under this canvas: a see-through floor that shows only the shadows
    const floor = new Mesh(
      new PlaneGeometry(8000, 8000),
      new ShadowMaterial({ opacity: FIGHT_LIGHT.shadow }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  /** A figure for each fighter (loaded one after another; a fighter shows once its own is in). */
  async load(count: number) {
    const src = await loadClips();
    for (let i = 0; i < count && !this.dead; i++) {
      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}fig3d/cultivator.vrm`);
      if (this.dead) return;
      const vrm = gltf.userData.vrm as VRM;
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.combineSkeletons(gltf.scene);
      VRMUtils.rotateVRM0(vrm);
      if (DRAWN) wash(vrm, CEL);
      else relight(vrm);
      vrm.scene.traverse((o) => {
        o.frustumCulled = false;
        if (DRAWN && (o as Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = false;
        }
      });
      const spot = new Group();
      const inner = new Group();
      inner.add(vrm.scene);
      spot.add(inner);
      this.scene.add(spot);
      const mixer = new AnimationMixer(vrm.scene);
      const acts = new Map<string, AnimationAction>();
      for (const name of new Set([...GAITS.map((g) => g.clip), AIR.clip, 'Death01'])) {
        const clip = retarget(src, name, vrm);
        if (clip) acts.set(name, mixer.clipAction(clip));
      }
      const death = acts.get('Death01');
      if (death) {
        death.setLoop(LoopOnce, 1);
        death.clampWhenFinished = true;
      }
      acts.get('Idle_Loop')?.play();
      const bones: Fig['bones'] = {};
      for (const b of POSED) bones[b] = vrm.humanoid.getNormalizedBoneNode(b) ?? undefined;
      this.figs[i] = { spot, inner, vrm, mixer, acts, now: 'Idle_Loop', turn: null, held: 1, pose: { ...REST }, bones, flip: vrm.meta.metaVersion === '0' ? -1 : 1 };
    }
  }

  /** Each frame, after the scene's own step: the figures where the scene draws its fighters; false with none. */
  frame(dt: number, fight: RtFight, view: SpotSource) {
    const W = this.host.clientWidth;
    const H = this.host.clientHeight;
    if (this.width !== W || this.height !== H) {
      this.width = W;
      this.height = H;
      this.renderer.setSize(W, H, false);
    }
    const t = (Math.max(0, view.tiltDeg) * Math.PI) / 180;
    const cam = this.cam;
    // (the scene's units here are CSS px: a figure is scaled by its own px a metre)
    cam.left = -W / 2;
    cam.right = W / 2;
    cam.top = H / 2;
    cam.bottom = -H / 2;
    cam.position.set(0, Math.cos(t) * 8000, Math.sin(t) * 8000);
    cam.up.set(0, Math.sin(t), -Math.cos(t));
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    let tall = 0;
    let ppm = 0;
    for (const f of fight.fighters) {
      const fig = this.figs[f.index];
      if (!fig) continue;
      const at = view.figureSpot(f.index);
      fig.spot.visible = !!at && at.alpha > 0.02;
      if (!at) continue;
      // (off the ground it is drawn that far up, over the place on the ground its shadow falls from)
      const high = t > 0.05 ? at.drop / Math.sin(t) : 0;
      fig.spot.position.set(at.x - W / 2, high, (at.y + at.drop - H / 2) / Math.max(0.2, Math.cos(t)));
      fig.spot.scale.setScalar(at.ppm * FIG_SIZE);
      if (fig.spot.visible) {
        x0 = Math.min(x0, fig.spot.position.x);
        x1 = Math.max(x1, fig.spot.position.x);
        z0 = Math.min(z0, fig.spot.position.z);
        z1 = Math.max(z1, fig.spot.position.z);
        tall = Math.max(tall, at.ppm * 2.4);
        ppm = Math.max(ppm, at.ppm);
      }
      // the facing: the fight's angle runs from east toward south; the model faces south at rest
      const want = Math.PI / 2 - (view.figureFacing(f.index) ?? f.facing);
      if (fig.turn === null) fig.turn = want;
      let d = (want - fig.turn) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      // (Jan: "make the direction changing when moving of the 3d rig snappier": it comes round in about a twentieth
      // of a second, every frame, where the pose itself is held)
      fig.turn += d * (1 - Math.exp(-TURN * dt));
      fig.held += dt;
      const pose = fig.held >= 1 / POSES;
      fig.inner.rotation.y = fig.turn;
      fig.spot.rotation.x = (-this.lean * Math.PI) / 180;
      const speed = Math.hypot(f.vx, f.vy);
      // (feet grow with √reach, and the gaits' speeds with them)
      const stride = Math.sqrt(f.reach);
      const up = !!f.dash || f.air;
      // how far along its facing it goes: 1 straight ahead, -1 straight back
      const faced = view.figureFacing(f.index) ?? f.facing;
      const along = speed > 0.3 ? (f.vx * Math.cos(faced) + f.vy * Math.sin(faced)) / speed : 1;
      let name = 'Idle_Loop';
      let pace = 0;
      let to: Pose = REST;
      let rate = 1;
      if (!f.alive) name = 'Death01';
      else if (f.dash) {
        name = AIR.clip;
        to = AIR.dash;
      } else if (up) {
        name = AIR.clip;
        const k = Math.min(1, speed / (AIR.full * stride));
        const way = along >= 0 ? AIR.fore : AIR.back;
        const by = k * Math.min(1, Math.abs(along) * 1.5);
        to = { pitch: way.pitch * by, bend: way.bend * by, trail: way.trail * by, sink: 0 };
      } else if (along < BACK.from && speed > 0.3) {
        const g = speed >= BACK.fast * stride ? BACK.quick : BACK.slow;
        name = g.clip;
        pace = g.pace;
        to = g;
        rate = -1;
      } else {
        let gait = GAITS[0]!;
        for (const g of GAITS) if (speed >= g.from * stride) gait = g;
        name = gait.clip;
        pace = gait.pace;
        to = gait;
      }
      const ease = 1 - Math.exp(-10 * dt);
      const ps = fig.pose;
      ps.pitch += (to.pitch - ps.pitch) * ease;
      ps.bend += (to.bend - ps.bend) * ease;
      ps.trail += (to.trail - ps.trail) * ease;
      ps.sink += (to.sink - ps.sink) * ease;
      fig.inner.rotation.order = 'YXZ';
      fig.inner.rotation.x = ps.pitch;
      fig.inner.position.y = -ps.sink;
      if (name !== fig.now) {
        const next = fig.acts.get(name);
        const was = fig.acts.get(fig.now);
        if (next) {
          next.reset().play();
          if (was) next.crossFadeFrom(was, 0.18, false);
          fig.now = name;
        }
      }
      const act = fig.acts.get(fig.now);
      if (act && f.alive)
        act.timeScale = pace <= 0 ? 1 : rate * Math.min(1.6, Math.max(0.6, speed / (pace * stride)));
      if (pose) {
        fig.mixer.update(fig.held);
        if (f.alive) bendBody(fig);
        fig.vrm.update(fig.held);
        fig.held = 0;
      }
    }
    if (tall === 0) {
      // (nothing loaded or showing yet: nothing to draw)
      if (this.drawn) this.renderer.clear();
      this.drawn = false;
      return false;
    }
    // the shadow covers the figures and a figure's height round them (far apart, it is coarser)
    // FIG_RES: the picture's texels to a CSS px, so the biggest figure on screen is `px` texels tall; changed only
    // by a step, since each change makes the picture's buffer again
    if (DRAWN && ppm > 0) {
      const most = Math.min(2, window.devicePixelRatio || 1);
      const want = FIG_RES.px > 0 ? Math.min(most, Math.max(0.04, FIG_RES.px / (ppm * FIG_RES.tall))) : 1 / GRAIN;
      if (Math.abs(want - this.ratio) > this.ratio * 0.04) {
        this.ratio = want;
        this.renderer.setPixelRatio(want);
      }
    }
    this.light.aim((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + tall);
    const sc = this.scene;
    if (DRAWN) {
      // the shadows first: the figures laid flat on the ground along the sun's way, in one dark tone (the stencil
      // keeps a shape's overlapping parts from doubling up), then the figures themselves over them
      sc.matrix.copy(this.flat);
      sc.overrideMaterial = this.shade;
      sc.updateMatrixWorld(true);
      this.renderer.render(sc, cam);
      sc.matrix.identity();
      sc.overrideMaterial = null;
      sc.updateMatrixWorld(true);
      this.renderer.autoClear = false;
      this.renderer.render(sc, cam);
      this.renderer.autoClear = true;
    } else {
      sc.updateMatrixWorld(true);
      this.renderer.render(sc, cam);
    }
    this.drawn = true;
    return true;
  }

  destroy() {
    this.dead = true;
    this.control?.remove();
    this.renderer.dispose();
  }
}
