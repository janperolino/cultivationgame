# Paint: the canyon kit (painted pieces the code places)

For whoever paints this (Codex, or Jan in ChatGPT). Jan starts the job. R5.7 (`plan.md`). The painted arena
(`../canyon-190m/`) is one layout painted whole, and it is the look to match. This kit is how every other canyon gets
that look: the code lays out the ground, and a randomizer dresses it with these painted pieces. Cliff chunks go along
every cliff edge, rubble at their feet, and rocks and scrub over the flats, the way 2.5D games with a fixed camera
build their cliffs. The camera never moves (40°, fixed light, Jan's call), so each piece's light and shape are
painted in.

## The look (Jan: one art direction across the game)

The same as the painted arena's. Attach these to every prompt:

- `../canyon-190m/outputs/canyon-190m.png`: **the target**. Its cliffs, rocks and scrub are what the pieces must look
  like.
- `../canyon-190m/reference-style.webp`: the light, the palette and the mood. Ignore its layout and its building.
- `public/map/qm-bianhuang/painting.webp`: the finish and the density of detail. Ignore its night colours and its
  map's-eye scale.

Paste this style block into every prompt, word for word (it is the arena's, the same words):

> STYLE: SEVERED HEAVEN, THE PAINTED GROUND. Hand-painted Chinese fantasy game art with the finish of the attached
> world map and the light of the attached courtyard painting: fine, dense painterly detail with visible brushwork that
> holds up close, soft edges inside a form and crisp edges on its silhouette, natural earthy colour (weathered ochre
> and rust sandstone, umber earth, dry gold grass, muted moss green), a warm low sun from the upper left with cool
> blue-violet shadows falling down and to the right, thin mist pooling in the lowest ground. Rich but calm: never
> saturated, no neon, no glow haze, never cartoony or flat-shaded, so a small figure and bright spell effects read
> clearly on top of it. Seen from above at a 40° angle, every part from the same angle, like a map: no perspective.
> No people, animals, buildings, paths, banners, text, borders or frames. No trees (they are separate pieces).
> Nothing European or medieval.

**Scale.** Paint at **twice** the game's scale, about 49 px a metre across (the game shrinks them to 24.5). At 40°, a
metre of height shows as 32 px, and a metre of ground running away from the eye as 38 px. A person is about 80 px
tall at this scale.

**Every piece** sits on a **transparent background** with a clean, crisp silhouette, has no cast shadow on the ground
(the game draws shadows), and is lit the way the target's cliffs are: walls turned toward the lower left lit warm,
walls turned right cool and dark, a warm lit lip along every top edge.

## The pieces

Save each sheet in `outputs/` under the name given. A sheet is a grid of equal cells, one piece per cell, the piece
centred and standing on the cell's bottom edge (its foot on that line).

### 1. Cliff chunks: `cliff-chunks.png` (4 × 4 cells of 1024 × 1024, 4096 × 4096)

Blocks of layered sandstone cliff, each **one ledge 5 m high** (160 px of wall) with its top surface showing (weathered
rock, a little dry grass and scree, a lit lip). Tall cliffs are built by stacking them. Irregular, broken, chunky shapes
as in the target, never box-like, with strata, vertical fractures, and some jutting layers catching light on their top
edges.

| Row | Pieces (left to right) |
| --- | --- |
| 1 | a wide straight run (10 m across); another wide run; a medium run (6 m); another medium run |
| 2 | a narrow block (3 m); another narrow block; an outer corner turning away to the right; an outer corner turning away to the left |
| 3 | an inner corner (the wall bending back); a run with a deep cleft; a run with a jutting buttress; a run whose lip has partly crumbled |
| 4 | a tall single block (two ledges, 10 m high, 5 m across); a low step (2 m high, 8 m across); another low step; a lone broken pillar (3 m across, 7 m high) |

> Paint a sprite sheet on a transparent background, 4096 × 4096, a 4 × 4 grid of 1024 px cells. Each cell holds one
> chunk of layered sandstone canyon cliff seen from above and in front at 40°, standing on the cell's bottom edge, its
> top surface visible with a warm lit lip. [the table's pieces, row by row]. They will be placed side by side and
> stacked to build long cliffs, so their strata and colour must match from piece to piece. No ground around them and
> no cast shadow.
>
> [STYLE BLOCK]

### 2. Rubble and scree: `rubble.png` (4 × 2 cells of 1024 × 512, 4096 × 1024)

Fallen rock heaped at the foot of a cliff: eight piles, from a long low spill of scree (8 m) to a heap of big broken
blocks (4 m), with a few dry grass tufts poking through. Their backs are straight-ish, to tuck against a wall.

### 3. Rim dressing: `rim.png` (4 × 2 cells of 512 × 512, 2048 × 1024)

What overhangs a cliff's lip: four clumps of dry grass and moss hanging over an edge, two loose rock slabs, two small
heaps of stones. They sit on a lip and hang down over the wall below.

### 4. Rocks for the flats: `rocks.png` (4 × 2 cells of 1024 × 1024, 4096 × 2048)

Lone boulders and outcrops: two large (4 m), two medium (2 m), two clusters of small stones, and two low flat slabs
breaking through the ground. These replace the code's grey boulders.

### 5. Scrub and grass: `scrub.png` (4 × 2 cells of 512 × 512, 2048 × 1024)

Dry gold grass tufts (four sizes), two low green scrub bushes, two patches of moss with a few stones.

For sheets 2 to 5, the prompt is the same as sheet 1's with its own description and grid.

### 6. Ground that tiles (three images, 1024 × 1024 each, at the game's scale)

The flats under the pieces. Each covers 42 m and must tile on all four edges with no seam. Even detail with no
landmark, flat even light with no cast shadows (the game shades them), mid-toned. The fight today uses a patch cut from
the painted arena; these replace it.

| File | What |
| --- | --- |
| `floor.png` | a dry canyon floor: packed ochre and red-brown earth and sand, small stones, a little moss |
| `top.png` | the top of a sandstone terrace: weathered pale ochre slab, hairline cracks, lichen, sparse dry grass |
| `scree.png` | broken stone on the ground: angular split stones of mixed size on gravel and dust |

## Checks before handing back

- Set a few chunks side by side and stacked two high: their strata and colour match across the joins.
- Each piece's foot sits on its cell's bottom edge, with nothing clipped at the cell's sides.
- Set a chunk beside the target's cliffs at the same scale: the same finish and light.
- The ground tiles laid 2 × 2: no seam.
- Write `done.md` here saying what was made and anything that came out off-brief.
