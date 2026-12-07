# Project skills

One folder per subject, each with a `SKILL.md` (YAML frontmatter `name` and `description`; the description
decides when Claude loads it). They hold the lessons sessions learned the hard way, so the next session doesn't
relearn them. Keep each one short and practical; history goes in `tools/*/README.md` and `plan.md`'s Log.

## Skills

- [garment-modelling](garment-modelling/SKILL.md): clothes for the base bodies from blueprint pictures: scripted
  draft, the overlay checks, the shaping lessons, loose sleeves built with the arms down, rigging and VRM export.
- [animation](animation/SKILL.md): the figures' clips made in Blender (scripted keys, Jan's fixes in live Blender),
  motions that suit robes, and getting a clip into `moves.glb` and the game.

## Vendored from EL4CTEO/blender-skills

Five of [EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) (MIT, each folder keeps its `LICENSE`),
copied at commit `9e2c3aa` on 2026-12-07 after reading every script (no network, no files outside the .blend's own
saves; the only process started is Blender, by `blender-core/scripts/run_in_blender.py`). The other 23 aren't here:
when a vendored skill routes to one, read it on GitHub or vendor it the same way.

- [blender-core](blender-core/SKILL.md): running bpy live or headless, 5.x API changes, verifying.
- [blender-clothing](blender-clothing/SKILL.md): `garment.py`, a garment from a band of the body (tights, fitted
  layers), weights copied from the body, body hidden under it, and the poke-through check any garment can use.
- [blender-animation](blender-animation/SKILL.md): clips, `loop_check.py`, baking a control rig, Mixamo/BVH retarget.
- [blender-character-rigging](blender-character-rigging/SKILL.md): weights rules, stress poses, rig checks.
- [blender-asset-qa](blender-asset-qa/SKILL.md): mesh checks and review sheets before export.

Our changes (keep this list when updating from upstream):
- `blender-animation/scripts/retarget.py`: `_split` strips VRoid's `J_Bip_C_` / `J_Bip_` / `J_Adj_` prefixes, so the
  auto map finds all 19 parts and the spine chain of basebody-f/-m (it found none before).

Tested 2026-12-07 on a copy of `red-gown-fit.blend` in Blender 5.3: `garment.py --zmin 0.05 --zmax 0.95 --offset
0.002 --hide-body` made tights with all 55 weight groups. `garment.py --check Gown` found 138 of 1701 covered body
vertices poking through the red gown at rest. Its count leaves out body hidden by a Mask, so run it before
`--hide-body` (or with the mask off) to judge a fit.

## Proposed (not written yet)

- base-body: making and proportioning basebody-f / basebody-m (proportion studies, shape keys for builds).
- hair: hair meshes for the base bodies, cards or shells, spring bones for strands.
- vrm-export: from a rigged Blender file to a game VRM (facing, humanoid map, MToon donor, spring bones and
  colliders, `secondaryAnimation`), and checking it in the game.
- clips-and-poses: the poses used for fitting and checks (Stand); the clips themselves are the animation skill's.
- environment-kit-look: finding and locking the look of a modular environment kit (the canyon kit), references first.
- level-editor: building levels from the kit's pieces.
