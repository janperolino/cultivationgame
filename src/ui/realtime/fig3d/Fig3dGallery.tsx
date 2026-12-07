// R5.6, the figure in 3D (plan.md): the spike's stage. One VRM figure (Jan's female base in the black-and-gold robe,
// public/fig3d/basebody-f-black-gold-robe.vrm, not committed; &vrm=<file in public/fig3d> any other) drawn live by
// three.js under the fight's own camera, an orthographic
// one tilted back from straight down, on a paved ground of 1 m flags so the tilt reads. Opens on ?rt&fig3d:
// &sheet lays out three tilts by three facings to judge the tilt (&tilts=30,40,50), &clip=Walk_Loop picks the
// motion, &tilt= and &face= set the single view. Dev only: it never fights.
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  BufferAttribute,
  type Object3D,
  AnimationMixer,
  CanvasTexture,
  CircleGeometry,
  Clock,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadClips, retarget } from './clips.ts';
import { relight, sunlight } from './lit.ts';
import { lookOf, rampable, setRamps } from './look.ts';
import { KID, PLAIN, applyShape } from './shape.ts';
import { wash } from './wash.ts';

const Q = new URLSearchParams(location.search);
/** The model shown (a file in public/fig3d/). */
const FILE = Q.get('vrm') ?? 'basebody-f-black-gold-robe.vrm';
const CLIPS = [
  'A_TPose',
  'Idle_Loop',
  'Walk_Loop',
  'Walk_Formal_Loop',
  'Jog_Fwd_Loop',
  'Sprint_Loop',
  'Run_Loop',
  'Rush_Loop',
  'Sword_Idle',
  'Sword_Attack',
  'Punch_Jab',
  'Punch_Cross',
  'Spell_Simple_Shoot',
  'Roll',
  'Hit_Chest',
  'Death01',
];
/** &look=: lit (real light and shadow, the default), wash (the first take), mtoon (as VRoid exports it). */
const LOOK = Q.get('look') ?? 'lit';
const AT = Q.has('at') ? Number(Q.get('at')) : null;
const TILTS = (Q.get('tilts') ?? '30,40,50').split(',').map(Number);
const FACES: [string, number][] = [
  ['toward the eye', 180],
  ['side-on', 90],
  ['away', 0],
];
/** Metres of ground across one cell of the sheet, and across the single view. */
const SPAN = { sheet: 3.4, single: 4.2 };

/** The swing map R5.12's bind stores on a garment (glTF's _CLOTH, loaded as `_cloth`) shown as colour. */
function showCloth(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    const c = mesh.isMesh ? mesh.geometry.getAttribute('_cloth') : undefined;
    if (!c) return;
    const col = new Float32Array(c.count * 3);
    for (let i = 0; i < c.count; i++) {
      const t = c.getX(i);
      col.set([0.15 + 0.85 * t, 0.25 * (1 - Math.abs(2 * t - 1)), 0.9 * (1 - t)], i * 3);
    }
    mesh.geometry.setAttribute('color', new BufferAttribute(col, 3));
    mesh.material = new MeshBasicMaterial({ vertexColors: true });
  });
}

/** A paved ground: 1 m flags, each a little off the next, with moss in the joints. */
function paving(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#5d6a4c';
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const l = 148 + Math.round(rnd() * 22);
      g.fillStyle = `rgb(${l + 8},${l},${l - 14})`;
      g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
      for (let k = 0; k < 40; k++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 60},${rnd() > 0.5 ? 250 : 60},${220},${0.03 + rnd() * 0.04})`;
        g.fillRect(x * 128 + rnd() * 120, y * 128 + rnd() * 120, 4 + rnd() * 14, 3 + rnd() * 8);
      }
    }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(10, 10);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function Fig3dGallery(props: { onBack(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(Q.has('sheet'));
  const [tilt, setTilt] = useState(Number(Q.get('tilt') ?? 40));
  const [face, setFace] = useState(Number(Q.get('face') ?? 180));
  const [clip, setClip] = useState(Q.get('clip') ?? 'Idle_Loop');
  const [note, setNote] = useState('loading the figure…');
  const [lean, setLean] = useState(Number(Q.get('lean')) || 0);
  const live = useRef({ sheet, tilt, face, clip, lean });
  useEffect(() => {
    live.current = { sheet, tilt, face, clip, lean };
  }, [sheet, tilt, face, clip, lean]);

  useEffect(() => {
    const el = host.current!;
    const renderer = new WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.outputColorSpace = SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new Scene();
    scene.background = new Color(0x1b1a1d);
    const groundMat = new MeshStandardMaterial({ map: paving(), roughness: 0.95 });
    const ground = new Mesh(new PlaneGeometry(40, 40), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    // a painted ground, if one has been dropped in (public/fig3d/ground.webp: square, from straight above, tiling;
    // &tile=4 for how many metres one copy covers)
    new TextureLoader().load(
      `${import.meta.env.BASE_URL}fig3d/ground.webp`,
      (t) => {
        const m = Number(Q.get('tile')) || 6;
        t.wrapS = t.wrapT = RepeatWrapping;
        t.repeat.set(40 / m, 40 / m);
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 8;
        groundMat.map = t;
        groundMat.needsUpdate = true;
      },
      undefined,
      () => {},
    );
    // (the figure may lean back from the eye, past the ground's own tilt: the Lean slider, &lean=)
    const leaner = new Group();
    const spot = new Group();
    leaner.add(spot);
    scene.add(leaner);
    if (LOOK === 'lit') sunlight(renderer, scene, { reach: 4 });
    else {
      // (the first take's light and blob of a shadow, for &look=wash and &look=mtoon)
      const sun = new DirectionalLight(0xfff1dc, 2.2);
      sun.position.set(-3, 6, 2.5);
      scene.add(sun, new AmbientLight(0xbfc8dc, 1.1));
      const shadow = new Mesh(
        new CircleGeometry(0.42, 32),
        new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0.1, 0.004, 0.06);
      shadow.scale.set(1.25, 0.8, 1);
      scene.add(shadow);
    }
    const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

    let vrm: VRM | null = null;
    let mixer: AnimationMixer | null = null;
    let playing = '';
    let dead = false;
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    void Promise.all([
      loader.loadAsync(`${import.meta.env.BASE_URL}fig3d/${FILE}`),
      loadClips(),
    ]).then(
      ([gltf]) => {
        if (dead) return;
        vrm = gltf.userData.vrm as VRM;
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(vrm);
        if (LOOK === 'lit') relight(vrm);
        else if (LOOK === 'wash') wash(vrm);
        vrm.scene.traverse((o) => (o.frustumCulled = false));
        // (&bare takes the clothes off and &bald the hair, by their materials' names, to see the body under them;
        // &off=Tops_02,Shoes any pieces by a fragment of their names)
        const strip = [
          Q.has('bare') ? 'CLOTH' : '',
          Q.has('bald') ? 'HAIR' : '',
          ...(Q.get('off') ?? '').split(','),
        ].filter(Boolean);
        if (strip.length)
          vrm.scene.traverse((o) => {
            const m = (o as Mesh).material;
            const name = (Array.isArray(m) ? m[0] : m)?.name ?? '';
            if (strip.some((k) => name.includes(k))) o.visible = false;
          });
        // (&kid a child's shape; &tall=0.93&build=1.14&head=1 any other, shape.ts)
        const num = (k: string, or: number) => (Q.has(k) ? Number(Q.get(k)) || or : or);
        const base = Q.has('kid') ? KID : PLAIN;
        applyShape(vrm, {
          tall: num('tall', base.tall),
          build: num('build', base.build),
          head: num('head', base.head),
        });
        // (&look=<anyone> that person's colours, as a fight rolls them: look.ts)
        if (Q.has('look')) setRamps(rampable(vrm.scene), lookOf(Q.get('look') ?? ''));
        // (&cloth tints a bound garment by its swing map, R5.12: blue follows the skin, red swings freely)
        if (Q.has('cloth')) showCloth(vrm.scene);
        spot.add(vrm.scene);
        // (its spring bones set at rest where it stands, not where it loaded)
        spot.updateMatrixWorld(true);
        vrm.springBoneManager?.reset();
        mixer = new AnimationMixer(vrm.scene);
        setNote('');
        (window as unknown as { fig3dReady?: boolean }).fig3dReady = true;
      },
      (e: unknown) => setNote(`could not load public/fig3d/${FILE} (${String(e)})`),
    );

    const play = async (name: string) => {
      if (!vrm || !mixer || playing === name) return;
      playing = name;
      const c = retarget(await loadClips(), name, vrm);
      if (!c || !mixer) return;
      mixer.stopAllAction();
      mixer.clipAction(c).play();
    };

    const clock = new Clock();
    /** Draws the figure into one rectangle of the canvas (CSS px from the top left), tilted and turned. */
    const view = (
      x: number,
      y: number,
      w: number,
      h: number,
      tiltDeg: number,
      faceDeg: number,
      span: number,
    ) => {
      const t = (tiltDeg * Math.PI) / 180;
      const H = renderer.domElement.clientHeight;
      renderer.setViewport(x, H - y - h, w, h);
      renderer.setScissor(x, H - y - h, w, h);
      const half = span / 2;
      cam.left = -half;
      cam.right = half;
      cam.top = (half * h) / w;
      cam.bottom = (-half * h) / w;
      // tilted back from straight down, looking north (the screen's up is −z)
      cam.position.set(0, 0.8 + Math.cos(t) * 30, Math.sin(t) * 30);
      cam.up.set(0, Math.sin(t), -Math.cos(t));
      cam.lookAt(0, 0.8, 0);
      cam.updateProjectionMatrix();
      // (0 faces away, up the screen: the model faces +z, toward the eye, at rest)
      spot.rotation.y = Math.PI + (faceDeg * Math.PI) / 180;
      leaner.rotation.x = (-live.current.lean * Math.PI) / 180;
      renderer.render(scene, cam);
    };
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, clock.getDelta());
      const L = live.current;
      void play(L.clip);
      // (&at=seconds holds the motion at that moment, for a still to compare)
      if (AT !== null) mixer?.setTime(AT);
      else mixer?.update(dt);
      vrm?.update(dt);
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (renderer.domElement.clientWidth !== W || renderer.domElement.clientHeight !== H)
        renderer.setSize(W, H);
      renderer.setScissorTest(true);
      if (L.sheet) {
        const cw = W / TILTS.length;
        const ch = H / FACES.length;
        FACES.forEach(([, f], r) =>
          TILTS.forEach((tl, c) => view(c * cw, r * ch, cw - 2, ch - 2, tl, f, SPAN.sheet)),
        );
      } else view(0, 0, W, H, L.tilt, L.face, SPAN.single);
    };
    frame();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="rt-viewer">
      <div className="rt-viewer-canvas" ref={host} style={{ position: 'relative' }}>
        {sheet && (
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', color: '#d8cfb8' }}>
            {TILTS.map((t, c) => (
              <div
                key={t}
                style={{
                  position: 'absolute',
                  left: `${((c + 0.5) / TILTS.length) * 100}%`,
                  top: 8,
                  transform: 'translateX(-50%)',
                }}
              >
                {t}°
              </div>
            ))}
            {FACES.map(([n], r) => (
              <div
                key={n}
                style={{ position: 'absolute', left: 10, top: `${(r / FACES.length) * 100 + 2}%` }}
              >
                {n}
              </div>
            ))}
          </div>
        )}
      </div>
      <aside className="rt-viewer-panel">
        <h2>Figure in 3D (R5.6)</h2>
        <p className="rt-viewer-note">
          One VRM figure, live, under the fight&rsquo;s tilted camera. The flags are 1 m. {note}
        </p>
        <div className="rt-viewer-row">
          <button className={sheet ? 'on' : ''} onClick={() => setSheet(!sheet)}>
            Tilt sheet
          </button>
          <button onClick={props.onBack}>Back</button>
        </div>
        <label className="rt-viewer-note">
          Motion{' '}
          <select value={clip} onChange={(e) => setClip(e.target.value)}>
            {CLIPS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="rt-viewer-note">
          Lean {lean}° (the figure leaned back from the eye, past the ground&rsquo;s tilt)
          <input
            type="range"
            min={0}
            max={45}
            value={lean}
            onChange={(e) => setLean(Number(e.target.value))}
          />
        </label>
        {!sheet && (
          <>
            <label className="rt-viewer-note">
              Tilt {tilt}°
              <input
                type="range"
                min={0}
                max={65}
                value={tilt}
                onChange={(e) => setTilt(Number(e.target.value))}
              />
            </label>
            <label className="rt-viewer-note">
              Facing {face}° (0 away, 180 toward the eye)
              <input
                type="range"
                min={0}
                max={359}
                value={face}
                onChange={(e) => setFace(Number(e.target.value))}
              />
            </label>
          </>
        )}
      </aside>
    </div>
  );
}
