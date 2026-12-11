/** Production map camera units are stage pixels per li. */
export const MAP_MAX_SCALE = .16;
export const MAP_FIT_ROOM = 1.15;
export const MAP_PLACE_SCALE = .03;

export function mapFitScale(
  bounds: readonly [number, number, number, number], openW: number, openH: number,
) {
  return Math.min(MAP_MAX_SCALE,
    openW / (Math.max(1, bounds[2] - bounds[0]) * MAP_FIT_ROOM),
    openH / (Math.max(1, bounds[3] - bounds[1]) * MAP_FIT_ROOM));
}
export const clampMapScale = (scale: number, minimum: number) =>
  Math.max(minimum, Math.min(MAP_MAX_SCALE, scale));
