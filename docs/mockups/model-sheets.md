# Model sheets: many pieces from one generation

2026-12-05, planning. Jan's idea: rather than spend a generation on one small rock, paint a picture of several of a kind
(six boulders, four trees, three houses), make one Tripo model from it, and split it into pieces. This maps which
pieces the terrain line needs (R5.10.1 to R5.10.5) and which sheets make them.

## How it works

1. **The picture.** One sheet per kind and scale, drawn by Codex or ChatGPT in the painted arena's style
   (`art/terrain/To paint/canyon-190m/outputs/`). The rules for a sheet picture are below.
2. **The model.** Tripo, image to 3D, from the sheet. Meshy asks for one subject per generation and may merge several
   ([Meshy help](https://intercom.help/meshy/en/articles/9996860-how-to-use-meshy-image-to-3d)), so sheets go to Tripo.
3. **The split.** If no two pieces touch, Blender splits them for free (Separate, By Loose Parts). If some fuse, Tripo's
   segment tool, with its split-by-connectivity option, is the fallback; it costs credits
   ([Scenario's guide](https://help.scenario.com/articles/9861107995-tripo-segmentation-the-essentials)).
4. **The fit.** By script in Blender (Claude's part): each piece named, scaled to its size on the piece sheet, its
   pivot set, its face turned to the camera, its triangles cut down, exported to its folder (`public/kit/<terrain>/`).
   Then it is checked in the fight beside the painting.

**What it costs and saves.** A generation has one budget of detail, shared by everything in it, so six rocks each get
about a sixth. For kit pieces that is fine: they want broad planes, and they bring no texture (the fight's look paints
them). For pieces that keep their own paint (trees, buildings), a sheet of three or four is about the limit.

## The rules for a sheet picture

- **One kind and one scale a sheet.** Don't put a 1 m stone beside a 12 m cliff; the small one gets no detail.
- **4 to 8 pieces in a loose grid, with clear gaps.** None touch, overlap, or stand on a shared base or ground.
- **The same view for all:** a three-quarter view from about 25° above, the front and one side seen. The generator
  rebuilds hidden sides better from that than from the fight's 40°.
- **A plain flat light-grey background, soft even light, no cast shadows,** nothing cropped by the edge.
- **Variants side by side:** a breakable thing's states in one row (whole, cracked, broken), so they match.
- **The painted arena's shapes, not generic rock:** angular jointed columns, thin strata, worn crowns (see the
  close-ups in `fitted/`).

## What the terrain line needs

`M` a 3D model from a sheet; `C` a painted card (grass, scrub, flowers stay cards, as the look does now); `K` reused
from another kit. Breakable things need their states.

### Canyon (R5.10.1, live now; geometry only, the look paints it)

| Sheet | Pieces | Size | Notes |
| --- | --- | --- | --- |
| 1. Cliff walls | `wall_a`, `wall_b`, `wall_c`, `wall_tall` | 4.4 × 2.6 × 4 m; the tall one 8 m | A row of four wall segments of jointed columns, the painting's close-ups. The hero sheet. |
| 2. Corners and ends | `corner_a`, `corner_b`, `corner_in`, `cap` | about 3 × 3 × 4 m | Outer corners, an inner buttress, a stub's end. |
| 3. Mesa blocks | `mesa_a`, `mesa_b`, `mesa_cracked`, `mesa_rubble` | 4 × 4 × 4 m | One row: two whole, one split, one collapsed pile. The painting's stumps (r3c3). |
| 4. Boulders and rubble | `boulder_a`…`_f`, two rubble piles, a fallen slab | 0.6 to 2 m | Up to eight. Also the fight's own boulders and stones (`things.ts`). |
| 5. Ledges (later) | a narrow ledge step, two widths | 4 m long, 1 m deep | Partway down a two-tier drop, as the painting's tall walls have. |

### Highlands (R5.10.2)

| Sheet | Pieces | Notes |
| --- | --- | --- |
| 6. Outcrops | 4 to 6 rounded weathered outcrops, 2 to 6 m | Greyer, mossy, softer than the canyon's. |
| 7. Buttresses and low walls | 4 low rock walls one tier high, 2 corners | Where a slope ends in rock. Walkable slopes are ground, not models. |
| — | boulders | `K` canyon sheet 4, repainted by the look. |

### Forest (R5.10.3)

| Sheet | Pieces | Notes |
| --- | --- | --- |
| 8. Trees, one species a sheet | 3 or 4 trees: pine, broadleaf, a gnarled old pine, a bamboo clump | Trees fall and burn, so each also needs states. Models or cards is R5.10.3's open question. |
| 9. Fallen and burnt | 2 fallen trunks, 2 stumps, a burnt trunk, a root tangle | The trees' states and floor clutter. |
| 10. Banks | 4 low earth banks with roots, 2 corners | The forest's walls, a tier high. |
| — | undergrowth | `C` cards. |

### Field (R5.10.4)

| Sheet | Pieces | Notes |
| --- | --- | --- |
| 11. Field walls and hedges | 3 dry-stone wall runs, 2 hedge runs, 2 corners, a gap | Low walls, about 1 m. |
| 12. Field props | haystacks, sheaves, a fence run, a boundary stone, a scarecrow | Breakable: haystack, fence. |
| — | lone trees | `K` forest sheet 8. |

### Pass and village (R5.10.5)

| Sheet | Pieces | Notes |
| --- | --- | --- |
| — | the pass's walls | `K` canyon sheets 1 to 3. |
| 13. Pass ruins | a ruined gate, cairns, a fallen stele | |
| 14. Houses | 3 village houses, small to large, tiled roofs | One house a picture if detail suffers. |
| 15. Village walls | wall runs with tiled caps, a corner, a gate | Like the courtyard's walls (`docs/mockups/r5-6-target.webp`). |
| 16. Street props | a well, two carts, crates, barrels, a lantern post | Breakable: carts, crates, barrels (whole and broken in one row). |

### Any arena

| Sheet | Pieces | Notes |
| --- | --- | --- |
| 17. Shrine props | a stele, a small shrine, an incense burner, a brazier, a guardian statue | Set pieces for sect and ruin arenas. |

## Order

Canyon first, since it is live: sheets 1 and 3 (the walls and the mesas, the most seen), then 2 and 4. The rest wait for
their phases' talks; making a sheet early is fine, as long as each phase's talk can still change its list.

## The first Tripo pieces (2026-12-06)

Jan's first five terrain models, judged from the fight's camera (`&kitlook=ab&tripo`):

- **Each came out as one connected piece** of about 4.9 million triangles, about 1 m across. They were single-object
  pictures, so there was nothing to split.
- **What the picture shows isn't what the model keeps.** The long wall (#19) lost its columns and came out a sloping
  loaf. The stacked block (#18) is masonry. The L terrace (#16), the stepped butte (#17) and the peaked butte (#20)
  kept their columns, ledges and terraces. Judge the model from the game's camera, not the picture.
- **The cut-down needs a voxel remesh first.** A straight collapse of the generator's dense mesh tears into fans. A
  remesh at about 1/140 of the height, then a collapse to 12,000 triangles, keeps the shapes
  (`tools/look-study/fit-tripo.py`).
- **In the fight they read better than the scripted kit:** irregular stepped outlines and grassy ledges, the
  painting's terraced forms (`r5-10-1-kit-look/tripo-*.jpg`). The rubble aprons at their feet break into thin
  floating shards, so the next fit trims or remeshes the foot finer.
- **They are for the eye only so far.** A body walks through them. To count in the rules, a set piece should *stamp*
  its footprint into the tier grid (its cells raised to its tiers), so collision still comes from the one grid. The
  arena editor (R5.10.6) is where a stamp would be placed.

## Solid set pieces, and what the painting still has (2026-12-06)

- **Feet.** The fit now drops crumbs the remesh leaves and cuts the rubble apron off flat at 0.35 m, the piece set
  down onto the cut. A few thin fins remain on the buttes' sides.
- **Solid.** Each piece's footprint is measured on the kit's grid (nine rays down a 2 m cell, the median, rounded to
  tiers) into `src/content/realtimeSets.ts`. The rules stand each on open floor near its wished point and stamp the
  footprint into the tiers (`core/realtime/kit.ts` `standSets`), so a body stops at the rock as drawn: in the fight it
  stops 0.45 m, its radius, from the stamped line at the butte's foot (`r5-10-1-kit-look/tripo-solid-stop.jpg`, red
  lines from `&kitgrid`). The kit draws no walls or tops of its own on a piece's cells. `&tripo` stands them;
  nothing changes without it.

**Against the painted arena** (`r5-10-1-kit-look/board-tripo-vs-painting.webp`), what is missing, biggest first:

1. **The layout.** The painting is a few long terrace bands, three to five thin tiers stacked roughly parallel, running
   the width of the arena in long wandering curves, each ledge a few metres deep. Below them is a broad open floor with
   a handful of small stumps, and in front a rolling grassy upland with no cliffs. Ours is scattered: blobs of plateau,
   short stubs, lone pillars and square mesas all over. No piece fixes this; it is terrain generation.
2. **Slopes.** The painting's upland rolls. Every top of ours is flat.
3. **The light.** Golden and high-key in the painting; dim and murky in ours.
4. **The surfaces.** Flagstones, tufts and stones on the floor, grass and stones on the tops. Ours are blotchy texture
   with a few cards.
5. **One style.** The Tripo pieces and the scripted kit walls beside them read as two different rocks.
