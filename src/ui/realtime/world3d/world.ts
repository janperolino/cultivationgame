// R5.10, the fight drawn in 3D (plan.md; Jan: "lets just build it on actual 3d"): the one three.js scene under the
// fight's fixed orthographic camera, drawn first on the fight's one canvas, with Pixi's layer (the effects, the marks
// and the UI, R5.11's to bring in) drawn over it on the same WebGL context, each renderer's state reset between them
// (Pixi's guide, "Mixing PixiJS and Three.js").
//
// What it holds: the ground (R5.10.16: every kind the hybrid ground, world3d/hybrid.ts), its rolling floor and the
// models the rules placed, in the lit clay (look.ts); the things on it (things.ts); and the 3D figures (fig3d/layer.ts,
// live), so rock nearer the eye hides them by the depth buffer. The sun casts real shadows over
// what the view sees. The camera is the Pixi world's own: a point on the ground at height h is drawn y·cos − h·sin
// down the screen (view.ts), which is what an orthographic camera tilted back from straight down by the view's tilt
// draws.
//
// The 2D layer still hides its own things behind rock (debris, scars, marks: depth.ts) until R5.11 moves them in:
// `depth()` renders the rock's depth into the same picture R5.2's column walk did, from the mesh.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BEFORE, BEFORE_ON, DEV_DAY, lightAt, type LightRig, rockGain, setRamp, setSky, SKY, sunHeight } from './light.ts';
import { clayMaterial, GRADE_SHADER, LIGHT_K, RAMP, setVillageGround } from './look.ts';
import { setWorldRegion, setWorldStyle, STYLE_U, styleRig, WORLD_STYLE } from './style.ts';
import { Things3d } from './things.ts';
import { loadNaturePack, NatureScatter } from './nature.ts';
import { buildVillageZoneTexture, getVillagePlan, loadVillagePack, VillageDressing } from './village.ts';
import { MARKS, Marks3d } from './marks.ts';
import { Flames3d } from './flames.ts';
import { Arts3d, IN_3D } from './arts.ts';
import { Vfx3d, type VfxBeat } from '../vfx/vfx3d.ts';
import { VFX_U } from '../vfx/blocks.ts';
import { VFX_EFFECTS } from '../../../content/vfx.ts';
import { Looks3d } from '../vfx/looks3d.ts';

const HELD = new THREE.Color();
import { groundAt } from '../../../core/realtime/ground.ts';
import type { RtEvent, RtFight } from '../../../core/realtime/fight.ts';
import type { Hybrid3d } from './hybrid.ts';
import { Buf, loadPieces, type Piece } from './pieces.ts';
import { loadMark } from '../loadMarks.ts';
import type { RtGround } from '../../../core/realtime/ground.ts';

/** The sun: the painter's (R5.7's), warm and low from the front left; the sky cool; how dark its shadows are. */
const SUN = {
  from: new THREE.Vector3(-0.62, 0.74, 0.28).normalize(),
  color: new THREE.Color(1.0, 0.8, 0.58),
  power: 1.7,
  shadow: 0.75,
  sky: new THREE.Color(0.55, 0.6, 0.95),
  ground: new THREE.Color(0.38, 0.3, 0.26),
  skyPower: 0.4,
  /** Texels of the shadow map, and metres of the view's own size it reaches past each edge. */
  res: 2048,
  margin: 12,
  /** The tallest rock (m) whose shadow the box must reach (a low sun's light setups, light.ts). */
  tall: 16,
};

/**
 * Zoomed out (Jan, 2026-12-11: zoomed out "is mostly how i intend players to play anyway because of the scale").
 * Past `on` metres across the view (and back under `off`, so it doesn't flicker at the line) the world draws less of
 * what can't be seen at that size: the ground's small scatter (pebbles, slabs, grass, low plants) is left out, the
 * bushes stop casting shadows, and the sun's shadow map is drawn every `shadowEvery` frames, its box held still
 * between so the shadows don't slide (zoomed out the shadow pass draws every rock round a view several times the
 * default's size). The duel's default view is about 70 m across. `&lod=0` turns it all off, to compare.
 */
export const FAR = {
  on: 120,
  off: 105,
  shadowEvery: 2,
  /** The ground's sectors built a frame once the fight runs, and how far out (metres from the middle to the view's
   *  nearer edge) the ground is built ahead under the loading screen, so zooming out finds it built. */
  sectors: 2,
  ahead: 70,
  enabled: typeof location === 'undefined' || new URLSearchParams(location.search).get('lod') !== '0',
};

/** Layers: yours and your allies' figures seen through rock, and the foes' (R5.10.34: every fighter). */
export const GHOST = 2;
export const GHOST_FOE = 3;

/**
 * The inventory's gap, no bloom and no tone mapping, as switches (they change the whole picture, which is the light
 * and style's call): `&bloom` (or `&bloom=0.8`, its strength) lets what is brighter than white glow past its edges,
 * as the effects' hearts, fire and flashes are; `&tonemap=agx` or `aces` rolls the brights off instead of clipping.
 */
const POST = (() => {
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
  const bloom = q?.has('bloom') ? Number(q.get('bloom')) || 0.6 : 0;
  const tm = q?.get('tonemap');
  return { bloom, tone: tm === 'agx' ? THREE.AgXToneMapping : tm === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping };
})();

/** How the Pixi world lies on the screen this frame (CSS px): its place, its x scale, and the view's lean (tan tilt). */
export interface WorldView {
  x: number;
  y: number;
  scale: number;
  lean: number;
  width: number;
  height: number;
}

export class World3d {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly scene = new THREE.Scene();
  /** The 3D figures go in here (fig3d/layer.ts, live). */
  readonly figures = new THREE.Group();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
  private readonly ghostCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
  private readonly ghostFoeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
  private readonly sun: THREE.DirectionalLight;
  /** R5.10.7: the sky's light and the ground's bounce, the way the sun stands, and the light setup now (light.ts; K). */
  private readonly sky: THREE.HemisphereLight;
  private readonly sunFrom = SUN.from.clone();
  /** The world day's moment the scene is lit at (the fight's start: RtDuelSetup's `day`), and its light. */
  day = DEV_DAY;
  light: LightRig = BEFORE_ON ? BEFORE : lightAt(DEV_DAY);
  private readonly rocks = new THREE.Group();
  /** The trees, houses and carts (things.ts), once the ground is set. */
  private things: Things3d | null = null;
  /** Instanced floor pebbles, rock-base grass tufts and low canyon scrub (nature.ts). */
  private scatter: NatureScatter | null = null;
  /** Instanced courtyard corner piers, market stalls, lantern posts & alley garlands (village.ts). */
  private villageDress: VillageDressing | null = null;
  /** Seamless 256x256 terrain ground-zoning DataTexture for Village Street roads & courtyards. */
  private villageZoneTex: THREE.DataTexture | null = null;
  /** R5.11: the ground's marks and the fire on it, for the ground they were made for. */
  private marks: { ground: RtGround; marks: Marks3d; flames: Flames3d; arts: Arts3d } | null = null;
  /** The ground: its rolling floor and its models (hybrid.ts). */
  private ground: Hybrid3d | null = null;
  /** The VFX library's effects (vfx/vfx3d.ts), made the first time something plays one: its lights cost every lit
   *  material a little, so a fight that plays none never has them. */
  private vfxLib: Vfx3d | null = null;
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private readonly depthMaterial: THREE.ShaderMaterial;
  private depthTarget: THREE.WebGLRenderTarget | null = null;
  private w = 0;
  private h = 0;
  private res = 1;
  /** Metres the map is to each side (the depth picture covers it). */
  private half = 100;
  /** Timings (ms) of the last frame's draw on the page's thread. */
  lastMs = 0;
  /** The last frame's draw calls, all its passes and the shadow map's together (the counter shows them). */
  lastDraws = 0;
  /** Counts the times the ground drawn grew (a sector built as the view came near): its depth picture is redrawn. */
  groundRev = 0;
  /** Counts the frames the view was aimed for (`view`): what a frame's steps put in the scene is in by the next. */
  private views = 0;
  /** Zoomed far out (FAR): less is drawn. */
  far = false;
  /** The ground's sectors built a frame (hybrid.ts show): all at once under the loading screen, then FAR.sectors. */
  sectorsAFrame = Infinity;

  constructor(background = 0x07080b) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, stencil: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(background, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = POST.tone;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = this.renderer.domElement;
    this.scene.add(this.rocks, this.figures);
    this.scene.matrixWorldAutoUpdate = true;
    this.sun = new THREE.DirectionalLight(SUN.color, SUN.power);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SUN.res, SUN.res);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.intensity = SUN.shadow;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 1200;
    this.scene.add(this.sun, this.sun.target);
    // (R5.10.8: a figure's MToon outline is a second draw of each of its meshes, and the sun's shadow map drew it
    // again in plain depth, uninflated: 138 of a skirmish's 723 draws and a third of its triangles. The outlines are
    // hidden while the shadow map is drawn. The outline is back-sided, so it cast the mesh's front faces and the body
    // its back faces; the body now casts both, and the map is the same, so the figures' own shade is unchanged.)
    const shadowMap = this.renderer.shadowMap;
    const drawShadows = shadowMap.render.bind(shadowMap);
    const hidden: THREE.Material[] = [];
    shadowMap.render = (lights, scene, camera) => {
      if (lights.length)
        this.figures.traverseVisible((o) => {
          const ms = (o as THREE.Mesh).material;
          if (!Array.isArray(ms)) return;
          const line = ms.find((m) => (m as { isOutline?: boolean }).isOutline && m.visible && m.side === THREE.BackSide);
          if (!line || ms.some((m) => m !== line && m.side === THREE.BackSide)) return;
          line.visible = false;
          hidden.push(line);
          for (const m of ms) if (m !== line && m.side === THREE.FrontSide) m.shadowSide = THREE.DoubleSide;
        });
      drawShadows(lights, scene, camera);
      for (const m of hidden) m.visible = true;
      hidden.length = 0;
    };
    // (the god rays read the sun's own shadow matrix, which three updates as it draws the shadow)
    SKY.uSunShadowMat.value = this.sun.shadow.matrix;
    this.sky = new THREE.HemisphereLight(SUN.sky, SUN.ground, SUN.skyPower);
    this.scene.add(this.sky);
    this.setDay(this.day);
    this.ghostCam.layers.set(GHOST);
    this.ghostFoeCam.layers.set(GHOST_FOE);
    this.depthMaterial = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uHalf: { value: 100 } },
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vY = w.z;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uHalf;
        varying float vY;
        void main() {
          // the ground's y in 16 bits over the map, red high and green low (depth.ts)
          float e = floor(clamp((vY + uHalf) / (2.0 * uHalf), 0.0, 1.0) * 65535.0 + 0.5);
          float hi = floor(e / 256.0);
          gl_FragColor = vec4(hi / 255.0, (e - hi * 256.0) / 255.0, 0.0, 1.0);
        }`,
    });
  }

  /**
   * The ground built in the scene (R5.10.13's hybrid; R5.10.16: every kind): its rolling floor and the models the
   * rules placed, from their own folders, in the clay lit by the hour (Jan, 2026-12-08: "leave it as blank ... we need
   * the shape to look first"), the things on it in the same.
   */
  async setGround(g: RtGround, fight?: RtFight) {
    if (this.ground) return;
    setWorldRegion(g.kind);
    this.half = g.half;
    this.depthMaterial.uniforms.uHalf!.value = g.half;
    loadMark('ground');
    const material = clayMaterial({ village: g.kind === 'village' });
    const first = this.compileFirst(material, fight);
    const { RT_FOOTPRINTS } = await import('../../../content/realtimeFootprints.ts');
    const byDir = new Map<string, string[]>();
    for (const nm of new Set(g.props.map((p) => p.name))) {
      const dir = RT_FOOTPRINTS[nm]?.dir;
      if (dir) byDir.set(dir, [...(byDir.get(dir) ?? []), nm]);
    }
    const models = new Map<string, Piece>();
    const [nature, village] = await Promise.all([
      loadNaturePack(),
      g.kind === 'village' ? loadVillagePack() : Promise.resolve(null),
      ...Array.from(byDir).map(async ([dir, names]) => {
        for (const [nm, p] of await loadPieces(dir, names)) models.set(nm, p);
      }),
    ]);
    const { Hybrid3d } = await import('./hybrid.ts');
    loadMark('ground-models');
    if (this.ground) return;
    this.things = new Things3d(material, nature, village);
    this.scene.add(this.things.group);
    loadMark('ground-things');
    if (nature) {
      this.scatter = new NatureScatter(g, nature);
      this.scatter.setFar(this.far);
      this.scene.add(this.scatter.group);
    }
    loadMark('ground-scatter');
    if (village) {
      this.villageZoneTex = buildVillageZoneTexture(g, getVillagePlan(g));
      setVillageGround(this.villageZoneTex, g.half);
      this.villageDress = new VillageDressing(g, village);
      this.scene.add(this.villageDress.group);
    } else {
      setVillageGround(null, g.half);
    }
    loadMark('ground-village');
    this.ground = new Hybrid3d(g, material, models);
    this.ground.setFar(this.far);
    this.rocks.add(this.ground.group);
    // (the first compile's triangle stays till the frame's steps have put the ground's own meshes in: a material no
    // mesh holds for a moment keeps its program all the same, but nothing here leans on that)
    setTimeout(() => {
      this.rocks.remove(first);
      first.geometry.dispose();
    }, 2000);
    loadMark('ground-hybrid');
  }

  /**
   * Starts the ground's own shader compiling as the load begins, while its models are still being fetched: it is by
   * far the longest of the scene's compiles (two seconds and more of a GTX 1650's, the rest a fifth of one each and
   * side by side), so it sets how soon the fight can open. A triangle of no size in the ground's material, with a
   * ground mesh's attributes, is compiled for the composer's target (`warm` says why). The effects' lights are made
   * first, if the fight will have them: a light added later would compile it all again.
   */
  private compileFirst(material: THREE.Material, fight?: RtFight): THREE.Mesh {
    if (fight?.fighters.some((f) => f.bar.some((s) => s && IN_3D.has(s.art)))) this.vfx.readyLights();
    const b = new Buf();
    for (let i = 0; i < 3; i++) {
      b.p.push(0, 0, 0);
      b.n.push(0, 1, 0);
      b.c.push(1, 1, 1);
      b.q.push(0, 0, 0, 0);
    }
    const m = b.mesh(material)!;
    this.rocks.add(m);
    if (!this.composer) this.makeComposer();
    this.renderer.setRenderTarget(this.composer!.renderTarget1);
    this.renderer.compile(this.scene, this.cam);
    this.renderer.setRenderTarget(null);
    loadMark('ground-compiling');
    return m;
  }

  /** Brings the things on the ground up to the rules' (things.ts). */
  syncThings(g: RtGround) {
    this.things?.sync(g);
  }

  /**
   * R5.11: the ground's marks (marks.ts), the arts drawn in 3D (arts.ts) and the fire and its smoke, with what the arts
   * threw (flames.ts), brought up to the rules'.
   */
  syncFire(g: RtGround, dt: number, fight: RtFight) {
    if (!this.marks || this.marks.ground !== g) {
      if (this.marks) {
        this.marks.marks.dispose();
        this.marks.flames.dispose();
        this.scene.remove(this.marks.flames.group);
      }
      const marks = new Marks3d(g);
      const flames = new Flames3d(g);
      this.scene.add(flames.group);
      const arts = new Arts3d(flames);
      this.marks = { ground: g, marks, flames, arts };
      if (this.vfxLib) this.vfxLib.flames = flames;
      // (the arts drawn in 3D light what is round their fire: the library's real lights, made now, as the fight
      // loads, if anyone's bar has such an art, so the lit materials' one recompile is not mid-fight)
      arts.onLight = (x, h, y, size) => this.vfx.play(VFX_EFFECTS['fire-light'], { x, h, y, facing: 0, scale: size });
      if (fight.fighters.some((f) => f.bar.some((s) => s && IN_3D.has(s.art)))) this.vfx.readyLights();
    }
    this.marks.marks.sync(dt);
    this.marks.arts.step(fight, dt);
    this.marks.flames.sync(dt);
  }

  /** R5.11: what happened in the fight's last step, for the arts drawn in 3D. */
  artEvent(e: RtEvent, fight: RtFight) {
    this.marks?.arts.event(e, fight);
  }

  /** A beat in an effect (the VFX library's beat block): set by the fight, which kicks the camera, holds a few
   *  frames and flashes the figures near it. */
  onBeat: VfxBeat | null = null;

  /** The VFX library's effects in this scene (made on first use). */
  get vfx(): Vfx3d {
    if (!this.vfxLib) {
      const lib = (this.vfxLib = new Vfx3d());
      lib.flames = this.marks?.flames ?? null;
      // (a mark lies on the fight's ground; a beat goes to the fight)
      lib.groundAt = (x, y) => (this.marks ? groundAt(this.marks.ground, x, y) : 0);
      lib.onBeat = (w, at, reach) => this.onBeat?.(w, at, reach);
      lib.eye.copy(this.eye);
      this.scene.add(lib.group);
    }
    return this.vfxLib;
  }

  /** R5.11b's converter: the looks drawn in this scene (vfx/looks3d.ts), added to it. */
  makeLooks3d(): Looks3d {
    const l = new Looks3d();
    this.scene.add(l.group);
    return l;
  }

  /** A light held on a bolt in flight, in a look's colour (0 to 255, the screen's): Vfx3d.hold. */
  holdLight(key: number, x: number, h: number, y: number, c: { r: number; g: number; b: number }, strength: number, reach: number) {
    HELD.setRGB(c.r / 255, c.g / 255, c.b / 255, THREE.SRGBColorSpace);
    this.vfx.hold(key, x, h, y, HELD, strength, reach);
  }

  /** The way to the eye (the camera's), for what is drawn far to near. */
  private readonly eye = new THREE.Vector3(0, 1, 0);

  /** The ground's broken models brought up to the rules' (they crumble, in a cloud of their dust: the VFX library's
   *  rock dust at the model's size; the inventory's gap, "no dust when rock breaks"). */
  syncGround() {
    const fell = this.ground?.sync();
    if (!fell?.length) return;
    // (a high realm's blow brings dozens down in a step: the dust of the first few)
    for (const p of fell.slice(0, 6))
      this.vfx.play(VFX_EFFECTS['rock-dust'], { x: p.x, h: p.z, y: p.y, facing: 0, scale: Math.max(0.6, Math.min(3, p.r / 1.5)) });
  }

  /** The ground's counts, for the readout (models placed, triangles), or null before it is set. */
  get groundStats(): { placed: number; tris: number } | null {
    return this.ground ? { placed: this.ground.placed, tris: this.ground.tris } : null;
  }

  /** The canvas's size in CSS px, and its resolution. */
  setSize(w: number, h: number, res: number) {
    if (w === this.w && h === this.h && res === this.res) return;
    this.w = w;
    this.h = h;
    this.res = res;
    this.renderer.setPixelRatio(res);
    this.renderer.setSize(w, h, false);
    this.composer?.dispose();
    this.composer = null;
  }

  /** Aims the camera as the Pixi world lies, and the sun's shadow over what it sees. */
  view(v: WorldView) {
    this.views++;
    const s = v.scale || 1;
    const tilt = Math.atan(v.lean);
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    // the ground point (height 0) under the screen's middle
    const x0 = (v.width / 2 - v.x) / s;
    const y0 = (v.height / 2 - v.y) / (s * cos);
    this.eye.set(0, cos, sin);
    this.vfxLib?.eye.copy(this.eye);
    for (const cam of [this.cam, this.ghostCam, this.ghostFoeCam]) {
      cam.left = -v.width / 2 / s;
      cam.right = v.width / 2 / s;
      cam.top = v.height / 2 / s;
      cam.bottom = -v.height / 2 / s;
      cam.position.set(x0, cos * 1500, y0 + sin * 1500);
      cam.up.set(0, sin, -cos);
      cam.lookAt(x0, 0, y0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
    // the sun's shadow: a box round what the view shows (its ground reaches further north by the rock's height)
    // (a sun lower than the old one casts longer shadows, from rock further off: the box grows by how much further a
    // tall wall's shadow now reaches)
    const tan = (h: number) => h / Math.sqrt(Math.max(1e-4, 1 - h * h));
    const longer = Math.max(0, SUN.tall / Math.max(0.2, tan(sunHeight(this.light))) - SUN.tall / tan(sunHeight(BEFORE)));
    const reach = Math.max(v.width, v.height / Math.max(0.3, cos)) / s / 2 + SUN.margin + longer;
    const c = new THREE.Vector3(x0, 0, y0 - reach * 0.25);
    const sc = this.sun.shadow.camera;
    // (snapped to whole texels, so the shadow's edges don't crawl as the view moves)
    const texel = (reach * 2.6) / SUN.res;
    c.x = Math.round(c.x / texel) * texel;
    c.z = Math.round(c.z / texel) * texel;
    // Zoomed far out (FAR): less drawn, and the shadow map drawn every few frames, its box held still between (the
    // box reaches SUN.margin past the view, so the view never outruns it in a frame or two)
    const across = v.width / s;
    const far = FAR.enabled && (this.far ? across > FAR.off : across > FAR.on);
    if (far !== this.far) {
      this.far = far;
      this.scatter?.setFar(far);
      this.ground?.setFar(far);
      this.renderer.shadowMap.autoUpdate = !far;
      this.renderer.shadowMap.needsUpdate = true;
    }
    const shadowNow = !far || this.views % FAR.shadowEvery === 0;
    if (shadowNow) {
      if (far) this.renderer.shadowMap.needsUpdate = true;
      sc.left = sc.bottom = -reach * 1.3;
      sc.right = sc.top = reach * 1.3;
      sc.updateProjectionMatrix();
    }
    // the ground's sectors round all that (the shadow's box turned any way, and what stands just past it): only those
    // are in the scene (hybrid.ts show); one built now changes the rock's depth picture
    const round = reach * 1.3 * Math.SQRT2 + SUN.tall;
    if (this.ground?.show(c.x - round, c.z - round, c.x + round, c.z + round, this.sectorsAFrame)) this.groundRev++;
    if (shadowNow) {
      this.sun.position.copy(c).addScaledVector(this.sunFrom, 500);
      this.sun.target.position.copy(c);
      this.sun.target.updateMatrixWorld();
    }
  }

  /** Under the loading screen: the ground built out as far as the wheel takes the view (`v`, FAR.ahead's at most),
   *  all at once, so zooming out in the fight finds it built. The next frame's view aims the camera back. */
  buildAhead(v: WorldView) {
    if (FAR.enabled) this.view(v);
  }

  /** How far out (metres to the view's nearer edge) buildAhead's view may reach. */
  get aheadReach() {
    return FAR.ahead;
  }

  /** The fight has begun: the ground's sectors are built a few a frame from now on (FAR.sectors), not all at once. */
  begin() {
    if (FAR.enabled) this.sectorsAFrame = FAR.sectors;
  }

  private makeComposer() {
    const target = new THREE.WebGLRenderTarget(this.w * this.res, this.h * this.res, {
      samples: 4,
      type: THREE.HalfFloatType,
      // (the figures mark their pixels, so the ghost shows only where rock hides one: GHOST_MATERIAL)
      stencilBuffer: true,
    });
    const composer = new EffectComposer(this.renderer, target);
    // (R5.10.8: only the colour is resolved out of the multisampled buffers. Nothing reads the resolved depth or
    // stencil, and resolving a stencil is very slow on Windows' D3D backend (three.js #27799): three resolves a frame
    // took 27 of 49 ms of a GTX 1650's frame. The ghost pass still tests the multisampled depth and stencil, which
    // stay in place.)
    for (const t of [composer.renderTarget1, composer.renderTarget2]) {
      t.resolveDepthBuffer = false;
      t.resolveStencilBuffer = false;
    }
    composer.setPixelRatio(this.res);
    composer.setSize(this.w, this.h);
    composer.addPass(new RenderPass(this.scene, this.cam));
    // every figure, faint where rock nearer the eye hides it (R5.2's silhouette; R5.10.34: everyone's, by side)
    for (const [cam, material] of [
      [this.ghostCam, GHOST_MATERIAL],
      [this.ghostFoeCam, GHOST_FOE_MATERIAL],
    ] as const) {
      const ghost = new RenderPass(this.scene, cam, material);
      ghost.clear = false;
      // (R5.10.8: the scene pass has just brought every matrix up to date this frame, bones and all, so the ghost's
      // pass leaves them as they are: going over the scene's four thousand objects again took 4 to 6 ms of the frame)
      const drawGhost = ghost.render.bind(ghost);
      ghost.render = (...args: Parameters<RenderPass['render']>) => {
        this.scene.matrixWorldAutoUpdate = false;
        drawGhost(...args);
        this.scene.matrixWorldAutoUpdate = true;
      };
      composer.addPass(ghost);
    }
    // (only what is past white glows: the scene's lit clay stays under it, the effects' hearts and fire go over)
    if (POST.bloom > 0)
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(this.w * this.res, this.h * this.res), POST.bloom, 0.45, 0.95));
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE_SHADER);
    this.grade.uniforms.uAspect!.value = this.w / Math.max(1, this.h);
    composer.addPass(this.grade);
    this.composer = composer;
    this.setGrade();
  }

  /** R5.10.7: lights the scene at a moment of the world day (light.ts lightAt): the sun or moon, the sky, the rock's
   *  ramp, the mist, the clouds and god rays, the grade. */
  setDay(day: number) {
    this.day = day;
    const l = (this.light = styleRig(BEFORE_ON ? BEFORE : lightAt(day)));
    this.sunFrom.set(...l.from).normalize();
    this.sun.color.setRGB(...l.sun);
    this.sun.intensity = l.sunPower;
    this.sun.shadow.intensity = l.shadow;
    // (a low sun grazes the ground, so its shadow needs more bias or flat ground shades itself in blotches)
    this.sun.shadow.normalBias = 0.04 * Math.min(4, sunHeight(BEFORE) / Math.max(0.15, sunHeight(l)));
    this.sky.color.setRGB(...l.sky);
    this.sky.groundColor.setRGB(...l.ground);
    this.sky.intensity = l.skyPower;
    setRamp(RAMP, l.ramp);
    // (R5.11: water on the ground holds the hour's sky: marks.ts)
    MARKS.uMarksSky.value.setRGB(...l.ramp.floor);
    LIGHT_K.gain.value = rockGain(l);
    LIGHT_K.mist.value = l.mist;
    setSky(l);
    this.setGrade();
  }

  /** The hour moved on by one double-hour (K in the fight, to look through the day). */
  nextHour() {
    this.setDay(this.day + 1 / 12);
  }

  /** R5.10.7: the world in the next of the two styles being tried, or off (I in the fight; style.ts). */
  nextStyle() {
    setWorldStyle(WORLD_STYLE.at + 1);
    this.setDay(this.day);
  }

  get styleName() {
    return WORLD_STYLE.style.name;
  }

  /**
   * R5.10.7: what the 2D layer lays over the 3D picture by the hour and the style (Jan: the mist "is not affected by
   * the style"): the edge fog's tint (the hour's own mist colour, the noon mist's as white, dimmed by the style) and
   * how dark the frame's corners go.
   */
  atmosphere(): { fog: number; vignette: number } {
    const l = this.light;
    const k = WORLD_STYLE.style.fog;
    const ch = (i: number) => Math.round(255 * Math.min(1, (l.ramp.mist[i]! / 0.86) * k));
    return { fog: (ch(0) << 16) | (ch(1) << 8) | ch(2), vignette: l.grade.vignette };
  }

  private setGrade() {
    const u = this.grade?.uniforms;
    if (!u) return;
    const g = this.light.grade;
    u.uExposure!.value = g.exposure;
    u.uSat!.value = g.sat;
    u.uContrast!.value = g.contrast;
    // (the dark corners are the 2D layer's now, over the fog too: atmosphere(), scene.ts drawAtmosphere)
    u.uVignette!.value = 0;
    (u.uCool!.value as THREE.Vector3).set(...g.cool);
    (u.uWarm!.value as THREE.Vector3).set(...g.warm);
  }

  /** Draws the scene on the canvas (after the renderer's state is reset: Pixi drew last). `dt` moves the mist. */
  render(dt: number) {
    const t = performance.now();
    this.renderer.resetState();
    SKY.uCloudT.value += dt;
    STYLE_U.uStyleTime.value += dt;
    // (R5.10.13: a broken model's fragments fly and sink)
    this.ground?.tick(dt);
    if (this.vfxLib) {
      VFX_U.uSun.value.copy(this.sunFrom);
      this.vfxLib.step(dt);
    }
    if (!this.composer) this.makeComposer();
    // (counted over all the frame's passes, not only the last's)
    const info = this.renderer.info;
    info.autoReset = false;
    info.reset();
    this.composer!.render(dt);
    this.lastDraws = info.render.calls;
    this.lastMs = performance.now() - t;
  }

  /**
   * The rock's depth for the 2D layer (depth.ts): for each texel of a `px` square over the whole map in the ground's
   * frame at lean k, the y of the rock drawn there, red high and green low. Read back without stalling the page. Its
   * rows come as the GPU holds them, row 0 at the south (2026-12-11: the reader flips them as it copies them, and the
   * picture is read into the same buffer each time: two 8 MB pictures made and dropped a read were a pause of the
   * page's own when the garbage was swept, mid-fight).
   */
  async depth(k: number, px: number): Promise<Uint8Array> {
    if (!this.depthTarget || this.depthTarget.width !== px) {
      this.depthTarget?.dispose();
      this.depthTarget = new THREE.WebGLRenderTarget(px, px, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
      });
    }
    const half = this.half;
    const tilt = Math.atan(k);
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const cam = new THREE.OrthographicCamera(-half, half, half * cos, -half * cos, 0.1, 4000);
    cam.position.set(0, cos * 1500, sin * 1500);
    cam.up.set(0, sin, -cos);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const r = this.renderer;
    r.resetState();
    const shadows = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    const figs = this.figures.visible;
    const scat = this.scatter?.group.visible ?? false;
    const vdress = this.villageDress?.group.visible ?? false;
    const fire = this.marks?.flames.group.visible ?? false;
    if (this.scatter) this.scatter.group.visible = false;
    if (this.villageDress) this.villageDress.group.visible = false;
    if (this.marks) this.marks.flames.group.visible = false;
    if (this.vfxLib) this.vfxLib.group.visible = false;
    this.figures.visible = false;
    this.scene.overrideMaterial = this.depthMaterial;
    r.setRenderTarget(this.depthTarget);
    const clear = r.getClearColor(new THREE.Color());
    const alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, cam);
    r.setRenderTarget(null);
    r.setClearColor(clear, alpha);
    this.scene.overrideMaterial = null;
    this.figures.visible = figs;
    if (this.scatter) this.scatter.group.visible = scat;
    if (this.villageDress) this.villageDress.group.visible = vdress;
    if (this.marks) this.marks.flames.group.visible = fire;
    if (this.vfxLib) this.vfxLib.group.visible = true;
    r.shadowMap.enabled = shadows;
    if (this.depthRaw?.length !== px * px * 4) this.depthRaw = new Uint8Array(px * px * 4);
    const raw = this.depthRaw;
    await r.readRenderTargetPixelsAsync(this.depthTarget, 0, 0, px, px, raw);
    return raw;
  }
  private depthRaw: Uint8Array | null = null;

  /**
   * Compiles the shaders of everything in the scene where the browser can off the page's thread, so the first frame
   * doesn't stall on them. The fight calls it under the loading screen, and draws nothing of the scene till it is
   * done: a draw asks for each program at once, and the page then hangs on the compile it was meant to be spared.
   *
   * Two things make the programs compiled here the ones the frame uses. They are compiled for the composer's target,
   * as the frame draws them (three compiles a material for the target bound at the time: with none bound it made
   * each a variant for the screen, which nothing used, and the frame compiled its own while the page waited). And
   * they are compiled two frames on, when the fight's steps have put the things, the sectors in view and the
   * effects' lights in the scene (a light added later recompiles every lit material).
   */
  async warm() {
    const from = this.views;
    const until = performance.now() + 3000;
    while (this.views < from + 2 && performance.now() < until) await new Promise((r) => setTimeout(r, 8));
    // (2026-12-11: the effects' library made now, so its blocks' shaders compile with the rest, and its blocks drawn in
    // the next frame, rather than both by the first rock to break mid-fight: Vfx3d.prime)
    if (FAR.enabled) void this.vfx;
    if (!this.composer) this.makeComposer();
    this.renderer.setRenderTarget(this.composer!.renderTarget1);
    const compiled = this.renderer.compileAsync(this.scene, this.cam);
    this.renderer.setRenderTarget(null);
    await compiled;
    if (FAR.enabled) this.vfx.prime();
    loadMark('warm');
  }

  dispose() {
    this.ground?.dispose();
    this.composer?.dispose();
    this.depthTarget?.dispose();
    this.depthMaterial.dispose();
    this.things?.dispose();
    this.scatter?.dispose();
    this.villageDress?.dispose();
    if (this.villageZoneTex) {
      setVillageGround(null);
      this.villageZoneTex.dispose();
      this.villageZoneTex = null;
    }
    this.marks?.marks.dispose();
    this.marks?.flames.dispose();
    this.vfxLib?.dispose();
    this.renderer.dispose();
  }
}

/** The stencil value a figure's pixels are marked with as the scene is drawn (fig3d/layer.ts). */
export const FIGURE_STENCIL = 1;

/**
 * A figure where rock hides it (yours and your allies'; GHOST_FOE_MATERIAL is the foes'): a cool faint shape, drawn
 * only where something nearer the eye is, and not where that something is a figure: a figure's own coat in front of
 * its body counted, and its body showed grey over the clothes (Jan: "fix that so its only terrain and not clothes
 * too"). The figures mark their pixels in the stencil.
 */
const GHOST_MATERIAL = new THREE.MeshBasicMaterial({
  color: new THREE.Color(0.78, 0.86, 1.0).multiplyScalar(0.26),
  transparent: true,
  opacity: 0.3,
  depthFunc: THREE.GreaterDepth,
  depthWrite: false,
  stencilWrite: true,
  stencilRef: FIGURE_STENCIL,
  stencilFunc: THREE.NotEqualStencilFunc,
  stencilWriteMask: 0,
  // (pulled toward the eye, so the figure's own surface, at the same depth, never passes)
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -400,
});
/** A foe where rock hides it: the same, warm, in the foes' red (the edge marks' and health bars'). */
const GHOST_FOE_MATERIAL = GHOST_MATERIAL.clone();
GHOST_FOE_MATERIAL.color = new THREE.Color(1.0, 0.42, 0.36).multiplyScalar(0.34);

export { DEV_DAY } from './light.ts';
