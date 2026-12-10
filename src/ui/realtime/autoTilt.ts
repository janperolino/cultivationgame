// The tilt that eases itself (`&autotilt`, a trial; Jan, of turning or tilting the camera by hand: "the player still
// has to move it themselves"). The camera stays where it is set (45°) until rock nearer the eye hides you or the foe
// nearest you; then it eases steeper, toward straight down, as far as it takes to see over that rock, and once the
// rock is passed it waits a little and eases back slowly (Tears of the Kingdom's delayed recovery: no snap back the
// moment a wall clears). It only ever tilts, never turns, so WASD keeps its ways.
//
// The view is an orthographic camera tilted back from straight down by t: from a point, the line toward the eye
// goes down the screen's way on the ground (south, looking north) and climbs 1 / tan t metres a metre. Rock h metres
// above the point, d metres along that way, hides it while h > d / tan t, so it is seen over when tan t ≤ d / h.

/** The trial's numbers: the lowest tilt it goes to (degrees; past it the ghost shows the rest), the height up a
 *  figure that must show (m, at a fighter's own size), the seconds it waits once clear, how fast it eases steeper
 *  and back (per second), the degrees of margin it takes over the rock's edge, and the metres along it looks (the
 *  peaks past the arena's edge are far taller than anything that stands in front of a fighter). */
export const AUTO_TILT = { floor: 15, body: 1.0, hold: 0.7, down: 3, up: 1.2, margin: 3, reach: 50 };

/**
 * The steepest tilt from which a point (x, y) at height z is seen over the ground (`heightAt`), no more than `base`
 * degrees nor less than `floor`. `wayX`, `wayY` is the ground's way down the screen (0, 1 looking north); `step` the
 * metres between samples; `peak` the ground's highest point (past where the line clears it, nothing can hide).
 */
export function clearTilt(
  heightAt: (x: number, y: number) => number,
  x: number,
  y: number,
  z: number,
  base: number,
  opts: { step: number; peak: number; floor?: number; wayX?: number; wayY?: number; margin?: number },
): number {
  const floor = opts.floor ?? AUTO_TILT.floor;
  const wx = opts.wayX ?? 0;
  const wy = opts.wayY ?? 1;
  const tb = Math.tan((base * Math.PI) / 180);
  if (tb <= 0 || opts.peak <= z) return base;
  let need = tb;
  // (past (peak − z)·tan base along, the line is over every peak at the base tilt)
  const far = Math.min(AUTO_TILT.reach, (opts.peak - z) * tb + opts.step);
  for (let d = opts.step; d <= far; d += opts.step) {
    const h = heightAt(x + wx * d, y + wy * d) - z;
    if (h > 0 && d / h < need) need = d / h;
  }
  if (need >= tb) return base;
  const t = (Math.atan(need) * 180) / Math.PI - (opts.margin ?? AUTO_TILT.margin);
  return Math.max(floor, Math.min(base, t));
}

/** The eased tilt: steeper quickly as rock hides, back slowly once it has been clear `hold` seconds. */
export class AutoTilt {
  /** The tilt shown (degrees), never more than the base. */
  now = 90;
  private clearFor = 0;

  /** One frame: `need` the tilt that sees everyone it watches, `base` the tilt set by hand. Returns the tilt shown. */
  step(need: number, base: number, dt: number): number {
    if (this.now > base) this.now = base;
    if (need < this.now - 0.01) {
      this.clearFor = 0;
      this.now += (need - this.now) * (1 - Math.exp(-dt * AUTO_TILT.down));
    } else if (need < base - 0.01 && need < this.now + 0.5) {
      // (still behind the rock, held where it sees over it: the wait starts only once it is passed)
      this.clearFor = 0;
    } else {
      this.clearFor += dt;
      if (this.clearFor >= AUTO_TILT.hold) this.now += (Math.min(need, base) - this.now) * (1 - Math.exp(-dt * AUTO_TILT.up));
    }
    if (Math.abs(this.now - base) < 0.01) this.now = base;
    return this.now;
  }
}
