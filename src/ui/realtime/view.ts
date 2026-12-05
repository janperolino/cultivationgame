// R3, the view test (plan.md): the angled view's maths and the sun. Jan picked top-down; the tilt stays in the dev
// screen as a switch (V) to look again. R3's drawn-only test ground (a ledge, a hill, a stone that toppled) is gone:
// R5a made the ground real (core/realtime/ground.ts, drawn by groundView.ts).
//
// The camera is an orthographic one tilted back from straight down by `tilt` (0 is top-down). The world container is
// squashed by cos(tilt) on y, so the floor and every Studio look lie on the ground like decals; a height z then sits
// z·tan(tilt) up the container's y, which comes out on screen as z·sin(tilt), as it would in a real tilted camera.

/** Degrees: the 3/4 preset V flips to, the slider's top and a [ or ] step (R4: the rig lies flat under any tilt). */
export const VIEW = { preset: 50, max: 65, step: 5 };

/** Degrees a painted ground is painted at (Jan: a painting bakes in one tilt): the blockout B saves is drawn at it. */
export const PAINT_TILT = 40;

/** The sun the top-down view's shadows fall from: down and to the right, a share of a thing's height long. */
export const SUN = { x: 0.55, y: 0.75, k: 0.45 };

/** The sun's offset for a thing z above its ground, scaled down as the view tilts (the tilt shows the gap itself). */
export function sunOffset(z: number, topDown: number) {
  return { x: SUN.x * z * SUN.k * topDown, y: SUN.y * z * SUN.k * topDown };
}
