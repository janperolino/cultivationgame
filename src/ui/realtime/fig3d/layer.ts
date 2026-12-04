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

/** The gaits: the clip, the least speed it plays from (m/s), and the speed it was made at. */
const GAITS = [
  { clip: 'Idle_Loop', from: 0, pace: 0 },
  { clip: 'Walk_Loop', from: 0.25, pace: 1.5 },
  { clip: 'Jog_Fwd_Loop', from: 2.4, pace: 3.6 },
  { clip: 'Sprint_Loop', from: 6, pace: 7 },
] as const;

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
}

export interface SpotSource {
  tiltDeg: number;
  figureSpot(i: number): { x: number; y: number; ppm: number; alpha: number } | null;
}

export class Fig3dLayer {
  readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 1, 20000);
  private figs: (Fig | null)[] = [];
  private dead = false;
  /**
   * The cheat (Jan: "can we cheat by having the tilt of the character different from the world?"; A Link Between
   * Worlds leans every upright thing back from its top-down camera): degrees a figure leans back from the eye, so
   * it is seen more from the side than the ground is. &lean=20 sets it.
   */
  lean = Number(new URLSearchParams(location.search).get('lean')) || 0;

  constructor(host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    host.appendChild(this.canvas);
    // (the scene's units are CSS px: the shadow covers the screen and a little past it)
    sunlight(this.renderer, this.scene, 1400, 4096, 1);
    // the ground here is the fight's own picture under this canvas: a see-through floor that shows only the shadows
    const floor = new Mesh(new PlaneGeometry(8000, 8000), new ShadowMaterial({ opacity: 0.42 }));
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
      relight(vrm);
      vrm.scene.traverse((o) => (o.frustumCulled = false));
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
      this.figs[i] = { spot, inner, vrm, mixer, acts, now: 'Idle_Loop', turn: null };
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
    for (const f of fight.fighters) {
      const fig = this.figs[f.index];
      if (!fig) continue;
      const at = view.figureSpot(f.index);
      fig.spot.visible = !!at && at.alpha > 0.02 && !f.fled;
      if (!at) continue;
      fig.spot.position.set(at.x - W / 2, 0, (at.y - H / 2) / Math.max(0.2, Math.cos(t)));
      fig.spot.scale.setScalar(at.ppm);
      // the facing: the fight's angle runs from east toward south; the model faces south at rest
      const want = Math.PI / 2 - f.facing;
      if (fig.turn === null) fig.turn = want;
      let d = (want - fig.turn) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      fig.turn += d * (1 - Math.exp(-18 * dt));
      fig.inner.rotation.y = fig.turn;
      fig.spot.rotation.x = (-this.lean * Math.PI) / 180;
      const speed = Math.hypot(f.vx, f.vy);
      let gait: (typeof GAITS)[number] = GAITS[0];
      for (const g of GAITS) if (speed >= g.from) gait = g;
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
      fig.mixer.update(dt);
      fig.vrm.update(dt);
    }
    this.renderer.render(this.scene, cam);
  }

  destroy() {
    this.dead = true;
    this.renderer.dispose();
    this.canvas.remove();
  }
}
