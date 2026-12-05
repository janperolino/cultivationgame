# Paint: the canyon kit (pieces the code puts together)

For whoever paints this (Codex, or Jan in ChatGPT). Jan starts the job. This is the other half of R5.7's comparison
(`plan.md`). The painted arena (`../canyon-190m/`) is one fixed layout painted whole. This kit is a set of painted
pieces, and the code builds a fresh canyon from them every fight. Jan's question: can the kit look even a fraction as
good as the painted arena?

## The look (Jan: one art direction across the game)

The same as the painted arena's, so the two can be compared fairly. Attach both references to every prompt:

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

**Scale.** Everything is painted at about 24 px a metre or finer, the same as the arena's tiles, so it is sharp at
the duel's zoom: a hand-sized stone is about 5 px, a person about 40 px tall.

## The pieces

Save each in `outputs/` under the name given.

### 1. Ground that tiles (three images, 1024 × 1024 each)

Each image covers 32 m of ground and must tile on all four edges with no seam. Use even, all-over detail with no
single landmark, because it repeats across a 200 m map. These pieces don't follow the style block's light: paint them
with flat, even light and no cast shadows, because the game adds the sun and the shadows itself. Keep them mid-toned,
nothing near black or white.

> Paint a seamless, tileable square texture, 1024 × 1024, of [WHAT]: [DETAIL]. It covers 32 metres of ground, so a
> hand-sized stone is about 5 px. Even, flat light with no shadows cast across it and no light from one side. No
> large features, and nothing that runs off one edge without continuing on the opposite edge.
>
> [STYLE BLOCK]

| File | WHAT | DETAIL |
| --- | --- | --- |
| `floor.png` | a dry canyon floor | packed ochre and red-brown earth and sand, small stones, dry grass in tufts, a little moss |
| `top.png` | the top of a sandstone terrace | weathered pale ochre slab, shallow pits, hairline cracks, lichen, sparse dry grass |
| `rubble.png` | broken rock lying on the ground | angular freshly split stones of mixed size on gravel and dust, paler than the weathered top |

### 2. A cliff face that tiles sideways (one image, 2048 × 512)

The face between one terrace and the next, from its lip (the top edge of the image) to its foot (the bottom edge),
about 85 m along and up to 33 m of cliff high. It must tile left to right with no seam. The top and bottom edges don't
tile. The code cuts the strip to each cliff's height.

> Paint a horizontal strip, 2048 × 512, of a layered sandstone cliff face as seen from above and in front at a 40°
> angle. Uneven horizontal strata in ochre and rust, vertical fractures, darker clefts. A warm sunlit lip along the top
> edge, and a little fallen scree along the bottom edge. It must tile seamlessly left to right. Even light along its
> length, nothing that marks one place.
>
> [STYLE BLOCK]

Save as `face.png`.

### 3. The rocks that break (one sheet, 2048 × 2048, on a transparent background)

The mesas and stacks standing in the canyon floor, the only rock that breaks, up to 13 m across. The sheet is a 4 × 4
grid of 512 px cells. Each row is one rock in four states, left to right: **whole**, **cracked** (one bold split
through it), **badly cracked** (split and branching, a piece spalled off), **rubble** (a low heap of its broken stone
where it stood). Paint four different rocks, one to a row: a wide flat-topped mesa, a tall narrow stack, a pair of
leaning slabs, a low rounded boulder.

> Paint a sprite sheet on a transparent background: a 4 × 4 grid of 512 px cells, 2048 × 2048. Each row is one
> sandstone rock from a dry canyon in four states, left to right: whole, cracked, badly cracked, and collapsed into a
> low heap of rubble. Row 1: a wide flat-topped mesa. Row 2: a tall narrow stack. Row 3: a pair of leaning slabs.
> Row 4: a low rounded boulder. No cast shadow on the ground (the game draws it). Each rock sits centred in its cell
> with its base on the same line in all four states, and doesn't change size between states except the rubble, which
> is lower.
>
> [STYLE BLOCK]

Save as `rocks.png`.

## Checks before handing back

- Lay the tiles 2 × 2 (and the face 2 × 1): no seam shows.
- In `rocks.png`, each rock's base sits on the same line across its row.
- Set a piece beside a tile of the painted arena (`../canyon-190m/outputs/tiles/`), if those are in: the same finish.
- Write `done.md` here saying what was made and anything that came out off-brief.
