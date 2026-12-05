# Paint: the canyon kit (pieces the code puts together)

For whoever paints this (Codex, or Jan in ChatGPT). Jan starts the job. This is the other half of R5.7's comparison
(`plan.md`). The painted arena (`../canyon-190m/`) is one fixed layout painted whole. This kit is a set of painted
pieces, and the code builds a fresh canyon from them every fight. Jan's question: can the kit look even a fraction as
good as the painted arena?

Style reference for every piece: `../canyon-190m/reference-style.webp` (take its paint, light and mood; ignore its
layout and its building), and the canyon concepts Jan liked: `docs/terrain-materials/concepts/` 04, 05 and 06.

The camera looks down at 40° from straight down, so every piece is seen from that one angle, like a map. No strong
perspective, no people, animals, buildings, text, borders or frames. Nothing European or medieval.

## The pieces

Save each in `outputs/` under the name given.

### 1. Ground that tiles (three images, 1024 × 1024 each)

Each image must tile on all four edges with no seam. Use even, all-over detail with no single landmark, because a
tile repeats across a 200 m map. One tile covers 8 m of ground: a hand-sized stone is about 8 px, and a footprint
about 35 px. Paint flat, even light with no cast shadows, because the game adds the sun and the shadows itself. Keep
them mid-toned, nothing near black or white.

> Paint a seamless, tileable square texture of [WHAT], seen from above at a 40° angle, hand-painted with visible
> brushwork in the style of the attached reference: [DETAIL]. Even, flat light with no shadows cast across it. No
> large features, no lines that run off one edge without continuing on the opposite edge. 1024 × 1024.

| File | WHAT | DETAIL |
| --- | --- | --- |
| `floor.png` | a dry canyon floor | packed ochre and red-brown earth and sand, small stones, dry grass in tufts, a little moss |
| `top.png` | the top of a sandstone terrace | weathered pale ochre slab, shallow pits, hairline cracks, lichen, sparse dry grass |
| `rubble.png` | broken rock lying on the ground | angular freshly split stones of mixed size on gravel and dust, paler than the weathered top |

### 2. A cliff face that tiles sideways (one image, 2048 × 512)

The face between one terrace and the next, from its lip (the top edge of the image) to its foot (the bottom edge). It
must tile left to right with no seam. The top and bottom edges don't tile.

> Paint a horizontal strip of a layered sandstone cliff face, as seen from above and in front at a 40° angle,
> hand-painted in the style of the attached reference. Uneven horizontal strata in ochre and rust, vertical fractures,
> darker clefts. A warm sunlit lip along the top edge, and a little fallen scree along the bottom edge. It must tile
> seamlessly left to right. Even light along its length, nothing that marks one place. 2048 × 512.

Save as `face.png`.

### 3. The rocks that break (one sheet, 2048 × 2048, on a transparent background)

The mesas and stacks standing in the canyon floor, the only rock that breaks. The sheet is a 4 × 4 grid of 512 px
cells. Each row is one rock in four states, left to right: **whole**, **cracked** (one bold split through it),
**badly cracked** (split and branching, a piece spalled off), **rubble** (a low heap of its broken stone where it
stood). Paint four different rocks, one to a row: a wide flat-topped mesa, a tall narrow stack, a pair of leaning
slabs, a low rounded boulder.

> Paint a sprite sheet on a transparent background: a 4 × 4 grid of 512 px cells. Each row is one sandstone rock
> from a dry canyon in four states, left to right: whole, cracked, badly cracked, and collapsed into a low heap of
> rubble. Row 1: a wide flat-topped mesa. Row 2: a tall narrow stack. Row 3: a pair of leaning slabs. Row 4: a low
> rounded boulder. Seen from above at a 40° angle, hand-painted in the style of the attached reference, lit by a warm
> low sun from the upper left. No cast shadow on the ground (the game draws it). Each rock sits centred in its cell
> with its base on the same line in all four states, and doesn't change size between states except the rubble,
> which is lower.

Save as `rocks.png`.

## Checks before handing back

- Lay the tiles 2 × 2 (and the face 2 × 1): no seam shows.
- In `rocks.png`, each rock's base sits on the same line across its row.
- Write `done.md` here saying what was made and anything that came out off-brief.
