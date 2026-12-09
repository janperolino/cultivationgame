// R5.10.7, two painting styles side by side (Jan, on two concepts of the same canyon: "make both styles i wanna see").
// What is style here, apart from the rock and the hour (the talk, 2026-12-09):
// - **gritty**: high contrast, shadows deep and a warm near-neutral brown, colour drained in the shade; hard bright
//   edges where the sun catches a corner, grime dark in the creases, a rough surface with drip stains down the faces;
//   dark corners framing the lit middle.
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
  /** The surface's grit (blotches and fine noise) and the drip stains down the faces. */
  grit: number;
  stains: number;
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
  stains: 0,
};

export const WORLD_STYLES: readonly WorldStyle[] = [
  OFF,
  {
    name: 'gritty',
    on: true,
    deepK: 0.45,
    shadeK: 0.62,
    shadeSat: 0.35,
    shadeTint: [1.08, 0.95, 0.82],
    contrast: 1.16,
    sat: 1.08,
    vignette: 0.6,
    exposure: 0.96,
    ridge: 0.7,
    ridgeSun: 0.75,
    valley: 0.75,
    edgePx: 2.2,
    grit: 0.42,
    stains: 0.55,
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
    stains: 0,
  },
];

const Q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
const START = Math.max(
  0,
  WORLD_STYLES.findIndex((s) => s.name === Q?.get('style')),
);

/** The style the world has now. */
export const WORLD_STYLE = { at: START, style: WORLD_STYLES[START]! };

/** The clay's share of the style (look.ts clayMaterial reads these). */
export const STYLE_U = {
  uStyleOn: { value: 0 },
  uRidge: { value: 0 },
  uRidgeSun: { value: 0 },
  uValley: { value: 0 },
  uEdgePx: { value: 1 },
  uGrit: { value: 0 },
  uStains: { value: 0 },
  uTopTint: { value: SANDSTONE.top },
  uFaceTint: { value: SANDSTONE.face },
  uFloorTint: { value: SANDSTONE.floor },
  uFloorTop: { value: SANDSTONE.floorTop },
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
  STYLE_U.uStains.value = s.stains;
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
