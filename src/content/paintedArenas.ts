// R5.7, the painted ground (plan.md): arenas the fight wears as a painting (the Disco Elysium way). The code lays the
// arena out and B in the dev fight saves its blockout at the painted tilt; a painter paints over it, and the fight
// shows the painting while walking, heights and hiding still read the code's layout under it.
//
// An arena is matched to a fight's ground by its print (groundPrint in ui/realtime/groundView.ts: a hash of the
// layout's heights, shown in the blockout's file name), so a painting is only ever worn by the layout it was painted
// over. Its paintings live in `art/terrain/To paint/<id>/outputs/`: `<id>.png` the ground as it stands and
// `<id>-broken.png` the same ground broken (request.md there says how they are made). Until they are painted, the
// dev fight's `&paint=grey` wears the blockout itself as a stand-in, to check the line-up.
import type { RtGroundKind } from './realtimeGround.ts';

export interface PaintedArena {
  /** Its folder under `art/terrain/To paint/`, and its paintings' names. */
  id: string;
  kind: RtGroundKind;
  /** The layout it was painted over (groundPrint). */
  print: string;
  /** Degrees of tilt it was painted at (PAINT_TILT when it was saved): it is worn only at that tilt. */
  tilt: number;
  /** Where the arena lies on the painted sheet, in the sheet's pixels (the blockout's file name). */
  rect: { x: number; y: number; w: number; h: number };
}

export const PAINTED_ARENAS: readonly PaintedArena[] = [
  // The dev fight's default arena (?rt&f3d&dummy): the 190 m canyon the launcher calls the Courtyard, seed 1.
  {
    id: 'canyon-190m',
    kind: 'canyon',
    print: 'canyon-m0w8e1',
    tilt: 40,
    rect: { x: 100, y: 0, w: 1337, h: 1024 },
  },
];
