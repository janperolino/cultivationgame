# Paint over: the canyon arena (190 m), the fight's ground

For whoever paints this (Codex, or Jan in ChatGPT). Jan starts the job. The fight's ground is laid out by code; this
job paints over that layout so the fight wears a painting, while walking, heights and hiding still follow the code's
layout under it. So the one hard rule is: **the shapes do not move**.

## Files here

- `blockout-canyon-40deg-100-0-1337x1024.png`: the arena's shape in plain greys, as the fight's camera sees it (tilted
  40° from straight down). Paint over this. The name says where the arena lies on the 1536 × 1024 sheet: x 100, y 0,
  1337 wide, 1024 tall. The dark bands left and right are outside the arena.
- `reference-style.webp`: Jan's target for the look. Take its paint, light and mood; ignore its layout and its building.
- `outputs/`: save the paintings here.

It is the dev fight's default arena (`http://localhost:5175/?rt&f3d&tilt=40&dummy`, B saves the blockout).

## How to read the blockout

- Light grey flats are ground you can stand on. The lighter the flat, the higher it stands.
- Dark bands are cliff faces: sheer rock walls between one terrace and the next, seen from above and in front.
- The small dark lumps in the middle band and the big flat-topped block at the bottom are boulders and a mesa: rock,
  part of the ground.
- Soft darker patches beside tall things are shadows. The sun is at the upper left; shadows fall down and to the right.
- Small dark speckles on the flats are scree and scrub.

## Prompt 1: the ground as it stands

> Paint over the attached grey blockout. Keep every edge, silhouette and shadow exactly where it is: the same picture,
> the same framing, 1536 × 1024, nothing moved, added or removed, the dark side bands left dark. Only replace the flat
> greys with painting.
>
> The place: a canyon in a wild borderland of a xianxia world, seen from above at a steep angle. Terraces of weathered
> ochre and rust sandstone step up to high rims. The cliff faces (the dark bands) are layered rock with vertical
> fractures, darker in their clefts, catching warm light on their upper lips. The flats are packed earth and worn
> stone with dry grass, moss in the damp corners, scattered scree and low scrub. Boulders and the mesa are the same
> rock as the cliffs.
>
> The look: hand-painted, like the attached reference: visible brushwork, soft edges inside the shapes and crisp
> edges on the silhouettes, a warm low sun from the upper left, cool blue-violet shadows falling down and to the
> right, a thin mist pooling on the lowest ground. Rich but calm, so a small figure and bright spell effects read
> clearly on top of it. Higher ground a little lighter and warmer, lower ground a little cooler and darker.
>
> Not in the picture: people, animals, buildings, paths, banners, text, a border or a frame. No trees (they are
> separate pieces). Nothing European or medieval. No strong perspective: every part of the picture is seen from the
> same angle, like a map.

Save as `outputs/canyon-190m.png`.

## Prompt 2: the same ground, broken

> Paint this same picture again with the ground shattered by a great battle, for showing where the rock has been
> broken. Every edge and silhouette stays exactly where it is. The flats are cracked into slabs with dark gaps
> between them, rubble and dust lying in the cracks, the earth torn up and scorched in places; the cliff faces are
> split and spalled, fresh pale rock showing where pieces have come away, heaps of fallen stone at their feet. Same
> light, same colours, same brushwork, same size.

Attach the blockout and the first painting. Save as `outputs/canyon-190m-broken.png`.

## Checks before handing back

- Lay the painting over the blockout at half opacity: cliff tops, cliff feet and the mesa must sit on the same lines.
- Both paintings are 1536 × 1024 and line up with each other.
- Write `done.md` here saying what was made and anything that drifted.

## When they are in

The fight wears them with no code: save them in `outputs/` under exactly these names, open the dev fight
(`?rt&f3d&dummy`), and the canyon opens at 40° in the painting (R5.7, `src/content/paintedArenas.ts`). P takes the
painting off to compare with the code's ground. Before they're made, `&paint=grey` wears this blockout as a stand-in.
A painting is matched to the layout by its print (`canyon-m0w8e1`): if the dev fight's canyon is ever laid out
differently, the painting stops showing until the arena is painted again from a fresh blockout (B; the print is now in
the file's name).
