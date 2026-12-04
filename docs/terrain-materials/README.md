# Terrain materials (R5a)

The fight map's rock is lit and cut into chunks by code (`src/ui/realtime/groundView.ts`); what it is made of is painted, as the garments are (Jan, 2026-12-03: "Painted materials"). Each material is one square image that tiles, dropped into `src/ui/realtime/terrain/<ground>-<material>.png` and worn with no code. Until one lands, a flat tone stands in. Jan starts each job; nothing is painted until he does.

## What to paint

Four materials a ground. The canyon first:

| File | What it is | Seen |
| --- | --- | --- |
| `canyon-floor.png` | the canyon's floor: packed red-brown earth and sand, small stones, a few dry cracks | from straight above |
| `canyon-top.png` | the top of a ledge or mesa: weathered sandstone slab, paler than the floor, shallow pits and hairline cracks | from straight above |
| `canyon-face.png` | a cliff's face: layered sandstone in horizontal strata, the bands uneven in height and tone | straight on, strata running left to right |
| `canyon-rubble.png` | broken rock: angular stones of mixed size on gravel and dust, freshly split, paler than the weathered top | from straight above |

The other grounds take the same four names: `pass-` (grey granite), `field-` (grass and earth; the top is a low grassy rise), `forest-` (leaf litter and moss; the top is mossy rock), `village-` (packed earth road; the top is paving stone).

## The brief for every material

- 1024 × 1024 px, PNG, no transparency. One tile covers 8 m of ground, so a stone a hand across is about 8 px and a person's footprint about 35 px.
- It must tile on all four edges with no seam: nothing large or bright that would repeat as a visible pattern across a 200 m map. Even, all-over detail; no single landmark.
- Painted, never photographic and never cartoony: the same finish as the game's map and the outfit sheet (`docs/mockups/r4-outfits-target.webp`).
- Flat, even light with no cast shadows and no highlights from one side: the game lights it from up and to the left, shades it under cliffs and darkens it by height itself. Paint the material, not the lighting.
- Mid-toned. The game darkens it to about half in shadow and brightens it by about a quarter in the sun, so nothing near black or near white.
- No chunk outlines or large cracks: the game draws the seams between chunks and the cracks of a worn chunk over it.

## How it is used

Floor, top and rubble are sampled by position on the ground; the face by position along the cliff and by height, so its strata stay level across a wall. A chunk worn down gets the game's cracks over the top material; a chunk broken becomes rubble.
