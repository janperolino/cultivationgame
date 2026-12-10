// R5.10.7, two painting styles side by side (Jan, on two concepts of the same canyon: "make both styles i wanna see").
// What is style here, apart from the rock and the hour (the talk, 2026-12-09):
// - **dramatic** (first built as "gritty"; Jan: "the gritty aint it ... too much noise is the biggest part", and of his
//   snowy dusk concept and the gold one: "its not the colours and texture. These two have the same style"): a pool of
//   sun over deep shade, high contrast, dark corners framing the lit middle; light catching the corners; surfaces in
//   broad smooth planes, no grit and no stains. The shade keeps the hour's own colour (blue at a snowy dusk, warm brown
//   in a gold canyon: that is the scene's, not the style's), only deeper.
// - **soft**: low contrast, shadows light and a clear lavender, colour even everywhere; soft weak edges, clean
//   surfaces; even to the frame's edge.
// Both share one stand-in sandstone (ochre tops, red-brown faces, a dusty floor; the canyon's painted reference, art/
// terrain/To paint/canyon-190m) on the clay until the painted textures come, so only the style differs between them.
// `off` is the clay as R5.10.13 left it. I in the fight steps through them, &style= opens on one.
//
// The edges and creases are lines a few pixels wide along each mesh's sharp edges, marked once when it is first drawn
// (edges.ts): ridges catch a bright line, creases go dark. (Blender's viewport cavity and Babylon's screen-space
// curvature find them from a depth pass, which this fight can't afford: it is CPU-bound and does not resolve its depth.
// A curvature read off the normals per pixel, madebyevan.com's, lit whole facets of these coarse meshes.)
import * as THREE from 'three';
import type { RtGroundKind } from '../../../content/realtimeGround.ts';
import type { LightRig } from './light.ts';

type RGB = readonly [number, number, number];

export interface WorldStyle {
  name: string;
  /** The material and the edges on (off: the clay as it was). */
  on: boolean;
  /** The ramp's dark end: each multiplied by k, its colour kept by `sat` (0 grey) and tinted. */
  deepK: number;
  shadeK: number;
  shadeSat: number;
  shadeTint: RGB;
  /** On the hour's grade: contrast and saturation multiplied, the vignette and exposure set and multiplied. */
  contrast: number;
  sat: number;
  vignette: number;
  exposure: number;
  /** Bright edges: how bright, and how much the sun decides it (1 only sunlit edges, 0 every edge alike). */
  ridge: number;
  ridgeSun: number;
  /** Dark creases. */
  valley: number;
  /** How wide the edges' lines are (pixels). */
  edgePx: number;
  /** The surface's broad soft shifts of colour (blotches metres across), its fine grit, and drip stains down the faces. */
  grit: number;
  fine: number;
  stains: number;
  /** The edge fog's brightness under the hour's mist colour (world.ts atmosphere). */
  fog: number;
  /** Unified painterly mode (real brush washes, warm/slate strata bands, base contact AO, recess mist). */
  paint?: number;
  /** Upward-facing snow/frost accumulation ("Sacred wilderness" art direction). */
  snow?: number;
  /** Base contact AO where rock meets floor (0 to 1). */
  footAO?: number;
  /** Horizontal sedimentary strata strength (warm ochre + cool slate shale bands). */
  strata?: number;
  /** Low-lying recess mist strength in the ground shader. */
  mistBand?: number;
  /** Selective painterly detail contrast (0 uniform, 1 calm broad gouache planes + crisp focal edges/crevices). */
  detailFocus?: number;
}

/** The stand-in sandstone, shared by both styles (linear light). */
export const SANDSTONE = {
  top: new THREE.Color(0.55, 0.4, 0.22),
  face: new THREE.Color(0.5, 0.25, 0.14),
  floor: new THREE.Color(0.38, 0.3, 0.24),
  /** Below this height (m) a top is the floor. */
  floorTop: 1.5,
};

const OFF: WorldStyle = {
  name: 'off',
  on: false,
  deepK: 1,
  shadeK: 1,
  shadeSat: 1,
  shadeTint: [1, 1, 1],
  contrast: 1,
  sat: 1,
  vignette: -1,
  exposure: 1,
  ridge: 0,
  ridgeSun: 0,
  valley: 0,
  edgePx: 1,
  grit: 0,
  fine: 0,
  stains: 0,
  fog: 1,
};

export const WORLD_STYLES: readonly WorldStyle[] = [
  OFF,
  {
    name: 'painted',
    on: true,
    deepK: 0.5,
    shadeK: 0.7,
    shadeSat: 1.12,
    shadeTint: [0.89, 0.88, 1.08],
    contrast: 1.16,
    sat: 1.06,
    vignette: 0.42,
    exposure: 0.96,
    ridge: 0.34,
    ridgeSun: 0.95,
    valley: 0.54,
    edgePx: 1.8,
    grit: 0.08,
    fine: 0,
    stains: 0,
    fog: 0.82,
    paint: 1,
    snow: 0,
    footAO: 0.66,
    strata: 0.94,
    mistBand: 0.26,
    detailFocus: 1,
  },
  {
    name: 'dramatic',
    on: true,
    deepK: 0.6,
    shadeK: 0.78,
    shadeSat: 1,
    shadeTint: [1, 1, 1],
    contrast: 1.1,
    sat: 1.05,
    vignette: 0.4,
    exposure: 0.98,
    ridge: 0.7,
    ridgeSun: 0.85,
    valley: 0.45,
    edgePx: 2,
    grit: 0.1,
    fine: 0,
    stains: 0,
    fog: 0.82,
    paint: 0,
    snow: 0,
    footAO: 0,
    strata: 0,
    mistBand: 0,
  },
  {
    name: 'soft',
    on: true,
    deepK: 1.9,
    shadeK: 1.3,
    shadeSat: 1.25,
    shadeTint: [0.98, 0.9, 1.18],
    contrast: 0.86,
    sat: 0.96,
    vignette: 0.12,
    exposure: 1.06,
    ridge: 0.28,
    ridgeSun: 0.3,
    valley: 0.18,
    edgePx: 4,
    grit: 0.08,
    fine: 0,
    stains: 0,
    fog: 1,
    paint: 0,
    snow: 0,
    footAO: 0,
    strata: 0,
    mistBand: 0,
  },
];

export interface RegionPalette {
  floorA: RGB;
  floorB: RGB;
  top: RGB;
  faceWarm: RGB;
  faceDark: RGB;
  faceAccent: RGB;
  strataK: number;
  moss: number;
  meadowMix: number;
  meadowTint: RGB;
  /** Half-width (0..1 of arena center corridor) of the organic worn dirt path/clearing winding through grassy biomes. */
  pathWidth: number;
  /** Per-region sunlit and shadow light-ramp color balance (neutralizes orange sun on cool alpine/field/highland biomes). */
  sunTint: RGB;
  shadeTint: RGB;
  /** Per-region valley mist multiplier (boosted in Broken Highlands gorges). */
  mistK: number;
  stoneTint: RGB;
}

/** Per-region painterly rock, ground, and light palettes (linear light) mapped to the 6-biome xianxia concept look. */
export const REGION_PALETTES: Record<Exclude<RtGroundKind, 'none'>, RegionPalette> = {
  // 03 Ochre Canyon: deep cool slate-violet shadow floor, golden-amber sun pool, bold burnt-ochre + slate-blue strata
  canyon: {
    floorA: [0.24, 0.21, 0.23],
    floorB: [0.42, 0.32, 0.22],
    top: [0.64, 0.44, 0.21],
    faceWarm: [0.76, 0.47, 0.20],
    faceDark: [0.28, 0.16, 0.11],
    faceAccent: [0.22, 0.31, 0.48],
    strataK: 1.0,
    moss: 0.0,
    meadowMix: 0.0,
    meadowTint: [0.78, 0.90, 0.60],
    pathWidth: 0.0,
    sunTint: [1.04, 0.98, 0.90],
    shadeTint: [0.90, 0.89, 1.14],
    mistK: 1.0,
    stoneTint: [1.0, 1.0, 1.0],
  },
  // 02 Mountain Pass: crisp cool silver-lavender alpine granite cliffs, pale sunlit rims, cool slate-grey scree floor
  pass: {
    floorA: [0.27, 0.28, 0.34],
    floorB: [0.38, 0.38, 0.43],
    top: [0.50, 0.52, 0.58],
    faceWarm: [0.46, 0.48, 0.55],
    faceDark: [0.18, 0.21, 0.30],
    faceAccent: [0.33, 0.38, 0.50],
    strataK: 0.48,
    moss: 0.04,
    meadowMix: 0.0,
    meadowTint: [0.70, 0.82, 0.62],
    pathWidth: 0.35,
    sunTint: [0.78, 0.88, 1.15],
    shadeTint: [0.76, 0.85, 1.26],
    mistK: 1.25,
    stoneTint: [0.46, 0.78, 1.85],
  },
  // 06 Broken Highlands: cool fractured slate-grey gorge cliffs, patchy dusty-olive highland grass + dirt trail, deep gorge mist
  highlands: {
    floorA: [0.34, 0.29, 0.23],
    floorB: [0.46, 0.39, 0.30],
    top: [0.45, 0.48, 0.54],
    faceWarm: [0.43, 0.46, 0.52],
    faceDark: [0.18, 0.21, 0.29],
    faceAccent: [0.27, 0.34, 0.47],
    strataK: 0.64,
    moss: 0.38,
    meadowMix: 0.78,
    meadowTint: [0.84, 0.98, 0.66],
    pathWidth: 0.28,
    sunTint: [0.84, 0.92, 1.10],
    shadeTint: [0.78, 0.86, 1.22],
    mistK: 2.2,
    stoneTint: [0.48, 0.80, 1.80],
  },
  // 04 Ancient Forest: warm sunlit packed-earth clearing/path, deep mossy olive undergrowth, cool mossy grey granite
  forest: {
    floorA: [0.34, 0.25, 0.17],
    floorB: [0.48, 0.36, 0.23],
    top: [0.43, 0.46, 0.50],
    faceWarm: [0.41, 0.44, 0.48],
    faceDark: [0.19, 0.22, 0.27],
    faceAccent: [0.28, 0.33, 0.40],
    strataK: 0.22,
    moss: 0.56,
    meadowMix: 0.94,
    meadowTint: [0.64, 0.88, 0.54],
    pathWidth: 0.42,
    sunTint: [0.92, 0.97, 1.02],
    shadeTint: [0.84, 0.89, 1.12],
    mistK: 0.9,
    stoneTint: [0.56, 0.82, 1.48],
  },
  // 01 Open Field: fresh golden-sage olive meadow, warm winding footpath, cool pale blue-grey weathered granite boulders
  field: {
    floorA: [0.37, 0.30, 0.21],
    floorB: [0.49, 0.40, 0.28],
    top: [0.47, 0.49, 0.55],
    faceWarm: [0.45, 0.47, 0.53],
    faceDark: [0.21, 0.24, 0.31],
    faceAccent: [0.33, 0.37, 0.46],
    strataK: 0.20,
    moss: 0.30,
    meadowMix: 0.90,
    meadowTint: [0.84, 1.06, 0.68],
    pathWidth: 0.30,
    sunTint: [0.88, 0.96, 1.08],
    shadeTint: [0.82, 0.89, 1.16],
    mistK: 0.75,
    stoneTint: [0.58, 0.84, 1.52],
  },
  // 05 Village Street: warm swept golden-ochre courtyard earth, pale dressed stone edging, mossy wall borders
  village: {
    floorA: [0.39, 0.31, 0.24],
    floorB: [0.52, 0.42, 0.31],
    top: [0.49, 0.48, 0.47],
    faceWarm: [0.50, 0.46, 0.42],
    faceDark: [0.26, 0.25, 0.27],
    faceAccent: [0.33, 0.36, 0.42],
    strataK: 0.28,
    moss: 0.22,
    meadowMix: 0.32,
    meadowTint: [0.76, 0.92, 0.58],
    pathWidth: 0.58,
    sunTint: [0.94, 0.96, 1.00],
    shadeTint: [0.88, 0.89, 1.08],
    mistK: 0.5,
    stoneTint: [0.78, 0.86, 1.05],
  },
};

export type BrushPresetId = 'calm' | 'balanced' | 'textured';

/** Selective-detail brushwork presets (`&brush=calm|balanced|textured`): open-plane quietness & flat-brush stepping. */
export const BRUSH_PRESETS: Record<BrushPresetId, { openDetail: number; brushStep: number }> = {
  calm: { openDetail: 0.08, brushStep: 0.42 },
  balanced: { openDetail: 0.2, brushStep: 0.22 },
  textured: { openDetail: 0.36, brushStep: 0.12 },
};

const Q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
// (painted default on agy/painterly-style; &style= opens on any style, I cycles through them)
const ASKED = WORLD_STYLES.findIndex((s) => s.name === Q?.get('style'));
const START = ASKED >= 0 ? ASKED : WORLD_STYLES.findIndex((s) => s.name === 'painted');
const ASKED_BRUSH = Q?.get('brush') as BrushPresetId | null;
const START_BRUSH: BrushPresetId = ASKED_BRUSH && ASKED_BRUSH in BRUSH_PRESETS ? ASKED_BRUSH : 'balanced';

/** The style the world has now. */
export const WORLD_STYLE = { at: START, style: WORLD_STYLES[START]! };

const C0 = REGION_PALETTES.canyon;

/** The clay's share of the style (look.ts clayMaterial & painterlyNatureMaterial read these). */
export const STYLE_U = {
  uStyleOn: { value: 0 },
  uRidge: { value: 0 },
  uRidgeSun: { value: 0 },
  uValley: { value: 0 },
  uEdgePx: { value: 1 },
  uGrit: { value: 0 },
  uFine: { value: 0 },
  uStains: { value: 0 },
  uTopTint: { value: SANDSTONE.top },
  uFaceTint: { value: SANDSTONE.face },
  uFloorTint: { value: SANDSTONE.floor },
  uFloorTop: { value: SANDSTONE.floorTop },
  uPaint: { value: 0 },
  uSnow: { value: 0 },
  uFootAO: { value: 0 },
  uStrata: { value: 0 },
  uMistBand: { value: 0 },
  uDetailFocus: { value: 0 },
  uOpenDetail: { value: BRUSH_PRESETS[START_BRUSH].openDetail },
  uBrushStep: { value: BRUSH_PRESETS[START_BRUSH].brushStep },
  uRegFloorA: { value: new THREE.Color(...C0.floorA) },
  uRegFloorB: { value: new THREE.Color(...C0.floorB) },
  uRegTop: { value: new THREE.Color(...C0.top) },
  uRegFaceWarm: { value: new THREE.Color(...C0.faceWarm) },
  uRegFaceDark: { value: new THREE.Color(...C0.faceDark) },
  uRegFaceAccent: { value: new THREE.Color(...C0.faceAccent) },
  uRegStrataK: { value: C0.strataK },
  uRegMoss: { value: C0.moss },
  uRegMeadow: { value: C0.meadowMix },
  uRegMeadowTint: { value: new THREE.Color(...C0.meadowTint) },
  uRegPathWidth: { value: C0.pathWidth },
  uRegSunTint: { value: new THREE.Color(...C0.sunTint) },
  uRegShadeTint: { value: new THREE.Color(...C0.shadeTint) },
  uRegMistK: { value: C0.mistK },
  uRegStoneTint: { value: new THREE.Color(...C0.stoneTint) },
  uStyleTime: { value: 0 },
};

/** Applies a region's painterly rock/earth/moss palette to the shared terrain & scatter uniforms. */
export function setWorldRegion(kind: RtGroundKind) {
  const p = kind === 'none' ? REGION_PALETTES.canyon : REGION_PALETTES[kind];
  STYLE_U.uRegFloorA.value.setRGB(...p.floorA);
  STYLE_U.uRegFloorB.value.setRGB(...p.floorB);
  STYLE_U.uRegTop.value.setRGB(...p.top);
  STYLE_U.uRegFaceWarm.value.setRGB(...p.faceWarm);
  STYLE_U.uRegFaceDark.value.setRGB(...p.faceDark);
  STYLE_U.uRegFaceAccent.value.setRGB(...p.faceAccent);
  STYLE_U.uRegStrataK.value = p.strataK;
  STYLE_U.uRegMoss.value = p.moss;
  STYLE_U.uRegMeadow.value = p.meadowMix;
  STYLE_U.uRegMeadowTint.value.setRGB(...p.meadowTint);
  STYLE_U.uRegPathWidth.value = p.pathWidth;
  STYLE_U.uRegSunTint.value.setRGB(...p.sunTint);
  STYLE_U.uRegShadeTint.value.setRGB(...p.shadeTint);
  STYLE_U.uRegMistK.value = p.mistK;
  STYLE_U.uRegStoneTint.value.setRGB(...p.stoneTint);
}

/** Switches the selective-detail brushwork preset (`calm`, `balanced`, `textured`). */
export function setBrushPreset(id: BrushPresetId) {
  const b = BRUSH_PRESETS[id];
  STYLE_U.uOpenDetail.value = b.openDetail;
  STYLE_U.uBrushStep.value = b.brushStep;
}

/** Puts the world in style `at` (an index into WORLD_STYLES); the caller lights it again (world.ts setDay). */
export function setWorldStyle(at: number) {
  const n = WORLD_STYLES.length;
  WORLD_STYLE.at = ((at % n) + n) % n;
  const s = (WORLD_STYLE.style = WORLD_STYLES[WORLD_STYLE.at]!);
  STYLE_U.uStyleOn.value = s.on ? 1 : 0;
  STYLE_U.uRidge.value = s.ridge;
  STYLE_U.uRidgeSun.value = s.ridgeSun;
  STYLE_U.uValley.value = s.valley;
  STYLE_U.uEdgePx.value = s.edgePx;
  STYLE_U.uGrit.value = s.grit;
  STYLE_U.uFine.value = s.fine;
  STYLE_U.uStains.value = s.stains;
  STYLE_U.uPaint.value = s.paint ?? 0;
  STYLE_U.uSnow.value = s.snow ?? 0;
  STYLE_U.uFootAO.value = s.footAO ?? 0;
  STYLE_U.uStrata.value = s.strata ?? 0;
  STYLE_U.uMistBand.value = s.mistBand ?? 0;
  STYLE_U.uDetailFocus.value = s.detailFocus ?? 0;
}
setWorldStyle(START);

const scale = (c: RGB, k: number, sat: number, tint: RGB): RGB => {
  const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
  return [0, 1, 2].map((i) => (l + (c[i]! - l) * sat) * k * tint[i]!) as unknown as RGB;
};

/** The hour's light as the style paints it: its ramp's dark end and its grade changed, the rest as the hour has it. */
export function styleRig(l: LightRig, s: WorldStyle = WORLD_STYLE.style): LightRig {
  if (!s.on) return l;
  return {
    ...l,
    ramp: {
      ...l.ramp,
      deep: scale(l.ramp.deep, s.deepK, s.shadeSat, s.shadeTint),
      shade: scale(l.ramp.shade, s.shadeK, s.shadeSat, s.shadeTint),
    },
    grade: {
      ...l.grade,
      contrast: l.grade.contrast * s.contrast,
      sat: l.grade.sat * s.sat,
      exposure: l.grade.exposure * s.exposure,
      vignette: s.vignette >= 0 ? s.vignette : l.grade.vignette,
    },
  };
}
