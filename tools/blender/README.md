# Blender scripts (R5.6, the figure in 3D)

Run headless, never by hand in the app: `blender -b --factory-startup -P tools/blender/<script>.py`.

- `clips.py` cuts the clips a figure uses out of Quaternius's Universal Animation Library (CC0) into
  `public/fig3d/clips.glb` (the skeleton and 21 clips, 1.3 MB, committed).

The sources are not committed. They go in `art/source/3d/`:

- `ual/Universal Animation Library[Standard]/` : the free Standard tier from quaternius.com, unzipped.
- `ubc/Universal Base Characters[Standard]/` : the same, the base bodies (not used yet).
- `vroid/cultivator.vrm` : Jan's VRoid cultivator, exported from VRoid Hub. The game reads its copy at
  `public/fig3d/cultivator.vrm` (16 MB, ignored by git while the spike runs).
