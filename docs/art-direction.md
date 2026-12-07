# Art direction: one look for the whole game

Severed Heaven should look like one painted world everywhere: on the travel map, in the screens, in the fight, and on
the figures and their clothes. This page sets that look. A new texture, shader, model, painting or effect is judged
here, side by side with the anchors below, before it is judged anywhere else.

It is a hub: it points at the images, and the docs that already hold a part of the look keep holding it (links at
the end).

## The look in one line

**Painted Chinese fantasy, seen from above: warm light, coloured shade, calm detail, never cartoony, never gritty.**
In Jan's words: "the painterly look of warm snow and tale of immortal except 3d"; "NOT too realistic/gritty looking
too. Like diablo or POE"; "that high quality render look that our map, our systems, ui, and abilities have without
looking cartoony."

## The anchors

These are the pictures everything is held up against. When a new piece sits beside them, it should look like it
came from the same painter.

| Anchor | Where | What to take from it |
| --- | --- | --- |
| **The painted arena** (the strongest anchor for the fight) | `art/terrain/To paint/canyon-190m/outputs/canyon-190m.png`, its broken twin `canyon-190m-broken.png`, and the fitted tiles in `outputs/fitted/` | Warm, layered canyon walls in terrace bands over a cool slate floor; light painted into the rock; coloured shadows; mist sitting in the low ground; detail that stays calm at a distance. Jan: it "genuinely looked good". |
| The target figure in its place | `docs/mockups/r5-6-target.webp` | A small painted cultivator standing in a courtyard, seen from about 50°. This is how a figure should read in its world. |
| The travel map | `public/map/qm-bianhuang/painting.webp` (and the map takes in `docs/mockups/map-takes/`) | Land as a carved relief model seen from high up, peaks jutting with real height and shadow, a moonlit xianxia mood. |
| The screens' scenes | `src/ui/art/cultivate/scene.webp`, `src/ui/art/common/sky.webp` and the rest of `src/ui/art/` | The UI's gilded void: obsidian, antique gold, muted qi cyan, ivory type (the style block below). |
| The places' pictures | `src/ui/art/places/*/` | Each place as one painting: the same light and brushwork as the map, closer in. |
| The canyon references | `docs/terrain-materials/concepts/` 04, 05 and 06 | Broad fractured blocks, terraces, rubble piled at the cliffs' feet, long shadows. Jan liked these three. |
| The outfits | `art/source/3d/garments/designs/*/turnaround.png` (six sets, prompts beside them) | Robes, wide sleeves, sashes, gold trim and layered hems: the wardrobe's targets, turnarounds to model from. |
| The bodies | `art/body-concepts/manhua-proportions/` (Jan's proportion study: about 8.3 heads, the waist at 70% of the height, numbers in its README) and `art/body-concepts/manhua-rework/` (`comparison-v3.png`) | Manhua proportions, less blocky and less anime than the VRoid bases: the base body's target. |
| The world style | `docs/terrain-materials/concepts/01-environment-directions.png`, `art/concepts/` | Earlier direction boards. |

## Rules for any picture

- **Light is warm, shade is coloured.** A warm low key light (sand to gold). Shade runs to mauve, rose-grey or cool
  slate, never to grey or black. Blacks are lifted to umber.
- **Detail is painted in, not rendered on.** The surface's detail comes from painted textures with the light already
  in them, not from physically based materials, normal-map noise or high polygon counts.
- **No realistic materials.** No specular shine, no chrome, no wet gloss. Metal and silk read by their painted
  colour and a soft sheen at most.
- **Calm at a distance, rich up close.** Detail is grouped into big readable shapes (terrace bands, robe panels,
  hair locks); fine detail lives inside those shapes and never fights the silhouette.
- **Atmosphere ties it together.** Mist in the low ground, a little haze, a gentle vignette, and the grade last.
- **One palette per place.** The canyon is warm rock over a cool floor. A new terrain gets its own palette from its
  own painted anchor, held to the same rules.
- **Never cartoony:** no thick outlines, no flat saturated fills, no toy proportions. **Never gritty:** no
  photographic grime, no desaturated realism.
- **No filter over the whole screen.** A brush filter on the final frame (Kuwahara and the like) was tried and read as
  mush (R5.7, R5.8). The painterly look comes from the textures, the light ramp and the grade.

## In 3D

The fight is going 3D with a 2D art direction (R5.10), the way Diablo, Path of Exile, Death's Door, Tunic and
HD-2D games do it under a fixed camera. R5.10's look study, `docs/mockups/r5-10-look.md` (on its branch until
merged), is the survey and first take. What it set:

- **A light ramp, not physics:** light is computed as usual, then remapped through four painted tones (deep shade, a
  warm-dark mauve; shade, a dusty rose-grey; half-light, a warm sand; sun, gold), with a brushed edge between light
  and shade.
- **Painted textures** projected from three sides on rock, strata bands by height, and tiling painted materials
  with their height maps (`art/terrain/To paint/canyon-kit/request.md`).
- **Small doodads as painted cards** in the 3D scene where that is cheaper than a model.
- **Mist, a grade and a vignette** last.

**Figures and clothes** follow the same rules:

- **Skin** is painted tone with a warm ramp, no subsurface realism.
- **Cloth** reads through painted folds and a soft sheen by material: silk faintly lustrous, hemp matte, brocade with
  its pattern painted.
- **Hair** is in painted locks with one soft highlight band.
- **No ink outline, or a very thin warm one:** the drawn cel look was tried (R5.6) and pulled the figure away from the
  ground.
- **Matched to the arena:** a figure takes the same sun, the same shade colours and the same grade as the ground it
  stands on. A figure that looks pasted on is wrong however good it is alone.

## 2D art (the UI, portraits, places and the map)

These keep the pipeline in `docs/art-pipeline.md`: GPT paints and Claude builds, and every prompt carries the
**style block** word for word (that file, § Prompt templates), so the UI's gilded void (obsidian, antique gold
#d9b46a, qi cyan #7fc7d9 used sparingly, ivory type) stays one family. Portraits stay 2D paintings (R5.6's call).

## Superseded

- `docs/fight-references.md` §0 asks for a strict 90° overhead camera. That was the target before R5.6: the fight's
  camera is now fixed at 40°, and the figures are 3D. Its game references still hold for choreography, slashes and
  effects.

## When something new is made

1. Find how shipped games do it first (CLAUDE.md).
2. Put it on a board beside the painted arena and the one or two anchors nearest to it, at the size the player will
   see it.
3. Check it against the rules above, and show Jan the board.
4. When it lands, add it here as an anchor if it sets the look for its kind.
