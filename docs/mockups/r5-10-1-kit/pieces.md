# The canyon kit: the piece sheet

R5.10.1. The pieces the canyon's cliffs are built from, with the size and pivot each one must keep so it drops in for
its stand-in. The stand-ins come from `tools/kit-blender.py` (headless Blender) and live in `public/kit/canyon/`. To
replace one, export a piece under the same name to the same folder. Which names the fight uses, and how often, is
`src/content/realtimeKit.ts`. To add a variant, add its name to the list there.

## The rules every piece keeps

- **Geometry only.** No materials or textures: the fight's look paints the pieces. What faces up takes the painted
  ground, what stands takes the strata, by world height. A glTF with one mesh (`.gltf` and `.bin`), Y up as Blender
  exports it.
- **Metres, at true size.** One kit cell is 2 m, one tier is 4 m. The fight scales a piece to fit its slot. A piece made
  at the right size is only ever nudged, never stretched.
- **The face toward the camera.** In Blender, the face looks toward −Y and the body runs back toward +Y. (In glTF the
  face is +Z.) Nothing may stand forward of the pivot's line: the fight sets each piece back by its most forward
  point, 0.3 m behind the line a body stops at, so a figure leaning into a wall with its sword out stays clear of it.
- **No ramps.** A tier is leapt (Jan took them out).
- **The foot on z = 0.** Keep the foot and top flat (the stand-ins keep their noise off them), so pieces stack and meet
  the tops.
- **Low poly is fine; low detail is not the aim.** The stand-ins are 20 to 400 triangles. A few hundred to a couple of
  thousand is fine for a hand-made piece. Broad planes read better from the fight's 40° camera than many small facets.

## The pieces

| Name | What | Size (x across, y deep, z up) | Pivot | Used |
| --- | --- | --- | --- | --- |
| `wall_a`, `wall_b`, `wall_c` | One tier of cliff | 4.4 × 2.6 × 4 m (a 4 m module and its overlap) | Middle of its front foot | Along every edge between tiers, two cells a module, stacked to the drop, mirrored at random |
| `wall_tall` | Two tiers in one piece | 4.4 × 2.6 × 8 m | Middle of its front foot | Half the time where a drop has two tiers left to cover |
| `corner_a`, `corner_b` | Outer (convex) corner chunk | 3.2 × 3.2 × 4 m | Middle of its front foot, set 0.6 m back from the corner | At a run's end where the high ground ends |
| `corner_in` | Inner (concave) corner buttress | 2.6 × 2.5 × 4 m, 0.35 m proud of its face | On the corner | Where two walls meet in a pocket |
| `cap` | End of a stub one cell wide | 2.3 × 2.4 × 4 m | Middle of its front foot | A run one cell long with open ground both sides |
| `lip_a`, `lip_b` | A wall's crown: low worn slabs along its top edge, lapping back over the top | 4.4 × about 1.5 × 0.15–0.35 m | Middle of its front foot, at the top of the wall | On the topmost module of every wall, so the edge where wall meets top reads broken, not cut |
| `mesa_a`, `mesa_b` | A breakable block, whole | 4 × 4 × 4 m | Middle of its foot | A mesa or stack in the floor, one a level, at most two levels |
| `mesa_cracked` | The same block, split | 4 × 4 × 4 m | Middle of its foot | Once the block is worn to half its integrity |
| `mesa_rubble` | What is left of a block | 4 × 4 m, about 1 m high | Middle of its foot | Where a block has broken |
| `boulder_a`, `boulder_b`, `boulder_c` | Stones at a wall's foot | About 1.2 m | Middle of its foot | Up to two a module, scaled 0.6 to 1.5 |

## The order that pays most

1. **The three walls and the tall one.** They are most of every canyon, and the stand-ins read as stacked masonry
   (too square, too regular). Broad strata bands with a few deep fractures, the lip worn round, are the target: the
   painted arena's terraces (`art/terrain/To paint/canyon-190m/outputs/`).
2. **The two corners and the inner buttress.** They break up the grid's square turns.
3. **The mesa block in its three states.** It is what breaks, so it is seen up close.
4. The lips, the cap and the boulders.

A wall can come from Blender (blocks, chips, a few sculpt strokes), or from Tripo or Meshy given a Codex-painted
concept, decimated and set to the size and pivot above. Scans don't work: Poly Haven's came out as crumpled paper in
the kit study.

## Seeing a piece in the fight

`?rt&f3d&dummy&ground=canyon&tilt=40` opens a duel on the kit canyon. `&kitgrid` draws, in red, where the rules stop a
body. `&cliffs=r57` lays the same canyon out and draws it the way R5.7 did, for the side by side.
