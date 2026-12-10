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
    deepK: 0.52,
    shadeK: 0.72,
    shadeSat: 1.2,
    shadeTint: [0.86, 0.91, 1.18],
    contrast: 1.14,
    sat: 1.05,
    vignette: 0.4,
    exposure: 0.96,
    ridge: 0.26,
    ridgeSun: 0.95,
    valley: 0.42,
    edgePx: 1.4,
    grit: 0.08,
    fine: 0,
    stains: 0,
    fog: 0.84,
    paint: 1,
    snow: 0,
    footAO: 0.56,
    strata: 0.82,
    mistBand: 0.32,
  },
  {
    name: 'sacred',
    on: true,
    deepK: 0.54,
    shadeK: 0.76,
    shadeSat: 1.28,
    shadeTint: [0.74, 0.86, 1.32],
    contrast: 1.12,
    sat: 0.98,
    vignette: 0.42,
    exposure: 0.94,
    ridge: 0.22,
    ridgeSun: 0.95,
    valley: 0.36,
    edgePx: 1.4,
    grit: 0.06,
    fine: 0,
    stains: 0,
    fog: 0.92,
    paint: 1,
    snow: 1,
    footAO: 0.46,
    strata: 0.55,
    mistBand: 0.68,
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

const Q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
// (painted default on agy/painterly-style; &style= opens on any style, I cycles through them)
const ASKED = WORLD_STYLES.findIndex((s) => s.name === Q?.get('style'));
const START = ASKED >= 0 ? ASKED : WORLD_STYLES.findIndex((s) => s.name === 'painted');

/** The style the world has now. */
export const WORLD_STYLE = { at: START, style: WORLD_STYLES[START]! };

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
  uStyleTime: { value: 0 },
};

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
