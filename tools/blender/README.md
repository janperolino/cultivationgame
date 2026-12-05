# Blender scripts (R5.6, the figure in 3D)

Run headless, never by hand in the app: `blender -b --factory-startup -P tools/blender/<script>.py`.

- `clips.py` cuts the clips a figure uses out of Quaternius's Universal Animation Library (CC0) into
  `public/fig3d/clips.glb` (the skeleton and 21 clips, 1.3 MB, committed).

The sources are not committed. They go in `art/source/3d/`:

- `ual/Universal Animation Library[Standard]/` : the free Standard tier from quaternius.com, unzipped.
- `ubc/Universal Base Characters[Standard]/` : the same, the base bodies (not used yet).
- `vroid/cultivator.vrm` : Jan's VRoid cultivator, exported from VRoid Hub (16 MB). The game reads a slimmed copy
  at `public/fig3d/cultivator.vrm` (4.2 MB, ignored by git), made by `tools/fig3d-slim.py` (R5.8, needs Pillow):
  `python tools/fig3d-slim.py art/source/3d/vroid/cultivator.vrm public/fig3d/cultivator.vrm` (pictures to 1024
  texels a side, the face's expressions dropped; `--keep-face` keeps them).
- `vroid/command.blend` : the cultivator posed for R5.8's commanding hand: the sword-finger, and the actions
  `Command` (raise, point, hold) and `Strokes` (the four directions and the thrust), which the game's numbers
  (`FINGERS` and `STROKE` in `src/ui/realtime/fig3d/layer.ts`) were read from.

## Blender live (R5.8)

Blender can also be driven live from Claude Code through the Blender MCP (`blender-mcp`, run by `uvx`; its add-on
installed in Blender 5.3, which starts its server when Blender opens; telemetry off). It is the pose bench: a pose is
set and looked at in the open Blender, and Jan can grab a bone and fix it. Scripts that make a game file still run
headless, as above, so they replay the same.
