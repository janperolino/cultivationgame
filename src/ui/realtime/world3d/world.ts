// R5.10, the fight drawn in 3D (plan.md; Jan: "lets just build it on actual 3d"): the one three.js scene under the
// fight's fixed orthographic camera, drawn first on the fight's one canvas, with Pixi's layer (the effects, the marks
// and the UI, R5.11's to bring in) drawn over it on the same WebGL context, each renderer's state reset between them
// (Pixi's guide, "Mixing PixiJS and Three.js").
//
// What it holds: the canyon's rock, built from the layout (rockGround.ts, in GroundView's worker) and drawn live, a
// sector a mesh, in the painterly look (look.ts); the dressing as painted cards standing in it; and the 3D figures
// (fig3d/layer.ts, live), so rock nearer the eye hides them by the depth buffer. The sun casts real shadows over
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
import type { RockMesh } from '../rockGround.ts';
import { detail, loadImage } from '../rockBake.ts';
import { BEFORE, BEFORE_ON, DEV_DAY, lightAt, type LightRig, rockGain, setRamp, setSky, SKY, sunHeight } from './light.ts';
import { clayMaterial, GRADE_SHADER, LIGHT_K, LOOK, RAMP, rockMaterial } from './look.ts';
import { setWorldStyle, styleRig, WORLD_STYLE } from './style.ts';
import { Things3d } from './things.ts';
import { MARKS, Marks3d } from './marks.ts';
import { Flames3d } from './flames.ts';
import { Arts3d } from './arts.ts';
import type { RtEvent, RtFight } from '../../../core/realtime/fight.ts';
import type { Kit3d } from './kit.ts';
import type { Hybrid3d } from './hybrid.ts';
import { uprightDepth } from './upright.ts';
import type { RtGround } from '../../../core/realtime/ground.ts';
import { CANYON_KIT, RT_TERRAIN_KITS } from '../../../content/realtimeKit.ts';

/** The sun: the painter's (rockBake.ts's), warm and low from the front left; the sky cool; how dark its shadows are. */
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

/** Layers: the cards (left out of the depth pass), and your own figure seen through rock. */
export const CARDS = 1;
export const GHOST = 2;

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
  private readonly sun: THREE.DirectionalLight;
  /** R5.10.7: the sky's light and the ground's bounce, the way the sun stands, and the light setup now (light.ts; K). */
  private readonly sky: THREE.HemisphereLight;
  private readonly sunFrom = SUN.from.clone();
  /** The world day's moment the scene is lit at (the fight's start: RtDuelSetup's `day`), and its light. */
  day = DEV_DAY;
  light: LightRig = BEFORE_ON ? BEFORE : lightAt(DEV_DAY);
  private readonly rocks = new THREE.Group();
  private readonly sectors = new Map<string, THREE.Group>();
  private rock: { material: THREE.Material; time: { value: number } } | null = null;
  private cards: THREE.SpriteMaterial[][] = [];
  /** The boulders, stones and trees (things.ts), once the rock's paint is in. */
  private things: Things3d | null = null;
  /** R5.11: the ground's marks and the fire on it, for the ground they were made for. */
  private marks: { ground: RtGround; marks: Marks3d; flames: Flames3d; arts: Arts3d } | null = null;
  /** R5.10.1: the canyon's cliffs from the kit's pieces (kit.ts), in place of the sectors of computed rock. */
  private kit: Kit3d | Hybrid3d | null = null;
  /** R5.10.1: the kit's own painted material's mist clock, once it wears the kit's paint (kitArt.ts). */
  private kitTime: { value: number } | null = null;
  /** The rock's stand-in paint (the face strip and the ground patch), kept for the kit's material. */
  private paintTex: { face: THREE.Texture; top: THREE.Texture } | null = null;
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private readonly depthMaterial: THREE.ShaderMaterial;
  private depthTarget: THREE.WebGLRenderTarget | null = null;
  private w = 0;
  private h = 0;
  private res = 1;
  /** Metres the map is to each side (the depth picture covers it). */
  private half = 100;
  /** Whether there is rock to draw (a canyon): without it the scene draws only the figures, over a clear canvas. */
  hasRock = false;
  /** Timings (ms) of the last frame's draw on the page's thread. */
  lastMs = 0;

  constructor(background = 0x07080b) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, stencil: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(background, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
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
    this.cam.layers.enable(CARDS);
    this.ghostCam.layers.set(GHOST);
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

  /** The rock's paint (the stand-ins: the painted face strip and ground, until Codex paints the strata material). */
  async paint(half: number, faceUrl: string, topUrl: string, cards: HTMLCanvasElement[][]) {
    this.half = half;
    this.depthMaterial.uniforms.uHalf!.value = half;
    const face = await detail(faceUrl, 18);
    const image = await loadImage(topUrl);
    const top = new THREE.Texture(image);
    top.wrapS = top.wrapT = THREE.RepeatWrapping;
    top.colorSpace = THREE.SRGBColorSpace;
    top.anisotropy = 8;
    top.needsUpdate = true;
    this.paintTex = { face, top };
    this.rock = rockMaterial(face, top, LOOK);
    this.cards = cards.map((row) =>
      row.map((cv) => {
        const t = new THREE.CanvasTexture(cv);
        t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.SpriteMaterial({ map: t, color: 0xd8c8b0, alphaTest: 0.3 });
      }),
    );
    this.tintCards();
    this.things = new Things3d(this.rock.material);
    this.scene.add(this.things.group);
    this.hasRock = true;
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
      this.marks = { ground: g, marks, flames, arts: new Arts3d(flames) };
    }
    this.marks.marks.sync(dt);
    this.marks.arts.step(fight, dt);
    this.marks.flames.sync(dt);
  }

  /** R5.11: what happened in the fight's last step, for the arts drawn in 3D. */
  artEvent(e: RtEvent, fight: RtFight) {
    this.marks?.arts.event(e, fight);
  }

  get painted() {
    return !!this.rock;
  }

  /** R5.10.1: builds the ground from the kit's pieces on the rules' snapped grid (after paint()). */
  async setKit(g: RtGround, grid = false, clay = false, look = '', dress = true) {
    if (!this.rock || this.kit) return;
    const m = await import('./kit.ts');
    // (the ground kind's own kit, R5.10.6's registry; the canyon's stands in for a kind that has none yet; &kitlook=b
    // the look study's jointed columns)
    const set = look.includes('b')
      ? (await import('../../../content/realtimeKit.ts')).CANYON_KIT_COLUMNS
      : (RT_TERRAIN_KITS[g.kind as keyof typeof RT_TERRAIN_KITS] ?? CANYON_KIT);
    // (R5.10.13: the hybrid ground has no kit: its models come with its props)
    const pieces = g.props ? new Map() : await m.loadKit(set);
    if (this.kit || !this.rock) return;
    // (clay: plain lit colour, the strata's tints and no painted textures or mist, to judge the shapes alone; painted:
    // the kit's own textures and doodads once they are painted, the rock's stand-ins until then)
    let material: THREE.Material = this.rock.material;
    if (clay) {
      // (lit by the hour as the rock is: look.ts clayMaterial)
      material = clayMaterial();
      // (blank means all of it: the things on the ground take the clay too, and the painted cards stay off)
      if (this.things) {
        this.scene.remove(this.things.group);
        this.things.dispose();
      }
      this.things = new Things3d(material);
      this.scene.add(this.things.group);
      this.cards = [];
    } else {
      const art = await (await import('./kitArt.ts')).loadKitArt();
      if (this.kit || !this.rock) return;
      if (art && this.paintTex) {
        // (the look study's take A: the paint reads the kit's tiers, docs/mockups/r5-10-1-kit-look.md)
        const k = g.kit;
        const tierTex = k ? new THREE.DataTexture(Float32Array.from(k.tiers, (t) => t * k.tier), k.n, k.n, THREE.RedFormat, THREE.FloatType) : null;
        if (tierTex) tierTex.needsUpdate = true;
        const paint = k && tierTex && look.includes('a') ? { ...art.paint, tiers: { tex: tierTex, half: k.half, cell: k.cell, n: k.n, tier: k.tier } } : art.paint;
        const lookMat = rockMaterial(this.paintTex.face, this.paintTex.top, look.includes('a') ? { ...LOOK, mistTop: 4 } : LOOK, paint);
        material = lookMat.material;
        this.kitTime = lookMat.time;
        this.cards = art.cards.map((row) =>
          row.map((c) => {
            const t = new THREE.CanvasTexture(c.canvas);
            t.colorSpace = THREE.SRGBColorSpace;
            const mat = new THREE.SpriteMaterial({ map: t, alphaTest: 0.3 });
            mat.userData = { w: c.w, h: c.h };
            return mat;
          }),
        );
        this.tintCards();
      }
    }
    if (g.props) {
      // R5.10.13: the hybrid ground: its rolling floor and the models the rules placed, from their own folders
      const { RT_FOOTPRINTS } = await import('../../../content/realtimeFootprints.ts');
      const byDir = new Map<string, string[]>();
      for (const nm of new Set(g.props.map((p) => p.name))) {
        const dir = RT_FOOTPRINTS[nm]?.dir;
        if (dir) byDir.set(dir, [...(byDir.get(dir) ?? []), nm]);
      }
      const models = new Map<string, import('./kit.ts').Piece>();
      for (const [dir, names] of byDir) for (const [nm, p] of await m.loadPieces(dir, names)) models.set(nm, p);
      const { Hybrid3d } = await import('./hybrid.ts');
      if (this.kit || !this.rock) return;
      this.kit = new Hybrid3d(g, material, models);
      this.kitMaterial = material;
      this.rocks.add(this.kit.group);
      return;
    }
    // (the set pieces the rules stood: Jan's Tripo buttes and terraces, drawn from public/kit/tripo/)
    const sets = [...new Set(g.kit!.sets.map((s) => s.name))];
    const all = new Map([...pieces, ...(sets.length ? await m.loadPieces('kit/tripo/', sets) : [])]);
    // (R5.10.12: the kind's dressing, the canyon's standing in for a kind with none yet; its glTF pieces from
    // public/kit/dress/, its own blocks made here; &nodress leaves it off)
    const { RT_DRESS, CANYON_DRESS, RT_DRESS_DIR } = await import('../../../content/realtimeDress.ts');
    const layers = dress ? (RT_DRESS[g.kind as keyof typeof RT_DRESS] ?? CANYON_DRESS) : [];
    const names = [...new Set(layers.flatMap((l) => l.pieces))];
    const files = names.filter((nm) => !nm.startsWith('block:'));
    if (files.length) for (const [nm, p] of await m.loadPieces(RT_DRESS_DIR, files)) all.set(nm, p);
    if (names.length > files.length) {
      const { dressBlock } = await import('./dressBlocks.ts');
      for (const nm of names) if (nm.startsWith('block:')) all.set(nm, dressBlock(Number(nm.slice(6))));
    }
    if (this.kit || !this.rock) return;
    this.kitDress = layers;
    this.kit = new m.Kit3d(g, material, all, set, grid, layers);
    this.kitMaterial = material;
    this.kitPieces = all;
    this.addCards(this.kit.group, this.kit.dress);
    this.rocks.add(this.kit.group);
  }

  private kitMaterial: THREE.Material | null = null;
  private kitDress: readonly import('../../../content/realtimeDress.ts').RtDressLayer[] = [];
  private kitPieces: Awaited<ReturnType<typeof import('./kit.ts').loadKit>> | null = null;

  /**
   * R5.10.6, the arena editor: builds the kit's cliffs again from the ground's grid as it now stands (after a stroke),
   * with the same paint. Synchronous once the kit is up: the pieces and material are kept from setKit.
   */
  async rebuildKit(g: RtGround, grid = false) {
    if (!this.kit || !this.kitMaterial || !this.kitPieces || g.props) return;
    const m = await import('./kit.ts');
    const set = RT_TERRAIN_KITS[g.kind as keyof typeof RT_TERRAIN_KITS] ?? CANYON_KIT;
    const old = this.kit;
    this.rocks.remove(old.group);
    old.dispose();
    this.kit = new m.Kit3d(g, this.kitMaterial, this.kitPieces, set, grid, this.kitDress);
    this.addCards(this.kit.group, this.kit.dress);
    this.rocks.add(this.kit.group);
  }

  private cursorMesh: THREE.LineSegments | null = null;
  /**
   * R5.10.6, the arena editor's brush: an outline of the cells it paints, drawn over everything at the height it
   * stands (x0, y0, x1, y1 in metres on the ground), or none.
   */
  cursor(box: readonly [number, number, number, number] | null, h = 0, color = 0xfff1c8) {
    if (!box) {
      if (this.cursorMesh) this.cursorMesh.visible = false;
      return;
    }
    if (!this.cursorMesh) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(8 * 3 * 2), 3));
      const mat = new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 });
      this.cursorMesh = new THREE.LineSegments(geo, mat);
      this.cursorMesh.renderOrder = 20;
      this.cursorMesh.frustumCulled = false;
      this.cursorMesh.layers.set(CARDS);
      this.scene.add(this.cursorMesh);
    }
    const [x0, y0, x1, y1] = box;
    const y = h + 0.05;
    // (the square at its height, and its corners dropped to the floor so a raised brush reads)
    const p = [x0, y, y0, x1, y, y0, x1, y, y0, x1, y, y1, x1, y, y1, x0, y, y1, x0, y, y1, x0, y, y0];
    for (const [cx, cz] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) p.push(cx, y, cz, cx, 0, cz);
    const attr = this.cursorMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    (attr.array as Float32Array).set(p);
    attr.needsUpdate = true;
    (this.cursorMesh.material as THREE.LineBasicMaterial).color.setHex(color);
    this.cursorMesh.visible = true;
  }

  /** R5.10.1: the kit's breakable blocks brought up to the rules' (whole, cracked, rubble). */
  syncKit() {
    this.kit?.sync();
  }

  /** R5.10.1: the kit's counts, for the readout (pieces set, triangles), or null without one. */
  get kitStats(): { placed: number; tris: number } | null {
    return this.kit ? { placed: this.kit.placed, tris: this.kit.tris } : null;
  }

  /** Puts a sector's rock in (replacing what it had), with its dressing as cards. */
  setSector(at: [number, number], m: RockMesh) {
    const id = `${at[0]},${at[1]}`;
    const old = this.sectors.get(id);
    if (old) {
      this.rocks.remove(old);
      old.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
      this.sectors.delete(id);
    }
    if (!m.position.length || !this.rock) return;
    const group = new THREE.Group();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
    g.setAttribute('cue', new THREE.BufferAttribute(m.cue, 4));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.rock.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    this.addCards(group, m.dress);
    this.rocks.add(group);
    this.sectors.set(id, group);
  }

  /** The dressing as painted cards (rockGround.ts's dress: x, y, z, kind, size, five a card). */
  private addCards(group: THREE.Group, d: Float32Array) {
    for (let i = 0; i + 4 < d.length; i += 5) {
      const mats = this.cards[d[i + 3]!] ?? this.cards[0];
      if (!mats?.length) break;
      const mat = mats[Math.floor(i / 5) % mats.length]!;
      const s = new THREE.Sprite(mat);
      const size = d[i + 4]! * 1.6;
      // (a painted card has its own size in metres and stands on its foot; a drawn stand-in is a square)
      const m = mat.userData as { w?: number; h?: number };
      if (m.w && m.h) {
        s.center.set(0.5, 0.02);
        s.scale.set(m.w * d[i + 4]!, m.h * d[i + 4]!, 1);
      } else {
        s.center.set(0.5, 0.1);
        s.scale.set(size, size * 0.8, 1);
      }
      s.position.set(d[i]!, d[i + 2]!, d[i + 1]!);
      s.layers.set(CARDS);
      group.add(s);
    }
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
    const s = v.scale || 1;
    const tilt = Math.atan(v.lean);
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    // the ground point (height 0) under the screen's middle
    const x0 = (v.width / 2 - v.x) / s;
    const y0 = (v.height / 2 - v.y) / (s * cos);
    for (const cam of [this.cam, this.ghostCam]) {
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
    sc.left = sc.bottom = -reach * 1.3;
    sc.right = sc.top = reach * 1.3;
    sc.updateProjectionMatrix();
    this.sun.position.copy(c).addScaledVector(this.sunFrom, 500);
    this.sun.target.position.copy(c);
    this.sun.target.updateMatrixWorld();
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
    // your own figure, faint where rock nearer the eye hides it (R5.2's silhouette)
    const ghost = new RenderPass(this.scene, this.ghostCam, GHOST_MATERIAL);
    ghost.clear = false;
    // (R5.10.8: the scene pass has just brought every matrix up to date this frame, bones and all, so the ghost's pass
    // leaves them as they are: going over the scene's four thousand objects again took 4 to 6 ms of the page's frame)
    const drawGhost = ghost.render.bind(ghost);
    ghost.render = (...args: Parameters<RenderPass['render']>) => {
      this.scene.matrixWorldAutoUpdate = false;
      drawGhost(...args);
      this.scene.matrixWorldAutoUpdate = true;
    };
    composer.addPass(ghost);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE_SHADER);
    this.grade.uniforms.uAspect!.value = this.w / Math.max(1, this.h);
    composer.addPass(this.grade);
    this.composer = composer;
    this.setGrade();
  }

  /** R5.10.7: lights the scene at a moment of the world day (light.ts lightAt): the sun or moon, the sky, the rock's
   *  ramp, the mist, the clouds and god rays, the cards, the grade. */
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
    this.tintCards();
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

  /** The dressing cards (flat pictures, unlit) tinted by the light: each on the colour it was made with. */
  private tintCards() {
    for (const m of this.cards.flat()) {
      const base = (m.userData.base as THREE.Color | undefined) ?? (m.userData.base = m.color.clone());
      m.color.copy(base).multiply(new THREE.Color(...this.light.card));
    }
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
    if (this.rock) this.rock.time.value += dt;
    SKY.uCloudT.value += dt;
    if (this.kitTime) this.kitTime.value += dt;
    // (R5.10.13: a broken model's fragments fly and sink)
    if (this.kit && 'tick' in this.kit) this.kit.tick(dt);
    if (!this.composer) this.makeComposer();
    this.composer!.render(dt);
    this.lastMs = performance.now() - t;
  }

  /**
   * The rock's depth for the 2D layer (depth.ts): for each texel of a `px` square over the whole map in the ground's
   * frame at lean k (row 0 at the north), the y of the rock drawn there, red high and green low. Read back without
   * stalling the page.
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
    const fire = this.marks?.flames.group.visible ?? false;
    if (this.marks) this.marks.flames.group.visible = false;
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
    if (this.marks) this.marks.flames.group.visible = fire;
    r.shadowMap.enabled = shadows;
    const raw = new Uint8Array(px * px * 4);
    await r.readRenderTargetPixelsAsync(this.depthTarget, 0, 0, px, px, raw);
    const out = new Uint8Array(px * px * 4);
    for (let row = 0; row < px; row++) out.set(raw.subarray((px - 1 - row) * px * 4, (px - row) * px * 4), row * px * 4);
    return out;
  }

  /** Compiles the rock's shaders where the browser can off the page's thread, so the first frame doesn't stall. */
  async warm() {
    await this.renderer.compileAsync(this.scene, this.cam);
  }

  dispose() {
    for (const g of this.sectors.values())
      g.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
    this.sectors.clear();
    this.kit?.dispose();
    this.composer?.dispose();
    this.depthTarget?.dispose();
    this.depthMaterial.dispose();
    this.rock?.material.dispose();
    this.things?.dispose();
    this.marks?.marks.dispose();
    this.marks?.flames.dispose();
    this.renderer.dispose();
  }
}

/** The stencil value a figure's pixels are marked with as the scene is drawn (fig3d/layer.ts). */
export const FIGURE_STENCIL = 1;

/**
 * Your own figure where rock hides it: a cool faint shape, drawn only where something nearer the eye is, and not where
 * that something is a figure: a figure's own coat in front of its body counted, and its body showed grey over the
 * clothes (Jan: "fix that so its only terrain and not clothes too"). The figures mark their pixels in the stencil.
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
// (seen through rock as it stands, not as it leans: world3d/upright.ts)
uprightDepth(GHOST_MATERIAL);

export { DEV_DAY } from './light.ts';
