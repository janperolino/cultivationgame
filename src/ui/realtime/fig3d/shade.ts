// R5.10.7, the figures' half (plan.md): the figure shaded by the canyon's own rules, so a figure and the rock it
// stands on read as one painting. Jan: "not sure, maybe try multiple", so the fight carries a few looks side by side
// and L steps through them (&figlook= opens on one). How shipped games put figures in a painted world (the survey in
// plan.md's Log, R5.10.7): no one paints a moving figure with real brush strokes in real time; the ones that sit a
// figure inside a painted world (Death's Door, Hi-Fi Rush, Genshin's ramps) keep a toon shader that takes the world's
// light ramp, its coloured shadows and its brushwork, plus a line to hold the silhouette.
//
// Each look is numbers on one patch of MToon (the shader three-vrm gives every VRoid material), so a switch changes
// uniforms and a few material values, never a shader:
// - **A painted ramp.** How lit a point is (MToon's own light, sun and shadow) is read through three tones, deep,
//   shade and lit, each the cloth's colour times a tint off the canyon's ramp (world3d/look.ts RAMP: a cool mauve
//   shade under a warm gold light), so shade is coloured, never grey. `bands` steps it (1: two flat tones, a cel; 2:
//   three, gouache) or leaves it smooth (0).
// - **A brushed terminator.** The edge between light and shade is moved by noise fixed to the model's rest pose, so
//   it wanders like a brush and stays on the cloth as the figure moves (no swimming). `streak` stretches the noise
//   down the body, as strokes follow drapery.
// - **The rim** (MToon's own): a warm edge where a surface turns from the eye, lifting the figure off the ground.
// - **A thin line** in the figure's own shade (MToon's outline, coloured from the lit cloth darkened), its width in
//   screen pixels whatever the zoom, so a figure 40 px tall keeps its silhouette against the rock.
// - **The ambient** share: how much of the sky's flat light is kept; less of it lets the ramp's tones show.
//
// The garments' own colours wait for Jan's painted textures (his call); this shades whatever colour they carry.
import type { VRM } from '@pixiv/three-vrm';
import { Color, type Material, type Mesh, type Object3D, type ShaderMaterial, Vector2, type WebGLRenderer } from 'three';
import { CLOUD_GLSL, SKY } from '../world3d/light.ts';

/** A figure look's numbers. */
export interface FigLook {
  name: string;
  /** Off: MToon as the fight had it before (wash.ts's numbers), to compare. */
  on: boolean;
  /** The three tones, as tints on the cloth's colour (linear light). */
  deep: readonly [number, number, number];
  shade: readonly [number, number, number];
  lit: readonly [number, number, number];
  /** Cool light added in the shade (linear), as a painter puts the sky's colour into a shadow. */
  cool: readonly [number, number, number];
  /** How far the blacks are lifted to a warm umber (nothing in the painting is black), and the colours' saturation
   *  (1 as they are, 0 grey). */
  lift: number;
  sat: number;
  /** 0 a smooth ramp; 1 two flat tones; 2 three. */
  bands: number;
  /** How wide the turn from light to shade is (in N·L; small is a hard edge). */
  soft: number;
  /** Where the turn sits (−1 to 1; below 0 leaves more of the figure in the light). */
  shift: number;
  /** How far the brush noise moves the edge (in N·L), and how long its strokes run down the body (1 round). */
  brush: number;
  streak: number;
  /** How fine the brush is (strokes a metre across). */
  grain: number;
  /** The share of the sky's flat light kept. */
  ambient: number;
  /** The rim: its colour, strength, how tight to the edge (MToon's fresnel power), and how much the light tints it. */
  rim: number;
  rimPower: number;
  rimTight: number;
  /** The line: its width in screen pixels (0 none), and how dark it is against the lit cloth (0 black, 1 the cloth). */
  line: number;
  lineTone: number;
}

/** Off the canyon's ramp (world3d/look.ts RAMP): deep cool slate-violet shade, dusty rose half-light, warm amber sun. */
const BASE: Omit<FigLook, 'name'> = {
  on: true,
  deep: [0.34, 0.32, 0.46],
  shade: [0.62, 0.56, 0.65],
  lit: [1.14, 1.01, 0.85],
  cool: [0.016, 0.02, 0.04],
  lift: 0.55,
  sat: 0.92,
  bands: 0,
  soft: 0.32,
  shift: 0.1,
  brush: 0.48,
  streak: 2.5,
  grain: 9,
  ambient: 0.48,
  rim: 0.36,
  rimPower: 3.2,
  rimTight: 0,
  line: 0.95,
  lineTone: 0.38,
};

export const FIG_LOOKS: readonly FigLook[] = [
  // the recommended: the canyon's ramp, soft and brushed, a warm rim, a thin line in the cloth's own shade
  { ...BASE, name: 'painted' },
  // crisp anime: two flat tones, a hard edge, a cool violet shade, a bright tight rim, a darker line
  {
    ...BASE,
    name: 'cel',
    deep: [0.56, 0.54, 0.76],
    shade: [0.56, 0.54, 0.76],
    lit: [1.04, 1.0, 0.95],
    cool: [0.01, 0.012, 0.03],
    lift: 0.35,
    sat: 1,
    bands: 1,
    soft: 0.03,
    brush: 0.06,
    streak: 1,
    rim: 0.65,
    rimPower: 6,
    line: 1,
    lineTone: 0.28,
  },
  // gouache: three flat tones, each edge brushed in long strokes down the drapery, no rim, a heavier line
  {
    ...BASE,
    name: 'gouache',
    deep: [0.38, 0.33, 0.46],
    shade: [0.7, 0.6, 0.62],
    lit: [1.1, 1.0, 0.84],
    bands: 2,
    soft: 0.5,
    brush: 0.9,
    streak: 4,
    grain: 6,
    ambient: 0.45,
    rim: 0,
    line: 1.6,
    lineTone: 0.4,
  },
  // ink and wash (manhua): pale washes over warm paper, a dark ink line, the colour quietened
  {
    ...BASE,
    name: 'ink',
    deep: [0.5, 0.5, 0.56],
    shade: [0.72, 0.72, 0.76],
    lit: [1.1, 1.06, 0.98],
    cool: [0.02, 0.022, 0.03],
    lift: 0.9,
    sat: 0.55,
    soft: 0.12,
    brush: 0.6,
    streak: 3,
    ambient: 0.7,
    rim: 0,
    line: 1.7,
    lineTone: 0.1,
  },
  // as the fight was before this phase (wash.ts's MToon numbers), to compare
  { ...BASE, name: 'before', on: false },
];

const Q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
const START = Math.max(
  0,
  FIG_LOOKS.findIndex((l) => l.name === Q?.get('figlook')),
);

/** The uniforms every figure material shares: a switch sets them once for all. */
const U = {
  figOn: { value: 1 },
  figDeep: { value: new Color() },
  figShade: { value: new Color() },
  figLit: { value: new Color() },
  figBands: { value: 0 },
  figSoft: { value: 0.3 },
  figShift: { value: 0 },
  figBrush: { value: 0 },
  figStreak: { value: 1 },
  figGrain: { value: 8 },
  figAmb: { value: 1 },
  figCool: { value: new Color() },
  figLift: { value: 0 },
  figSat: { value: 1 },
  figLinePx: { value: 0 },
  figViewH: { value: 1080 },
  /** The figure being drawn's hit flash (0 to 1), set as each of its meshes is drawn: flashFigure. */
  figFlash: { value: 0 },
};

/**
 * A figure's hit flash (the inventory's gap: the 2D bodies flashed, the 3D figures never did): `flash` read as each
 * of its meshes is drawn and set on the uniform every figure material shares. A material drawn twice running does not
 * send its uniforms again, so one is marked to when the value changes.
 */
export function flashFigure(root: Object3D, flash: () => number) {
  root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    o.onBeforeRender = (_r, _s, _c, _g, m) => {
      const v = flash();
      if (U.figFlash.value === v) return;
      U.figFlash.value = v;
      (m as ShaderMaterial).uniformsNeedUpdate = true;
    };
  });
}

/** The look the figures have now. */
export const FIG_SHADE = { at: START, look: FIG_LOOKS[START]! };

interface MToonLike extends Material {
  isMToonMaterial?: boolean;
  isOutline?: boolean;
  outlineColorFactor: Color;
  outlineLightingMixFactor: number;
  parametricRimColorFactor: Color;
  parametricRimFresnelPowerFactor: number;
  parametricRimLiftFactor: number;
  rimLightingMixFactor: number;
}

const FRAG_PARS = /* glsl */ `
varying vec3 vFigRest;
varying vec3 vFigWorld;
${CLOUD_GLSL}
float figCloud = 0.0;
uniform float figOn;
uniform vec3 figDeep;
uniform vec3 figShade;
uniform vec3 figLit;
uniform float figBands;
uniform float figSoft;
uniform float figShift;
uniform float figBrush;
uniform float figStreak;
uniform float figGrain;
uniform float figAmb;
uniform vec3 figCool;
uniform float figLift;
uniform float figSat;
uniform float figFlash;
float figN = 0.5;
float figH( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float figNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( figH( i ), figH( i + vec3( 1, 0, 0 ) ), f.x ), mix( figH( i + vec3( 0, 1, 0 ) ), figH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( figH( i + vec3( 0, 0, 1 ) ), figH( i + vec3( 1, 0, 1 ) ), f.x ), mix( figH( i + vec3( 0, 1, 1 ) ), figH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
    f.z );
}
vec3 figPaint( vec3 base, float s ) {
  // (the colours quietened, and the darks lifted toward a warm umber: nothing in the painting is black)
  float l = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
  base = mix( vec3( l ), base, figSat );
  base = mix( base, vec3( 0.075, 0.055, 0.045 ), figLift * ( 1.0 - smoothstep( 0.0, 0.08, l ) ) );
  if ( figBands > 0.5 ) s = floor( s * figBands + 0.5 ) / figBands;
  vec3 t = mix( figDeep, figShade, smoothstep( 0.0, 0.5, s ) );
  t = mix( t, figLit, smoothstep( 0.5, 1.0, s ) );
  return base * t + figCool * ( 1.0 - s ) * 3.14159;
}
`;

const VERT_PARS = /* glsl */ `
varying vec3 vFigRest;
varying vec3 vFigWorld;
uniform float figLinePx;
uniform float figViewH;
`;

const done = new WeakSet<Material>();
const mats = new Set<MToonLike>();
const viewSize = new Vector2();

/** Readies a model's MToon materials for the looks (once a material), and sets the look on them. */
export function shadeFigure(vrm: VRM) {
  vrm.scene.traverse((o) => {
    const ms = (o as Mesh).material;
    if (!ms) return;
    for (const m of (Array.isArray(ms) ? ms : [ms]) as MToonLike[]) {
      if (!m.isMToonMaterial || done.has(m)) continue;
      done.add(m);
      mats.add(m);
      const before = m.onBeforeCompile;
      const key = m.customProgramCacheKey.bind(m);
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        Object.assign(shader.uniforms, U, SKY);
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', `${VERT_PARS}\nvoid main() {`)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFigRest = position;')
          .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  vFigWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
          .replace(
            'vec3 outlineOffset = outlineWidthFactor * worldNormalLength * objectNormal;',
            // (a width in screen pixels: an orthographic camera spans 2 / P[1][1] world units over the view's height)
            `float figW = figLinePx > 0.0 ? figLinePx * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * figViewH ) : outlineWidthFactor;
    vec3 outlineOffset = figW * worldNormalLength * objectNormal;`,
          );
        shader.fragmentShader = shader.fragmentShader
          // (before MToon's own light functions, which read them)
          .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
          .replace(
            '  shading = shading + shadingShift;\n  shading = linearstep( -1.0 + shadingToonyFactor, 1.0 - shadingToonyFactor, shading );',
            `  shading = shading + shadingShift;
  if ( figOn > 0.5 ) {
    shading = dotNL + figShift + ( figN - 0.5 ) * figBrush;
    shading = linearstep( -figSoft, figSoft, shading ) * ( 1.0 - figCloud );
  } else {
    shading = linearstep( -1.0 + shadingToonyFactor, 1.0 - shadingToonyFactor, shading );
  }`,
          )
          .replace(
            'vec3 col = lightColor * BRDF_Lambert( mix( material.shadeColor, material.diffuseColor, shading ) );',
            `vec3 col = lightColor * BRDF_Lambert( figOn > 0.5 ? figPaint( material.diffuseColor, shading ) : mix( material.shadeColor, material.diffuseColor, shading ) );`,
          )
          // (struck: the whole figure, its line too, toward a warm white)
          .replace(
            '  #ifdef OPAQUE\n    diffuseColor.a = 1.0;',
            '  col = mix( col, vec3( 1.0, 0.96, 0.9 ), figFlash * 0.85 );\n\n  #ifdef OPAQUE\n    diffuseColor.a = 1.0;',
          )
          .replaceAll(
            'reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
            'reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor ) * ( figOn > 0.5 ? figAmb : 1.0 );',
          )
          .replace(
            '// #include <lights_fragment_begin>',
            `// #include <lights_fragment_begin>
  {
    // (the brush: two octaves of noise on the rest pose, stretched down the body by figStreak)
    vec3 bp = vFigRest * figGrain * vec3( 1.0, 1.0 / figStreak, 1.0 );
    figN = figNoise( bp ) * 0.65 + figNoise( bp * 2.3 + 11.0 ) * 0.35;
    figCloud = cloudAt( vFigWorld );
  }`,
          );
      };
      m.customProgramCacheKey = () => `${key()}|figshade`;
      // (the line's pixels are the target's being drawn into: the composer's, or the canvas)
      m.onBeforeRender = (renderer: WebGLRenderer) => {
        const rt = renderer.getRenderTarget();
        U.figViewH.value = rt ? rt.height : renderer.getDrawingBufferSize(viewSize).y;
      };
      m.needsUpdate = true;
      apply(m, FIG_SHADE.look);
    }
  });
}

/** One material's own values for a look (MToon keeps the rim and the line's colour per material). */
function apply(m: MToonLike, l: FigLook) {
  if (!l.on) {
    // (as wash.ts left them: no rim, a line of no width)
    m.parametricRimColorFactor.setRGB(0, 0, 0);
    m.rimLightingMixFactor = 0;
    return;
  }
  // (none on hair: on a dark head of strands a rim reads as speckles)
  m.parametricRimColorFactor.setRGB(1, 0.82, 0.6).multiplyScalar(/_HAIR/.test(m.name) ? 0 : l.rim);
  m.parametricRimFresnelPowerFactor = l.rimPower;
  m.parametricRimLiftFactor = l.rimTight;
  m.rimLightingMixFactor = 1;
  if (m.isOutline) {
    m.outlineColorFactor.setRGB(l.lineTone, l.lineTone * 0.92, l.lineTone * 0.95);
    m.outlineLightingMixFactor = 1;
  }
}

/** Puts every figure in look `at` (an index into FIG_LOOKS). */
export function setFigLook(at: number) {
  const n = FIG_LOOKS.length;
  FIG_SHADE.at = ((at % n) + n) % n;
  const l = (FIG_SHADE.look = FIG_LOOKS[FIG_SHADE.at]!);
  U.figOn.value = l.on ? 1 : 0;
  U.figDeep.value.setRGB(...l.deep);
  U.figShade.value.setRGB(...l.shade);
  U.figLit.value.setRGB(...l.lit);
  U.figBands.value = l.bands;
  U.figSoft.value = l.soft;
  U.figShift.value = l.shift;
  U.figBrush.value = l.brush;
  U.figStreak.value = l.streak;
  U.figGrain.value = l.grain;
  U.figAmb.value = l.ambient;
  U.figCool.value.setRGB(...l.cool);
  U.figLift.value = l.lift;
  U.figSat.value = l.sat;
  U.figLinePx.value = l.on ? l.line : 0;
  for (const m of mats) apply(m, l);
}

setFigLook(START);
