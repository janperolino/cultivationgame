# Blender scripts (R5.6, the figure in 3D)

Run headless, never by hand in the app: `blender -b --factory-startup -P tools/blender/<script>.py`.

- `clips.py` cuts the clips a figure uses out of Quaternius's Universal Animation Library (CC0) into
  `public/fig3d/clips.glb` (the skeleton and 21 clips, 1.3 MB, committed).

The sources are not committed. They go in `art/source/3d/`:

- `ual/Universal Animation Library[Standard]/` : the free Standard tier from quaternius.com, unzipped.
- `ubc/Universal Base Characters[Standard]/` : the same, the base bodies (not used yet).
- `vroid/cultivator.vrm` : Jan's VRoid cultivator, exported from VRoid Hub. The game reads its copy at
  `public/fig3d/cultivator.vrm` (16 MB, ignored by git while the spike runs).

## Our own base body (2026-12-05, after R5.8's VRoid and MPFB bases were parked)

Jan models the base bodies himself in Blender, by hand, Claude answering questions and doing setup through the
Blender MCP. The female comes first; clothes wait until a body is rigged. The files are in the main checkout,
gitignored:

- `art/source/3d/base/female.blend`: the working file. Collection **Body** is ours. **Reference (never exported)**
  holds `Concept front` (the female manhua concept from `art/body-concepts/manhua-rework/comparison-v3.png`, cropped
  to `base/ref/female-front.png`, scaled so the figure stands 1.62 m with its feet on the floor, seen only in the
  orthographic views) and Wulong's Arcana body beside it at x = 1 m, scaled to the same height.
- **Arcana is for learning only.** Its VRM says commercial use Disallow, Redistribution_Prohibited and violent use
  Disallow, so neither it nor anything cut from it goes in the game. It's there to compare proportions and to study
  the body chapter of Wulong's video ("[Blender] 3D Character Modeling [Timelapse] [Arcana]", YouTube
  D4R8_UsavtE; the unedited recording is duXdjShJlD4). Its extracted body has no arms, only the hands.

The road from here: block out a low-poly body (Mirror + Subdivision Surface), shape it to the concept with rings of
loops at the shoulders, elbows, hips and knees, simple five-finger hands, a smaller manhua head (the face painted
later); then our own skeleton, its main bones named as VRoid names them (`J_Bip_C_Hips`, `J_Bip_L_UpperArm`, ...)
so `src/ui/realtime/fig3d/clips.ts` and the wardrobe take it unchanged; weights; one of `public/fig3d/clips.glb`'s
clips played on it in Blender. Builds as shape keys, the VRM export (`tools/fig3d-vrm.py` on
`experimental/r5-8-base-figure`, or the free VRM Add-on), the male and the clothes come after.
