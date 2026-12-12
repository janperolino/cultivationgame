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
| **The stylized map** (the anchor for the land at every scale, Jan's call 2026-12-10) | `docs/mockups/stylized-map-preview.html` and its study art, `art/map/stylized-study/` (09 the overview, 06 the relief, 11 the March, 12 River-Bend close) | A painted world seen from high up: a faint painted chart far out, sculptural terrain resolving as you come in, fog and distance kept even at the closest level (§ The stylized map, below). |
| The old travel map (superseded by the stylized map) | `public/map/qm-bianhuang/painting.webp` (and the map takes in `docs/mockups/map-takes/`) | Land as a carved relief model seen from high up. Kept for comparison only: its intricate realism is what the real-time maps could never match. |
| The screens' scenes | `src/ui/art/cultivate/scene.webp`, `src/ui/art/common/sky.webp` and the rest of `src/ui/art/` | The UI's gilded void: obsidian, antique gold, muted qi cyan, ivory type (the style block below). |
| The places' pictures | `src/ui/art/places/*/` | Each place as one painting: the same light and brushwork as the map, closer in. |
| The canyon references | `docs/terrain-materials/concepts/` 04, 05 and 06 | Broad fractured blocks, terraces, rubble piled at the cliffs' feet, long shadows. Jan liked these three. |
| The outfits | `art/source/3d/garments/designs/*/turnaround.png` (six sets, prompts beside them) | Robes, wide sleeves, sashes, gold trim and layered hems: the wardrobe's targets, turnarounds to model from. |
| The bodies | `art/body-concepts/manhua-proportions/` (Jan's proportion study: about 8.3 heads, the waist at 70% of the height, numbers in its README) and `art/body-concepts/manhua-rework/` (`comparison-v3.png`) | Manhua proportions, less blocky and less anime than the VRoid bases: the base body's target. |
| The world style | `docs/terrain-materials/concepts/01-environment-directions.png`, `art/concepts/` | Earlier direction boards. |

## The stylized map: one world at every distance

Decided with Jan on 2026-12-10 (his notes, `docs/art-direction.local.md` until WM folded them in here) and settled
for the game in WM's talk on 2026-12-11. Jan chose the stylized map studies over the old realistic world-map painting,
and made them the art direction for the whole game, not only the map: "Yep this is what we're gonna revamp it too."
The old painting's intricate realism is what the real-time maps could never match, so the map comes to the look the
real-time ground can hold. A unified look is a priority, not a polish pass.

**The reference** is the working preview, `docs/mockups/stylized-map-preview.html` (notes beside it), after its
camera was pulled back: its faint overview, the painted terrain growing more detailed as you come in, the fog, and the
regional framing kept even at the closest level. Follow that tested combination, not an older still. The study art and
its prompts are `art/map/stylized-study/` (its `README.txt` is the study's history, 01 to 12).

**The look: a painted, sculptural xianxia world, strong natural forms, grouped vegetation, restrained surface detail
and atmospheric depth.**

- Broad rock planes with softened painted transitions, real weight and clear silhouettes.
- Warm selective light and cool filled shadows; colour and value that set each terrain apart.
- Mystery through selective concealment: deeper ravines and forest interiors, mist round low valleys and the feet of
  formations, warm-lit ground beside them. Never by darkening everything or burying the map under uniform haze.
- Vegetation in deliberate groups of varied silhouette, size and spacing.
- Richness from large and medium shapes with quiet surfaces between them: neither an empty arena nor texture noise
  everywhere.
- Different geological families and landforms; never the same rock or tree cluster repeated across a region.
- An ancient Chinese cultivation mood, without giving every place the same palette or ornaments.

**Three authored levels** (the preview's, and the game's after WM):

1. **Far:** faint painted cartography, small terrain marks, broad regions, readable places and roads: a painting of a
   vast region, its terrain half glimpsed under the chart and the fog. Under it, the regional relief, faint.
2. **Regional:** more sculptural terrain, smaller ridge branches, woodland structure and local landforms as you come
   in. In the game: 8 regional tiles over the Border Wilds (the 2×4 grid).
3. **Close:** smaller rock formations, ledges, trees, gullies and talus resolve while the camera stays far enough off
   to show a real landscape. Detail adds information, never the apparent size of giant foreground rocks. In the game:
   about 45 close tiles, 3×3 inside each regional tile, open sea skipped.

The deepest zoom is 18× the fitted view (`STYLIZED_MAX_K`, where the close tiles draw pixel for pixel); the preview's
own thresholds were prototype framing. Keep the perceived distance in other viewports and regions. A resolution
pyramid's levels are not authored layers, and the tile count follows coverage, overlap and zoom, not biomes.

**Same geography, same frame.** The overview, the detail tiles and the fog share one geography and one coordinate
system. The atlas stays the authority: every layer is repainted from the atlas guide (the guide's crop as the layout,
the study art as the style), then fitted and checked by overlay. The study art is never warped into place, and a river
branch or moved peak a generation invented is never canon. Check coasts, tile edges and the places and roads drawn
over it before a tile goes in.

**Scale.** The region's size must read in the painting (`content/atlas/entries.json`; a li is half a km): the Border
Wilds is 60,000 li across with 110 million mortals, beasts holding most of it; stone pillars by the hundred thousand
under a sea of cloud, the bone-white Wall on the coast and the island chain across the Jade Strait; the Soul-Lost Stone
Forest 12,000 li across, each pillar a peak; the Wall of Piled Bones 9,000 li long with hill-sized skull gatehouses;
the City of the Guarded Mouth 150 li across; the Stone Eyes' 9,000 li of karst with sinkholes tens of li across holding
towns; the Spirit Herders' 9,000 li of grass. So the land reads as ranges, karst provinces, woodland belts and settled
territories, never one countable chain of peaks: tree and rock marks far out are symbolic groups, not single trees.
Don't solve scale by inventing land or swelling cities.

**Places are symbols, apart from the land** (Jan's calls, 2026-12-10). Readable symbols over literal city scale: far
out the eight kinds of place are chart marks, close in they are airy, borderless picture vignettes in gold (major) and
bronze (minor) diamond frames, sized by importance (`src/ui/map/poi.ts`). They stay separate from the terrain because
places grow, shrink and fall: rivers and lasting landforms belong in the terrain art; cities, their walls, wharves and
changing routes never become terrain pixels. A5.3's places painted into the land gave way to the symbols in WM. Great
landmarks worked into the terrain are allowed in principle and deferred. Entering a city opens its panorama, a layered skyline crossed between districts, whose doors open rooms (PM1 to
PM4; since 2026-12-12, in place of a map of its own).

**Frames by kind, marks by what you know** (Jan, 2026-12-11, after WM: "different frames depending on the type of
thing", and marks that say whether you've only heard of a place, seen it or been there; then "the frames look ugly").
Each kind has one outline at every size, so a chart mark grows into its frame, and the outlines are the garden windows
of a Chinese wall (花窗): a city's square cut at the corners, a sect's moon gate, a village's fan, a fort's hexagon, a
shrine's crabapple, a ruin's octagon with its rim broken, a cave's gourd, a wild site's leaf. Every frame is built the
same way, flat and quiet, as Genshin and Witcher 3 keep their marks plain glyphs on dark plates: a band of dark lacquer
round the picture between two hairlines, gilt (bronze for the lesser places) outside and the kind's own colour inside
(qi cyan for a sect, vermilion for a shrine, jade for the wild, ash for a ruin), on a soft dark pool so it lifts off the
land; the larger frames hang the kind's hanzi on a lacquer tab at the top (城 宗 村 寨 祠 墟 洞 野). Metal gradients,
corner towers and finials were tried first and read as clip-art.
What you know changes the drawing, as Witcher 3 and Biomutant keep a hearsay place a question mark and Breath of the
Wild and Crimson Desert change a mark once visited: *heard of* is the kind's outline in dashed ink round a question
mark, inside its ring of doubt; *sketched* (off a bought map or a told route) is the frame as ink line-work over the
picture faded to sepia; *seen* is the full gilt frame in colour; *been there* adds a small red seal, 到.

**Contrast.** The map's layers ship with a grade (contrast 1.3, saturation 1.1 in the manifest, baked by
`tools/map-stylized.ts`), Jan's call after WM: "the map could use more contrast". Codex paints the layers as they
should look; the grade is the knob for the whole map at once. Then, so the places read over it, the painting is
knocked back the way a cartographer screens a base map (Jan: "wash out the main painting more"): 30% of its colour drawn
out and a thin dark veil, at draw time (`WASH` in `src/ui/map/draw.ts`), so the baked layers keep their full contrast.

**The scales share one identity.** The world map is this world seen from much higher up; the real-time ground shows
single formations and vegetation groups; place pictures and interiors come closer to the architecture with the same
shapes, materials, palette and light. Map scale is never an enlarged fight clearing.

**Still to come from this direction** (recorded, not done):

- A small real-time environment in this look, judged in the fight's camera with a fighter.
- The UI held against it (panels, frames, ornaments, backgrounds, icons, type, where pictures meet controls): Jan
  wants a full UI revamp (portraits, banners, door cards, "maybe even the cave one"); no new palette or layout is
  picked yet.
- The place portraits, banners, doors and interiors, many made quickly in the old map's style: provisional, reworked
  toward this look in groups.
- Every other painted surface audited as it is touched, against one small approved reference set used in every brief.

The December 10 notes this was folded from also pointed at files that exist only in the snapshot branch
`local/main-pc-2026-12-11`: the map-art and POI picture-set hand-overs (`docs/handoffs/map-art-2026-12-10.md`,
`poi-picture-set-2026-12-10.md`), the revamp plan (`docs/map-art-revamp-plan.md`) and the River-Bend overlay study
(`docs/mockups/riverbend-city-overlay.md`); and to art in Jan's main PC's ignored `output/` (the terrain studies of
2026-12-09 and the approved terrain bundle `output/approved-map-direction-2026-12-10/`).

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
