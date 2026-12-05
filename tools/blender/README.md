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
- `vroid/male.vrm`, `vroid/female.vrm` : Jan's two bases (VRoid Studio, 2026-12-05), whole bodies in VRoid's
  plain underclothes, exported with the body kept under the clothes. They become the game's
  `public/fig3d/male.vrm` and `female.vrm` (ignored by git) in two steps: `tools/fig3d-builds.py` adds the builds as
  shape keys (male: muscle, weight; female: muscle, weight, bust, hips; needs numpy), writing
  `vroid/<body>-built.vrm`, and `tools/fig3d-slim.py` slims that, keeping the body's shape keys:
  `python tools/fig3d-builds.py art/source/3d/vroid/male.vrm art/source/3d/vroid/male-built.vrm male`, then
  `python tools/fig3d-slim.py art/source/3d/vroid/male-built.vrm public/fig3d/male.vrm`.
- `vroid/command.blend` : the cultivator posed for R5.8's commanding hand: the sword-finger, and the actions
  `Command` (raise, point, hold) and `Strokes` (the four directions and the thrust), which the game's numbers
  (`FINGERS` and `STROKE` in `src/ui/realtime/fig3d/layer.ts`) were read from.

## Garments from Marvelous Designer (R5.8)

Jan sews outfits in Marvelous Designer from a reference sheet (a GPT turnaround: front, side and back, orthographic,
A-pose, the layers shown apart; `art/source/3d/garments/robe-01-reference.webp`), on the bases as avatars:
`art/source/3d/garments/avatars/female-apose.obj` and `male-apose.obj` (the skin and face, arms let down 42°, in cm,
y up). Each layer is exported as its own object (OBJ or FBX, thin, in cm, the avatar left out) with one material
per colour region (the body cloth, the trim, a panel). Back in Blender each layer is bound to the base's armature in
the same pose, the skin's weights carried over, and exported as a wardrobe piece; the game follows the bones from the
pose a piece was made in, so the A-pose needs no undoing. Building garments by script was tried and dropped (it
read as stiff tubes, not cloth).

## Blender live (R5.8)

Blender can also be driven live from Claude Code through the Blender MCP (`blender-mcp`, run by `uvx`; its add-on
installed in Blender 5.3, which starts its server when Blender opens; telemetry off). It is the pose bench: a pose is
set and looked at in the open Blender, and Jan can grab a bone and fix it. Scripts that make a game file still run
headless, as above, so they replay the same.
