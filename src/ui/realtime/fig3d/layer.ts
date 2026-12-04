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
  Mesh,
  NoToneMapping,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { RtFight } from '../../../core/realtime/fight.ts';
import { loadClips, retarget } from './clips.ts';
import { relight, sunlight } from './lit.ts';
import { wash } from './wash.ts';

/** The gaits: the clip, the least speed it plays from (m/s), and the speed it was made at. */
const GAITS = [
  { clip: 'Idle_Loop', from: 0, pace: 0 },
  { clip: 'Walk_Loop', from: 0.25, pace: 1.5 },
  { clip: 'Jog_Fwd_Loop', from: 2.4, pace: 3.6 },
  { clip: 'Sprint_Loop', from: 6, pace: 7 },
] as const;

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
  /** How far it pitches forward in flight (radians), eased. */
  pitch: number;
  /** Seconds since its pose last changed (the pose is held between). */
  held: number;
}

export interface SpotSource {
  tiltDeg: number;
  figureSpot(i: number): { x: number; y: number; ppm: number; alpha: number } | null;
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
   * it is seen more from the side than the ground is. &lean=20 sets it.
   */
  lean = Number(new URLSearchParams(location.search).get('lean')) || 0;

  private light: ReturnType<typeof sunlight>;
  private control: HTMLElement | null = null;
  /** The pixel ratio the picture is drawn at now (FIG_RES). */
  private ratio = 1 / GRAIN;

  /** `tone` is the ground's colour (the light that bounces up off it). */
  constructor(host: HTMLElement, tone?: number) {
    this.renderer = new WebGLRenderer({
      antialias: GRAIN === 1,
      alpha: true,
      premultipliedAlpha: true,
    });
    // (one texel a CSS px: the fight's ground is soft, and a figure drawn finer than it stands out from it)
    this.renderer.setPixelRatio(1 / GRAIN);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      imageRendering: GRAIN > 1 ? 'pixelated' : 'auto',
    });
    host.appendChild(this.canvas);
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
      for (const name of [...GAITS.map((g) => g.clip), 'Death01']) {
        const clip = retarget(src, name, vrm);
        if (clip) acts.set(name, mixer.clipAction(clip));
      }
      const death = acts.get('Death01');
      if (death) {
        death.setLoop(LoopOnce, 1);
        death.clampWhenFinished = true;
      }
      acts.get('Idle_Loop')?.play();
      this.figs[i] = { spot, inner, vrm, mixer, acts, now: 'Idle_Loop', turn: null, held: 1, pitch: 0 };
    }
  }

  /** Each frame, after the scene's own: the figures where the scene draws its fighters. */
  frame(dt: number, fight: RtFight, view: SpotSource) {
    const host = this.canvas.parentElement;
    const W = host?.clientWidth ?? this.canvas.clientWidth;
    const H = host?.clientHeight ?? this.canvas.clientHeight;
    if (this.canvas.clientWidth !== W || this.canvas.clientHeight !== H)
      this.renderer.setSize(W, H);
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
      fig.spot.visible = !!at && at.alpha > 0.02 && !f.fled;
      if (!at) continue;
      fig.spot.position.set(at.x - W / 2, 0, (at.y - H / 2) / Math.max(0.2, Math.cos(t)));
      fig.spot.scale.setScalar(at.ppm);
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
      let gait: (typeof GAITS)[number] = GAITS[0];
      // (in flight the legs are still: it hangs in the air, pitched the way it goes)
      if (!f.flying && !f.landing) for (const g of GAITS) if (speed >= g.from) gait = g;
      const pitch = f.flying || f.landing ? Math.min(0.55, speed * 0.06) : 0;
      fig.pitch += (pitch - fig.pitch) * (1 - Math.exp(-8 * dt));
      fig.inner.rotation.x = fig.pitch;
      fig.inner.rotation.order = 'YXZ';
      const name = f.alive ? gait.clip : 'Death01';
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
      if (act && gait.pace > 0 && f.alive)
        act.timeScale = Math.min(1.6, Math.max(0.6, speed / gait.pace));
      if (pose) {
        fig.mixer.update(fig.held);
        fig.vrm.update(fig.held);
        fig.held = 0;
      }
    }
    if (tall === 0) {
      // (nothing loaded or showing yet: nothing to draw)
      if (this.drawn) this.renderer.clear();
      this.drawn = false;
      return;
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
        this.canvas.style.imageRendering = want < 0.99 ? 'pixelated' : 'auto';
      }
    }
    this.light.aim((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + tall);
    this.renderer.render(this.scene, cam);
    this.drawn = true;
  }

  destroy() {
    this.dead = true;
    this.control?.remove();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
