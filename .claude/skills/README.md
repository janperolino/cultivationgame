# Project skills

One folder per subject, each with a `SKILL.md` (YAML frontmatter `name` and `description`; the description
decides when Claude loads it). They hold the lessons sessions learned the hard way, so the next session doesn't
relearn them. Keep each one short and practical; history goes in `tools/*/README.md` and `plan.md`'s Log.

## Skills

- [garment-modelling](garment-modelling/SKILL.md): clothes for the base bodies from blueprint pictures: scripted
  draft, the overlay checks, the shaping lessons, loose sleeves built with the arms down, rigging and VRM export.
- [animation](animation/SKILL.md): the figures' clips made in Blender (scripted keys, Jan's fixes in live Blender),
  motions that suit robes, and getting a clip into `moves.glb` and the game.

## Proposed (not written yet)

- base-body: making and proportioning basebody-f / basebody-m (proportion studies, shape keys for builds).
- hair: hair meshes for the base bodies, cards or shells, spring bones for strands.
- vrm-export: from a rigged Blender file to a game VRM (facing, humanoid map, MToon donor, spring bones and
  colliders, `secondaryAnimation`), and checking it in the game.
- clips-and-poses: the poses used for fitting and checks (Stand); the clips themselves are the animation skill's.
- environment-kit-look: finding and locking the look of a modular environment kit (the canyon kit), references first.
- level-editor: building levels from the kit's pieces.
