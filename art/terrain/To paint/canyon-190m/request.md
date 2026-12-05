# Paint over: the canyon arena (190 m), the fight's ground

For whoever paints this (Codex, or Jan in ChatGPT). Jan starts the job. The fight's ground is laid out by code; this
job paints over that layout so the fight wears a painting, while walking, heights and hiding still follow the code's
layout under it. So the one hard rule is: **the shapes do not move**.

It is painted the way the travel map's regions were (`docs/art-pipeline.md` § The travel map): **one whole painting
first** (the master), which fixes the colours, light and composition, and then **the same picture again in 20 tiles**,
each painted close up from its crop of the master, so the ground is sharp at the duel's zoom (about 24 px a metre,
where the master alone is 6) and the tiles agree where they meet. Jan wants it high-resolution so the cultivators
standing on it don't look out of place.

## The look (Jan: one art direction across the game)

The painterly finish of the world map, in the light of Jan's courtyard picture. Attach both to every prompt:

- `reference-style.webp` (here): the light, the palette and the mood. Ignore its layout and its building.
- `public/map/qm-bianhuang/painting.webp`: the finish and the density of detail. Ignore its night colours and its
  map's-eye scale.

Paste this style block into every prompt, word for word:

> STYLE: SEVERED HEAVEN, THE PAINTED GROUND. Hand-painted Chinese fantasy game art with the finish of the attached
> world map and the light of the attached courtyard painting: fine, dense painterly detail with visible brushwork that
> holds up close, soft edges inside a form and crisp edges on its silhouette, natural earthy colour (weathered ochre
> and rust sandstone, umber earth, dry gold grass, muted moss green), a warm low sun from the upper left with cool
> blue-violet shadows falling down and to the right, thin mist pooling in the lowest ground. Rich but calm: never
> saturated, no neon, no glow haze, never cartoony or flat-shaded, so a small figure and bright spell effects read
> clearly on top of it. Seen from above at a 40° angle, every part from the same angle, like a map: no perspective.
> No people, animals, buildings, paths, banners, text, borders or frames. No trees (they are separate pieces).
> Nothing European or medieval.

## Files here

- `blockout-canyon-40deg-100-0-1337x1024.png`: the arena's shape in plain greys, as the fight's camera sees it (tilted
  40° from straight down). The name says where the arena lies on the 1536 × 1024 sheet: x 100, y 0, 1337 wide, 1024
  tall. The dark bands left and right are outside the arena.
- `tiles/`: made by step 2, not kept in git.
- `outputs/`: the paintings go here.

It is the dev fight's default arena (`http://localhost:5173/?rt&f3d&dummy`; B saves a blockout).

## How to read the blockout

- Light grey flats are ground you can stand on. The lighter the flat, the higher it stands.
- Dark bands are cliff faces: sheer rock walls between one terrace and the next, seen from above and in front.
- The small dark lumps in the middle band and the big flat-topped block at the bottom are boulders and a mesa: rock,
  part of the ground. These and the stacks in the canyon floor are the only rock that breaks.
- Soft darker patches beside tall things are shadows. The sun is at the upper left; shadows fall down and to the right.
- Small dark speckles on the flats are scree and scrub.
- The blockout's edges are stepped in places, because the code's grid shows through. Paint them as natural ragged rock,
  but keep each edge on its line.

## Step 1: the master (two paintings, 1536 × 1024)

Attach the blockout and the two style references.

> Paint over the attached grey blockout. Keep every edge, silhouette and shadow exactly where it is: the same picture,
> the same framing, 1536 × 1024, nothing moved, added or removed, the dark side bands left dark. Only replace the flat
> greys with painting.
>
> The place: a canyon in a wild borderland of a xianxia world. Terraces of weathered ochre and rust sandstone step up
> to high rims. The cliff faces (the dark bands) are layered rock with vertical fractures, darker in their clefts,
> catching warm light on their upper lips. The flats are packed earth and worn stone with dry grass, moss in the damp
> corners, scattered scree and low scrub. Boulders and the mesa are the same rock as the cliffs. Higher ground a
> little lighter and warmer, lower ground a little cooler and darker.
>
> [STYLE BLOCK]

Save as `outputs/canyon-190m.png`.

Then the same ground broken. Attach the blockout, the first painting and the style references.

> Paint this same picture again with the rock shattered by a great battle. Every edge and silhouette stays exactly
> where it is. The boulders, stacks and the mesa are split into slabs with dark gaps between them, spalled, fresh pale
> rock showing where pieces came away, rubble and dust heaped round their feet, the earth beside them torn and
> scorched. The cliffs and terraces stay as they were. Same light, same colours, same brushwork, same size.
>
> [STYLE BLOCK]

Save as `outputs/canyon-190m-broken.png`.

## Step 2: cut the tiles

```
npx tsx tools/arena-tiles.ts canyon-190m
```

This makes `tiles/`: the arena taken 4× (5348 × 4096) and cut into a 4 × 5 grid of 1536 × 1024 tiles, `r1c1` (top
left) to `r5c4` (bottom right), each overlapping its neighbours by about a sixth. For every tile it writes
`<tile>-blockout.png`, and `<tile>-master.png` and `<tile>-master-broken.png` (blurry: they are the masters
enlarged, a guide to the colours and not the look). `tiles.json` gives each tile's place.

## Step 3: each tile painted close up (20 paintings, 1536 × 1024)

Run each tile in its own chat, so a drift in one doesn't follow into the next. Attach `<tile>-blockout.png`,
`<tile>-master.png` and the two style references.

> The first attached image is a close-up crop of a canyon arena's grey blockout, and the second is the same crop of
> the finished painting of it, enlarged and so blurry. Paint this crop again at full detail, 1536 × 1024: the same
> picture, every edge, silhouette and shadow of the blockout exactly where it is, and the colours, light and placement
> of the blurry painting kept (where its colours sit, its warm and cool, its mist, which flats are grass and which
> stone). Only add the detail it is missing, as if painted close up: individual stones and cracks, blades and tufts of
> grass, the grain and strata of the rock, brushwork. Don't add anything new and don't change the overall tone: this
> tile is laid beside its neighbours and must match them at its edges.
>
> [STYLE BLOCK]

Save as `outputs/tiles/<tile>.png` (for example `outputs/tiles/r3c2.png`).

## Step 4: the broken tiles (6 paintings)

Only the tiles with rock that breaks: **r3c1, r3c2, r3c3, r3c4, r4c2, r4c3**. In each tile's own chat, attach
`<tile>-blockout.png`, the tile just painted (`outputs/tiles/<tile>.png`), `<tile>-master-broken.png` and the style
references.

> The second attached image is a painted tile of a canyon arena. Paint it again with the rock shattered by a great
> battle, following the third image (blurry, the whole arena broken, enlarged) for where and how it is broken. Every
> edge and silhouette stays exactly where it is. The boulders, stacks and the mesa are split into slabs with dark
> gaps between them, spalled, fresh pale rock showing where pieces came away, rubble and dust heaped round their feet,
> the earth beside them torn and scorched. The cliffs, terraces and flats away from the broken rock stay exactly as
> they are in the second image. Same light, same colours, same brushwork, same size.
>
> [STYLE BLOCK]

Save as `outputs/tiles/<tile>-broken.png`.

## Checks before handing back

- Lay each painting over its blockout at half opacity: cliff tops, cliff feet and the rocks sit on the same lines.
- Lay neighbouring tiles over each other by their places in `tiles.json`: in the overlap, the same things in the same
  colours.
- All paintings are 1536 × 1024.
- Write `done.md` here saying what was made and anything that drifted.

## When they are in

The fight wears the master with no code: save it in `outputs/` under exactly that name, open the dev fight
(`?rt&f3d&dummy`), and the canyon opens at 40° in the painting (R5.7, `src/content/paintedArenas.ts`). P takes the
painting off to compare with the code's ground. Before it's made, `&paint=grey` wears this blockout as a stand-in.
The tiles need a session of their own to be worn (R5.7's second session lays them in as their own sprites, fitted by
colour and blended where they overlap, since the ground's own texture is 1440 px and can't carry them).

A painting is matched to the layout by its print (`canyon-m0w8e1`). If the dev fight's canyon is ever laid out
differently, the painting stops showing until the arena is painted again from a fresh blockout (B; the print is now in
the file's name).
