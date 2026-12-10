# The fight's camera: a turn tried, the tilt that eases itself kept

On 2026-12-09 the terrain on the camera's side kept hiding the fighters. Two answers were tried: a camera that turns
round the player, and a tilt that eases itself. **The tilt that eases itself is kept** (Jan: "this might just be
it"), on in every fight; **the turn is left out**. Its code is commit 7cefbba (`&turn`), not in main. This page is the
record of both.

Why the turn was left out: Jan found it worked ("the execution is fine") but questioned whether it was worth it,
since "the player still has to move it themselves". Turning or tilting by hand is one more thing to steer in a fast
fight. Fast WASD-and-cursor games keep the camera fixed, and a turn would have made every art, every arena's backdrop
and every wall's back face work from all four sides.

## How shipped games do it

- **Baldur's Gate 3, Divinity: Original Sin 2**: free turn, held middle mouse dragged sideways, and Q/E (Delete/End)
  as keys. WASD pans relative to the screen. Players call the middle-drag something to get used to; a mod makes it a
  toggle.
- **Don't Starve, XCOM**: 45° steps on Q/E, eased. Their art (2D sprites drawn for set angles) or their grid only reads
  at set angles.
- **V Rising** (the nearest to ours: WASD, the cursor aims, real-time): turns, held mouse button; WASD follows the
  screen.
- **Diablo, Path of Exile, Hades, Lost Ark**: fixed. The levels are built for one side, like ours now.
- **Grim Dawn**: turning on keys, added after release; WASD only by mod.

Nothing forces steps on us, since the terrain and figures are real 3D. Jan picked **free while held, snapped to the
nearest 45° when let go**, and **WASD relative to the screen**.

## What the turn trial did (7cefbba, not in main)

`?rt&f3d&foes=2&turn` (any ground). The middle button held and dragged:

- **Sideways turns, up and down tilts.** The first 8 px decide which one for the rest of that drag, so a turn doesn't
  drift the tilt. 0.35° a pixel, eased like the tilt (`TILT_EASE`). Dragged right, the view swings right.
- **Let go: eases to the nearest 45°.** A middle click with no drag turns it back to north.
- **WASD moves along the screen's ways**, turned into the world's in `FightScreen` (rounded to 1/1000, so a still
  camera records nothing new). The cursor's aim (`scene.toWorld`) undoes the turn, including the walk in from the near
  side to find the ground shown under the cursor.
- **The 3D camera turns** (`world3d/world.ts view`, with `yaw`/`turnX`/`turnY` in `WorldView`): the terrain, figures,
  ghosts and the VFX library's effects are right at any angle. The sun's shadow box grows to the view's corners.
- **The 2D layer turns too.** `scene.world` is still the squashed frame; all its layers moved into one container inside
  it, `turned`, rotated about the followed point. Ground-flat drawing (decals, rings, pointer, fog, step marks) is
  therefore right.
- **Heights go up the screen, not up north.** `lift`, `liftToChest` and the events' lift move along the world's way up
  the screen (`upX`, `upY`; exactly the old north at 0°), so looks drawn at a chest or on a high ledge land at the
  chest. Fixed directly: the cursor ring and qinggong mark, the health bars (turned back upright), the edge arrows, and
  the figure picture and floating swords (screen px, set from the whole matrix's inverse).
- **The 2D depth test is off while turned** (`syncRock` gets k = 0). It takes south as nearer the eye.

Unchanged at 0°: every change reduces to the old maths when `yaw` is 0, and without `&turn` it always is.

## What is still wrong in 2D, and the plan

From the most visible:

1. **Looks drawn upright in their own shapes.** The looks (`ss/*`) draw in the squashed ground plane. Anything with
   "up" baked into its drawing (a flame tongue licking up −y, a column of fire, smoke rising, a slash's vertical
   sweep) leans with the turn. **Plan:** R5.11b's converter (`vfx/looks3d.ts`, `&look3d=`) moves each look into the 3D
   scene, where the turn is free. Turned, every look should go through it. No 2D patch for these.
2. **`STAND`'s volume trick** (`ss/engine.ts`): glows, sparks and long sprites are un-squashed along the layer's y,
   which is no longer the screen's y once turned, so round glows come out as tilted ellipses. **Plan:** gone with the
   converter; a stopgap would hand `STAND` the turn and un-squash along the turned axis.
3. **The 2D depth test** (`depth.ts`, `markDepths`, `DEPTH.add`): off while turned, so 2D debris, scars and marks
   aren't hidden by rock nearer the eye. **Plan:** these are moving to 3D (R5.11's marks are already in `world3d/marks.ts`).
   A stopgap would make the depth picture's "y" the distance along the turned eye axis.
4. **Small marks placed with the old north lift**: `gy()` (landing shocks, qinggong's dust), `footfall`'s dust, the
   wind streaks (`wind.update` reads x while lifted). They sit a ledge's height off to the side when turned, and only
   on high ground.
   **Plan:** route them through one `upAt(x, y, h)` helper, or let them go to 3D with the rest.
5. **The 2D figures and figure picture** (`figureBody.ts`, `figurePicture.ts`): only used without the live 3D figures
   (no `&f3d`), where turning isn't offered. Leave.

## What the terrain needs (not 2D)

- **The backdrop is only past the north edge** (`src/content/realtimeHybrid.ts`: `backdrop`, `flank-w`, `flank-e`). At
  the arena's edge, turned south, the view shows the fog and the empty dark past it. **Plan:** a backdrop all the way
  round (or a ring of peaks), part of R5.10.26 Arenas that scale or its own box.
- **Faces that look north were never meant to be seen**: turned 180°, the canyon's big walls show plain backs. The
  ghost still shows who is behind them.
- **The raked canyon** (`&variant=raked`, `RtRake`) is moot if the camera turns. Turning is itself the fix for terrain
  hiding the player: turn to the open side.

## Kept: the tilt that eases itself

Jan, after trying the turn: the execution is fine, but "the player still has to move it themselves", and turning or
tilting by hand isn't seamless in a fast fight. Fast WASD-and-cursor games (Diablo, Path of Exile, Hades, Last Epoch)
keep the camera fixed and solve hiding in the level and the renderer. So the camera nobody drives, on in every fight
(`&autotilt=0` turns it off):

- It stays at the tilt set by hand (45°) until rock nearer the eye hides you or the foe nearest you (within 20 m).
- It then eases steeper (toward straight down) just far enough to see over that rock, a metre up the figure, with
  3° to spare, no lower than 15°. Past that, the ghost shows the rest.
- Once the rock is passed, it waits 0.7 s and eases back slowly, the delayed recovery Tears of the Kingdom's camera
  uses, so a wall clearing for a moment doesn't bounce the view.
- Moving down the screen, toward the eye, the way back is slower (Jan, on first try: "this might just be it", then
  "if the player is moving downwards still then it should ease off a little slower since they might still be
  climbing"): at 3 m/s or more the wait is 0.8 s longer and the ease back 65% slower, less for less.
- It only tilts, never turns, so WASD keeps its ways.
- The rule is `src/ui/realtime/autoTilt.ts` (`clearTilt`, `AutoTilt`, the numbers in `AUTO_TILT`), with tests. It
  reads the rules' heights (`groundAt`), so trees and houses don't count. It costs about 0.03 ms a frame.

## Later (Jan's notes, not built)

- **Smaller at higher realms**, where it matters less ("its really dependent tbh. Probably make its influence
  smaller at higher realms cuz it matters less").
- **A player setting** for it once the real-time line is finished ("Maybe give players the option to change the
  setting when we do finish the real time").
- Looking ahead, so it tilts just before rock hides you rather than just after: offered, left for now ("its fine for
  now").
