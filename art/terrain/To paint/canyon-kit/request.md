# Paint: the canyon kit's textures and doodads

For whoever paints this (Codex, or Jan in ChatGPT). Jan starts the job. R5.10.1 (`plan.md`).

The fight is real 3D now. The canyon's cliffs are built from a kit of 3D rock pieces that the code sets along every
cliff edge (`docs/mockups/r5-10-1-kit/pieces.md`), and the game lights them itself. What it still needs painted is:

- **Part one, textures:** the rock's and the ground's **surface**, laid over the 3D pieces by the game. Most wanted.
- **Part two, doodads:** small painted pictures the game scatters over the ground (rubble, grass, scrub). Next.

Nothing else. No cliff chunks, rims, rocks or tiling ground sheets (an older version of this request asked for those;
the 3D pieces replace them).

## The look (Jan: one art direction across the game)

Attach these to every prompt:

- `../canyon-190m/outputs/canyon-190m.png`: **the target**, the painted arena. Its rock, ground and scrub are the look.
- `../canyon-190m/reference-style.webp`: the light, the palette and the mood. Ignore its layout and its building.
- `public/map/qm-bianhuang/painting.webp`: the finish and the density of detail. Ignore its night colours and its
  map's-eye scale.

The style block, to paste into every prompt word for word:

> STYLE: SEVERED HEAVEN, THE PAINTED GROUND. Hand-painted Chinese fantasy game art with the finish of the attached
> world map and the light of the attached courtyard painting: fine, dense painterly detail with visible brushwork that
> holds up close, soft edges inside a form and crisp edges on its silhouette, natural earthy colour (weathered ochre
> and rust sandstone, umber earth, dry gold grass, muted moss green), a warm low sun from the upper left with cool
> blue-violet shadows falling down and to the right, thin mist pooling in the lowest ground. Rich but calm: never
> saturated, no neon, no glow haze, never cartoony or flat-shaded, so a small figure and bright spell effects read
> clearly on top of it. Seen from above at a 40° angle, every part from the same angle, like a map: no perspective.
> No people, animals, buildings, paths, banners, text, borders or frames. No trees (they are separate pieces).
> Nothing European or medieval.

## Part one: the textures (the most wanted)

**These are lit by the game, not painted lit.** So, unlike part two:

- paint them **flat-lit**: no sun, no cast shadows, no light falling from any side;
- only the material's own colour and its small-scale form: cracks darkened inside, edges a touch lighter;
- seen **straight on** (a wall face-on, the ground straight down), not at 40°;
- **seamless**: each tiles left to right and top to bottom, with no seam and no landmark that shows a repeat.

Paste the style block **with its light sentence left out** ("a warm low sun from the upper left ... falling down and to
the right") and with "Seen from above at a 40° angle ... no perspective" left out too, and add:

> Flat, even, shadowless light, as an albedo texture for a 3D game, seen straight on. Seamless: it tiles left to right
> and top to bottom.

### A. Cliff strata: `strata.png` and `strata-height.png` (each 2048 × 1024)

The face of a layered sandstone cliff, seen straight on, one seamless tile covering **32 m across by 16 m up**. The
game wraps it round every wall piece by world height, so a layer runs at one height the whole canyon long.

- horizontal strata of uneven thickness, 0.5 to 1.5 m (32 to 96 px), some thin bands between them;
- weathered ochre, rust and pale sand layers, with a few cooler umber and grey-violet bands;
- vertical fractures every 1 to 3 m, breaking the layers into blocks, each block's layers stepped a little up or down;
- chipped edges and small hollows where softer layers wore back.

The tiles in `../canyon-190m/outputs/tiles/` show what these cliffs look like, but with their light in; this is the
same rock with the light taken out.

`strata-height.png` is the same tile as a **height map**: greyscale, white where the rock stands out (a stratum's jutting
lip, a block's face) and black where it is cut in (the undercut beneath a layer, a fracture, a hollow). It must match
`strata.png` pixel for pixel. The game lights each ledge and groove from it.

### B. Ground: `top-1.png`, `top-2.png`, `top-3.png` (each 1024 × 1024)

The canyon's ground seen straight down, flat-lit, each tile covering **16 m across**. The game blends the three by noise
over the floor and the terrace tops, so no repeat shows:

1. cracked pale sandstone;
2. dusty earth with scattered pebbles;
3. dry gold grass in patches over earth.

Each tiles on its own, and all three share one palette so they blend without seams.

## Part two: the doodads (next)

Small pictures the game stands up in the 3D scene, facing the camera, scattered by rule: rubble at a cliff's foot,
tufts on the lips, a few over the tops. They are worn as pictures, so paint them **lit** (style block as written, the
40° view and the sun in).

**Scale.** Paint at about **49 px a metre** across (the game shrinks them by half). At 40°, a metre of height shows as
32 px. A person is about 80 px tall at this scale.

Each piece sits on a **transparent background** with a clean, crisp silhouette and **no cast shadow** on the ground (the
game draws shadows). A sheet is a grid of equal cells, one piece per cell, the piece centred and standing on the cell's
bottom edge (its foot on that line).

### 2. Rubble and scree: `rubble.png` (4 × 2 cells of 1024 × 512, 4096 × 1024)

Fallen rock heaped at the foot of a cliff: eight piles, from a long low spill of scree (8 m) to a heap of big broken
blocks (4 m), with a few dry grass tufts poking through. Their backs are straight-ish, to tuck against a wall.

### 5. Scrub and grass: `scrub.png` (4 × 2 cells of 512 × 512, 2048 × 1024)

Dry gold grass tufts (four sizes), two low green scrub bushes, two patches of moss with a few stones.

> Paint a sprite sheet on a transparent background, [size], a [grid] grid of [cell] px cells. Each cell holds one
> [piece] seen from above and in front at 40°, standing on the cell's bottom edge. [the pieces, cell by cell]. No
> ground around them and no cast shadow.
>
> [STYLE BLOCK]

(The numbers 2 and 5 are kept from the older request so the file names stay the same.)

## Where they go

Save everything in `outputs/` under the names given. The fight shows the kit in plain clay until they are in;
`?rt&f3d&dummy&ground=canyon&tilt=40&painted` shows it painted. Part one needs a small wiring step in the game before it
shows (today the game loads one face strip and one ground patch, with no slot yet for the height map or the blend of
three tops): tell the session that picks them up.

## Checks before handing back

- Part one: each texture laid 2 × 2 shows no seam; `strata-height.png` lines up with `strata.png`.
- Part one: no light or shadow painted in (a flat-lit wall should look the same from every side).
- Part two: each piece's foot sits on its cell's bottom edge, with nothing clipped at the cell's sides.
- Part two: set beside the target painting at the same scale, the same finish and light.
- Write `done.md` here saying what was made and anything that came out off-brief.
