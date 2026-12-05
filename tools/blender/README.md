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

## The sewing add-on (R5.8)

`tools/blender/sewing_addon/` is a Blender add-on for making garments the way Marvelous Designer does: flat panels
on a pattern board, edges paired as seams, each panel given a place round the avatar, then joined and draped as
Blender cloth that the seams pull shut. It is built on `sew.py` (its cloth presets, collider, pose and finish) and
loads it from the repo, reloading it when it changes.

Install it once by linking the folder into Blender's add-ons (no admin needed; edits in the repo show up on the next
Blender start), then tick **Sewing (cultivation game)** in Preferences > Add-ons:

```powershell
New-Item -ItemType Junction -Path "$env:APPDATA\Blender Foundation\Blender\5.3\scripts\addons\sewing_addon" -Target "$PWD\tools\blender\sewing_addon"
```

(Installed as a copy instead, from a zip of the folder, it needs the path to `sew.py` set in its preferences.)

The scene is set up as for `sew.py`: the base imported from its `.vrm` (copied to `.glb`, Blender's glTF importer),
the armature named `Base` and a mesh `Skin` with the skin alone (VRoid's underclothes deleted by material). Then, in
the sidebar (N), tab **Sewing**:

1. **Pose arms** lets the arms down into the A-pose (42°).
2. **Pattern board**: Rectangle, Trapezoid or T adds a flat panel beside the avatar, sized by the fields (seen face
   on in Front view, numpad 1). Shape it with Blender's own tools: move, add and subdivide its outline in Edit
   Mode. **Resolution** is the distance between the cloth's points; panels are filled to it when draped, or now
   with **Remesh** (to see it, or to pin points inside).
3. **Arrange**: each panel's **Place** (front, back, a side, a sleeve; "On the board" leaves it out), **Top at** (neck,
   shoulders, chest, waist, hips, then **Raise**), **Gap** from the skin, **Shift** round the body, **Radius** to wrap
   round a circle instead. Body panels wrap round the body row by row, keeping their size; sleeves wrap round the
   arm, the shoulder at the panel's inner end, their top and bottom edges meeting under the arm.
4. **Seams**: select the panels, Tab into Edit Mode with them together, select one run of outline edges on each (or
   two on one panel), **Sew**. Runs are sewn top to top (left to right for runs lying across); **Flip** in the list
   turns the second round. Seams are drawn in colour with their numbers, and follow a panel through Remesh.
5. **Pin**: select points in Edit Mode, **Pin** (the `pin` group): they stay where they were placed. An edge between
   two pinned corners is pinned all along (a waistband: pin the top edge).
6. **Drape**: pick the cloth (`sew.py`'s presets: silk, robe, stiff), frames, quality, sewing force. **Place** only
   builds the garment round the body; **Drape** builds it and lets it fall. The cloth keeps the flat pattern's
   size (its rest lengths come from the shape key `flat`). Self collision is off by default (panels can overlap
   while the seams pull them shut).
7. **Freeze** keeps the garment as it hangs at the current frame (scrub to pick one) and drops the sewing edges; a
   garment draped next falls over the frozen ones. Name each layer in **Garment** first.
8. **Export piece** calls `export_piece(obj)` from `sew.py` once it exists (rigging and the game export).

Headless test: `blender -b --factory-startup --python tools/blender/sewing_test.py -- art/source/3d/vroid/female.vrm
<out dir>` drapes a two-panel skirt (front and back sewn at the sides, the waist pinned) and prints PASS.
